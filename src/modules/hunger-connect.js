// ربط هنقرستيشن: المنصة بتتسجّل عندهم مرة واحدة (مدير النظام)، وبعدها أي براند بيكتب رقم فرعه ويبعت رسالة التفعيل.
import { h } from '../core/ui.js';
import { uiCopy } from '../core/dialog.js';

const FORM = 'https://developers.deliveryhero.com/documentation/pos.html#request-credentials';
const PORTAL = 'https://partner-app.hungerstation.com';

// جوه خانة الربط: جاهزة، أو خطوات التسجيل لمدير النظام. go = زرار «جرّب واربط»، مقفول لحد ما التسجيل يخلص
export function hungerAppBox({ store, b, admin, go }) {
  const box = h('div', {}, h('p', { class: 'muted small' }, 'بيحمّل…')), msg = h('p', { class: 'small err' });
  const act = async (btn, d) => { btn.disabled = true; msg.textContent = ''; try { paint(await store.call('hungerApp', { brandId: b.id, ...d })); } catch (e) { msg.textContent = '⚠️ ' + e.message; btn.disabled = false; } };
  const paint = r => {
    go.disabled = !r.ready;
    if (r.ready) return box.replaceChildren(h('p', { class: 'muted small' }, '✅ المنصة متسجّلة عند هنقرستيشن. اكتب رقم الفرع ودوس «جرّب واربط».'));
    if (!admin) return box.replaceChildren(h('p', { class: 'small err' }, '⚠️ المنصة لسه مستنية موافقة هنقرستيشن على التسجيل. كلّم مدير النظام.'));
    const text = h('textarea', { rows: 4, dir: 'ltr', class: 'no-dialect', autocomplete: 'off', spellcheck: 'false', 'aria-label': 'رسالة هنقرستيشن أو السر', style: 'width:100%' });
    const key = h('button', { type: 'button', class: 'btn small', onclick: () => act(key, { action: 'key' }) }, 'اعمل مفتاح التسجيل'), ok = h('button', { type: 'button', class: 'primary', onclick: () => act(ok, { action: 'save', text: text.value }) }, 'سجّل البيانات');
    box.replaceChildren(h('div', { class: 'shared-key' }, h('b', { class: 'small' }, 'تسجيل المنصة (مرة واحدة لكل البراندات)'),
      h('ol', { class: 'small' },
        h('li', {}, r.publicKey ? h('button', { type: 'button', class: 'btn small', onclick: () => uiCopy('مفتاح التسجيل (PGP Key): انسخه وحطه في طلب هنقرستيشن.', r.publicKey) }, 'انسخ مفتاح التسجيل') : key),
        h('li', {}, 'قدّم ', h('a', { href: FORM, target: '_blank', rel: 'noopener' }, 'طلب بيانات الربط'), '، واختار HungerStation، وحط المفتاح في خانة PGP Key.'),
        h('li', {}, 'لما يوافقوا ابعتلهم عنوان الاستقبال (Plugin URL): ', h('button', { type: 'button', class: 'link', onclick: () => uiCopy('عنوان الاستقبال (Plugin URL)', r.url) }, 'انسخ العنوان')),
        h('li', {}, 'الزق هنا الرسالة المتشفّرة اللي هيبعتوها، أو السر (Secret) لوحده:', text, ok)), msg));
  };
  go.disabled = true;
  store.call('hungerApp', { brandId: b.id }).then(paint, e => box.replaceChildren(h('p', { class: 'small err' }, '⚠️ ' + e.message)));
  return box;
}

// بعد الربط: رسالة التفعيل اللي المطعم بيبعتها لهنقرستيشن. الحالة بتبقى «متوصلة» لوحدها مع أول طلب
export function hungerWaiting(ch) {
  const ids = ch.info?.vendors || [], rem = ch.info?.remoteIds || [];
  const text = ['السلام عليكم،', 'نرجو تفعيل الربط غير المباشر (POS Integration – Indirect Flow) مع نظام Mahal Comp للفروع التالية:',
    ...ids.map((v, i) => `- Vendor ID: ${v}  |  Remote ID: ${rem[i] || ''}`), 'مع الإبقاء على استقبال الطلبات وقبولها من جهاز هنقرستيشن كما هو. وشكرًا.'].join('\n');
  return h('div', { class: 'shared-key' }, h('p', { class: 'small' }, 'فاضل تفعيل الفرع من هنقرستيشن: انسخ الرسالة وابعتها لمندوبك، أو من ', h('a', { href: PORTAL, target: '_blank', rel: 'noopener' }, 'لوحة الشركاء'), ' (المساعدة، استفسارات عامة).'),
    h('button', { type: 'button', class: 'btn small', onclick: () => uiCopy('رسالة التفعيل لهنقرستيشن', text) }, 'انسخ رسالة التفعيل'),
    h('p', { class: 'muted small' }, 'مع أول طلب الحالة هتبقى «متوصلة» لوحدها. ولحد وقتها اكتب مبيعاته في «يومية المبيعات».'));
}
