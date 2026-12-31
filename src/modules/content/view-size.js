// طريقة العرض في استوديو المحتوى زي ويندوز: حجم الصور أو قايمة. اختيار الشخص على جهازه، والتلقائي متوسط.
import { h } from '../../core/ui.js';
export const VIEWS = [['xl', 'كبير جدًا'], ['l', 'كبير'], ['m', 'متوسط'], ['s', 'صغير'], ['list', 'قايمة']];
const KEY = 'mahal_ct_view';
export const cleanView = v => (VIEWS.some(x => x[0] === v) ? v : 'm');
const read = () => { try { return cleanView(localStorage.getItem(KEY)); } catch { return 'm'; } };
// host = الفولدر اللي جواه الشبكات: الحجم بيتطبق عليه كله من غير إعادة رسم
export function viewPicker(host) {
  let now = read(); host.dataset.view = now;
  const list = h('div', { class: 'cv-list' }), name = h('span', { class: 'cv-now' }), box = h('details', { class: 'cv' }, h('summary', { title: 'طريقة العرض', 'aria-label': 'طريقة العرض' }, h('span', { 'aria-hidden': 'true' }, '⊞'), name), list);
  const fill = () => { name.textContent = VIEWS.find(v => v[0] === now)[1];
    list.replaceChildren(...VIEWS.map(([id, l]) => h('button', { type: 'button', 'aria-pressed': String(id === now), onclick: () => { now = id; host.dataset.view = id; try { localStorage.setItem(KEY, id); } catch {} box.open = false; fill(); } }, h('i', { class: 'cv-i ' + id, 'aria-hidden': 'true' }), l))); };
  const out = e => { if (!box.isConnected) return document.removeEventListener('pointerdown', out, true); if (!box.contains(e.target)) box.open = false; };
  document.addEventListener('pointerdown', out, true);
  fill(); return box;
}
