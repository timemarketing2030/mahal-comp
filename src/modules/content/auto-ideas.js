// كارت «مقترحات المنصة» في «أفكاري»: آخر اقتراح حصل إمتى وطلّع إيه، وزرار «اقترح دلوقتي» للمعتمد ومدير القسم.
import { h } from '../../core/ui.js';
import { uiAlert, uiError } from '../../core/dialog.js';

const when = v => new Date(v).toLocaleString('ar-EG', { dateStyle: 'medium', timeStyle: 'short' });
export function autoIdeasCard(ctx, R, api, after) {
  const cfg = ctx.brand?.modules?.content || {}, can = !ctx.viewAs && ['approver', 'manager'].includes(ctx.role);
  if (!R.native || (!cfg.autoIdeas && !can)) return null;
  const info = h('div', { class: 'small muted' }), go = can ? h('button', { class: 'btn small auto-go' }, '💡 اقترح دلوقتي') : null;
  const load = () => R.one('meta', 'autoIdeas').then(s => { info.replaceChildren(...[!cfg.autoIdeas ? h('p', {}, 'الاقتراح التلقائي مقفول. بيتفتح من الإدارة ← البراند ← الأقسام ← إعدادات استوديو المحتوى.') : null,
    s?.at ? h('p', {}, `آخر مرة ${when(s.at)}: ${s.added?.length ? 'نزلت ' + s.added.join('، ') : 'مفيش فكرة مناسبة'}`, s.note ? `. ${s.note}` : '') : h('p', {}, 'لسه مااقترحتش حاجة.'),
    s?.warn ? h('p', {}, 'ℹ️ ' + s.warn) : null, s?.error ? h('p', { class: 'err' }, '⚠️ ' + s.error) : null].filter(Boolean)); }).catch(() => {});
  if (go) go.onclick = async () => { go.disabled = true; go.textContent = 'بيدوّر على فيديوهات…';
    try { const r = await api('autoIdeas', {}); uiAlert(r.added.length ? `نزلت ${r.added.length === 1 ? 'فكرة' : 'فكرتين'} (${r.added.join('، ')}) في «مطلوب مني» عند المعتمد.` : `مفيش فكرة مناسبة المرة دي. ${r.note || ''}`); await after(); }
    catch (e) { uiError(e.message); go.disabled = false; go.textContent = '💡 اقترح دلوقتي'; load(); } };
  load();
  return h('div', { class: 'card' }, h('strong', {}, '🤖 مقترحات المنصة'), h('p', { class: 'small' }, 'المنصة بتدوّر على فيديوهات قصيرة حقيقية من سوق البراند على يوتيوب وتيك توك (وسناب لو لقت)، وتقترح لحد فكرتين على منتجاتنا الأكثر مبيعًا.'), info, go);
}
