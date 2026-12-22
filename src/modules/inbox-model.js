// «الرد على السوشيال»: كل منصة ولينكات صناديقها، والمتابعة اليومية (اتراجعت النهارده ولا لأ).
// الرد نفسه بيتم من المنصة الأصلية؛ هنا بنسجّل إن الصندوق اتراجع. السجل: brands/<b>/m/inbox/days/<يوم>_<منصة>
// كل لينك ليه افتراضي عام، والبراند يقدر يغيّره من إعدادات القسم (field).
export const NETS = [
  { id: 'meta', name: 'فيسبوك وإنستجرام', icon: '📘', links: [{ field: 'metaUrl', label: 'الرسائل والكومنتات', url: 'https://business.facebook.com/latest/inbox/all' }] },
  { id: 'tiktok', name: 'تيك توك', icon: '🎵', links: [
    { field: 'tiktokMsgUrl', label: 'الرسائل', url: 'https://www.tiktok.com/messages' },
    { field: 'tiktokCommentsUrl', label: 'الكومنتات', url: 'https://www.tiktok.com/tiktokstudio/comment' }] },
  { id: 'youtube', name: 'يوتيوب', icon: '▶️', links: [{ field: 'youtubeUrl', label: 'الكومنتات (من يوتيوب ستوديو)', url: 'https://studio.youtube.com' }] },
  { id: 'snap', name: 'سناب شات', icon: '👻', links: [{ field: 'snapUrl', label: 'الرسائل', url: 'https://web.snapchat.com' }] },
];

export const today = (offset = 0, now = Date.now()) => new Date(now + 3 * 36e5 + offset * 864e5).toISOString().slice(0, 10); // يوم الرياض
export const dayId = (date, net) => `${date}_${net}`;

// منصات البراند: الكل ما عدا اللي اتعلّم عليها «مش عندنا» (no_<منصة>)، ولينك البراند بيغلب الافتراضي
export function netsFor(cfg = {}) {
  return NETS.filter(n => !cfg['no_' + n.id]).map(n => ({ ...n, links: n.links.map(l => ({ ...l, url: /^https:\/\//i.test(cfg[l.field] || '') ? cfg[l.field] : l.url })) }));
}
// اللي لسه مااتراجعش من سجلات يوم واحد
export const pending = (nets, rows) => { const ok = new Set((rows || []).filter(r => r.done).map(r => r.net)); return nets.filter(n => !ok.has(n.id)); };
