// كارت «استلام من الفرع»: نفسه في «تجهيز المحل» (المجهز) و«تجهيز الطلبات». الطلب بيظهر أول ما يوصل، ومن هنا بيتأكد إن العميل استلم.
// ctx: { act(act, o, collected) ← الضغطة على السيرفر، reload، can، images() ← صور المنتجات، extra(o) ← زراير زيادة للشاشة، folds }
import { h } from '../core/ui.js';
import { uiConfirm, uiError, uiAlert } from '../core/dialog.js';
import { curSign } from '../core/currency.js';
import { undoToast } from '../core/undo.js';
import { picBox, itemOpts } from './order-items.js';
import { facStrip, madeTag } from './factory-send.js';

const when = t => t ? new Intl.DateTimeFormat('ar-EG-u-nu-latn', { timeZone: 'Asia/Riyadh', weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' }).format(new Date(t)) : '';
const who = o => o.customer || `طلب ${o.ref}`;

export function pickupDesk(list, ctx) {
  const wait = (list || []).filter(o => o.state !== 'done'), fin = (list || []).filter(o => o.state === 'done');
  if (!wait.length && !fin.length) return null;
  const press = async (btn, act, o, collected = false) => {
    const t = btn.textContent; btn.disabled = true; btn.textContent = '⏳ لحظة…';
    try { const r = await ctx.act(act, o, collected); await ctx.reload(); return r || {}; }
    catch (e) { btn.disabled = false; btn.textContent = t; uiError(e.message); return null; }
  };
  // بيغيّر حالة الطلب في سلة (والعميل ممكن يوصله إشعار)، فبيتأكد الأول. الرجوع من «اتسلّمت» تحت
  const done = async (btn, o) => {
    if (!await uiConfirm(o.paid ? `العميل استلم الطلب ${o.ref}؟\nحالته في سلة هتبقى «تم التنفيذ».` : `استلم وحصّلت ${o.due} ${curSign()}؟\nالطلب ${o.ref} غير مدفوع. بعد التأكيد حالته في سلة هتبقى «تم التنفيذ».`, { ok: o.paid ? 'أيوه، استلم' : `استلم وحصّلت ${o.due}` })) return;
    const r = await press(btn, 'done', o, !o.paid);
    if (r?.closed === false) uiAlert(`التسليم اتسجّل.\nسلة ماغيّرتش الحالة لسه، وهنجرّب تاني لوحدنا كل شوية.`, { tone: 'warn' });
  };
  const missed = async (btn, o) => { if (await press(btn, 'missed', o)) undoToast(`${who(o)}: اتعلّم إنه ما استلمش`, async () => { await ctx.act('back', o); await ctx.reload(); }); };
  const back = async (btn, o) => {
    if (o.state === 'done' && !await uiConfirm(`ترجّع الطلب ${o.ref} لانتظار العميل؟\nحالته في سلة هترجع زي ما كانت قبل التسليم.`, { ok: 'رجّعه' })) return;
    await press(btn, 'back', o);
  };
  const items = o => h('div', {}, o.items.map((i, n) => h('div', { class: 'pk-item' }, picBox(ctx.images().then(m => m?.[o.ref]?.[n] || []), i.name), h('span', { class: 'pk-n' }, i.name, o.state === 'done' ? null : ctx.factory?.mark(i)), h('b', { class: 'pk-q' + (+i.qty > 1 ? ' many' : '') }, h('small', {}, 'العدد'), i.qty), itemOpts(i))));
  const row = o => h('div', { class: 'pd-row' },
    h('div', { class: 'pk-ref' }, h('b', {}, o.ref), o.gift ? ' 🎁' : '', h('span', { class: 'pk-paid' + (o.paid ? '' : ' due') }, o.paid ? '✅ مدفوع' : `💵 حصّل ${o.due} ${curSign()}`), h('span', { class: 'muted small' }, [o.customer, o.city].filter(Boolean).map(x => ' · ' + x).join(''))),
    o.state === 'missed' ? h('div', { class: 'pk-note small' }, `⏳ العميل ما استلمش${o.missedBy ? ' · علّمها ' + o.missedBy : ''}${o.missedAt ? ' · ' + when(o.missedAt) : ''}. الطلب لسه مستني.`) : null,
    o.state !== 'done' ? madeTag(o) : null, items(o),
    // جزء منه أو كله في المصنع: مايتسلّمش لحد ما يرجع
    o.factory ? facStrip(o, ctx.factory) : null,
    h('div', { class: 'pd-acts' }, ctx.can && !o.factory ? h('button', { class: 'pk-go', onclick: e => done(e.currentTarget, o) }, o.paid ? '✅ العميل استلم' : `✅ استلم ودفع ${o.due} ${curSign()}`) : null,
      ctx.can && o.state !== 'missed' && !o.factory ? h('button', { class: 'pk-btn', onclick: e => missed(e.currentTarget, o) }, '✖️ ما استلمش') : null, ctx.extra?.(o) || null));
  const old = o => h('div', { class: 'pk-old' }, h('div', { class: 'pk-ref' }, '✅ ', h('b', {}, o.ref), h('span', { class: 'muted small' }, [o.customer, o.doneBy && `سلّمه ${o.doneBy}`, when(o.doneAt), o.collected && `حصّل ${o.collected} ${curSign()}`].filter(Boolean).map(x => ' · ' + x).join(''))),
    o.closed ? null : h('div', { class: 'pk-note small' }, `⚠️ حالته في سلة لسه ماتغيّرتش${o.statusError ? ': ' + o.statusError : ''}. هنجرّب تاني لوحدنا.`),
    ctx.can ? h('button', { class: 'btn small', style: 'justify-self:start', onclick: e => back(e.currentTarget, o) }, '↩️ رجّعه، لسه ما استلمش') : null);
  const folds = ctx.folds || {};
  return h('div', { class: 'card pk-card pd' },
    h('div', { class: 'pk-head' }, h('strong', { class: 'pk-title' }, `🏬 استلام من الفرع${wait.length ? ` (${wait.length})` : ''}`)),
    h('div', { class: 'muted small' }, wait.length ? 'جهّز الطلب، ولما العميل ييجي أكّد الاستلام.' : 'مفيش طلبات مستنية عميل دلوقتي.'),
    wait.length ? h('div', { class: 'pd-list' }, wait.map(row)) : null,
    fin.length ? h('details', { open: !!folds.done, ontoggle: e => { folds.done = e.currentTarget.open; } }, h('summary', {}, `اتسلّمت (${fin.length})، آخر 14 يوم`), fin.map(old)) : null);
}
