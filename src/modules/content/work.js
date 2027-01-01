// صورة أو فيديو القطعة جوه الاستوديو (الخطة، خط الإنتاج، مطلوب مني، الكامبينات، المكتبة)، وكله بيتفتح جوه المنصة.
import { h } from '../../core/ui.js';
import { viewFiles } from '../../core/file-view.js';
import { askLight } from '../../core/light-media.js';
import { linksOf, onlySearch } from '../../shared/ref-link.js';
import { fileView, inApp, needLight, workFiles, rawFiles, refFiles, lookOf, WORK_TAG, RAW_TAG } from './work-model.js';

const ICON = { video: '🎬', image: '🖼️', file: '📄' };
const icon = f => h('span', { class: 'wk-ic' }, ICON[f.kind]);
// ملف لسه نسخته الخفيفة ماتعملتش: الدرايف بيمنع صورته المصغّرة بره موقعه، فبتتعرض بمشغّله مصغّر
// فولدر: أول ملف فيه بيملا الخانة (مكان الملف الأول ومقاسه في عرض الدرايف ثابتين)
const FIRST = { x: 53, y: 27, w: 141, h: 188 };
function folderFace(f) {
  const frame = h('iframe', { src: f.embed, title: f.name, loading: 'lazy', tabindex: -1, 'aria-hidden': 'true' }), box = h('span', { class: 'wk-emb wk-dir' }, frame);
  new ResizeObserver(() => { const w = box.clientWidth, t = box.clientHeight; if (!w || !t) return; const s = Math.max(w / FIRST.w, t / FIRST.h);
    frame.style.transform = `scale(${s}) translate(${-FIRST.x - (FIRST.w - w / s) / 2}px, ${-FIRST.y - (FIRST.h - t / s) / 2}px)`; }).observe(box);
  return box;
}
const small = f => f.folder ? folderFace(f) : f.embed ? h('span', { class: 'wk-emb' }, h('iframe', { src: f.embed, title: f.name, loading: 'lazy', tabindex: -1, 'aria-hidden': 'true' })) : icon(f);
const pic = f => f.thumb ? h('img', { src: f.thumb, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer', onerror: e => e.target.replaceWith(small(f)) }) : small(f);
// الصورة بتترسم تاني لما النسخة الخفيفة تجهز، إلا لو حد بيتفرج عليها دلوقتي. make ممكن ترجّع null (فولدر لسه مااتقراش)
function live(p, make) {
  let el = make(); const need = p._b ? needLight(p) : '';
  if (need) { el ||= h('span', { hidden: true }); askLight(p._b, { piece: p.id }, need, () => { if (!el.parentNode || el.querySelector('.wk-play-in')) return; const n = make(); if (n) { el.replaceWith(n); el = n; } }); }
  return el;
}
const tile = (f, all, cls, ...more) => f.kind === 'video' && !cls.includes('wk-mini') ? spot(f, all, cls, ...more) : h('button', { type: 'button', class: 'wk ' + cls, title: f.name, 'aria-label': 'افتح الشغل', onclick: e => { e.stopPropagation(); viewFiles(all, f.id); } }, pic(f), f.kind === 'video' ? h('span', { class: 'wk-play', 'aria-hidden': 'true' }, '▶') : null, more);

// فيديو: ضغطة بتشغّله وهو صغير في مكانه، وضغطة تانية بتكبّره ويكمّل من نفس الثانية
const spot = (f, all, cls, ...more) => { const box = h('div', { class: 'wk ' + cls, title: f.name, onclick: e => { e.stopPropagation(); playIn(box, f, all); } }, pic(f), playBtn(() => playIn(box, f, all)), more); return box; };
const playBtn = run => h('button', { type: 'button', class: 'wk-play', title: 'شغّل الفيديو', 'aria-label': 'شغّل الفيديو', onclick: e => { e.stopPropagation(); run(); } }, '▶');

// غلاف القطعة: الصورة نفسها وعليها حالتها، وعدد الملفات لو أكتر من واحد. مفيش شغل = null
function workCover(p, cls = '') {
  const l = workFiles(p); if (!l.length) return null;
  const [text, tone] = WORK_TAG[p.stage] || [];
  return tile(l[0], l, 'wk-cover ' + cls, l.length > 1 ? h('span', { class: 'wk-n' }, `${l.length} 🖼️`) : null, text ? h('span', { class: 'wk-tag ' + tone }, text) : null);
}
// تشغيل الفيديو في مكانه: واحد بس في المرة، والقفل بيرجّع الصورة
let playing = null;
const player = f => /^video\//.test(f.type) ? h('video', { src: f.url, poster: f.thumb || null, autoplay: true, loop: true, playsinline: true, title: 'دوس تاني يكبر' }) : h('iframe', { src: f.embed + (/youtube/.test(f.embed) ? '?autoplay=1' : ''), title: f.name, allow: 'autoplay; fullscreen; encrypted-media', allowfullscreen: true });
function playIn(host, f, all = [f]) {
  playing?.(); const v = player(f), own = v.tagName === 'VIDEO', b = (sign, label, run, cls = '') => h('button', { type: 'button', class: 'wk-stop ' + cls, title: label, 'aria-label': label, onclick: e => { e.stopPropagation(); run(e.currentTarget); } }, sign);
  const grow = () => { const at = own ? v.currentTime : 0; playing?.(); viewFiles(all, f.id, { at }); };
  const box = h('div', { class: 'wk-play-in' + (own ? ' own' : ''), onclick: e => { e.stopPropagation(); if (own) grow(); } }, v, b('✕', 'اقفل الفيديو', () => playing?.()), b('⤢', 'كبّر الفيديو', grow, 'wk-grow'),
    own ? b('⏸', 'وقّف أو كمّل', () => v.paused ? v.play().catch(() => {}) : v.pause(), 'wk-pause') : null);
  if (own) { const p = box.querySelector('.wk-pause'), bar = h('i', { class: 'wk-bar' }); box.append(bar); v.addEventListener('timeupdate', () => { bar.style.width = (v.duration ? v.currentTime / v.duration * 100 : 0) + '%'; });
    for (const e of ['play', 'pause']) v.addEventListener(e, () => { p.textContent = v.paused ? '▶' : '⏸'; }); for (const e of ['waiting', 'playing']) v.addEventListener(e, () => box.classList.toggle('wait', e === 'waiting')); box.classList.add('wait');
    v.addEventListener('error', () => { if (f.fid && box.isConnected) { f = { ...f, type: 'embed/video', embed: `https://drive.google.com/file/d/${f.fid}/preview` }; playIn(host, f, all); } }); }
  const cell = host.closest('.pg-c, .kb-card') || host; host.append(box); if (!own) { cell.classList.add('playing'); cell.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } // مشغّل الدرايف محتاج مساحة، وبتاعنا بيشتغل بحجم الصورة
  playing = () => { box.remove(); cell.classList.remove('playing'); playing = null; };
}
const FROM = { raw: '🎥 خام', ref: '🔗 مرجع' };
// صورة أي قطعة: شغلها، أو الخام، أو المرجع. onopen = الضغطة على الصورة (من غيره بتفتح الملفات)
export const look = (p, ctx, o) => live(p, () => face(p, ctx, o));
function face(p, ctx, { cls = '', blank = '', tag = '', onopen, day = '' } = {}) {
  const l = lookOf(p), f = l?.files[0], [text, tone] = ({ work: WORK_TAG, raw: RAW_TAG })[l?.how]?.[p.stage] || [];
  // مفيش شغل ولا مرجع: بيتقال صريح، وصورة المنتج مابتبانش مكان الشغل (قرار اسلام)
  const ref = f ? '' : linksOf(p)[0], find = ref && onlySearch(p), img = f ? pic(f) : h('span', { class: 'pg-e' }, h('span', { 'aria-hidden': 'true' }, blank || (String(p.needs_shoot) === 'لا' ? '🎨' : '🎥')), ref ? h('a', { href: ref, target: '_blank', rel: 'noopener', draggable: 'false', onclick: e => e.stopPropagation() }, find ? [searchLabel(find), h('small', { class: 'no-dialect' }, find.q)] : '🔗 افتح المرجع') : h('small', {}, p.stage === 'new' ? 'من غير مرجع' : 'لسه مفيش شغل')), from = h('span', { class: 'pg-from', hidden: !FROM[l?.how] }, FROM[l?.how] || '');
  const run = () => cls.includes('wk-mini') ? viewFiles(l.files, f.id) : playIn(box, f, l.files); // الخانة الصغيرة جدًا بتكبّر على طول
  const box = h('div', { class: `wk ${cls}${l?.how === 'work' ? '' : l?.how === 'raw' ? ' raw' : ' soft'}`, onclick: e => { if (onopen) return; if (l) { e.stopPropagation(); f.kind === 'video' ? run() : viewFiles(l.files, f.id); } } }, img,
    day ? h('span', { class: 'pg-d' }, day) : null, l?.files.length > 1 && l.how === 'work' ? h('span', { class: 'wk-n' }, `${l.files.length} 🖼️`) : null, from, text ? h('span', { class: 'wk-tag ' + tone }, tag || text) : null,
    f?.kind === 'video' ? playBtn(run) : null);
  return box;
}
// المرجع كلام بحث مش لينك لحاجة بعينها: بيتقال كده صريح
const searchLabel = f => f.net === 'yt' ? '🔎 بحث يوتيوب' : '🔎 بحث بنترست';
// زرار المرجع: بيفتح اللينك، أو البحث باسمه
export function refBtn(p) { const f = onlySearch(p), u = String(p.link || '').trim(); return f ? linkBtn(f.url, [searchLabel(f) + ': ', h('span', { class: 'no-dialect' }, f.q)], 'المرجع') : linkBtn(/^https?:/.test(u) ? u : linksOf(p)[0], '🔗 المرجع'); }
// خانة القطعة في أي شبكة: الصورة واليوم والحالة والعنوان. الضغطة بتفتح كارتها، و▶ بيشغّل الفيديو في مكانه
export function workCell(p, ctx, { day, title, sub, note, tag, late, blank, quick, onclick }) {
  return h('div', { class: 'pg-c' + (late ? ' late' : ''), onclick }, look(p, ctx, { cls: 'pg-p', day, tag, blank, onopen: true }), h('div', { class: 'pg-x' },
    h('button', { type: 'button', class: 'pg-t', onclick: e => { e.stopPropagation(); onclick(); } }, title), h('small', {}, sub), note ? h('small', { class: 'pg-note' }, note) : null, quick || null));
}
// كل ملفات القطعة صف مصغّر (في تفاصيلها)
export const workStrip = p => live(p, () => strip(p));
function strip(p) {
  const l = workFiles(p), raw = rawFiles(p), ref = refFiles(p); if (!l.length && !raw.length && !ref.length) return null;
  const row = (t, f) => f.length ? h('div', {}, h('small', { class: 'muted' }, t), h('div', { class: 'wk-row' }, f.map(x => tile(x, f, 'wk-mini')))) : null;
  return h('div', { class: 'wk-strip' }, l.length ? workCover(p, 'wk-big') : null, l.length > 1 ? row('كل الملفات', l) : null, !l.length && raw.length ? tile(raw[0], raw, 'wk-cover wk-big', RAW_TAG[p.stage] ? h('span', { class: 'wk-tag ' + RAW_TAG[p.stage][1] }, RAW_TAG[p.stage][0]) : null) : null, l.length || raw.length > 1 ? row('ملفات التصوير (خام)', raw) : null, row('المرجع', ref));
}
// ملف في المكتبة: صورته، والضغطة بتفتحه (الفيديو بيشتغل في مكانه الأول)
const libView = it => fileView({ ...it, file_id: it.file_id || '' });
export function filePic(it, brandId) {
  const make = () => { const f = libView(it); return h('span', { class: 'wk-fill' }, pic(f), f.kind === 'video' ? h('span', { class: 'wk-play', 'aria-hidden': 'true' }, '▶') : null); };
  let el = make(); const { want } = libView(it);
  if (want && brandId && !it.blogger) askLight(brandId, it.idea_id ? { piece: it.idea_id } : { file: want }, want, () => { if (el.parentNode && !el.querySelector('.wk-play-in')) { const n = make(); el.replaceWith(n); el = n; } });
  return el;
}
export const openFile = (it, host) => { const f = libView(it), box = f.kind === 'video' && host?.querySelector('.wk-fill'); if (box) playIn(box, f); else viewFiles([f], f.id); };
// زرار لينك: بيتفتح جوه المنصة لو ينفع، وإلا بره عادي
export function linkBtn(url, label, name = '', cls = 'btn small') {
  const u = String(url || '').trim(); if (!/^https?:\/\//.test(u)) return null;
  const embed = inApp(u);
  return h('a', { class: cls, href: u, target: '_blank', rel: 'noopener', onclick: embed ? e => { if (e.ctrlKey || e.metaKey) return; e.preventDefault(); viewFiles([{ id: u, name: name || label, url: u, link: u, embed, type: 'embed/file' }], u); } : null }, label);
}
// «الفولدر»: ملفات القطعة المسجّلة بتتفتح جوه المنصة، ولو مفيش غير فولدر الدرايف بيتفتح هو
export function folderBtn(p, label = '📁 الملفات') {
  const l = [...workFiles(p), ...rawFiles(p)].filter(f => f.url);
  return l.length ? h('button', { type: 'button', class: 'btn small', title: 'ملفات القطعة', onclick: () => viewFiles(l, l[0].id) }, label) : linkBtn(p.folder, label === '📁' ? label : '📁 الفولدر');
}
