// طبقة البيانات: نفس الدوال في الوضع التجريبي وفي Firebase.
// الأقسام بتكلم store بس، وماتعرفش البيانات جاية منين.
import { callError } from './call-error.js';
import { FIREBASE, WORKSPACE_ID, FIRESTORE_DB, PUSH_VAPID_KEY } from './config.js';
import { SEED } from '../demo/seed.js';
import { taskFlow, roasView } from '../shared/task-stage.js';
import { canStart, canHoldKids, linkBlock, withKid } from '../shared/task-link.js';
import * as TF from '../shared/task-files.js';
import * as TE from '../shared/task-edit.js';
import * as TC from '../shared/task-crew.js';
import { askDue, moveDue, defaultDue, dueRules } from '../shared/task-due.js';
import * as PM from '../modules/products/model.js';
import { normalizePhone, PHONE_HINT, phoneMemberId } from './phone-model.js';

// اسم الجهاز في السجل (من غير تفاصيل زيادة)
export const deviceName = () => { const u = navigator.userAgent; const os = u.match(/Android|iPhone|iPad|Windows|Mac OS|Linux/)?.[0] || ''; const br = /Edg\//.test(u) ? 'Edge' : /SamsungBrowser/.test(u) ? 'Samsung' : /CriOS|Chrome\//.test(u) ? 'Chrome' : /Firefox|FxiOS/.test(u) ? 'Firefox' : /Safari/.test(u) ? 'Safari' : ''; return [os, br].filter(Boolean).join(' · '); };
// طلب اتمسح من سلة ومحفوظ «معلّق»: مش مفتوح ولا مبيعات
const trueStatus = o => o.rawStatus === 'deleted' && o.status !== 'cancelled' ? { ...o, status: 'cancelled' } : o;
export const isStandalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
export const iosNotInstalled = () => /iPhone|iPad|iPod/.test(navigator.userAgent) && !isStandalone();
// كتم الجهاز ده بس: تسجيله في الإشعارات بيتشال (فالسيرفر مابيبعتلوش push) ومفيش صوت جوه المنصة، ومابيتسجلش تاني لحد ما يرجع.
// باقي أجهزة الشخص (الموبايل) بتوصلها عادي، والإشعارات بتفضل في الجرس.
export const deviceMuted = () => localStorage.getItem('mahal_mute') === '1';
// on: الجهاز ده متسجل · off: ممكن يتفعّل · denied: المتصفح مانع · unsupported: مفيش دعم (أو آيفون من غير الشاشة الرئيسية)
function pushStateNow(email = '') {
  if (!('Notification' in window) || !('serviceWorker' in navigator) || !('PushManager' in window)) return 'unsupported';
  if (!PUSH_VAPID_KEY) return 'unconfigured';
  if (Notification.permission === 'denied') return 'denied';
  email = email.toLowerCase();
  if (Notification.permission === 'granted' && (localStorage.getItem('mahal_push_' + email) || !localStorage.getItem('mahal_push_off_' + email))) return 'on';
  return 'off';
}

const FB = 'https://www.gstatic.com/firebasejs/12.9.0';

// ─────────────── الوضع التجريبي ───────────────
function demoStore() {
  const KEY = 'mahal_demo_v2';
  const load = () => JSON.parse(localStorage.getItem(KEY) || 'null') || structuredClone(SEED);
  let db = load();
  // كارت «تودو» في الشات بيتحدّث مع حالة مهامه (زي syncTodoCard في السيرفر)
  const todoLine = t => ({ id: t.id, title: t.title, due: t.due || null, assignee: t.assignee, assigneeName: t.assigneeName || '', by: t.by, byName: t.byName || '', state: t.approvedAt ? 'approved' : t.done ? 'done' : 'open', ...(t.cancelled ? { cancelled: true } : {}), ...(t.seenAt ? { got: 'got' } : t.viewedAt ? { got: 'viewed' } : {}), ...(t.steps?.length ? { steps: t.steps.map(s => ({ id: s.id, text: s.text, done: !!s.done })) } : {}) });
  const save = () => { for (const l of Object.values(db.chatMsgs || {})) for (const m of l) if (m.tasks) m.tasks = m.tasks.map(x => { const t = db.tasks.find(y => y.id === x.id); return t ? todoLine(t) : x; }); localStorage.setItem(KEY, JSON.stringify(db)); };
  let user = JSON.parse(localStorage.getItem(KEY + '_user') || 'null');
  const subs = new Set();
  const notify = () => subs.forEach(f => f(user));

  return {
    mode: 'demo',
    onAuth(cb) { subs.add(cb); cb(user); return () => subs.delete(cb); },
    async signIn(email) {
      const m = db.members.find(x => x.email === email);
      user = m ? { email: m.email, name: m.name } : null;
      localStorage.setItem(KEY + '_user', JSON.stringify(user)); notify();
    },
    async signOut() { user = null; localStorage.removeItem(KEY + '_user'); notify(); },
    demoPeople: () => db.members,
    resetDemo() { localStorage.removeItem(KEY); db = load(); },

    async workspace() { return db.workspace; },
    async saveWorkspace(patch, what) { db.workspace = { ...(db.workspace || {}), ...patch }; save(); this.log('workspace', what || 'عدّل إعدادات المنصة'); },
    async brands() { return db.brands; },
    async saveBrand(b, what) { const i = db.brands.findIndex(x => x.id === b.id); i < 0 ? db.brands.push(b) : (db.brands[i] = b); save(); this.log('brand', what || 'عدّل إعدادات البراند', { brandId: b.id }); },
    async member(email) { return db.members.find(m => m.email === email) || null; },
    watchMember() { return () => {}; },
    async members() { return db.members; },
    async saveMember(m, what) { const i = db.members.findIndex(x => x.email === m.email); i < 0 ? db.members.push(m) : (db.members[i] = m); save(); this.log('team', what || 'عدّل صلاحيات ' + (m.name || m.email), { target: m.email }); },
    async deleteMember(email) { db.members = db.members.filter(m => m.email !== email); save(); this.log('team', 'شال ' + email + ' من الفريق', { target: email }); },
    async events({ limit = 300 } = {}) { return (db.events || []).slice(-limit).reverse(); },
    async orders(brandId, { limit = 100 } = {}) {
      return db.orders.filter(o => o.brandId === brandId).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, limit);
    },
    async ordersSince(brandId, since) { return (await this.orders(brandId, { limit: 5000 })).filter(o => o.createdAt >= since); },
    async orderByNumber(brandId, n) { return db.orders.filter(o => o.brandId === brandId && String(o.number) === String(n)); },
    async backupStatus() { return Object.entries(db.backup || {}).map(([id, v]) => ({ id, ...v })); },
    async mdocs(brandId, mod, coll) { return Object.entries(db.m?.[brandId]?.[mod]?.[coll] || {}).map(([id, v]) => ({ id, ...v })); },
    async mdoc(brandId, mod, coll, id) { const v = db.m?.[brandId]?.[mod]?.[coll]?.[id]; return v ? { id, ...v } : null; },
    async mrange(brandId, mod, coll, field, from, to) { return (await this.mdocs(brandId, mod, coll)).filter(d => d[field] >= from && d[field] <= to); },
    async mwhere(brandId, mod, coll, field, value) { return (await this.mdocs(brandId, mod, coll)).filter(d => field.split('.').reduce((x, k) => x?.[k], d) === value); },
    async setMdoc(brandId, mod, coll, id, data) { (((db.m ||= {})[brandId] ||= {})[mod] ||= {})[coll] ||= {}; db.m[brandId][mod][coll][id] = { ...db.m[brandId][mod][coll][id], ...data, at: new Date().toISOString(), by: user?.email }; save(); },
    async tasks(email) { return db.tasks.filter(t => t.assignee === email); },
    async doneTasks(email) { return db.tasks.filter(t => t.assignee === email && t.done); },
    watchShared(email, cb) { const send = () => cb(structuredClone(Object.entries(db.sharedTodos || {}).filter(([, d]) => d.members.includes(email)).map(([id, d]) => ({ id, ...d })))); this._shared = send; setTimeout(send); return () => { this._shared = null; }; },
    async todoOwn(email) { return { ...(db.todos?.[email] || {}) }; },
    async setTodoOwn(email, patch) { const o = ((db.todos ||= {})[email] ||= {}); for (const [k, v] of Object.entries(patch)) v ? (o[k] = { ...o[k], ...v }) : delete o[k]; save(); },
    async todoDay(email, brandId, day) { return db.todoDays?.[`${email}~${brandId}~${day}`] || null; },
    async todoTeam(brandId, day) { return Object.values(db.todoDays || {}).filter(d => d.brandId === brandId && d.day === day); },
    async markTodo({ email, name, brandId, day, total }, patch) {
      const d = ((db.todoDays ||= {})[`${email}~${brandId}~${day}`] ||= { email, brandId, day, marks: {} }); Object.assign(d, { name, total });
      for (const [k, v] of Object.entries(patch)) v ? (d.marks[k] = v) : delete d.marks[k]; save();
    },
    async aiChats() { return []; },
    async aiChat() { return null; },
    async deleteAiChat() { },
    async emit(event) { (db.events ||= []).push({ ...event, at: new Date().toISOString() }); save(); },
    // في التجريبي الربط بيتمثّل بس: أي بيانات كاملة = نجاح
    async call(name, data) {
      if (name === 'getAdsDay') { const d = db.m?.[data.brandId]?.ads?.daily?.[data.date] || null; return { saved: d, sheet: null, locked: (Date.now() - Date.parse(data.date)) / 864e5 > 3, apiSlots: [] }; }
      if (name === 'syncShares') return {};
      if (name === 'support') return (await import('../demo/support.js')).demoSupport(db, user, data, save);
      if (name === 'callConnect') { if (data.action !== 'status') throw new Error('الربط بيشتغل على المنصة الحقيقية بس.'); return { connected: false, url: '', keyEnd: '', at: null, canSave: true, trials: [] }; }
      if (name === 'callToken') throw new Error('المكالمات بتشتغل على المنصة الحقيقية بس.');
      if (name === 'myAccount') return (await import('../demo/my-account.js')).demoAccount(db, user, data, save);
      if (name === 'brandTeam') return (await import('../demo/brand-owner.js')).demoTeam(db, user, data, save);
      if (name === 'brandSetup' || (data?.scope && ['adPlatforms', 'adAccountSet', 'adPullNow', 'adOAuthStart', 'socialConnect'].includes(name))) return (await import('../demo/brand-owner.js')).demoSetup(db, user, name, data, save);
      if (name === 'adPlatforms' || name === 'adAccountSet') return (await import('../demo/brand-owner.js')).demoSharedAds(db, name, data, save);
      if (name === 'seoConnect') { const S = db.brands.find(x => x.id === data.brandId)?.modules?.seo || {}; return data.action === 'info' ? { gscSite: S.gscSite || '', gaProperty: S.gaProperty || '', canSave: true, email: 'demo@example.com' } : { gsc: { ok: false, error: 'الربط بيشتغل على المنصة الحقيقية بس.' } }; }
      if (name === 'memberPhone') {
        if (data.action === 'password') return { email: data.email, phone: db.members.find(m => m.email === data.email)?.phone };
        const phone = data.phone ? normalizePhone(data.phone) : null, dup = phone && db.members.find(m => m.phone === phone && m.email !== data.email);
        if (data.phone && !phone) throw new Error(PHONE_HINT);
        if (dup) throw new Error(`الرقم ده متسجل لـ ${dup.name || dup.email}.`);
        const email = data.action === 'add' ? phoneMemberId(Math.random().toString(16).slice(2, 10)) : data.email;
        if (data.action === 'add') db.members.push({ email, name: data.name, phone, brands: {} }); else db.members.find(m => m.email === email).phone = phone;
        save(); return { email, phone };
      }
      if (name === 'backupNow') { const at = new Date().toISOString(); db.backup ||= {}; if (data.action === 'provision') { db.backup._platform = { ...(db.backup._platform || {}), sheet: { url: 'https://drive.google.com/' } }; save(); return db.backup._platform; } for (const id of data.id ? [data.id] : [...db.brands.map(b => b.id), '_platform']) db.backup[id] = { ...(db.backup[id] || {}), at, ok: true, tabs: 3, rows: 42, error: null, failed: [] }; save(); return db.backup; }
      if (name === 'sendNotice') return { sent: [].concat(data.to || []).length }; // التجريبي: التذكير بيتمثّل بس
      // المساعد الذكي محتاج السيرفر (Claude)؛ في التجريبي المهام المباشرة بس متمثّلة
      const demoLead = t => { const m = db.members.find(x => x.email === user?.email), r = m?.brands?.[t?.brandId]; return { boss: !!(m?.isOwner || m?.isAdmin), leads: (!!t?.follow && t.follow === user?.email) || !!r?.manager || r?.modules?.[t?.module] === 'manager' }; };
      const demoLog = (was, t) => { const l = TE.diffLog(was, t, { email: user?.email, name: user?.name || '' }); if (l.length) t.log = TE.nextLog(t.log, was, l); };
      if (name === 'taskFile') { // التجريبي: لينك/مسح/عرض شغل المهمة
        if (data.action === 'land') { const t = (db.tasks || []).find(x => x.id === data.id), was = structuredClone(t), r = (await import('../demo/task-land.js')).demoLand(db, user, data, t, demoLead(t).boss, save); demoLog(was, t); save(); return r; }
        if (data.action === 'work') { const t = (db.tasks || []).find(x => x.id === data.id), W = await import('../shared/task-work.js'), J = await import('../modules/products/journey.js'); if (!t) throw new Error('المهمة مش موجودة.');
          return { rows: W.workRows(t, (db.events || []).filter(e => e.by === t.assignee), () => true).map(r => { const M = db.m?.[r.brandId]?.products || {}, doc = r.code && (M.requests?.[r.code] || Object.values(M.items || {}).find(i => i.sku === r.code)); return doc ? W.withDoc(r, doc, { email: t.assignee, where: J.whereIs(J.normalize(M.config?.journey || {}), doc).label }) : r; }) }; }
        const t = (db.tasks || []).find(x => x.id === data.id), no = ['get', 'talk', 'room'].includes(data.action) ? (t ? null : 'المهمة مش موجودة.') : data.from ? TF.pullBlock(t, user?.email, demoLead(t).boss) : TF.attachBlock(t, user?.email); if (no) throw new Error(no);
        if (['link', 'pull'].includes(data.action)) { const r = (await import('../demo/drive-pull.js')).demoPull(t, data, user); if (r) { if (r.files) { t.files = r.files; save(); } return structuredClone(r); } }
        // التجريبي: غرفة شات المهمة (نفس taskRoom في السيرفر)
        if (data.action === 'room') { const id = 'g~t-' + t.id.replace(/[^\w-]/g, '-').padEnd(6, '0').slice(0, 36), c = ((db.chats ||= {})[id] ||= { kind: 'group', createdBy: 'system' }), viewers = [...new Set([...(c.viewers || []), user?.email])].filter(e => !TC.roomPeople(t).includes(e)); Object.assign(c, { task: t.id, name: t.title, brandId: t.brandId || undefined, viewers, members: TC.roomPeople(t, viewers), closed: TC.talkBlock(t) }); t.room = id; save(); return structuredClone({ chat: id, closed: c.closed, members: c.members }); }
        if (data.action === 'talk') return { list: ((db.chatMsgs || {})[t.room] || []).map(m => ({ id: m.id, by: m.from, name: m.name, text: m.text || '📎', at: m.at })), closed: TC.talkBlock(t) };
        if (data.action === 'get') { const edit = !TE.editBlock(t, user?.email, demoLead(t)), meM = db.members.find(m => m.email === user?.email), fol = !TC.followBlock(t, user?.email, demoLead(t).boss); return structuredClone({ ...t, edits: db.chats?.[t.room]?.edits || [], log: TE.logView(t), can: { edit, team: TC.teamBlock(t, meM, demoLead(t)) ? [] : TC.teamPeople(meM, db.members, t), cancel: edit && (t.by === user?.email || demoLead({ ...t, follow: null }).leads || demoLead(t).boss), exec: TC.execBlock(t, user?.email) ? [] : TC.crewPeople(meM, db.members, t).map(m => ({ email: m.email, name: m.name || m.email })), follow: fol && !t.follow ? TC.followFor(db.members, t)?.name || '' : '', unfollow: fol && !!t.follow, restore: !TE.restoreBlock(t, user?.email, demoLead(t)), auto: TE.autoTask(t),
          people: edit ? db.members.filter(m => m.email !== t.assignee && !m.isOwner && (!t.brandId || m.brands?.[t.brandId]) && (!t.module || m.brands?.[t.brandId]?.modules?.[t.module])).map(m => ({ email: m.email, name: m.name || m.email })) : [],
          mods: edit && !t.ref && t.brandId ? ['', ...Object.keys(db.members.find(m => m.email === t.assignee)?.brands?.[t.brandId]?.modules || {})] : [] } }); }
        const was = structuredClone(t);
        t.files = data.action === 'drop' ? t.files.filter(f => f.id !== data.file) : TF.addFile(t.files, { id: crypto.randomUUID(), type: 'link', url: TF.cleanUrl(data.url), name: data.name || new URL(data.url).hostname, by: user?.email, byName: user?.name || user?.email, at: new Date().toISOString() }); demoLog(was, t); save(); return { files: structuredClone(t.files) };
      }
      if (name === 'teamTask') {
        const kidSync = id => { const k = (db.tasks || []).find(x => x.id === id), p = k?.parentId && db.tasks.find(x => x.id === k.parentId); if (p?.kids?.some(x => x.id === id)) { p.kids = withKid(p.kids, k); kidSync(p.id); save(); } };
        if (data.id && !data.view && !data.__log) { const t = (db.tasks || []).find(x => x.id === data.id), was = structuredClone(t || null), r = await this.call(name, { ...data, __log: true }); if (was) { demoLog(was, t); save(); } return r; }
        if (['edit', 'assign', 'cancel'].includes(data.action)) { // التجريبي: تعديل المهمة وتوجيهها وإلغاؤها
          const t = db.tasks.find(x => x.id === data.id), today = new Date(Date.now() + 3 * 36e5).toISOString().slice(0, 10), off = data.action === 'cancel' && data.off, no = off ? TE.restoreBlock(t, user?.email, demoLead(t)) : TE.editBlock(t, user?.email, demoLead(t)); if (no) throw new Error(no);
          Object.assign(t, JSON.parse(JSON.stringify(data.action === 'edit' ? TE.editPatch(t, data, { mods: [data.module], today }) : data.action === 'assign' ? TE.assignPatch(t, db.members.find(m => m.email === data.to), { note: data.note, due: data.due, today, by: user }) : off ? TE.restorePatch() : TE.cancelPatch()))); save(); kidSync(t.id); return { ok: true };
        }
        if (data.id && !data.__work && ['done', 'approve', 'unapprove', 'rework', 'editTick', 'editAdd'].includes(data.action)) { const t = (db.tasks || []).find(x => x.id === data.id), r = await (await import('../demo/work-room.js')).demoTaskWork(db, user, data, t, async () => (await this.call('taskFile', { action: 'room', id: t.id })).chat, d => this.call(name, { ...d, __work: true })); save(); return structuredClone(r); }
        if (data.id && !data.__in && ['done', 'seen', 'step', 'reopen', 'approve', 'unapprove', 'rework', 'setDue'].includes(data.action)) { const r = await this.call(name, { ...data, __in: true }); kidSync(data.id); return r; }
        if (data.action === 'start') { const t = db.tasks.find(x => x.id === data.id), n = new Date().toISOString(); if (!canStart(t, user?.email)) throw new Error('المهمة مش عليك أو اتقفلت.'); if (data.on === false) t.startedAt = null; else { t.viewedAt ||= n; t.seenAt ||= n; t.startedAt = n; } save(); kidSync(t.id); return { ok: true }; }
        if (data.action === 'link') { // التجريبي: ربط مهمة موزّعة بالأصلية
          const p = db.tasks.find(x => x.id === data.id), k = db.tasks.find(x => x.id === data.kid), n = new Date().toISOString();
          if (data.off) { p.kids = (p.kids || []).filter(x => x.id !== data.kid); if (k) k.parentId = null; }
          else { const no = linkBlock(p, k, user?.email, p?.parentId ? [p.parentId] : []); if (no) throw new Error(no); p.kids = withKid(p.kids, k); k.parentId = p.id; p.viewedAt ||= n; p.seenAt ||= n; }
          save(); kidSync(p.id); return { ok: true, kids: structuredClone(p.kids) };
        }
        if (data.action === 'people') return db.members;
        if (data.action === 'followWho') return { name: TC.followFor(db.members, { by: user?.email, assignee: data.to, brandId: data.brandId, module: data.module })?.name || '' };
        if (data.action === 'following') return (db.tasks || []).filter(t => (t.follow === user?.email || TC.onTeam(t, user?.email)) && !t.approvedAt && !t.cancelled);
        if (data.action === 'team') { const t = db.tasks.find(x => x.id === data.id), meM = db.members.find(m => m.email === user?.email), no = TC.teamBlock(t, meM, demoLead(t)); if (no) throw new Error(no); Object.assign(t, TC.teamPatch(t, data.to, TC.teamPeople(meM, db.members, t)).up, { teamNote: data.note || null }); save(); return { ok: true }; }
        if (data.action === 'part') { const t = db.tasks.find(x => x.id === data.id); Object.assign(t, TC.partPatch(t, user?.email, data.on !== false)); save(); return { ok: true, left: TC.teamLeft(t).length }; }
        if (data.action === 'follow') { const t = db.tasks.find(x => x.id === data.id), no = TC.followBlock(t, user?.email, demoLead(t).boss), w = !no && data.on !== false ? TC.followFor(db.members, t) : null; if (no) throw new Error(no); Object.assign(t, { follow: w?.email || null, followName: w?.name || null, followOkAt: null }); save(); return { ok: true }; }
        if (data.action === 'exec') { const t = db.tasks.find(x => x.id === data.id), meM = db.members.find(m => m.email === user?.email), no = TC.execBlock(t, user?.email); if (no) throw new Error(no);
          const who = data.off ? meM : TC.crewPeople(meM, db.members, t).find(m => m.email === data.to), today = new Date(Date.now() + 3 * 36e5).toISOString().slice(0, 10); if (!who) throw new Error('مش هينفع تضيف الشخص ده.');
          Object.assign(t, JSON.parse(JSON.stringify({ ...TE.assignPatch(t, who, { note: data.note, due: data.due, today, by: user }), ...(data.off ? { assignNote: null } : {}), ...TC.crewReset(t, who.email), ...(data.off ? {} : TC.execFollow(t, user)) }))); save(); return { ok: true }; }
        if (data.action === 'teamWork') return (await import('../demo/team-work.js')).demoWork(db, data);
        if (data.action === 'roas') { const dd = Array.from({ length: 20 }, (_, k) => ({ date: new Date(Date.now() + 3 * 36e5 - (19 - k) * 864e5).toISOString().slice(0, 10), revenue: [900, 1400, 300, 2100, 1700, 0, 1250][k % 7], ads: [400, 380, 420, 500, 0, 300, 410][k % 7], orders: k % 5 + 1 })), day = dd[19].date; return { brands: [].concat(data.brandIds || []).map((b, i) => ({ brandId: b, ...roasView(i ? [] : dd, day) })), all: 3.4 }; }
        if (data.action === 'flow') return taskFlow(db.tasks || [], data.days || 14).map((d, i) => ({ ...d, opened: d.opened + (db.taskFlow?.[i]?.[0] || 0), closed: d.closed + (db.taskFlow?.[i]?.[1] || 0) }));
        if (data.action === 'share' || data.action === 'sharePeople') {
          const S = await import('../../functions/src/shared-todo.js'), me = db.members.find(m => m.email === user?.email) || user, L = (db.sharedTodos ||= {}), people = S.shareable(me, db.members);
          if (data.action === 'sharePeople') return people.map(m => ({ email: m.email, name: m.name || m.email }));
          const id = data.op === 'create' ? 'sh' + Date.now().toString(36) : data.id, r = S.applyShare(L[id] || null, me, data, people);
          r.doc ? (L[id] = r.doc) : delete L[id]; save(); this._shared?.(); return structuredClone({ ok: true, id, doc: r.doc });
        }
        if (data.action === 'mine') return (db.tasks || []).filter(t => t.by === user?.email).map(t => ({ ...t, ...(t.parentId ? { parentTitle: db.tasks.find(x => x.id === t.parentId)?.title } : {}) }));
        if (data.action === 'open') return (db.tasks || []).filter(t => !t.cancelled && (data.approved ? t.approvedAt : !t.done || (data.review && !t.approvedAt)) && (!data.brandId || t.brandId === data.brandId));
        if (data.action === 'of') return (db.tasks || []).filter(t => t.assignee === data.email && !t.done && !t.cancelled);
        if (['askDue', 'setDue', 'refuseDue'].includes(data.action)) { // التجريبي: طلب الوقت والرد عليه
          const t = (db.tasks || []).find(x => x.id === data.id), day = new Date(Date.now() + 3 * 36e5).toISOString().slice(0, 10); if (!t) throw new Error('المهمة مش موجودة.');
          const up = data.action === 'askDue' ? askDue(t, user?.email, data, day) : data.action === 'setDue' ? moveDue(t, data.due, day) : { dueAsk: null };
          Object.assign(t, up); save(); return { ok: true, ...up };
        }
        if (data.action === 'create') { const n0 = (db.tasks ||= []).length; if (data.parentId && !canHoldKids(db.tasks.find(x => x.id === data.parentId), user?.email)) throw new Error('المهمة الأصلية مش عليك أو اتقفلت.'); for (const { follow, ...t } of data.tasks) db.tasks.push({ ...(follow ? (w => (w ? { follow: w.email, followName: w.name } : {}))(TC.followFor(db.members, { ...t, by: user?.email })) : {}), id: 't' + Date.now() + Math.random().toString(36).slice(2, 5), ...t, due: t.due || defaultDue(dueRules(db.workspace?.taskRules, db.brands.find(b => b.id === t.brandId)?.taskRules), t.priority, new Date(Date.now() + 3 * 36e5).toISOString().slice(0, 10)), assigneeName: db.members.find(m => m.email === t.assignee)?.name || '', byName: user?.name || '', ...(t.steps?.length ? { steps: t.steps.map((text, i) => ({ id: 's' + (i + 1), text, done: null })) } : {}), done: false, by: user?.email, at: new Date().toISOString() }); save(); if (data.parentId) for (const t of db.tasks.slice(n0)) await this.call(name, { action: 'link', id: data.parentId, kid: t.id }); return { done: `اتنزّلت ${data.tasks.length} مهمة${data.parentId ? ' ومربوطة بمهمتك' : ''}.`, ids: db.tasks.slice(n0).map(t => t.id) }; }
        if (data.action === 'step') { const t = db.tasks.find(x => x.id === data.id); t.steps = data.add ? [...(t.steps || []), { id: 's' + Date.now(), text: data.add, done: null, by: user?.email }] : data.drop ? t.steps.filter(s => s.id !== data.step) : t.steps.map(s => s.id === data.step ? { ...s, done: data.done ? new Date().toISOString() : null } : s); if (t.assignee === user?.email) { const n = new Date().toISOString(); t.seenAt ||= n; t.viewedAt ||= n; if (data.done) t.stepAt = n; } save(); return { ok: true, steps: t.steps }; }
        if (data.action === 'done') {
          const t = (db.tasks || []).find(x => x.id === data.id); if (!t) return { ok: true }; t.done = true; t.doneAt = new Date().toISOString(); t.note = data.note || null; if (t.files?.length) Object.assign(t, { files: TF.submitFiles(t.files).files, reviewers: TF.reviewersOf(db.members, t) }); t.seenAt ||= t.doneAt; t.viewedAt ||= t.doneAt; if (data.decision) t.handoff.decision = data.decision;
          const carded = Object.values(db.chatMsgs || {}).some(l => l.some(m => m.tasks?.some(x => x.id === t.id)));
          if (!carded && t.by && t.by !== user?.email) { const id = 'dm~' + [user?.email, t.by].sort().join('~'), at = new Date().toISOString(), text = (t.files?.length ? '📤 رفعت الشغل على المهمة دي' : '✅ خلّصت المهمة دي') + (data.note ? '\n💬 ' + data.note : '') + '\nمستني اعتمادك.';
            ((db.chatMsgs ||= {})[id] ||= []).push({ id: 'm' + Date.now(), from: user?.email, name: user?.name, text, task: { id: t.id, title: t.title, assignee: t.assignee, assigneeName: t.assigneeName || '', by: t.by, byName: t.byName || '', state: 'done', files: t.files?.length || 0 }, at });
            Object.assign(((db.chats ||= {})[id] ||= {}), { kind: 'dm', members: id.split('~').slice(1), lastAt: at, lastText: text, lastFrom: user?.email, lastName: user?.name }); }
          t.followOkAt = null; if (t.follow) t.reviewers = [t.follow];
          save(); return { ok: true };
        }
        if (data.action === 'remind') { // التجريبي: كارت التذكير بيظهر في «🤖 تذكيراتي» بتاعة صاحب المهمة
          const t = (db.tasks || []).find(x => x.id === data.id); if (!t) throw new Error('المهمة مش موجودة.');
          const id = 'me~' + t.assignee, at = new Date().toISOString(), text = `⏰ ${user?.name || 'المدير'} بيفكّرك بالمهمة دي.`;
          ((db.chatMsgs ||= {})[id] ||= []).push({ id: 'm' + Date.now(), from: user?.email, name: user?.name, text, task: { id: t.id, title: t.title, due: t.due || null, assignee: t.assignee, assigneeName: t.assigneeName || '', by: t.by, byName: user?.name }, at });
          Object.assign(((db.chats ||= {})[id] ||= {}), { kind: 'me', members: [t.assignee], lastAt: at, lastText: text, lastFrom: user?.email, lastName: user?.name }); save(); return { ok: true };
        }
        if (data.action === 'reopen' || data.action === 'unapprove') { // التجريبي: التراجع عن «خلصت» أو الاعتماد
          const t = (db.tasks || []).find(x => x.id === data.id), back = data.action === 'reopen'; if (!t || !t.done || (back ? t.approvedAt : !t.approvedAt && !t.followOkAt)) throw new Error('المهمة حالتها اتغيرت.');
          Object.assign(t, back ? { done: false, doneAt: null, followOkAt: null } : !t.approvedAt ? { followOkAt: null, reviewers: [t.follow] } : { approvedAt: null, approvedBy: null }); if (!back && t.landed) (await import('../demo/task-land.js')).demoUnland(db, t);
          const to = back ? t.by : t.assignee;
          if (to && to !== user?.email) { const id = 'dm~' + [user?.email, to].sort().join('~'), at = new Date().toISOString(), text = back ? '↩️ رجّعتها مفتوحة: كنت علّمتها «خلصت» بالغلط، ولسه شغال عليها.' : '↩️ الاعتماد اتلغى والشغل رجع للمراجعة، وشات المهمة اتفتح تاني. مش مطلوب منك حاجة دلوقتي.';
            ((db.chatMsgs ||= {})[id] ||= []).push({ id: 'm' + Date.now(), from: user?.email, name: user?.name, text, task: { id: t.id, title: t.title, assignee: t.assignee, assigneeName: t.assigneeName || '', by: t.by, byName: t.byName || '', state: back ? 'open' : 'done' }, at });
            Object.assign(((db.chats ||= {})[id] ||= {}), { kind: 'dm', members: id.split('~').slice(1), lastAt: at, lastText: text, lastFrom: user?.email, lastName: user?.name }); }
          save(); return { ok: true };
        }
        if (data.action === 'approve' || data.action === 'rework') { // التجريبي: الكارت بيروح الخاص لصاحب المهمة
          const t = (db.tasks || []).find(x => x.id === data.id); if (!t || !t.done) throw new Error('المهمة لسه ماخلصتش.');
          const st = TC.judgeStep(t, user?.email, { judge: demoLead(t).leads, boss: demoLead(t).boss }); if (t.follow && !st) throw new Error('الاعتماد مش عندك دلوقتي.');
          if (data.action === 'approve' && st === 'follow') { Object.assign(t, { followOkAt: new Date().toISOString(), followOkBy: user?.email, followOkName: user?.name, reviewers: [t.by] }); save(); return { ok: true, state: 'done', step: st }; }
          t.followOkAt = data.action === 'approve' ? t.followOkAt : null;
          const lands = data.action === 'approve' && (await import('../shared/task-land.js')).canLand(t); if (data.action !== 'approve' && t.landed) (await import('../demo/task-land.js')).demoUnland(db, t); if (lands) t.landed = { state: 'todo', at: new Date().toISOString() };
          if (data.action === 'approve') Object.assign(t, { approvedAt: new Date().toISOString(), approvedBy: user?.email }); else Object.assign(t, { ...TC.teamDone(t), done: false, approvedAt: null, reworkNote: data.note, reworkAt: new Date().toISOString(), viewedAt: null, seenAt: null, startedAt: null, reworks: (t.reworks || 0) + 1, ...(t.files?.length ? { files: TF.reworkFiles(t.files, data.files) } : {}) });
          const id = 'dm~' + [user?.email, t.assignee].sort().join('~'), at = new Date().toISOString(), text = data.action === 'approve' ? '👍 اعتمدت الشغل ده. تسلم إيدك!' : '↩️ محتاج تعديل:\n' + data.note;
          ((db.chatMsgs ||= {})[id] ||= []).push({ id: 'm' + Date.now(), from: user?.email, name: user?.name, text, task: { id: t.id, title: t.title, assignee: t.assignee, assigneeName: t.assigneeName || '', by: t.by, byName: t.byName || '', state: data.action === 'approve' ? 'approved' : 'open' }, at });
          Object.assign(((db.chats ||= {})[id] ||= {}), { kind: 'dm', members: id.split('~').slice(1), lastAt: at, lastText: text, lastFrom: user?.email, lastName: user?.name }); save(); return { ok: true, land: !!lands };
        }
        if (data.action === 'seen') { const n = new Date().toISOString(); for (const t of (db.tasks || []).filter(x => (data.view ? data.ids : [data.id]).includes(x.id) && x.assignee === user?.email)) { t.viewedAt ||= n; if (!data.view) t.seenAt ||= n; } save(); return { ok: true }; }
        if (data.action === 'ref') return (db.tasks || []).filter(t => t.ref?.id === data.id && t.brandId === data.brandId && t.module === data.module);
      }
      if (name === 'csbotAct') throw new Error('مساعد خدمة العملاء بيتربط على المنصة الحقيقية بس (مش في الوضع التجريبي).');
      if (name === 'assistantChat' || name === 'assistantAct' || name === 'assistantKey') throw new Error('المساعد الذكي بيشتغل على المنصة الحقيقية بس (مش في الوضع التجريبي).');
      // البلوجرز في التجريبي: الكتالوج من المنتجات الوهمية، ومبيعات الأكواد من الطلبات الوهمية، والباك أب متمثّل
      if (name === 'influencerVideos' || name === 'influencerProfiles') return { ok: 0, fetched: 0, errors: ['سحب الأرقام من تيك توك وإنستجرام بيشتغل على المنصة الحقيقية بس (مش في الوضع التجريبي).'], more: false };
      if (name === 'influencerUploadStart' || name === 'influencerUploadChunk') throw new Error('الرفع على الدرايف بيشتغل على المنصة الحقيقية بس (مش في الوضع التجريبي).');
      if (name === 'influencerScripts') { // تجريبي: نفس شكل رد السيرفر من غير مهام ولا إشعارات
        const I = db.m?.[data.brandId]?.influencers || {}, c = I.campaigns?.[data.id]; if (data.action === 'writers') return (db.members || []).map(m => ({ email: m.email, name: m.name || m.email }));
        if (!c) throw new Error('الكامبين مش موجود.');
        const sc = c.scripts || {}, ids = [...new Set(Object.values(I.collabs || {}).filter(x => x.campaignId === data.id && !x.deleted).map(x => x.personId))].filter(id => (c.terms?.[id]?.mode || c.script?.mode) === 'script');
        const set = up => { c.scripts = { ...sc, ...up }; save(); return { ok: true }; };
        if (data.action === 'get') return { name: c.name, brandName: '', date: c.date || '', delivery: c.delivery || '', deliverables: c.deliverables || '', notes: '', products: (c.products || []).map(x => x.name).filter(Boolean), general: c.script?.text || '',
          scripts: { by: sc.by || 'self', writerName: sc.writerName || '', status: sc.status || 'draft', due: sc.due || '', note: sc.note || '', ref: sc.ref || '', reviewNote: sc.reviewNote || '', rows: sc.rows || {} },
          people: ids.map(id => ({ id, name: I.people?.[id]?.name || id, accounts: Object.entries(I.people?.[id]?.platforms || {}).filter(([, a]) => a?.user).map(([k, a]) => `${k}: @${a.user}`) })), me: { editor: true, writer: sc.writer === user?.email } };
        if (data.action === 'save') return set({ rows: { ...(sc.rows || {}), ...data.rows }, ...(data.ref != null ? { ref: data.ref } : {}), ...(data.submit ? { status: 'written' } : {}) });
        if (data.action === 'request') return set({ by: 'writer', writer: data.writer, writerName: (db.members || []).find(m => m.email === data.writer)?.name || data.writer, status: 'requested', due: data.due, note: data.note });
        if (data.action === 'review') return set(data.approve ? { status: 'approved' } : { status: 'changes', reviewNote: data.note });
      }
      if (name === 'influencersCatalog') { const P0 = db.m?.[data.brandId]?.products || {}; return { items: Object.entries(P0.items || {}).map(([id, x]) => ({ sku: x.sku, name: x.name, price: x.salePrice || x.price, cost: P0.costs?.[id]?.cost ?? null })) }; }
      if (name === 'influencersRefresh') {
        const I = db.m?.[data.brandId]?.influencers || {}; const IM = await import('../modules/influencers/model.js');
        const codes = Object.values(I.collabs || {}).filter(c => !c.deleted && c.couponCode).map(c => c.couponCode);
        await this.setMdoc(data.brandId, 'influencers', 'stats', 'coupons', { codes: IM.couponStatsFrom(db.orders.filter(o => o.brandId === data.brandId), codes) });
        const backup = { ok: false, error: 'الباك أب للشيت مش متاح في الوضع التجريبي.', at: new Date().toISOString(), people: Object.keys(I.people || {}).length, collabs: Object.keys(I.collabs || {}).length };
        await this.setMdoc(data.brandId, 'influencers', 'stats', 'backup', backup); return { backup };
      }
      // الحسابات في التجريبي: نفس حساب السيرفر بالظبط على بيانات المتصفح
      if (name === 'accountingSummary') {
        const A = await import('../../functions/src/accounting.js');
        const brands = await Promise.all(data.brandIds.map(async id => {
          const b = db.brands.find(x => x.id === id) || { id, name: id };
          const orders = (await this.orders(id, { limit: 1000 })).filter(o => o.createdAt >= data.from && o.createdAt.slice(0, 10) <= data.to).map(o => ({ ...o, items: Array.isArray(o.items) ? o.items : [] }));
          const costs = await this.mdocs(id, 'accounting', 'costs').catch(() => []);
          const expenses = await this.mdocs(id, 'accounting', 'expenses').catch(() => []);
          const fees = (await this.mdocs(id, 'accounting', 'config').catch(() => [])).find(d => d.id === 'fees') || {};
          const adsDays = db.m?.[id]?.ads?.daily || {};
          const attrib = await this.mdocs(id, 'accounting', 'attrib').catch(() => []);
          const daily = await this.mdocs(id, 'daysales', 'days');
          const s = A.summarize({ daily, taxPct: b.modules?.daysales?.taxPct, orders, costs, adsDays, attrib, expenses: [...expenses, ...A.payrollExpenses(db.payroll || [], id, { currency: b.currency || 'SAR', perSar: db.payrollSet?.perSar || {} })], settings: b.modules?.accounting || {}, fees, from: data.from, to: data.to });
          return { brandId: id, name: b.name, currency: b.currency || 'SAR', costCount: costs.length, ...s };
        }));
        return { from: data.from, to: data.to, brands, combined: brands.length > 1 ? { currencies: [...new Set(brands.map(b => b.currency))], ...A.combine(brands) } : null };
      }
      // حملات الإعلانات في التجريبي: حساب سناب وهمي فيه حملة للمتجر وحملة للتصنيع
      if (name === 'planSheet') { // وضع تجريبي: الشيت وهمي، والسحب بيرجّع السطور اللي اتولد بيها + سطر جديد
        const box = ((((db.m ||= {})[data.brandId] ||= {}).studio ||= {}).planSheets ||= {});
        if (data.action === 'make') { const L = data.layout; if (!box[data.month] || data.remake) box[data.month] = { id: 'demo', url: 'https://docs.google.com/spreadsheets/', v: [[L.title], L.header, ...L.sections.flatMap(x => [[x.name], ...x.rows])] }; save(); return { id: 'demo', url: box[data.month].url, created: true }; }
        const v = box[data.month]?.v || []; return { values: [...v, v[1].map((_, i) => i === 3 ? 'سطر اتكتب في الشيت' : '')], url: box[data.month]?.url };
      }
      if (name === 'studio' && (['room', 'pieceEdit', 'editUndo', 'sendBack', 'editTick', 'planEdit'].includes(data.action) || data.action === 'advance')) return { data: (await import('../demo/piece-chat.js')).demoPiece(db, user, data, save) };
      if (name === 'studio' && /^(stories$|story[A-Z])/.test(data.action)) return { data: (await import('../demo/stories.js')).demoStories(data) };
      if (name === 'studio' && /^results/.test(data.action)) { const r = await (await import('../demo/results.js')).demoResults(db, data); save(); return { data: r }; }
      if (name === 'adCampaigns') return data.account ? { campaigns: [{ campaignId: 'c1', name: 'المتجر - العود', spend: 1200 }, { campaignId: 'c2', name: 'التصنيع - B2B', spend: 450 }] } : { accounts: [{ key: 'snap_demo', platform: 'snap', accountId: 'demo', name: 'حساب سناب تجريبي', currency: 'USD' }] };
      // داشبورد الإعلانات في التجريبي: أرقام وهمية ثابتة لكل يوم في الفترة
      if (name === 'storeReports') return { canConnect: true, connected: data.action !== 'off', src: 'store', lastSync: new Date().toISOString(), lastError: null };
      if (name === 'adsDashboard') {
        const { aggregateStore } = await import('../../functions/src/store-agg.js');
        const ds = []; for (let d = data.from; d <= data.to; d = new Date(Date.parse(d) + 864e5).toISOString().slice(0, 10)) ds.push(d);
        const byDay = {}, salesByDay = {}; let sp = 0, rv = 0, od = 0, pu = 0, va = 0;
        ds.forEach((d, i) => { const m = 900 + (i * 137) % 400, s = 300 + (i * 71) % 200, o = 12 + (i * 5) % 9;
          byDay[d] = { spend: m + s, purchases: o - 3, value: (m + s) * 2.1, plat: { meta: { spend: m }, snap: { spend: s } } };
          salesByDay[d] = { orders: o, revenue: o * 310 }; sp += m + s; rv += o * 310; od += o; pu += o - 3; va += (m + s) * 2.1; });
        const T = k => ({ spend: sp * k, revenue: rv * k, orders: Math.round(od * k), purchases: pu * k, value: va * k, roas: Math.round(rv / sp * 100) / 100, platformRoas: 2.1, costPerOrder: Math.round(sp / od), cpa: Math.round(sp / pu) });
        return { currency: 'SAR', from: data.from, to: data.to, picked: false, accounts: [{ key: 'meta_demo', platform: 'meta', name: 'حساب ميتا تجريبي' }],
          totals: { ...T(1), csOrders: 3, csRevenue: 930 }, prev: { ...T(0.9), roas: 2.2 }, byDay, salesByDay,
          platforms: [{ platform: 'meta', spend: sp * 0.7, purchases: pu * 0.6, value: va * 0.65, roas: 1.95, cpa: 95 }, { platform: 'snap', spend: sp * 0.3, purchases: pu * 0.4, value: va * 0.35, roas: 2.45, cpa: 60 }],
          campaigns: [{ platform: 'meta', campaignId: 'c1', name: 'المتجر - العود', spend: sp * 0.5, purchases: 40, roas: 2.3, cpa: 80 }, { platform: 'snap', campaignId: 'c2', name: 'دهن العود - ريلز', spend: sp * 0.3, purchases: 30, roas: 2.4, cpa: 60 }],
          store: aggregateStore(Object.fromEntries(ds.map((d, i) => [d, { src: 'store', visits: 1200 + (i * 91) % 300, addToCart: 55 + i % 9, cartViews: 44 + i % 7, checkouts: 25 + i % 5, orders: 9 + i % 4,
            sources: [{ name: 'google', visits: 470, orders: 5, sales: 1016.5 }, { name: 'direct', visits: 732, orders: 3, sales: 994.8 }], plats: { google: { visits: 238, orders: 5, sales: 1016.5 }, snap: { visits: 90, orders: 1, sales: 210 } },
            cities: [{ name: 'الرياض', sales: 900 }, { name: 'جدة', sales: 640 }], pays: [{ name: 'مدى', orders: 5, sales: 1100 }, { name: 'تمارا', orders: 3, sales: 700 }] }])), data.from, data.to), prevStore: null,
          channels: [{ channel: 'salla', orders: od - 5, revenue: rv * 0.85 }, { channel: 'amazon', orders: 5, revenue: rv * 0.15 }], currencies: [], lastSync: new Date().toISOString(), errors: [] };
      }
      if (name === 'salesAttr') return { ok: true, orders: 0, coupons: 0 };
      if (name === 'payroll') {
        const P = (db.payroll ||= []);
        const PS = (db.payrollSet ||= { perSar: {}, hidden: [] });
        if (data.action === 'list') { const t = db.members.filter(m => !m.isOwner).map(m => ({ email: m.email, name: m.name || m.email, boss: !!m.isAdmin, brands: Object.keys(m.brands || {}) }));
          return { rows: P.filter(r => !r.deleted).map(r => ({ ...r, editable: true })), brands: null, team: t.filter(m => !PS.hidden.includes(m.email)), hiddenTeam: t.filter(m => PS.hidden.includes(m.email)), perSar: PS.perSar }; }
        if (data.action === 'settings') { PS.perSar = { EGP: +data.perSar.EGP }; save(); return { ok: true }; }
        if (data.action === 'hide' || data.action === 'unhide') { PS.hidden = PS.hidden.filter(e => e !== data.email); if (data.action === 'hide') PS.hidden.push(data.email); save(); return { ok: true }; }
        if (data.action === 'save') { const r = { ...data.row, amount: +data.row.amount, currency: data.row.currency === 'EGP' ? 'EGP' : 'SAR', deleted: false }; const i = P.findIndex(x => x.id === data.id); if (i >= 0) P[i] = { ...P[i], ...r }; else P.push({ id: 'p' + Date.now().toString(36), ...r }); save(); return { ok: true }; }
        const x = P.find(r => r.id === data.id); if (x) { if (data.action === 'stop') x.until = data.row.until; else x.deleted = true; save(); } return { ok: true };
      }
      if (name === 'saveAdSources') { const bb = db.brands.find(x => x.id === data.brandId); if (bb) { bb.modules.ads = { ...(bb.modules.ads || {}), sources: data.sources }; save(); } return { ok: true, count: data.sources.length }; }
      if (['sallaIssue', 'bundles', 'packing', 'factory', 'fulfillment', 'fulfillmentConnect'].includes(name)) return (await import('../demo/fulfillment.js')).demoFulfillment(db, user, name, data, save);
      if (name === 'provisionBrand') { const d = 'https://drive.google.com/'; const st = { folder: { url: d }, products: { url: d }, content: { url: d }, backup: { url: d }, sheet: { url: d } }; const bb = db.brands.find(x => x.id === data.brandId); if (bb) { bb.storage = st; save(); } return st; }
      if (name === 'saveAdsDay') { await this.setMdoc(data.brandId, 'ads', 'daily', data.date, { date: data.date, plat: data.plat, notes: data.notes, byName: user?.name }); return { ok: true, backup: null }; }
      // المنتجات في التجريبي: المنصة الوهمية = remote المحفوظ، والرفع بيكتب فيه
      if (name === 'productsPull') { const r = Object.values(db.m?.[data.brandId]?.products?.remote || {}).filter(x => x.channel === data.channel); await this.setMdoc(data.brandId, 'products', 'config', 'pull_' + data.channel, { at: new Date().toISOString(), count: r.length }); return { channel: data.channel, count: r.length, removed: 0 }; }
      // صور الدرايف في التجريبي: الرفع بيحفظ الصورة نفسها (data URL)، والسحب من الدرايف مالوش فولدرات
      // رحلة المنتج في التجريبي: نفس منطق السيرفر (journey.js) على البيانات المحلية
      if (name === 'sallaTools' && data.action === 'order') { const o = db.orders.find(x => x.brandId === data.brandId && String(x.number) === String(data.args?.ref)); return o ? { id: String(o.id).replace(/^salla_/, ''), ref: o.number, pay: 'tabby_installment', lines: o.items.map(({ name, qty, opts }) => ({ name, qty, ...(opts ? { opts } : {}) })), phone: '966500000000' } : null; }
      if (name === 'stockDesk') return demoStock(() => db, user, data, save);
      if (name === 'libraryProducts') { const [LM, S] = await Promise.all([import('../../functions/src/library-model.js'), import('../../functions/src/stock-model.js')]); const PR = db.m?.[data.brandId]?.products || {}, home = S.homeChannel(db.brands.find(b => b.id === data.brandId), PR.config?.settings || {});
        return { home, tree: PR.config?.['cats_' + home]?.list || [], products: LM.productImages({ items: Object.entries(PR.items || {}).map(([id, x]) => ({ id, ...x })), remotes: Object.values(PR.remote || {}), home }) }; }
      if (name === 'socialDash') { const m = db.members.find(x => x.email === user?.email); return (await import('../demo/social.js')).demoSocial(data, !(m?.isOwner && !m?.isAdmin) && m?.brands?.[data.brandId]?.modules?.inbox !== 'viewer'); }
      if (name === 'oneup' || name === 'socialPublish') return (await import('../demo/publish.js')).demoPublish(name, data, user);
      if (name === 'socialConnect') { if (data.action === 'direct') return { ok: true }; if (data.action && data.action !== 'status') throw new Error('الربط بيشتغل على المنصة الحقيقية بس.'); return { metaConfigId: null, metaPerms: ['pages_read_engagement', 'instagram_basic'], conns: [['youtube', 'يوتيوب'], ['meta', 'فيسبوك وإنستجرام', true], ['instagram', 'إنستجرام (دخول بالحساب نفسه)', true], ['tiktok', 'تيك توك'], ['snapchat', 'سناب']].map(([id, name, needsConfig]) => ({ id, name, needsConfig: !!needsConfig, perms: id === 'instagram' ? ['instagram_basic', 'instagram_content_publish'] : null, needsFlag: id === 'snapchat' ? 'snapReady' : null, hasSecret: true, accounts: id === 'youtube' ? [{ key: 'youtube_demo', net: 'youtube', name: 'قناة المتجر', brandId: 'ajdad', off: false, canPublish: true, direct: true }] : id === 'tiktok' ? [{ key: 'tiktok_demo', net: 'tiktok', name: '@demo.store', brandId: 'ajdad', off: false, canPublish: false }] : [] })) }; }
      if (name === 'seoPosts') return (await import('../demo/seo.js')).demoPosts(db, data, save);
      if (name === 'seoEdit') return (await import('../demo/seo.js')).demoSeoEdit(db, data, user, save);
      if (name === 'seoSearch') return (await import('../demo/seo.js')).demoSeo(db, data, save);
      if (name === 'journeyAct') return demoJourney(db, user, data, save);
      if (name === 'journeyLegacy') { if (typeof data.sync === 'boolean') return { ok: true, sync: data.sync }; return { dryRun: data.dryRun !== false, stats: { products: 0, requests: 0, inJourney: 0, ready: 0, pending: 0, skippedMahal: 0, newInCatalog: 0 } }; }
      if (name === 'productImages') return { results: data.ids.map(id => ({ id, sku: db.m?.[data.brandId]?.products?.items?.[id]?.sku, count: 0, folder: null })) };
      if (name === 'productImageUpload') {
        const it = db.m?.[data.brandId]?.products?.items?.[data.id]; if (!it) throw new Error('احفظ المنتج الأول.');
        const url = 'data:image/' + (/png$/i.test(data.fileName) ? 'png' : 'jpeg') + ';base64,' + data.data;
        it.images = [...(it.images || []), url]; save(); return { url, images: it.images, folder: 'https://drive.google.com/' };
      }
      if (name === 'productsPush') {
        const P0 = db.m?.[data.brandId]?.products || {}; const remotes = Object.entries(P0.remote || {}).map(([k, x]) => ({ ...x, cost: P0.costs?.['remote__' + k]?.cost ?? null })).filter(x => x.channel === data.channel);
        const items = data.ids.map(id => ({ ...P0.items?.[id], id, cost: P0.costs?.[id]?.cost ?? null })).filter(x => x.sku && !x.deleted);
        const plan = PM.match(items, remotes, data.channel).rows.map(({ item, remote }) => ({ id: item.id, sku: item.sku, name: item.name, ...PM.planPush(data.channel, item, remote, { taxPct: 15, rule: PM.profitRule(data.brand) }) }));
        if (data.dryRun === false && data.only === 'status') { for (const p of plan) { const R = Object.values(P0.remote || {}).find(x => x.channel === data.channel && String(x.ref) === String(p.ref)); if (R) { R.status = 'hidden'; p.ok = true; } } }
        else if (data.dryRun === false) for (const p of plan) if (['create', 'update'].includes(p.action)) {
          const ref = p.ref || String(Date.now() % 1e6); const it = items.find(x => x.id === p.id);
          const { cost: c0, links: l0, id: i0, ...rest0 } = it; P0.remote['salla_' + ref] = { ...rest0, channel: data.channel, ref, categories: [], url: 'https://ajdad2030.com' }; (P0.costs ||= {})['remote__salla_' + ref] = { cost: c0 };
          P0.items[p.id].links = { ...(P0.items[p.id].links || {}), [data.channel]: { ref, url: 'https://ajdad2030.com', pushedAt: new Date().toISOString() } }; P0.items[p.id].perChannel = { ...(P0.items[p.id].perChannel || {}), [data.channel]: { ...(P0.items[p.id].perChannel?.[data.channel] || {}), src: PM.srcSig(it) } }; p.ok = true; p.ref = ref;
        }
        save(); return { dryRun: data.dryRun !== false, channel: data.channel, plan: plan.map(({ payload, ...x }) => x) };
      }
      if (name === 'hungerApp') { const a = db.hungerApp ||= {}; if (data.action === 'key') a.publicKey = '-----BEGIN PGP PUBLIC KEY BLOCK-----\n\ndemo\n-----END PGP PUBLIC KEY BLOCK-----'; if (data.action === 'save') a.ready = true; save(); return { ready: !!a.ready, url: 'https://example.com/hooks/hungerstation', publicKey: a.publicKey || null }; }
      const b = db.brands.find(x => x.id === data.brandId); const ch = b?.channels?.[data.index];
      if (!ch) throw new Error('القناة مش موجودة.');
      if (name === 'connectChannel') {
        if (Object.values(data.fields || {}).some(v => !v)) throw new Error('كمّل كل البيانات.');
        if (ch.type === 'hungerstation') { const vendors = data.fields.vendors.split(/[,،\s]+/).filter(Boolean); Object.assign(ch, { status: 'waiting', lastError: null, info: { account: 'هنقرستيشن · ' + vendors.join('، '), vendors, remoteIds: vendors.map(v => `${b.id}_${v}`), waiting: true } }); save(); return { ok: true, info: ch.info }; }
        if (ch.type === 'custom_site') { Object.assign(ch, { status: 'waiting', lastError: null, info: { account: data.fields.url, hook: `https://example.com/hooks/custom_site/${b.id}`, waiting: true } }); save(); return { ok: true, info: ch.info, reveal: 'demo'.repeat(16) }; }
        Object.assign(ch, { status: 'live', info: { account: data.fields.url || 'تجريبي', orders: 5 }, lastCheck: new Date().toISOString(), lastError: null });
      } else if (name === 'disconnectChannel') { ch.status = 'pending'; delete ch.info; }
      else if (name === 'syncNow') { ch.lastSync = new Date().toISOString(); ch.lastSyncCount = 0; save(); return { count: 0, error: null }; }
      save(); return { ok: true, info: ch.info };
    },
    async log(type, text, extra = {}) { if (user) await this.emit({ type, text, by: user.email, byName: user.name || '', ...extra }); },

    // الجلسات والإشعارات (نفس شكل Firebase)
    async startSession(info) { const id = 's' + Date.now(); const now = new Date().toISOString(); (db.sessions ||= []).push({ id, email: user.email, name: user.name || '', start: now, lastSeen: now, activeSec: 0, end: null, ...info }); save(); return id; },
    async beatSession(id, sec) { const x = (db.sessions || []).find(s => s.id === id); if (x) { x.lastSeen = new Date().toISOString(); x.activeSec += sec; save(); } },
    async endSession(id) { const x = (db.sessions || []).find(s => s.id === id); if (x) { x.end = x.lastSeen = new Date().toISOString(); save(); } },
    async sessions({ since, email } = {}) { return (db.sessions || []).filter(s => (!since || s.start >= since) && (!email || s.email === email)).sort((a, b) => b.start.localeCompare(a.start)); },
    watchNotifications(email, cb) {
      const send = () => cb((db.notifications || []).filter(n => n.to === email).sort((a, b) => b.at.localeCompare(a.at)));
      send(); const t = setInterval(() => { db = load(); send(); }, 4000); return () => clearInterval(t);
    },
    async readNotification(id) { const n = (db.notifications || []).find(x => x.id === id); if (n) { n.read = true; save(); } },
    async deleteNotification(id) { db.notifications = (db.notifications || []).filter(x => x.id !== id); save(); },
    async myPasskeys() { return []; },
    async deletePasskey() {},
    async enablePush() { throw new Error('الإشعارات على الموبايل مش متاحة في الوضع التجريبي.'); },
    async setDeviceMute(on) { on ? localStorage.setItem('mahal_mute', '1') : localStorage.removeItem('mahal_mute'); },
    async pushState() { return 'unconfigured'; },
    async registerPush() { return null; },
    async pushTest() { throw new Error('مش متاح في الوضع التجريبي.'); },
    async changePhone(raw) { const { phone } = await this.call('myAccount', { action: 'phoneCheck', phone: raw }); return async code => { if (code !== '123456') throw new Error('الكود غلط. راجعه وجرّب تاني.'); return (await this.call('myAccount', { action: 'phoneSave', phone })).phone; }; },
    async signOutOthers() {},
    async signInWithToken() { throw new Error('البصمة مش متاحة في الوضع التجريبي.'); },
    async signInPassword() { throw new Error('الدخول بالباسورد مش متاح في الوضع التجريبي.'); },
    async passwordLink() { throw new Error('مش متاح في الوضع التجريبي.'); },
    // الشات في التجريبي: محلي في المتصفح (من غير push)
    watchChat(id, cb) { const send = () => cb((db.chats || {})[id] || null); send(); const t = setInterval(() => { db = load(); send(); }, 3000); return () => clearInterval(t); },
    watchMyChats(email, cb) { const send = () => cb(Object.entries(db.chats || {}).filter(([, c]) => c.members?.includes(email)).map(([id, c]) => ({ id, ...c }))); send(); const t = setInterval(send, 3000); return () => clearInterval(t); },
    watchMessages(id, cb) { const send = () => cb((db.chatMsgs || {})[id] || []); send(); const t = setInterval(send, 2000); return () => clearInterval(t); },
    watchThread(id, root, cb) { const send = () => cb(((db.chatMsgs || {})[id] || []).filter(m => m.thread === root)); send(); const t = setInterval(send, 2000); return () => clearInterval(t); },
    async chatTyping(chatId, email, on) { const t = ((db.typing ||= {})[chatId] ||= {}); if (on) t[email] = Date.now(); else delete t[email]; save(); },
    watchTyping(id, cb) { const send = () => { db = load(); cb(Object.entries((db.typing || {})[id] || {}).map(([email, at]) => ({ email, at }))); }; send(); const t = setInterval(send, 1500); return () => clearInterval(t); },
    watchChatPrefs(email, cb) { const f = () => cb({ ...(db.chatPrefs?.[email] || {}) }); (this._prefCbs ||= new Set()).add(f); f(); return () => this._prefCbs.delete(f); },
    async setChatPrefs(email, patch) { const p = ((db.chatPrefs ||= {})[email] ||= {}); if (patch.reads) p.reads = { ...p.reads, ...Object.fromEntries(Object.keys(patch.reads).map(k => [k, new Date().toISOString()])) }; if (patch.muted) p.muted = patch.muted; for (const k of ['pinned', 'starred', 'unread', 'hidden', 'archived']) if (patch[k]) p[k] = patch[k]; if (patch.hideSeen != null) p.hideSeen = !!patch.hideSeen; save(); this._prefCbs?.forEach(f => f()); },
    async chatSend(id, text, title, extra = {}) {
      if (extra.fwd) { const src = ((db.chatMsgs || {})[extra.fwd.chat] || []).find(x => x.id === extra.fwd.id); if (!src || src.deleted) throw new Error('الرسالة اللي بتحوّلها اتمسحت.');
        const { fwd: _f, ...ex } = extra; text = src.sticker ? '' : (src.text || (src.task ? '📋 ' + src.task.title : '')); extra = { ...ex, fwd: true, ...(src.sticker ? { sticker: src.sticker } : {}), ...(src.file ? { file: src.file } : {}), ...(src.link ? { link: src.link } : {}), ...(src.links ? { links: src.links } : {}) }; }
      const at = new Date().toISOString(); const name = user.name || user.email;
      const list = ((db.chatMsgs ||= {})[id] ||= []); const { replyTo, taskId, taskIds, replyFrom, ...rest } = extra; if (taskIds?.length) rest.tasks = taskIds.map(x => ({ id: x }));
      if (replyFrom && !replyTo) { const q = ((db.chatMsgs || {})[replyFrom.chat] || []).find(x => x.id === replyFrom.id); if (q && !q.deleted) rest.reply = { id: q.id, name: q.name, text: q.sticker ? '🎭 ستيكر' : (q.text || '').slice(0, 120), chat: replyFrom.chat, where: String(replyFrom.where || '').slice(0, 60) }; }
      const tk = taskId && (db.tasks || []).find(x => x.id === taskId); if (tk) rest.task = { id: tk.id, title: tk.title, due: tk.due || null, assignee: tk.assignee, assigneeName: tk.assigneeName || '', by: tk.by, byName: tk.byName || '', state: tk.approvedAt ? 'approved' : tk.done ? 'done' : 'open' }; const r = replyTo && list.find(x => x.id === replyTo);
      const { thread, echo, ...rest2 } = rest; const root = thread && list.find(x => x.id === thread); const rid = root ? (root.thread || root.id) : null; const rootM = rid && list.find(x => x.id === rid);
      list.push({ id: 'm' + Date.now(), from: user.email, name, text, ...rest2, ...(rid ? { thread: rid, ...(echo ? { echo: true } : {}) } : {}), ...(r ? { reply: { id: r.id, name: r.name, text: r.sticker ? '🎭 ستيكر' : r.text.slice(0, 120) } } : {}), at });
      if (rootM) { rootM.threadN = (rootM.threadN || 0) + 1; rootM.threadAt = at; rootM.threadPeople = [...new Set([...(rootM.threadPeople || []), user.email])]; rootM.threadLast = { name, text: (text || '📎').slice(0, 120) }; if (!echo) { save(); return { id: list.at(-1).id }; } }
      if (extra.poll) list.at(-1).poll = { ...extra.poll, votes: {} };
      if (extra.sticker) text = '🎭 ستيكر'; else if (extra.poll) text = '📊 ' + extra.poll.q; else if (extra.file && !text) text = /^image\//.test(extra.file.type) ? '📷 صورة' : /^audio\//.test(extra.file.type) ? '🎤 رسالة صوتية' : '📎 ' + extra.file.name;
      const c = ((db.chats ||= {})[id] ||= {}); if (id.startsWith('dm~')) Object.assign(c, { kind: 'dm', members: id.split('~').slice(1) });
      Object.assign(c, { lastAt: at, lastText: text.slice(0, 140), lastFrom: user.email, lastName: name }); const rt = c.task && db.tasks.find(x => x.id === c.task); if (rt) { c.ping = TC.talkTo(rt, user.email); rt.talkN = (rt.talkN || 0) + 1; } if (rest.mentions?.length) c.mentionAt = { ...(c.mentionAt || {}), ...Object.fromEntries(rest.mentions.map(e => [e, at])) }; save(); return { id: list.at(-1).id };
    },
    async chatGroup({ id, name, members, meeting, at, brandId, from }) { if (from) brandId = /^bm?~/.test(from) ? from.split('~')[1] : (db.chats || {})[from]?.brandId; const id0 = id; id ||= 'g~' + Math.random().toString(36).slice(2, 12); (db.chats ||= {})[id] = { ...(db.chats[id] || {}), ...(meeting ? { meeting: true, ...(at ? { meetAt: at } : {}) } : {}), kind: 'group', name, ...(!id0 && brandId ? { brandId } : {}), members: [...new Set([user.email, ...members])], createdBy: db.chats[id]?.createdBy || user.email, lastAt: new Date().toISOString(), lastText: 'اتعمل الجروب' }; save(); return { id }; },
    async chatPeople(chat) {
      // زي canChat في السيرفر: مع id المحادثة نرجّع اللي يقدروا يشوفوها بس
      const p = String(chat || '').split('~'), c = (db.chats || {})[chat];
      const ok = m => !chat || chat === 'all' || ((p[0] === 'dm' || p[0] === 'me') ? p.slice(1).includes(m.email) : p[0] === 'g' ? !!c?.members?.includes(m.email)
        : (m.isOwner || m.isAdmin) ? true : !m.brands?.[p[1]] ? false : p[0] === 'b' ? true : !!(m.brands[p[1]].manager || m.brands[p[1]].modules?.[p[2]]));
      // مين فاتح وآخر ظهور (زي presenceOf في السيرفر)
      const pres = {}; for (const x of db.sessions || []) { const t = Date.parse(x.lastSeen || ''); if (!t) continue; const on = !x.end && Date.now() - t < 150e3, p = pres[x.email]; if (!p || t > p.t) pres[x.email] = { t, on: on || !!p?.on }; else if (on) p.on = true; }
      return db.members.filter(ok).map(m => ({ email: m.email, name: m.name || m.email, ...(pres[m.email] ? { seen: new Date(pres[m.email].t).toISOString(), on: pres[m.email].on } : {}) }));
    },
    async taskUpload(id, file, say = () => {}, slot = '') { // التجريبي: المصغّرة بس بتتحفظ
      const p = await prepTaskFile(file), t = db.tasks.find(x => x.id === id), no = TF.attachBlock(t, user?.email) || TF.fileBlock(p); if (no) throw new Error(no);
      const was = structuredClone(t), url = p.thumb ? 'data:image/jpeg;base64,' + p.thumb : 'https://example.com/'; t.files = TF.addFile(t.files, { id: crypto.randomUUID(), name: p.name, type: p.type, size: p.size, url, ...(p.w ? { w: p.w, h: p.h } : {}), ...(slot ? { slot } : {}), by: user?.email, byName: user?.name || user?.email, at: new Date().toISOString() }); t.log = TE.nextLog(t.log, was, TE.diffLog(was, t, { email: user?.email, name: user?.name || '' })); say(1); save(); return structuredClone(t.files);
    },
    async chatUpload(chatId, file) { const p = await prepChatFile(file); return { url: 'data:' + p.type + ';base64,' + p.data, name: p.name, type: p.type, size: p.size, ...(p.w ? { w: p.w, h: p.h } : {}) }; },
    async chatSeen(chatId, email) { const c = (db.chats || {})[chatId]; if (c) { (c.seen ||= {})[email] = new Date().toISOString(); save(); } },
    async chatAct(chatId, msgId, act, data = {}) {
      if (act === 'pin' || act === 'unpin') { const c = ((db.chats ||= {})[chatId] ||= {}); const m = ((db.chatMsgs || {})[chatId] || []).find(x => x.id === msgId); if (act === 'unpin' || !m) delete c.pinned; else c.pinned = { id: m.id, name: m.name, text: m.text || (m.file ? '📎 ' + m.file.name : ''), by: user.email, byName: user.name }; save(); return; }
      const m = ((db.chatMsgs || {})[chatId] || []).find(x => x.id === msgId); if (!m) return;
      if (act === 'react') { const r = (m.reactions ||= {}); const l = r[data.emoji] || []; r[data.emoji] = l.includes(user.email) ? l.filter(e => e !== user.email) : [...l, user.email]; if (!r[data.emoji].length) delete r[data.emoji]; }
      if (act === 'edit') Object.assign(m, { text: data.text, edited: new Date().toISOString() });
      if (act === 'vote' && m.poll) { const ix = (data.picks || []).map(Number).slice(0, m.poll.multi ? 10 : 1); const v = {}; m.poll.opts.forEach((_, i) => { const l = (m.poll.votes?.[i] || []).filter(e => e !== user.email); if (ix.includes(i)) l.push(user.email); if (l.length) v[i] = l; }); m.poll.votes = v; }
      if (act === 'remind') { (db.chatReminders ||= []).push({ to: user.email, chat: chatId, msg: msgId, at: data.at }); save(); return { ok: true, at: data.at }; }
      if (act === 'delete') { Object.assign(m, { deleted: true, text: '' }); delete m.sticker; delete m.reactions; }
      save();
    },
    async sendNoticeLocal({ title, body, target }) { // في التجريبي الإشعار بيوصل على طول
      const to = target.to?.length ? target.to : db.members.filter(m => target.all || m.isAdmin || m.isOwner || (target.brandId && m.brands?.[target.brandId])).map(m => m.email);
      for (const e of to) (db.notifications ||= []).push({ id: 'n' + Math.random().toString(36).slice(2), to: e, title, body, type: 'notice', read: false, at: new Date().toISOString(), from: { email: user.email, name: user.name } });
      save(); return { sent: to.length, pushed: 0 };
    },
  };
}

// ─────────────── Firebase ───────────────
// نسخة كل براند زي ما اتقرت، عشان الحفظ يكتب الفرق بس
const brandBase = new Map();
const clone = v => JSON.parse(JSON.stringify(v ?? null));
const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
function diffPaths(a, b, path, out) {
  for (const k of new Set([...Object.keys(a || {}), ...Object.keys(b || {})])) {
    const x = a?.[k], y = b?.[k], p = [...path, k];
    if (isObj(x) && isObj(y)) diffPaths(x, y, p, out);
    else if (JSON.stringify(x) !== JSON.stringify(y)) out(p, y === undefined ? undefined : clone(y));
  }
}
// رسايل أخطاء الدخول بالباسورد بالعربي
function authError(e) {
  const c = e?.code || '';
  if (/invalid-credential|wrong-password|user-not-found|invalid-login/.test(c)) return 'بيانات الدخول أو الباسورد غلط. لو أول مرة أو ناسيه، دوس «نسيت كلمة المرور».';
  if (/too-many-requests/.test(c)) return 'محاولات كتير. استنى شوية أو اعمل باسورد جديد من «نسيت كلمة المرور».';
  if (/invalid-email/.test(c)) return 'اكتب إيميل صحيح.';
  if (/user-disabled/.test(c)) return 'الحساب ده متوقف. كلّم مدير النظام.';
  if (/operation-not-allowed/.test(c)) return 'الدخول بالباسورد لسه مش متفعّل. ادخل بجوجل.';
  if (/network/.test(c)) return 'مفيش نت. جرّب تاني.';
  return e?.message || String(e);
}
function phoneError(e) {
  const c = e?.code || '';
  if (/invalid-verification-code|missing-verification-code/.test(c)) return 'الكود غلط. راجعه وجرّب تاني.';
  if (/code-expired|session-expired/.test(c)) return 'الكود انتهى. اطلب كود جديد.';
  if (/too-many-requests|quota-exceeded/.test(c)) return 'محاولات كتير. استنى شوية أو ادخل بطريقة تانية.';
  if (/error-code:-39/.test(c + e?.message)) return 'شبكة رقمك مابتستقبلش الكود دلوقتي. ادخل بكلمة مرور أو بجوجل، أو كلّم مدير النظام.';
  if (/captcha/.test(c)) return 'التحقق من المتصفح مانفعش. حدّث الصفحة وجرّب تاني.';
  if (/operation-not-allowed|billing-not-enabled/.test(c)) return 'الدخول برقم الموبايل مش متفعّل للرقم ده. كلّم مدير النظام.';
  return authError(e);
}
const tIso = v => v?.toDate?.().toISOString() || v || '';
const chatIso = c => ({ ...c, lastAt: tIso(c.lastAt), ...(c.seen ? { seen: Object.fromEntries(Object.entries(c.seen).map(([k, v]) => [k, tIso(v)])) } : {}), ...(c.pinned ? { pinned: { ...c.pinned, at: tIso(c.pinned.at) } } : {}), ...(c.mentionAt ? { mentionAt: Object.fromEntries(Object.entries(c.mentionAt).map(([k, v]) => [k, tIso(v)])) } : {}) });
// مرفق الشات: الصورة بتتصغّر (1600 بكسل، JPEG) قبل الرفع؛ الباقي زي ما هو. بيرجّع {name, type, data(base64), w, h}
export async function prepChatFile(file) {
  const b64 = buf => { let s = ''; const u = new Uint8Array(buf); for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); };
  if (/^image\/(jpeg|png|webp|heic|heif)$/.test(file.type)) {
    try {
      const bmp = await createImageBitmap(file);
      const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height)), w = Math.round(bmp.width * k), h = Math.round(bmp.height * k);
      const cv = document.createElement('canvas'); cv.width = w; cv.height = h; cv.getContext('2d').drawImage(bmp, 0, 0, w, h);
      const blob = await new Promise(r => cv.toBlob(r, 'image/jpeg', 0.82));
      if (blob && blob.size < file.size) return { name: file.name.replace(/\.\w+$/, '') + '.jpg', type: 'image/jpeg', data: b64(await blob.arrayBuffer()), size: blob.size, w, h };
      return { name: file.name, type: file.type, data: b64(await file.arrayBuffer()), size: file.size, w: bmp.width, h: bmp.height };
    } catch { /* المتصفح مش عارف يقرا الصورة: تترفع زي ما هي */ }
  }
  return { name: file.name, type: file.type || 'application/octet-stream', data: b64(await file.arrayBuffer()), size: file.size };
}
// شغل المهمة: الأصل زي ما هو (من غير ضغط)، ومعاه صورة مصغّرة للعرض
async function prepTaskFile(file) {
  const out = { name: file.name || 'ملف', type: file.type || 'application/octet-stream', size: file.size };
  if (/^image\/(jpeg|png|webp|gif|avif|heic|heif)$/.test(out.type)) try {
    const bmp = await createImageBitmap(file), k = Math.min(1, 640 / Math.max(bmp.width, bmp.height)), cv = document.createElement('canvas');
    cv.width = Math.max(1, Math.round(bmp.width * k)); cv.height = Math.max(1, Math.round(bmp.height * k));
    const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); g.drawImage(bmp, 0, 0, cv.width, cv.height);
    Object.assign(out, { w: bmp.width, h: bmp.height, thumb: cv.toDataURL('image/jpeg', 0.75).split(',')[1] }); bmp.close?.();
  } catch { /* المتصفح مش عارف يقراها: من غير مصغّرة */ }
  return out;
}
const blob64 = b => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] || ''); r.onerror = () => no(new Error('الملف مااتقراش من الجهاز.')); r.readAsDataURL(b); });
async function firebaseStore() {
  window.mahalStage = 'google'; // لرسالة «واقفة عند إيه» في index.html
  const [{ initializeApp }, authM, fs, fnM] = await Promise.all([
    import(`${FB}/firebase-app.js`), import(`${FB}/firebase-auth.js`), import(`${FB}/firebase-firestore.js`), import(`${FB}/firebase-functions.js`),
  ]);
  const app = initializeApp(FIREBASE);
  const auth = authM.getAuth(app);
  const db = fs.initializeFirestore(app, { ignoreUndefinedProperties: true }, FIRESTORE_DB);
  const ws = (...p) => [`workspaces/${WORKSPACE_ID}`, ...p].join('/');
  const all = async (path, ...q) => (await fs.getDocs(q.length ? fs.query(fs.collection(db, path), ...q) : fs.collection(db, path)))
    .docs.map(d => ({ id: d.id, ...d.data() }));

  let authAt = 0, holding = false; // وقت دخول الجهاز ده (signOutHere)
  return {
    mode: 'firebase',
    onAuth(cb) {
      return authM.onAuthStateChanged(auth, async u => {
        if (!u) return cb(null);
        // الطريقة اللي دخل بيها (google.com / password / custom = البصمة) عشان سجل الجلسات حتى لو الدخول محفوظ من قبل
        const t = await u.getIdTokenResult().catch(() => null), provider = t?.signInProvider || null;
        authAt = Date.parse(t?.authTime) || 0;
        cb({ email: (u.email || '').toLowerCase(), phone: u.phoneNumber || '', name: u.displayName, photo: u.photoURL, verified: u.emailVerified, provider });
      });
    },
    // select_account: جوجل يسأل كل مرة بأنهي حساب (عشان اللي على جهازه أكتر من حساب يقدر يبدّل)
    async signIn() { const p = new authM.GoogleAuthProvider(); p.setCustomParameters({ prompt: 'select_account' }); await authM.signInWithPopup(auth, p); },
    // الإيميل والباسورد: مفيش تسجيل جديد من هنا. الباسورد بيتعمل من لينك على الإيميل (passwordLink).
    // بدل الإيميل ينفع رقم الموبايل للعضو اللي مالوش إيميل (كلمة المرور بيعملها مدير النظام من كارته)
    async signInPassword(email, password) {
      const phone = normalizePhone(email);
      if (phone) email = (await this.call('phoneStart', { phone, mode: 'password' })).email;
      try { await authM.signInWithEmailAndPassword(auth, email.trim().toLowerCase(), password); }
      catch (e) { throw new Error(authError(e)); }
    },
    // أول مرة أو نسيت كلمة المرور: السيرفر يجهّز الحساب لو الإيميل في الفريق، وبعدين لينك تعيين الباسورد
    async passwordLink(email) {
      email = email.trim().toLowerCase();
      await this.call('passwordPrepare', { email });
      auth.languageCode = 'ar';
      try { await authM.sendPasswordResetEmail(auth, email, { url: location.origin + location.pathname }); }
      catch (e) { if (e?.code !== 'auth/user-not-found') throw new Error(authError(e)); }
    },
    // رقم الموبايل: السيرفر يتأكد إن الرقم لعضو ويربطه بحسابه، وبعدين Firebase يبعت الكود. بيرجّع دالة بتاخد الكود وتدخّل.
    async phoneCode(raw) {
      const { phone } = await this.call('phoneStart', { phone: raw });
      auth.languageCode = 'ar';
      // reCAPTCHA مخفي (شرط Firebase على الويب). صندوق جديد كل مرة عشان مايتستعملش مرتين.
      const box = document.body.appendChild(document.createElement('div'));
      const captcha = new authM.RecaptchaVerifier(auth, box, { size: 'invisible' });
      let sent;
      try { sent = await authM.signInWithPhoneNumber(auth, phone, captcha); }
      catch (e) { throw new Error(phoneError(e)); }
      finally { try { captcha.clear(); } catch { /* ماتحمّلش أصلًا */ } box.remove(); }
      return async code => { try { await sent.confirm(code); } catch (e) { throw new Error(phoneError(e)); } };
    },
    async signOut() { await authM.signOut(auth); },
    // «حسابي»: رقم موبايل جديد لنفس الحساب (من غير خروج). الكود بيتأكد من Firebase، والسيرفر بياخد الرقم من الحساب نفسه
    async changePhone(raw) {
      const { phone } = await this.call('myAccount', { action: 'phoneCheck', phone: raw });
      auth.languageCode = 'ar';
      const box = document.body.appendChild(document.createElement('div'));
      const captcha = new authM.RecaptchaVerifier(auth, box, { size: 'invisible' });
      let id, linked = false;
      try { id = await new authM.PhoneAuthProvider(auth).verifyPhoneNumber(phone, captcha); }
      catch (e) { throw new Error(phoneError(e)); }
      finally { try { captcha.clear(); } catch { /* ماتحمّلش أصلًا */ } box.remove(); }
      return async code => {
        if (!linked) try { await authM.updatePhoneNumber(auth.currentUser, authM.PhoneAuthProvider.credential(id, code)); linked = true; }
          catch (e) { throw new Error(/already-in-use|already-exists/.test(e?.code || '') ? 'الرقم ده على حساب دخول تاني. كلّم مدير النظام.' : phoneError(e)); }
        return (await this.call('myAccount', { action: 'phoneSave' })).phone;
      };
    },
    // خروج من كل الأجهزة التانية: السيرفر بيقفل كل الجلسات ويرجّع توكن يدخّل الجهاز ده لوحده
    async signOutOthers() {
      holding = true;
      try {
        const r = await this.call('myAccount', { action: 'signOutOthers', keepPush: localStorage.getItem('mahal_push_' + auth.currentUser.email.toLowerCase()) || null });
        await authM.signInWithCustomToken(auth, r.token);
        localStorage.setItem('mahal_relogin', sessionStorage.getItem('mahal_method') || 'google'); // الدخول الأصلي كان إزاي (سجل الجلسات)
        authAt = Date.parse((await auth.currentUser.getIdTokenResult()).authTime) || Date.now();
      } finally { holding = false; }
    },
    // صاحب الحساب خرّج أجهزته التانية بعد ما الجهاز ده دخل: لازم يخرج
    signOutHere(m) { return !holding && !!authAt && (m?.signOutBefore || 0) > authAt; },

    async workspace() { const s = await fs.getDoc(fs.doc(db, ws())); return s.exists() ? { id: s.id, ...s.data() } : { id: WORKSPACE_ID }; },
    // إعدادات عامة على مستوى المنصة (مدير النظام بس، حسب القواعد): بتتدمج مع الموجود
    async saveWorkspace(patch, what) { await fs.setDoc(fs.doc(db, ws()), patch, { merge: true }); this.log('workspace', what || 'عدّل إعدادات المنصة'); },
    // القواعد مابتسمحش بقراية مجموعة البراندات كلها غير للمدير/المالك (inBrand لكل براند)، فلو اتبعت العضو
    // ومش مدير: بنقرا براندات العضو واحد واحد بالـ ID. من غير ده الموظف اللي في براند واحد كان بيفضل على «بيحمّل…».
    async brands(member) {
      let list;
      if (member && !member.isAdmin && !member.isOwner) {
        const ids = Object.keys(member.brands || {});
        list = (await Promise.all(ids.map(id => fs.getDoc(fs.doc(db, ws('brands', id))).catch(() => null))))
          .filter(s => s?.exists()).map(s => ({ id: s.id, ...s.data() }));
      } else list = await all(ws('brands'));
      for (const b of list) brandBase.set(b.id, clone(b)); return list;
    },
    // الحفظ بيكتب اللي اتغير بس من ساعة ما الصفحة قرت البراند (واللي اتشال بيتشال فعلًا)، عشان صفحة مفتوحة بنسخة قديمة
    // ماتمسحش إعدادات حد تاني حفظها في نفس الوقت. البراند الجديد بيتكتب كله.
    async saveBrand(b, what) {
      const { id, ...rest } = b, ref = fs.doc(db, ws('brands', id)), base = brandBase.get(id);
      if (!base) await fs.setDoc(ref, rest);
      else {
        const { id: _, ...old } = base, pairs = [];
        diffPaths(old, rest, [], (path, v) => pairs.push(new fs.FieldPath(...path), v === undefined ? fs.deleteField() : v));
        if (pairs.length) await fs.updateDoc(ref, ...pairs);
      }
      brandBase.set(id, clone(b));
      this.log('brand', what || 'عدّل إعدادات البراند', { brandId: id });
    },
    async member(email) { const s = await fs.getDoc(fs.doc(db, ws('members', email))); return s.exists() ? { email, ...s.data() } : null; },
    // تعديل صلاحيات الشخص من الإدارة يوصل للصفحة المفتوحة على طول (من غير ما يعمل تحديث)
    watchMember(email, cb) { return fs.onSnapshot(fs.doc(db, ws('members', email)), d => cb(d.exists() ? { email, ...d.data() } : null), e => { console.warn('member', e.code); if (e.code === 'permission-denied') cb(null); }); },
    async members() { return (await all(ws('members'))).map(m => ({ email: m.id, ...m })); },
    // اللي بيغيّره الشخص بنفسه من «حسابي» بيفضل زي ما هو، حتى لو صفحة الإدارة مفتوحة بنسخة قديمة
    async saveMember(m, what) { const { email, id, ...rest } = m, cur = (await fs.getDoc(fs.doc(db, ws('members', email)))).data() || {};
      for (const k of ['photo', 'notify', 'signOutBefore']) if (k in cur) rest[k] = cur[k];
      await fs.setDoc(fs.doc(db, ws('members', email)), rest); this.log('team', what || 'عدّل صلاحيات ' + (m.name || email), { target: email }); this.call('syncShares', {}).catch(() => {}); },
    async deleteMember(email) { await fs.deleteDoc(fs.doc(db, ws('members', email))); this.log('team', 'شال ' + email + ' من الفريق', { target: email }); this.call('syncShares', {}).catch(() => {}); },
    async events({ limit = 300 } = {}) {
      return (await all(ws('events'), fs.orderBy('at', 'desc'), fs.limit(limit))).map(e => ({ ...e, at: e.at?.toDate?.().toISOString() || '' }));
    },
    async orders(brandId, { limit = 100 } = {}) {
      return (await all(ws('brands', brandId, 'orders'), fs.orderBy('createdAt', 'desc'), fs.limit(limit))).map(trueStatus);
    },
    // طلب برقمه (رقم الطلب في الشات بيفتح ملخصه)
    async orderByNumber(brandId, n) {
      return (await all(ws('brands', brandId, 'orders'), fs.where('number', '==', String(n)), fs.limit(3))).map(trueStatus);
    },
    // طلبات فترة (كل المنصات) — شرط على حقل واحد فمش محتاج فهرس مركّب، والقناة بتتفلتر في الصفحة
    async ordersSince(brandId, since) {
      return (await all(ws('brands', brandId, 'orders'), fs.where('createdAt', '>=', since), fs.orderBy('createdAt', 'desc'), fs.limit(5000))).map(trueStatus);
    },
    // بيانات الأقسام: brands/<b>/m/<module>/<collection>/<id>
    async backupStatus() { return all(ws('backup')); },
    async mdocs(brandId, mod, coll) { return all(ws('brands', brandId, 'm', mod, coll)); },
    async mdoc(brandId, mod, coll, id) { const s = await fs.getDoc(fs.doc(db, ws('brands', brandId, 'm', mod, coll, id))); return s.exists() ? { id: s.id, ...s.data() } : null; },
    // قراية بشرط واحد (لما القواعد بتسمح للشخص بجزء من المجموعة بس، زي «المتعين له»)
    async mrange(brandId, mod, coll, field, from, to) { return all(ws('brands', brandId, 'm', mod, coll), fs.where(field, '>=', from), fs.where(field, '<=', to)); },
    async mwhere(brandId, mod, coll, field, value) { return all(ws('brands', brandId, 'm', mod, coll), fs.where(field, '==', value)); },
    async setMdoc(brandId, mod, coll, id, data) { await fs.setDoc(fs.doc(db, ws('brands', brandId, 'm', mod, coll, id)), { ...data, at: new Date().toISOString(), by: auth.currentUser?.email?.toLowerCase() || null }, { merge: true }); },
    // قاعدة قسم كاملة لشاشة بتكتب استعلاماتها بنفسها (المبيعات): db = مستند القسم، فأي collection/doc جواه بيبقى تحت brands/<b>/m/<mod>/…
    moduleDb(brandId, mod) {
      const base = fs.doc(db, ws('brands', brandId, 'm', mod)), F = { ...fs, writeBatch: () => fs.writeBatch(db) };
      return { F, db: base, native: true, email: auth.currentUser?.email?.toLowerCase(), token: () => auth.currentUser.getIdToken(),
        list: (col, ...q) => all(ws('brands', brandId, 'm', mod, col), ...q),
        async one(col, id) { const s = await fs.getDoc(fs.doc(base, col, String(id))); return s.exists() ? { id: s.id, ...s.data() } : null; } };
    },
    async tasks(email) { return all(ws('tasks'), fs.where('assignee', '==', email), fs.where('done', '==', false)); },
    // كل المهام اللي نزلت أو اتقفلت آخر n يوم (مدير النظام بس بيقراها مباشرة؛ الباقي من teamTask flow)
    async recentTasks(n = 14) { const since = new Date(Date.now() - n * 864e5), [a, d] = await Promise.all([all(ws('tasks'), fs.where('at', '>=', since)), all(ws('tasks'), fs.where('doneAt', '>=', since))]); return [...new Map([...a, ...d].map(t => [t.id, t])).values()]; },
    async doneTasks(email) { return all(ws('tasks'), fs.where('assignee', '==', email), fs.where('done', '==', true)); },
    // «قايمة النهارده» (core/todo-model.js): todos/<إيميل> = بنوده الشخصية (هو بس)، todoDays/<إيميل~براند~يوم> = علامات البنود الثابتة (والمدير بيقراها)
    // التودو المشترك: لحظي لأعضاء القايمة. cb(null) = القواعد لسه مانزلتش
    watchShared(email, cb) { return fs.onSnapshot(fs.query(fs.collection(db, ws('sharedTodos')), fs.where('members', 'array-contains', email)), s => cb(s.docs.map(d => ({ id: d.id, ...d.data() }))), e => { console.warn('shared todos', e.code); cb(null); }); },
    async todoOwn(email) { const s = await fs.getDoc(fs.doc(db, ws('todos', email))); return s.exists() ? s.data().own || {} : {}; },
    async setTodoOwn(email, patch) { await fs.setDoc(fs.doc(db, ws('todos', email)), { own: Object.fromEntries(Object.entries(patch).map(([k, v]) => [k, v || fs.deleteField()])) }, { merge: true }); },
    async todoDay(email, brandId, day) { const s = await fs.getDoc(fs.doc(db, ws('todoDays', `${email}~${brandId}~${day}`))); return s.exists() ? s.data() : null; },
    async todoTeam(brandId, day) { return all(ws('todoDays'), fs.where('brandId', '==', brandId), fs.where('day', '==', day)); },
    async markTodo({ email, name, brandId, day, total }, patch) {
      await fs.setDoc(fs.doc(db, ws('todoDays', `${email}~${brandId}~${day}`)), { email, name: name || '', brandId, day, total,
        marks: Object.fromEntries(Object.entries(patch).map(([k, v]) => [k, v || fs.deleteField()])), at: fs.serverTimestamp() }, { merge: true });
    },
    // المساعد الذكي: محادثات الشخص (السيرفر بيكتبها، والقواعد بتقصر القراية على صاحبها)
    async aiChats(email) {
      const iso = d => d?.toDate?.().toISOString() || '';
      // الأحدث الأول (محتاج فهرس by+updated في firestore.indexes.json)، ولو الفهرس لسه ماتنشرش نرجع للطريقة القديمة
      const list = await all(ws('aiChats'), fs.where('by', '==', email), fs.orderBy('updated', 'desc'), fs.limit(100))
        .catch(() => all(ws('aiChats'), fs.where('by', '==', email), fs.limit(100)));
      return list
        .map(c => ({ id: c.id, title: c.title, updated: iso(c.updated) || iso(c.at) })).sort((a, b) => b.updated.localeCompare(a.updated));
    },
    async aiChat(id) { const s = await fs.getDoc(fs.doc(db, ws('aiChats', id))); return s.exists() ? { id, ...s.data() } : null; },
    async deleteAiChat(id) { await fs.deleteDoc(fs.doc(db, ws('aiChats', id))); },
    async emit(event) { await fs.addDoc(fs.collection(db, ws('events')), { ...event, at: fs.serverTimestamp() }); },
    // دوال السيرفر (الربط بالمنصات وغيره)
    async call(name, data) {
      // المتصفح بيستنى لحد مهلة الدالة نفسها على السيرفر (لحد 9 دقايق): السحب من أمازون ونون بياخد دقيقتين (الافتراضي 70 ثانية بس)
      try { return (await fnM.httpsCallable(fnM.getFunctions(app, 'europe-west1'), name, { timeout: 540e3 })(data)).data; }
      catch (e) { throw Object.assign(new Error(callError(e)), { code: e?.code }); }
    },
    // سجل النشاط: مين عمل إيه وإمتى. المدير بس اللي يقرأه (firestore.rules).
    async log(type, text, extra = {}) {
      const u = auth.currentUser; if (!u) return;
      try { await this.emit({ type, text, by: u.email.toLowerCase(), byName: u.displayName || '', ...extra }); } catch (e) { console.warn('log', e); }
    },

    // ── الجلسات: مين دخل وإمتى وقعد قد إيه (المديرين بيقروا) ──
    async startSession(info) {
      const u = auth.currentUser;
      const r = await fs.addDoc(fs.collection(db, ws('sessions')), { email: u.email.toLowerCase(), name: u.displayName || '', start: fs.serverTimestamp(), lastSeen: fs.serverTimestamp(), activeSec: 0, end: null, ...info });
      return r.id;
    },
    async beatSession(id, sec) { await fs.updateDoc(fs.doc(db, ws('sessions', id)), { lastSeen: fs.serverTimestamp(), activeSec: fs.increment(Math.min(sec, 180)) }); },
    async endSession(id) { await fs.updateDoc(fs.doc(db, ws('sessions', id)), { end: fs.serverTimestamp(), lastSeen: fs.serverTimestamp() }); },
    async sessions({ since, email } = {}) {
      const iso = d => d?.toDate?.().toISOString() || null;
      const q = email ? [fs.where('email', '==', email), fs.limit(200)] : [fs.where('start', '>=', new Date(since || 0)), fs.orderBy('start', 'desc'), fs.limit(5000)];
      return (await all(ws('sessions'), ...q)).map(s => ({ ...s, start: iso(s.start) || '', lastSeen: iso(s.lastSeen) || iso(s.start) || '', end: iso(s.end) }))
        .filter(s => !since || s.start >= since).sort((a, b) => b.start.localeCompare(a.start));
    },

    // ── الإشعارات ──
    // آخر 150 إشعار بالترتيب (محتاج فهرس to+at في firestore.indexes.json). من غير orderBy كان Firestore بيرجّع 150 بترتيب
    // الـ ID العشوائي، فبعد 150 إشعار الجديد ممكن مايظهرش. لو الفهرس لسه ماتنشرش: نرجع للطريقة القديمة لحد ما يتنشر.
    watchNotifications(email, cb) {
      const col = fs.collection(db, ws('notifications'));
      const map = s => cb(s.docs.map(d => ({ id: d.id, ...d.data(), at: d.data().at?.toDate?.().toISOString() || '' })).sort((a, b) => b.at.localeCompare(a.at)));
      let un = fs.onSnapshot(fs.query(col, fs.where('to', '==', email), fs.orderBy('at', 'desc'), fs.limit(150)), map, e => {
        console.warn('notifications', e);
        if (e.code === 'failed-precondition') un = fs.onSnapshot(fs.query(col, fs.where('to', '==', email), fs.limit(150)), map, e2 => console.warn('notifications', e2));
      });
      return () => un();
    },
    async readNotification(id) { await fs.updateDoc(fs.doc(db, ws('notifications', id)), { read: true, readAt: fs.serverTimestamp() }); },
    async deleteNotification(id) { await fs.deleteDoc(fs.doc(db, ws('notifications', id))); },
    // push على الموبايل/الكمبيوتر: محتاج مفتاح VAPID في config.js (من Firebase ← Cloud Messaging ← Web Push certificates)
    // الآيفون: لازم التطبيق يكون متضاف للشاشة الرئيسية ومتفتح منها (iOS 16.4+)، غير كده Safari مابيدعمش الإشعارات.
    pushState() { return Promise.resolve(pushStateNow(auth.currentUser?.email)); },
    async enablePush() {
      const st = pushStateNow(auth.currentUser?.email);
      if (st === 'unsupported') throw new Error(iosNotInstalled() ? 'على الآيفون: نزّل التطبيق على الشاشة الرئيسية الأول (زرار المشاركة ⬆️ ← «إضافة إلى الصفحة الرئيسية») وافتحه من الأيقونة، وبعدين فعّل من هناك.' : 'المتصفح ده مش بيدعم الإشعارات. جرّب Chrome أو Safari جديد.');
      if (st === 'unconfigured') throw new Error('إشعارات الموبايل لسه مااتفعلتش من الإدارة.');
      // طلب الإذن لازم يبقى أول حاجة بعد الضغطة (Safari بيرفض لو اتأخر)
      if (await Notification.requestPermission() !== 'granted') throw new Error('الإشعارات مقفولة للموقع ده. افتحها من إعدادات المتصفح (أو إعدادات الموبايل ← الإشعارات) وجرّب تاني.');
      localStorage.removeItem('mahal_push_off_' + auth.currentUser.email.toLowerCase());
      const token = await this.registerPush(true);
      if (!token) throw new Error('مقدرتش أسجّل الجهاز. اقفل التطبيق وافتحه وجرّب تاني.');
      return token;
    },
    // بيتنادى كل ما التطبيق يتفتح: توكن FCM بيتغيّر مع الوقت، فلو الإذن موجود بنجدده من غير ما نسأل تاني.
    async registerPush(force = false) {
      if (deviceMuted() && !force) return null;
      if (pushStateNow(auth.currentUser?.email) !== 'on' && !force) return null;
      if (Notification.permission !== 'granted') return null;
      const msgM = await import(`${FB}/firebase-messaging.js`);
      if (!(await msgM.isSupported().catch(() => true))) return null;
      const token = await msgM.getToken(msgM.getMessaging(app), { vapidKey: PUSH_VAPID_KEY, serviceWorkerRegistration: await navigator.serviceWorker.ready });
      if (!token) return null;
      const email = auth.currentUser.email.toLowerCase();
      const key = 'mahal_push_' + email, old = localStorage.getItem(key);
      if (old && old !== token) await fs.deleteDoc(fs.doc(db, ws('pushTokens', old))).catch(() => {});
      await fs.setDoc(fs.doc(db, ws('pushTokens', token)), { email, at: fs.serverTimestamp(), device: deviceName(), standalone: isStandalone() });
      localStorage.setItem(key, token);
      return token;
    },
    // تجربة: السيرفر يبعتلي إشعار ويرجّع اتبعت لكام جهاز، وسبب الفشل لو فيه
    async pushTest() { return this.call('pushTest', {}); },
    async setDeviceMute(on) {
      const email = auth.currentUser.email.toLowerCase(), key = 'mahal_push_' + email;
      if (!on) { localStorage.removeItem('mahal_mute'); if (window.Notification?.permission === 'granted') await this.registerPush(true); return; }
      localStorage.setItem('mahal_mute', '1');
      const t = localStorage.getItem(key); localStorage.removeItem(key);
      if (t) await fs.deleteDoc(fs.doc(db, ws('pushTokens', t))).catch(() => {});
      const msgM = await import(`${FB}/firebase-messaging.js`).catch(() => null);
      await msgM?.deleteToken(msgM.getMessaging(app)).catch(() => {});
    },
    async disablePush() {
      const email = auth.currentUser.email.toLowerCase();
      const t = localStorage.getItem('mahal_push_' + email); localStorage.removeItem('mahal_push_' + email);
      localStorage.setItem('mahal_push_off_' + email, '1');
      if (t) await fs.deleteDoc(fs.doc(db, ws('pushTokens', t))).catch(() => {});
      const msgM = await import(`${FB}/firebase-messaging.js`).catch(() => null);
      await msgM?.deleteToken(msgM.getMessaging(app)).catch(() => {});
    },

    // ── الشات الداخلي ── القراية لحظية من Firestore، والإرسال عن طريق السيرفر (chatSend) عشان الـ push
    watchChat(id, cb) {
      return fs.onSnapshot(fs.doc(db, ws('chats', id)), d => cb(d.exists() ? chatIso({ id, ...d.data() }) : null), () => cb(null));
    },
    watchMyChats(email, cb) {
      return fs.onSnapshot(fs.query(fs.collection(db, ws('chats')), fs.where('members', 'array-contains', email)),
        s => cb(s.docs.map(d => chatIso({ id: d.id, ...d.data() }))), e => console.warn('chats', e));
    },
    watchMessages(id, cb) {
      return fs.onSnapshot(fs.query(fs.collection(db, ws('chats', id, 'messages')), fs.orderBy('at', 'desc'), fs.limit(150)),
        s => cb(s.docs.map(d => ({ id: d.id, ...d.data(), at: d.data().at?.toDate?.().toISOString() || '', edited: !!d.data().edited })).reverse()), e => { console.warn('messages', e); cb([]); });
    },
    // ردود خيط واحد (من غير orderBy عشان مايحتاجش index مركّب؛ الترتيب هنا)
    watchThread(id, root, cb) {
      return fs.onSnapshot(fs.query(fs.collection(db, ws('chats', id, 'messages')), fs.where('thread', '==', root), fs.limit(300)),
        s => cb(s.docs.map(d => ({ id: d.id, ...d.data(), at: d.data().at?.toDate?.().toISOString() || '', edited: !!d.data().edited })).sort((a, b) => a.at < b.at ? -1 : 1)), e => { console.warn('thread', e); cb([]); });
    },
    // «بيكتب…»: علامة بوقت السيرفر تحت المحادثة، بتتشال لما تبعت أو تمسح الكلام
    async chatTyping(chatId, email, on) {
      const ref = fs.doc(db, ws('chats', chatId, 'typing', email));
      return on ? fs.setDoc(ref, { at: fs.serverTimestamp() }) : fs.deleteDoc(ref);
    },
    watchTyping(id, cb) {
      return fs.onSnapshot(fs.collection(db, ws('chats', id, 'typing')), s => cb(s.docs.map(d => ({ email: d.id, at: d.data({ serverTimestamps: 'estimate' }).at?.toDate?.().getTime() || Date.now() }))), () => cb([]));
    },
    watchChatPrefs(email, cb) {
      return fs.onSnapshot(fs.doc(db, ws('chatPrefs', email)), d => {
        // كل الإعدادات (كانت بترجّع الكتم والقراية بس، فالتثبيت والنجمة والأرشيف والمخفي ماكانوش بيظهروا على الموقع الحقيقي)
        const x = d.data() || {}; cb({ ...x, muted: x.muted || [], reads: Object.fromEntries(Object.entries(x.reads || {}).map(([k, v]) => [k, v?.toDate?.().toISOString() || v])) });
      }, () => cb({}));
    },
    // reads: { [chatId]: true } = اتقرت دلوقتي
    async setChatPrefs(email, { reads, muted, pinned, starred, unread, hidden, archived, hideSeen }) {
      const data = {};
      if (hideSeen != null) data.hideSeen = !!hideSeen;
      if (reads) data.reads = Object.fromEntries(Object.keys(reads).map(k => [k, fs.serverTimestamp()]));
      if (muted) data.muted = muted;
      // زي واتساب: محادثات متثبتة فوق، رسايل مميزة ⭐، «علّمها مش مقروءة»، و«امسح عندي» (كله على حسابك انت بس)
      if (pinned) data.pinned = pinned.slice(0, 10);
      if (starred) data.starred = starred.slice(-200);
      if (unread) data.unread = unread.slice(0, 50);
      if (archived) data.archived = archived.slice(0, 100);
      if (hidden) data.hidden = Object.fromEntries(Object.entries(hidden).map(([k, v]) => [k, v.slice(-300)]));
      await fs.setDoc(fs.doc(db, ws('chatPrefs', email)), data, { merge: true });
    },
    async chatSend(chatId, text, title, extra = {}) { return this.call('chatSend', { chatId, text, title, ...extra }); },
    async chatGroup(data) { return this.call('chatGroup', data); },
    async chatPeople(chat) { return this.call('chatPeople', chat ? { chat } : {}); },
    async chatAct(chatId, msgId, act, data = {}) { return this.call('chatAct', { chatId, msgId, act, ...data }); },
    async chatUpload(chatId, file) {
      const p = await prepChatFile(file);
      if (p.size > 10 * 1024 * 1024) throw new Error('الملف لازم يكون أقل من 10 ميجا.');
      const r = await this.call('chatUpload', { chatId, name: p.name, type: p.type, data: p.data });
      return { ...r, ...(p.w ? { w: p.w, h: p.h } : {}) };
    },
    // ملف على كارت المهمة، حتة حتة (say = النسبة). بيرجّع ملفات المهمة كلها
    async taskUpload(id, file, say = () => {}, slot = '') {
      const p = await prepTaskFile(file), n = TF.partsOf(file.size), up = crypto.randomUUID(); let r;
      for (let i = 0; i < n; i++) {
        const data = await blob64(file.slice(i * TF.PART, (i + 1) * TF.PART)), last = i === n - 1;
        const body = { action: 'part', id, up, i, n, name: p.name, type: p.type, size: p.size, data, ...(last ? { thumb: p.thumb, w: p.w, h: p.h, slot } : {}) };
        // الحتة اللي النت قطع فيها بتتعاد (الأخيرة لأ: ممكن تكون اتسجلت)
        for (let k = 0; ; k++) try { r = await this.call('taskFile', body); break; } catch (e) { if (last || k >= 2) throw e; await new Promise(z => setTimeout(z, 1500)); }
        say((i + 1) / n);
      }
      return r.files;
    },
    // ✓✓ ومين شاف: وقت قرايتي على مستند المحادثة (أي محادثة)
    async chatSeen(chatId, email) {
      await fs.updateDoc(fs.doc(db, ws('chats', chatId)), new fs.FieldPath('seen', email), fs.serverTimestamp());
    },

    // ── البصمة ──
    async myPasskeys(email) { return (await all(ws('passkeys'), fs.where('email', '==', email))).map(p => ({ ...p, createdAt: p.createdAt?.toDate?.().toISOString() || '', lastUsed: p.lastUsed?.toDate?.().toISOString() || '' })); },
    async deletePasskey(id) { await fs.deleteDoc(fs.doc(db, ws('passkeys', id))); },
    async signInWithToken(token) { await authM.signInWithCustomToken(auth, token); },
  };
}

// ?demo في اللينك يفتح الوضع التجريبي حتى لو Firebase متوصل (للتجربة والعرض).
const DEMO = new URLSearchParams(location.search).has('demo');
export const store = FIREBASE && !DEMO ? await firebaseStore() : demoStore();

// ─────────── رحلة المنتج في الوضع التجريبي ───────────
// المخزون في التجريبي: نفس منطق السيرفر (stock-model.js) على المنصة الوهمية
async function demoStock(getDb, user, a, save) {
  const S = await import('../../functions/src/stock-model.js'), db = getDb(); // بعد التحميل: الشات بيبدّل نسخة db كل كام ثانية
  const brand = db.brands.find(b => b.id === a.brandId), M = (db.m ||= {})[a.brandId] ||= {}, PR = M.products ||= {}, settings = PR.config?.settings || {};
  const items = Object.entries(PR.items || {}).map(([id, x]) => ({ id, ...x })), remotes = Object.values(PR.remote || {});
  if (a.action === 'moves') return { moves: Object.values(M.stock?.moves || {}).reverse() };
  if (a.action?.startsWith('idea')) {
    const me = db.members.find(m => m.email === user?.email) || {}, role = me.isAdmin || me.isOwner || me.brands?.[a.brandId]?.manager ? 'manager' : me.brands?.[a.brandId]?.modules?.stock, I = (M.stock ||= {}).ideas ||= {}, now = new Date().toISOString();
    if (a.action === 'ideas') return { ideas: S.ideaRows(Object.entries(I).map(([id, x]) => ({ id, ...x })), role, me.email) };
    if (a.action === 'ideaNew') { const x = S.cleanIdea(a), id = 'i' + Date.now(); I[id] = { ...x, image: x.image || null, by: me.email, byName: me.name, at: now, status: 'new' }; save(); return { ok: true, id }; }
    const x = I[a.id]; if (!x || x.status !== 'new') throw new Error('الاقتراح ده اتاخد فيه قرار قبل كده.');
    if (!a.ok) { Object.assign(x, { status: 'rejected', reason: a.reason || '', decidedByName: me.name }); save(); return { ok: true }; }
    const J = await import('../modules/products/journey.js'), R = PR.requests ||= {}, code = J.nextReqCode(Object.keys(R));
    R[code] = { code, ...S.ideaRequest(x), category: null, image: x.image, idea: { id: a.id, by: x.by, byName: x.byName, price: x.price }, createdAt: now, createdBy: me.email, createdByName: me.name, steps: {}, data: {}, lines: [], closed: false };
    Object.assign(x, { status: 'approved', reqCode: code, decidedByName: me.name }); save(); return { ok: true, code };
  }
  if (a.action?.startsWith('price')) {
    const me = db.members.find(m => m.email === user?.email) || {}, role = me.isAdmin || me.isOwner || me.brands?.[a.brandId]?.manager ? 'manager' : me.brands?.[a.brandId]?.modules?.stock, L = (M.stock ||= {}).prices ||= {}, now = new Date().toISOString();
    if (a.action === 'prices') return { prices: S.priceRows(Object.entries(L).map(([id, x]) => ({ id, ...x })), role, me.email) };
    const home = S.homeChannel(brand, settings), rem = ref => remotes.find(x => x.channel === home && x.ref === ref);
    if (a.action === 'priceNew') {
      const to = S.cleanPrice(a), r = rem(a.ref), from = { price: r.price ?? null, sale: r.salePrice ?? null };
      if (r.variants?.length) throw new Error('المنتج ده ليه مقاسات، وسعر كل مقاس بيتعدّل من لوحة المتجر.');
      if (S.samePrice(from, to)) throw new Error('ده نفس السعر الحالي.');
      if (Object.values(L).some(x => x.ref === a.ref && x.status === 'new')) throw new Error('فيه طلب تعديل سعر للمنتج ده مستني الاعتماد.');
      const id = 'p' + Date.now(); L[id] = { ref: a.ref, name: r.name, image: r.images?.[0] || null, from, to: { price: to.price, sale: to.sale }, notes: to.notes, by: me.email, byName: me.name, at: now, status: 'new' }; save(); return { ok: true, id };
    }
    const x = L[a.id]; if (!x || x.status !== 'new') throw new Error('الطلب ده اتاخد فيه قرار قبل كده.');
    if (a.ok) { const r = rem(x.ref); r.price = x.to.price; r.salePrice = x.to.sale ?? null; }
    Object.assign(x, a.ok ? { status: 'approved', decidedByName: me.name } : { status: 'rejected', reason: a.reason || '', decidedByName: me.name }); save(); return { ok: true };
  }
  const view = ((M.stock ||= {}).config ||= {}).view ||= {};
  if (a.action === 'homeCat') { view.homeCat = a.cat || null; save(); return { ok: true, homeCat: view.homeCat }; }
  if (a.action !== 'change') return { ...S.deskRows({ brand, settings, items, remotes, tree: PR.config?.cats_salla?.list || [] }), homeCat: view.homeCat || null, at: new Date().toISOString() };
  const home = S.homeChannel(brand, settings), r = remotes.find(x => x.channel === home && x.ref === a.ref), v = a.vid ? r.variants.find(x => x.id === a.vid) : null, x = v || r, it = S.findItem(items, r, home, v);
  const from = x.qty ?? null, state = a.mode === 'back' ? 'sale' : a.mode === 'out' && !v && (from == null || r.variants?.length) ? 'out' : null, to = state === 'sale' ? from : a.mode === 'open' ? null : S.nextQty(from, a);
  if (state) r.status = state === 'out' ? 'out' : 'live';
  else { x.qty = to; if (!v) r.status = to == null || to > 0 ? 'live' : 'out'; if (it) PR.items[it.id].qty = to; }
  const others = S.otherChannels(brand, settings).flatMap(t => { const o = S.onChannel(it, x.sku, remotes.filter(y => y.channel === t), t); if (!o || state === 'sale' || a.mode === 'open') return []; o.qty = to; o.status = to > 0 ? 'live' : 'out'; return [{ type: t, ok: true, qty: to }]; });
  ((M.stock ||= {}).moves ||= {})['m' + Date.now()] = { at: new Date().toISOString(), byName: user?.name, name: r.name + (v ? ` (${v.name})` : ''), act: a.mode, from, to, state, others };
  save(); return { from, to, state, others };
}
async function demoJourney(db, user, a, save) {
  const J = await import('../modules/products/journey.js');
  const M = ((db.m ||= {})[a.brandId] ||= {}).products ||= {};
  for (const c of ['items', 'requests', 'costs', 'config']) M[c] ||= {};
  const me = db.members.find(m => m.email === user?.email) || {};
  const who = { email: user?.email, name: me.name || user?.email, isMgr: !!(me.isAdmin || me.isOwner || me.brands?.[a.brandId]?.modules?.products === 'manager') };
  const cfg = J.normalize(M.config.journey || {});
  const now = new Date().toISOString();
  const put = (coll, id, patch) => { M[coll][id] = { ...J.applyPatch(M[coll][id] || {}, patch), at: now, by: who.email }; save(); };
  if (a.act === 'step') {
    const coll = a.kind === 'item' ? 'items' : 'requests';
    const cur = M[coll][a.id] || null;
    const r = J.act(cfg, who, a, cur, { req: a.kind === 'item' && cur?.journey?.req ? M.requests?.[cur.journey.req] || null : null });
    put(coll, a.id, r.patch);
    return { ok: true, where: J.whereIs(cfg, M[coll][a.id]).label, status: M[coll][a.id].status || null };
  }
  if (a.act === 'reqNew') { const code = J.nextReqCode(Object.keys(M.requests)); M.requests[code] = { code, name: a.name, category: a.category || null, notes: a.notes || null, createdAt: now, createdBy: who.email, createdByName: who.name, steps: {}, data: {}, lines: [], closed: false }; save(); return { ok: true, code }; }
  if (a.act === 'reqClose') { put('requests', a.id, { closed: !a.open }); return { ok: true }; }
  if (a.act === 'costs') return { lines: M.costs['req__' + a.id]?.lines || {} };
  if (a.act === 'line' || a.act === 'lineDel') {
    const q = M.requests[a.id]; const lines = [...(q.lines || [])];
    if (a.act === 'lineDel') { put('requests', a.id, { lines: lines.filter(l => l.id !== a.lineId) }); return { ok: true }; }
    const L = a.line; const i = lines.findIndex(l => l.id === L.id);
    const row = { id: L.id || 'L' + Date.now().toString(36), name: L.name || '', size: L.size || null, price: L.price === '' || L.price == null ? null : +L.price, salePrice: L.salePrice === '' || L.salePrice == null ? null : +L.salePrice, notes: L.notes || null, category: L.category || null, weight: L.weight ? +L.weight : null, props: J.lineProps(cfg, L.category || q.category, L.props), sizeOf: L.sizeOf || null, ownKw: L.ownKw === true };
    if (i >= 0) lines[i] = { ...lines[i], ...row }; else lines.push(row);
    put('requests', a.id, { lines });
    if ('cost' in L) { M.costs['req__' + a.id] = { lines: { ...(M.costs['req__' + a.id]?.lines || {}), [row.id]: L.cost === '' || L.cost == null ? null : +L.cost } }; save(); }
    return { ok: true, line: row };
  }
  if (a.act === 'start') {
    const q = M.requests[a.id]; const lines = [...q.lines]; const i = lines.findIndex(l => l.id === a.lineId);
    const { sku, item } = J.startProduct(cfg, q, lines[i], { skus: Object.values(M.items).map(x => x.sku), cost: M.costs['req__' + a.id]?.lines?.[a.lineId] ?? null, by: who.email });
    const id = sku.replace(/[\/\s#?]+/g, '_');
    M.items[id] = { ...item, at: now, by: who.email }; M.costs[id] = { cost: M.costs['req__' + a.id]?.lines?.[a.lineId] ?? null, sku };
    lines[i] = { ...lines[i], sku, itemId: id }; put('requests', a.id, { lines });
    return { ok: true, sku, id };
  }
  if (a.act === 'direct') {
    const L = a.line || {}, code = J.nextReqCode(Object.keys(M.requests)), n = v => v === '' || v == null ? null : +v;
    const line = { id: 'L' + Date.now().toString(36), name: L.name || '', category: L.category || null, size: L.size || null, price: n(L.price), salePrice: n(L.salePrice), weight: n(L.weight), notes: L.notes || null, props: J.lineProps(cfg, L.category, L.props) };
    const { sku, item } = J.startProduct(cfg, { code, category: L.category }, line, { skus: Object.values(M.items).map(x => x.sku), cost: n(L.cost), by: who.email });
    const id = sku.replace(/[\/\s#?]+/g, '_');
    M.items[id] = { ...item, at: now, by: who.email }; M.costs[id] = { cost: n(L.cost), sku }; M.costs['req__' + code] = { lines: { [line.id]: n(L.cost) } };
    M.requests[code] = J.directRequest(cfg, { code, name: line.name, category: L.category, notes: line.notes, line: { ...line, sku, itemId: id } }, who);
    save(); return { ok: true, sku, id, code };
  }
  if (a.act === 'update') {
    const P = await import('../modules/products/model.js'), cur = M.items[a.id], r = J.startUpdate(cfg, cur, a, who), pc = P.pinSrc(cur), patch = { ...r.patch, ...(pc ? { perChannel: pc } : {}) };
    if (r.needReq) { const code = J.nextReqCode(Object.keys(M.requests)); M.requests[code] = J.directRequest(cfg, { code, name: cur.name, category: cur.category, kind: 'update', line: { id: 'L1', name: cur.name, sku: cur.sku, itemId: a.id } }, who); patch.journey = { ...patch.journey, req: code }; }
    put('items', a.id, patch);
    if ('cost' in a) { M.costs[a.id] = { cost: +a.cost, sku: cur.sku }; save(); }
    return { ok: true, steps: r.steps, sku: cur.sku };
  }
  if (a.act === 'kwAsk') { const P = a.ids.map(id => [id, a.cancel ? J.cancelKeywords(cfg, M.items[id], who) : J.askKeywords(cfg, M.items[id], who, a.note)]); for (const [id, r] of P) put('items', id, r.patch); return { ok: true, n: P.length }; }
  if (a.act === 'launch') { put('items', a.id, { 'journey.pending': false, 'journey.startedAt': now }); return { ok: true }; }
  if (a.act === 'team') return { seen: Object.fromEntries((db.sessions || []).map(x => [x.email, x.lastSeen])) };
  if (a.act === 'files') { const files = Object.fromEntries(J.driveFilesDue(M.items[a.id]).map(f => [f.key, 'https://docs.google.com/'])); put('items', a.id, Object.fromEntries(Object.entries(files).map(([k, u]) => ['journey.files.' + k, u]))); return { ok: true, files }; }
  throw new Error('الخطوة دي مش مفهومة.');
}
