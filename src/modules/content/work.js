// صورة أو فيديو القطعة جوه الاستوديو (الخطة، خط الإنتاج، مطلوب مني، الكامبينات، المكتبة)، وكله بيتفتح جوه المنصة.
import { h } from '../../core/ui.js';
import { viewFiles } from '../../core/file-view.js';
import { fileView, inApp, workFiles, rawFiles, refFiles, lookOf, WORK_TAG, RAW_TAG } from './work-model.js';
import { storefront } from '../products/model.js';

const ICON = { video: '🎬', image: '🖼️', file: '📄' };
const icon = f => h('span', { class: 'wk-ic' }, ICON[f.kind]);
// ملف قديم من غير معاينة: الدرايف بيمنع صورته المصغّرة بره موقعه، فبتتعرض بمشغّله مصغّر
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
const tile = (f, all, cls, ...more) => h('button', { type: 'button', class: 'wk ' + cls, title: f.name, 'aria-label': 'افتح الشغل', onclick: e => { e.stopPropagation(); viewFiles(all, f.id); } }, pic(f), f.kind === 'video' ? h('span', { class: 'wk-play', 'aria-hidden': 'true' }, '▶') : null, more);

// غلاف القطعة: الصورة نفسها وعليها حالتها، وعدد الملفات لو أكتر من واحد. مفيش شغل = null
function workCover(p, cls = '') {
  const l = workFiles(p); if (!l.length) return null;
  const [text, tone] = WORK_TAG[p.stage] || [];
  return tile(l[0], l, 'wk-cover ' + cls, l.length > 1 ? h('span', { class: 'wk-n' }, `${l.length} 🖼️`) : null, text ? h('span', { class: 'wk-tag ' + tone }, text) : null);
}
// صور المنتجات بالاسم (المتجر الأساسي ثم كتالوج المنصة): بتبان مكان القطعة اللي لسه مالهاش شغل ولا مرجع. مرة واحدة لكل براند
const PICS = new Map(), key = n => String(n || '').replace(/\s+/g, ' ').trim().toLowerCase();
const src = l => (l || []).map(x => typeof x === 'string' ? x : x?.url).find(u => /^https:\/\//.test(u || '')) || '';
function productPics({ store, brand }) {
  if (!brand?.modules?.products?.enabled) return Promise.resolve(new Map());
  if (!PICS.has(brand.id)) { const get = c => store.mdocs(brand.id, 'products', c).catch(() => []);
    PICS.set(brand.id, Promise.all([get('remote'), get('config'), get('items')]).then(([remote, cfg, items]) => { const m = new Map();
      for (const x of [...items.filter(i => !i.deleted), ...storefront(remote, cfg.find(c => c.id === 'settings') || {})]) { const u = src(x.images); if (u) m.set(key(x.name), u); }
      return m; })); }
  return PICS.get(brand.id);
}
// تشغيل الفيديو في مكانه: واحد بس في المرة، والقفل بيرجّع الصورة
let playing = null;
const player = f => /^video\//.test(f.type) ? h('video', { src: f.url, controls: true, autoplay: true, playsinline: true }) : h('iframe', { src: f.embed + (/youtube/.test(f.embed) ? '?autoplay=1' : ''), title: f.name, allow: 'autoplay; fullscreen; encrypted-media', allowfullscreen: true });
function playIn(host, f) {
  playing?.(); const box = h('div', { class: 'wk-play-in', onclick: e => e.stopPropagation() }, player(f), h('button', { type: 'button', class: 'wk-stop', title: 'اقفل الفيديو', 'aria-label': 'اقفل الفيديو', onclick: () => playing?.() }, '✕'));
  const cell = host.closest('.pg-c, .kb-card') || host; host.append(box); cell.classList.add('playing');
  playing = () => { box.remove(); cell.classList.remove('playing'); playing = null; }; cell.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}
const FROM = { raw: '🎥 خام', ref: '🔗 مرجع' };
// صورة أي قطعة: شغلها، أو الخام، أو المرجع، أو صورة منتجها. onopen = الضغطة على الصورة (من غيره بتفتح الملفات)
export function look(p, ctx, { cls = '', blank = '', tag = '', onopen, day = '' } = {}) {
  const l = lookOf(p), f = l?.files[0], [text, tone] = ({ work: WORK_TAG, raw: RAW_TAG })[l?.how]?.[p.stage] || [];
  const face = f ? pic(f) : h('span', { class: 'pg-e', 'aria-hidden': 'true' }, blank || (String(p.needs_shoot) === 'لا' ? '🎨' : '🎥')), from = h('span', { class: 'pg-from', hidden: !FROM[l?.how] }, FROM[l?.how] || '');
  const box = h('div', { class: `wk ${cls}${l?.how === 'work' ? '' : l?.how === 'raw' ? ' raw' : ' soft'}`, onclick: e => { if (onopen) return; if (l) { e.stopPropagation(); viewFiles(l.files, f.id); } } }, face,
    day ? h('span', { class: 'pg-d' }, day) : null, l?.files.length > 1 && l.how === 'work' ? h('span', { class: 'wk-n' }, `${l.files.length} 🖼️`) : null, from, text ? h('span', { class: 'wk-tag ' + tone }, tag || text) : null,
    f?.kind === 'video' ? h('button', { type: 'button', class: 'wk-play', title: 'شغّل الفيديو', 'aria-label': 'شغّل الفيديو', onclick: e => { e.stopPropagation(); playIn(box, f); } }, '▶') : null);
  if (!f && p.product) productPics(ctx).then(m => { const u = m.get(key(p.product)); if (!u) return; face.replaceWith(h('img', { src: u, alt: '', loading: 'lazy', onerror: e => e.target.replaceWith(face) })); from.textContent = '🏷️ المنتج'; from.hidden = false; }).catch(() => {});
  return box;
}
// خانة القطعة في أي شبكة: الصورة واليوم والحالة والعنوان. الضغطة بتفتح كارتها، و▶ بيشغّل الفيديو في مكانه
export function workCell(p, ctx, { day, title, sub, note, tag, late, blank, quick, onclick }) {
  return h('div', { class: 'pg-c' + (late ? ' late' : ''), onclick }, look(p, ctx, { cls: 'pg-p', day, tag, blank, onopen: true }), h('div', { class: 'pg-x' },
    h('button', { type: 'button', class: 'pg-t', onclick: e => { e.stopPropagation(); onclick(); } }, title), h('small', {}, sub), note ? h('small', { class: 'pg-note' }, note) : null, quick || null));
}
// كل ملفات القطعة صف مصغّر (في تفاصيلها)
export function workStrip(p) {
  const l = workFiles(p), raw = rawFiles(p), ref = refFiles(p); if (!l.length && !raw.length && !ref.length) return null;
  const row = (t, f) => f.length ? h('div', {}, h('small', { class: 'muted' }, t), h('div', { class: 'wk-row' }, f.map(x => tile(x, f, 'wk-mini')))) : null;
  return h('div', { class: 'wk-strip' }, l.length ? workCover(p, 'wk-big') : null, l.length > 1 ? row('كل الملفات', l) : null, !l.length && raw.length ? tile(raw[0], raw, 'wk-cover wk-big', RAW_TAG[p.stage] ? h('span', { class: 'wk-tag ' + RAW_TAG[p.stage][1] }, RAW_TAG[p.stage][0]) : null) : null, l.length || raw.length > 1 ? row('ملفات التصوير (خام)', raw) : null, row('المرجع', ref));
}
export const filePic = it => { const f = fileView({ ...it, file_id: it.file_id || '' }); return h('span', { class: 'wk-fill' }, pic(f), f.kind === 'video' ? h('span', { class: 'wk-play', 'aria-hidden': 'true' }, '▶') : null); };
export const openFile = it => { const f = fileView({ ...it, file_id: it.file_id || '' }); viewFiles([f], f.id); };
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
