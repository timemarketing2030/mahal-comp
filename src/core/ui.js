// أدوات واجهة صغيرة من غير مكتبات.
export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k === 'class') el.className = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat(Infinity)) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

export const money = (n, cur = 'SAR') =>
  new Intl.NumberFormat('ar-EG-u-nu-latn', { style: 'currency', currency: cur, maximumFractionDigits: 0 }).format(n || 0);

export const dateShort = iso => iso ? new Intl.DateTimeFormat('ar-EG-u-nu-latn', { day: 'numeric', month: 'short' }).format(new Date(iso)) : '';

export function card(title, ...body) {
  return h('section', { class: 'card' }, title && h('h3', {}, title), ...body);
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
// رموز بتظهر على كل الأجهزة (ويندوز وأندرويد وآيفون القديم)
export const LOGO_CHOICES = ['🏺','🌙','⭐','🌿','🌹','🌸','🍃','🔥','💎','👑','🕌','🐪','🌴','☕','🍯','🧴','💐','🎁','🛍️','📦','🏷️','🦅','🐎','🌾','🍂','🌺','✨','💫','🌟','⚜️','🔱','🎯'];
