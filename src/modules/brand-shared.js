// جزء مدير النظام في «إدارة البراند ← الإعلانات / السوشيال»: حسابات دخول الشركة المشترك وOneUp، ومين بيتحسب على البراند ده.
// المفاتيح والدخول نفسه في «الإدارة ← تطبيقات المنصات» (platform-apps.js).
import { h, card } from '../core/ui.js';
import { uiConfirm, uiError } from '../core/dialog.js';
import { undoToast } from '../core/undo.js';
const NET = { facebook: 'فيسبوك', instagram: 'إنستجرام', tiktok: 'تيك توك', youtube: 'يوتيوب', snapchat: 'سناب' };

// اختيار صاحب الحساب: براند، أو من غير، أو «مش محتاجه». set({ brandId, off })
function owner(a, name, brands, set, redraw, mixed = false) {
  const val = x => x.off ? '_off' : x.brandId || '', was = val(a), put = v => set({ off: v === '_off', brandId: v === '_off' ? '' : v });
  const sel = h('select', { 'aria-label': `${name}: بتاع أنهي براند`, onchange: async () => { const v = sel.value; sel.disabled = true;
    try { await put(v); if (!mixed) undoToast(v === '_off' ? `${name}: مش محتاجينه` : v ? `${name} بقى على ${brands.find(b => b.id === v)?.name || v}` : `${name} بقى من غير براند`, async () => { await put(was); await redraw(); }); await redraw(); }
    catch (e) { uiError(e.message); sel.value = mixed ? '' : was; sel.disabled = false; } } },
    h('option', { value: '', selected: mixed || !was }, mixed ? '— مختلط / اختار للكل —' : '— من غير براند —'), brands.map(b => h('option', { value: b.id, selected: !mixed && was === b.id }, b.name)), h('option', { value: '_off', selected: !mixed && was === '_off' }, '⛔ مش محتاجه'));
  return sel;
}
const live = async store => (await store.brands()).filter(b => !b.archived);
const appsLink = text => h('a', { href: '#/all/admin/apps' }, text);
// اللي من غير براند قدامك، واللي على براند تاني أو مش محتاجينه مطوي
function rest(title, brand, accs, row) {
  const near = a => !a.off && (!a.brandId || a.brandId === brand.id), free = accs.filter(near), other = accs.filter(a => !near(a));
  return card(title, h('p', { class: 'muted small' }, 'لمدير النظام بس. الدخول المشترك نفسه بيتجدد من ', appsLink('الإدارة ← تطبيقات المنصات'), '.'),
    free.length ? h('ul', { class: 'list' }, free.map(row)) : h('p', { class: 'muted small' }, 'مفيش حسابات من غير براند.'),
    other.length ? h('details', { class: 'rules-group' }, h('summary', {}, `على براندات تانية أو مش محتاجينها (${other.length})`), h('ul', { class: 'list' }, other.map(row))) : null);
}

// skip: الحسابات الظاهرة فوق خلاص. بيرجّع tool(key) = الاختيار جنب حساب ظاهر، وbox = الباقي
export async function sharedAds({ store, brand, skip, redraw }) {
  const [{ platforms }, brands] = await Promise.all([store.call('adPlatforms', {}), live(store)]);
  const all = platforms.flatMap(p => p.accounts.map(a => ({ ...a, app: p.name })));
  const pick = a => owner(a, a.name, brands, v => store.call('adAccountSet', { key: a.key, ...v }), redraw), at = new Map(all.map(a => [a.key, a]));
  return { tool: key => at.has(key) ? pick(at.get(key)) : null,
    box: rest('حسابات إعلانات الدخول المشترك', brand, all.filter(a => !skip.has(a.key)), a => h('li', {}, h('span', {}, h('b', {}, a.name), ' ', h('small', { class: a.lastError ? 'err' : 'muted' }, a.lastError ? '⚠️ ' + a.lastError : a.app)), ' ', pick(a))) };
}

export async function sharedSocial({ store, brand, skip, redraw }) {
  const [st, brands, up] = await Promise.all([store.call('socialConnect', { action: 'status' }), live(store), store.call('oneup', { action: 'status' }).catch(e => ({ error: e.message }))]);
  const all = st.conns.flatMap(c => c.accounts), at = new Map(all.map(a => [a.key, a])), msg = h('p', { class: 'small err' });
  const tools = a => [owner(a, a.name, brands, v => store.call('socialConnect', { action: 'assign', key: a.key, ...v }), redraw), h('button', { type: 'button', class: 'link danger', onclick: async () => {
    if (!await uiConfirm(`تفصل ${a.name}؟ الأرقام والتعليقات والنشر هيقفوا لحد ما تربطه تاني.`, { ok: 'افصل', danger: true })) return;
    try { await store.call('socialConnect', { action: 'remove', key: a.key }); await redraw(); } catch (e) { uiError(e.message); } } }, 'افصل')];
  const box = rest('حسابات سوشيال الدخول المشترك', brand, all.filter(a => !skip.has(a.key)), a => h('li', {}, h('span', {}, h('b', {}, NET[a.net]), ' ', a.name, a.lastError ? h('small', { class: 'err' }, ' ⚠️ ' + a.lastError) : null), h('span', { class: 'chips' }, tools(a))));
  return { tool: key => at.has(key) ? tools(at.get(key)) : null, box: h('div', {}, box, oneupBox(store, brand, brands, up, redraw), await handBox(store, [brand], st, msg), msg) };
}

// OneUp: مجموعة كاملة أو حساب لوحده. اللي يخص البراند ده أو من غير براند قدامك، والباقي مطوي
function oneupBox(store, brand, brands, up, redraw) {
  if (up.error) return card('OneUp', h('p', { class: 'small err' }, '⚠️ ' + up.error));
  if (!up.hasKey) return card('OneUp', h('p', { class: 'muted small' }, 'مفتاح OneUp مش متحفوظ. الزقه من ', appsLink('الإدارة ← تطبيقات المنصات'), '.'));
  const set = d => v => store.call('oneup', { action: 'assign', ...d, ...v });
  const group = c => { const mixed = new Set(c.accounts.map(a => a.off ? '_off' : a.brandId || '')).size > 1;
    return h('div', { class: 'connect-box' }, h('p', {}, h('b', {}, '📁 ', c.name), ' ', h('small', { class: 'muted' }, c.paused ? 'المجموعة موقوفة في OneUp' : ''), ' ', owner(c, `مجموعة ${c.name}`, brands, set({ categoryId: c.id }), redraw, mixed)),
      c.accounts.length ? h('ul', { class: 'list' }, c.accounts.map(a => h('li', {}, h('span', {}, h('b', {}, a.network), ' ', a.name), ' ', owner(a, a.name, brands, set({ accountId: a.id }), redraw)))) : h('p', { class: 'small muted' }, 'مفيش حسابات في المجموعة دي.')); };
  const near = c => c.brandId === brand.id || !c.accounts.length || c.accounts.some(a => !a.off && (!a.brandId || a.brandId === brand.id)), list = up.categories || [], far = list.filter(c => !near(c));
  const again = h('button', { type: 'button', class: 'btn', onclick: async () => { again.disabled = true; try { await store.call('oneup', { action: 'refresh' }); await redraw(); } catch (e) { uiError(e.message); again.disabled = false; } } }, '🔄 حدّث القايمة');
  return card('النشر عن طريق OneUp', h('p', { class: 'muted small' }, 'للمنصة اللي لسه مش مباشرة، زي سناب. لحساب جديد: ضيفه في OneUp، ودوس «حدّث القايمة»، واختار البراند جنبه.'), up.lastError ? h('p', { class: 'small err' }, '⚠️ ' + up.lastError) : null,
    list.filter(near).map(group), far.length ? h('details', { class: 'rules-group' }, h('summary', {}, `مجموعات البراندات التانية (${far.length})`), far.map(group)) : null,
    h('div', { class: 'chips' }, h('a', { class: 'btn', href: 'https://www.oneupapp.io/', target: '_blank', rel: 'noopener' }, 'ضيف حساب في OneUp ↗'), again));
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