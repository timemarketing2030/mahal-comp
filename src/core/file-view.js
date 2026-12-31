// معاينة الملفات جوه المنصة (صور، فيديو، ومشغّلات زي الدرايف): كارت المهمة والاستوديو والمكتبة
import { h, safeHref } from './ui.js';
const isImg = f => /^image\//.test(f.type || ''), isVid = f => /^video\//.test(f.type || '');

// عرض الصور والفيديو بالحجم الكامل، مع تقليب
// f.embed = بيتعرض بمشغّل خارجي جوه المنصة (درايف، إنستجرام…)، وf.link = الأصل لو غير url
export function viewFiles(files, id) {
  const l = files.filter(f => isImg(f) || isVid(f) || f.embed); let i = Math.max(0, l.findIndex(f => f.id === id));
  if (!l.length) return;
  const stage = h('div', { class: 'iv-stage' }), name = h('b', { class: 'no-dialect', dir: 'auto' }), count = h('small', { class: 'iv-n' }), dl = h('a', { class: 'iv-btn', title: 'افتح الأصل أو نزّله', 'aria-label': 'افتح الأصل أو نزّله', target: '_blank', rel: 'noopener' }, '⬇️');
  const frame = f => h('iframe', { class: 'iv-frame' + (f.folder ? ' iv-dir' : ''), src: f.embed, title: f.name, allow: 'autoplay; fullscreen', allowfullscreen: true });
  const go = d => { if (l[i + d]) { i += d; show(); } };
  const show = () => { const f = l[i]; name.textContent = f.name; count.textContent = l.length > 1 ? `${i + 1} / ${l.length}` : ''; dl.href = safeHref(f.link || f.url) || '#'; view.classList.toggle('tf-emb', !!f.embed && !isImg(f) && !isVid(f));
    stage.replaceChildren(...[!isImg(f) && !isVid(f) ? frame(f) : isVid(f) ? h('video', { class: 'iv-img', src: f.url, controls: true, playsinline: true }) : h('img', { class: 'iv-img', src: f.url, alt: f.name, referrerpolicy: 'no-referrer', onerror: e => { if (f.embed) { view.classList.add('tf-emb'); e.target.replaceWith(frame(f)); } } }),
      i ? h('button', { type: 'button', class: 'iv-nav iv-prev', 'aria-label': 'اللي قبلها', onclick: () => go(-1) }, '›') : null, i < l.length - 1 ? h('button', { type: 'button', class: 'iv-nav iv-next', 'aria-label': 'اللي بعدها', onclick: () => go(1) }, '‹') : null].filter(Boolean)); };
  // dialog عشان يطلع فوق أي رسالة مفتوحة
  const view = h('dialog', { class: 'img-view tf-view', 'aria-label': 'معاينة الشغل' }, h('div', { class: 'iv-head' }, h('button', { type: 'button', class: 'iv-btn', 'aria-label': 'رجوع', onclick: () => view.close() }, '✕'), h('div', { class: 'iv-who' }, name), count, dl), stage);
  view.addEventListener('close', () => view.remove());
  view.addEventListener('keydown', e => { if (e.key === 'ArrowLeft') go(1); else if (e.key === 'ArrowRight') go(-1); });
  let x0 = null;
  view.addEventListener('touchstart', e => { x0 = e.touches.length === 1 ? e.touches[0].clientX : null; }, { passive: true });
  view.addEventListener('touchend', e => { if (x0 == null) return; const d = e.changedTouches[0].clientX - x0; x0 = null; if (Math.abs(d) > 50) go(d > 0 ? 1 : -1); });
  stage.addEventListener('click', e => { if (e.target === stage) view.close(); });
  show(); document.body.append(view); view.showModal();
}
