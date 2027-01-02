// كارت «ستوري الخطة» في تاب «النشر»: شكل كل ستوري جاي قبل ما ينزل، وتعديله أو وقفه، وتشغيل النشر التلقائي وإعداداته.
// الرسم والجدولة والمتابعة كلها في السيرفر (functions/src/studio/stories.js)، والشاشة بتعرض اللي هينزل بالظبط.
import { h, card, empty, brandLogoUrl } from '../../core/ui.js';
import { uiConfirm, uiError } from '../../core/dialog.js';
import { undoToast } from '../../core/undo.js';

const NET = { instagram: ['📸', 'إنستجرام'], facebook: ['📘', 'فيسبوك'], snapchat: ['👻', 'سناب'] };
const TPL = [['', 'تلقائي من كلام الخطة'], ['poll', 'سؤال واختيارات'], ['ask', 'سؤال مفتوح'], ['product', 'منتج'], ['text', 'كلام']];
const LOOK = [['', 'تلقائي (بالدور)'], ['dark', 'غامق'], ['light', 'فاتح'], ['photo', 'صورة المنتج']];
const STATE = { wait: ['مستني ميعاده', ''], scheduled: ['متجدول', 'ok'], published: ['نزل', 'ok'], off: ['مش هينزل', ''], missing: ['ناقص', 'err'], error: ['ماتجدولش', 'err'], failed: ['مانزلش', 'err'], check: ['محتاج تبص عليه', 'err'] };
const DAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
const clock = n => `${n % 12 || 12} ${n < 12 ? 'ص' : 'م'}`;
const dayOf = d => `${DAYS[new Date(d + 'T12:00:00Z').getUTCDay()]} ${+d.slice(8)}/${+d.slice(5, 7)}`;
const SHOW = 8;
// الستوري اللي المنصة بتنزّله لوحدها مابيقفش في «مطلوب مني» عند مسؤول النشر
export const autoStory = (brand, p, today) => brand?.modules?.content?.stories?.on === true && p.stage === 'ready' && p.content_type === 'ستوري' && !p.campaign && String(p.publish_date || '').slice(0, 10) >= today;

// خلفية البراند: بتتقص لمقاس الستوري قبل الرفع
async function shrinkBg(file) {
  const url = URL.createObjectURL(file);
  try {
    const im = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('الملف ده مش صورة.')); i.src = url; });
    const c = h('canvas', { width: 1080, height: 1920 }), k = Math.max(1080 / im.naturalWidth, 1920 / im.naturalHeight), w = im.naturalWidth * k, t = im.naturalHeight * k;
    c.getContext('2d').drawImage(im, (1080 - w) / 2, (1920 - t) / 2, w, t); return c.toDataURL('image/jpeg', .88).split(',')[1];
  } finally { URL.revokeObjectURL(url); }
}

export async function storiesCard({ store, brand, viewAs }, { onChange = () => {} } = {}) {
  const box = h('div'), call = async (action, payload = {}) => (await store.call('studio', { brandId: brand.id, action, payload })).data;
  const logo = () => { const u = brandLogoUrl(brand); try { const x = new URL(u, location.href).href; return /^https:/.test(x) ? x : ''; } catch { return ''; } };
  let S, all = false;
  const redraw = r => { S = r; if (brand.modules?.content) brand.modules.content.stories = { ...brand.modules.content.stories, ...r.cfg }; draw(); onChange(); };
  const send = async (action, payload) => { const r = await call(action, payload); redraw(r); if (r.busy) uiError('التعديل اتحفظ، وهيوصل للمتجدول خلال نص ساعة.', { title: 'اتحفظ', tone: 'info' }); return r; };
  const press = (label, fn, cls = '') => { const b = h('button', { type: 'button', class: 'soc-b ' + cls, onclick: async () => { b.disabled = true; try { await fn(); } catch (e) { uiError(e.message); } b.disabled = false; } }, label); return b; };

  // الصور بتتطلب أول ما الستوري يبان على الشاشة، 3 في المرة
  let wait = [], busy = false;
  const pull = async () => { if (busy || !wait.length) return; busy = true; const l = wait.splice(0, 3);
    try { const r = await call('storyArt', { ids: l.map(x => x.it.id) }); for (const { it, el } of l) { if (r[it.id]) { it.img = r[it.id]; el.replaceChildren(pic(it)); } else el.textContent = 'مفيش صورة'; } } catch (e) { for (const { el } of l) el.textContent = '⚠️ الصورة مااتعملتش'; console.warn('story art', e.message); }
    busy = false; pull(); };
  const io = new IntersectionObserver(es => { for (const e of es) if (e.isIntersecting) { io.unobserve(e.target); wait.push({ it: e.target._it, el: e.target }); } pull(); }, { rootMargin: '150px' });
  const pic = it => h('img', { src: it.img, alt: it.question || 'ستوري', loading: 'lazy' });
  const shot = it => { const el = h('div', { class: 'st-pic' }, it.img ? pic(it) : it.missing ? '✍️' : viewAs ? '' : 'بيجهّز…'); if (!it.img && !it.missing && !viewAs) { el._it = it; io.observe(el); } return el; };

  function edit(it) {
    const d = h('dialog', { class: 'sw-dlg st-dlg' }), close = () => { d.close(); d.remove(); }, sel = (l, v) => h('select', { onchange: () => show() }, l.map(([k, t]) => h('option', { value: k, selected: (v || '') === k }, t)));
    const tpl = sel(TPL, it.ov.tpl), lk = sel(LOOK, it.ov.look), q = h('textarea', { rows: 3, maxlength: 220, class: 'no-dialect' }, it.question), cta = h('input', { type: 'text', maxlength: 60, class: 'no-dialect', value: it.call });
    const ops = [0, 1, 2, 3].map(i => h('input', { type: 'text', maxlength: 60, class: 'no-dialect', placeholder: `الاختيار ${i + 1}${i > 1 ? ' (اختياري)' : ''}`, value: it.options[i] || '' }));
    const view = h('div', { class: 'st-pic big' }, it.img ? pic(it) : ''), msg = h('p', { class: 'small', role: 'status' }), opRow = h('div', { class: 'f' }, h('span', {}, 'الاختيارات'), h('div', { class: 'st-ops' }, ops)), field = (l, el) => h('label', { class: 'f' }, h('span', {}, l), el);
    const first = { q: q.value, cta: cta.value, ops: ops.map(o => o.value).join('|') };
    // اللي مااتغيرش بيفضل تابع لكلام الخطة: لو الخطة اتعدلت الستوري يتعدل معاها
    const ov = () => ({ tpl: tpl.value, look: lk.value, question: q.value !== first.q ? q.value : it.ov.question, call: cta.value !== first.cta ? cta.value : it.ov.call, options: ops.map(o => o.value).join('|') !== first.ops ? ops.map(o => o.value) : it.ov.options });
    let n = 0, tm; const show = () => { opRow.hidden = !['', 'poll'].includes(tpl.value); clearTimeout(tm); tm = setTimeout(async () => { const k = ++n; msg.className = 'small muted'; msg.textContent = 'بيرسم الشكل…';
      try { const r = await call('storyDraw', { id: it.id, ov: ov() }); if (k !== n) return; msg.textContent = r.missing ? '⚠️ ' + r.missing : r.noPic ? 'صورة المنتج مافتحتش من المتجر دلوقتي، فالستوري من غيرها.' : ''; save.disabled = !!r.missing; if (r.img) view.replaceChildren(h('img', { src: r.img, alt: 'شكل الستوري' })); }
      catch (e) { if (k === n) msg.textContent = '⚠️ ' + e.message; } }, 700); };
    for (const x of [q, cta, ...ops]) x.addEventListener('input', show);
    const done = async (b, o) => { b.disabled = true; try { await send('storySet', { id: it.id, ov: o }); close(); } catch (e) { b.disabled = false; msg.className = 'small err'; msg.textContent = '⚠️ ' + e.message; } };
    const save = h('button', { type: 'button', class: 'btn primary', onclick: () => done(save, ov()) }, 'احفظ'), plan = Object.keys(it.ov).length ? h('button', { type: 'button', class: 'btn', onclick: () => done(plan, {}) }, 'رجّعه لكلام الخطة') : null;
    opRow.hidden = !['', 'poll'].includes(it.ov.tpl || '');
    d.append(h('div', { class: 'st-head' }, h('b', {}, `ستوري ${dayOf(it.date)}`), h('button', { type: 'button', class: 'btn small', onclick: close }, 'إغلاق ✕')),
      h('div', { class: 'st-edit' }, view, h('div', {}, field('القالب', tpl), field('الشكل', lk), field('السؤال أو الكلام', q), opRow, field('السطر اللي تحت', cta), msg, h('div', { class: 'chips' }, save, plan))));
    d.addEventListener('close', () => d.remove()); document.body.append(d); d.showModal(); if (!it.img) show();
  }

  const row = it => {
    const [label, tone] = STATE[it.status] || [it.status, ''], can = S.canEdit && !viewAs, acts = [], late = it.status === 'published';
    if (can && !late && !it.own && !it.skip) acts.push(press('✏️ عدّل', async () => edit(it)));
    if (can && !late && !it.skip && !['failed', 'check'].includes(it.status)) acts.push(press('ماينزلش', async () => { await send('storySkip', { id: it.id, on: true }); undoToast('الستوري ده مش هينزل', () => send('storySkip', { id: it.id, on: false })); }));
    if (can && it.skip && !late) acts.push(press('↩️ رجّعه', () => send('storySkip', { id: it.id, on: false })));
    if (can && ['failed', 'check', 'error'].includes(it.status)) acts.push(press('🔁 حاول تاني', async () => { if (await uiConfirm('ننزّل الستوري ده تاني؟\nبص على الحساب الأول: لو كان نزل خلاص هيتكرر.', { ok: 'انشر تاني' })) await send('storyRetry', { id: it.id }); }));
    return h('li', { class: 'st-item' + (it.skip ? ' off' : '') }, shot(it), h('div', { class: 'st-info' }, h('b', {}, dayOf(it.date)), h('small', { class: 'muted' }, clock(+it.when.slice(11, 13)) + (+it.when.slice(14, 16) ? '' + it.when.slice(13, 16) : '')),
      h('span', { class: 'pill ' + tone }, S.cfg.on || it.status !== 'wait' ? label : 'مستني التشغيل'), it.own ? h('small', { class: 'muted' }, 'تصميم مرفوع من الفريق') : null,
      it.missing ? h('small', { class: 'err' }, it.missing) : it.error && !it.skip && !late ? h('small', { class: 'err' }, it.error) : null, acts.length ? h('div', { class: 'chips' }, acts) : null));
  };

  function settings() {
    const hour = h('select', { onchange: () => save({ hour: +hour.value }) }, Array.from({ length: 24 }, (_, i) => h('option', { value: i, selected: i === S.cfg.hour }, clock(i))));
    const nets = Object.entries(NET).map(([k, [ic, n]]) => { const b = h('input', { type: 'checkbox', checked: S.cfg.nets.includes(k), onchange: () => save({ nets: nets.filter(x => x.b.checked).map(x => x.k) }) }); return { k, b, el: h('label', { class: 'chip' }, b, ` ${ic} ${n}`, S.can.includes(k) ? null : h('small', { class: 'muted' }, ' (مش متربوط)')) }; });
    const save = async x => { try { await send('storyCfg', { ...x, logo: logo() }); } catch (e) { uiError(e.message); draw(); } };
    const file = h('input', { type: 'file', accept: 'image/*', hidden: true, onchange: async () => { const f = file.files[0]; file.value = ''; if (!f) return; try { await send('storyBg', { data: await shrinkBg(f) }); } catch (e) { uiError(e.message); } } });
    return h('details', { class: 'st-set', open: openSet, ontoggle: e => { openSet = e.target.open; } }, h('summary', {}, '⚙️ الميعاد والمنصات والخلفيات'),
      h('label', { class: 'f' }, h('span', {}, 'ساعة النزول (بتوقيت الرياض)'), hour), h('div', { class: 'f' }, h('span', {}, 'ينزل على'), h('div', { class: 'chips' }, nets.map(x => x.el))),
      h('div', { class: 'f' }, h('span', {}, 'خلفيات البراند'), h('small', { class: 'muted' }, 'من غيرها بنستخدم ألوان البراند ولوجوه. لو رفعت خلفية، الكلام بيتكتب عليها، ولو أكتر من واحدة بيتبدّلوا.'),
        h('div', { class: 'st-bgs' }, S.cfg.bgs.map(u => h('div', {}, h('img', { src: u, alt: 'خلفية' }), press('🗑️', async () => { if (await uiConfirm('تمسح الخلفية دي؟ الستوري اللي لسه مانزلش هيتغيّر شكله.', { ok: 'امسح', danger: true })) await send('storyBg', { remove: u }); }))),
          S.cfg.bgs.length < 6 ? press('➕ ارفع خلفية', async () => file.click()) : null, file)));
  }
  let openSet = false;
  function draw() {
    io.disconnect(); wait = [];
    const can = S.canEdit && !viewAs, left = S.items.filter(i => i.status !== 'published'), names = S.nets.map(n => `${(NET[n.net] || [])[1] || n.net} ${n.hand ? `(مهمة على ${n.name})` : n.name}`).join('، '), list = all ? S.items : S.items.slice(0, SHOW);
    const turn = can ? S.cfg.on ? press('⏸️ وقّف النشر التلقائي', async () => { if (await uiConfirm('توقّف نشر الستوري لوحده؟ اللي متجدول ولسه مانزلش هيتلغي.', { ok: 'وقّف' })) await send('storyCfg', { on: false }); })
      : press('▶️ شغّل النشر التلقائي', async () => { if (await uiConfirm(`تشغّل نشر الستوري لوحده؟\nفيه ${left.length} ستوري جاهز في الخطة، وكل واحد هينزل فعلًا في يومه الساعة ${clock(S.cfg.hour)} على: ${names}. تقدر توقفه في أي وقت.`, { ok: 'شغّل' })) await send('storyCfg', { on: true, logo: logo() }); }, 'go') : null;
    if (turn && !S.cfg.on && !S.nets.length) turn.disabled = true;
    box.replaceChildren(card('📱 ستوري الخطة',
      h('p', { class: 'small' }, S.cfg.on ? h('b', { class: 'ok' }, '● شغال. ') : h('b', {}, '○ واقف. '), S.nets.length ? `كل ستوري معتمد في الخطة بينزل في يومه الساعة ${clock(S.cfg.hour)} على ${names}.` : 'مفيش حساب متربوط يقبل ستوري. اربط إنستجرام أو فيسبوك أو سناب من إدارة البراند ← السوشيال.'),
      h('p', { class: 'small muted' }, 'السؤال والاختيارات مكتوبين جوه الصورة والمتابع بيرد برقم اختياره، لأن الربط الرسمي مع المنصات مابيسمحش بزرار التصويت.'),
      turn ? h('div', { class: 'chips' }, turn) : null, can ? settings() : null,
      S.items.length ? h('ul', { class: 'st-grid' }, list.map(row)) : empty('مفيش ستوري معتمد جاي في الخطة.'),
      S.items.length > SHOW && !all ? h('div', { class: 'chips' }, press(`اعرض الباقي (${S.items.length - SHOW})`, async () => { all = true; draw(); })) : null));
  }
  try { S = await call('stories'); draw(); } catch (e) { box.replaceChildren(card('📱 ستوري الخطة', h('p', { class: 'small err' }, '⚠️ ' + e.message))); }
  return box;
}
