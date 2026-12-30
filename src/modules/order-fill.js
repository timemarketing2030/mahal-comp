// «املى من صفحة الطلب»: زرار بيتحط في شريط المفضلة، وبيتداس من صفحة الطلب على المنصة (زي أمازون) فينقل بيانات المستلم للوحة الإصدار.
// للمنصات اللي مابتبعتش العنوان بالـ API. البيانات بتعدّي بين تابين في نفس المتصفح (postMessage) ومابتتكتبش في لينك ولا بتتحفظ.
// صفحة الطلب بتاعة كل منصة (العناوين المسموحة وأماكن البيانات) في orderPage جوه src/connectors/index.js.
import { CONNECTORS } from '../connectors/index.js';

export const FILL_NAME = 'املى في Mahal Comp';
export const canFill = channel => !!CONNECTORS[channel]?.orderPage;

// الكود اللي بيشتغل جوه صفحة المنصة نفسها: لوحده تمامًا، مايعتمدش على أي حاجة من ملفاتنا. الشرح بيطلع في شريط لأن dialog.js مش موجود هناك.
function onOrderPage(c) {
  const one = s => { const e = document.querySelector(s); return e ? e.innerText.trim() : ''; };
  const say = (t, bad) => { let b = document.getElementById('mahal-fill'); if (!b) { b = document.createElement('div'); b.id = 'mahal-fill'; document.body.appendChild(b); }
    b.style.cssText = 'position:fixed;top:16px;left:50%;transform:translateX(-50%);z-index:2147483647;max-width:90vw;padding:12px 18px;border-radius:12px;font:600 15px sans-serif;direction:rtl;color:#fff;background:' + (bad ? '#a4262c' : '#1f6b3a'); b.textContent = t; clearTimeout(b.t); b.t = setTimeout(() => b.remove(), 8000); };
  const number = (location.pathname.match(new RegExp(c.number)) || [])[0], addr = one(c.address), name = one(c.name), phone = one(c.phone);
  if (!c.origins.includes(location.origin) || !number) return say('افتح صفحة الطلب نفسه الأول، وبعدها دوس الزرار.', 1);
  if (!addr) return say('العنوان لسه ماظهرش في الصفحة. استنى ثانية ودوس تاني.', 1);
  const msg = { mahalFill: 1, channel: c.channel, brand: c.brand, number, text: [addr.includes(name) ? '' : name, addr, phone].filter(Boolean).join('\n') };
  let got = false, timer = null;
  const send = w => { try { w.postMessage(msg, c.home); } catch (e) { /* التاب اتقفل */ } };
  const on = e => { if (e.origin !== c.home || !e.data || e.data.mahalGot !== number) return; got = true; clearInterval(timer); removeEventListener('message', on); say('✓ البيانات وصلت Mahal Comp'); if (e.source === opener) setTimeout(() => close(), 600); };
  addEventListener('message', on);
  if (opener) send(opener); // الصفحة اتفتحت من لوحة الإصدار: البيانات بترجع لنفس اللوحة
  setTimeout(() => {
    if (got) return;
    const w = open(c.link + encodeURIComponent('fill:' + c.channel + ':' + number), 'mahal_fill');
    if (!w) return say('المتصفح منع فتح Mahal Comp. اسمح بالنوافذ المنبثقة للموقع ده ودوس تاني.', 1);
    let n = 0; timer = setInterval(() => { if (w.closed || ++n > 240) clearInterval(timer); else send(w); }, 700);
  }, opener ? 700 : 0);
}

export function fillCode({ channel, brandId, base }) {
  const p = CONNECTORS[channel].orderPage, u = new URL(base);
  const c = { ...p, channel, brand: brandId, home: u.origin, link: `${u.origin}${u.pathname}#/${brandId}/fulfillment/` };
  return 'javascript:' + encodeURIComponent(`(${onOrderPage})(${JSON.stringify(c)})`);
}

// رسالة سليمة من صفحة الطلب بتاعة منصة نعرفها، وإلا null
export function readFill(e, brandId) {
  const d = e?.data; if (d?.mahalFill !== 1 || typeof d.channel !== 'string' || !Object.hasOwn(CONNECTORS, d.channel)) return null;
  const p = CONNECTORS[d.channel].orderPage;
  if (!p?.origins.includes(e.origin) || d.brand !== brandId || typeof d.number !== 'string' || typeof d.text !== 'string') return null;
  if (!new RegExp(`^(?:${p.number})$`).test(d.number) || !d.text.trim() || d.text.length > 1500) return null;
  return { channel: d.channel, number: d.number, text: d.text };
}

// اللي وصل ولسه مادخلش لوحة: في الذاكرة بس لحد ما اللوحة تفتح
const waiting = new Map(); let live = null, brandId = null, open_ = null;
const take = f => live?.channel === f.channel && live.fill(f.number, f.text);
// open(channel): بيانات وصلت ومفيش لوحة مفتوحة، فالشاشة تفتحها
export function listenFill(id, open) {
  open_ = open;
  if (brandId !== id) waiting.clear();
  if (!brandId) addEventListener('message', e => {
    const f = readFill(e, brandId); if (!f) return;
    e.source?.postMessage({ mahalGot: f.number }, e.origin);
    if (take(f)) return;
    waiting.set(`${f.channel}:${f.number}`, f); if (!fillOpen()) open_?.(f.channel);
  });
  brandId = id;
}
// لوحة الإصدار فتحت (panel = { channel, fill }) أو قفلت (null). بترجّع أرقام اللي وصلت بياناته ومالوش مكان في اللوحة
export function setFillPanel(panel) {
  live = panel; if (!panel) return [];
  const left = [];
  for (const [k, f] of waiting) if (f.channel === panel.channel) { waiting.delete(k); if (!panel.fill(f.number, f.text)) left.push(f.number); }
  return left;
}
// من الـ DOM مش من live: اللوحة بتبقى مفتوحة ولسه بتحمّل الطلبات، وساعتها ماتتفتحش تانية فوقها
export const fillOpen = () => !!document.querySelector('dialog.ci');
