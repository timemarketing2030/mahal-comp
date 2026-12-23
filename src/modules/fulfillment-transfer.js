// رسالة المالك لتأكيد التحويل البنكي: باللهجة السعودية، ومعاها تاريخ التحويل وصورة الإيصال من طلب سلة.
// سلة مابتسجّلش يوم التحويل نفسه، فالخانة بتبدأ بتاريخ الطلب واللي بيبعت بيراجعها على الإيصال.
import { curSign } from '../core/currency.js';
import { h } from '../core/ui.js';
import { toFile, saveFiles } from './fulfillment-files.js';

const riyadhDay = iso => { const d = new Date(iso); return isNaN(d) ? '' : new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Riyadh' }).format(d); };
const longDay = day => new Intl.DateTimeFormat('ar-SA-u-ca-gregory-nu-latn', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(day + 'T12:00:00Z'));

export function ownerText({ ref, customer, total, day, receipt }) {
  return ['السلام عليكم ورحمة الله 🌿', 'طال عمرك، عندنا تحويل بنكي ننتظر تأكيدك:', '', `رقم الطلب: ${ref}`, customer ? `العميل: ${customer}` : '', total ? `المبلغ: ${total} ${curSign()}` : '', day ? `تاريخ التحويل: ${longDay(day)}` : '',
    receipt ? 'الإيصال مرفق مع الرسالة.' : '', '', 'تكرّم علينا وأكّد لنا، وصلك المبلغ؟ 🙏'].filter((l, i, a) => l || (a[i - 1] && i)).join('\n');
}

// واتساب بيعتبر صور webp ملصقات، فالإيصال بيتحوّل JPG
async function receiptFile({ data, type, ref }) {
  const f = toFile(data, `إيصال ${ref}.${type === 'application/pdf' ? 'pdf' : 'img'}`, type);
  if (type === 'application/pdf') return f;
  const img = await createImageBitmap(f), c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
  const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0);
  return new File([await new Promise(r => c.toBlob(r, 'image/jpeg', .92))], `إيصال ${ref}.jpg`, { type: 'image/jpeg' });
}

// cache: بيفضل بين إعادات الرسم عشان الإيصال مايتحمّلش تاني والتاريخ المكتوب مايضيعش
export function ownerBox(p, { cache, fetchReceipt, phone, wa, copy, toast, isMobile, open = false }) {
  const ref = String(p.ref), s = cache.get(ref) || { day: riyadhDay(p.at), state: 'idle', open }; cache.set(ref, s);
  const body = h('div', { class: 'ff-owner' });
  const text = () => ownerText({ ref, customer: p.customer, total: p.total, day: s.day, receipt: !!s.file });
  const load = async () => {
    s.state = 'loading'; paint();
    try { const r = await fetchReceipt(p); s.file = r.data ? await receiptFile({ ...r, ref }) : null; s.state = s.file ? 'ok' : 'none'; if (s.file) s.url = URL.createObjectURL(s.file); }
    catch (e) { s.state = 'error'; s.err = e.message; }
    paint();
  };
  const send = async () => {
    if (!s.file) return window.open(wa(phone, text()), '_blank', 'noopener');
    if (isMobile && navigator.canShare?.({ files: [s.file] })) {
      // بعض الأجهزة بتشيل النص لما يكون معاه صورة، فبيتنسخ كمان
      navigator.clipboard?.writeText(text()).catch(() => null);
      try { await navigator.share({ files: [s.file], text: text() }); return; } catch (e) { if (e.name === 'AbortError') return; }
    }
    saveFiles([s.file]); window.open(wa(phone, text()), '_blank', 'noopener'); toast('⬇️ الإيصال نزل على الجهاز، ارفقه في نفس المحادثة');
  };
  const msg = h('div', { class: 'ff-msg-text' });
  function paint() {
    msg.textContent = text();
    const day = h('input', { type: 'date', value: s.day, onchange: e => { s.day = e.target.value; msg.textContent = text(); } });
    body.replaceChildren(...[
      h('label', { class: 'ff-day small' }, 'تاريخ التحويل', day, h('span', { class: 'muted' }, s.file ? 'ده تاريخ الطلب. راجعه على الإيصال وغيّره لو مختلف.' : 'ده تاريخ الطلب. غيّره لو التحويل كان في يوم تاني.')),
      s.state === 'loading' ? h('div', { class: 'muted small' }, '⏳ بيجيب الإيصال من سلة…') : null,
      s.state === 'none' ? h('div', { class: 'small ff-warn' }, '⚠️ مفيش إيصال مرفوع على الطلب ده في سلة. الرسالة هتتبعت من غيره.') : null,
      s.state === 'error' ? h('div', { class: 'small ff-warn' }, '⚠️ الإيصال ماتحمّلش: ' + s.err + ' ', h('button', { class: 'btn small', onclick: load }, 'جرّب تاني')) : null,
      s.file ? h('a', { class: 'ff-receipt', href: s.url, target: '_blank', rel: 'noopener', title: 'افتح الإيصال' }, s.file.type === 'application/pdf' ? '📄 افتح الإيصال' : h('img', { src: s.url, alt: 'إيصال التحويل' })) : null,
      msg,
      h('div', { class: 'ff-files' }, h('button', { class: 'btn small primary', disabled: s.state === 'loading', onclick: send }, s.file ? '📲 ابعت الرسالة والإيصال' : '📲 افتح واتساب'),
        h('button', { class: 'btn small', onclick: () => copy(text(), 'الرسالة') }, '📋 نسخ'))].filter(Boolean));
  }
  paint();
  const d = h('details', { class: 'ff-msg', ontoggle: () => { s.open = d.open; if (d.open && s.state === 'idle') load(); } }, h('summary', {}, '💬 رسالة المالك (تأكيد التحويل)' + (phone ? '' : ' — رقمه مش متسجل في القواعد')), body);
  if (s.open) d.open = true;
  return d;
}
