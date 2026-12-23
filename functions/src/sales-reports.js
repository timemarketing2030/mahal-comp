// تقارير فريق المبيعات كإشعار في المنصة (بدل مهام Claude المجدولة: «تنبيه الموظف اللي ما بدأش» و«تقرير آخر اليوم» و«تقرير الأسبوع»).
// تطبيق المبيعات (مدير فاتحه) بيحسب الأرقام من قاعدته ويبعتها هنا، والسيرفر بيصيغها ويبعتها مرة واحدة بس في اليوم لكل نوع.
// منطق صافي من غير Firebase عشان يتختبر.

const num = v => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const txt = (v, n = 40) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const DAY = /^\d{4}-\d{2}-\d{2}$/;
export const KINDS = ['start', 'day', 'week'];

// تنضيف اللي جاي من المتصفح: أرقام بس وأسماء قصيرة، وحد أقصى للموظفين
export function cleanReport(kind, r = {}) {
  if (!KINDS.includes(kind)) throw new Error('نوع تقرير مش معروف');
  const date = String(kind === 'week' ? r.to : r.date || '');
  if (!DAY.test(date)) throw new Error('تاريخ التقرير غلط');
  const N = ['contacts', 'carts', 'sat', 'opened', 'noReport', 'sold', 'soldValue', 'leadsWon', 'cartsWon', 'openLeads', 'needProof',
    'activeDays', 'cust', 'follow', 'noWhatsapp', 'orders', 'salesValue', 'satRated', 'satAvg', 'complaints', 'cartsWonAfterContact'];
  const reps = (Array.isArray(r.reps) ? r.reps : []).slice(0, 30).map(x => {
    const o = { name: txt(x?.name) || 'موظف', plan: txt(x?.plan, 20) };
    for (const k of N) o[k] = num(x?.[k]);
    return o;
  });
  const T = ['cartsWonToday', 'cartsWonByReps', 'cartsWonAlone', 'cartsWon', 'cartsWonByRepsValue', 'cartsWonAloneValue'];
  const out = { kind, date, from: DAY.test(String(r.from || '')) ? r.from : date, reps };
  for (const k of T) out[k] = num(r[k]);
  return out;
}

const SIGNS = { SAR: 'ر.س', AED: 'د.إ', KWD: 'د.ك', QAR: 'ر.ق', BHD: 'د.ب', OMR: 'ر.ع', EGP: 'ج.م', USD: '$' }; // نفس src/core/currency.js

// بيرجّع { title, body } أو null لو مفيش داعي لإشعار (الكل بدأ)
export function formatReport(rep, brandName = '', currency = 'SAR') {
  const money = n => Math.round(num(n)).toLocaleString('en-US') + ' ' + (SIGNS[currency] || currency);
  const b = brandName ? ` ${brandName}` : '';
  if (rep.kind === 'start') {
    const late = rep.reps.filter(x => !x.contacts && !x.opened), on = rep.reps.filter(x => x.contacts || x.opened);
    if (!late.length) return null;
    const lines = late.map(x => `⚠️ ${x.name} لسه ما بدأش — خطته ${x.plan || 'ما فتحش'}`);
    if (on.length) lines.push('✅ بدأ: ' + on.map(x => `${x.name} (${x.contacts} تقرير)`).join('، '));
    return { title: `⏰ ${late.length === 1 ? late[0].name + ' لسه ما بدأش' : late.length + ' موظفين لسه ما بدأوش'} النهارده`, body: lines.join('\n') };
  }
  if (rep.kind === 'day') {
    const title = `📊 تقرير مبيعات${b} — ${rep.date}`;
    const any = rep.reps.some(x => x.contacts || x.opened || x.sold || x.leadsWon || x.cartsWon) || rep.cartsWonToday;
    if (!any) return { title, body: 'مفيش شغل متسجل النهارده (إجازة؟).' };
    const lines = [];
    for (const x of rep.reps) {
      const n = x.sold + x.leadsWon + x.cartsWon;
      lines.push(`${x.name}: خطة ${x.plan || 'ما فتحش'} · ${x.contacts} تقرير (سلات ${x.carts} / رضا ${x.sat}) · واتساب ${x.opened}`
        + ` · باع ${n}${x.soldValue ? ' بـ ' + money(x.soldValue) : ''}`);
    }
    const warn = [];
    const noRep = rep.reps.filter(x => x.noReport), idle = rep.reps.filter(x => !x.contacts && !x.opened), proof = rep.reps.filter(x => x.needProof);
    if (noRep.length) warn.push('تقارير ناقصة: ' + noRep.map(x => `${x.name} ${x.noReport}`).join('، '));
    if (idle.length) warn.push('ما بدأش خالص: ' + idle.map(x => x.name).join('، '));
    if (proof.length) warn.push('محتاج إثبات: ' + proof.map(x => `${x.name} ${x.needProof}`).join('، '));
    if (warn.length) lines.push('⚠️ ' + warn.join(' · '));
    lines.push(`🛒 سلات اشترت النهارده ${rep.cartsWonToday} (بعد تواصل الفريق ${rep.cartsWonByReps} — لوحدها ${rep.cartsWonAlone})`);
    return { title, body: lines.join('\n') };
  }
  // week
  const title = `📊 تقرير الأسبوع — فريق مبيعات${b} (${rep.from} → ${rep.date})`;
  const lines = [];
  for (const x of rep.reps) {
    lines.push(`${x.name}: اشتغل ${x.activeDays} من 6 أيام · ${x.contacts} عميل (قدام ${x.cust} / سلات ${x.carts} / رضا ${x.sat} / متابعات ${x.follow})`
      + ` · ${x.orders} طلب بـ ${money(x.salesValue)}${x.satRated ? ` · رضا ${x.satRated} تقييم متوسط ${x.satAvg}/5` : ''}`);
  }
  const won = rep.cartsWonByReps + rep.cartsWonAlone;
  lines.push(`🛒 سلات رجعت اشترت بعد تواصل الفريق: ${rep.cartsWonByReps} بـ ${money(rep.cartsWonByRepsValue)} · لوحدها: ${rep.cartsWonAlone} بـ ${money(rep.cartsWonAloneValue)}`
    + (won ? ` (${Math.round(rep.cartsWonByReps / won * 100)}% بعد التواصل)` : ''));
  const notes = [];
  const top = [...rep.reps].sort((a, z) => z.contacts - a.contacts)[0];
  if (top?.contacts) notes.push(`الأنشط ${top.name} (${top.contacts} عميل)`);
  const low = rep.reps.filter(x => x.activeDays < 4);
  if (low.length) notes.push('أيام قليلة: ' + low.map(x => `${x.name} ${x.activeDays}`).join('، '));
  const cmp = rep.reps.filter(x => x.complaints);
  if (cmp.length) notes.push('شكاوى: ' + cmp.map(x => `${x.name} ${x.complaints}`).join('، '));
  if (notes.length) lines.push('ملاحظات: ' + notes.slice(0, 2).join(' · '));
  return { title, body: lines.join('\n') };
}

// الوقت (بتوقيت الرياض) اللي كل تقرير يتبعت بعده، وآخر ساعة يتبعت فيها لو التطبيق اتفتح متأخر. الجمعة إجازة.
export const SCHEDULE = { start: { at: 13 * 60 + 13, until: 16 * 60 }, day: { at: 18 * 60 + 13, until: 24 * 60 }, week: { at: 18 * 60 + 43, until: 24 * 60, dow: 4 } };
export function dueKinds(nowMs) {
  const r = new Date(nowMs + 3 * 36e5), dow = r.getUTCDay(), min = r.getUTCHours() * 60 + r.getUTCMinutes();
  if (dow === 5) return [];
  return KINDS.filter(k => { const s = SCHEDULE[k]; return (s.dow == null || s.dow === dow) && min >= s.at && min < s.until; });
}
