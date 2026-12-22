// تعديل بند شغل السيو أو شيله، من أي تاب. «الشيل» علامة removed مش مسح، فالتراجع بيرجّع البند بكل اللي فيه.
import { h } from '../../core/ui.js';
import { uiForm } from '../../core/dialog.js';
import { undoToast } from '../../core/undo.js';

export const PR = { high: '🔴 مهم', normal: '🟡 عادي', low: '⚪ مش مستعجل' };
const write = ({ store, brand }, id, patch) => store.setMdoc(brand.id, 'seo', 'work', id, patch);
const select = (opts, v) => { const s = h('select', {}, Object.entries(opts).map(([k, l]) => h('option', { value: k }, l))); s.value = v; return s; };
const setRemoved = (ctx, id, removed) => write(ctx, id, { removed });
export const removeWork = (ctx, id) => setRemoved(ctx, id, true);
export const bringBack = (ctx, id) => setRemoved(ctx, id, false);

// ضغطة واحدة بترجّع البند زي ما كان قبل «نزّلها شغل»
export async function takeOut(ctx, id, onChange) {
  await removeWork(ctx, id); await onChange('removed');
  undoToast('اتشالت من شغل السيو', async () => { await bringBack(ctx, id); await onChange('back'); });
}

// onChange('saved' | 'removed' | 'back'): الشاشة بترسم نفسها حسبها. الحالة والملاحظة مكانهم تاب «الشغل».
export async function editWork(ctx, id, onChange) {
  const i = (await ctx.store.mdocs(ctx.brand.id, 'seo', 'work')).find(x => x.id === id && !x.removed);
  if (!i) throw new Error('البند ده مش موجود. حدّث الصفحة.');
  const title = h('input', {}), detail = h('textarea', { rows: 4 });
  title.value = i.title || ''; detail.value = i.detail || '';
  const v = await uiForm('تعديل بند الشغل', { title: ['المطلوب', title], detail: ['التفاصيل', detail], priority: ['الأهمية', select(PR, PR[i.priority] ? i.priority : 'normal')] },
    { ok: 'احفظ التعديل', check: x => x.title ? null : 'اكتب المطلوب.' });
  if (!v) return;
  await write(ctx, id, { ...v, title: v.title.slice(0, 200), detail: v.detail.slice(0, 2000) }); await onChange('saved');
  undoToast('اتحفظ التعديل', async () => { await write(ctx, id, { title: i.title || '', detail: i.detail || '', priority: i.priority || 'normal' }); await onChange('saved'); });
}
