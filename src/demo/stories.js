// «ستوري الخطة» في الوضع التجريبي: قايمة وهمية وصورة مرسومة قريبة من القالب الحقيقي.
const day = n => new Date(Date.now() + 3 * 36e5 + n * 864e5).toISOString().slice(0, 10);
const cfg = { on: false, by: '', hour: 17, nets: ['instagram', 'facebook', 'snapchat'], bgs: [] };
const CALL = { poll: 'رد على الستوري برقم اختيارك', ask: 'رد على الستوري وقل لنا رأيك', product: 'اطلبه الآن من المتجر', text: '' };
const base = [['عود ولا بخور؟', ['عود', 'بخور']], ['كم مرة تبخر البيت في اليوم؟', ['مرة', 'مرتين', 'أكثر']], ['أي ريحة تذكرك ببيت الأجداد؟', []], ['ريحة تبقى في المجلس بعد ما يروح الضيف', []], ['متى تبخّر بيتك غالبًا؟', ['الصباح', 'بعد العصر', 'قبل الضيوف', 'كل الأوقات']], ['تشتري العطر لنفسك ولا هدية؟', ['لنفسي', 'هدية']], ['', []], ['سيارة ولا بيت؟', ['السيارة', 'البيت']], ['دهن ولا بخور؟', ['دهن', 'بخور']]]
  .map(([question, options], i) => ({ id: 'D-S' + (i + 1), date: day(i), question, options, ov: {}, skip: false, status: i === 1 ? 'failed' : 'wait', error: i === 1 ? 'سناب: الحساب محتاج يتربط تاني.' : null }));
const spec = (b, ov) => { const options = ov.options?.filter(Boolean) || b.options, question = ov.question ?? b.question, tpl = ov.tpl || (options.length > 1 ? 'poll' : question.includes('؟') ? 'ask' : 'text'); return { tpl, look: ov.look || ['dark', 'light', 'dark'][base.indexOf(b) % 3], question, options: tpl === 'poll' ? options : [], call: ov.call ?? CALL[tpl] }; };
const miss = s => !s.question ? 'الستوري ده مالوش كلام يتكتب عليه. اكتب السؤال أو الكلام.' : s.tpl === 'poll' && s.options.length < 2 ? 'السؤال ده محتاج اختيارين على الأقل.' : '';
const draw = s => { const L = s.look === 'light', ink = L ? '#4a2c10' : '#fff', c = document.createElement('canvas'), x = c.getContext('2d'); c.width = 540; c.height = 960; x.textAlign = 'center'; x.direction = 'rtl';
  const T = (y, t, z, f) => { x.fillStyle = f; x.font = `700 ${z}px sans-serif`; x.fillText(t, 270, y, 470); }; x.fillStyle = L ? '#f6efe2' : '#3b2410'; x.fillRect(0, 0, 540, 960); T(330, s.question, 34, ink);
  s.options.forEach((o, i) => { x.fillStyle = '#fff'; x.fillRect(45, 400 + i * 90, 450, 74); T(447 + i * 90, `${i + 1}. ${o}`, 26, '#4a2c10'); }); T(840, s.call, 22, L ? '#8a6a3a' : '#e0bd6a'); return c.toDataURL('image/jpeg', .85); };
export function demoStories({ action, payload: p = {} }) {
  const b = base.find(x => x.id === p.id), list = () => ({ cfg: structuredClone(cfg), canEdit: true, can: ['instagram', 'snapchat'], nets: [{ net: 'instagram', name: '@demo.store' }, { net: 'snapchat', name: 'demo.store', via: 'OneUp' }].filter(n => cfg.nets.includes(n.net)),
    items: base.map(x => { const s = spec(x, x.ov), missing = miss(s), status = x.skip ? 'off' : missing ? 'missing' : x.status === 'wait' && cfg.on && x.date <= day(1) ? 'scheduled' : x.status; return { ...s, id: x.id, date: x.date, when: `${x.date} ${String(cfg.hour).padStart(2, '0')}:00`, ov: x.ov, hasPic: false, noPic: false, skip: x.skip, status, error: x.error, missing, img: null, own: false }; }) });
  if (action === 'storyArt') return Object.fromEntries(p.ids.map(id => { const x = base.find(y => y.id === id); return [id, draw(spec(x, x.ov))]; }));
  if (action === 'storyDraw') { const s = spec(b, Object.fromEntries(Object.entries(p.ov).filter(([, v]) => v !== undefined && v !== ''))), missing = miss(s); return missing ? { missing } : { img: draw(s), noPic: false }; }
  if (action === 'storySet') b.ov = Object.fromEntries(Object.entries(p.ov).filter(([, v]) => v !== undefined && v !== ''));
  if (action === 'storySkip') b.skip = p.on; if (action === 'storyRetry') Object.assign(b, { status: 'wait', error: null });
  if (action === 'storyCfg') for (const k of ['on', 'hour', 'nets']) if (p[k] !== undefined) cfg[k] = p[k];
  if (action === 'storyBg') cfg.bgs = p.remove ? cfg.bgs.filter(u => u !== p.remove) : [...cfg.bgs, 'data:image/jpeg;base64,' + p.data];
  return list();
}
