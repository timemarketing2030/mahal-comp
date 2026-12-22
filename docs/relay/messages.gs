/**
 * Mahal Comp — إضافة «رسايل عملاء المنصات» لوسيط سلة (Apps Script «Mahal Comp - وسيط سلة» على حساب time.marketing2030).
 * أمازون مالهاش API بيقرا رسايل العملاء، بس بتبعت نسخة من كل رسالة بالإيميل. فبنضيف إيميل الوسيط في
 * Seller Central ← Settings ← Notification Preferences ← Messaging ← Buyer Messages، والمنصة بتقرا الإيميلات دي من هنا.
 *
 * السيرفر بيبعت: { action: 'mailSearch', q: 'from:(marketplace.amazon.sa) newer_than:2d', max: 30 }
 * والرد: { ok, messages: [{ id, threadId, from, replyTo, to, subject, date, text, links }] } (قراية بس، مابيعلّمش مقروء ولا بيمسح).
 *
 * التركيب: الصق الملف ده في مشروع الوسيط، وفي doPost بعد التأكد من المفتاح (req.key) ضيف السطر ده:
 *      if (req.action === 'mailSearch') return json_(relayMailSearch_(req));
 * بعدها: Deploy ← Manage deployments ← ✏️ ← New version ← Deploy (نفس اللينك). أول مرة جوجل هتطلب صلاحية قراية Gmail.
 */
function relayMailSearch_(req) {
  try {
    var q = String(req.q || '').slice(0, 300);
    if (!/marketplace\.amazon|noon|trendyol/i.test(q)) return { ok: false, error: 'البحث مسموح لإيميلات المنصات بس' };
    var max = Math.min(+req.max || 30, 50), out = [];
    var threads = GmailApp.search(q, 0, max);
    for (var i = 0; i < threads.length && out.length < max; i++) {
      var msgs = threads[i].getMessages();
      for (var j = 0; j < msgs.length; j++) {
        var m = msgs[j];
        var body = m.getPlainBody() || '';
        var links = (body.match(/https:\/\/sellercentral[^\s<>"')\]]+/g) || []).slice(0, 5);
        out.push({ id: m.getId(), threadId: threads[i].getId(), from: m.getFrom(), replyTo: m.getReplyTo(), to: m.getTo(),
          subject: m.getSubject(), date: m.getDate().toISOString(), text: body.slice(0, 4000), links: links });
      }
    }
    return { ok: true, messages: out };
  } catch (e) {
    return { ok: false, error: String(e && e.message || e) };
  }
}
