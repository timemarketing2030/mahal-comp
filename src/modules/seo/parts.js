// حاجات مشتركة بين تابات السيو: أرقام، جدول، رسم، ونداء السيرفر.
import { h } from '../../core/ui.js';
import { uiError } from '../../core/dialog.js';
import { undoToast } from '../../core/undo.js';
import { editWork, removeWork, takeOut } from './work-edit.js';

export const ui = { days: 28, tab: 'home', opp: 'lowCtr', prod: 'none', prodQ: '', prodN: 30, show: 'open' };
export const n0 = v => new Intl.NumberFormat('en-US').format(Math.round(+v || 0));
export const pct = v => (+v || 0).toFixed(1) + '%';
export const pos = v => +v ? (+v).toFixed(1) : '—';
export const path = u => { let p = String(u || ''); try { p = new URL(p).pathname; } catch { /* مسار بس */ } try { p = decodeURI(p); } catch { /* رابط متكسّر */ } return p || '/'; };
export const pageLink = u => /^https?:\/\//.test(u) ? h('a', { href: u, target: '_blank', rel: 'noopener', class: 'seo-url' }, path(u)) : h('span', { class: 'seo-url' }, path(u));

// التغيير عن الفترة اللي قبلها (في الترتيب: الرقم الأقل أحسن)
export function delta(cur, prev, goodUp = true) {
  if (!prev) return null;
  const p = Math.round(((cur - prev) / Math.abs(prev)) * 100);
  if (!p) return h('small', { class: 'muted' }, ' ثابت');
  return h('small', { class: (p > 0) === goodUp ? 'pos' : 'neg' }, ` ${p > 0 ? '▲' : '▼'} ${Math.abs(p)}%`);
}
export const kpi = (label, v, d, note) => h('div', { class: 'kpi' }, h('b', {}, v, d), h('span', {}, label), note ? h('small', { class: 'muted' }, note) : null);
export const kpis = (...xs) => h('div', { class: 'kpis' }, xs);

export function table(title, heads, rows, note) {
  if (!rows?.length) return null;
  return h('div', { class: 'card' }, title ? h('h4', {}, title) : null, note ? h('p', { class: 'muted small' }, note) : null,
    h('div', { class: 'table-wrap' }, h('table', {}, h('thead', {}, h('tr', {}, heads.map(x => h('th', {}, x)))), h('tbody', {}, rows.map(r => h('tr', {}, r.map(c => h('td', {}, c))))))));
}

// أعمدة لرقم واحد يوم بيوم (أو شهر بشهر). كل رقم ليه رسمة لوحده ومقياس لوحده، والمرور أو اللمس بيكتب الرقم.
export function bars(title, items, unit) {
  if (items.length < 2) return null;
  const W = 640, H = 120, bw = W / items.length, max = Math.max(1, ...items.map(i => i.v)), total = items.reduce((s, i) => s + i.v, 0);
  const idle = `${n0(total)} ${unit} في الفترة · أعلى رقم ${n0(max)}`;
  const read = h('small', { class: 'muted' }, idle);
  const box = h('div', { class: 'card seo-chart' }, h('div', { class: 'seo-chart-head' }, h('h4', {}, title), read), h('div', {}));
  box.lastChild.innerHTML = `<svg viewBox="0 0 ${W} ${H + 2}" class="ads-trend" role="img" aria-label="${title}" direction="ltr"><line x1="0" x2="${W}" y1="${H + 1}" y2="${H + 1}" stroke="var(--line)"/>${items.map((d, i) => {
    const bh = d.v ? Math.max(2, d.v / max * (H - 8)) : 0;
    return `<g data-i="${i}"><rect x="${i * bw}" y="0" width="${bw}" height="${H}" fill="transparent"/><rect class="b" x="${i * bw + Math.min(bw * .15, 8)}" y="${H - bh}" width="${bw - 2 * Math.min(bw * .15, 8)}" height="${bh}" rx="2" fill="var(--accent,#c9a227)"/></g>`;
  }).join('')}</svg><div class="seo-axis" dir="ltr"><span></span><span></span></div>`;
  const [a, b] = box.querySelectorAll('.seo-axis span'); a.textContent = items[0].k; b.textContent = items.at(-1).k;
  box.querySelectorAll('g').forEach(g => { const d = items[g.dataset.i]; const on = () => { read.textContent = `${d.k}: ${n0(d.v)} ${unit}`; }; g.addEventListener('pointerenter', on); g.addEventListener('click', on); });
  box.querySelector('svg').addEventListener('pointerleave', () => { read.textContent = idle; });
  return box;
}

// كاش قصير في الصفحة عشان التنقل بين التابات مايعيدش التحميل
const cache = new Map();
export async function call(store, brandId, part, { fresh = false, days = ui.days } = {}) {
  const k = `${brandId}|${part}|${days}`, hit = cache.get(k);
  if (hit && !fresh && Date.now() - hit.at < 10 * 6e4) return hit.p;
  const p = store.call('seoSearch', { brandId, days, fresh, ...(part ? { part } : {}) }).then(r => {
    if (part && r.linked && r.part !== part) throw new Error('الجزء ده محتاج تحديث السيرفر الأول.');
    return r;
  });
  cache.set(k, { at: Date.now(), p });
  p.catch(() => cache.delete(k));
  return p;
}
export const forget = (brandId, part) => { for (const k of [...cache.keys()]) if (k.startsWith(`${brandId}|${part}|`)) cache.delete(k); };

export const NOT_LINKED = () => h('div', { class: 'card' }, h('b', {}, 'سيرش كونسول وأناليتكس مش متربطين بالبراند ده لسه.'),
  h('p', { class: 'muted' }, 'الربط من الإدارة ← الربط والمفاتيح ← «🔎 سيرش كونسول وأناليتكس»: بياخد دقيقتين ومحتاج إيميل المنصة بس.'));

// شريط الفترة + تحديث، وتحته محتوى بيتحمّل
export function loader(draw, { days = true } = {}) {
  const wrap = h('div', {}), body = h('div', {});
  let run = 0;
  const go = async (fresh = false) => {
    const me = ++run;
    bar(); body.replaceChildren(h('p', { class: 'muted' }, 'بيحمّل من جوجل…'));
    let out;
    try { out = await draw(fresh); } catch (e) { out = h('p', { class: 'err' }, '⚠️ ' + e.message); }
    if (me !== run) return; // ضغط على فترة تانية وهو بيحمّل
    body.replaceChildren(...[out].flat(Infinity).filter(x => x != null && x !== false && x !== ''));
  };
  const strip = h('div', { class: 'chips seo-bar' });
  const bar = () => strip.replaceChildren(...(days ? [[7, '7 أيام'], [28, '28 يوم'], [90, '3 شهور']].map(([d, l]) => h('button', { class: d === ui.days ? 'on' : '', onclick: () => { ui.days = d; go(); } }, l)) : []),
    h('button', { onclick: () => go(true), title: 'هات أحدث أرقام من جوجل', 'aria-label': 'تحديث' }, '🔄'));
  wrap.append(strip, body);
  go();
  return wrap;
}

const hash = s => { let x = 0; for (const c of String(s)) x = (x * 31 + c.codePointAt(0)) >>> 0; return x.toString(36); };
export const canEdit = role => !!role && role !== 'viewer';
// زرار «نزّلها شغل»: البند بيتكتب في m/seo/work، وtrack بيخلّي الشاشة تقارن رقمه قبل وبعد
export function toWork(ctx, item, workIds) {
  if (!canEdit(ctx.role)) return null;
  const id = `${item.type}-${hash(item.key)}`, box = h('span', { class: 'seo-inwork' });
  // البند نزل: يتعدّل أو يتشال من مكانه، من غير ما تروح «شغل السيو»
  const act = (label, title, fn) => h('button', { class: 'btn small', title, onclick: async e => {
    const btn = e.currentTarget; btn.disabled = true;
    try { await fn(ctx, id, what => what === 'removed' ? removed() : back()); } catch (err) { uiError(err.message); } finally { btn.disabled = false; }
  } }, label);
  const added = () => box.replaceChildren(h('span', { class: 'pill green' }, '✓ في الشغل'),
    act('↩️ رجّعها زي ما كانت', 'شيلها من شغل السيو', takeOut), act('✏️ عدّل', 'عدّل المطلوب والتفاصيل', editWork));
  const removed = () => { workIds?.delete(id); forget(ctx.brand.id, 'track'); b.disabled = false; box.replaceChildren(b); };
  const back = () => { workIds?.add(id); added(); };
  const b = h('button', { class: 'btn small', onclick: async () => {
    b.disabled = true;
    try {
      const { type, key, base, ...doc } = item;
      const per28 = v => Math.round((+v || 0) * 28 / ui.days);
      await ctx.store.setMdoc(ctx.brand.id, 'seo', 'work', id, { ...doc, order: 50, status: 'open', removed: false, note: '', src: 'dash', addedAt: new Date().toISOString(),
        ...(base ? { track: { kind: base.kind, key, base: { clicks: per28(base.clicks), impressions: per28(base.impressions), position: base.position || 0 } } } : {}) });
      workIds?.add(id); forget(ctx.brand.id, 'track');
      added();
      undoToast('نزلت في شغل السيو', async () => { await removeWork(ctx, id); removed(); });
    } catch (e) { b.disabled = false; uiError(e.message); }
  } }, '➕ نزّلها شغل');
  if (workIds?.has(id)) added(); else box.replaceChildren(b);
  return box;
}
export const workIds = async ({ store, brand }) => new Set((await store.mdocs(brand.id, 'seo', 'work').catch(() => [])).filter(x => !x.removed).map(x => x.id));
