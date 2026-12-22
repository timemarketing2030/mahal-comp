// الإدارة ← «حسابات السوشيال»: ربط مباشر بضغطة لكل منصة، وجنب كل حساب البراند بتاعه.
import { h, card } from '../core/ui.js';
import { uiConfirm } from '../core/dialog.js';
const NET = { facebook: 'فيسبوك', instagram: 'إنستجرام', tiktok: 'تيك توك', youtube: 'يوتيوب' };
const NOTE = {
  youtube: 'ادخل بالحساب اللي ماسك القناة، واختار القناة نفسها.',
  meta: 'بيجيب الصفحة وحساب إنستجرام المربوط بيها. قراية رسائل العملاء محتاجة موافقة من مراجعة ميتا الأول.',
  tiktok: 'محتاج تيك توك يوافق على صلاحيات الحسابات لتطبيق Mahal Comp الأول.',
};
export function socialReturnNotice() {
  const q = new URLSearchParams(location.search); if (!q.get('soc')) return null;
  const ok = q.get('soc') === 'ok'; history.replaceState(null, '', location.pathname + location.hash);
  return h('p', { class: ok ? 'small ok' : 'small err' }, ok ? `✅ اتربط ${q.get('n') || ''} حساب. اختار البراند جنب كل واحد.` : `⚠️ الربط ماكملش: ${q.get('m') || ''}`);
}
export async function socialAccountsView({ store }, redraw) {
  const notice = socialReturnNotice(); let st;
  try { st = await store.call('socialConnect', { action: 'status' }); } catch (e) { return card('حسابات السوشيال (ربط مباشر)', notice, h('p', { class: 'small err' }, '⚠️ ' + e.message)); }
  const brands = (await store.brands().catch(() => [])).filter(b => !b.archived), msg = h('p', { class: 'small err' });
  const act = async (el, data) => { el.disabled = true; msg.textContent = ''; try { const r = await store.call('socialConnect', data); if (r.url) location.href = r.url; else await redraw(); } catch (e) { msg.textContent = '⚠️ ' + e.message; el.disabled = false; } };
  const row = a => { const sel = h('select', { 'aria-label': 'البراند', onchange: () => act(sel, { action: 'assign', key: a.key, off: sel.value === '_off', brandId: sel.value === '_off' ? '' : sel.value }) },
    h('option', { value: '' }, '— اختار البراند —'), brands.map(b => h('option', { value: b.id, selected: a.brandId === b.id }, b.name)), h('option', { value: '_off', selected: a.off }, '⛔ مش محتاجه'));
    const del = h('button', { class: 'soc-b', onclick: async () => { if (await uiConfirm(`تفصل ${a.name}؟ الأرقام والتعليقات هتقف لحد ما تربطه تاني.`, { ok: 'افصل', danger: true })) act(del, { action: 'remove', key: a.key }); } }, 'افصل');
    return h('li', {}, h('span', {}, h('b', {}, NET[a.net]), ' ', a.name, a.lastError ? h('small', { class: 'err' }, ' ⚠️ ' + a.lastError) : null), ' ', sel, ' ', del); };
  return card('حسابات السوشيال (ربط مباشر)', notice,
    h('p', { class: 'muted small' }, 'من هنا بتيجي أرقام ومنشورات وتعليقات قسم «السوشيال» في كل براند. الموافقة بتتفتح بحسابك على المنصة نفسها، والمفاتيح بتفضل على السيرفر.'),
    st.conns.map(c => { const go = h('button', { class: 'primary', disabled: !c.hasSecret || (c.needsConfig && !st.metaConfigId), onclick: () => act(go, { action: 'start', conn: c.id }) }, c.accounts.length ? '🔗 اربط حساب تاني أو جدّد' : '🔗 اربط بضغطة');
      const cfg = c.needsConfig ? h('input', { dir: 'ltr', inputmode: 'numeric', value: st.metaConfigId || '', placeholder: 'Configuration ID', 'aria-label': 'رقم تكوين ميتا' }) : null, save = cfg ? h('button', { class: 'soc-b', onclick: () => act(save, { action: 'config', configId: cfg.value.trim() }) }, 'احفظ الرقم') : null;
      return h('div', { class: 'connect-box' }, h('p', {}, h('b', {}, c.name)), h('p', { class: 'muted small' }, NOTE[c.id]), c.hasSecret ? null : h('p', { class: 'small err' }, 'لزق سيكرت التطبيق الأول من «حسابات الإعلانات».'),
        cfg ? h('details', { open: !st.metaConfigId }, h('summary', {}, 'رقم تكوين ميتا (مرة واحدة)'), h('p', { class: 'small' }, 'من تطبيق Mahal Comp في ', h('a', { href: 'https://developers.facebook.com/apps/', target: '_blank', rel: 'noopener' }, 'مطوّري ميتا ↗'), ': تسجيل الدخول للأعمال ← التكوينات ← تكوين جديد بتوكن «مستخدم نظام»، بالصلاحيات دي:'),
          h('p', { class: 'small', dir: 'ltr', style: 'overflow-wrap:anywhere' }, st.metaPerms.join(', ')), h('div', { class: 'chips' }, cfg, save)) : null,
        h('div', { class: 'chips' }, go), c.accounts.length ? h('ul', { class: 'list' }, c.accounts.map(row)) : null); }), msg);
}
