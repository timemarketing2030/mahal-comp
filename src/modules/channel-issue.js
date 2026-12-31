// إصدار طلبات منصة غير المتجر الأساسي (أمازون وغيرها) + قواعد الإصدار لكل منصة. عام لأي براند وأي منصة.
// «أصدر» بيفتح لوحة فيها كل الطلبات وبيانات المستلم (من المنصة لو بتديها، أو لصقة واحدة بتتوزع على الخانات)، وموافقة واحدة بتطلّع البوليصات كلها.
// اللوحة <dialog> لوحدها عشان التحديث التلقائي للشاشة مايمسحش اللي بيتكتب فيها. التنفيذ كله على السيرفر (channelPlan / channelShip في functions/src/bundles.js).
import { h, empty } from '../core/ui.js';
import { curSign } from '../core/currency.js';
import { uiConfirm, uiCopy, uiError, uiRows } from '../core/dialog.js';
import { RULE_GROUPS, rulesOf } from '../core/rules.js';
import { CONNECTORS } from '../connectors/index.js';
import { FILL_NAME, canFill, fillCode, setFillPanel } from './order-fill.js';
import { itemPic, ourName, itemOpts } from './order-items.js';
import { CARRIERS, carrierOf, channelRules, matchCity, missingOf, parseAddress } from '../shared/channel-issue-model.js';

export const chLabel = c => CONNECTORS[c]?.name || c;
export const chIcon = c => `${CONNECTORS[c]?.icon || ''} ${chLabel(c)}`.trim();
// محدش اختار «البوليصة منين» وشركتها الافتراضية مش متوصلة = البوليصة من لوحة المنصة، بدل زرار إصدار مقفول
export const rulesFor = (brand, channel) => {
  const all = rulesOf(brand), R = channelRules(all, channel), own = carrierOf(R);
  return own && !all.channels?.[channel]?.shipBy && !(brand.channels || []).some(c => c.type === own && ['live', 'on'].includes(c.status)) ? { ...R, shipBy: 'platform' } : R;
};
// طلبات منصة لسه مستنية شغل مننا: مفتوحة، بنشحنها إحنا (مش FBA/FBN)، ومش في تجميعة ولا ليها بوليصة من هنا. نفس الحساب في شاشة التجهيز و«صفحتي»
const OPEN = ['new', 'on_hold', 'preparing'], SELF = ['AFN', 'FBN'];
export const ourOpen = orders => (orders || []).filter(o => o.channel !== 'salla' && OPEN.includes(o.status) && !SELF.includes(Object.values(o.ext || {})[0]?.fulfillment));
export function waitingOf(open, bundles, c, own) {
  const out = new Set((bundles || []).filter(b => b.channel === c).flatMap(b => b.orders.filter(o => b.status === 'open' || o.tracking || !own).map(o => String(o.ref))));
  return (open || []).filter(o => o.channel === c && !out.has(String(o.number)));
}
const count = n => n === 1 ? 'طلب واحد' : n === 2 ? 'طلبين' : n <= 10 ? `${n} طلبات` : `${n} طلب`;
const labels = n => n === 1 ? 'بوليصة واحدة' : n === 2 ? 'بوليصتين' : n <= 10 ? `${n} بوليصات` : `${n} بوليصة`;

// ===== لوحة الإصدار =====
// only: أرقام طلبات معينة (null = كل الجاهز). بترجّع اللي اتصدر [{ number, awb, confirm }]
export function issuePanel({ store, brand, channel, only = null }) {
  const nm = chLabel(channel), done = [];
  const carrier = CARRIERS[rulesFor(brand, channel).shipBy] || CARRIERS.aramex;
  let plan = null, cities = [], rows = [], busy = false, timer = null;
  return new Promise(resolve => {
    const body = h('div', { class: 'ci-body' }, h('div', { class: 'loading' }, `بيجهّز طلبات ${nm} وبيانات العملاء…`)), foot = h('div', { class: 'ci-foot' });
    const d = h('dialog', { class: 'ci', 'aria-label': `إصدار طلبات ${nm}`, oncancel: e => { if (busy) e.preventDefault(); }, onclose: () => { clearTimeout(timer); setFillPanel(null); d.remove(); resolve(done); } },
      h('div', { class: 'ci-head' }, h('h3', {}, `🚀 إصدار ${chIcon(channel)}`), h('button', { type: 'button', class: 'btn small', onclick: () => close() }, 'إغلاق')), body, foot);
    const close = async () => {
      if (busy) return;
      if (rows.some(r => r.typed && !r.awb) && !await uiConfirm('تقفل من غير ما تصدر؟ البيانات اللي لصقتها أو عدّلتها مش هتتحفظ.', { ok: 'اقفل', cancel: 'كمّل' })) return;
      d.close();
    };
    document.body.append(d); d.showModal();

    const note = (cls, ...x) => h('div', { class: 'ci-note ' + cls }, ...x);
    const picked = () => rows.filter(r => r.on.checked && !r.awb);
    const good = () => picked().filter(r => !r.gap().length);

    function makeRow(o) {
      const inp = (label, value, x = {}) => h('input', { value: value ?? '', 'aria-label': label, autocomplete: 'off', oninput: () => { r.typed = true; r.check(); }, ...x });
      const f = { name: inp('اسم المستلم', o.to.name), phone: inp('الجوال', o.to.phone, { dir: 'ltr', inputmode: 'tel', placeholder: '05…' }),
        city: inp('المدينة', o.to.city, { oninput: () => { r.clash = r.error = ''; r.typed = true; r.check(); }, placeholder: o.city ? `مكتوبة في الطلب: ${o.city}` : cities ? 'اختار من القايمة' : 'اسم المدينة', ...(o.to.country === 'SA' && cities ? { list: 'ci-cities' } : {}) }),
        line: inp('العنوان', o.to.line, { placeholder: 'الحي، الشارع، رقم المبنى' }), cod: inp('تحصيل عند الاستلام', o.cod || 0, { type: 'number', min: 0, step: '0.01', inputmode: 'decimal' }) };
      const field = (label, el, cls = '') => h('label', { class: 'ci-f ' + cls }, h('span', {}, label), el);
      const state = h('div', { class: 'ci-state', role: 'status' });
      const r = { o, f, typed: false, awb: null, error: o.warn || '', clash: '', postCode: o.to.postCode || '',
        on: h('input', { type: 'checkbox', checked: !o.sent && !o.hold, disabled: !!o.hold, 'aria-label': `أصدر الطلب ${o.number}`, onchange: () => r.check() }),
        to: () => ({ name: f.name.value.trim(), phone: f.phone.value.trim(), city: f.city.value.trim(), line: f.line.value.trim(), postCode: r.postCode, country: o.to.country }),
        gap: () => [...(o.had ? [] : missingOf(r.to(), cities)), r.clash && `تأكيد المدينة: العنوان اللي لصقته في ${r.clash} والطلب في ${o.city}. لو ده عنوان الطلب فعلًا اكتب المدينة بنفسك`, !(Number(f.cod.value || 0) >= 0) && 'مبلغ التحصيل'].filter(Boolean),
        set(cls, text) { state.className = 'ci-state ' + cls; state.textContent = text; },
        check() {
          if (r.awb) return;
          const g = r.gap();
          if (o.hold) r.set('bad', '⛔ ' + o.hold);
          else if (!r.on.checked) r.set('', o.sent ? 'اتبعت في تجميعة قبل كده من غير بوليصة من هنا. علّم عليه لو لسه محتاج بوليصة.' : 'مش هيتصدر دلوقتي');
          else if (g.length) r.set('bad', (r.error ? `⚠️ ${r.error}\n` : '') + 'ناقص: ' + g.join('، '));
          else r.set(r.error ? 'bad' : 'ok', r.error ? '⚠️ ' + r.error : o.had ? `✓ ليه بوليصة من لوحة المتجر (${o.had})، وهيدخل التجميعة بيها من غير بوليصة جديدة` : '✓ جاهز للإصدار');
          paintFoot();
        } };
      const box = h('textarea', { rows: 3, dir: 'auto', placeholder: `انسخ «الشحن إلى» كله من صفحة الطلب في ${nm} والصقه`, oninput: () => {
          const p = parseAddress(box.value, { list: cities || [], hint: o.city });
          for (const k of ['name', 'phone', 'city', 'line']) if (p[k]) f[k].value = p[k];
          if (p.postCode) r.postCode = p.postCode;
          r.clash = p.clash; r.typed = true; r.check(); } });
      const paste = o.filled || o.hold || o.had ? null : h('label', { class: 'ci-f wide' }, h('span', {}, '📋 الصق العنوان هنا والخانات تتملي لوحدها'), box);
      r.fill = text => { if (!paste || r.awb || busy) return; box.value = text; box.dispatchEvent(new Event('input')); r.el.scrollIntoView({ block: 'nearest' }); };
      r.el = h('section', { class: 'ci-order' + (o.hold ? ' off' : '') },
        h('div', { class: 'ci-o-head' }, h('label', { class: 'ci-pick' }, r.on, h('b', { dir: 'ltr' }, o.number)),
          h('span', { class: 'chip' }, `${o.total} ${curSign()}`), h('span', { class: 'chip' }, o.cod ? '💵 عند الاستلام' : '✓ مدفوع'),
          // من غير noopener في المنصات اللي ليها زرار «املى»: صفحة الطلب بترجّع البيانات لنفس اللوحة
          o.url ? h('a', { class: 'btn small', href: o.url, target: '_blank', rel: paste && canFill(channel) ? 'opener' : 'noopener' }, `افتحه في ${nm} ↗`) : null),
        h('div', { class: 'ci-items' }, o.items.map(i => h('div', { class: 'ci-item' }, itemPic(store, brand.id, channel, i), h('span', { dir: 'auto' }, i.name, ourName(i), itemOpts(i)), h('b', {}, `× ${i.qty}`)))),
        o.hold || o.had ? null : h('div', { class: 'ci-fields' }, paste, field('اسم المستلم', f.name), field('الجوال', f.phone), field('المدينة', f.city), field(`تحصيل عند الاستلام (${curSign()})`, f.cod), field('العنوان', f.line, 'wide')),
        state);
      return r;
    }

    // زرار المفضلة: بيتركّب مرة واحدة على الكمبيوتر، وبعدها كل طلب بضغطة. اللينك كود ثابت من عندنا، فبيتحط من غير safeHref بتاع h
    function fillHelp() {
      const code = fillCode({ channel, brandId: brand.id, base: location.href });
      const btn = h('a', { class: 'btn small ci-mark', draggable: 'true', onclick: e => { e.preventDefault(); uiCopy('الزرار ده بيتسحب لشريط المفضلة فوق. لو السحب مش شغال، ضيف مفضلة جديدة والصق الكود ده مكان اللينك.', code); } }, `📥 ${FILL_NAME}`);
      btn.setAttribute('href', code);
      return h('details', { class: 'ci-note ci-fill' }, h('summary', {}, `⚡ املى بيانات ${nm} بضغطة`),
        h('ol', {}, h('li', {}, 'مرة واحدة بس، من الكمبيوتر: اسحب الزرار ده لشريط المفضلة (Ctrl+Shift+B بيظهره). ', btn),
          h('li', {}, `لكل طلب: دوس «افتحه في ${nm}»، ومن صفحة الطلب دوس الزرار من المفضلة. الخانات هنا هتتملي والصفحة هتقفل لوحدها.`)),
        h('p', {}, 'مش هيصدر حاجة لوحده: راجع البيانات ودوس «أصدر» بنفسك.'));
    }

    function paintFoot() {
      const p = picked(), g = good(), n = g.filter(r => !r.o.had).length, left = p.length - g.length;
      foot.replaceChildren(...[
        left && !busy ? h('div', { class: 'small muted' }, `${count(left)} لسه بياناته ناقصة ومش هيتصدر.`) : null,
        done.length && !p.length ? h('button', { type: 'button', class: 'btn primary ci-go', onclick: () => d.close() }, 'تمام، افتح التجميعة')
          : h('button', { type: 'button', class: 'btn primary ci-go', disabled: busy || !g.length || plan.from.missing.length > 0, onclick: run }, busy ? '⏳ بيصدر…' : n || !g.length ? `🚀 أصدر ${labels(n)}` : `ضيف ${count(g.length)} للتجميعة`)].filter(Boolean));
    }

    async function run() {
      const go = good(); if (!go.length) return;
      const fresh = go.filter(r => !r.o.had).length;
      const cod = go.reduce((n, r) => n + (Number(r.f.cod.value) || 0), 0);
      if (!await uiConfirm(fresh ? `تصدر ${labels(fresh)} ${carrier.name} لطلبات ${nm}؟ هتتحسب على حساب ${carrier.name} بتاع ${brand.name}، وتدخل تجميعة ${nm}.` : `تضيف ${count(go.length)} للتجميعة بالبوليصة اللي طلعت من لوحة المتجر؟`, { ok: fresh ? `أصدر ${labels(fresh)}` : 'ضيفهم للتجميعة',
        body: [uiRows(fresh ? 'هيدخل التجميعة' : 'هيتضاف', go.map(r => ({ title: r.f.name.value.trim(), sub: `طلب ${r.o.number}` + (r.o.had ? ' · بوليصته طالعة من المتجر' : ''), tag: cities && matchCity(r.f.city.value, cities) || r.f.city.value }))),
          cod ? h('p', { class: 'mdlg-note' }, `💵 ${carrier.name} هتحصّل ${+cod.toFixed(2)} ${curSign()} عند الاستلام.`) : null] })) return;
      busy = true; d.classList.add('busy'); rows.forEach(r => r.el.toggleAttribute('inert', true)); paintFoot();
      for (const r of go) { // واحدة واحدة: لو واحدة وقعت الباقي بيكمّل
        r.error = ''; r.set('wait', '⏳ بيطلّع البوليصة…'); r.el.scrollIntoView({ block: 'nearest' });
        try {
          const x = await store.call('bundles', { brandId: brand.id, action: carrier === CARRIERS.aramex ? 'aramexShip' : 'channelShip', channel, number: r.o.number, to: r.to(), cod: Number(r.f.cod.value) || 0 });
          r.awb = x.awb; done.push({ number: r.o.number, awb: x.awb, bundle: x.bundle, confirm: x.confirm });
          r.on.disabled = true; r.el.classList.add('done'); r.el.querySelector('.ci-fields')?.remove();
          r.set(x.confirm && !x.confirm.ok || x.storeNote ? 'bad' : 'ok', `✓ البوليصة ${x.awb} دخلت التجميعة` + (x.confirm ? x.confirm.ok ? `، والشحن اتأكد على ${nm}` : `\n⚠️ تأكيد الشحن على ${nm} ماتمش: ${x.confirm.error}. الزرار في التجميعة بيعيده.` : '') + (x.storeNote ? `\n⚠️ ${x.storeNote}` : ''));
        } catch (e) { r.error = e.message; }
      }
      busy = false; d.classList.remove('busy'); rows.forEach(r => { r.el.toggleAttribute('inert', false); r.check(); }); paintFoot();
    }

    (async () => {
      try { plan = await store.call('bundles', { brandId: brand.id, action: 'channelPlan', channel }); }
      catch (e) { plan = null; body.replaceChildren(empty('⚠️ ' + e.message)); return; }
      if (!plan?.orders) { body.replaceChildren(empty('⚠️ السيرفر لسه ماتحدّثش للإصدار بالشكل ده. جرّب بعد ما التحديث ينزل.')); return; }
      const list = plan.orders.filter(o => !only || only.includes(o.number));
      if (!list.length) { body.replaceChildren(empty(`مفيش طلبات ${nm} محتاجة بوليصة دلوقتي ✓`)); return; }
      cities = plan.cityFree ? null : plan.cities; // null = الشركة مالهاش قايمة، والسيرفر بيتأكد من المدينة
      rows = list.map(makeRow);
      const hand = list.some(o => !o.filled && !o.hold && !o.had);
      body.replaceChildren(...[
        plan.from.missing.length ? note('bad', h('b', {}, 'مش هينفع نصدر: عنوان المحل ناقص. '), `${plan.from.missing.join('، ')}. اكتبه من الإدارة، قواعد الشغل، «🚚 شركات الشحن».`) : null,
        hand && plan.auto?.why === 'error' ? note('bad', `${nm} ماردتش ببيانات العملاء (${plan.auto.error}). الصقها بنفسك، أو اقفل وجرّب بعد شوية.`)
          : hand ? note('', `${nm} مش بتبعت للمنصة اسم العميل وجواله وعنوانه، فالصقهم مرة واحدة لكل طلب${canFill(channel) ? '، أو املاهم بالزرار اللي تحت' : ''}. لو الصلاحية اتفتحت الخانات هتيجي مليانة لوحدها.`) : null,
        hand && canFill(channel) ? fillHelp() : null,
        h('datalist', { id: 'ci-cities' }, (cities || []).map(c => h('option', { value: c }))), ...rows.map(r => r.el)].filter(Boolean));
      rows.forEach(r => r.check()); paintFoot();
      const lost = setFillPanel({ channel, fill: (number, text) => { const r = rows.find(x => x.o.number === number); r?.fill(text); return !!r; } });
      if (lost.length) body.prepend(note('bad', `بيانات الطلب ${lost.join('، ')} وصلت، بس الطلب مش في القايمة. يا إما اتصدر قبل كده، يا إما لسه مانزلش من ${nm}: دوس «حدّث من ${nm}» وجرّب تاني.`));
    })();
  });
}

// ===== قواعد الإصدار لكل منصة =====
const BASE = Object.fromEntries(RULE_GROUPS.flatMap(g => g.rules.map(r => [r.id, r])));
const STORE_IDS = ['issueWho', 'issueDays', 'bank', 'bankTeam', 'cod', 'fraud', 'international', 'gift', 'address', 'pickup', 'lateHours'];
const OWN_STORES = ['woocommerce', 'zid', 'shopify']; // متاجر البراند نفسه: الفلوس بتوصله هو، فالتحويل البنكي وارد
export function channelRuleList(channel) {
  if (channel === 'salla') return STORE_IDS.map(id => BASE[id]);
  return [
    // أمازون بترفض تأكيد الشحن بشركة مش في قايمتها، فسحاب مش اختيار هناك
    { id: 'shipBy', label: 'البوليصة بتطلع منين', options: [...Object.entries(CARRIERS).filter(([k]) => k !== 'logestechs' || channel !== 'amazon').map(([k, c]) => [k, `من هنا ب${c.acc} بتاع البراند`]), ['platform', 'من لوحة المنصة نفسها، وهنا بنجمّع الطلبات بس']] },
    BASE.issueWho, BASE.issueDays,
    OWN_STORES.includes(channel) ? { ...BASE.bank, options: [['hold', 'مايتجهزش لحد ما اللي بيصدر يأكد إن الفلوس وصلت'], ['issue', 'يتصدر عادي']] } : null,
    { ...BASE.cod, options: [['issue', 'يتصدر والمبلغ يتحصّل عند الاستلام'], ['review', 'يستنى مراجعة اللي بيصدر الأول'], ['hold', 'مايتصدرش']] },
    { ...BASE.international, options: [['hold', 'مايتصدرش'], ['issue', 'يتصدر عادي']] },
    channel === 'amazon' ? { ...BASE.amazonConfirm, label: 'تأكيد الشحن على أمازون بعد البوليصة', options: [['auto', 'لوحده برقم التتبع'], ['off', 'يدوي من لوحة أمازون']] } : null,
    { id: 'platformInvoice', label: 'فاتورة المنصة مع الطرد', options: [...(channel === 'woocommerce' ? [['make', 'المنصة تعملها من بيانات الطلب في المتجر']] : []), ['need', 'لازم تترفع قبل ما التجميعة تكمل'], ['off', 'مش مطلوبة']] },
    { id: 'invoicePages', label: 'طباعة فاتورة المنصة', options: [['one', 'نسخة عربي واحدة، وكل صفحتين على ورقة'], ['ar', 'نسخة عربي واحدة بحجمها الكامل'], ['all', 'الملف كله زي ما نزل (كل النسخ)']] },
    channel === 'amazon' ? { id: 'shipWarn', label: 'تنبيه قبل ميعاد الشحن (وقبله بـ4 ساعات أو أقل بيروح للمدير والمالك)', options: [['24', 'قبلها بـ24 ساعة'], ['12', 'قبلها بـ12 ساعة'], ['6', 'قبلها بـ6 ساعات'], ['off', 'من غير مراقبة']] } : null,
    { id: 'shipWeight', type: 'number', label: 'وزن الشحنة على البوليصة (كيلو)' }, BASE.lateHours,
    { id: 'steps', type: 'text', label: 'خطوات تجهيز المنصة اللي بتظهر فوق الطلبات' },
  ].filter(Boolean);
}
// خطوات المنصة: اللي مكتوب في قواعدها، وإلا سطرها في القاعدة العامة channelSteps
export const stepsOf = (R, channel) => { if (R.steps) return R.steps;
  const line = String(R.channelSteps || '').split('\n').find(l => l.split('=>')[0].trim().toLowerCase() === channel); return line ? line.split('=>').slice(1).join('=>').trim() : ''; };
const optText = (r, v) => r.options?.find(([k]) => k === v)?.[1] || (v === '' || v == null ? 'مش محدد' : String(v));

// بترجّع true لو اتحفظ تغيير. الحفظ لمدير النظام بس (مستند البراند)، والباقي بيشوفها.
export function rulesPanel({ store, brand, channel, canEdit }) {
  const R = rulesFor(brand, channel), list = channelRuleList(channel), val = r => r.id === 'steps' ? stepsOf(R, channel) : R[r.id] ?? r.def ?? '';
  return new Promise(resolve => {
    let saved = false;
    const input = r => r.options ? h('select', {}, r.options.map(([v, l]) => h('option', { value: v, selected: val(r) === v }, l)))
      : r.type === 'number' ? h('input', { type: 'number', min: 0, step: 'any', inputmode: 'decimal', value: val(r) }) : h('textarea', { rows: 4, dir: 'auto' }, val(r));
    const els = new Map(list.map(r => [r, canEdit ? input(r) : h('div', { class: 'ci-val' }, optText(r, val(r)))]));
    const d = h('dialog', { class: 'ci', 'aria-label': `قواعد إصدار ${chLabel(channel)}`, onclose: () => { d.remove(); resolve(saved); } },
      h('div', { class: 'ci-head' }, h('h3', {}, `⚙️ قواعد إصدار ${chIcon(channel)}`), h('button', { type: 'button', class: 'btn small', onclick: () => d.close() }, 'إغلاق')),
      h('div', { class: 'ci-body' },
        h('p', { class: 'muted small' }, (channel === 'salla' ? 'القواعد دي على طلبات سلة، والمنصات التانية بتبدأ منها.' : `القواعد دي على طلبات ${chLabel(channel)} بس، ومابتغيّرش أي منصة تانية.`) + (canEdit ? '' : ' التعديل لمدير النظام.')),
        h('div', { class: 'ci-fields' }, list.map(r => h('label', { class: 'ci-f wide' }, h('span', {}, r.label), els.get(r)))),
        channel === 'salla' && canEdit ? h('a', { class: 'small', href: `#/${brand.id}/brandadmin/system`, onclick: () => d.close() }, 'باقي القواعد (شركات الشحن والفواتير والرسايل) في إدارة البراند ←') : null),
      canEdit ? h('div', { class: 'ci-foot' }, h('button', { type: 'button', class: 'btn primary ci-go', onclick: async e => {
        const btn = e.currentTarget, patch = {};
        for (const [r, el] of els) { const v = r.type === 'number' ? Number(el.value) : el.value.trim();
          if (r.type === 'number' && !(v > 0)) return uiError(`«${r.label}» لازم يبقى رقم أكبر من صفر.`);
          if (String(v) !== String(val(r))) patch[r.id] = v; }
        if (!Object.keys(patch).length) return d.close();
        const old = brand.rules, base = old || {};
        brand.rules = channel === 'salla' ? { ...base, ...patch } : { ...base, channels: { ...(base.channels || {}), [channel]: { ...(base.channels?.[channel] || {}), ...patch } } };
        btn.disabled = true;
        try { await store.saveBrand(brand, `${brand.name}: قواعد إصدار ${chLabel(channel)} — ${list.filter(r => r.id in patch).map(r => r.label).join('، ')}`); saved = true; d.close(); }
        catch (x) { brand.rules = old; btn.disabled = false; uiError(x.message); }
      } }, 'احفظ القواعد')) : null);
    document.body.append(d); d.showModal();
  });
}
