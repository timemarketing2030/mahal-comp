// التجريبي: «فريق البراند» و«إدارة البراند» بنفس حدود السيرفر باختصار (functions/src/brand-team.js و brand-setup.js)
import { ownerCan, isBrandOwner } from '../core/permissions.js';
import { cleanInvoice, invoiceErrors } from '../shared/invoice-model.js';
import { lookPatch, fieldPatch, sectionPatch, offList, traitsOf } from '../shared/brand-traits.js';
import { normalizePhone, phoneMemberId } from '../core/phone-model.js';

const rid = () => Math.random().toString(16).slice(2, 10);
const meOf = (db, user) => db.members.find(m => m.email === user?.email) || user || {};

export function demoTeam(db, user, data, save) {
  const b = data.brandId, me = meOf(db, user), boss = !!(me.isAdmin || me.isOwner), chief = boss || ownerCan(me, b, 'team'), acc = boss || ownerCan(me, b, 'accounting');
  const lock = m => !!(m.isOwner || m.isAdmin || isBrandOwner(m, b) || m.brands?.[b]?.secretary || (m.brands?.[b]?.manager && !chief));
  const seen = mods => Object.fromEntries(Object.entries(mods || {}).filter(([k]) => acc || k !== 'accounting'));
  if (data.action === 'myLang') { const m = db.members.find(x => x.email === me.email); m.dialect = data.lang || null; save(); return { ok: true, lang: m.dialect }; }
  if (!boss && !me.brands?.[b]?.manager) throw new Error('فريق البراند لمدير البراند بس.');
  if (data.action === 'list') return db.members.filter(m => m.brands?.[b]).map(m => ({ email: m.email, name: m.name || '', phone: m.phone || null, lang: m.dialect || null, modules: seen(m.brands[b].modules), follower: m.brands[b].follower === true, secretary: m.brands[b].secretary === true, manager: m.brands[b].manager === true, brandOwner: isBrandOwner(m, b), roleSet: m.brands[b].roleSet || null, locked: lock(m) }));
  const sets = ((db.roleSets ||= {})[b] ||= []);
  const put = (x, s) => { x.modules = { ...s.modules }; if (s.follower) x.follower = true; else delete x.follower; };
  if (data.action === 'sets') return structuredClone({ sets: sets.map(s => ({ ...s, modules: seen(s.modules) })), canEdit: chief });
  if (['setSave', 'setDelete', 'manager'].includes(data.action) && !chief) throw new Error('ده لمالك البراند ومدير النظام بس.');
  if (data.action === 'setSave') {
    if (sets.some(s => s.id !== data.id && s.title === data.title)) throw new Error('فيه دور بنفس الاسم.');
    const s = { id: data.id || rid(), title: data.title, modules: { ...data.modules }, follower: !!data.follower }, i = sets.findIndex(x => x.id === data.id);
    i < 0 ? sets.push(s) : (sets[i] = s);
    const on = db.members.filter(m => m.brands?.[b]?.roleSet?.id === s.id); on.forEach(m => { put(m.brands[b], s); m.brands[b].roleSet = { id: s.id, title: s.title }; });
    save(); return { set: s, people: on.length };
  }
  if (data.action === 'setDelete') { db.roleSets[b] = sets.filter(s => s.id !== data.id); db.members.forEach(m => { if (m.brands?.[b]?.roleSet?.id === data.id) delete m.brands[b].roleSet; }); save(); return { ok: true }; }
  if (data.action === 'add') {
    const email = data.phone ? phoneMemberId(rid()) : String(data.email).toLowerCase(), old = db.members.find(m => m.email === email);
    if (old?.brands?.[b]) throw new Error(`${old.name || email} موجود في الفريق فعلًا.`);
    if (old) (old.brands ||= {})[b] = { modules: {} }; else { if (!data.name) throw new Error('اكتب اسم العضو.'); db.members.push({ email, name: data.name, ...(data.lang ? { dialect: data.lang } : {}), ...(data.phone ? { phone: normalizePhone(data.phone) } : {}), ...(me.outside && !boss ? { outside: true } : {}), brands: { [b]: { modules: {} } } }); }
    save(); return { email, created: !old };
  }
  const t = db.members.find(m => m.email === data.email), x = t?.brands?.[b];
  if (!x || (lock(t) && !boss)) throw new Error('العضو ده أدواره من مدير النظام بس.');
  if (data.action === 'lang') t.dialect = data.lang || null;
  if (data.action === 'role') { if (data.module === 'accounting' && !acc) throw new Error('القسم ده مش متاح للتوزيع من هنا.'); if (data.role) (x.modules ||= {})[data.module] = data.role; else delete x.modules?.[data.module]; delete x.roleSet; }
  if (data.action === 'setApply' || data.action === 'roles') { const s = sets.find(r => r.id === data.id); put(x, data.action === 'roles' ? data : s); if (s) x.roleSet = { id: s.id, title: s.title }; else delete x.roleSet; }
  if (data.action === 'follower') { if (data.on) x.follower = true; else delete x.follower; }
  if (data.action === 'manager') { if (data.on) x.manager = true; else delete x.manager; }
  if (data.action === 'remove') delete t.brands[b];
  save(); return { ok: true };
}

// درايف البراند في التجريبي: الربط بيتمثّل من غير جوجل، والنسخ بيخلص مع أول «حدّث»
function demoDrive(db, brand, data, save) {
  const at = new Date().toISOString(), url = 'https://drive.google.com/', st = brand.storage ||= {}, all = (db.brandDrives ||= {}), x = all[brand.id] ||= { old: true, prev: [], move: null }, dirs = { folder: { url }, products: { url }, content: { url }, backup: { url } };
  if (data.action === 'driveStart') throw new Error('الربط بيشتغل على المنصة الحقيقية بس.');
  if (data.action === 'driveMove') x.move = { state: 'run', from: 'central', n: 128, of: 412, bytes: 3.4 * 1024 ** 3, failed: 0, skipped: 0, at, fails: [] };
  if (data.action === 'driveStop') x.move.state = 'stopped';
  if (data.action === 'driveOff') { delete st.drive; x.move = null; x.old = true; }
  if (data.action === 'driveBackup') st.drive.backup = data.on === true;
  if (data.action === 'driveCheck') Object.assign(st, dirs);
  if (data.action === 'driveStatus') { const d = st.drive; return structuredClone({ linked: !!d, drive: d ? { ...d, backup: d.backup !== false } : null, dirs: d ? { folder: url, products: url, content: url, ...(d.backup !== false ? { backup: url, copySheet: url } : {}) } : {}, old: !!d && x.old, prev: x.prev, shared: { names: d ? db.brands.filter(b => b.id !== brand.id && b.storage?.drive?.email === d.email).map(b => b.name) : [], more: 0 }, move: x.move }); }
  save(); return { ok: true };
}
export function demoSetup(db, user, name, data, save) {
  const b = data.brandId || data.scope, me = meOf(db, user), brand = db.brands.find(x => x.id === b);
  if (!brand || !(me.isAdmin || ownerCan(me, b, /^trait/.test(data.action || '') ? 'traits' : 'connect'))) throw new Error('الربط لمالك البراند أو مدير النظام بس.');
  if (name === 'brandSetup') {
    if (/^trait/.test(data.action)) {
      const patch = data.action === 'traitLook' ? lookPatch(data.set).patch : data.action === 'traitSection' ? sectionPatch(brand, data.id, data.on) : data.action === 'traitField' ? fieldPatch(data.mod, data.field, data.value) : { tipsOff: offList(brand.tipsOff, data.id, data.off) };
      for (const [k, v] of Object.entries(patch)) { const path = k.split('.'), last = path.pop(); path.reduce((o, x) => (o[x] ||= {}), brand)[last] = v; }
      save(); return structuredClone({ ok: true, brand: traitsOf(brand) });
    }
    if (/^drive/.test(data.action)) return demoDrive(db, brand, data, save);
    if (data.action === 'adsOff') { db.brandAds[b] = []; save(); return { ok: true }; }
    if (data.action === 'invoiceSave') { const inv = cleanInvoice(data.invoice), e = invoiceErrors(inv); if (e.length) throw new Error(e.join('، ')); brand.invoice = { ...inv, template: brand.invoice?.template || null }; save(); return structuredClone({ ok: true, invoice: brand.invoice }); }
    if (data.action === 'invoiceTemplate') { const template = data.remove ? null : { name: data.name || 'شكل البراند.pdf', type: 'pdf', at: new Date().toISOString() }; (brand.invoice ||= {}).template = template; save(); return { ok: true, template }; }
    if (data.action === 'invoicePreview') throw new Error('المعاينة على شكل مرفوع بتشتغل على المنصة الحقيقية بس.');
    const chs = brand.channels, ch = chs[data.index];
    if (data.action === 'addChannel') chs.push({ type: data.type, status: 'pending' });
    else if (ch?.type !== data.type) throw new Error('القنوات اتغيّرت من مكان تاني. حدّث الصفحة وجرّب تاني.');
    else if (data.action === 'label') ch.label = data.label;
    else if (data.action === 'owner') ch.owner = data.email || null;
    else if (data.action === 'toggle') ch.status = data.on ? (ch.info ? (ch.info.waiting ? 'waiting' : 'live') : 'pending') : 'off';
    else if (data.action === 'remove') chs.splice(data.index, 1);
    save(); return structuredClone({ ok: true, channels: chs });
  }
  const real = () => { throw new Error('الربط بيشتغل على المنصة الحقيقية بس.'); };
  const at = new Date().toISOString();
  const ads = (db.brandAds ||= {})[b] ||= [{ key: 'meta_1', name: 'حساب المتجر الإعلاني', currency: 'SAR', lastSync: at, on: true, own: true }, { key: 'meta_2', name: 'حساب تجارب', currency: 'USD', on: false, own: true }];
  if (name === 'adPlatforms') return structuredClone({ platforms: [['meta', 'ميتا (فيسبوك وإنستجرام)', true], ['tiktok', 'تيك توك', true], ['snapchat', 'سناب شات', false], ['google', 'جوجل', true]].map(([id, n, ready]) => { const a = ads.filter(x => x.key.startsWith(id)); return { id, name: n, ready, status: a.length ? 'live' : 'off', lastSync: a.length ? at : null, lastError: null, accounts: a }; }) });
  if (name === 'adAccountSet') { ads.find(a => a.key === data.key).on = data.on; save(); return { ok: true }; }
  if (name === 'adPullNow') return { ok: true, errors: [] };
  if (name === 'socialConnect') {
    const acc = (db.brandSocial ||= {})[b] ||= [{ key: 'instagram_1', conn: 'meta', net: 'instagram', name: '@demo.store', on: true, own: true, direct: true, canPublish: true }, { key: 'facebook_1', conn: 'meta', net: 'facebook', name: 'صفحة المتجر', on: true, own: true, direct: false, canPublish: true }, { key: 'youtube_1', conn: 'youtube', net: 'youtube', name: 'قناة المتجر', on: true, own: false, direct: false, canPublish: false }];
    const a = acc.find(x => x.key === data.key);
    if (!data.action || data.action === 'status') return structuredClone({ conns: [['meta', 'فيسبوك وإنستجرام', true], ['instagram', 'إنستجرام (دخول بالحساب نفسه)', true], ['tiktok', 'تيك توك', true], ['youtube', 'يوتيوب', true], ['snapchat', 'سناب', false]].map(([id, n, ready]) => ({ id, name: n, ready, oneup: id === 'snapchat' ? ['demo.store'] : [], accounts: acc.filter(x => x.conn === id) })) });
    if (data.action === 'assign') a.on = data.on; else if (data.action === 'direct') a.direct = data.on; else if (data.action === 'remove') db.brandSocial[b] = acc.filter(x => x !== a); else real();
    save(); return { ok: true };
  }
  return real();
}

// حسابات دخول الشركة المشترك (مدير النظام)
export function demoSharedAds(db, name, data, save) {
  const L = db.sharedAds ||= [{ key: 'meta_s1', name: 'حساب الشركة: العود', brandId: 'ajdad' }, { key: 'meta_s2', name: 'حساب جديد', brandId: null }, { key: 'snap_s3', name: 'سناب العطور', brandId: 'broaq' }, { key: 'google_s4', name: 'حساب قديم', brandId: null, off: true }];
  if (name === 'adAccountSet') { const a = L.find(x => x.key === data.key); if (a) Object.assign(a, { off: !!data.off, brandId: data.off ? null : data.brandId || null }); save(); return { ok: true }; }
  const at = new Date().toISOString();
  return structuredClone({ platforms: [['meta', 'ميتا (فيسبوك وإنستجرام)'], ['google', 'جوجل'], ['tiktok', 'تيك توك'], ['snap', 'سناب شات']].map(([id, n]) => { const accounts = L.filter(a => a.key.startsWith(id + '_')).map(a => ({ currency: 'SAR', lastSync: at, lastError: null, off: false, ...a }));
    return { id, name: n, ready: true, hasSecret: id !== 'tiktok', needsDevToken: id === 'google', hasDevToken: id === 'google', status: accounts.length ? 'live' : 'pending', lastSync: accounts.length ? at : null, lastError: null, accounts }; }) });
}
