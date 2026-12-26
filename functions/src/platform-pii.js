// بيانات المستلم في طلبات أمازون (سياسة حماية البيانات عند أمازون): بتتمسح من عندنا بعد مدة من الإصدار ومابتدخلش النسخة الاحتياطية.
// اللي بيتمسح: اسم المستلم ورابط البوليصة من التجميعة، وملف الفاتورة. رقم الطلب والتتبع والمدينة والمنتجات بيفضلوا.
export const PII_DAYS = 25;
const PII_CHANNELS = ['amazon'];

export const stripRecipient = o => { const { customer, labelUrl, ...rest } = o || {}; return rest; };
// نسخة التجميعة اللي بتروح للباك أب
export const bundleForBackup = d => (PII_CHANNELS.includes(d?.channel) ? { ...d, orders: (d.orders || []).map(stripRecipient) } : d);

export function purgeRows(orders, cutoff) {
  let n = 0;
  const out = (orders || []).map(o => {
    if (!(new Date(o.at || 0) < cutoff) || (!o.customer && !o.labelUrl && !o.invoice)) return o;
    n++;
    return { ...stripRecipient(o), invoice: null, piiPurged: true };
  });
  return { out, n };
}

export async function purgePlatformPii(db, WS, now = Date.now()) {
  const cutoff = new Date(now - PII_DAYS * 864e5);
  let rows = 0;
  for (const br of (await db.collection(`${WS}/brands`).get()).docs) for (const ch of PII_CHANNELS) {
    for (const d of (await db.collection(`${WS}/brands/${br.id}/bundles`).where('channel', '==', ch).get()).docs) {
      if (!purgeRows(d.data().orders, cutoff).n) continue;
      // الملفات الأول: لو المسح وقف في النص، السطر لسه متعلّم إن ليه فاتورة وبيتعاد بكرة
      for (const o of d.data().orders) if (o.invoice && new Date(o.at || 0) < cutoff) await db.doc(`${WS}/brands/${br.id}/channelInvoices/${ch}_${String(o.ref).replace(/\//g, '_')}`).delete();
      await db.runTransaction(async tx => {
        const r = purgeRows((await tx.get(d.ref)).data()?.orders, cutoff);
        if (r.n) { tx.update(d.ref, { orders: r.out }); rows += r.n; }
      });
    }
  }
  return rows;
}
