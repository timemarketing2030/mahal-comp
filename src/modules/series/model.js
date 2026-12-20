// السلاسل (حلقات بشخصية ثابتة زي شورتس أسبوعية): الحسابات اللي مالهاش دعوة بالشاشة، والاختبار بيناديها مباشرة.
//
// البيانات: brands/<b>/m/series/
//   shows/<id>     السلسلة: { name, character, tone, rules (سطر لكل قاعدة), format (المدة وعدد المقاطع), segments,
//                   schedule: { days: [0..6], time: 'HH:MM', tz }, channels: [..], playlist, tags (ثابتة), descFooter,
//                   pipeline (خطوات الإنتاج نص حر), publisher (مين بينشر: oneup …), status: active|paused, deleted }
//   episodes/<id>  الحلقة: { showId, no, title, topic, fact, sources: [..], script: [{ text, shot }], caption, description, tags: [..],
//                   coverUrl, videoUrl, assets: [{ label, url }], stage, publishAt ('YYYY-MM-DDTHH:MM' بتوقيت السلسلة),
//                   channels: [..], publishRef (رقم البوست في أداة النشر), publishedUrl, version, notes, deleted }
// المنصة عامة: مفيش اسم براند أو سلسلة هنا، كل حاجة من مستند السلسلة.

export const STAGES = [
  ['idea', 'فكرة'], ['script', 'نص'], ['approved', 'النص اتوافق'], ['production', 'إنتاج'], ['review', 'مراجعة'],
  ['ready', 'جاهزة للنشر'], ['scheduled', 'متجدولة'], ['published', 'نزلت'], ['cancelled', 'اتلغت'],
];
export const STAGE_LABEL = Object.fromEntries(STAGES);
const ORDER = Object.fromEntries(STAGES.map(([k], i) => [k, i]));
export const stageIndex = s => ORDER[s] ?? 0;

export const CHANNELS = {
  youtube: { label: 'يوتيوب', icon: '▶️' }, instagram: { label: 'إنستجرام', icon: '📸' }, tiktok: { label: 'تيك توك', icon: '🎵' },
  snapchat: { label: 'سناب شات', icon: '👻' }, facebook: { label: 'فيسبوك', icon: '📘' }, x: { label: 'إكس', icon: '✖️' },
};
export const DAYS = ['الأحد', 'الاتنين', 'التلات', 'الأربع', 'الخميس', 'الجمعة', 'السبت'];

const pad = v => String(v).padStart(2, '0');
const addDays = (ymd, d) => { const t = new Date(ymd + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + d); return t.toISOString().slice(0, 10); };
const dow = ymd => new Date(ymd + 'T12:00:00Z').getUTCDay();
export const list = v => Array.isArray(v) ? v.map(x => String(x).trim()).filter(Boolean) : String(v || '').split(/[\n,،]/).map(x => x.trim()).filter(Boolean);
export const lines = v => Array.isArray(v) ? v.map(x => String(x).trim()).filter(Boolean) : String(v || '').split('\n').map(x => x.trim()).filter(Boolean);
export const safeUrl = u => /^https?:\/\//i.test(String(u || '').trim()) ? String(u).trim() : null;

// النهارده والساعة دلوقتي بتوقيت السلسلة
export function nowIn(tz = 'Asia/Riyadh', at = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(at).map(x => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
}

const live = eps => (eps || []).filter(e => !e.deleted && e.stage !== 'cancelled');

// المواعيد الجاية حسب جدول السلسلة، وكل ميعاد عليه حلقة ولا فاضي
export function slots(show, episodes, { from, count = 8, now } = {}) {
  const days = (show?.schedule?.days || []).map(Number).filter(d => d >= 0 && d <= 6);
  const time = show?.schedule?.time || '19:30';
  if (!days.length) return [];
  const n = now || nowIn(show?.schedule?.tz);
  let d = from || n.date;
  const taken = new Map();
  for (const e of live(episodes).filter(e => e.showId === show.id && e.publishAt)) taken.set(e.publishAt.slice(0, 10), e);
  const out = [];
  for (let i = 0; out.length < count && i < 400; i++, d = addDays(d, 1)) {
    if (!days.includes(dow(d))) continue;
    if (!from && d === n.date && time <= n.time) continue; // ميعاد النهارده عدّى
    out.push({ date: d, time, at: `${d}T${time}`, day: DAYS[dow(d)], episode: taken.get(d) || null });
  }
  return out;
}

// الحلقة ناقصها إيه قبل ما تتنشر (بيظهر في الكارت وقبل «جاهزة»)
export function issues(ep, show) {
  const out = [];
  const st = stageIndex(ep.stage);
  if (!String(ep.title || '').trim()) out.push('مفيش عنوان');
  if (!(ep.script || []).some(s => String(s.text || '').trim())) out.push('مفيش نص');
  if (ep.fact && !list(ep.sources).length) out.push('المعلومة مالهاش مصدر');
  if (st >= ORDER.review && !safeUrl(ep.videoUrl)) out.push('لينك الفيديو ناقص');
  if (st >= ORDER.ready) {
    if (!safeUrl(ep.coverUrl)) out.push('الغلاف ناقص');
    if (!String(ep.description || '').trim()) out.push('الوصف ناقص');
    if (!ep.publishAt) out.push('ميعاد النشر مش محدد');
    if (!(ep.channels || show?.channels || []).length) out.push('مفيش قناة نشر');
  }
  if (ep.stage === 'scheduled' && !String(ep.publishRef || '').trim()) out.push('رقم البوست في أداة النشر مش متسجل');
  if (ep.stage === 'published' && !safeUrl(ep.publishedUrl)) out.push('لينك الحلقة بعد النشر ناقص');
  if (ep.publishAt && show?.schedule?.days?.length) {
    const d = ep.publishAt.slice(0, 10);
    if (!show.schedule.days.map(Number).includes(dow(d))) out.push(`الميعاد (${DAYS[dow(d)]}) مش من أيام السلسلة`);
  }
  return out;
}

export function overdue(ep, now) {
  return !!ep.publishAt && ep.publishAt < `${now.date}T${now.time}` && stageIndex(ep.stage) < ORDER.scheduled && ep.stage !== 'cancelled';
}

export function nextNo(show, episodes) {
  return live(episodes).filter(e => e.showId === show.id).reduce((m, e) => Math.max(m, Number(e.no) || 0), 0) + 1;
}

export function summary(show, episodes, now) {
  const eps = live(episodes).filter(e => e.showId === show.id);
  const byStage = {};
  for (const e of eps) byStage[e.stage] = (byStage[e.stage] || 0) + 1;
  const up = slots(show, eps, { count: 4, now });
  return {
    total: eps.length, byStage,
    published: byStage.published || 0,
    pipeline: eps.filter(e => stageIndex(e.stage) < ORDER.scheduled).length,
    emptySlots: up.filter(s => !s.episode).length,
    nextSlot: up[0] || null,
    late: eps.filter(e => overdue(e, now)),
  };
}

// ─────────── التوليد مع Claude ───────────
// طلب جاهز يتلزق لـ Claude: قواعد السلسلة + المواضيع اللي اتعملت (عشان مايكررش) + شكل الرد المطلوب
export function brief(show, episodes, { count = 2, slotsFor = [], extra = '' } = {}) {
  const eps = live(episodes).filter(e => e.showId === show.id).sort((a, b) => (Number(a.no) || 0) - (Number(b.no) || 0));
  const segs = Number(show.segments) || 3;
  const L = [];
  L.push(`اكتب ${count} حلقة جديدة لسلسلة «${show.name}».`);
  if (show.character) L.push('', 'الشخصية:', show.character);
  if (show.tone) L.push('', 'الأسلوب واللهجة:', show.tone);
  if (show.format) L.push('', 'شكل الحلقة:', show.format);
  const rules = lines(show.rules);
  if (rules.length) L.push('', 'قواعد ثابتة لازم تتطبق:', ...rules.map(r => '- ' + r));
  if (eps.length) L.push('', 'حلقات اتعملت قبل كده (ماتكررش مواضيعها):', ...eps.map(e => `- ${e.no ? '#' + e.no + ' ' : ''}${e.title || e.topic || ''}${e.topic && e.title ? ' — ' + e.topic : ''}`));
  if (slotsFor.length) L.push('', 'المواعيد اللي هتتنشر فيها:', ...slotsFor.map(s => `- ${s.day} ${s.date} ${s.time}`));
  if (extra) L.push('', 'ملاحظات للدفعة دي:', extra);
  L.push('', `كل حلقة: موضوع، معلومة موثقة ومصدرها، نص من ${segs} مقاطع (مع تشكيل الكلمات اللي ممكن تتنطق غلط ووصف اللقطة)، كابشن قصير، عنوان، وصف للنشر بالمصادر والهاشتاجات، تاجز، وفكرة الغلاف.`);
  L.push('ماتولّدش صور أو فيديو بفلوس دلوقتي، النص بس.');
  L.push('', 'رجّع الرد في الآخر بالشكل ده بالظبط (بلوك JSON) عشان يتلزق في المنصة:');
  L.push('```json', JSON.stringify({ episodes: [{ title: '', topic: '', fact: '', sources: [''], script: Array.from({ length: segs }, () => ({ text: '', shot: '' })), caption: '', description: '', tags: [''], cover: '' }] }, null, 1), '```');
  return L.join('\n');
}

// رد Claude ← حلقات. بياخد أول بلوك ```json أو أول { … } في النص.
export function parseReply(text) {
  const s = String(text || '');
  // لو فيه أكتر من بلوك بناخد آخر واحد سليم (رد Claude الأخير بيبقى تحت)
  const blocks = [...s.matchAll(/```(?:json)?\s*([\s\S]*?)```/gi)].map(m => m[1]);
  if (!blocks.length) { const a = s.indexOf('{'), b = s.lastIndexOf('}'); if (a >= 0 && b > a) blocks.push(s.slice(a, b + 1)); }
  if (!blocks.length) throw new Error('مفيش JSON في الرد. الصق الرد كله أو البلوك اللي بين ```json و ```.');
  let data;
  for (const raw of blocks.reverse()) { try { data = JSON.parse(raw); break; } catch { /* اللي قبله */ } }
  if (data === undefined) throw new Error('الـ JSON فيه غلط، اتأكد إنك لزقته كامل.');
  const arr = Array.isArray(data) ? data : Array.isArray(data.episodes) ? data.episodes : data.title || data.script ? [data] : [];
  const episodes = arr.map(cleanEpisode).filter(e => e.title || e.topic || e.script.length);
  const show = data && !Array.isArray(data) && data.show && typeof data.show === 'object' ? cleanShow(data.show) : null;
  if (!episodes.length && !show) throw new Error('الرد مافيهوش حلقات.');
  return { show, episodes };
}

const str = v => v == null ? '' : String(v).trim();
export function cleanEpisode(e = {}) {
  const script = (Array.isArray(e.script) ? e.script : lines(e.script).map(text => ({ text })))
    .map(x => typeof x === 'string' ? { text: str(x), shot: '' } : { text: str(x?.text), shot: str(x?.shot) }).filter(x => x.text || x.shot);
  const out = {
    title: str(e.title), topic: str(e.topic), fact: str(e.fact), sources: list(e.sources), script,
    caption: str(e.caption), description: str(e.description), tags: list(e.tags).map(t => t.replace(/^#/, '')),
    cover: str(e.cover),
  };
  for (const k of ['coverUrl', 'videoUrl', 'publishedUrl']) if (safeUrl(e[k])) out[k] = safeUrl(e[k]);
  for (const k of ['publishAt', 'publishRef', 'notes', 'version']) if (str(e[k])) out[k] = str(e[k]);
  if (e.no != null && Number(e.no)) out.no = Number(e.no);
  if (e.stage && ORDER[e.stage] != null) out.stage = e.stage;
  if (Array.isArray(e.channels)) out.channels = e.channels.filter(c => CHANNELS[c]);
  if (Array.isArray(e.assets)) out.assets = e.assets.map(a => ({ label: str(a?.label), url: safeUrl(a?.url) })).filter(a => a.url);
  return out;
}
export function cleanShow(s = {}) {
  const days = (s.schedule?.days || []).map(Number).filter(d => d >= 0 && d <= 6);
  return {
    name: str(s.name), character: str(s.character), tone: str(s.tone), format: str(s.format), rules: lines(s.rules).join('\n'),
    segments: Number(s.segments) || 3, pipeline: str(s.pipeline), playlist: str(s.playlist), descFooter: str(s.descFooter),
    tags: list(s.tags).map(t => t.replace(/^#/, '')), channels: (s.channels || []).filter(c => CHANNELS[c]),
    publisher: str(s.publisher), status: s.status === 'paused' ? 'paused' : 'active',
    schedule: { days, time: /^\d{2}:\d{2}$/.test(s.schedule?.time || '') ? s.schedule.time : '19:30', tz: str(s.schedule?.tz) || 'Asia/Riyadh' },
  };
}

// الحلقات الجديدة بتاخد المواعيد الفاضية بالترتيب (اللي معاها ميعاد بتفضل عليه)
export function assignSlots(newEps, freeSlots) {
  const free = [...freeSlots];
  return newEps.map(e => e.publishAt ? e : { ...e, publishAt: free.shift()?.at || '' });
}

// بيانات الجدولة: نص يتلزق لـ Claude عشان يجدول الحلقة في أداة النشر
export function publishBrief(ep, show) {
  const tags = [...new Set([...(show.tags || []), ...(ep.tags || [])])];
  const ch = (ep.channels?.length ? ep.channels : show.channels || []).map(c => CHANNELS[c]?.label || c);
  const desc = [ep.description, show.descFooter].filter(Boolean).join('\n\n');
  return [
    `جدول حلقة «${ep.title}» من سلسلة «${show.name}»${show.publisher ? ' على ' + show.publisher : ''}.`,
    `الميعاد: ${ep.publishAt ? ep.publishAt.replace('T', ' ') : '—'} (${show.schedule?.tz || 'Asia/Riyadh'})`,
    `القنوات: ${ch.join('، ') || '—'}${show.playlist ? ` · القايمة: ${show.playlist}` : ''}`,
    `الفيديو: ${ep.videoUrl || '—'}`, `الغلاف: ${ep.coverUrl || '—'}`,
    '', 'الوصف:', desc || '—', '', `التاجز (${tags.length}): ${tags.join(', ') || '—'}`,
    '', 'وبعد الجدولة ابعتلي رقم البوست عشان أسجله في الحلقة.',
  ].join('\n');
}
