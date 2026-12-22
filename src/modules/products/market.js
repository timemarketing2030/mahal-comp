// «منصاتي»: لمسؤول قناة بيع (brand.channels[].owner = إيميله) — المنتجات اللي اتعتمدت ولسه مااترفعتش على قناته.
// العلامة بتتحفظ في المنتج نفسه: listed.<قناة> = { at, by, url } (الكاتب يقدر يكتبها، القواعد بتمنع بس الرحلة واللينكات والحالة).
import { h, empty } from '../../core/ui.js';
import { uiPrompt } from '../../core/dialog.js';
import { undoToast } from '../../core/undo.js';
import { CONNECTORS } from '../../connectors/index.js';
import { pendingOn } from './model.js';


const toast = msg => { const t = h('div', { class: 'ff-toast' }, msg); document.body.append(t); setTimeout(() => t.remove(), 3500); };

// «مستني يتضاف» لمنصة واحدة: اللي خلص الرحلة ولسه مااتعلّمش إنه اترفع عليها
export function readyOn(env, type, only = null) {
  const { brand, store, state, user, member } = env;
  const email = (user?.email || member?.email || '').toLowerCase();
  const chs = [type];
  const items = state.items || [];
  const mark = async (it, type, on) => {
    const url = on ? await uiPrompt(`اترفع على ${CONNECTORS[type]?.name || type}؟ حط لينك المنتج لو معاك (اختياري).`, '', { ltr: true, ok: '✓ اترفع', placeholder: 'https://' }) : null;
    if (on && url === null) return;
    const listed = { ...(it.listed || {}) };
    listed[type] = on ? { at: new Date().toISOString(), by: email, url: String(url || '').trim() || null } : null;
    try { await store.setMdoc(brand.id, 'products', 'items', it.id, { listed }); const was = it.listed || null; it.listed = listed; env.redraw(false);
      undoToast(on ? 'اتعلّم إنه اترفع ✓' : 'اتشالت العلامة', async () => { const back = { ...(it.listed || {}), [type]: was?.[type] || null }; await store.setMdoc(brand.id, 'products', 'items', it.id, { listed: back }); it.listed = back; env.redraw(false); }); }
    catch (e) { toast('⚠️ ' + e.message); }
  };
  return h('div', {}, chs.map(type => {
    const c = CONNECTORS[type], left = pendingOn(items, type, brand, state.settings?.channels?.[type] || {}).filter(i => !only || only(i));
    const done = items.filter(i => !i.deleted && i.listed?.[type]);
    return h('section', { class: 'card' },
      h('h3', {}, c?.icon || '🛒', ' ', c?.name || type, ' · ', left.length ? `${left.length} منتج مستني يترفع` : 'كله مترفع 👌'),
      left.length ? h('table', { class: 'board' }, h('tbody', {}, left.map(it => h('tr', {},
        h('td', { dir: 'ltr' }, it.sku || ''), h('td', {}, it.name || ''), h('td', { class: 'small muted' }, it.status === 'ready' ? '✅ اتعتمد' : '🟢 ظاهر في المتجر'),
        h('td', {}, h('button', { class: 'primary', onclick: () => mark(it, type, true) }, '✓ اترفع')))))) : null,
      done.length ? h('details', {}, h('summary', { class: 'small' }, `اترفع ${done.length} منتج`),
        h('ul', { class: 'list small' }, done.map(it => h('li', {}, it.sku || '', ' ', it.name || '', ' ',
          it.listed[type].url ? h('a', { href: it.listed[type].url, target: '_blank', rel: 'noopener' }, 'صفحته ↗') : null, ' ',
          h('button', { class: 'link', onclick: () => mark(it, type, false) }, 'شيل العلامة'))))) : null);
  }));
}
