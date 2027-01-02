// ربط «موقع برمجة خاصة»: المنصة بتدي البراند عنوان ومفتاح، والمبرمج بيخلّي الموقع يبعت كل طلب. الاستقبال في functions/src/custom-site.js.
import { h } from '../core/ui.js';
import { uiCopy } from '../core/dialog.js';

// الدليل للمبرمج: إنجليزي وجواه كود جاهز، ومن غير المفتاح. أي تغيير في functions/src/normalize/custom-site.js يتكتب هنا.
export const siteGuide = url => `Mahal Comp - send orders from a custom website

1) ENDPOINT
POST ${url}
Content-Type: application/json
X-Mahal-Signature: HMAC-SHA256 of the exact request body, hex, using the secret key

The secret key is sent to you separately. Keep it in a server environment variable. Never put it in browser code.
Send from your server only, never from the browser.

2) WHEN TO SEND
- A new order is created.
- The order status changes (new, preparing, completed, cancelled, refunded...).
Send the same id again to update an order. It is never duplicated.

3) ORDER
{
  "id": "1042",                                  // required, unique, never changes
  "number": "1042",                              // shown to the team
  "status": "new",                               // required
  "createdAt": "2027-01-02T14:30:00+03:00",      // required, with timezone
  "updatedAt": "2027-01-02T14:30:00+03:00",      // recommended: older updates are ignored
  "currency": "SAR",
  "total": 57.5,                                 // required, final amount the customer pays, VAT included
  "tax": 7.5,                                    // required, VAT inside the total (0 if none)
  "discount": 0,
  "deliveryFee": 0,
  "refunded": 0,
  "type": "pickup",                              // delivery | pickup | dine_in
  "branch": "main",                              // branch code or name, when there are several branches
  "coupons": [],
  "items": [                                     // required
    { "id": "p1", "sku": "SH-1", "name": "Shawarma", "qty": 2, "price": 25, "options": ["Extra cheese"] }
  ],
  "customer": { "name": "Ahmed", "phone": "05xxxxxxxx", "city": "Riyadh" },   // phone is stored as a one-way hash only
  "payment": { "provider": "moyasar", "method": "mada", "status": "paid", "ref": "pay_123" },  // cash: provider "cod"
  "attribution": { "source": "snapchat", "medium": "cpc", "campaign": "ramadan" }              // from the UTM parameters
}

status: pending_payment, new, on_hold, preparing, shipped, delivered, completed, cancelled, refunded, failed

Status change only:   { "id": "1042", "status": "completed", "updatedAt": "..." }
Older orders, 1-50:   { "orders": [ {...}, {...} ] }
Connection test:      { "test": true }

4) ANSWERS
200 saved. 400 wrong data (the reason is in "error"). 401 wrong key or signature. 404 status sent for an unknown order.
On 5xx or no answer, retry later. Never block the customer's checkout while sending.

5) PHP
function mahal_send(array $data): bool {
  $body = json_encode($data, JSON_UNESCAPED_UNICODE);
  $ch = curl_init('${url}');
  curl_setopt_array($ch, [
    CURLOPT_POST => true, CURLOPT_POSTFIELDS => $body, CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 8,
    CURLOPT_HTTPHEADER => ['Content-Type: application/json', 'X-Mahal-Signature: ' . hash_hmac('sha256', $body, getenv('MAHAL_KEY'))],
  ]);
  curl_exec($ch);
  $ok = curl_getinfo($ch, CURLINFO_HTTP_CODE) === 200;
  curl_close($ch);
  return $ok;
}
mahal_send(['test' => true]);

6) NODE.JS
import { createHmac } from 'node:crypto';
export async function mahalSend(data) {
  const body = JSON.stringify(data);
  const r = await fetch('${url}', {
    method: 'POST', body, signal: AbortSignal.timeout(8000),
    headers: { 'Content-Type': 'application/json', 'X-Mahal-Signature': createHmac('sha256', process.env.MAHAL_KEY).update(body).digest('hex') },
  });
  return r.ok;
}
await mahalSend({ test: true });
`;

const guideBtn = ch => h('button', { type: 'button', class: 'btn small', onclick: () => uiCopy('دليل المبرمج: انسخه وابعته للي عامل الموقع.', siteGuide(ch.info.hook)) }, 'انسخ دليل المبرمج');

// المفتاح بيظهر مرة واحدة بعد الربط على طول
export const showSiteKey = key => uiCopy('مفتاح الربط. بيظهر مرة واحدة بس.\nانسخه دلوقتي وحطه في إعدادات السيرفر بتاع الموقع باسم MAHAL_KEY. ماتبعتوش في شات، ولو ضاع دوس «إعادة ربط» ويطلعلك واحد جديد.', key);

export const siteWaiting = ch => h('div', { class: 'shared-key' },
  h('p', { class: 'small' }, 'فاضل تركيب الكود في الموقع: ابعت الدليل للمبرمج، وحط المفتاح في إعدادات السيرفر بتاع الموقع.'), guideBtn(ch),
  h('p', { class: 'muted small' }, 'أول ما الموقع يبعت تجربة أو طلب، الحالة هتبقى «متوصلة» لوحدها.'));
export const siteLive = ch => h('div', {}, guideBtn(ch));
