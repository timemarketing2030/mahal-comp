// «المنتجات المجمّعة»: برّه البراندات — كل براند ومنصاته، وجنب كل منصة حالة منتجاتها (على المنصة، ظاهر، خلص،
// مش مربوط بالكتالوج، مختلف عن الكتالوج، خلص الرحلة ومستني يتضاف، آخر سحب). الضغط على منصة بيفتح مساحتها جوه البراند.
// المدير (مدير المنتجات في البراند، مدير البراند، المالك، مدير النظام) بيشوف كل منصات البراند، ومسؤول المنصة بيشوف منصاته بس.
import { h, empty, brandLogo } from '../core/ui.js';
import { roleIn } from '../core/permissions.js';
import { CONNECTORS } from '../connectors/index.js';
import * as P from './products/model.js';
import { pendingOn } from './products/market.js';

const fmtAt = iso => iso ? new Intl.DateTimeFormat('ar-EG-u-nu-latn', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }).format(new Date(iso)) : '—';

if (!document.getElementById('phub-css')) document.head.append(h('style', { id: 'phub-css' }, `
.phub-brand { margin-bottom:18px; }
.phub-brand h3 { display:flex; align-items:center; gap:8px; margin:0 0 10px; }
.phub-grid { display:grid; grid-template-columns:repeat(auto-fill,minmax(230px,300px)); gap:12px; }
.phub-ch { display:block; background:#fff; border:1px solid #e6e2d8; border-radius:14px; padding:12px 14px; color:inherit; text-decoration:none; }
.phub-ch:hover { border-color:#c9b98f; }
.phub-ch h4 { margin:0 0 8px; }
.phub-ch .n { display:grid; grid-template-columns:1fr auto; gap:4px 10px; font-size:.9em; }
.phub-ch .n b { font-variant-numeric:tabular-nums; }
.phub-ch .warn { color:#b3261e; }
`));

// منصات البيع المتربطة في البراند اللي قسم المنتجات بيشتغل عليها، واللي الشخص ده يشوفها
function channelsFor(brand, member, email) {
  const live = P.PRODUCT_CHANNELS.filter(t => (brand.channels || []).some(c => c.type === t && ['live', 'on'].includes(c.status)));
  if (roleIn(member, brand.id, 'products') === 'manager') return live;
  return live.filter(t => (brand.channels || []).some(c => c.type === t && String(c.owner || '').toLowerCase() === email));
}

async function brandBlock(store, brand, chs) {
  const [items, remote, cfg] = await Promise.all([
    store.mdocs(brand.id, 'products', 'items').catch(() => []),
    store.mdocs(brand.id, 'products', 'remote').catch(() => []),
    store.mdocs(brand.id, 'products', 'config').catch(() => []),
  ]);
  const live = items.filter(i => !i.deleted);
  const settings = cfg.find(x => x.id === 'settings') || {};
  const open = t => () => sessionStorage.setItem('mahal_tab', 'products:' + t);
  const card = t => {
    const rs = remote.filter(r => r.channel === t);
    const { rows, onlyRemote } = P.match(live, rs, t, settings.channels?.[t] || {});
    const diff = rows.filter(r => r.remote && r.diffs.length).length;
    const pull = cfg.find(x => x.id === 'pull_' + t);
    const ready = pendingOn(live, t).length;
    const n = (label, v, warn = false) => [h('span', { class: 'muted' }, label), h('b', { class: warn && v ? 'warn' : '' }, v)];
    return h('a', { class: 'phub-ch', href: `#/${brand.id}/products`, onclick: open(t) },
      h('h4', {}, `${CONNECTORS[t]?.icon || ''} ${CONNECTORS[t]?.name || t}`),
      h('div', { class: 'n' },
        ...n('على المنصة', rs.length), ...n('🟢 ظاهر', rs.filter(r => r.status === 'live').length),
        ...n('⛔ خلص', rs.filter(r => r.status === 'out').length, true), ...n('🔗 مش مربوط', onlyRemote.length, true),
        ...n('✏️ مختلف', diff, true), ...n('🛒 مستني يتضاف', ready, true)),
      h('div', { class: 'small muted', style: 'margin-top:6px' }, pull ? `آخر سحب ${fmtAt(pull.at)}` : 'لسه ماتسحبش'));
  };
  return h('section', { class: 'phub-brand' },
    h('h3', {}, brandLogo(brand, 26), brand.name, h('a', { class: 'small', href: `#/${brand.id}/products` }, `📋 الكتالوج (${live.length}) ←`)),
    h('div', { class: 'phub-grid' }, chs.map(card)));
}

export async function render({ store, member, user, brands = [] }) {
  const email = String(user?.email || member?.email || '').toLowerCase();
  const list = brands.filter(b => !b.archived).map(b => [b, channelsFor(b, member, email)]).filter(([, chs]) => chs.length);
  const root = h('div', { class: 'phub' },
    h('p', { class: 'muted' }, 'كل براند ومنصات البيع بتاعته. دوس على أي منصة تفتح مساحتها (منتجاتها ومخزونها، المقارنة، الرفع، والمستني يتضاف).'));
  if (!list.length) { root.append(empty('مفيش منصات بيع متربطة ليك في أي براند.')); return root; }
  const body = h('div', {}, h('p', { class: 'muted' }, 'بيحمّل…'));
  root.append(body);
  Promise.all(list.map(([b, chs]) => brandBlock(store, b, chs).catch(e => h('p', { class: 'err' }, `${b.name}: ⚠️ ${e.message}`))))
    .then(blocks => body.replaceChildren(...blocks));
  return root;
}
