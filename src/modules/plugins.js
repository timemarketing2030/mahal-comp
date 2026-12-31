// الإدارة ← «الإضافات ودليلها» (مدير النظام بس): كل المنصات اللي البرنامج بيدعمها، وخطوات ربط كل واحدة. واحدة لكل البراندات.
import { h, card } from '../core/ui.js';
import { CONNECTORS, CONNECTOR_KINDS, CAPABILITY_LABELS } from '../connectors/index.js';
import { guidesPage } from '../connectors/guides.js';

export const pluginsView = () => h('div', { class: 'star-stack' }, card('🧩 المنصات اللي البرنامج بيدعمها', h('p', { class: 'muted small' }, 'الربط نفسه لكل براند من «إدارة البراند».'), connectors()), guidesPage());

function connectors() {
  return h('div', { class: 'grid bs-kinds' }, Object.entries(CONNECTOR_KINDS).map(([k, l]) => card(l,
    h('ul', { class: 'list' }, Object.entries(CONNECTORS).filter(([, c]) => c.kind === k && !c.hidden).map(([, c]) =>
      h('li', {}, h('span', {}, c.icon, ' ', h('b', {}, c.name)),
        h('small', { class: 'muted' }, c.capabilities.map(x => CAPABILITY_LABELS[x] || x).join('، '))))))));
}
