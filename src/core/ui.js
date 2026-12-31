// أدوات واجهة صغيرة من غير مكتبات.
import { LANGS, langOf } from '../shared/lang.js';
import { uiConfirm } from './dialog.js';
import { curCode } from './currency.js';

// لينك آمن: أي لينك جاي من بيانات (منتج، طلب، إعدادات) مايشغّلش كود لو حد كتبه javascript: أو data:text/html.
// المسموح: http(s)، mailto/tel/wa، لينكات المنصة (# أو نسبي)، blob:، وصور data:image.
export const safeHref = v => {
  const u = String(v ?? '').trim();
  const scheme = u.replace(/[\u0000-\u0020]/g, '').match(/^([a-z][a-z0-9+.-]*):/i)?.[1]?.toLowerCase();
  if (!scheme || ['http', 'https', 'mailto', 'tel', 'blob', 'whatsapp'].includes(scheme)) return u;
  if (scheme === 'data' && /^data:image\/(png|jpe?g|gif|webp);/i.test(u)) return u;
  return null;
};
const URL_ATTRS = new Set(['href', 'src', 'action', 'formaction', 'xlink:href']);

export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k === 'class') el.className = v;
    else if (URL_ATTRS.has(k)) { const u = safeHref(v); if (u != null) el.setAttribute(k, u); }
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat(Infinity)) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

export const money = (n, cur = curCode()) =>
  new Intl.NumberFormat('ar-EG-u-nu-latn', { style: 'currency', currency: cur, maximumFractionDigits: 0 }).format(n || 0);

export const dateShort = iso => iso ? new Intl.DateTimeFormat('ar-EG-u-nu-latn', { day: 'numeric', month: 'short' }).format(new Date(iso)) : '';

// اختيار اللغة. inherit: كلام أول اختيار («زي لغة البراند»)، ومن غيره لازم لغة
export const langSelect = (value, { inherit = null, ...attrs } = {}) => h('select', attrs, inherit ? h('option', { value: '', selected: !langOf(value) }, inherit) : null,
  LANGS.map(l => h('option', { value: l.id, selected: value === l.id }, l.name)));

export function card(title, ...body) {
  return h('section', { class: 'card' }, title && h('h3', {}, title), ...body);
}

// دايرة الشخص: صورته من «حسابي»، ولو مفيش (أو ماحمّلتش) أول حرف من اسمه
export function face(name, photo, style = null) {
  const letter = [...String(name || '?').trim()][0] || '?', el = h('span', { class: 'av no-dialect', style, 'aria-hidden': 'true' });
  if (photo) el.append(h('img', { src: photo, alt: '', onerror: () => el.replaceChildren(letter) })); else el.append(letter);
  return el;
}

export function empty(text) { return h('div', { class: 'empty' }, text); }

// لون البراند بيتطبق على الواجهة كلها لما تبدّل بينهم
export function applyTheme(brand) {
  const s = document.documentElement.style;
  s.setProperty('--brand', brand?.identity?.primary || '#2b2f36');
  s.setProperty('--accent', brand?.identity?.accent || '#c9a227');
}

// رمز البراند: الإيموجي اللي اختاره، ولو مفيش يبقى أول حرف من اسمه.
export const brandMark = b => b?.identity?.logo || (b?.name || '?').trim().charAt(0);
// لوجو البراند الحقيقي (صورة). البراند يقدر يحط رابط لوجو من إعداداته (identity.logoUrl)،
// ولأرض الأجداد وبروق فيه لوجو افتراضي: لوجو متجر سلة، ولوجو موقع بروق.
const KNOWN_LOGOS = { ajdad: ['https://cdn.salla.sa/xQAQo/msGLWGJRwmWMhNmz7RNwn0aqpy70FNOvonPSChL6.png', '#5a4e42'], broaq: ['assets/brands/broaq.png', '#fff'] };
export const brandLogoUrl = b => b?.identity?.logoUrl || KNOWN_LOGOS[b?.id]?.[0] || '';
const logoBg = b => b?.identity?.logoBg || (b?.identity?.logoUrl ? '#fff' : KNOWN_LOGOS[b?.id]?.[1]) || '#fff';
export function brandLogo(b, size = 28) {
  const txt = () => h('span', { class: 'blogo blogo-t', style: { width: size + 'px', height: size + 'px', fontSize: Math.round(size * .55) + 'px', background: b?.identity?.primary || '#2b2f36' } }, brandMark(b));
  const u = brandLogoUrl(b);
  if (!u) return txt();
  const img = h('img', { class: 'blogo', src: u, alt: b?.name || '', width: size, height: size, loading: 'lazy', style: { background: logoBg(b), width: size + 'px', height: size + 'px' } });
  img.addEventListener('error', () => img.replaceWith(txt()), { once: true });
  return img;
}
// اسم البراند في القوايم النصية (من غير صور): الرمز بس لو مفيش لوجو
export const brandLabel = b => brandLogoUrl(b) ? b.name : `${brandMark(b)} ${b.name}`;
// رموز بتظهر على كل الأجهزة (ويندوز وأندرويد وآيفون القديم)
export const LOGO_CHOICES = ['🏺','🌙','⭐','🌿','🌹','🌸','🍃','🔥','💎','👑','🕌','🐪','🌴','☕','🍯','🧴','💐','🎁','🛍️','📦','🏷️','🦅','🐎','🌾','🍂','🌺','✨','💫','🌟','⚜️','🔱','🎯'];

// حماية المكتوب في أي حوار <dialog>: لو اتكتب فيه حاجة وماتحفظتش، Esc أو زرار «إغلاق» يسألوا الأول.
// (الحفظ الناجح بيقفل الحوار من الكود مباشرة، فمابيعدّيش من هنا.)
if (typeof document !== 'undefined' && typeof document.addEventListener === 'function' && !globalThis.__mahalDlgGuard) {
  globalThis.__mahalDlgGuard = true;
  const ask = () => uiConfirm('تقفل من غير حفظ؟ فيه كتابة ماتحفظتش وهتضيع.', { ok: 'اقفل من غير حفظ', cancel: 'كمّل كتابة', danger: true });
  const dlgOf = t => t?.closest?.('dialog:not(.mdlg)'); // رسايل المنصة نفسها (dialog.js) برّه الحماية
  const touch = e => { const d = dlgOf(e.target); const t = e.target;
    // خانات البحث والفلترة مش «كتابة» تتحفظ
    // شات جوه كارت: المكتوب بيتبعت مش بيتحفظ، فاللي اتبعت مش «كتابة هتضيع» (اللي لسه في الخانة بيتشاف في unsaved)
    if (d && !t.closest('.cr-room') && !t.readOnly && t.type !== 'file' && t.type !== 'search' && !(t.placeholder || '').includes('🔍')) d.dataset.touched = '1'; };
  const unsaved = d => !!d && !d.dataset.leave && (!!d.dataset.touched || [...d.querySelectorAll('.cr-room textarea')].some(x => x.value.trim())), leave = d => { delete d.dataset.touched; d.dataset.leave = '1'; setTimeout(() => { delete d.dataset.leave; }); };
  document.addEventListener('input', touch, true);
  document.addEventListener('change', touch, true);
  // Esc
  document.addEventListener('cancel', e => {
    const d = dlgOf(e.target);
    if (d !== e.target || !unsaved(d)) return;
    e.preventDefault(); e.stopPropagation();
    ask().then(yes => { if (!yes) return; leave(d); if (d.dispatchEvent(new Event('cancel', { cancelable: true }))) d.close(); });
  }, true);
  // زرار «إغلاق» بتاع الحوار
  document.addEventListener('click', e => {
    const b = e.target?.closest?.('button'); const d = dlgOf(b);
    if (!b || !unsaved(d) || !/^(إغلاق|إلغاء)\s*✕?$/.test(b.textContent.trim())) return;
    e.preventDefault(); e.stopPropagation();
    ask().then(yes => { if (!yes) return; leave(d); b.click(); });
  }, true);
}
