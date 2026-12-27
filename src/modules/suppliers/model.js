// الموردين: تنضيف البيانات والبحث (من غير واجهة، عشان الاختبارات).
import { normalizePhone } from '../../core/phone-model.js';

const digits = v => String(v || '')
  .replace(/[٠-٩]/g, c => c.charCodeAt(0) - 0x660).replace(/[۰-۹]/g, c => c.charCodeAt(0) - 0x6F0)
  .replace(/[\s\-().\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '');

// رقم المورد: موبايل محلي (سعودي/مصري/يمني) بيتوحّد، وأي رقم دولي بيبدأ بـ + أو 00 بيتقبل (مورد من برّه)، والأرضي بيتساب زي ما هو
export function cleanPhone(raw) {
  const d = digits(raw);
  if (!d) return '';
  const m = normalizePhone(d);
  if (m) return m;
  if (/^(\+|00)[1-9]\d{6,14}$/.test(d)) return '+' + d.replace(/^(\+|00)/, '');
  return /^\d{7,12}$/.test(d) ? d : null;
}
// الواتساب محتاج رقم بكود الدولة؛ الأرضي مالوش
export const waLink = p => /^\+\d{8,15}$/.test(p || '') ? 'https://wa.me/' + p.slice(1) : null;

export function cleanLink(raw) {
  const v = String(raw || '').trim();
  if (!v) return '';
  const u = /^[a-z][a-z0-9+.-]*:/i.test(v) ? v : 'https://' + v;
  try { const x = new URL(u); return /^https?:$/.test(x.protocol) && x.hostname.includes('.') ? x.href : null; } catch { return null; }
}

const FIELDS = ['name', 'supplies', 'contact', 'phone', 'city', 'terms', 'link', 'notes'];
// بيرجّع { error } أو { value }. others: باقي الموردين، عشان نفس الاسم أو الرقم مايتسجلش مرتين
export function cleanSupplier(v, others = []) {
  const x = Object.fromEntries(FIELDS.map(k => [k, String(v[k] || '').trim()]));
  if (!x.name) return { error: 'اكتب اسم المورد.' };
  const phone = cleanPhone(x.phone);
  if (phone === null) return { error: 'رقم الموبايل مش مظبوط. لو المورد من برّه، ابدأ الرقم بـ + وكود الدولة.' };
  const link = cleanLink(x.link);
  if (link === null) return { error: 'اللينك مش مظبوط. اكتبه زي example.com' };
  const dup = others.find(o => norm(o.name) === norm(x.name)) || (phone && others.find(o => o.phone === phone));
  if (dup) return { error: `«${dup.name}» متسجل قبل كده بنفس ${norm(dup.name) === norm(x.name) ? 'الاسم' : 'الرقم'}${dup.stopped ? ' (في المتوقفين)' : ''}.` };
  return { value: { ...x, phone, link } };
}

// بحث بيتجاهل الهمزات والتشكيل والتاء المربوطة
export const norm = s => String(s || '').toLowerCase().replace(/[\u064b-\u065f\u0640]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/\s+/g, ' ').trim();
export function search(list, q) {
  const words = norm(q).split(' ').filter(Boolean), num = digits(q).replace(/^(\+|00|0)/, '');
  const hit = s => { const t = norm(FIELDS.map(k => s[k]).join(' ')); return words.every(w => t.includes(w)) || (/^\d{3,}$/.test(num) && String(s.phone || '').includes(num)); };
  return list.filter(s => !words.length || hit(s)).sort((a, b) => String(a.name).localeCompare(String(b.name), 'ar'));
}
