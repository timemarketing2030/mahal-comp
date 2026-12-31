// سحب كارت القطعة وإفلاته: بالماوس على طول، وبضغطة مطوّلة على الموبايل. أول ما السحب يبدأ بيظهر شريط تحت بالخانات المتاحة
// (اعتمد، رجّع…)، وفي خط الإنتاج عمود المرحلة نفسه خانة (data-stage). zones() = [{ id, label, tone, stage, locked }].
import { h } from '../../core/ui.js';
const HOLD = 380, MOVE = 7;
export function dragWork(el, zones, onDrop) {
  let start = null, hold = 0, live = null, at = [0, 0], tick = 0;
  const over = (x, y) => { const t = document.elementFromPoint(x, y); if (!t) return null;
    const z = t.closest('.dz'); if (z) return live.dock.contains(z) ? { z: live.zones[+z.dataset.i], el: z } : null;
    const c = t.closest('[data-stage]'), hit = c && live.zones.find(q => q.stage && q.stage === c.dataset.stage && !q.locked); return hit ? { z: hit, el: c } : null; };
  const begin = (x, y) => {
    const list = zones(); if (!list.length) return end();
    const r = el.getBoundingClientRect(), ghost = el.cloneNode(true); ghost.classList.add('dz-ghost'); ghost.style.width = Math.min(r.width, 190) + 'px';
    const dock = h('div', { class: 'dz-dock', role: 'status' }, list.map((z, i) => h('div', { class: 'dz ' + (z.locked ? 'locked' : z.tone || ''), 'data-i': i }, z.label)));
    live = { zones: list, ghost, dock, hit: null, cols: [...document.querySelectorAll('[data-stage]')].filter(c => list.some(z => z.stage === c.dataset.stage && !z.locked)) };
    live.cols.forEach(c => c.classList.add('dz-can')); document.body.append(ghost, dock); document.body.classList.add('dz-on'); el.classList.add('dz-from'); getSelection()?.removeAllRanges(); navigator.vibrate?.(15); move(x, y);
    // قرب الحرف: العمود اللي بعيد بيتجاب بالتمرير لوحده
    const kb = el.closest('.kb'); if (kb) tick = setInterval(() => { const r = kb.getBoundingClientRect(), d = at[0] < Math.max(r.left, 0) + 50 ? -14 : at[0] > Math.min(r.right, innerWidth) - 50 ? 14 : 0; if (d) { kb.scrollLeft += d; move(...at); } }, 16);
  };
  const move = (x, y) => { live.ghost.style.transform = `translate(${x - 60}px, ${y - 40}px)`;
    at = [x, y]; const hit = over(x, y); if (hit?.el !== live.hit?.el) { live.hit?.el.classList.remove('dz-hit'); hit?.el.classList.add('dz-hit'); } live.hit = hit; };
  const stop = e => { if (live) e.preventDefault(); };
  const onMove = e => { if (e.pointerId !== start?.id) return; if (live) return move(e.clientX, e.clientY);
    if (Math.hypot(e.clientX - start.x, e.clientY - start.y) < MOVE) return;
    start.touch ? end() : begin(e.clientX, e.clientY); }; // باللمس: الحركة قبل الضغطة المطوّلة = تمرير الصفحة
  const end = () => { clearTimeout(hold); clearInterval(tick); start = null; for (const [n, f] of [['pointermove', onMove], ['pointerup', up], ['pointercancel', end], ['keydown', esc]]) document.removeEventListener(n, f);
    document.removeEventListener('touchmove', stop);
    if (live) { live.ghost.remove(); live.dock.remove(); live.cols.forEach(c => c.classList.remove('dz-can')); live.hit?.el.classList.remove('dz-hit'); el.classList.remove('dz-from'); document.body.classList.remove('dz-on'); live = null; } };
  const esc = e => { if (e.key === 'Escape') end(); };
  const up = e => { if (e.pointerId !== start?.id) return; const was = !!live, z = live?.hit?.z; end();
    if (was) { const eat = c => { c.stopPropagation(); c.preventDefault(); }; document.addEventListener('click', eat, { capture: true, once: true }); setTimeout(() => document.removeEventListener('click', eat, true), 60); } // الإفلات مش ضغطة على الكارت
    if (z && !z.locked) onDrop(z); };
  el.addEventListener('pointerdown', e => { if (e.button || start || e.target.closest('video,iframe,input,select,textarea')) return; const touch = e.pointerType !== 'mouse';
    start = { id: e.pointerId, x: e.clientX, y: e.clientY, touch };
    document.addEventListener('pointermove', onMove); document.addEventListener('pointerup', up); document.addEventListener('pointercancel', end); document.addEventListener('keydown', esc);
    document.addEventListener('touchmove', stop, { passive: false });
    if (touch) hold = setTimeout(() => begin(e.clientX, e.clientY), HOLD); });
  el.addEventListener('dragstart', e => e.preventDefault());
  el.addEventListener('contextmenu', e => { if (start?.touch || live) e.preventDefault(); });
  return el;
}
