// «مكان الشغل» بتاع المهمة: القسم، وعلى التاب اللي فيه الشغل لو القسم محدده (taskTab في modules/index.js).
// locked = القسم مش مفتوح للشخص ده، فاللينك كان بيرميه على الرئيسية من غير ما يقول ليه.
import { h } from './ui.js';
import { moduleById } from '../modules/index.js';
import { modulesFor } from './permissions.js';

export function taskPlace(t, member, brands = []) {
  const brand = t?.brandId && brands.find(b => b.id === t.brandId), id = t?.module || 'home';
  if (!brand) return null;
  if (!modulesFor(member, brand).some(m => m.id === id)) return { locked: true };
  const tab = moduleById(id)?.taskTab;
  return { href: `#/${brand.id}/${id}${tab ? '/' + tab : ''}` };
}
export function placeLink(t, { member, brands }, { cls = 'btn', onclick = null } = {}) {
  const p = taskPlace(t, member, brands);
  return !p ? null : p.locked ? h('small', { class: 'muted' }, '🔒 القسم ده مش مفتوح لك. كلّم مديرك يدّيك دور فيه.') : h('a', { class: cls, href: p.href, onclick }, 'افتح مكان الشغل ←');
}
