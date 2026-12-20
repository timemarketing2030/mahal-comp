// إصدار بوليصات سلة من المنصة بصلاحية الطلبات بس (من غير متصفح):
// 1) لو شركة الشحن من اللي بتتحول (لوجستي/أرامكس/فاستلو، مش الدولي) → نغيّرها لسحاب بنفس سعر الشحن قبل الإصدار.
// 2) «إنشاء بوليصة شحن» من أوامر الطلبات في سلة (POST orders/actions create_shipping_policy).
// الطلبات اللي بتتصدر هي اللي في مرحلة «بانتظار الإصدار» في لوحة الطلبات (يعني عدّت على قواعد الدفع والتحويل).
import { getFirestore } from 'firebase-admin/firestore';
import { resolveSecret } from './sync.js';

const API = 'https://api.salla.dev/admin/v2/';
export const SAHAB_ID = 2135451995; // «سحاب للحلول اللوجستية» في متجر أرض الأجداد
const CONVERT = /لوجست|أرامكس|ارامكس|فاستلو|fastlo|aramex/i;
const KEEP = /دولي|international/i;
// الحالات اللي ينفع نصدر منها بس؛ أي حالة تانية (تم التنفيذ، جاري التوصيل...) يبقى اتصدر قبل كده أو مش جاهز.
const ISSUABLE = new Set(['under_review', 'in_progress']);

export async function relay() {
  const r = (await getFirestore('mahal').doc('workspaces/mahal/secrets/_salla_relay').get()).data();
  if (!r?.url) throw new Error('الوسيط مش متسجّل');
  return r;
}
export async function salla(r, token, method, path, payload) {
  const res = await fetch(r.url, { method: 'POST', redirect: 'follow', signal: AbortSignal.timeout(60000), headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ key: r.key, url: API + path, token, method, payload }) });
  const out = await res.json().catch(() => null);
  if (!out) throw new Error('الوسيط ماردّش صح (' + res.status + ')');
  return out; // {status, body}
}
const errMsg = b => (b && (b.error?.message || b.message || JSON.stringify(b.error || b).slice(0, 200))) || '';

// orders: [{ref, courier}] من لوحة الطلبات. dryRun = خطة بس من غير أي تغيير.
export async function issueOnSalla(db, WS, brandId, orders, { dryRun = true } = {}) {
  const sec = await resolveSecret((await db.doc(`${WS}/secrets/${brandId}_salla`).get()).data());
  if (!sec?.accessToken) throw new Error('سلة مش متوصلة للبراند ده');
  const r = await relay(), token = sec.accessToken;
  const plan = []; let amazonList = null;
  for (const o of orders) {
    const ref = String(o.ref).trim();
    if (/^\d{3}-\d{7}-\d{7}$/.test(ref)) { // طلب أمازون: بيتعمل له طلب في سلة باسم العميل وحالته «طلبات أمازون»
      const linked = String(o.flags || '').match(/طلب سلة\s*#?(\d{6,12})/);
      if (linked) { // ثريد الطلبات بيكتب رقم طلب سلة المقابل في الملاحظات
        const l = await salla(r, token, 'get', 'orders?keyword=' + linked[1]);
        const x = (l.body?.data || []).find(y => String(y.reference_id) === linked[1]);
        if (x && !ISSUABLE.has(x.status?.slug || '')) { plan.push({ ref, ok: false, skip: true, amazon: true, statusName: x.status?.name, msg: `اتعمل في سلة #${linked[1]} واتصدر` }); continue; }
      }
      if (!amazonList) { const l = await salla(r, token, 'get', 'orders?status=338109418&per_page=50'); amazonList = (l.body?.data || []).filter(x => /أمازون/.test(x.status?.name || '')); }
      const ph = String(o.phone || '').replace(/\D/g, '').slice(-9), nm = String(o.customer || '').trim().toLowerCase();
      const m = amazonList.find(x => { const c = x.customer || {}; const xp = String((c.mobile_code || '') + (c.mobile || '')).replace(/\D/g, '').slice(-9);
        const xn = String(c.full_name || c.name || [c.first_name, c.last_name].join(' ')).toLowerCase();
        return (ph && xp === ph) || (nm && xn.includes(nm)); });
      plan.push(m ? { ref, ok: false, skip: true, amazon: true, statusName: 'طلبات أمازون', msg: `اتعمل في سلة #${m.reference_id} واتصدر` }
                  : { ref, ok: false, amazon: true, msg: 'طلب أمازون — بيتصدر من مسار أمازون (إصدار استثنائي)' });
      continue;
    }
    const l = await salla(r, token, 'get', 'orders?keyword=' + encodeURIComponent(ref));
    const found = (l.body?.data || []).find(x => String(x.reference_id) === ref);
    if (!found) { plan.push({ ref, ok: false, step: 'find', msg: 'الطلب مش لاقيه في سلة' }); continue; }
    const convert = CONVERT.test(o.courier || '') && !KEEP.test(o.courier || '');
    const status = found.status?.slug || '';
    const item = { ref, id: found.id, courier: o.courier || '', convert, status, statusName: found.status?.name || status };
    const amt = Number(found.total?.amount ?? found.amounts?.total?.amount ?? 0);
    const bank = /bank/i.test(found.payment_method || '') && !(amt > 0 && amt <= 1); // طلبات أمازون اللي بنعملها بريال مستثناه
    if (bank) { item.ok = false; item.skip = true; item.msg = 'تحويل بنكي — مايتصدرش من هنا، ليه سيستم تأكيد أبو فهد'; }
    else if (KEEP.test(o.courier || '')) { item.ok = false; item.skip = true; item.msg = 'شحن دولي — بيفضل زي ما هو ومايتصدرش من هنا'; }
    else if (/احتيال/.test(o.flags || '')) { item.ok = false; item.skip = true; item.msg = 'عليه «تنبيه احتيال» — مستني قرار اسلام'; }
    else if (o.tracking) { item.ok = false; item.skip = true; item.msg = 'ليه بوليصة قبل كده (' + o.tracking + ')'; }
    else if (!ISSUABLE.has(status)) { item.ok = false; item.skip = true; item.msg = 'حالته في سلة «' + item.statusName + '» — غالبًا اتصدر قبل كده'; }
    plan.push(item);
  }
  if (dryRun) return { dryRun: true, plan };

  for (const p of plan.filter(p => p.id && p.convert && !p.skip)) {
    const u = await salla(r, token, 'put', 'orders/' + p.id, { courier_id: SAHAB_ID });
    p.convertStatus = u.status;
    if (u.status >= 300) { p.ok = false; p.step = 'convert'; p.msg = 'تحويل الشركة لسحاب اترفض: ' + errMsg(u.body); }
  }
  const ids = plan.filter(p => p.id && p.ok !== false).map(p => p.id);
  if (!ids.length) return { plan, issued: 0 };
  const a = await salla(r, token, 'post', 'orders/actions', { operations: [{ action_name: 'create_shipping_policy' }], filters: { order_ids: ids } });
  const ops = a.body?.data || [];
  for (const p of plan.filter(p => ids.includes(p.id))) {
    p.ok = a.status < 300 && a.body?.success !== false;
    p.step = 'issue'; p.msg = p.ok ? (ops[0]?.status || 'اتبعت') : ('الإصدار اترفض: ' + errMsg(a.body));
  }
  return { plan, issued: ids.length, actionStatus: a.status, operations: ops };
}
