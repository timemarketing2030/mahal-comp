// الباك أب الموحّد للمنصة (الحسابات بس، من غير Firebase): أي مجموعة بيانات ← تاب في شيت الباك أب.
// عام لكل الأقسام وكل البراندات: مفيش قايمة أعمدة لقسم معيّن؛ الأعمدة بتطلع من الحقول نفسها.

import { parseChatId } from './chat.js';

export const MAX_ROWS = 20000;     // أقصى صفوف للتاب الواحد (الشيت كله حده 10 مليون خانة)
export const MAX_COLS = 60;        // الحقول الزيادة بتتجمع في عمود «باقي الحقول»
export const MAX_CELL = 45000;     // حد الخانة في جوجل شيت 50 ألف حرف
export const BATCH_BYTES = 4e6;    // حجم الطلب الواحد للوسيط

// مجموعات مابتتنسخش: أسرار، نسخ خام من المنصات (فيها بيانات العميل صريحة)، وحاجات مؤقتة
export const SKIP_COLLECTIONS = new Set(['secrets', 'orders_raw', 'sessions', 'notifications', 'pushTokens', 'passkeys',
  'passkeyChallenges', 'pwreq', 'aiUsage', 'aiChats', 'chatPrefs', 'backup', 'channelInvoices', 'shipLocks', 'driveMoves']);

// نفس الفكرة لمسارات بعينها: بيانات عملاء المبيعات فيها أرقامهم صريحة وصور محادثاتهم، فمابتروحش شيت
export const SKIP_PATHS = new Set(['carts', 'contacts', 'customers', 'followups', 'leads', 'owners', 'pace', 'plans', 'proofs', 'replies', 'sends'].map(c => `m/sales/${c}`));

// أقسام للإدارة بس (زي الموردين): مابتتكتبش في شيت البراند (ممكن يتشارك مع الفريق)، ومكانها شيت «المنصة»
export const MANAGERS_ONLY = ['suppliers'];
for (const m of MANAGERS_ONLY) for (const c of ['list', 'photos']) SKIP_PATHS.add(`m/${m}/${c}`);

// بيانات على مستوى المنصة بس فيها اللي يخص براند بعينه: بتروح باك أب البراند مش باك أب المنصة.
// الشات: قنوات البراند بس. المحادثات الخاصة والجروبات المقفولة بتفضل في باك أب المنصة (الإدارة بس بتشوفه)
export const SHARED = ['tasks', 'events', 'chats'];
export function brandOf(rel, d) {
  const root = rel.split('/')[0]; if (!SHARED.includes(root)) return null;
  if (root !== 'chats') return d.data?.brandId || null;
  const p = String(d.path || '').split('/'); return parseChatId(p[p.indexOf('chats') + 1])?.brandId || null;
}
// صفوف براند واحد (brandId)، أو اللي مش تبع أي براند ليه باك أب لوحده (not)
export function pick(groups, { brandId, not }) {
  return [...groups.values()].map(g => ({ ...g, docs: g.docs.filter(d => { const b = brandOf(g.rel, d); return brandId ? b === brandId : !b || !not.has(b); }) })).filter(g => not || g.docs.length); // المنصة: التاب الفاضي بيتكتب فاضي عشان الصفوف القديمة اللي راحت لبراندها ماتفضلش فيه
}
// باك أب البراند بيتكتب فين: رابط درايفه ← الشيت اللي في فولدره هناك. مش رابط (أو قافله) ← شيته في فولدره على درايف المنصة
export const brandSheet = brand => { const st = brand?.storage || {}; return st.drive && st.drive.backup !== false && st.copySheet?.id ? { ...st.copySheet, own: true } : st.sheet?.id ? { ...st.sheet, own: false } : null; };

// أي حقل اسمه شبه مفتاح/توكن/باسورد بيتشال في أي مستوى
const SECRET_KEY = /(token|secret|password|passwd|apikey|api_key|private_?key|client_?secret|credential|^key$|refresh)/i;

export function isSecretKey(k) { return SECRET_KEY.test(String(k)); }

// Timestamp بتاع Firestore أو Date ← نص ISO
function asDate(v) {
  if (v instanceof Date) return v;
  if (v && typeof v.toDate === 'function') { try { return v.toDate(); } catch { return null; } }
  if (v && typeof v === 'object' && Number.isFinite(v._seconds) && Object.keys(v).every(k => k === '_seconds' || k === '_nanoseconds')) return new Date(v._seconds * 1000);
  return null;
}

export function clean(v, depth = 0) {
  const d = asDate(v);
  if (d) return isNaN(d) ? null : d.toISOString();
  if (v == null || typeof v !== 'object') return v;
  if (depth > 12) return '…';
  if (Array.isArray(v)) return v.map(x => clean(x, depth + 1));
  if (typeof v.path === 'string' && typeof v.id === 'string' && v.firestore) return v.path; // DocumentReference
  const out = {};
  for (const [k, x] of Object.entries(v)) if (!isSecretKey(k)) out[k] = clean(x, depth + 1);
  return out;
}

// قيمة الخانة: رقم/نص/صح-غلط زي ما هي، والمصفوفة البسيطة بفاصلة، والباقي JSON
export function cell(v) {
  v = clean(v);
  if (v == null) return '';
  if (typeof v === 'number') return Number.isFinite(v) ? v : String(v);
  if (typeof v === 'boolean') return v;
  let s;
  if (typeof v === 'string') s = v;
  else if (Array.isArray(v) && v.every(x => x == null || typeof x !== 'object')) s = v.map(x => x ?? '').join('، ');
  else s = JSON.stringify(v);
  if (/^[=+\-@]/.test(s)) s = "'" + s; // الشيت مايفهمهاش معادلة
  return s.length > MAX_CELL ? s.slice(0, MAX_CELL) + '…' : s;
}

// docs: [{ id, path?, data }] ← { header, rows, truncated }
export function toTable(docs, { withPath = false } = {}) {
  const list = docs.slice(0, MAX_ROWS);
  const freq = new Map();
  for (const d of list) for (const k of Object.keys(d.data || {})) if (!isSecretKey(k)) freq.set(k, (freq.get(k) || 0) + 1);
  const keys = [...freq.keys()].sort((a, b) => freq.get(b) - freq.get(a) || a.localeCompare(b));
  const cols = keys.slice(0, MAX_COLS), rest = keys.slice(MAX_COLS);
  const header = ['المعرّف', ...(withPath ? ['المسار'] : []), ...cols, ...(rest.length ? ['باقي الحقول'] : [])];
  const rows = list.map(d => {
    const x = d.data || {};
    const r = [d.id, ...(withPath ? [d.path || ''] : []), ...cols.map(k => cell(x[k]))];
    if (rest.length) {
      const extra = {};
      for (const k of rest) if (x[k] !== undefined) extra[k] = x[k];
      r.push(Object.keys(extra).length ? cell(extra) : '');
    }
    return r;
  });
  return { header, rows, truncated: docs.length > MAX_ROWS ? docs.length : 0 };
}

// مسار المجموعة جوه البراند ← اسم التاب: «m/products/items» ← «products · items»، و«m/star/people/*/months» ← «star · people · months»
export function tabName(relPath) {
  const parts = String(relPath).split('/').filter(p => p && p !== '*');
  if (parts[0] === 'm') { parts.shift(); if (!parts.length) return 'إعدادات الأقسام'; }
  return parts.join(' · ').slice(0, 95) || 'بيانات';
}

// مستند واحد (زي إعدادات البراند) ← تاب «حقل | قيمة»
export function keyValueTab(tab, data) {
  const x = clean(data || {});
  return { tab, header: ['الحقل', 'القيمة'], rows: Object.keys(x).sort().map(k => [k, cell(x[k])]) };
}

// تقسيم التابات على طلبات للوسيط (التاب الكبير بيروح لوحده)
export function batches(tabs, limit = BATCH_BYTES) {
  const out = []; let cur = [], size = 0;
  for (const t of tabs) {
    const s = JSON.stringify(t).length;
    if (cur.length && size + s > limit) { out.push(cur); cur = []; size = 0; }
    cur.push(t); size += s;
  }
  if (cur.length) out.push(cur);
  return out;
}

// تاب الفهرس: كل تاب فيه كام صف وجاي منين وآخر نسخة إمتى
export function indexTab(entries, at) {
  return {
    tab: '📋 الفهرس',
    header: ['التاب', 'المصدر', 'الصفوف', 'ملاحظة', 'آخر نسخة'],
    rows: entries.map(e => [e.tab, e.source || '', e.rows ?? 0, e.truncated ? `اتنسخ أول ${MAX_ROWS} من ${e.truncated}` : (e.note || ''), at]),
  };
}
