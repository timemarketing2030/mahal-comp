// الإدارة ← «حسابات السوشيال»: ربط مباشر بضغطة لكل منصة، وجنب كل حساب البراند بتاعه.
import { h, card } from '../core/ui.js';
import { openLink } from '../core/open-link.js';
import { uiConfirm } from '../core/dialog.js';
import { undoToast } from '../core/undo.js';
const NET = { facebook: 'فيسبوك', instagram: 'إنستجرام', tiktok: 'تيك توك', youtube: 'يوتيوب', snapchat: 'سناب' };
const NOTE = {
  youtube: 'ادخل بالحساب اللي ماسك القناة، واختار القناة نفسها.',
  meta: 'بيجيب الصفحة وحساب إنستجرام المربوط بيها. قراية رسائل العملاء محتاجة موافقة من مراجعة ميتا الأول.',
  instagram: 'للبراند اللي إنستجرامه مش مربوط بصفحة فيسبوك، أو صفحته مش معاك: ادخل بحساب إنستجرام نفسه. لازم يكون بيزنس أو كرييتور.',
  tiktok: 'ادخل بحساب تيك توك بتاع البراند ووافق على كل الصلاحيات.',
  snapchat: 'للنشر على الستوري والسبوتلايت. الربط المباشر بيشتغل بعد ما سناب يوافق على تطبيق Mahal Comp.',
};
export function socialReturnNotice() {
  const q = new URLSearchParams(location.search); if (!q.get('soc')) return null;
  const ok = q.get('soc') === 'ok'; history.replaceState(null, '', location.pathname + location.hash);
  return h('p', { class: ok ? 'small ok' : 'small err' }, ok ? `✅ اتربط ${q.get('n') || ''} حساب. اختار البراند جنب كل واحد.` : `⚠️ الربط ماكملش: ${q.get('m') || ''}`);
}
// المنصة اللي لسه ماوافقتش على تطبيقنا (سناب): حساباتها بتتربط عن طريق OneUp لأي براند. أول ما الربط المباشر يتفعّل للبراند النشر بيتحوّل له لوحده.
function oneupBox(store, brands, up, net, redraw, msg) {
  const call = async (el, data) => { el.disabled = true; msg.textContent = ''; try { await store.call('oneup', data); await redraw(); } catch (e) { msg.textContent = '⚠️ ' + e.message; el.disabled = false; } };
  const accs = up.categories.flatMap(c => c.accounts).filter(a => a.network === NET[net]);
  const again = h('button', { type: 'button', class: 'soc-b', onclick: () => call(again, { action: 'refresh' }) }, '🔄 حدّث القايمة');
  const row = a => { const sel = h('select', { 'aria-label': `براند ${a.name}`, onchange: () => call(sel, { action: 'assign', accountId: a.id, off: sel.value === '_off', brandId: sel.value === '_off' ? '' : sel.value }) },
    h('option', { value: '' }, '— اختار البراند —'), brands.map(b => h('option', { value: b.id, selected: !a.off && a.brandId === b.id }, b.name)), h('option', { value: '_off', selected: a.off }, '⛔ مش محتاجه'));
    return h('li', {}, h('span', {}, h('b', {}, NET[net]), ' ', a.name), ' ', sel); };
  return h('div', { class: 'oneup-via' }, h('p', {}, h('b', {}, `${NET[net]} عن طريق OneUp (مؤقتًا)`)),
    up.hasKey ? [accs.length ? h('ul', { class: 'list' }, accs.map(row)) : h('p', { class: 'muted small' }, `مفيش حساب ${NET[net]} على OneUp لسه.`),
      h('p', { class: 'muted small' }, 'لبراند جديد: ضيف حسابه في OneUp، ارجع هنا دوس «حدّث القايمة»، واختار البراند جنبه. النشر بيشتغل على طول، والأرقام محتاجة باقة Intermediate أو أعلى.'),
      h('div', { class: 'chips' }, h('a', { class: 'btn', href: 'https://www.oneupapp.io/', target: '_blank', rel: 'noopener' }, 'ضيف الحساب في OneUp ↗'), again)]
      : h('p', { class: 'muted small' }, 'الزق مفتاح OneUp الأول من تاب «OneUp» فوق.'),
    up.lastError ? h('p', { class: 'small err' }, '⚠️ ' + up.lastError) : null);
}
// «بينزل باليد»: المنصة اللي لسه مش مباشرة في البراند، مين من فريقه بيوصله المنشور مهمة جاهزة (modules.content.hand)
async function handBox(store, brands, st, msg) {
  const list = brands.filter(b => b.modules?.content?.enabled); if (!list.length) return null;
  const members = await store.members().catch(() => []), live = (b, net) => st.conns.some(c => c.accounts.some(a => a.net === net && a.brandId === b.id && a.direct && !a.off));
  const rows = list.map(b => {
    const team = members.filter(m => !m.disabled && m.brands?.[b.id]).sort((x, y) => String(x.name).localeCompare(String(y.name)));
    const nets = Object.keys(NET).filter(n => !live(b, n)); if (!nets.length || !team.length) return null;
    const pick = net => { let cur = b.modules.content.hand?.[net] || '';
      const set = async v => { const c = b.modules.content, hand = { ...c.hand, [net]: v }; if (!v) delete hand[net]; const old = c.hand; c.hand = hand;
        try { await store.saveBrand(b, `${b.name}: ${v ? `نشر ${NET[net]} باليد على ${team.find(m => m.email === v)?.name || v}` : `وقف نشر ${NET[net]} باليد`}`); cur = v; sel.value = v; } catch (e) { if (old) c.hand = old; else delete c.hand; sel.value = cur; throw e; } };
      const sel = h('select', { 'aria-label': `${b.name}: مين بينشر ${NET[net]}`, onchange: async () => { const was = cur, v = sel.value; sel.disabled = true; msg.textContent = '';
        try { await set(v); undoToast(v ? `منشورات ${NET[net]} الجاية هتوصل ${team.find(m => m.email === v)?.name || v} كمهام` : `${NET[net]} مابقاش بينزل باليد`, () => set(was)); } catch (e) { msg.textContent = '⚠️ ' + e.message; } sel.disabled = false; } },
        h('option', { value: '' }, '— محدش —'), team.map(m => h('option', { value: m.email, selected: m.email === cur }, m.name || m.email)));
      return h('label', { class: 'hand-row' }, h('span', {}, NET[net]), sel); };
    return h('details', { open: Object.values(b.modules.content.hand || {}).some(Boolean) }, h('summary', {}, b.name), nets.map(pick)); }).filter(Boolean);
  return rows.length ? h('div', { class: 'connect-box' }, h('p', {}, h('b', {}, '📲 بينزل باليد مؤقتًا')), h('p', { class: 'muted small' }, 'للمنصة اللي لسه مش مباشرة ومالهاش حساب على OneUp: اختار مين ينشر عليها. مع كل جدولة بيوصله مهمة وإشعار بالملف والنص والمكان والميعاد، وأول ما الحساب يتربط مباشر أو على OneUp المهام الجديدة بتقف لوحدها.'), rows) : null;
}
export async function socialAccountsView({ store }, redraw) {
  const notice = socialReturnNotice(); let st;
  try { st = await store.call('socialConnect', { action: 'status' }); } catch (e) { return card('حسابات السوشيال (ربط مباشر)', notice, h('p', { class: 'small err' }, '⚠️ ' + e.message)); }
  const brands = (await store.brands().catch(() => [])).filter(b => !b.archived), msg = h('p', { class: 'small err' });
  const up = st.snapReady ? null : await store.call('oneup', { action: 'status' }).catch(() => null);
  const act = async (el, data) => { el.disabled = true; msg.textContent = ''; try { await store.call('socialConnect', data); await redraw(); } catch (e) { msg.textContent = '⚠️ ' + e.message; el.disabled = false; } };
  const link = async (el, conn) => { el.disabled = true; msg.textContent = ''; try { if (await openLink(async () => (await store.call('socialConnect', { action: 'start', conn })).url, { redraw }) === 'here') return; } catch (e) { msg.textContent = '⚠️ ' + e.message; } el.disabled = false; };
  // طريق النشر لكل حساب: من المنصة مباشرة أو عن طريق OneUp
  const direct = a => { if (!a.canPublish) return h('small', { class: 'muted soc-direct' }, 'النشر المباشر: محتاج تجدّد الربط بصلاحية النشر.');
    const set = on => store.call('socialConnect', { action: 'direct', key: a.key, on }).then(() => { box.checked = on; });
    const box = h('input', { type: 'checkbox', checked: a.direct, onchange: async () => { const on = box.checked; box.disabled = true; msg.textContent = '';
      try { await set(on); undoToast(on ? `${NET[a.net]} بقى بينشر من المنصة مباشرة` : `${NET[a.net]} رجع ينشر عن طريق OneUp`, () => set(!on)); } catch (e) { box.checked = !on; msg.textContent = '⚠️ ' + e.message; } box.disabled = false; } });
    return h('label', { class: 'soc-direct' }, box, ' النشر من المنصة مباشرة (بدل OneUp)'); };
  const flag = (name, on, label) => { const box = h('input', { type: 'checkbox', checked: on, onchange: () => act(box, { action: 'flag', flag: name, on: box.checked }) }); return h('label', { class: 'soc-direct' }, box, ' ', label); };
  const verify = h('button', { type: 'button', class: 'soc-b', onclick: () => act(verify, { action: 'verifyMedia' }) }, st.ttVerified ? '✓ عنوان الملفات متوثّق (وثّقه تاني)' : 'وثّق عنوان الملفات');
  // قبل مراجعة ميتا للتطبيق: توكن بيتعمل لحساب مختبِر من لوحة التطبيق ويتلصق هنا مرة واحدة
  const tester = () => { const box = h('input', { type: 'password', dir: 'ltr', autocomplete: 'off', placeholder: 'Access token', 'aria-label': 'توكن المختبِر' });
    const save = h('button', { type: 'button', class: 'soc-b', onclick: () => { const token = box.value.trim(); if (!token) { msg.textContent = '⚠️ الصق التوكن الأول.'; return; } box.value = ''; act(save, { action: 'token', conn: 'instagram', token }); } }, 'راجعه واربط');
    return h('details', {}, h('summary', {}, 'الربط بتوكن المختبِر (لحد ما ميتا توافق على التطبيق)'),
      h('p', { class: 'small' }, 'من تطبيق المنصة في ', h('a', { href: 'https://developers.facebook.com/apps/', target: '_blank', rel: 'noopener' }, 'مطوّري ميتا ↗'), ': حالة استخدام إنستجرام ← API setup with Unified login ← «إنشاء رموز الوصول» ← «إنشاء رمز» جنب الحساب. بيظهر مرة واحدة، فانسخه والصقه هنا على طول، وماتبعتوش لحد.'),
      h('div', { class: 'chips' }, box, save)); };
  const more = c => c.id === 'tiktok' ? h('details', {}, h('summary', {}, 'إعداد النشر على تيك توك (مرة واحدة)'), h('p', { class: 'muted small' }, 'علّم هنا بعد ما تيك توك يوافق للتطبيق على صلاحية نشر المحتوى، وبعدها وثّق العنوان وجدّد ربط الحساب.'), flag('ttPublish', st.ttPublish, 'تيك توك وافق على صلاحية النشر'), h('div', { class: 'chips' }, verify))
    : c.id === 'instagram' ? tester() : c.id === 'snapchat' ? [flag('snapReady', st.snapReady, 'سناب وافق على التطبيق'), up ? oneupBox(store, brands, up, 'snapchat', redraw, msg) : null] : null;
  const row = a => { const sel = h('select', { 'aria-label': 'البراند', onchange: () => act(sel, { action: 'assign', key: a.key, off: sel.value === '_off', brandId: sel.value === '_off' ? '' : sel.value }) },
    h('option', { value: '' }, '— اختار البراند —'), brands.map(b => h('option', { value: b.id, selected: a.brandId === b.id }, b.name)), h('option', { value: '_off', selected: a.off }, '⛔ مش محتاجه'));
    const del = h('button', { class: 'soc-b', onclick: async () => { if (await uiConfirm(`تفصل ${a.name}؟ الأرقام والتعليقات هتقف لحد ما تربطه تاني.`, { ok: 'افصل', danger: true })) act(del, { action: 'remove', key: a.key }); } }, 'افصل');
    return h('li', {}, h('span', {}, h('b', {}, NET[a.net]), ' ', a.name, a.lastError ? h('small', { class: 'err' }, ' ⚠️ ' + a.lastError) : null), ' ', sel, ' ', del, direct(a)); };
  return card('حسابات السوشيال (ربط مباشر)', notice,
    h('p', { class: 'muted small' }, 'من هنا بتيجي أرقام ومنشورات وتعليقات قسم «السوشيال» في كل براند، والنشر المباشر من الاستوديو. الموافقة بتتفتح بحسابك على المنصة نفسها، والمفاتيح بتفضل على السيرفر.'),
    st.conns.map(c => { const cfgId = c.configId ?? (c.id === 'meta' ? st.metaConfigId : null), perms = c.perms || st.metaPerms || []; const go = h('button', { class: 'primary', disabled: !c.hasSecret || (c.needsConfig && !cfgId) || (c.needsFlag && !st[c.needsFlag]), onclick: () => link(go, c.id) }, c.needsFlag && !st[c.needsFlag] ? '🔗 الربط المباشر (مستني الموافقة)' : c.accounts.length ? '🔗 اربط حساب تاني أو جدّد' : '🔗 اربط بضغطة');
      const cfg = c.needsConfig ? h('input', { dir: 'ltr', inputmode: 'numeric', value: cfgId || '', placeholder: 'Configuration ID', 'aria-label': `رقم تكوين ${c.name}` }) : null, save = cfg ? h('button', { class: 'soc-b', onclick: () => act(save, { action: 'config', conn: c.id, configId: cfg.value.trim() }) }, 'احفظ الرقم') : null;
      return h('div', { class: 'connect-box' }, h('p', {}, h('b', {}, c.name)), h('p', { class: 'muted small' }, NOTE[c.id]), c.hasSecret ? null : h('p', { class: 'small err' }, 'لزق سيكرت التطبيق الأول من «حسابات الإعلانات».'),
        cfg ? h('details', { open: !cfgId }, h('summary', {}, 'رقم تكوين ميتا (مرة واحدة)'), h('p', { class: 'small' }, 'من تطبيق Mahal Comp في ', h('a', { href: 'https://developers.facebook.com/apps/', target: '_blank', rel: 'noopener' }, 'مطوّري ميتا ↗'), c.id === 'instagram' ? ': حالة استخدام إنستجرام ← الإعداد بـ Unified login ← تكوين جديد بتوكن مابينتهيش، بالصلاحيات دي. ولحد ما ميتا توافق على التطبيق، ضيف الحساب «مختبِر إنستجرام» في الأدوار ويقبل الدعوة من إنستجرام.' : ': تسجيل الدخول للأعمال ← التكوينات ← تكوين جديد بتوكن «مستخدم نظام»، بالصلاحيات دي:'),
          h('p', { class: 'small', dir: 'ltr', style: 'overflow-wrap:anywhere' }, perms.join(', ')), h('div', { class: 'chips' }, cfg, save)) : null,
        more(c), h('div', { class: 'chips' }, go), c.accounts.length ? h('ul', { class: 'list' }, c.accounts.map(row)) : null); }), await handBox(store, brands, st, msg), msg);
}
