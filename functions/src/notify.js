// الإشعارات: كل إشعار بيتكتب في notifications (الجرس جوه المنصة) وبيتبعت push للموبايلات المسجلة.
// أي دالة سيرفر تقدر تستخدم notifyUsers(db, WS)(emails, { type, title, body, link, brandId }).
import { getMessaging } from 'firebase-admin/messaging';
import { memberLang } from './lang.js';
import { toDialect } from './dialect-text.js';
import { loadDialect } from './lines.js';
import { pushAllowed } from './account-model.js';

const clip = (s, n) => String(s ?? '').slice(0, n);
// لو الإشعار مالوش لينك: الضغط عليه يودّي لمكان مفيد حسب نوعه
export const DEFAULT_LINK = { task: '#/all/mytasks', chat: '#/all/chat', security: '#/all/me' };
export const linkFor = p => clip(p.link, 300) || DEFAULT_LINK[p.type] || '#/all/notifications';

// الإشعار على الموبايل بلغة اللي هيستلمه (جوه المنصة الواجهة هي اللي بتحوّل). كلام الشات اللي كتبه شخص بيفضل زي ما هو،
// ورنة المكالمة بتتبعت بنصها الأصلي لأن sw.js بيتعرّف عليها منه وبيكتبها هو باللغة.
const ready = {}; // ملف كل لغة كبير، بيتحمّل أول ما حد لغته كده يجيله إشعار
export const needLang = async l => { if (l && l !== 'eg' && !ready[l]) ready[l] = l === 'en' ? (await import('./english.js')).toEnglish : await loadDialect(l); };
export function pushText(n, tag, lang) {
  const conv = t => ready[lang] ? ready[lang](t) : lang === 'en' ? t : toDialect(t, lang);
  if (lang === 'eg' || String(n.body || '').startsWith('📞 مكالمة') && String(tag || '').startsWith('mention-')) return { title: n.title, body: n.body };
  const chat = n.type === 'chat';
  return { title: chat && /^(💬|⏰)/.test(n.title) ? n.title : conv(n.title), body: chat ? n.body : conv(n.body) };
}
let people = { at: 0, map: {} }; // لغة كل عضو واختياره للإشعارات («حسابي»): بيتقروا مرة كل 5 دقايق
async function peopleOf(db, WS) {
  if (Date.now() - people.at < 3e5) return people.map;
  const [ms, bs] = await Promise.all([db.collection(`${WS}/members`).get(), db.collection(`${WS}/brands`).get()]);
  const brands = bs.docs.map(d => ({ id: d.id, ...d.data() }));
  people = { at: Date.now(), map: Object.fromEntries(ms.docs.map(d => [String(d.data().email || d.id).toLowerCase(), { lang: memberLang(d.data(), brands), notify: d.data().notify || null }])) };
  return people.map;
}

export function makeNotifier(db, WS) {
  return async function notifyUsers(emails, p = {}, from = null) {
    const to = [...new Set((emails || []).map(e => String(e).toLowerCase()).filter(Boolean))];
    if (!to.length) return { sent: 0, pushed: 0, devices: 0, errors: [] };
    const n = { type: clip(p.type || 'info', 30), title: clip(p.title, 120), body: clip(p.body, p.long ? 2000 : 600), link: linkFor(p), brandId: p.brandId || null, from, read: false, at: new Date() };
    // key: الإشعار عن حاجة لسه مفتوحة (سؤال، تصعيد، مهمة…). نفس المفتاح = إشعار واحد بيتحدّث بدل ما يتكرر،
    // ولما الحاجة تتحل makeClearer(db, WS)(key) بتشيله من الجرس لوحده.
    if (p.key) n.key = clip(p.key, 150);
    // url: رابط برّه المنصة (زي الطلب على لوحة أمازون)، بيظهر زرار «↗» جنب الإشعار
    if (/^https:\/\/[^\s]+$/.test(p.url || '')) n.url = clip(p.url, 400);
    // pushOnly: على الموبايل بس من غير ما يتسجل في الجرس (زي رسايل الشات، ليها عدّاد لوحدها)
    if (!p.pushOnly) {
      if (n.key) await makeClearer(db, WS)(n.key, { to });
      const batch = db.batch();
      for (const e of to) batch.set(db.collection(`${WS}/notifications`).doc(), { ...n, to: e });
      await batch.commit();
    }

    // push: كل موبايل/متصفح فعّل الإشعارات عنده توكن في pushTokens
    const tokens = [];
    for (let i = 0; i < to.length; i += 30) {
      const s = await db.collection(`${WS}/pushTokens`).where('email', 'in', to.slice(i, i + 30)).get();
      s.docs.forEach(d => tokens.push({ id: d.id, email: String(d.data().email || '').toLowerCase() }));
    }
    // اللي قفل النوع ده: الإشعار بيفضل في الجرس بس
    const who = tokens.length ? await peopleOf(db, WS).catch(() => ({})) : {}, byLang = {};
    for (const t of tokens) if (pushAllowed(who[t.email]?.notify, p)) (byLang[who[t.email]?.lang || 'eg'] ||= []).push(t.id);
    let pushed = 0; const errors = [];
    for (const l of Object.keys(byLang)) await needLang(l).catch(() => {});
    for (const [l, ids] of Object.entries(byLang)) for (let i = 0; i < ids.length; i += 500) {
      const part = ids.slice(i, i + 500), tag = clip(p.tag || n.key || '', 60), t = pushText(n, tag, l);
      try {
        // data بس (من غير notification) عشان sw.js هو اللي يعرض الإشعار مرة واحدة بشكل ثابت
        const r = await getMessaging().sendEachForMulticast({
          tokens: part,
          data: { title: t.title, body: clip(t.body, 300), link: n.link || '', type: n.type, tag, lang: l, ...(p.strong ? { strong: '1' } : {}) },
          webpush: { headers: { Urgency: 'high', TTL: '86400' } },
        });
        pushed += r.successCount;
        r.responses.forEach(x => { if (!x.success) errors.push(x.error?.code || x.error?.message || 'unknown'); });
        const dead = r.responses.map((x, j) => (!x.success && /registration-token-not-registered|invalid-argument|invalid-registration-token/.test(x.error?.code || '') ? part[j] : null)).filter(Boolean);
        await Promise.all(dead.map(t => db.doc(`${WS}/pushTokens/${t}`).delete().catch(() => {})));
      } catch (e) { console.warn('push', e.message); errors.push(e.code || e.message); }
    }
    return { sent: to.length, pushed, devices: tokens.length, errors: [...new Set(errors)].slice(0, 5) };
  };
}

// شيل إشعارات حاجة اتحلت (اتجاوبت/اتقفلت/خلصت) من الجرس. to: لناس معينين بس.
// legacy: إشعارات قديمة اتبعتت قبل المفاتيح {brandId, fromEmail, prefix} (التلاتة لازم) عشان تتشال هي كمان.
export function makeClearer(db, WS) {
  return async function clearNotices(key, { to = null, legacy = null } = {}) {
    if (!key) return 0;
    const want = to ? new Set(to.map(e => String(e).toLowerCase())) : null;
    const col = db.collection(`${WS}/notifications`);
    const docs = (await col.where('key', '==', clip(key, 150)).limit(500).get()).docs;
    if (legacy?.brandId && legacy.fromEmail) {
      const old = await col.where('from.email', '==', legacy.fromEmail).limit(2000).get();
      docs.push(...old.docs.filter(d => { const x = d.data(); return !x.key && x.brandId === legacy.brandId && String(x.title || '').startsWith(legacy.prefix || ''); }));
    }
    const gone = docs.filter(d => !want || want.has(d.data().to));
    for (let i = 0; i < gone.length; i += 400) {
      const b = db.batch(); gone.slice(i, i + 400).forEach(d => b.delete(d.ref)); await b.commit();
    }
    return gone.length;
  };
}

// مين يستلم: { to: [emails] } أو { all: true } أو { brandId, module?, role? } (الفريق اللي له دور في البراند/القسم)
export function recipients(members, target = {}) {
  const list = members.filter(m => m.email);
  if (Array.isArray(target.to) && target.to.length) {
    const want = new Set(target.to.map(e => String(e).toLowerCase()));
    return list.filter(m => want.has(m.email)).map(m => m.email);
  }
  if (target.all) return list.filter(m => m.outside !== true || m.isOwner || m.isAdmin).map(m => m.email);
  if (target.admins) return list.filter(m => m.isOwner || m.isAdmin).map(m => m.email);
  if (target.brandId) {
    return list.filter(m => {
      if (m.isOwner || m.isAdmin) return target.includeAdmins !== false;
      const mods = m.brands?.[target.brandId]?.modules;
      if (!m.brands?.[target.brandId]) return false;
      if (!target.module) return true;
      const r = mods?.[target.module];
      return !!r && (!target.role || r === target.role);
    }).map(m => m.email);
  }
  return [];
}

// مين محتاج مهمة «فعّل الإشعارات»: عضو مالوش ولا جهاز متسجل ومعندوش مهمة مفتوحة بالشكل ده
export const PUSH_TASK = 'push-setup';
export function pushNudgeTargets(members, devicesByEmail = {}, openTasks = []) {
  const has = new Set(openTasks.filter(t => t.ref?.kind === PUSH_TASK && !t.done).map(t => t.assignee));
  return members.filter(m => m.email && !m.disabled && !(devicesByEmail[m.email] > 0) && !has.has(m.email));
}
export const PUSH_STEPS = [
  'من غير الإشعارات المنشن والمهام والتذكيرات مش هتوصلك والمنصة مقفولة.',
  'على أندرويد أو الكمبيوتر: افتح المنصة ودوس «فعّل» في الشريط اللي فوق، ووافق لما المتصفح يسألك.',
  'على الآيفون: افتح المنصة من Safari ← زرار المشاركة ⬆️ ← «إضافة إلى الصفحة الرئيسية» ← افتحها من الأيقونة الجديدة ← دوس «فعّل».',
  'المهمة دي بتتقفل لوحدها أول ما جهازك يتسجل.',
].join('\n');

// سبب فشل الـ push بكلام مفهوم (زرار «جرّب» في حسابي)
export function pushErrorText(code = '') {
  if (/third-party-auth-error|mismatched-credential|sender-id-mismatch/.test(code)) return 'مفتاح الإشعارات (VAPID) مش مطابق لمشروع Firebase. لازم يتراجع من الإعدادات.';
  if (/PERMISSION_DENIED|permission|API has not been used|disabled/i.test(code)) return 'خدمة Firebase Cloud Messaging مقفولة في المشروع. لازم تتفعّل من Google Cloud.';
  if (/registration-token-not-registered|invalid-registration-token|invalid-argument/.test(code)) return 'تسجيل الجهاز ده قديم واتشال. اقفل التطبيق وافتحه ودوس «فعّل» تاني.';
  if (/quota|resource-exhausted/i.test(code)) return 'عدد الإشعارات عدّى الحد مؤقتًا. جرّب بعد شوية.';
  return code;
}
