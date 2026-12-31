// عارض الصور والفيديو جوه المنصة كلها: كارت المهمة، الاستوديو، المكتبة، الشات، المنتجات، الطلبات.
// الصورة بتكبر من مكانها، وبتتقرّب بالعجلة أو صباعين أو ضغطتين، والسحب بيقلّب، والسحب لتحت بيقفل، والمصغّرات تحت.
import { h, safeHref } from './ui.js';
const isImg = f => /^image\//.test(f.type || ''), isVid = f => /^video\//.test(f.type || '');
const P = { x: '<path d="M6 6l12 12M18 6L6 18"/>', dl: '<path d="M12 4v11m-5-5 5 5 5-5M5 20h14"/>', zoom: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5 21 21M10.5 7.5v6m-3-3h6"/>', next: '<path d="m9 5 7 7-7 7"/>', prev: '<path d="m15 5-7 7 7 7"/>',
  play: '<path d="M7 4.5v15l12-7.5z" fill="currentColor"/>', pause: '<path d="M8 5v14M16 5v14" stroke-width="3"/>', on: '<path d="M4 9v6h4l5 4V5L8 9z" fill="currentColor"/><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/>', off: '<path d="M4 9v6h4l5 4V5L8 9z" fill="currentColor"/><path d="m17 9.5 5 5m0-5-5 5"/>', full: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>' };
const ico = k => { const s = h('span', { class: 'lv-i', 'aria-hidden': 'true' }); s.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${P[k]}</svg>`; return s; };
const btn = (k, label, onclick, cls = '') => h('button', { type: 'button', class: 'lv-b ' + cls, title: label, 'aria-label': label, onclick: e => { e.stopPropagation(); onclick(e); } }, ico(k));
const clock = s => { s = Math.floor(s || 0); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const calm = () => matchMedia('(prefers-reduced-motion:reduce)').matches;
// آخر مكان اتداس: الصورة بتكبر منه وبترجعله
let from = null;

// الجودة الأصلية بتنزل ورا النسخة الخفيفة وهي شغالة، ولما تبقى جاهزة بتحل مكانها من نفس الثانية
const Q = { wait: '⏳ الجودة الأصلية بتتحمّل', done: '✨ الجودة الأصلية' };
function best(f, v) {
  if (!f.full || f.full === f.url) return null; const chip = h('span', { class: 'lv-q' }, Q.wait), w = h('video', { muted: true, preload: 'auto' }); let went = false;
  const swap = () => { if (went || !v.isConnected) return; went = true; const t = v.currentTime, was = !v.paused, rate = v.playbackRate, c = h('canvas', { class: 'lv-m lv-still', width: v.videoWidth || 1, height: v.videoHeight || 1 });
    try { c.getContext('2d').drawImage(v, 0, 0); v.after(c); } catch {} // آخر لقطة ظاهرة لحد ما الأصل يشتغل
    const set = (url, end) => { v.addEventListener('loadedmetadata', () => { v.currentTime = t; v.playbackRate = rate; if (was) v.play().catch(() => {}); }, { once: true }); v.addEventListener('seeked', () => setTimeout(() => { c.remove(); end(); }, 60), { once: true }); v.src = url; };
    const old = v.onerror; v.onerror = () => { v.onerror = old; chip.remove(); set(f.url, () => {}); }; set(f.full, () => { v.onerror = old; chip.textContent = Q.done; }); w.removeAttribute('src'); w.load(); };
  w.oncanplaythrough = swap; w.onsuspend = () => { if (w.readyState) swap(); }; w.onerror = () => { if (!went) chip.remove(); }; w.src = f.full; w.load();
  chip.stop = () => { if (!went) { went = true; w.removeAttribute('src'); w.load(); } }; return chip;
}

// مشغّل الفيديو: ضغطة تشغّل أو توقف، والشريط للتنقّل، والسرعة والصوت وملء الشاشة
function player(f, onfail) {
  const v = h('video', { class: 'lv-m', src: f.url, poster: f.thumb || null, playsinline: true, loop: true, preload: 'auto', onerror: onfail });
  const flip = () => v.paused ? v.play().catch(() => {}) : v.pause(), play = btn('play', 'شغّل أو وقّف', flip), big = h('span', { class: 'lv-big', 'aria-hidden': 'true' }, ico('play'));
  const bar = h('input', { type: 'range', min: 0, max: 1000, value: 0, class: 'lv-seek', dir: 'ltr', 'aria-label': 'مكان الفيديو', oninput: () => { if (v.duration) v.currentTime = bar.value / 1000 * v.duration; } }), time = h('small', { class: 'lv-t', dir: 'ltr' }, '0:00');
  const mute = btn('on', 'الصوت', () => { v.muted = !v.muted; }), speed = h('button', { type: 'button', class: 'lv-b lv-sp', dir: 'ltr', title: 'السرعة', 'aria-label': 'السرعة', onclick: e => { e.stopPropagation(); const l = [1, 1.5, 2, 0.5]; v.playbackRate = l[(l.indexOf(v.playbackRate) + 1) % l.length]; speed.textContent = v.playbackRate + '×'; } }, '1×');
  const box = h('div', { class: 'lv-v' }, v, big), ctl = h('div', { class: 'lv-ctl', dir: 'ltr' }, play, bar, time, mute, speed, btn('full', 'ملء الشاشة', () => document.fullscreenElement ? document.exitFullscreen() : v.requestFullscreen ? v.requestFullscreen().catch(() => {}) : v.webkitEnterFullscreen?.()));
  const sync = () => { play.replaceChildren(ico(v.paused ? 'play' : 'pause')); box.classList.toggle('paused', v.paused); };
  for (const e of ['play', 'pause']) v.addEventListener(e, sync); sync();
  v.addEventListener('timeupdate', () => { const p = v.duration ? v.currentTime / v.duration * 1000 : 0; bar.value = p; bar.style.setProperty('--p', p / 10 + '%'); time.textContent = `${clock(v.currentTime)} / ${clock(v.duration)}`; });
  v.addEventListener('volumechange', () => mute.replaceChildren(ico(v.muted ? 'off' : 'on')));
  return { box, ctl, flip, v, best: () => best(f, v) };
}

// f = { id, name, url, type, thumb } — f.full = الجودة الأصلية (بتحل مكان url وهو مكبّر). f.embed = بيتعرض بمشغّل خارجي جوه المنصة (درايف، إنستجرام…)، وf.link = الأصل لو غير url
// opts.at = الثانية اللي الفيديو يكمّل منها. f.sub = سطر تحت الاسم، f.text = كلام تحت الصورة. opts.actions(f) = زراير زيادة [[الأيقونة، الاسم، اللي يتعمل]] وبتقفل العارض
export function viewFiles(files, id, { actions, at = 0 } = {}) {
  const l = files.filter(f => isImg(f) || isVid(f) || f.embed); if (!l.length) return null;
  let i = Math.max(0, l.findIndex(f => f.id === id)), cur = null, closed = false, back = false;
  const start = from, rtl = getComputedStyle(document.documentElement).direction === 'rtl' ? -1 : 1; // العربي: اللي بعدها على الشمال
  const name = h('b', { class: 'no-dialect', dir: 'auto' }), sub = h('small', { class: 'no-dialect' }), count = h('span', { class: 'lv-n', dir: 'ltr' }), acts = h('span', { class: 'lv-acts' }), stage = h('div', { class: 'lv-stage' }), glow = h('img', { class: 'lv-glow', alt: '', 'aria-hidden': 'true', referrerpolicy: 'no-referrer' });
  const cap = h('p', { class: 'lv-cap no-dialect', dir: 'auto' }), foot = h('div', { class: 'lv-foot' }), zoomB = btn('zoom', 'قرّب أو صغّر', () => zoomTo(cur.s > 1 ? 1 : 2.5));
  const dl = h('a', { class: 'lv-b', title: 'افتح الأصل أو نزّله', 'aria-label': 'افتح الأصل أو نزّله', target: '_blank', rel: 'noopener' }, ico('dl'));
  const prev = btn('prev', 'اللي قبلها', () => go(-1), 'lv-nav lv-prev'), next = btn('next', 'اللي بعدها', () => go(1), 'lv-nav lv-next');
  if (rtl < 0) { prev.replaceChildren(ico('next')); next.replaceChildren(ico('prev')); }
  const strip = l.length > 1 ? h('div', { class: 'lv-strip' }, l.map((f, k) => { const src = f.thumb || (isImg(f) ? f.url : ''), sign = () => h('span', { class: 'lv-e' }, ico(isImg(f) ? 'zoom' : 'play'));
    return h('button', { type: 'button', 'aria-label': f.name || String(k + 1), onclick: e => { e.stopPropagation(); go(k - i); } }, src ? h('img', { src, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer', onerror: e => e.target.replaceWith(sign()) }) : sign(), src && isVid(f) ? h('span', { class: 'lv-pl' }, ico('play')) : null); })) : null;
  const view = h('dialog', { class: 'lv', 'aria-label': 'معاينة الشغل' }, glow, stage, h('div', { class: 'lv-head' }, btn('x', 'اقفل', () => close()), h('div', { class: 'lv-who' }, name, sub), count, acts, zoomB, dl), prev, next, foot);

  // شريحة واحدة: الصورة (والمصغّرة مكانها لحد ما تنزل)، أو الفيديو، أو مشغّل خارجي
  const slide = f => {
    const el = h('div', { class: 'lv-s' }), o = { f, el, s: 1, x: 0, y: 0 };
    const frame = () => { o.m = null; el.classList.add('emb'); el.replaceChildren(h('iframe', { class: 'lv-f' + (f.folder ? ' dir' : ''), src: f.embed, title: f.name, allow: 'autoplay; fullscreen; encrypted-media', allowfullscreen: true })); if (o === cur) tools(); };
    const fail = () => f.embed ? frame() : el.replaceChildren(h('p', { class: 'lv-none' }, 'الملف ده ماظهرش هنا. افتح الأصل من السهم اللي فوق.'));
    if (isImg(f)) {
      const m = o.m = h('img', { class: 'lv-m', alt: f.name || '', draggable: false, referrerpolicy: 'no-referrer', onerror: () => { wait?.remove(); fail(); }, onload: () => { m.classList.add('in'); wait?.remove(); if (!f.full || o.q) return; const n = new Image(); n.referrerPolicy = 'no-referrer'; o.q = h('span', { class: 'lv-q' }, Q.wait); el.append(o.q);
        n.onload = () => { if (m.isConnected) { m.src = n.src; o.q.textContent = Q.done; } }; n.onerror = () => o.q.remove(); n.src = f.full; } });
      const wait = f.thumb && f.thumb !== f.url ? h('img', { class: 'lv-w', src: f.thumb, alt: '', referrerpolicy: 'no-referrer', onerror: e => e.target.remove() }) : h('span', { class: 'lv-w lv-spin' });
      el.append(wait, m); m.src = f.url;
    } else if (isVid(f)) { o.p = player(f, fail); if (at) { const s = at; at = 0; o.p.v.addEventListener('loadedmetadata', () => { o.p.v.currentTime = s; }, { once: true }); } el.append(o.p.box); } else frame();
    if (o.p) setTimeout(() => { if (o === cur && el.isConnected && (o.q = o.p.best())) el.append(o.q); }, 0);
    return o;
  };
  const tools = () => { zoomB.hidden = !cur.m; view.classList.toggle('lv-emb', cur.el.classList.contains('emb')); };
  const show = (d = 0) => {
    const f = l[i], old = cur; cur = slide(f); stage.append(cur.el);
    name.textContent = f.name || ''; sub.textContent = f.sub || ''; sub.hidden = !f.sub; count.textContent = `${i + 1} / ${l.length}`; count.hidden = l.length < 2; prev.hidden = !i; next.hidden = i > l.length - 2;
    dl.href = safeHref(f.link || f.url) || '#'; if (/^image\//.test(f.type)) dl.setAttribute('download', f.name || ''); else dl.removeAttribute('download');
    acts.replaceChildren(...(actions?.(f) || []).map(([sign, label, run]) => h('button', { type: 'button', class: 'lv-b', title: label, 'aria-label': label, onclick: () => { close(); run(); } }, sign)));
    cap.textContent = f.text || ''; foot.replaceChildren(...[f.text ? cap : null, cur.p?.ctl, strip].filter(Boolean)); foot.hidden = !foot.childNodes.length;
    const g = f.thumb || (isImg(f) ? f.url : ''); glow.hidden = !g; if (g) glow.src = g;
    [...(strip?.children || [])].forEach((b, k) => { b.classList.toggle('on', k === i); if (k === i) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); });
    if (strip) { const b = strip.children[i].getBoundingClientRect(), r = strip.getBoundingClientRect(); strip.scrollBy({ left: b.left + b.width / 2 - r.left - r.width / 2, behavior: d && !calm() ? 'smooth' : 'auto' }); }
    tools(); cur.p?.v.play().catch(() => {});
    if (old) { old.p?.v.pause(); old.q?.stop?.(); const x = d * rtl * 100, t = { duration: calm() ? 0 : 260, easing: 'cubic-bezier(.2,.8,.2,1)' };
      cur.el.animate([{ transform: `translateX(${x}%)`, opacity: .4 }, { transform: 'none', opacity: 1 }], t); old.el.style.pointerEvents = 'none';
      old.el.animate([{ transform: old.el.style.transform || 'none' }, { transform: `translateX(${-x}%)`, opacity: 0 }], t).onfinish = () => old.el.remove(); }
    for (const n of [l[i + 1], l[i - 1]]) if (n && isImg(n)) new Image().src = n.url; // اللي جنبها جاهزة قبل ما يقلّب
  };
  const go = d => { if (!d || !l[i + d]) return rest(); i += d; show(Math.sign(d)); };

  // التقريب والسحب
  const paint = soft => { if (!cur.m) return; const { m } = cur, w = stage.clientWidth, t = stage.clientHeight, mx = Math.max(0, (m.offsetWidth * cur.s - w) / 2), my = Math.max(0, (m.offsetHeight * cur.s - t) / 2);
    cur.x = Math.min(mx, Math.max(-mx, cur.x)); cur.y = Math.min(my, Math.max(-my, cur.y)); m.style.transition = soft && !calm() ? 'transform .22s ease' : ''; m.style.transform = cur.s === 1 ? '' : `translate(${cur.x}px,${cur.y}px) scale(${cur.s})`; view.classList.toggle('zoomed', cur.s > 1); };
  const zoomTo = (s, cx, cy, soft = true) => { if (!cur.m) return; s = Math.min(5, Math.max(1, s)); const r = stage.getBoundingClientRect(), px = (cx ?? r.left + r.width / 2) - r.left - r.width / 2, py = (cy ?? r.top + r.height / 2) - r.top - r.height / 2;
    cur.x = px - (px - cur.x) * s / cur.s; cur.y = py - (py - cur.y) * s / cur.s; cur.s = s; if (s === 1) cur.x = cur.y = 0; paint(soft); };
  const rest = () => { const e = cur.el, a = e.style.transform; e.style.transform = ''; view.style.removeProperty('--fade'); if (a) e.animate([{ transform: a }, { transform: 'none' }], { duration: calm() ? 0 : 180, easing: 'ease-out' }); };
  const on = new Map(); let g = null, tap = 0, tapT = 0;
  stage.addEventListener('pointerdown', e => { if (e.button) return; on.set(e.pointerId, e); try { stage.setPointerCapture(e.pointerId); } catch {}
    const [a, b] = [...on.values()]; if (b) rest(); g = b ? { two: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), s: cur.s } : { x: e.clientX, y: e.clientY, ox: cur.x, oy: cur.y, t: Date.now(), hit: e.target }; });
  stage.addEventListener('pointermove', e => { if (!on.has(e.pointerId) || !g) return; on.set(e.pointerId, e); const [a, b] = [...on.values()];
    if (b) { if (g.two) zoomTo(g.s * Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) / g.two, (a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2, false); return; }
    if (g.two) return; const dx = e.clientX - g.x, dy = e.clientY - g.y; if (!g.ax && Math.hypot(dx, dy) < 8) return; g.ax ||= Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
    if (cur.s > 1) { cur.x = g.ox + dx; cur.y = g.oy + dy; paint(); }
    else if (g.ax === 'x') cur.el.style.transform = `translateX(${l[i + (dx * rtl < 0 ? 1 : -1)] ? dx : dx / 4}px)`;
    else if (dy > 0) { cur.el.style.transform = `translateY(${dy}px) scale(${Math.max(.8, 1 - dy / 1200)})`; view.style.setProperty('--fade', Math.max(.25, 1 - dy / 500)); } });
  const up = e => { if (!on.delete(e.pointerId) || !g) return; if (on.size) { g = { two: 0 }; return; } const w = g; g = null; if (w.two != null) return; if (e.type === 'pointercancel') return rest();
    const dx = e.clientX - w.x, dy = e.clientY - w.y, fast = Date.now() - w.t < 250;
    if (w.ax) { if (cur.s > 1) return; if (w.ax === 'x' && (Math.abs(dx) > 90 || fast && Math.abs(dx) > 30)) return go(dx * rtl < 0 ? 1 : -1); if (w.ax === 'y' && (dy > 120 || fast && dy > 50)) return close(); return rest(); }
    click(e, w.hit); };
  stage.addEventListener('pointerup', up); stage.addEventListener('pointercancel', up);
  // الماوس: ضغطة على الصورة بتقرّبها، وبره الصورة بتقفل. اللمس: ضغطتين بيقرّبوا، وضغطة بتخفي الأزرار
  const click = (e, hit) => {
    if (cur.p) return hit === stage || hit === cur.el ? close() : cur.p.flip();
    const touch = e.pointerType !== 'mouse', out = hit !== cur.m;
    if (!touch) return out ? close() : zoomTo(cur.s > 1 ? 1 : 2.5, e.clientX, e.clientY);
    if (Date.now() - tap < 300) { tap = 0; clearTimeout(tapT); return zoomTo(cur.s > 1 ? 1 : 2.5, e.clientX, e.clientY); }
    tap = Date.now(); tapT = setTimeout(() => view.classList.toggle('bare'), 300); };
  stage.addEventListener('dragstart', e => e.preventDefault());
  stage.addEventListener('wheel', e => { if (!cur.m) return; e.preventDefault(); zoomTo(cur.s * Math.exp(-e.deltaY * (e.ctrlKey ? .01 : .0025)), e.clientX, e.clientY, false); }, { passive: false });
  view.addEventListener('keydown', e => { e.stopPropagation(); if (e.target.type === 'range' && e.key.startsWith('Arrow')) return;
    if (e.key === 'ArrowLeft') go(-rtl); else if (e.key === 'ArrowRight') go(rtl); else if (e.key === '+' || e.key === '=') zoomTo(cur.s * 1.5); else if (e.key === '-') zoomTo(cur.s / 1.5); else if (e.key === ' ' && cur.p && e.target.tagName !== 'BUTTON') { e.preventDefault(); cur.p.flip(); } });

  // الفتح والقفل من مكان الصورة في الصفحة، وزرار الرجوع في الموبايل بيقفل
  const morph = open => { const r = start?.isConnected && start.getBoundingClientRect(), s = stage.getBoundingClientRect(); if (calm() || !cur.el.animate) return null;
    const small = r?.width && r.bottom > 0 && r.top < innerHeight ? { transform: `translate(${r.left + r.width / 2 - s.left - s.width / 2}px,${r.top + r.height / 2 - s.top - s.height / 2}px) scale(${Math.min(1, Math.max(r.width / s.width, r.height / s.height))})`, opacity: .2 } : { transform: 'scale(.94)', opacity: 0 };
    const big = { transform: cur.el.style.transform || 'none', opacity: 1 }; return cur.el.animate(open ? [small, big] : [big, small], { duration: open ? 260 : 180, easing: 'cubic-bezier(.2,.8,.2,1)', fill: open ? 'none' : 'forwards' }); };
  const gone = () => { if (view.open) view.close(); view.remove(); removeEventListener('popstate', onBack); };
  function close() { if (closed) return; closed = true; clearTimeout(tapT); cur.p?.v.pause(); cur.q?.stop?.(); if (!back && history.state?.imgView) history.back(); view.classList.add('out'); const a = morph(false); if (a) { a.onfinish = gone; setTimeout(gone, 400); } else gone(); }
  const onBack = () => { back = true; close(); };
  view.addEventListener('cancel', e => { e.preventDefault(); e.stopPropagation(); close(); }); view.addEventListener('close', () => { if (!closed) { closed = true; if (!back && history.state?.imgView) history.back(); } gone(); });
  document.body.append(view); view.showModal(); show(); morph(true);
  history.pushState({ ...(history.state || {}), imgView: true }, ''); addEventListener('popstate', onBack);
  return view;
}

// أي صورة في المنصة جوه لينك بيفتح تاب جديد: بتتفتح في العارض ومعاها الصور اللي جنبها. Ctrl بيفتح التاب زي العادة
export function autoView() {
  document.addEventListener('click', e => { const t = e.target.closest?.('img, .wk, a, button'); from = t?.closest('.lv') ? from : t; }, true);
  const pic = a => { const img = a.querySelector('img'); if (!img || !/^(https:|data:image|blob:)/.test(a.href)) return null; const same = a.href === img.src || /\.(jpe?g|png|webp|gif|avif)$/i.test(a.pathname); return same ? { id: a.href, url: a.href, thumb: img.src, name: img.alt || a.title || '', type: 'image/*' } : null; };
  document.addEventListener('click', e => { if (e.defaultPrevented || e.button || e.ctrlKey || e.metaKey || e.shiftKey) return; const a = e.target.closest?.('a[target="_blank"]'), f = a && pic(a); if (!f) return;
    let box = a.parentElement; for (let n = 0; n < 2 && box && box.querySelectorAll('a[target="_blank"] img').length < 2; n++) box = box.parentElement;
    const all = [...(box?.querySelectorAll('a[target="_blank"]') || [a])].map(pic).filter(Boolean); e.preventDefault(); viewFiles(all.some(x => x.id === f.id) ? [...new Map(all.map(x => [x.id, x])).values()] : [f], f.id); });
}
