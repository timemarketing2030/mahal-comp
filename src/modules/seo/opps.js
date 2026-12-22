// «💡 الفرص»: السيرفر بيحسبها من سيرش كونسول (functions/src/seo-insights.js)، ومن هنا بتنزل بند شغل بضغطة.
import { h, empty } from '../../core/ui.js';
import { ui, n0, pct, pos, pageLink, path, call, loader, table, toWork, workIds, NOT_LINKED } from './parts.js';

const WHY = { rank: 'الترتيب نزل', demand: 'الناس بتدوّر أقل (الترتيب ثابت)', ctr: 'بتظهر بس بيضغطوا أقل', gone: 'اختفت من جوجل' };
const FIX = {
  lowCtr: 'اكتب عنوان ووصف سيو أوضح للصفحة: الكلمة نفسها في أول العنوان، وميزة تخلي العميل يضغط (الضمان، الشحن، السعر).',
  near: 'قوّي الصفحة: زوّد فقرة بتجاوب على الكلمة دي، وحط لينك داخلي ليها من القسم ومن مقال مناسب.',
  rank: 'راجع الصفحة قصاد أول 3 نتايج في جوجل: ناقصها إيه؟ حدّث المحتوى واللينكات الداخلية.',
  demand: 'غالبًا موسم أو طلب أقل. اتأكد إن مفيش مشكلة في الصفحة، وراجعها الشهر الجاي.',
  ctr: 'جرّب عنوان ووصف سيو جديد. ممكن منافس بقى بيعرض سعر أو تقييم جنب نتيجته.',
  gone: 'افتح الصفحة واتأكد إنها شغالة، وبعدين افحص اللينك في سيرش كونسول. لو اتمسحت حوّلها لأقرب بديل.',
  cannibal: 'اختار صفحة واحدة تبقى الأساس للكلمة دي، وخلي الباقي يلينك عليها ويركّز على كلمة تانية.',
};
export const KINDS = [['lowCtr', '👀 بتظهر ومحدش بيضغط'], ['near', '🎯 قربت من الأول'], ['falling', '📉 صفحات بتقع'], ['cannibal', '⚔️ صفحات بتنافس بعض'], ['rising', '🚀 طالعة']];

// كل فرصة ← بند شغل جاهز
export function asWork(type, x) {
  const q = { kind: 'query', clicks: x.clicks, impressions: x.impressions, position: x.position };
  const urls = x.page ? [{ u: x.page, label: path(x.page) }] : [];
  if (type === 'lowCtr') return { type, key: x.key, base: q, group: 'فرص من الأرقام', priority: 'high', title: `زوّد الضغط على «${x.key}»`, detail: `بتظهر ${n0(x.impressions)} مرة في الترتيب ${pos(x.position)} ونسبة النقر ${pct(x.ctr)}.\n${FIX.lowCtr}`, urls };
  if (type === 'near') return { type, key: x.key, base: q, group: 'فرص من الأرقام', priority: 'normal', title: `طلّع «${x.key}» لأول 3 نتايج`, detail: `ترتيبها ${pos(x.position)} وبتظهر ${n0(x.impressions)} مرة.\n${FIX.near}`, urls };
  if (type === 'falling') return { type, key: x.key, base: { ...q, kind: 'page' }, group: 'صفحات بتقع', priority: 'high', title: `صفحة بتقع: ${path(x.url)}`, detail: `كانت ${n0(x.prevClicks)} نقرة وبقت ${n0(x.clicks)}. السبب: ${WHY[x.why]}.\n${FIX[x.why]}`, urls: [{ u: x.url, label: path(x.url) }] };
  if (type === 'cannibal') return { type, key: x.key, base: q, group: 'صفحات بتنافس بعض', priority: 'normal', title: `وحّد صفحة «${x.key}»`, detail: FIX.cannibal, urls: x.pages.map(p => ({ u: p.url, label: path(p.url) })) };
  return null;
}
// أهم حاجات تتعمل دلوقتي (للملخص): الواقع الأول، بعده الأقرب لنقرات زيادة
export const topActions = (r, n = 5) => [...r.falling.map(x => ['falling', x, x.lost]), ...r.lowCtr.map(x => ['lowCtr', x, x.gain]), ...r.near.map(x => ['near', x, x.gain])]
  .filter(x => x[2] > 0).sort((a, b) => b[2] - a[2]).slice(0, n).map(([t, x, score]) => ({ type: t, x, score }));

export function oppsTab(ctx) {
  return loader(async fresh => {
    const [r, ids] = await Promise.all([call(ctx.store, ctx.brand.id, 'opps', { fresh }), workIds(ctx)]);
    if (!r.linked || r.noGsc) return NOT_LINKED();
    const box = h('div', {}), chips = h('div', { class: 'chips' });
    const draw = () => {
      chips.replaceChildren(...KINDS.map(([k, l]) => h('button', { class: k === ui.opp ? 'on' : '', onclick: () => { ui.opp = k; draw(); } }, `${l} (${r.counts[k]})`)));
      box.replaceChildren(view(ui.opp, r[ui.opp], r) || empty('مفيش حاجة هنا في الفترة دي 👌'));
    };
    const w = (t, x) => toWork(ctx, asWork(t, x), ids);
    const page = x => x.page ? pageLink(x.page) : '—';
    const more = (k, rows) => r.counts[k] > rows.length ? ` بيتعرض أهم ${rows.length} من ${r.counts[k]}.` : '';
    const view = (k, rows) => ({
      lowCtr: () => table('', ['الكلمة', 'الصفحة', 'الظهور', 'الترتيب', 'نسبة النقر', 'نقرات ممكنة', ''], rows.map(x => [x.key, page(x), n0(x.impressions), pos(x.position), pct(x.ctr), '+' + n0(x.gain), w(k, x)]), `في أول صفحة في جوجل بس الضغط أقل من نص المتوقع لترتيبها. ${FIX.lowCtr}${more(k, rows)}`),
      near: () => table('', ['الكلمة', 'الصفحة', 'الظهور', 'الترتيب', 'النقرات', 'نقرات ممكنة', ''], rows.map(x => [x.key, page(x), n0(x.impressions), pos(x.position), n0(x.clicks), '+' + n0(x.gain), w(k, x)]), `ترتيبها من 4 لـ 20، زقّة صغيرة تطلّعها. ${FIX.near}${more(k, rows)}`),
      falling: () => table('', ['الصفحة', 'كانت', 'بقت', 'الترتيب', 'السبب', ''], rows.map(x => [pageLink(x.url), n0(x.prevClicks), n0(x.clicks), `${pos(x.prevPosition)} ← ${pos(x.position)}`, WHY[x.why], w(k, x)]), `خسرت 30% أو أكتر من نقراتها عن الفترة اللي قبلها.${more(k, rows)}`),
      cannibal: () => table('', ['الكلمة', 'الصفحات', 'الظهور', ''], rows.map(x => [x.key, h('ul', { class: 'small' }, x.pages.map(p => h('li', {}, pageLink(p.url), ` · ترتيب ${pos(p.position)} · ${n0(p.impressions)} ظهور`))), n0(x.impressions), w(k, x)]), `كلمة واحدة وجوجل محتار بين كذا صفحة عندنا. ${FIX.cannibal}${more(k, rows)}`),
      rising: () => table('', ['الكلمة', 'الصفحة', 'كانت', 'بقت', 'الترتيب'], rows.map(x => [x.key, page(x), n0(x.prevClicks), n0(x.clicks), pos(x.position)]), `نقراتها زادت 50% أو أكتر. اكتب حاجة تانية في نفس الموضوع طول ما هو شغال.${more(k, rows)}`),
    }[k])();
    draw();
    return [h('p', { class: 'muted small' }, `من ${r.from} لـ ${r.to} · من غير الكلمات اللي فيها اسم البراند (${r.terms.join('، ') || '—'}) · «نقرات ممكنة» تقدير على متوسطات عامة، للترتيب بس.`), chips, box];
  });
}
