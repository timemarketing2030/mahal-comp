// ربط OneUp (للمدير): مفتاح واحد للشركة، وجنب كل مجموعة أو حساب تختار البراند بتاعه.
// الاستوديو في كل براند بيجدول على حسابات البراند ده بس.
import { h, card } from '../core/ui.js';
import { uiAlert, uiError } from '../core/dialog.js';

const when = iso => iso ? new Date(iso).toLocaleString('ar-EG', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '—';

export async function socialConnectView({ store }, redraw) {
  let st;
  try { st = await store.call('oneup', { action: 'status' }); }
  catch (e) { return card('النشر على السوشيال (OneUp)', h('p', { class: 'small err' }, '⚠️ ' + e.message)); }
  const brands = (await store.brands().catch(() => [])).filter(b => !b.archived);
  const msg = h('p', { class: 'small' });
  const fail = (e, b, label) => { msg.textContent = '⚠️ ' + e.message; msg.className = 'small err'; if (b) { b.disabled = false; b.textContent = label; } };

  // اختيار البراند لمجموعة كاملة أو لحساب واحد
  const picker = (cur, off, payload, mixed) => {
    const sel = h('select', { onchange: async () => {
      sel.disabled = true;
      try { await store.call('oneup', { action: 'assign', ...payload, off: sel.value === '_off', brandId: sel.value === '_off' ? '' : sel.value }); await redraw(); }
      catch (e) { uiError(e.message); sel.disabled = false; }
    } },
      h('option', { value: '', selected: !cur && !off }, mixed ? '— مختلط / اختار للكل —' : '— اختار البراند —'),
      ...brands.map(b => h('option', { value: b.id, selected: !mixed && cur === b.id }, b.name)),
      h('option', { value: '_off', selected: !mixed && off }, '⛔ مش محتاجه'));
    return sel;
  };

  const key = h('input', { type: 'password', autocomplete: 'new-password', 'data-lpignore': 'true', 'data-1p-ignore': 'true', dir: 'ltr', size: 30,
    placeholder: st.hasKey ? 'متحفوظ ✓ (لزق جديد لو اتغير)' : 'OneUp API key' });
  const save = h('button', { class: 'primary', onclick: async () => {
    if (!key.value.trim()) return;
    save.disabled = true; save.textContent = 'بيجرّب المفتاح…';
    try { const r = await store.call('oneup', { action: 'saveKey', apiKey: key.value.trim() }); key.value = ''; uiAlert(`✅ اتربط. لقيت ${r.accounts} حساب في ${r.categories} مجموعة.`); await redraw(); }
    catch (e) { fail(e, save, 'احفظ واربط'); }
  } }, 'احفظ واربط');
  const refresh = st.hasKey ? h('button', { onclick: async () => {
    refresh.disabled = true; refresh.textContent = 'بيحدّث…';
    try { await store.call('oneup', { action: 'refresh' }); await redraw(); }
    catch (e) { fail(e, refresh, '🔄 حدّث الحسابات'); }
  } }, '🔄 حدّث الحسابات') : null;

  const groups = (st.categories || []).map(c => {
    const ids = new Set(c.accounts.map(a => a.off ? '_off' : a.brandId || ''));
    const mixed = ids.size > 1;
    return h('div', { class: 'connect-box' },
      h('p', {}, h('b', {}, '📁 ', c.name), ' ', h('small', { class: 'muted' }, `${c.accounts.length} حساب${c.paused ? ' · المجموعة موقوفة في OneUp' : ''}`), ' ',
        picker(c.brandId, c.off, { categoryId: c.id }, mixed)),
      c.accounts.length ? h('ul', { class: 'list' }, c.accounts.map(a => h('li', { style: a.off ? 'opacity:.5' : '' },
        h('span', {}, h('b', {}, a.network), ' ', a.name), ' ', picker(a.brandId, a.off, { accountId: a.id })))) : h('p', { class: 'small muted' }, 'مفيش حسابات في المجموعة دي.'));
  });

  return card('النشر على السوشيال (OneUp)',
    h('p', { class: 'muted small' }, 'مفتاح OneUp بيتجاب من OneUp ← API Access، ويتلزق هنا مرة واحدة. بيتحفظ على السيرفر بس ومابيظهرش تاني. بعدها جنب كل مجموعة (أو كل حساب لوحده) اختار البراند بتاعها. استوديو المحتوى في كل براند بيجدول على حساباته هو بس، وأي حساب جديد يتضاف لمجموعة في OneUp بياخد براندها لما تدوس «حدّث».'),
    h('p', { class: 'small' }, h('a', { href: 'https://www.oneupapp.io/api-access', target: '_blank', rel: 'noopener' }, 'افتح صفحة المفتاح في OneUp ↗')),
    h('p', {}, h('small', { class: 'muted' }, st.hasKey ? `متوصل · آخر تحديث ${when(st.lastSync)}` : 'مش متوصل')),
    st.lastError ? h('p', { class: 'small err' }, '⚠️ ' + st.lastError) : null,
    h('div', { class: 'chips' }, key, save, refresh),
    ...groups,
    msg);
}
