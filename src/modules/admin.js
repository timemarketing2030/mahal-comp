// الإدارة: البراندات (الهوية، القنوات، الأقسام) والفريق والموصّلات. كله إعدادات من غير كود.
import { h, card, applyTheme } from '../core/ui.js';
import { CONNECTORS, CONNECTOR_KINDS, CAPABILITY_LABELS } from '../connectors/index.js';
import { MODULES, ROLE_LABELS } from './index.js';

export async function render(ctx) {
  const tabs = { brands: 'البراندات', team: 'الفريق', connectors: 'الموصّلات المتاحة' };
  let current = 'brands';
  const body = h('div');
  const bar = h('div', { class: 'tabs' });
  const draw = async () => {
    bar.replaceChildren(...Object.entries(tabs).map(([k, l]) =>
      h('button', { class: k === current ? 'on' : '', onclick: () => { current = k; draw(); } }, l)));
    body.replaceChildren(await ({ brands, team, connectors })[current](ctx, draw));
  };
  await draw();
  return h('div', {}, bar, body);
}

const brandModules = MODULES.filter(m => m.scope === 'brand' && !m.always);

async function brands({ store, refresh }, redraw) {
  const list = await store.brands();
  const wrap = h('div', { class: 'grid' });
  for (const b of list) wrap.append(brandCard(b, store, refresh));
  wrap.append(card('براند جديد', h('button', {
    class: 'primary', onclick: async () => {
      const name = prompt('اسم البراند؟'); if (!name) return;
      const id = prompt('معرّف إنجليزي قصير (هيظهر في اللينك)', name.toLowerCase().replace(/[^a-z0-9]+/g, '-'));
      if (!id) return;
      await store.saveBrand({ id, name, identity: { primary: '#2b2f36', accent: '#c9a227', logo: '⭐' }, currency: 'SAR', channels: [], modules: {} });
      await redraw(); refresh();
    },
  }, '+ إضافة براند')));
  // قوالب جاهزة لبراندات معروفة: كل واحد يتضاف لوحده، واللي اتضاف مايظهرش تاني.
  const { SEED } = await import('../demo/seed.js');
  const left = SEED.brands.filter(t => !list.some(b => b.id === t.id));
  if (left.length) wrap.append(card('من قالب جاهز', h('div', { class: 'grid' }, left.map(t => h('button', {
    onclick: async () => {
      await store.saveBrand({ ...t, channels: t.channels.map(c => ({ ...c, status: 'off' })) });
      await redraw(); refresh();
    },
  }, `${t.identity.logo} أضف ${t.name}`)))));
  return wrap;
}

function brandCard(b, store, refresh) {
  const save = async () => { await store.saveBrand(b); refresh(); };
  const identity = h('div', { class: 'row' },
    field('الاسم', h('input', { value: b.name, onchange: e => { b.name = e.target.value; save(); } })),
    field('الرمز', h('input', { value: b.identity?.logo || '', size: 3, onchange: e => { b.identity.logo = e.target.value; save(); } })),
    field('اللون الأساسي', h('input', { type: 'color', value: b.identity?.primary, oninput: e => applyTheme({ identity: { ...b.identity, primary: e.target.value } }), onchange: e => { b.identity.primary = e.target.value; save(); } })),
    field('العملة', h('input', { value: b.currency || 'SAR', size: 4, onchange: e => { b.currency = e.target.value; save(); } })));

  const channels = h('div', { class: 'chips' },
    (b.channels || []).map((ch, i) => {
      const c = CONNECTORS[ch.type];
      return h('span', { class: 'chip' + (ch.status === 'off' ? ' off' : ''), title: (ch.capabilities || c?.capabilities || []).map(x => CAPABILITY_LABELS[x] || x).join('، ') },
        c?.icon, ' ', c?.name || ch.type, ch.label ? h('small', {}, ' ', ch.label) : null,
        h('button', { class: 'x', title: 'شيل', onclick: () => { b.channels.splice(i, 1); save(); } }, '×'));
    }),
    h('select', {
      onchange: e => { if (!e.target.value) return; (b.channels ||= []).push({ type: e.target.value, status: 'pending' }); save(); },
    }, h('option', { value: '' }, '+ ربط قناة'),
      Object.entries(CONNECTOR_KINDS).map(([k, l]) => h('optgroup', { label: l },
        Object.entries(CONNECTORS).filter(([, c]) => c.kind === k).map(([id, c]) => h('option', { value: id }, c.name))))));

  const mods = h('div', { class: 'checks' }, brandModules.map(m => h('label', {},
    h('input', { type: 'checkbox', checked: !!b.modules?.[m.id]?.enabled, onchange: e => { (b.modules ||= {})[m.id] = { ...(b.modules[m.id] || {}), enabled: e.target.checked }; save(); } }),
    ' ', m.icon, ' ', m.name)));

  return card(`${b.identity?.logo || ''} ${b.name}`,
    identity,
    h('h4', {}, 'القنوات والموصّلات'), channels,
    h('p', { class: 'muted small' }, 'القناة الجديدة بتبقى «مستنية ربط» لحد ما مفاتيحها تتحط على السيرفر.'),
    h('h4', {}, 'الأقسام المفعّلة'), mods,
    b.extensions?.length ? h('p', { class: 'muted small' }, 'إضافات خاصة: ', b.extensions.join('، ')) : null);
}

async function team({ store }, redraw) {
  const [members, brandList] = await Promise.all([store.members(), store.brands()]);
  const rows = [];
  for (const m of members) {
    const head = h('div', { class: 'member-head' }, h('b', {}, m.name || m.email), h('small', { class: 'muted' }, ' ', m.email),
      m.isOwner ? h('span', { class: 'pill green' }, 'المالك') : m.isAdmin ? h('span', { class: 'pill blue' }, 'مدير النظام') : null);
    const grid = (m.isOwner || m.isAdmin) ? h('p', { class: 'muted small' }, 'بيشوف كل البراندات وكل الأقسام.') :
      h('div', { class: 'table-wrap' }, h('table', { class: 'roles' },
        h('thead', {}, h('tr', {}, h('th', {}, 'القسم'), brandList.map(b => h('th', {}, b.name)))),
        h('tbody', {}, brandModules.map(mod => h('tr', {}, h('td', {}, mod.icon, ' ', mod.name),
          brandList.map(b => h('td', {}, !b.modules?.[mod.id]?.enabled ? h('span', { class: 'muted small', title: 'القسم مش متفعّل للبراند ده' }, 'مش متفعّل') : h('select', {
            onchange: async e => {
              const v = e.target.value; m.brands ||= {}; m.brands[b.id] ||= { modules: {} };
              if (v) m.brands[b.id].modules[mod.id] = v; else delete m.brands[b.id].modules[mod.id];
              if (!Object.keys(m.brands[b.id].modules).length) delete m.brands[b.id];
              await store.saveMember(m);
            },
          }, h('option', { value: '' }, '—'), mod.roles.map(r => h('option', { value: r, selected: m.brands?.[b.id]?.modules?.[mod.id] === r }, ROLE_LABELS[r] || r))))))))));
    rows.push(card(null, head, grid));
  }
  rows.push(card('عضو جديد', h('button', {
    class: 'primary', onclick: async () => {
      const email = prompt('إيميل جوجل بتاعه؟'); if (!email) return;
      const name = prompt('اسمه؟') || '';
      await store.saveMember({ email: email.trim().toLowerCase(), name, brands: {} }); redraw();
    },
  }, '+ إضافة عضو')));
  return h('div', {}, rows);
}

async function connectors() {
  return h('div', { class: 'grid' }, Object.entries(CONNECTOR_KINDS).map(([k, l]) => card(l,
    h('ul', { class: 'list' }, Object.entries(CONNECTORS).filter(([, c]) => c.kind === k).map(([, c]) =>
      h('li', {}, h('span', {}, c.icon, ' ', h('b', {}, c.name)),
        h('small', { class: 'muted' }, c.capabilities.map(x => CAPABILITY_LABELS[x] || x).join('، '))))))));
}

const field = (label, input) => h('label', { class: 'field' }, h('span', {}, label), input);
