// إدارة البراند ← خصائص البراند: مقترحات، الشكل (اللوجو والألوان والاسم)، إيه يظهر من الأقسام، وإعدادات الأقسام.
// كل تغيير بيتحفظ لوحده من السيرفر (brandSetup ← trait*) ومعاه «تراجع». القواعد والاقتراحات نفسها في shared/brand-traits.js.
import { h, card, langSelect, brandLogo, brandLogoUrl, brandMark, applyTheme, LOGO_CHOICES } from '../core/ui.js';
import { uiConfirm, uiError } from '../core/dialog.js';
import { undoToast } from '../core/undo.js';
import { ownerCan } from '../core/permissions.js';
import { setCurrency } from '../core/currency.js';
import { brandHas, CAPABILITY_LABELS } from '../connectors/index.js';
import { moduleById, navOf, modLabel } from './index.js';
import { SECTIONS, FIELDS, PALETTES, CURRENCIES, DEFAULT_LOOK, LOGO_MAX, sectionShown, sectionHidden, readable, darken, pickColors, suggest } from '../shared/brand-traits.js';

const CUR = { SAR: 'ريال سعودي', AED: 'درهم إماراتي', KWD: 'دينار كويتي', QAR: 'ريال قطري', BHD: 'دينار بحريني', OMR: 'ريال عماني', EGP: 'جنيه مصري', USD: 'دولار' };
const nameOf = (b, id) => { const m = moduleById(id); return id === 'products' ? navOf(m).name : modLabel(b, m); };
export const canSection = (member, b, id) => id !== 'accounting' || !!(member?.isAdmin || member?.isOwner) || ownerCan(member, b.id, 'accounting');
const missing = (b, id) => (moduleById(id === 'channels' ? 'orders' : id).requires || []).filter(c => !brandHas(b, c));

const loadImg = (src, cors) => new Promise((ok, no) => { const im = new Image(); if (cors) im.crossOrigin = 'anonymous'; im.onload = () => ok(im); im.onerror = () => no(new Error('الصورة ماتقريتش. جرّب صورة PNG أو JPG.')); im.src = src; });
const paint = (im, max, type) => { const s = Math.min(1, max / Math.max(im.width || max, im.height || max)), c = document.createElement('canvas');
  c.width = Math.max(1, Math.round((im.width || max) * s)); c.height = Math.max(1, Math.round((im.height || max) * s));
  const x = c.getContext('2d'); if (type === 'image/jpeg') { x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); } x.drawImage(im, 0, 0, c.width, c.height); return c; };
// صورة اللوجو بتتصغّر على الجهاز قبل ما تتحفظ، والشفافية بتفضل لو الحجم سمح
async function shrink(file) {
  const url = URL.createObjectURL(file);
  try {
    const im = await loadImg(url);
    for (const [type, sizes] of [['image/webp', [320, 256, 192]], ['image/png', [320, 256, 192, 128, 96]], ['image/jpeg', [256, 192, 128]]])
      for (const n of sizes) { const s = paint(im, n, type).toDataURL(type, .9); if (s.startsWith(`data:${type};`) && s.length <= LOGO_MAX) return s; }
    throw new Error('الصورة تقيلة. جرّب صورة أبسط.');
  } finally { URL.revokeObjectURL(url); }
}
// ألوان اللوجو. رابط من موقع مابيسمحش بالقراية = من غير اقتراح ألوان
const seen = new Map();
const logoColors = u => { if (!u) return Promise.resolve(null); if (!seen.has(u)) seen.set(u, loadImg(u, /^https:/.test(u)).then(im => { const c = paint(im, 64); return pickColors(c.getContext('2d').getImageData(0, 0, c.width, c.height).data); }).catch(() => null)); return seen.get(u); };

const tipsFor = async ({ b, member, team }) => { const all = suggest(b, { logo: !!brandLogoUrl(b), colors: await logoColors(brandLogoUrl(b)), team: await team, has: c => brandHas(b, c), can: id => canSection(member, b, id) && !missing(b, id).length, nameOf: id => nameOf(b, id) });
  const off = new Set(b.tipsOff || []); return { on: all.filter(t => !off.has(t.id)), off: all.filter(t => off.has(t.id)) }; };
export const tipsCount = o => tipsFor({ ...o, b: o.brand }).then(t => t.on.length);

let lastToast = null;
export async function traitsView({ store, member, brand: b, team, ro, onChange = () => {}, refresh = () => {} }) {
  const root = h('div', { class: 'bx' });
  b.identity ||= {}; b.modules ||= {};
  const send = async d => { const r = await store.call('brandSetup', { brandId: b.id, ...d }); Object.assign(b, r.brand); applyTheme(b); setCurrency(b.currency); };
  // full: التغيير بيبان في قايمة المنصة (الاسم، اللوجو، الأقسام) فالشاشة كلها بتتعاد من غير ما المكان يتحرك
  const after = async full => { if (full) { const y = window.scrollY; await refresh(); let n = 0; const back = () => { window.scrollTo(0, y); if (Math.abs(window.scrollY - y) > 2 && n++ < 40) setTimeout(back, 50); }; back(); } else { onChange(); await draw(); } };
  let busy = false;
  // شريط تراجع واحد في المرة (آخر تغيير)، عشان مايغطوش الشاشة على الموبايل
  const toast = (text, undo) => { lastToast?.(); lastToast = undoToast(text, undo); };
  const run = async (fn, full) => { if (busy) return false; busy = true; root.classList.add('busy'); try { await fn(); await after(full); return true; } catch (e) { applyTheme(b); uiError(e.message); await draw(); return false; } finally { busy = false; root.classList.remove('busy'); } };
  const was = k => ['name', 'tagline', 'currency', 'lang'].includes(k) ? b[k] || (k === 'currency' ? 'SAR' : k === 'lang' ? 'eg' : '') : b.identity[k] || DEFAULT_LOOK[k] || '';
  const setLook = async (set, text, full = true) => { const old = Object.fromEntries(Object.keys(set).map(k => [k, was(k)]));
    if (await run(() => send({ action: 'traitLook', set }), full)) toast(text, async () => { await send({ action: 'traitLook', set: old }); await after(full); }); };
  const setSection = async (id, on) => { const n = nameOf(b, id);
    if (await run(() => send({ action: 'traitSection', id, on }), true)) toast(on ? `«${n}» ظاهر دلوقتي` : `«${n}» اختفى من القايمة`, async () => { await send({ action: 'traitSection', id, on: !on }); await after(true); }); };
  const setField = async (mod, field, value, label) => { const old = b.modules[mod]?.[field] ?? '';
    if (await run(() => send({ action: 'traitField', mod, field, value }), field === 'label')) toast(`اتحفظ: ${label}`, async () => { await send({ action: 'traitField', mod, field, value: old }); await after(field === 'label'); }); };
  const setTip = async (t, off) => { if (await run(() => send({ action: 'traitTip', id: t.id, off })) && off) toast('الاقتراح اتشال', async () => { await send({ action: 'traitTip', id: t.id, off: false }); await after(); }); };

  const file = h('input', { type: 'file', accept: 'image/*', hidden: true, onchange: async () => { const f = file.files[0]; file.value = ''; if (!f) return;
    let s; try { s = await shrink(f); } catch (e) { return uiError(e.message); } setLook({ logoUrl: s }, 'اللوجو اتغيّر'); } });
  const open = k => { if (k === 'logo') return file.click(); const el = root.querySelector(`[data-k="${k}"]`); el?.closest('details')?.setAttribute('open', ''); el?.scrollIntoView({ block: 'center' }); el?.focus({ preventScroll: true }); };
  const act = t => t.act.open ? open(t.act.open) : t.act.look ? setLook(t.act.look, 'الألوان اتغيّرت') : setSection(t.act.section, t.act.on);
  const dots = c => h('span', { class: 'bx-dots' }, [c.primary, c.accent].filter(Boolean).map(x => h('i', { style: { background: x } })));

  const tipRow = (t, off) => h('li', { class: 'bx-tip' }, h('span', { class: 'ic' }, t.icon), h('div', { class: 'bx-tt' }, h('b', {}, t.title), t.act.look ? [' ', dots(t.act.look)] : null, h('small', { class: 'muted' }, t.why)),
    h('div', { class: 'chips' }, off ? h('button', { type: 'button', class: 'btn small', onclick: () => setTip(t, false) }, 'رجّعه') : [h('button', { type: 'button', class: 'btn small' + (t.id === 'contrast' ? '' : ' primary'), onclick: () => act(t) }, t.ok), h('button', { type: 'button', class: 'btn small', onclick: () => setTip(t, true) }, 'مش عايزه')]));
  function tipsCard(tips) {
    const [top, rest] = [tips.on.slice(0, 3), tips.on.slice(3)];
    return card('💡 مقترحات ليك', top.length ? h('ul', { class: 'bx-tips' }, top.map(t => tipRow(t))) : h('p', { class: 'pos small' }, '✓ كله مظبوط، مفيش مقترحات دلوقتي.'),
      rest.length ? h('details', {}, h('summary', { class: 'small' }, `باقي المقترحات (${rest.length})`), h('ul', { class: 'bx-tips' }, rest.map(t => tipRow(t)))) : null,
      tips.off.length ? h('details', {}, h('summary', { class: 'small muted' }, `اللي شلته (${tips.off.length})`), h('ul', { class: 'bx-tips' }, tips.off.map(t => tipRow(t, true)))) : null);
  }

  function lookCard() {
    const I = b.identity, P = I.primary || DEFAULT_LOOK.primary, A = I.accent || DEFAULT_LOOK.accent, url = brandLogoUrl(b);
    const text = (k, label, hint, full) => h('label', { class: 'field' }, h('span', {}, label), h('input', { 'data-k': k, value: b[k] || '', placeholder: hint, maxlength: k === 'name' ? 60 : 120, onchange: e => setLook({ [k]: e.target.value }, `${label} اتغيّر`, full) }));
    const side = h('div', { class: 'bx-side', style: { background: P } }, h('span', { class: 'bx-row' }, brandLogo(b, 30), h('b', {}, b.name)), h('span', { class: 'bx-on', style: { boxShadow: `inset -3px 0 0 ${A}` } }, '🏠 الرئيسية'), h('span', {}, '🏪 المنصات'));
    const btn = h('span', { class: 'bx-btn', style: { background: P } }, 'زرار أساسي'), tag = h('span', { class: 'bx-tag', style: { background: A } }, 'علامة');
    const warn = h('p', { class: 'small err', hidden: readable(P) }, '⚠️ اللون فاتح والكتابة عليه بيضا، فهتبقى صعبة القراية. ', h('button', { type: 'button', class: 'btn small', onclick: () => setLook({ primary: darken(b.identity.primary) }, 'اللون الأساسي اتغمّق') }, 'غمّقه'));
    const live = (k, v) => { applyTheme({ identity: { primary: P, accent: A, [k]: v } }); if (k === 'primary') { side.style.background = btn.style.background = v; warn.hidden = readable(v); warn.lastChild.hidden = true; } else { tag.style.background = v; side.children[1].style.boxShadow = `inset -3px 0 0 ${v}`; } };
    const color = (k, label, v) => h('label', { class: 'bx-color' }, h('input', { type: 'color', value: v, oninput: e => live(k, e.target.value), onchange: e => setLook({ [k]: e.target.value }, `${label} اتغيّر`) }), h('span', {}, label, h('small', { class: 'muted', dir: 'ltr' }, v)));
    const same = (p, a) => p === P.toLowerCase() && a === A.toLowerCase();
    const bgs = [['', 'أبيض'], [P, 'لون البراند'], ['transparent', 'من غير خلفية']];
    return card('🎨 شكل البراند', h('div', { class: 'bx-look' },
      h('div', { class: 'bx-form' },
        h('div', { class: 'bx-row bx-logo' }, brandLogo(b, 72), h('div', { class: 'chips' }, h('button', { type: 'button', class: 'btn', onclick: () => file.click() }, url ? '🖼️ غيّر اللوجو' : '🖼️ ارفع اللوجو'),
          I.logoUrl ? h('button', { type: 'button', class: 'btn', onclick: () => setLook({ logoUrl: '' }, 'اللوجو اتشال') }, 'شيله') : null, file)),
        I.logoUrl ? h('div', { class: 'chips' }, h('small', { class: 'muted' }, 'ورا اللوجو:'), bgs.map(([v, l]) => h('button', { type: 'button', class: 'btn small' + ((I.logoBg || '') === v ? ' on' : ''), 'aria-pressed': String((I.logoBg || '') === v), onclick: () => setLook({ logoBg: v }, 'خلفية اللوجو اتغيّرت') }, l))) : null,
        h('div', { class: 'bx-grid' }, text('name', 'اسم البراند', '', true), text('tagline', 'وصف قصير', 'زي: عطور وعود وبخور', false),
          h('label', { class: 'field' }, h('span', {}, 'لغة المنصة للبراند وفريقه'), langSelect(b.lang || 'eg', { onchange: e => setLook({ lang: e.target.value }, 'لغة البراند اتغيّرت'), title: 'بتظهر لكل اللي في البراند، إلا اللي اختار لغة لنفسه' })),
          h('label', { class: 'field' }, h('span', {}, 'العملة'), h('select', { onchange: async e => { const v = e.target.value; if (await uiConfirm(`تغيّر عملة ${b.name} لـ${CUR[v]}؟ الأرقام القديمة مابتتحوّلش، بتتعرض بالعملة الجديدة بس.`, { ok: 'غيّر العملة' })) setLook({ currency: v }, 'العملة اتغيّرت'); else e.target.value = b.currency || 'SAR'; } }, CURRENCIES.map(c => h('option', { value: c, selected: (b.currency || 'SAR') === c }, CUR[c]))))),
        h('h4', {}, 'الألوان'), h('div', { class: 'bx-row' }, color('primary', 'اللون الأساسي', P), color('accent', 'لون التمييز', A)), warn,
        h('div', { class: 'bx-pals' }, PALETTES.map(([n, p, a]) => h('button', { type: 'button', class: same(p, a) ? 'on' : '', 'aria-pressed': String(same(p, a)), onclick: () => same(p, a) || setLook({ primary: p, accent: a }, `الألوان بقت «${n}»`) }, dots({ primary: p, accent: a }), n))),
        h('details', {}, h('summary', { class: 'small' }, 'الرمز الاحتياطي (لو مفيش لوجو أو ماحمّلش)'), h('div', { class: 'logo-pick' }, LOGO_CHOICES.map(x => h('button', { type: 'button', class: brandMark(b) === x ? 'on' : '', 'aria-label': `الرمز ${x}`, onclick: () => setLook({ logo: x }, 'الرمز اتغيّر') }, x))))),
      h('div', { class: 'bx-prev' }, h('small', { class: 'muted' }, 'معاينة'), h('div', { class: 'bx-mock' }, side, h('div', { class: 'bx-page' }, h('b', {}, b.name), h('small', { class: 'muted' }, b.tagline || 'الوصف القصير بيبان هنا'), h('span', { class: 'bx-row' }, btn, tag))))));
  }

  function sectionsCard() {
    const row = id => { const on = sectionShown(b, id), m = moduleById(id), need = on ? [] : missing(b, id), inside = m.parent && sectionHidden(b, m.parent), noOld = m.status === 'legacy' && !b.modules[id]?.legacyUrl;
      const note = need.length ? 'محتاج قناة فيها: ' + need.map(c => CAPABILITY_LABELS[c] || c).join('، ') : inside ? `جوه «${nameOf(b, m.parent)}» وهو مخفي` : m.parent ? `تاب جوه «${nameOf(b, m.parent)}»` : '';
      return h('label', { class: 'bx-sec' + (on ? '' : ' off') }, h('span', { class: 'ic' }, id === 'products' ? navOf(m).icon : m.icon), h('span', { class: 'bx-tt' }, h('b', {}, nameOf(b, id)), h('small', { class: 'muted' }, note || (on ? 'ظاهر' : 'مخفي'))),
        h('input', { type: 'checkbox', role: 'switch', class: 'bx-sw', checked: on, disabled: ro || noOld || need.length > 0, 'aria-label': `إظهار ${nameOf(b, id)}`, onchange: e => setSection(id, e.target.checked) })); };
    return card('👁️ إيه اللي يظهر', h('p', { class: 'muted small' }, 'القسم اللي تقفله بيختفي من قايمة كل الفريق في البراند ده. بياناته والسحب من المتجر شغالين، وترجّعه من هنا في أي وقت.'),
      h('div', { class: 'bx-secs' }, SECTIONS.filter(id => canSection(member, b, id)).map(row)));
  }

  function fieldsCard() {
    const groups = Object.keys(FIELDS).filter(id => sectionShown(b, id) && canSection(member, b, id));
    if (!groups.length) return null;
    return card('⚙️ خصائص الأقسام', groups.map(id => h('details', { class: 'bx-set' }, h('summary', {}, moduleById(id).icon, ' ', nameOf(b, id)), h('div', { class: 'bx-grid' }, FIELDS[id].map(k => { const f = moduleById(id).config.find(x => x.id === k), v = b.modules[id]?.[k];
      return f.type === 'bool' ? h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: v ?? !!f.def, onchange: e => setField(id, k, e.target.checked, f.label) }), h('span', {}, f.label))
        : h('label', { class: 'field' }, h('span', {}, f.label), h('input', { 'data-k': `${id}.${k}`, value: v || '', dir: f.dir || 'ltr', onchange: e => setField(id, k, e.target.value, f.label) })); })))));
  }

  async function draw() {
    const opened = [...root.querySelectorAll('details.bx-set')].filter(d => d.open).map(d => d.querySelector('summary').textContent);
    root.replaceChildren(...[tipsCard(await tipsFor({ b, member, team })), lookCard(), sectionsCard(), fieldsCard()].filter(Boolean));
    root.querySelectorAll('details.bx-set').forEach(d => { d.open = opened.includes(d.querySelector('summary').textContent); });
    if (ro) root.querySelectorAll('input, select, button').forEach(x => { x.disabled = true; });
  }
  await draw(); return root;
}
