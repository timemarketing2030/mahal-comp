// محرك الاستوديو: بيشغّل منطق الاستوديو (logic.cjs) على صفوف جاية من قاعدة المنصة وبيرجّع النتيجة والتغييرات.
// صافي (من غير Firebase) عشان يتجرب: run(docs, action, payload, email, opts) → { ok, data, error, changes, folders }.
// أي حاجة محتاجة سيرفر خارجي (درايف، إيميل) بترمي NEED_SERVER والنداء بيرجع error: 'NEED_SERVER'.
import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';
const require = createRequire(import.meta.url);
const { FSBook, fsPrefix, fsKey } = require('./fsheet.cjs');
const LOGIC = require('./logic.cjs');
import { planTimes, planStageDue, pieceTimes, retime } from './times.js';
import { splitScript } from '../plan-script.js';
export { fsPrefix, fsKey };

const pad = n => String(n).padStart(2, '0');
// نفس تنسيق Utilities.formatDate بتوقيت الرياض (+3)
const fmtDate = (d, tz, f) => { d = new Date(new Date(d).getTime() + 3 * 3600e3); return String(f).replace('yyyy', d.getUTCFullYear()).replace('yy', String(d.getUTCFullYear()).slice(2)).replace('MM', pad(d.getUTCMonth() + 1)).replace('dd', pad(d.getUTCDate())).replace('HH', pad(d.getUTCHours())).replace('mm', pad(d.getUTCMinutes())).replace('ss', pad(d.getUTCSeconds())); };

// الإجراءات المسموحة من المنصة. القراية مابتكتبش حتى لو المنطق جهّز شيتات ناقصة.
export const READ = ['me', 'list', 'boot', 'brand'];
export const WRITE = ['addIdea', 'decide', 'merge', 'save', 'advance', 'sendBack', 'pieceEdit', 'editUndo', 'reschedule', 'snooze', 'archiveIdea', 'unarchiveIdea', 'reqCreate',
  'planUpload', 'planEdit', 'planDraftSave', 'planDecide', 'planRetime', 'addTags', 'ideaNote', 'campCreate', 'campEdit', 'campAdd', 'campNote', 'campHold', 'campClose', 'campLink', 'campSheetSend',
  'libAdd', 'libMark', 'seasonAdd', 'seasonOff', 'prodRename'];

export function run(docs, action, payload, email, opts = {}) {
  if (!READ.includes(action) && !WRITE.includes(action)) return { ok: false, error: 'إجراء غير معروف', changes: [], folders: [] };
  let book = null; const folders = [], mem = {};
  const need = () => new Error('NEED_SERVER');
  const T = planTimes(opts.content), now = d => opts.today || d; // opts.today للاختبار
  const G = {
    times: { piece: (pub, month, d) => pieceTimes(pub, month, now(d), T), stage: (month, st, d) => planStageDue(month, st, now(d), T), retime },
    script: splitScript, book: () => book, wantFolder: id => folders.push(id), needServer: need, friday: !!opts.friday, site: opts.site || '',
    SpreadsheetApp: { openById() { throw need(); }, openByUrl() { throw need(); }, create() { throw need(); } },
    PropertiesService: { getScriptProperties: () => ({ getProperty: () => null, setProperty() { throw need(); }, deleteProperty() {}, getProperties: () => ({}) }) },
    CacheService: { getScriptCache: () => ({ get: k => mem[k] ?? null, put: (k, v) => { mem[k] = v; }, remove: k => { delete mem[k]; } }) },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {}, tryLock: () => true }) },
    Utilities: { getUuid: () => randomUUID(), formatDate: fmtDate, sleep() {}, newBlob() { throw need(); }, base64Decode() { throw need(); }, base64Encode() { throw need(); }, computeDigest() { throw need(); } },
    DriveApp: { getFolderById() { throw need(); }, createFolder() { throw need(); } },
    MailApp: { getRemainingDailyQuota: () => 0, sendEmail() { throw need(); } },
    UrlFetchApp: { fetch() { throw need(); } }, HtmlService: { createTemplateFromFile() { throw need(); } },
    ContentService: { createTextOutput: s => ({ s, setMimeType() { return this; } }), MimeType: { JSON: 'json' } }, Logger: { log() {} },
  };
  const L = LOGIC(G);
  book = new FSBook(docs);
  let out;
  try { out = JSON.parse(L.run(action, payload || {}, String(email || '').toLowerCase())); }
  catch (e) { return { ok: false, error: String(e.message || e), changes: [], folders: [] }; }
  if (!out.ok) return { ok: false, error: out.error, changes: [], folders: [] };
  return { ok: true, data: out.data, changes: READ.includes(action) ? [] : book.changes(), folders: [...new Set(folders)] };
}

// تطبيق التغييرات على قايمة مستندات في الذاكرة (للاختبار وللمعاينة)
export function apply(docs, changes) {
  const by = new Map(docs.map(d => [d.id, d]));
  for (const c of changes) { if (c.op === 'del') by.delete(c.id); else by.set(c.id, { id: c.id, s: c.s, o: c.o, v: c.v, u: (c.u || 0) + 1 }); }
  return [...by.values()];
}
export const STAGES = LOGIC({ book: () => null }).STAGES, COLS = LOGIC({ book: () => null }).COLS;

// مرحلة أول فكرة اتغيرت في الإجراء (بعد إجراء على الخطة: كل سطورها بتبقى على نفس المرحلة)
export const stageAfter = changes => { const si = COLS.indexOf('stage'), c = changes.find(c => c.op === 'set' && c.s === 'الأفكار' && c.o > 1); return c ? String(c.v?.[si] || '') : ''; };

// القطع اللي مرحلتها اتغيرت في الإجراء ده ومين عليه الدور دلوقتي (لإشعار «جالك شغل» من المنصة).
// docs = الصفوف قبل الإجراء، changes = اللي المحرك طلّعه. بيرجّع [{ id, title, stage, label, to: [emails] }].
export function stageMoves(docs, changes, actor = '') {
  const si = COLS.indexOf('stage'), before = new Map(docs.map(d => [d.id, d]));
  const after = apply(docs, changes);
  const team = after.filter(d => d.s === 'الفريق' && String(d.v?.[0] || '').includes('@') && String(d.v?.[3] || '').trim() !== 'لا')
    .map(d => ({ email: String(d.v[0]).toLowerCase().trim(), roles: String(d.v[2] || '').split(',').map(x => x.trim()) }));
  const out = [];
  for (const c of changes) {
    if (c.op !== 'set' || c.s !== 'الأفكار' || !(c.o > 1)) continue;
    const st = c.v?.[si], old = before.get(c.id)?.v?.[si], S = STAGES[st];
    if (!S?.role || st === old) continue;
    const to = team.filter(t => t.roles.includes(S.role) && t.email !== String(actor).toLowerCase()).map(t => t.email);
    if (to.length) out.push({ id: String(c.v[0]), title: String(c.v[COLS.indexOf('final_idea')] || c.v[COLS.indexOf('summary')] || '').slice(0, 80), stage: st, label: S.label, to });
  }
  return out;
}
