// «مكتبة الإبداع»: كل الشغل اللي اترفع واتعتمد من أي قسم في البراند (الاستوديو، المهام، بنرات الموقع، البلوجرز، صور المنتجات).
// الشاشة نفسها content/media.js، وصلاحيتها دور المحتوى زي ما كانت وهي تاب جوه الاستوديو.
import { h } from '../core/ui.js';
import { studioNative } from '../core/remote.js';
import { viewPicker } from './content/view-size.js';

export async function render(ctx) {
  const c = ctx.brand.modules?.content;
  if (!studioNative(ctx.brand) && !c?.betaNative) return h('div', { class: 'planned' }, h('div', { class: 'big' }, '📚'), h('h2', {}, 'مكتبة الإبداع'), h('p', {}, 'القسم ده لسه مش متاح للبراند ده.'), h('span', { class: 'pill' }, 'قريبًا'));
  const body = h('div', { class: 'content-body' }), bar = h('div', { class: 'tabs lib-bar' }, viewPicker(body));
  body.append(await (await import('./content/media.js')).render(ctx));
  return h('div', {}, bar, body);
}
