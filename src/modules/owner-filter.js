// فلتر لوحة المالك (اسلام 31-12: «فلاتر فين؟»): الفترة والبراند فوق الكروت. الفترة للكروت و«صرف الإعلانات راح فين»، والبراند لكل أرقام الصفحة.
import { h, brandLogo } from '../core/ui.js';
import { moveYm, lastDay, dayBefore } from './owner-flow.js';

export const MAX_DAYS = 92; // حد accountingSummary على السيرفر
const back = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') - n * 864e5).toISOString().slice(0, 10);
export const PERIODS = [['today', 'النهارده'], ['yesterday', 'امبارح'], ['week', 'آخر 7 أيام'], ['month', 'الشهر ده'], ['last', 'الشهر اللي فات'], ['custom', 'فترة تانية']];
// أول وآخر يوم في الفترة، أو error لو الاختيار مايتحسبش
export function rangeOf({ period, from, to }, today) {
  const ym = today.slice(0, 7), prev = moveYm(ym, -1);
  if (period === 'today') return { from: today, to: today };
  if (period === 'yesterday') return { from: dayBefore(today), to: dayBefore(today) };
  if (period === 'week') return { from: back(today, 6), to: today };
  if (period === 'last') return { from: prev + '-01', to: lastDay(prev) };
  if (period !== 'custom') return { from: ym + '-01', to: today };
  if (!from || !to) return { error: 'اختار أول يوم وآخر يوم.' };
  if (from > to) [from, to] = [to, from];
  if (to > today) to = today;
  if (from > to) return { error: 'الفترة دي لسه ماجتش.' };
  if ((Date.parse(to) - Date.parse(from)) / 864e5 + 1 > MAX_DAYS) return { error: 'أطول فترة 92 يوم. قصّر الفترة شوية.' };
  return { from, to };
}
// أرقام الاختيار من رد accountingSummary: المجمّع أو براند واحد (null = حساباته مش مفعّلة)
export const pickSum = (r, brand) => brand === 'all' ? r.combined || r.brands[0] : r.brands.find(b => b.brandId === brand) || null;

if (!document.getElementById('own-filter-css')) document.head.append(h('style', { id: 'own-filter-css' }, `
.owx { display:grid; gap:10px; }
.owx-r { display:flex; flex-wrap:wrap; gap:8px; align-items:center; }
.owx button { background:#16212f; color:#e8eef6; border:1px solid #3a5577; border-radius:999px; min-height:40px; padding:6px 15px; font:inherit; font-size:.9em; display:inline-flex; align-items:center; gap:6px; cursor:pointer; }
.owx button:hover { background:#2c405a; } .owx button.on { background:#5fd3b0; border-color:#5fd3b0; color:#0f1722; font-weight:700; }
.owx-d { display:grid; grid-template-columns:repeat(2,minmax(0,200px)); gap:10px; }
.owx-d label { display:grid; gap:4px; color:#a9b8c9; font-size:.85em; min-width:0; }
.owx-d input { width:100%; min-width:0; box-sizing:border-box; min-height:42px; font:inherit; font-size:16px; background:#16212f; color:#e8eef6; border:1px solid #3a5577; border-radius:10px; padding:6px 10px; color-scheme:dark; }
.owx [hidden], .dash > [hidden] { display:none; }
@media (max-width:640px) { .owx button { padding:6px 12px; } }
`));

// onChange(state) بيتنده مع كل اختيار. brands = براندات الشخص
export function filterBar({ brands, today, onChange }) {
  // أول يوم في الشهر الشهر لسه فاضي (ومنصات الإعلانات مابعتتش صرف اليوم)، فبنفتح على اللي فات
  const state = { period: today.endsWith('-01') ? 'last' : 'month', brand: 'all', from: today.slice(0, 7) + '-01', to: today };
  const rows = [];
  const pills = (key, label, items) => {
    const bs = items.map(([v, ...kids]) => [v, h('button', { type: 'button', onclick: () => { if (state[key] !== v) { state[key] = v; paint(); onChange(state); } } }, kids)]);
    rows.push([key, bs]);
    return h('div', { class: 'owx-r', role: 'group', 'aria-label': label }, bs.map(b => b[1]));
  };
  const day = (key, label) => h('label', {}, label, h('input', { type: 'date', max: today, value: state[key], onchange: e => { state[key] = e.target.value; onChange(state); } }));
  const dates = h('div', { class: 'owx-d' }, day('from', 'من'), day('to', 'إلى'));
  const paint = () => {
    for (const [key, bs] of rows) for (const [v, b] of bs) { b.classList.toggle('on', state[key] === v); b.setAttribute('aria-pressed', String(state[key] === v)); }
    dates.hidden = state.period !== 'custom';
  };
  const el = h('div', { class: 'owx' }, pills('period', 'الفترة', PERIODS), dates,
    brands.length > 1 ? pills('brand', 'البراند', [['all', 'كل البراندات'], ...brands.map(b => [b.id, brandLogo(b, 20), b.name])]) : null);
  paint();
  return { el, state };
}
