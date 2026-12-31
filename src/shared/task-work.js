// نسخة تلقائية من functions/src/task-work.js. ماتعدّلش هنا: عدّل الأصل وشغّل node functions/sync-shared.mjs
// «اتعمل إيه؟» في كارت المهمة: اللي صاحبها عمله في المنصة من ساعة ما استلمها، عشان المعتمد يفتح الشغل نفسه ويشيّك عليه.
// المصدر سجل النشاط (events) وسجل الاستوديو (audit)، فأي قسم بيسجّل حركته بيبان هنا لوحده. من غير firebase.
import { codesIn, isSite } from './task-land.js';
const DAY = 864e5;
export const AFTER_DAYS = 3, MAX_WORK = 40;
// دخول وتنقّل وحركات المهام نفسها: مش شغل
const NOISE = ['login', 'logout', 'open', 'perf', 'view_as', 'task', 'team', 'notice'];
const FULFILL = ['bundle_sent', 'salla_issue', 'aramex_ship', 'amazon_confirm'];
export const workModule = type => (FULFILL.includes(type) ? 'fulfillment' : String(type || ''));
const iso = v => { const d = v?.toDate ? v.toDate() : v ? new Date(v) : null; return d && !isNaN(d) ? d.toISOString() : ''; };

// من ساعة ما بقت عليه، لحد الاعتماد (أو 3 أيام بعد ما قال خلصت)
export function workWindow(t, now = Date.now()) {
  const from = iso(t.assignedAt || t.at), done = t.done ? iso(t.doneAt) : '', ok = iso(t.approvedAt);
  const to = ok || (done ? new Date(Math.min(now, Date.parse(done) + AFTER_DAYS * DAY)).toISOString() : new Date(now).toISOString());
  return { from, to, done };
}
// كلام السطر: «طلب منتج جديد REQ-067: معمول» أو «Prf_019: اعتمد المنتج». code = مفتاح الحاجة نفسها في رحلة المنتج
export function parseWork(text) {
  const s = String(text || '').trim(), q = s.match(/^طلب منتج جديد (\S+?):\s*(.*)$/s), i = q ? null : s.match(/^([A-Za-z][\w.-]*\d[\w.-]*):\s*(.+)$/s);
  return q ? { code: q[1], name: q[2], act: 'طلب منتج جديد' } : i ? { code: i[1], act: i[2] } : { act: s };
}
// list = [{ type, brandId, text, at }]، sees(brandId, module) = اللي بيشوف الكارت ليه دور هناك؟
// بيرجّع الحاجات (متجمعة لو اتعمل على نفس الحاجة كذا حركة) بالأحدث: { key, code?, name?, module, brandId, at, acts, late?, other? }
export function workRows(t, list, sees, now = Date.now()) {
  const { from, to, done } = workWindow(t, now), out = new Map();
  if (!from) return [];
  const evs = list.map(e => ({ ...e, at: iso(e.at), module: workModule(e.type) })).filter(e => e.text && !NOISE.includes(e.type) && e.at >= from && e.at <= to && (!t.brandId || !e.brandId || e.brandId === t.brandId) && sees(e.brandId || t.brandId || null, e.module));
  for (const e of evs.sort((a, b) => b.at.localeCompare(a.at))) {
    const p = e.id ? { code: e.id, name: e.name, act: e.text } : parseWork(e.text), code = e.id || (e.module === 'products' ? p.code : ''), late = !!done && e.at > done, bid = e.brandId || t.brandId || null;
    const key = [bid, e.module, code || e.text, late].join('|'), r = out.get(key);
    if (r) { r.name ||= p.name; if (!r.acts.includes(p.act) && r.acts.length < 6) r.acts.push(p.act); continue; }
    out.set(key, { key, ...(code ? { code, ...(p.name ? { name: p.name } : {}) } : {}), module: e.module, brandId: bid, at: e.at, acts: [code ? p.act : String(e.text)], ...(late ? { late } : {}), ...(t.module && e.module !== t.module ? { other: true } : {}) });
  }
  // شغل القسم نفسه الأول، وبعده اللي بعد التسليم والأقسام التانية
  const rank = r => (r.other ? 2 : 0) + (r.late ? 1 : 0);
  return [...out.values()].sort((a, b) => rank(a) - rank(b) || b.at.localeCompare(a.at)).slice(0, MAX_WORK);
}
// اللي ليه علاقة بالمهمة دي بس، مش كل شغل صاحبها في نفس الوقت: كوده مكتوب في المهمة، أو اسمه من كلام عنوانها («نزّل المعمول» ← طلب «معمول ملكي»)،
// أو المهمة متنزّلة على نفس القسم. مهمة الملفات (صورة، فيديو، بنر) وقطع الاستوديو بالكود بس: كلامهم عام وبيتشابه
const norm = s => String(s || '').toLowerCase().replace(/[\u064B-\u065F\u0640]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي');
const words = s => norm(s).split(/[^\p{L}\p{N}]+/u).map(w => w.replace(/^(?:[وبلف]?ال|لل)(?=.{3})/, '')).filter(w => w.length > 3 && !/^(منتج|طلب|جديد|صور|عطر)/.test(w));
export function relatedWork(t, rows) {
  const codes = codesIn(t).map(norm), mine = new Set(words(t.title)), byFile = !!t.files?.length || isSite(t);
  const hit = rows.filter(r => { const id = [r.code, String(r.key || '').split('|')[2]].filter(Boolean).map(x => norm(x).replace(/^ideas__/, '')); return id.some(x => codes.includes(x)) || (!byFile && r.module !== 'content' && words(r.name).some(w => mine.has(w))); });
  return hit.length || byFile || !t.module || t.module === 'content' ? hit : rows.filter(r => r.module === t.module);
}
// بيانات المنتج أو الطلب نفسه جنب السطر: الاسم والصورة وواقف فين، والمرحلة اللي صاحب المهمة عملها (عشان الفتح يبقى عليها)
export function withDoc(row, doc, { where = '', email = '' } = {}) {
  if (!doc) return row;
  const img = (doc.images || [])[0], url = typeof img === 'string' ? img : img?.url || '', isReq = !doc.sku;
  const mine = Object.entries((isReq ? doc.steps : doc.journey?.steps) || {}).filter(([, s]) => s?.by === email && s.done).sort((a, b) => String(b[1].at).localeCompare(String(a[1].at)))[0]?.[0];
  return { ...row, name: doc.name || row.name || row.code, ...(url ? { img: url } : {}), ...(where ? { where } : {}), ...(mine ? { step: mine } : {}), kind: isReq ? 'req' : 'item', open: isReq || !!doc.journey };
}
// قطعة الاستوديو: الاسم والمرحلة ولينك الشغل نفسه
export function studioRow(row, v, COLS, STAGES) {
  const g = k => String(v?.[COLS.indexOf(k)] || '').trim(), url = [g('post_link'), g('files_link'), g('folder')].flatMap(x => x.match(/https:\/\/[^\s,]+/) || [])[0] || '';
  return { ...row, name: (g('final_idea') || g('summary') || g('id')).slice(0, 120), ...(g('stage') ? { where: STAGES[g('stage')]?.label || g('stage') } : {}), ...(url ? { url } : {}) };
}
