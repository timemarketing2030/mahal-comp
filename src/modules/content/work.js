// صورة أو فيديو القطعة جوه الاستوديو (الخطة، خط الإنتاج، مطلوب مني، الكامبينات، المكتبة)، وكله بيتفتح جوه المنصة.
import { h } from '../../core/ui.js';
import { viewFiles } from '../../core/file-view.js';
import { fileView, inApp, workFiles, rawFiles, WORK_TAG } from './work-model.js';

const ICON = { video: '🎬', image: '🖼️', file: '📄' };
const icon = f => h('span', { class: 'wk-ic' }, ICON[f.kind]);
// ملف قديم من غير معاينة: الدرايف بيمنع صورته المصغّرة بره موقعه، فبتتعرض بمشغّله مصغّر
const small = f => f.embed ? h('span', { class: 'wk-emb' }, h('iframe', { src: f.embed, title: f.name, loading: 'lazy', tabindex: -1, 'aria-hidden': 'true' })) : icon(f);
const pic = f => f.thumb ? h('img', { src: f.thumb, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer', onerror: e => e.target.replaceWith(small(f)) }) : small(f);
const tile = (f, all, cls, ...more) => h('button', { type: 'button', class: 'wk ' + cls, title: f.name, 'aria-label': 'افتح الشغل', onclick: e => { e.stopPropagation(); viewFiles(all, f.id); } }, pic(f), f.kind === 'video' ? h('span', { class: 'wk-play', 'aria-hidden': 'true' }, '▶') : null, more);

// غلاف القطعة: الصورة نفسها وعليها حالتها، وعدد الملفات لو أكتر من واحد. مفيش شغل = null
export function workCover(p, cls = '') {
  const l = workFiles(p); if (!l.length) return null;
  const [text, tone] = WORK_TAG[p.stage] || [];
  return tile(l[0], l, 'wk-cover ' + cls, l.length > 1 ? h('span', { class: 'wk-n' }, `${l.length} 🖼️`) : null, text ? h('span', { class: 'wk-tag ' + tone }, text) : null);
}
// كل ملفات القطعة صف مصغّر (في تفاصيلها)
export function workStrip(p) {
  const l = workFiles(p), raw = rawFiles(p); if (!l.length && !raw.length) return null;
  const row = (t, f) => f.length ? h('div', {}, h('small', { class: 'muted' }, t), h('div', { class: 'wk-row' }, f.map(x => tile(x, f, 'wk-mini')))) : null;
  return h('div', { class: 'wk-strip' }, l.length ? workCover(p, 'wk-big') : null, l.length > 1 ? row('كل الملفات', l) : null, row('ملفات التصوير (خام)', raw));
}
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
