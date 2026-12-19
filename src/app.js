// تشغيل المنصة: دخول ← العضو ← البراندات ← القايمة ← القسم المفتوح.
// اللينك: #/<brandId>/<moduleId>
import { store } from './core/store.js';
import { h, applyTheme, empty } from './core/ui.js';
import { brandsFor, modulesFor, roleIn } from './core/permissions.js';
import { moduleById } from './modules/index.js';
import { APP_NAME } from './core/config.js';

const root = document.getElementById('app');
let ctx = null; // { user, member, brands, brand }

store.onAuth(async user => {
  if (!user) return renderLogin();
  const member = await store.member(user.email);
  if (!member) return renderNoAccess(user);
  const brands = brandsFor(member, await store.brands());
  ctx = { user, member, brands };
  route();
});
window.addEventListener('hashchange', () => ctx && route());

function parseHash() {
  const [, brandId, moduleId] = location.hash.split('/');
  return { brandId, moduleId };
}

async function route() {
  const { brandId, moduleId } = parseHash();
  const brand = ctx.brands.find(b => b.id === brandId) || ctx.brands[0];
  if (!brand) return renderShell(null, [], (ctx.member.isAdmin || ctx.member.isOwner) ? firstRun() : empty('مفيش براندات متاحة ليك لسه. كلّم مدير النظام.'));
  ctx.brand = brand;
  applyTheme(brand);
  const mods = modulesFor(ctx.member, brand);
  const mod = mods.find(m => m.id === moduleId) || mods[0];
  if (location.hash !== `#/${brand.id}/${mod.id}`) history.replaceState(null, '', `#/${brand.id}/${mod.id}`);

  const main = h('div', { class: 'loading' }, 'بيحمّل…');
  renderShell(brand, mods, main, mod);
  try {
    main.replaceWith(await renderModule(mod, brand));
  } catch (e) {
    console.error(e);
    main.replaceWith(empty('حصلت مشكلة في فتح القسم: ' + e.message));
  }
}

// أول تشغيل: المنصة فاضية. كل براند يتضاف لوحده، من قالب جاهز أو براند جديد فاضي.
function firstRun() {
  const add = async (brand, btn) => {
    btn.disabled = true; btn.textContent = 'بيضيف…';
    await store.saveBrand(brand);
    ctx.brands = brandsFor(ctx.member, await store.brands());
    location.hash = `#/${brand.id}/admin`;
    route();
  };
  const templates = h('div', { class: 'grid' });
  import('./demo/seed.js').then(({ SEED }) => {
    for (const b of SEED.brands) {
      const btn = h('button', { class: 'primary', onclick: () => add({ ...b, channels: b.channels.map(c => ({ ...c, status: 'off' })) }, btn) }, `${b.identity.logo} أضف ${b.name}`);
      templates.append(btn);
    }
    const blank = h('button', {
      onclick: () => {
        const name = prompt('اسم البراند؟'); if (!name) return;
        const id = prompt('معرّف إنجليزي قصير (هيظهر في اللينك)', name.toLowerCase().replace(/[^a-z0-9]+/g, '-'));
        if (!id) return;
        add({ id, name, identity: { primary: '#2b2f36', accent: '#c9a227', logo: '⭐' }, currency: 'SAR', channels: [], modules: {} }, blank);
      },
    }, '+ براند جديد فاضي');
    templates.append(blank);
  });
  return h('div', { class: 'planned' }, h('div', { class: 'big' }, '🏁'), h('h2', {}, 'أهلًا في ' + APP_NAME),
    h('p', {}, 'المنصة لسه فاضية. ضيف أول براند. كل براند منفصل ببياناته وإعداداته، وتضيف الباقي بعدين من الإدارة.'), templates);
}

async function renderModule(mod, brand) {
  const role = roleIn(ctx.member, brand.id, mod.id);
  if (mod.status === 'legacy') {
    return h('div', { class: 'legacy' },
      h('div', { class: 'legacy-bar' }, `${mod.name}: النظام الحالي شغال هنا لحد ما ينتقل للمنصة.`,
        h('a', { href: mod.legacy.url, target: '_blank', rel: 'noopener' }, 'افتحه في صفحة لوحده ↗')),
      h('iframe', { src: mod.legacy.url, title: mod.name, allow: 'clipboard-write; notifications' }));
  }
  if (mod.status === 'planned') {
    return h('div', { class: 'planned' }, h('div', { class: 'big' }, mod.icon), h('h2', {}, mod.name), h('p', {}, mod.summary || ''), h('span', { class: 'pill' }, 'قريبًا'));
  }
  const m = await mod.load();
  return m.render({ store, brand, member: ctx.member, user: ctx.user, role, brands: ctx.brands, refresh: route });
}

function renderShell(brand, mods, main, active) {
  const brandSel = ctx.brands.length > 1
    ? h('select', { class: 'brand-switch', onchange: e => (location.hash = `#/${e.target.value}/${active?.id || 'home'}`) },
      ctx.brands.map(b => h('option', { value: b.id, selected: b.id === brand?.id }, `${b.identity?.logo || ''} ${b.name}`)))
    : h('div', { class: 'brand-name' }, brand ? `${brand.identity?.logo || ''} ${brand.name}` : '');

  const nav = h('nav', { class: 'side' },
    h('div', { class: 'logo' }, APP_NAME),
    brandSel,
    mods.map(m => h('a', { href: `#/${brand.id}/${m.id}`, class: m.id === active?.id ? 'on' : '' },
      h('span', { class: 'ic' }, m.icon), h('span', {}, m.name),
      m.status === 'legacy' && h('small', { class: 'tag' }, 'الحالي'),
      m.status === 'planned' && h('small', { class: 'tag soon' }, 'قريبًا'))),
    h('div', { class: 'me' },
      h('div', {}, ctx.member.name || ctx.user.email),
      store.mode === 'demo' && h('small', { class: 'tag' }, 'وضع تجريبي'),
      h('button', { class: 'link', onclick: () => store.signOut() }, 'خروج')));

  const menuBtn = h('button', { class: 'menu-btn', onclick: () => document.body.classList.toggle('nav-open') }, '☰');
  root.replaceChildren(h('div', { class: 'shell' }, nav,
    h('main', { onclick: () => document.body.classList.remove('nav-open') },
      h('header', { class: 'top' }, menuBtn, h('h1', {}, active ? `${active.icon} ${active.name}` : '')),
      main)));
}

function renderLogin() {
  applyTheme(null);
  const box = h('div', { class: 'login' }, h('h1', {}, APP_NAME), h('p', {}, 'منصة إدارة البراندات'));
  if (store.mode === 'demo') {
    box.append(h('p', { class: 'muted' }, 'وضع تجريبي: اختار تدخل بمين عشان تشوف المنصة بعينه.'),
      h('div', { class: 'people' }, store.demoPeople().map(p =>
        h('button', { onclick: () => store.signIn(p.email) }, p.name, h('small', {}, p.isOwner ? 'المالك' : p.isAdmin ? 'مدير النظام' : Object.keys(p.brands || {}).join('، '))))),
      h('button', { class: 'link', onclick: () => { store.resetDemo(); location.reload(); } }, 'رجّع البيانات التجريبية للأول'));
  } else {
    box.append(h('button', { class: 'primary', onclick: () => store.signIn() }, 'الدخول بحساب جوجل'));
  }
  root.replaceChildren(box);
}

function renderNoAccess(user) {
  root.replaceChildren(h('div', { class: 'login' }, h('h1', {}, APP_NAME),
    h('p', {}, `الإيميل ${user.email} مش متسجل في الفريق.`), h('p', { class: 'muted' }, 'ابعته لمدير النظام يضيفك.'),
    h('button', { class: 'link', onclick: () => store.signOut() }, 'خروج')));
}
