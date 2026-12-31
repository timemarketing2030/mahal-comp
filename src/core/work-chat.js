// الشغل جوه الشات على الشاشة: بنود التعديل بـ«اتعمل»، صورة وعليها علامات، النسخة الجديدة بقبل وبعد، الملخص، ونافذة «عدّل» اللي بتعلّم على الصورة.
// القواعد في functions/src/work-chat.js
import { h } from './ui.js';
import { uiError, uiSheet } from './dialog.js';
import { undoToast } from './undo.js';
import { lightOf } from './light-media.js';
import { viewFiles } from './file-view.js';
import { embedUrl } from '../shared/task-files.js';
import { editsLeft, pairFiles, wrapHead } from '../shared/work-chat.js';

export { editsLeft };
const own = (text, tag = 'span') => h(tag, { class: 'no-dialect', dir: 'auto' }, text);
const isImg = f => /^image\//.test(f.type || f.mime || ''), isVid = f => /^video\//.test(f.type || f.mime || '');
// أحسن نسخة متاحة للملف: الخفيفة اللي على المنصة الأول، وبعدها معاينته، وبعدها الأصل
const picOf = f => { const L = lightOf(f.id); return { view: L?.view || f.view || (isImg(f) ? f.url : '') || '', thumb: L?.thumb || f.thumb || f.view || (isImg(f) ? f.url : '') || '', play: L?.play || (isVid(f) ? f.url : '') || '' }; };
// للعارض: صورة أو فيديو أو مشغّل الدرايف
function toView(f, sub = '') {
  const p = picOf(f), base = { id: (sub ? sub + ':' : '') + f.id, name: f.name, thumb: p.thumb, ...(sub ? { sub } : {}) }, link = f.link || f.url || '';
  if (p.play) return { ...base, type: 'video/mp4', url: p.play, link };
  if (p.view) return { ...base, type: 'image/*', url: p.view, link };
  const embed = embedUrl(link); return embed ? { ...base, type: 'embed/file', url: link, link, embed } : null;
}
const show = (l, id) => { if (!viewFiles(l.filter(Boolean), id)) uiError('الملف ده مش بيتعرض هنا. افتحه من كارت الشغل.'); };
// فيه صورة ينفع يتعلّم عليها؟
export const canPin = files => files.some(f => picOf(f).view);
export const showFiles = (files, id) => show(files.map(f => toView(f)), id);
// آخر ملف اترفع وليه صورة، وإلا أول ملف
export const workPic = files => files.filter(f => picOf(f).thumb).reduce((a, f) => (!a || String(f.at || '') > String(a.at || '') ? f : a), null) || files[0] || null;
// الأصل ممكن يكون اتمسح بعد الاعتماد: المصغّرة، وإلا مكان فاضي
const img = (src, back, alt = '') => h('img', { src, alt, loading: 'lazy', referrerpolicy: 'no-referrer', onerror: e => { const x = e.currentTarget; if (back && x.dataset.back !== '1' && x.getAttribute('src') !== back) { x.dataset.back = '1'; x.src = back; } else x.replaceWith(h('span', { class: 'wc-none', 'aria-hidden': 'true' }, '🖼️')); } });
export const fileThumb = f => { const p = picOf(f), src = p.thumb || p.view; return src ? img(src, '', '') : h('span', { class: 'wc-none', 'aria-hidden': 'true' }, isVid(f) ? '🎬' : '📄'); };

// ───────── بنود التعديل ─────────
// صورة وعليها أرقام العلامات
export function pinnedPic(items, { on = null } = {}) {
  const e = items[0], p = picOf({ id: e.file, view: e.img, thumb: e.thumb }); if (!p.view && !p.thumb) return null;
  return h('div', { class: 'wc-pin-pic' }, h('span', { class: 'wc-pin-in' }, h('button', { type: 'button', class: 'wc-pin-open', 'aria-label': 'كبّر الصورة', onclick: ev => { ev.stopPropagation(); show([{ id: e.file, name: '', type: 'image/*', url: p.view || p.thumb, thumb: p.thumb }], e.file); } }, img(p.view || p.thumb, p.thumb)),
    items.map(x => h('i', { class: 'wc-dot' + (x.done ? ' done' : '') + (on === x.id ? ' on' : ''), style: { left: x.x * 100 + '%', top: x.y * 100 + '%' } }, x.n))));
}
// l = البنود، work = { can(), tick(item, on) } لو الشخص ده بيعلّم. pics = الصور اللي عليها علامات فوق القايمة
let lastUndo = null; // شريط «تراجع» واحد بس: وهو بيعلّم ورا بعض مايغطوش الشات
export function editList(l, { work = null, pics = true, who = false } = {}) {
  const can = !!work?.can(), by = l.filter(e => e.file).reduce((m, e) => m.set(e.file, [...(m.get(e.file) || []), e]), new Map());
  const press = async (e, b) => { b.disabled = true; try { await work.tick(e.id, !e.done); if (!e.done) { lastUndo?.(); lastUndo = undoToast('✓ اتعمل', () => work.tick(e.id, false)); } } catch (x) { uiError(x.message); } b.disabled = false; };
  return h('div', { class: 'wc-edits' }, pics && by.size ? h('div', { class: 'wc-pics' }, [...by.values()].map(x => pinnedPic(x))) : null,
    h('ul', {}, l.map(e => { const mark = h('span', { class: 'wc-ck', 'aria-hidden': 'true' }, e.done ? '✓' : ''), body = [mark, h('span', { class: 'wc-x' }, h('b', { class: 'wc-n' + (e.file ? ' pin' : '') }, e.n), ' ', own(e.text), e.done || who ? h('small', { class: 'muted' }, e.done ? ' · عملها ' : ' · طلبها ', own(e.done ? e.doneName || '' : e.byName || '')) : null)];
      return h('li', { class: e.done ? 'done' : '' }, can ? h('button', { type: 'button', role: 'checkbox', 'aria-checked': String(!!e.done), title: e.done ? 'رجّعها لسه' : 'علّم إنها اتعملت', onclick: ev => { ev.stopPropagation(); press(e, ev.currentTarget); } }, body) : h('div', {}, body)); })));
}
export const editsHead = l => { const left = editsLeft(l); return left ? `✏️ التعديلات: ${l.length - left} من ${l.length} اتعمل` : l.length === 1 ? '✏️ التعديل اتعمل ✓' : `✏️ الـ${l.length} تعديلات اتعملوا ✓`; };

// ───────── رسالة الشغل في الشات ─────────
// edits = null: مستند الشات لسه ماوصلش
export function workEl(m, { edits = null, work = null } = {}) {
  const w = m.work;
  if (w.k === 'edits') { const l = (edits || []).filter(e => w.ids.includes(e.id)); if (!edits) return h('div', { class: 'msg-text no-dialect', dir: 'auto' }, m.text); return l.length ? editList(l, { work }) : h('div', { class: 'msg-text gone' }, h('div', { class: 'no-dialect', dir: 'auto' }, m.text), h('small', {}, '↩️ التعديل ده اتلغى')); }
  if (w.k === 'ok') return h('div', { class: 'wc-ok' }, h('b', {}, '👍 اتعتمدت'), wrapEl(w));
  return verEl(w);
}
export const wrapEl = w => h('div', { class: 'wc-wrap' }, '📌 ', wrapHead(w), w.texts?.length ? h('ul', {}, w.texts.map(t => h('li', {}, own(t))), w.more ? h('li', { class: 'muted' }, `و${w.more} كمان`) : null) : null);
function verEl(w) {
  const pairs = pairFiles(w.old || [], w.files || []), all = pairs.flatMap(p => [p.was && toView(p.was, 'قبل'), toView(p.now, p.was ? 'بعد' : '')]);
  const cell = (f, tag) => h('button', { type: 'button', class: 'wc-v', title: f.name || '', onclick: ev => { ev.stopPropagation(); show(all, (tag ? tag + ':' : '') + f.id); } }, fileThumb(f), tag ? h('span', { class: 'wc-tag' + (tag === 'بعد' ? ' new' : '') }, tag) : isVid(f) ? h('span', { class: 'wc-tag' }, '▶') : null);
  return h('div', { class: 'wc-ver' }, h('b', {}, w.n > 1 ? `📤 نسخة ${w.n} مستنية الاعتماد` : '📤 الشغل مستني الاعتماد'),
    pairs.length ? h('div', { class: 'wc-vs' }, pairs.map(p => h('div', { class: 'wc-pair' + (p.was ? ' two' : '') }, p.was ? cell(p.was, 'قبل') : null, cell(p.now, p.was ? 'بعد' : '')))) : null,
    w.more ? h('small', { class: 'muted' }, `و${w.more} ملف كمان في الكارت`) : null, w.left ? h('small', { class: 'wc-left' }, w.left === 1 ? '⚠️ تعديل واحد لسه ماتعلّمش عليه' : `⚠️ ${w.left} تعديلات لسه ماتعلّمش عليها`) : null);
}

// ───────── «عدّل»: كلام، أو علامة على الصورة ─────────
// بيرجّع { note, pins } أو null. files = شغل المهمة، start = الملف اللي يبدأ بيه
export async function askChanges(files = [], { title = 'محتاج يتعدّل إيه؟', text = '', ok = 'رجّعها للتعديل', start = '' } = {}) {
  const pics = files.filter(f => picOf(f).view), pins = []; let cur = pics.find(f => f.id === start) || pics[0], seq = 0;
  const note = h('textarea', { class: 'mdlg-in', rows: pics.length ? 2 : 4, maxlength: 1500, dir: 'auto', placeholder: 'كل سطر تعديل لوحده', 'aria-label': 'التعديلات المطلوبة' });
  const stage = h('div', { class: 'wc-stage' }), strip = h('div', { class: 'wc-strip', hidden: pics.length < 2 }), rows = h('div', { class: 'wc-rows' });
  const num = p => pins.indexOf(p) + 1;
  const drop = p => { pins.splice(pins.indexOf(p), 1); p.row.remove(); draw(); };
  const add = (x, y) => {
    if (pins.length >= 20) return;
    const p = { file: cur.id, x, y, id: ++seq }; p.n = h('b', { class: 'wc-n pin' }); p.in = h('input', { class: 'mdlg-in', maxlength: 400, dir: 'auto', placeholder: 'المطلوب هنا؟', 'aria-label': 'المطلوب عند العلامة', onkeydown: e => { if (e.key === 'Enter') { e.preventDefault(); note.focus(); } }, onfocus: () => { if (cur.id !== p.file) { cur = pics.find(f => f.id === p.file); draw(); } } });
    p.row = h('div', { class: 'wc-row' }, p.n, p.in, h('button', { type: 'button', class: 'wc-del', 'aria-label': 'شيل العلامة', onclick: () => drop(p) }, '✕'));
    pins.push(p); rows.append(p.row); draw(); p.in.focus({ preventScroll: true }); p.row.scrollIntoView({ block: 'nearest' });
  };
  function draw() {
    pins.forEach(p => { p.n.textContent = num(p); }); if (!cur) return;
    if (stage.dataset.f !== cur.id) { const p = picOf(cur); stage.dataset.f = cur.id; stage.replaceChildren(h('span', { class: 'wc-pin-in', onclick: e => { if (e.target.closest('.wc-dot')) return; const r = e.currentTarget.getBoundingClientRect(); add(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))); } }, h('img', { src: p.view, alt: cur.name || '', draggable: false, referrerpolicy: 'no-referrer', onerror: e => { if (p.thumb && e.currentTarget.getAttribute('src') !== p.thumb) e.currentTarget.src = p.thumb; } }))); }
    const pic = stage.firstChild; pic.querySelectorAll('.wc-dot').forEach(x => x.remove());
    pic.append(...pins.filter(p => p.file === cur.id).map(p => h('button', { type: 'button', class: 'wc-dot', style: { left: p.x * 100 + '%', top: p.y * 100 + '%' }, 'aria-label': `العلامة ${num(p)}`, onclick: () => p.in.focus() }, num(p))));
    strip.replaceChildren(...pics.map(f => { const n = pins.filter(p => p.file === f.id).length; return h('button', { type: 'button', class: f === cur ? 'on' : '', 'aria-pressed': String(f === cur), 'aria-label': f.name || 'صورة', onclick: () => { cur = f; draw(); } }, fileThumb(f), n ? h('i', {}, n) : null); }));
  }
  draw();
  return uiSheet(text || (pics.length ? 'دوس على المكان اللي عايزه يتعدّل في الصورة واكتب عنده، أو اكتب تحت على طول.' : 'كل سطر بيبقى تعديل لوحده يتعلّم عليه «اتعمل».'), { title, ok,
    field: h('div', { class: 'wc-ask', tabindex: '-1' }, pics.length ? [stage, strip, rows] : null, h('label', {}, pics.length ? h('span', {}, 'تعديلات تانية') : null, note)),
    onOk: () => { const no = pins.find(p => !p.in.value.trim()); if (no) return { error: `اكتب المطلوب عند العلامة ${num(no)}، أو شيلها.` };
      if (!pins.length && !note.value.trim()) return { error: pics.length ? 'علّم على الصورة أو اكتب المطلوب تعديله.' : 'اكتب المطلوب تعديله.' };
      return { value: { note: note.value.trim(), pins: pins.map(p => ({ file: p.file, x: p.x, y: p.y, text: p.in.value.trim() })) } }; } });
}
