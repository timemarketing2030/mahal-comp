// أدوات خانة الكابشن: زرار إيموجي وزرار هاشتاجات مقترحة (اختيارية: تدوس على اللي يعجبك أو تكتب غيرها).
// الاقتراحات بتتبني من المنتج وقسمه، الموسم اللي في تاريخ القطعة، نوع المحتوى، واسم البراند وسوقه. مفيش حاجة بتتضاف لوحدها.
import { h } from '../../core/ui.js';
import { seasonsAt } from '../../core/seasons.js';

export const EMOJI = [
  ['وشوش', '😍 🥰 😊 😉 😎 🤩 😌 🤔 😮 🥹 😂 🙏'],
  ['قلوب ونجوم', '❤️ 🤍 💛 💚 🤎 🖤 ✨ ⭐ 🌟 💫 🔥 💯'],
  ['مناسبات', '🌙 🕌 🎉 🎁 🎊 🕋 🌹 🌸 🌿 🍃 ☕ 🕯️'],
  ['بيع وشراء', '🛍️ 🛒 💰 🏷️ 🚚 📦 ⏰ ⏳ ✅ ❌ 👇 👉 👈 📍 📞 🔗 💬 📣'],
].map(([n, s]) => [n, s.split(' ')]);

const UNITS = /^(جرام|جم|غرام|كيلو|كجم|مل|ملي|لتر|قطعة|قطع|حبة|ml|g|kg|gm)$/i;
// كلمة أو جملة لهاشتاج: من غير رموز ولا أرقام ولا وحدات، والمسافات شرطة سفلية
export const tagOf = (s, max = 3) => { const w = String(s || '').replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(x => x && !/^\p{N}+$/u.test(x) && !UNITS.test(x)).slice(0, max);
  return w.length ? '#' + w.join('_') : ''; };
const BY_TYPE = { 'ريل': ['#ريلز', '#reels', '#اكسبلور'], 'بوست': ['#اكسبلور', '#explore'], 'كاروسيل': ['#اكسبلور', '#explore'], 'ستوري': [] };
const BY_MARKET = { sa: ['#السعودية', '#الرياض', '#جدة'], eg: ['#مصر', '#القاهرة'], ae: ['#الامارات', '#دبي'], kw: ['#الكويت'] };

// الاقتراحات مقسّمة: للفكرة والمنتج، للفترة (المواسم)، وعامة للبراند والمنصات
export function hashtagIdeas({ brandName = '', market = 'sa', extra = [], product = '', cat = '', title = '', type = '', date = '', seasons = [] } = {}) {
  const uniq = l => [...new Set(l.filter(Boolean))];
  const short = String(title || '').trim().split(/\s+/).length <= 4 ? tagOf(title, 4) : '';
  const season = date ? seasonsAt(seasons, date) : [];
  return [
    ['للفكرة والمنتج', uniq([tagOf(product), tagOf(product, 2), tagOf(cat), short])],
    ['للفترة', uniq(season.flatMap(s => [tagOf(s.n, 4), s.phase === 'lead' ? '' : tagOf('عروض ' + s.n, 4)]))],
    ['عامة', uniq([tagOf(brandName, 4), ...extra.map(x => tagOf(x, 5)), ...(BY_TYPE[type] || []), ...(BY_MARKET[market] || [])])],
  ].filter(g => g[1].length);
}
export const tagsIn = text => String(text || '').match(/#[\p{L}\p{N}_]+/gu) || [];
export const addTag = (text, tag) => { if (tagsIn(text).includes(tag)) return text; const t = String(text || '').replace(/\s+$/, ''), last = t.split('\n').pop();
  return !t ? tag : /^(\s*#[\p{L}\p{N}_]+)+\s*$/u.test(last) ? t + ' ' + tag : t + '\n\n' + tag; };
export const dropTag = (text, tag) => String(text || '').replace(new RegExp('(^|[ \\t])' + tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?![\\p{L}\\p{N}_])', 'gmu'), '$1').replace(/^[ \t]+(?=#)/gm, '').replace(/[ \t]+$/gm, '').replace(/\n+$/, '');

// شريط الأدوات تحت خانة الكابشن. getCtx بيرجّع بيانات القطعة وقت الفتح (منتج، قسم، تاريخ…)
export function captionTools(el, getCtx = () => ({})) {
  const panel = h('div', { class: 'cap-panel', hidden: true }); let open = '';
  const fire = () => el.dispatchEvent(new Event('input', { bubbles: true }));
  const insert = s => { const a = el.selectionStart ?? el.value.length, b = el.selectionEnd ?? a; el.value = el.value.slice(0, a) + s + el.value.slice(b); el.selectionStart = el.selectionEnd = a + s.length; fire(); };
  const emoji = () => panel.replaceChildren(...EMOJI.map(([n, l]) => h('div', { class: 'cap-grp' }, h('div', { class: 'small muted' }, n),
    h('div', { class: 'cap-emo' }, l.map(e => h('button', { type: 'button', onclick: ev => { ev.preventDefault(); insert(e); } }, e))))));
  const tags = () => { const has = new Set(tagsIn(el.value)), groups = hashtagIdeas(getCtx());
    const own = h('input', { placeholder: 'أو اكتب هاشتاجاتك هنا', dir: 'auto' });
    const addOwn = ev => { ev.preventDefault(); const l = own.value.split(/[\s,،]+/).map(x => x.replace(/^#+/, '')).filter(Boolean).map(x => '#' + x); if (!l.length) return; l.forEach(t => { el.value = addTag(el.value, t); }); fire(); tags(); };
    panel.replaceChildren(
      h('div', { class: 'small muted' }, groups.length ? 'اختياري: دوس على اللي يناسبك يتحط في آخر الكابشن، ودوس تاني يتشال. انستجرام وتيك توك يكفيهم 3 لـ 5، وسناب وإكس واحد أو اتنين.' : 'اختار المنتج أو التاريخ الأول عشان تطلع اقتراحات، أو اكتب هاشتاجاتك.'),
      ...groups.map(([n, l]) => h('div', { class: 'cap-grp' }, h('div', { class: 'small muted' }, n),
        h('div', { class: 'chips' }, l.map(t => h('button', { type: 'button', class: 'chip' + (has.has(t) ? ' on' : ''), dir: 'auto', onclick: ev => { ev.preventDefault(); el.value = has.has(t) ? dropTag(el.value, t) : addTag(el.value, t); fire(); tags(); } }, t))))),
      h('div', { class: 'cap-own' }, own, h('button', { type: 'button', class: 'btn small', onclick: addOwn }, 'ضيف')),
      h('div', { class: 'small muted' }, `في الكابشن دلوقتي: ${has.size} هاشتاج`));
    own.onkeydown = e => { if (e.key === 'Enter') addOwn(e); }; };
  const toggle = (k, paint) => ev => { ev.preventDefault(); open = open === k ? '' : k; panel.hidden = !open; if (open) paint(); bar.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.k === open)); };
  const bar = h('div', { class: 'cap-bar' }, h('button', { type: 'button', class: 'btn small', 'data-k': 'e', onclick: toggle('e', emoji) }, '😀 إيموجي'),
    h('button', { type: 'button', class: 'btn small', 'data-k': 't', onclick: toggle('t', tags) }, '# هاشتاجات'));
  return h('div', { class: 'cap-tools' }, bar, panel);
}
