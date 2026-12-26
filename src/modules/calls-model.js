// كلام نتيجة تجربة الاتصال (مشترك بين صفحة التجربة وشاشة الإدارة)
const PATH = { direct: 'اتصال مباشر', relay: 'عن طريق سيرفر وسيط', 'relay-tls': 'عن طريق سيرفر وسيط على بورت المواقع العادي (443)' };
export const speedOf = rtt => rtt == null ? '' : rtt < 150 ? 'ممتاز' : rtt < 300 ? 'كويس' : 'بطيء';
export function trialText(t) {
  const place = [t.tz, t.device, t.host].filter(Boolean).join(' · ');
  if (!t.ok) return [t.error || 'ماقدرش يدخل', place].filter(Boolean).join(' · ');
  return [PATH[t.path] || 'دخل', t.rtt != null ? `تأخير ${t.rtt} ملّي (${speedOf(t.rtt)})` : '', t.mic ? 'المايك شغال' : 'من غير مايك', t.cam ? 'الكاميرا شغالة' : '',
    t.people > 1 ? `كانوا ${t.people} في المكالمة` : 'كان لوحده', t.people > 1 ? (t.heard ? 'سمع غيره' : 'ماسمعش غيره') : '', t.secs ? `قعد ${t.secs < 60 ? t.secs + ' ثانية' : Math.round(t.secs / 60) + ' دقيقة'}` : '', t.region ? `سيرفر ${t.region}` : '', place].filter(Boolean).join(' · ');
}
// الطريق الفعلي من إحصائيات الاتصال (RTCStatsReport)
export function pathFrom(stats) {
  const all = [...stats.values()], tr = all.find(s => s.type === 'transport' && s.selectedCandidatePairId);
  const pair = (tr && all.find(s => s.id === tr.selectedCandidatePairId)) || all.find(s => s.type === 'candidate-pair' && s.state === 'succeeded' && (s.selected || s.nominated));
  if (!pair) return null;
  const loc = all.find(s => s.id === pair.localCandidateId) || {}, relay = loc.candidateType === 'relay';
  const proto = relay ? loc.relayProtocol || loc.protocol : loc.protocol;
  return { path: relay ? (proto === 'tls' ? 'relay-tls' : 'relay') : 'direct', proto: proto || null, rtt: pair.currentRoundTripTime != null ? Math.round(pair.currentRoundTripTime * 1000) : null };
}

// منطقة سيرفرات المكالمات: الخليج بس (اختيار صاحب المنصة). LiveKit من نفسه بيودّي كل واحد لأقرب سيرفر ليه في أي بلد،
// فبندخل على عناوين جدة ودبي بالاسم. الأسامي من docs.livekit.io/home/cloud/firewall، ولو واحد وقع بنجرّب اللي بعده من نفس القايمة بس.
export const CALL_HOSTS = ['ojeddah1a', 'odubai1a', 'ojeddah1b', 'odubai1b'];
export function regionUrls(url) {
  const m = /^wss:\/\/([a-z0-9-]+)\.livekit\.cloud\/?$/.exec(url);
  return m ? CALL_HOSTS.map(r => `wss://${m[1]}.${r}.production.livekit.cloud`) : [url];
}
// بديل قايمة المناطق اللي المكتبة بتسحبها لوحدها (كانت بترجع لأقرب سيرفر في أي بلد لو الاتصال وقع أو اتقطع)
export function regionPicker(urls) {
  const base = new URL(urls[0]); let i = 1;
  return { isCloud: () => true, getServerUrl: () => base, updateToken() {}, setServerReportedRegions() {}, notifyConnected() {}, notifyDisconnected() {},
    fetchRegionSettings: async () => ({}), getNextBestRegionUrl: async () => urls[i++] || null, resetAttempts() { i = 0; } };
}
