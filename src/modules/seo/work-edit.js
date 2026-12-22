// تعديل بند شغل السيو أو شيله، من أي تاب. «الشيل» علامة removed مش مسح، فالتراجع بيرجّع البند بكل اللي فيه.
import { h } from '../../core/ui.js';
import { uiForm } from '../../core/dialog.js';
import { undoToast } from '../../core/undo.js';

export const PR = { high: '🔴 مهم', normal: '🟡 عادي', low: '⚪ مش مستعجل' };
export const ST_NAMES = { open: 'مفتوح', done: 'خلص', skip: 'مش هيتعمل' };
const write = ({ store, brand }, id, patch) => store.setMdoc(brand.id, 'seo', 'work', id, patch);
const select = (opts, v) => { const s = h('select', {}, Object.entries(opts).map(([k, l]) => h('option', { value: k }, l))); s.value = v; return s; };
export const removeWork = (ctx, id) => write(ctx, id, { removed: true });

// onChange('saved' | 'removed' | 'back'): الشاشة بترسم نفسها حسبها
export async function editWork(ctx, id, onChange) {
  const i = (await ctx.store.mdocs(ctx.brand.id, 'seo', 'work')).find(x => x.id === id && !x.removed);
  if (!i) throw new Error('البند ده مش موجود. حدّث الصفحة.');
  const title = h('input', {}), detail = h('textarea', { rows: 4 }), note = h('textarea', { rows: 2, placeholder: 'اللي اتعمل أو ليه مش هيتعمل' });
  title.value = i.title || ''; detail.value = i.detail || ''; note.value = i.note || '';
  const v = await uiForm('تعديل بند الشغل', {
    title: ['المطلوب', title], detail: ['التفاصيل', detail], priority: ['الأهمية', select(PR, PR[i.priority] ? i.priority : 'normal')], status: ['الحالة', select(ST_NAMES, i.status || 'open')], note: ['ملاحظة', note],
  }, { ok: 'احفظ', check: x => x.title ? null : 'اكتب المطلوب.', extra: { label: '🗑️ شيلها من الشغل', value: 'remove' } });
  if (!v) return;
  if (v === 'remove') {
    await removeWork(ctx, id); await onChange('removed');
    undoToast('اتشالت من شغل السيو', async () => { await write(ctx, id, { removed: false }); await onChange('back'); });
    return;
  }
  const next = { ...v, title: v.title.slice(0, 200), detail: v.detail.slice(0, 2000), note: v.note.slice(0, 1000) };
  await write(ctx, id, next); await onChange('saved');
  undoToast('اتحفظ التعديل', async () => { await write(ctx, id, { title: i.title || '', detail: i.detail || '', priority: i.priority || 'normal', status: i.status || 'open', note: i.note || '' }); await onChange('saved'); });
}
