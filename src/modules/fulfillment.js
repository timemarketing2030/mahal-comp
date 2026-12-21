// تجهيز الطلبات — شاشة المنصة نفسها (مناسبة للموبايل).
// الطلبات المستنية الإصدار جاية من المنصة نفسها: سلة متوصلة وبتتسحب كل ربع ساعة (و«حدّث» بيسحب الجديد دلوقتي)،
// وكل طلب بيتفحص بحالته الحقيقية في سلة وقواعد البراند. الإصدار مباشر على سلة من السيرفر، مفيش Claude ولا متصفح.
// التجميعات من المنصة: كل طلب بيتصدر بيدخل التجميعة المفتوحة لقناته، والبوليصات PDF من السيرفر والفواتير بتتطبع من هنا.
// تجميعات لوحة الطلبات القديمة بتفضل ظاهرة تحتها لحد ما تخلص.
import qrcode from '../vendor/qrcode.js';
import { h, empty } from '../core/ui.js';
import { canIssue, rulesOf } from '../core/rules.js';
import { CONNECTORS } from '../connectors/index.js';

const ago = t => { if (!t) return ''; const m = Math.round((Date.now() - new Date(t)) / 60000); return m < 1 ? 'دلوقتي' : m < 60 ? `من ${m} دقيقة` : m < 1440 ? `من ${Math.round(m / 60)} ساعة` : `من ${Math.round(m / 1440)} يوم`; };
const DONE = /حالته في سلة|ليه بوليصة|واتصدر/;
const co = c => String(c || '').replace(/\s*←.*$/, ''); // اللوحة بتكتب «لوجستيك ← سحاب» في نفس الخانة
const now = c => { const m = String(c || '').match(/←\s*(.+)$/); return (m ? m[1] : String(c || '')).trim(); }; // الشركة اللي عليها الطلب دلوقتي

export async function render(ctx) {
  const { brand, store, role, member } = ctx;
  const isMgr = role === 'manager';
  // الإصدار حسب «قواعد الشغل» في البراند (مثلًا مدير النظام بس)، مش أي مدير قسم
  const canIss = canIssue(brand, member, role);
  const R = rulesOf(brand), lateMs = (Number(R.lateHours) || 24) * 3600e3;
  const isLate = p => p.at && Date.now() - new Date(p.at) > lateMs;
  const call = (action, ...args) => store.call('fulfillment', { brandId: brand.id, action, args });
  const root = h('div', { class: 'ff' });
  let plan = null, board = null, mine = null, err = '', at = null, full = false, busy = false, showDone = false;

  const toast = msg => { const t = h('div', { class: 'ff-toast' }, msg); document.body.append(t); setTimeout(() => t.remove(), 3500); };
  const confirmRun = async (text, fn) => { if (!confirm(text)) return; try { busy = true; draw(); await fn(); } catch (e) { toast('⚠️ ' + e.message); } finally { busy = false; await load(); } };

  async function load(fresh = false) {
    const [p, b, bb] = await Promise.allSettled([
      store.call('sallaIssue', { brandId: brand.id, refs: null, dryRun: true, fresh }),
      call('getData'), store.call('bundles', { brandId: brand.id, action: 'list' })]);
    mine = bb.status === 'fulfilled' ? bb.value.bundles || [] : mine;
    if (p.status === 'fulfilled') { plan = p.value.plan || []; err = ''; at = new Date(); } else err = p.reason?.message || 'مقدرتش أقرا الطلبات';
    board = b.status === 'fulfilled' ? b.value : null;
    draw();
  }

  // «أصدر» = إصدار مباشر على سلة من السيرفر: معاينة الأول، وبعد التأكيد بيحوّل الشركة حسب القواعد ويعمل البوليصة.
  async function issue(refs = null, bankConfirmed = []) {
    let pre;
    try { busy = true; draw(); toast('بيجهّز المعاينة من سلة…'); pre = await store.call('sallaIssue', { brandId: brand.id, refs, dryRun: true, bankConfirmed }); }
    catch (e) { toast('⚠️ ' + e.message); busy = false; draw(); return; }
    busy = false; draw();
    const go = pre.plan.filter(p => p.id && !p.skip && p.ok !== false), skip = pre.plan.filter(p => !go.includes(p) && !DONE.test(p.msg || ''));
    const conv = go.filter(p => p.convert).length;
    const lines = [
      go.length ? `هيتصدر ${go.length} طلب على سلة:` : 'مفيش طلبات جاهزة للإصدار دلوقتي.',
      ...go.map(p => `• ${p.ref} — ${p.customer || ''} — ${p.convert ? 'يتحول ' + (p.convertTo || 'الشركة البديلة') + ' (من ' + co(p.courier) + ')' : p.courier ? now(p.courier) + ' (من غير تحويل)' : 'شركة سلة'}`),
      skip.length ? `\nمش هيتصدر (${skip.length}):` : '',
      ...skip.map(p => `• ${p.ref} — ${p.msg || 'مش جاهز'}`),
    ].filter(Boolean).join('\n');
    if (!go.length) { alert(lines); return; }
    await confirmRun(`${lines}\n\n${conv ? `${conv} طلب هيتحول بنفس سعر الشحن. ` : ''}ضغطتك دي هي الموافقة.`, async () => {
      const r = await store.call('sallaIssue', { brandId: brand.id, refs: go.map(p => p.ref), dryRun: false, bankConfirmed });
      const ok = r.plan.filter(p => p.ok), bad = r.plan.filter(p => p.ok === false && !p.skip);
      alert([ok.length ? `✅ اتبعت ${ok.length} طلب لسلة يتعملهم بوليصة، وسلة بتنفذها في ثواني.` : '',
        ...bad.map(p => `⚠️ ${p.ref}: ${p.msg}`)].filter(Boolean).join('\n'));
    });
  }

  // «ابعت الكل»: الملفات بتتحمّل في الخلفية أول ما الشاشة تفتح، فالضغطة تفتح المشاركة (واتساب...) على طول.
  const files = new Map(); // url -> Promise<File>
  const ready = new Map(); // url -> File (بعد ما يخلص)
  const fetchFile = u => {
    if (!files.has(u)) files.set(u, call('getFile', u).then(r => {
      const bin = atob(r.b64), arr = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
      const mime = r.mime || 'application/pdf', ext = { 'application/pdf': '.pdf', 'text/html': '.html', 'image/png': '.png', 'image/jpeg': '.jpg' }[mime] || '.pdf';
      // أندرويد بيرفض مشاركة ملف من غير امتداد (زي «5 بوليصات سلة»)، فبنضيفه
      const name = /\.[a-z0-9]{2,5}$/i.test(r.name || '') ? r.name : (r.name || 'file') + ext;
      const f = new File([arr], name, { type: mime }); ready.set(u, f); return f;
    }).catch(e => { files.delete(u); throw e; }));
    return files.get(u);
  };
  const prefetch = us => us.forEach(u => fetchFile(u).then(f => ready.set(u, f)).catch(() => {}));
  const saveAll = fs => fs.forEach(f => { const url = URL.createObjectURL(f), l = document.createElement('a'); l.href = url; l.download = f.name; l.click(); setTimeout(() => URL.revokeObjectURL(url), 60000); });
  // المشاركة على الموبايل بس: ويندوز بيفتح المشاركة بس واتساب الديسكتوب بيرفض («لا يمكن إرسال الرد»)، فهناك بننزّل الملفات ونفتح واتساب ويب
  const isMobile = navigator.userAgentData?.mobile ?? /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
  const canShareFiles = fs => isMobile && !!navigator.canShare?.({ files: fs });
  async function shareAll(us, btn) {
    const have = us.map(u => ready.get(u));
    if (have.every(Boolean)) { // جاهزين: المشاركة لازم تتنادى في نفس الضغطة
      if (canShareFiles(have)) return navigator.share({ files: have }).catch(e => { if (e.name !== 'AbortError') { toast('⚠️ المشاركة ماشتغلتش (' + e.name + ') — نزّلت الملفات'); saveAll(have); } });
      toast(isMobile ? '⚠️ الجهاز ده مش بيسمح بمشاركة الملفات — نزّلتها' : '⬇️ نزّلت الملفات — ابعتها من واتساب ويب أو الديسكتوب'); if (!isMobile) window.open('https://web.whatsapp.com/', '_blank'); return saveAll(have);
    }
    const t = btn.textContent; btn.textContent = '… بيجهّز الملفات'; btn.disabled = true;
    try { await Promise.all(us.map(fetchFile)); us.forEach(u => files.get(u).then(f => ready.set(u, f))); await Promise.all(us.map(u => files.get(u))); }
    catch (e) { toast('⚠️ ' + e.message); btn.textContent = t; btn.disabled = false; return; }
    btn.disabled = false; btn.textContent = '📤 جاهزين — دوس ابعت'; btn.classList.add('primary');
  }

  async function openFile(u, a) {
    a.textContent = '… بيحمّل';
    try {
      const r = await call('getFile', u);
      const bin = atob(r.b64), arr = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
      const url = URL.createObjectURL(new Blob([arr], { type: r.mime || 'application/pdf' }));
      const l = document.createElement('a'); l.href = url; l.download = r.name || 'file.pdf'; l.target = '_blank'; l.click();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (e) { toast('⚠️ ' + e.message); }
    a.textContent = a.dataset.label;
  }

  // ===== التجميعات من المنصة =====
  const download = (b64, name, type = 'application/pdf') => {
    const bin = atob(b64), u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    const url = URL.createObjectURL(new Blob([u8], { type })), a = h('a', { href: url, download: name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000);
  };
  async function labels(b, btn) {
    btn.disabled = true; const t = btn.textContent; btn.textContent = '⏳ بيجهّز البوليصات…';
    try { const r = await store.call('bundles', { brandId: brand.id, action: 'labels', id: b.id });
      if (r.pdf) download(r.pdf, r.name);
      if (r.missing?.length) alert((r.pdf ? `اتنزّل ${r.pages} صفحة. ` : '') + 'ناقص:\n' + r.missing.join('\n'));
    } catch (e) { toast('⚠️ ' + e.message); } finally { btn.disabled = false; btn.textContent = t; }
  }
  async function invoices(b, btn) {
    btn.disabled = true; const t = btn.textContent; btn.textContent = '⏳ بيجهّز الفواتير…';
    try { const r = await store.call('bundles', { brandId: brand.id, action: 'invoices', id: b.id });
      if (r.invoices?.length) saveAll([await invoicesPdf(r.invoices, b, r.seller)]);
      if (r.missing?.length) toast('ناقص: ' + r.missing.join(' · '));
    } catch (e) { toast('⚠️ ' + e.message); } finally { btn.disabled = false; btn.textContent = t; }
  }
  // «📤 ابعت الكل» للتجميعة: البوليصات PDF + الفواتير (ملف يتفتح ويتطبع) في مشاركة واحدة (واتساب للمجهز).
  // المشاركة لازم تبقى في نفس الضغطة، فأول ضغطة بتجهّز الملفات والتانية بتبعت.
  const bundleFiles = new Map(); // id -> File[]
  const toFile = (b64, name, type) => { const bin = atob(b64), u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i); return new File([u8], name, { type }); };
  async function shareBundle(b, btn) {
    const have = bundleFiles.get(b.id);
    if (have) {
      if (canShareFiles(have)) return navigator.share({ files: have }).catch(e => { if (e.name !== 'AbortError') { toast('⚠️ المشاركة ماشتغلتش (' + e.name + ') — نزّلت الملفات'); saveAll(have); } });
      toast(isMobile ? '⚠️ الجهاز ده مش بيسمح بمشاركة الملفات — نزّلتها' : '⬇️ نزّلت الملفات — ابعتها من واتساب ويب أو الديسكتوب'); if (!isMobile) window.open('https://web.whatsapp.com/', '_blank'); return saveAll(have);
    }
    const t = btn.textContent; btn.disabled = true; btn.textContent = '⏳ بيجهّز الملفات…';
    try {
      const [l, inv] = await Promise.all([store.call('bundles', { brandId: brand.id, action: 'labels', id: b.id }), store.call('bundles', { brandId: brand.id, action: 'invoices', id: b.id })]);
      const fs = [];
      if (l.pdf) fs.push(toFile(l.pdf, /\.pdf$/i.test(l.name || '') ? l.name : (l.name || 'بوليصات') + '.pdf', 'application/pdf'));
      if (inv.invoices?.length) fs.push(await invoicesPdf(inv.invoices, b, inv.seller));
      const gf = await giftFiles(b).catch(e => ({ files: [], missing: ['الإهداءات: ' + e.message] })); fs.push(...gf.files);
      if (!fs.length) throw new Error('مفيش ملفات جاهزة للتجميعة دي');
      const miss = [...(l.missing || []), ...(inv.missing || []), ...gf.missing]; if (miss.length) toast('ناقص: ' + miss.join(' · '));
      bundleFiles.set(b.id, fs); btn.textContent = '📤 جاهزين — دوس ابعت';
    } catch (e) { toast('⚠️ ' + e.message); btn.textContent = t; }
    finally { btn.disabled = false; }
  }
  // ملف الإهداءات: صورة PNG لكل طلب إهداء باسم رقمه (النص والمستلم وصورة الإهداء لو فيه) — قاعدة giftFile
  const loadImg = src => new Promise(ok => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src; });
  function wrap(ctx, text, maxW) {
    const out = [];
    for (const para of String(text).split(/\n+/)) { let line = '';
      for (const w of para.split(/\s+/)) { const t = line ? line + ' ' + w : w; if (ctx.measureText(t).width > maxW && line) { out.push(line); line = w; } else line = t; }
      if (line) out.push(line); }
    return out;
  }
  async function giftCard(g) {
    const W = 1080, H = 1350, c = document.createElement('canvas'); c.width = W; c.height = H;
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, W, H); x.direction = 'rtl'; x.textAlign = 'right'; x.fillStyle = '#222';
    let y = 90; const R0 = W - 70;
    x.font = 'bold 52px Tahoma, sans-serif'; x.fillText('🎁 إهداء — طلب ' + g.ref, R0, y); y += 70;
    x.font = '36px Tahoma, sans-serif'; x.fillStyle = '#555';
    if (g.to?.name || g.to?.phone) { x.fillText('إلى: ' + [g.to.name, g.to.phone].filter(Boolean).join(' · '), R0, y); y += 52; }
    if (g.from) { x.fillText('من: ' + g.from + (g.city ? ' · ' + g.city : ''), R0, y); y += 52; }
    x.fillStyle = '#ddd'; x.fillRect(70, y, W - 140, 3); y += 60; x.fillStyle = '#222';
    x.font = '44px Tahoma, sans-serif';
    const lines = g.texts.length ? g.texts.flatMap(t => wrap(x, t, W - 140)) : ['(مالقيتش نص الإهداء في الطلب — راجع صفحة الطلب)'];
    for (const l of lines.slice(0, 14)) { x.fillText(l, R0, y); y += 62; }
    for (const src of g.images) { const im = await loadImg(src); if (!im) continue;
      const room = H - y - 40; if (room < 150) break; const sc = Math.min((W - 140) / im.width, room / im.height, 1);
      const w = im.width * sc, h = im.height * sc; x.drawImage(im, (W - w) / 2, y + 10, w, h); y += h + 30; }
    const blob = await new Promise(ok => c.toBlob(ok, 'image/png'));
    return new File([blob], g.ref + '.png', { type: 'image/png' });
  }
  async function giftFiles(b) {
    if (R.giftFile === 'off' || !b.orders.some(o => o.gift)) return { files: [], missing: [] };
    const r = await store.call('bundles', { brandId: brand.id, action: 'gifts', id: b.id });
    return { files: await Promise.all((r.gifts || []).map(giftCard)), missing: r.missing || [] };
  }
  async function gifts(b, btn) {
    btn.disabled = true; const t = btn.textContent; btn.textContent = '⏳ بيجهّز الإهداءات…';
    try { const r = await giftFiles(b); if (r.files.length) saveAll(r.files); if (r.missing.length) alert('ناقص:\n' + r.missing.join('\n')); }
    catch (e) { toast('⚠️ ' + e.message); } finally { btn.disabled = false; btn.textContent = t; }
  }

  // الفواتير PDF من غير مكتبات: كل فاتورة بتترسم على صفحة A4 (الكانفاس بيكتب العربي صح) وبتتحط JPEG في ملف PDF
  // QR الزكاة (المرحلة الأولى): TLV للبائع والرقم الضريبي والوقت والإجمالي والضريبة، base64
  function zatcaQr(sellerName, vat, when, total, tax) {
    const enc = new TextEncoder(), parts = [];
    [sellerName, vat, when, Number(total || 0).toFixed(2), Number(tax || 0).toFixed(2)].forEach((v, k) => { const b = enc.encode(String(v)); parts.push(k + 1, b.length, ...b); });
    return btoa(String.fromCharCode(...parts));
  }
  async function invoicePage(i, seller = {}) {
    const W = 1240, H = 1754, c = document.createElement('canvas'); c.width = W; c.height = H;
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, W, H); x.direction = 'rtl'; x.fillStyle = '#222';
    const R0 = W - 80, L0 = 80; let y = 80;
    const F = (sz, b) => `${b ? 'bold ' : ''}${sz}px Tahoma, sans-serif`;
    const txt = (t, xx, font, align = 'right', yy = y) => { x.font = font; x.textAlign = align; x.fillText(String(t ?? ''), xx, yy); };
    const name = R.invoiceSeller || seller.name || brand.name, vat = R.invoiceVat || seller.vat || '';
    // الراس: اللوجو يمين، ونوع الفاتورة والـ QR شمال
    let top = y;
    if (seller.logo) { const im = await loadImg(seller.logo); if (im) { const s2 = Math.min(160 / im.width, 160 / im.height); x.drawImage(im, R0 - im.width * s2, top, im.width * s2, im.height * s2); } }
    txt(name, R0 - (seller.logo ? 190 : 0), F(40, 1), 'right', top + 60);
    if (vat) txt('الرقم الضريبي: ' + vat, R0 - (seller.logo ? 190 : 0), F(26), 'right', top + 105);
    if (seller.cr) txt('السجل التجاري: ' + seller.cr, R0 - (seller.logo ? 190 : 0), F(26), 'right', top + 145);
    const when = i.issuedAt ? new Date(String(i.issuedAt).replace(' ', 'T') + (/[zZ+]/.test(String(i.issuedAt).slice(10)) ? '' : '+03:00')) : new Date();
    if (vat) {
      const q = qrcode(0, 'M'); q.addData(zatcaQr(name, vat, when.toISOString().replace(/\.\d+Z$/, 'Z'), i.total, i.tax)); q.make();
      const n = q.getModuleCount(), cell = Math.floor(190 / n);
      x.fillStyle = '#000'; for (let r = 0; r < n; r++) for (let k = 0; k < n; k++) if (q.isDark(r, k)) x.fillRect(L0 + k * cell, top + r * cell, cell, cell);
      x.fillStyle = '#222';
    }
    y = top + 230;
    x.fillStyle = '#f5f5f5'; x.fillRect(L0, y - 10, W - 160, 150); x.fillStyle = '#222'; y += 40;
    txt(i.type || 'فاتورة ضريبية مبسطة', R0 - 20, F(34, 1)); txt('رقم الفاتورة: ' + (i.number || ''), L0 + 20, F(28), 'left'); y += 48;
    txt('رقم الطلب: ' + i.ref, R0 - 20, F(28)); txt('التاريخ: ' + when.toLocaleString('ar-SA-u-nu-latn', { timeZone: 'Asia/Riyadh', dateStyle: 'medium', timeStyle: 'short' }), L0 + 20, F(28), 'left'); y += 48;
    txt('العميل: ' + [i.customer?.name, i.customer?.city, i.customer?.phone].filter(Boolean).join(' · '), R0 - 20, F(28)); y += 70;
    // الأصناف
    const cols = { name: R0 - 10, qty: 520, price: 380, tax: 240, total: L0 + 10 };
    x.fillStyle = '#333'; x.fillRect(L0, y - 36, W - 160, 52); x.fillStyle = '#fff';
    txt('المنتج', cols.name, F(26, 1)); txt('الكمية', cols.qty, F(26, 1), 'center'); txt('السعر', cols.price, F(26, 1), 'center'); txt('الضريبة', cols.tax, F(26, 1), 'center'); txt('الإجمالي', cols.total, F(26, 1), 'left');
    x.fillStyle = '#222'; y += 56;
    for (const it of (i.items || []).slice(0, 12)) {
      if (y > H - 520) break;
      x.font = F(28, 1); const nl = wrap(x, it.name || '', 560).slice(0, 2);
      nl.forEach((l, k) => { txt(l, cols.name, F(28, 1)); if (!k) { txt(it.qty, cols.qty, F(28), 'center'); txt(money(it.price), cols.price, F(28), 'center'); txt(money(it.tax), cols.tax, F(28), 'center'); txt(money(it.total ?? it.price), cols.total, F(28), 'left'); } y += 38; });
      if (it.desc) { x.font = F(22); x.fillStyle = '#666'; wrap(x, it.desc, 560).slice(0, 3).forEach(l => { txt(l, cols.name, F(22)); y += 30; }); x.fillStyle = '#222'; }
      x.fillStyle = '#ddd'; x.fillRect(L0, y - 14, W - 160, 1); x.fillStyle = '#222'; y += 22;
    }
    y += 20;
    const tot = [['المجموع (بدون الضريبة)', money(i.subTotal)], ['الشحن', money(i.shipping)], ...(Number(i.discount) ? [['الخصم', '-' + money(i.discount)]] : []), [`ضريبة القيمة المضافة ${i.taxPct ?? 15}%`, money(i.tax)]];
    for (const [k, v] of tot) { txt(k, 600, F(28)); txt(v + ' ر.س', L0 + 10, F(28), 'left'); y += 46; }
    x.fillStyle = '#333'; x.fillRect(L0, y - 34, 560, 58); x.fillStyle = '#fff'; txt('الإجمالي شامل الضريبة', 600, F(30, 1)); txt(money(i.total) + ' ر.س', L0 + 14, F(30, 1), 'left'); x.fillStyle = '#222'; y += 80;
    txt('طريقة الدفع: ' + (PAY[i.payment] || i.payment || ''), R0, F(26));
    if (seller.domain) txt(seller.domain, W / 2, F(22), 'center', H - 60);
    return new Promise(ok => c.toBlob(b => b.arrayBuffer().then(a => ok({ jpg: new Uint8Array(a), w: W, h: H })), 'image/jpeg', 0.88));
  }
  const PAY = { tabby_installment: 'تابي', tamara_installment: 'تمارا', mada: 'مدى', credit_card: 'بطاقة ائتمانية', apple_pay: 'Apple Pay', bank: 'تحويل بنكي', cod: 'الدفع عند الاستلام', stc_pay: 'STC Pay' };
  function jpegsToPdf(pages) {
    const enc = new TextEncoder(), parts = [], offs = []; let len = 0;
    const push = d => { const u = typeof d === 'string' ? enc.encode(d) : d; parts.push(u); len += u.length; };
    const obj = (n, body) => { offs[n] = len; push(`${n} 0 obj\n`); body.forEach(push); push('\nendobj\n'); };
    push('%PDF-1.4\n');
    const n = pages.length, kids = pages.map((_, k) => `${3 + k * 3} 0 R`).join(' ');
    obj(1, ['<< /Type /Catalog /Pages 2 0 R >>']);
    obj(2, [`<< /Type /Pages /Count ${n} /Kids [${kids}] >>`]);
    pages.forEach((p, k) => {
      const pg = 3 + k * 3, im = pg + 1, ct = pg + 2, cs = `q 595 0 0 842 0 0 cm /Im0 Do Q`;
      obj(pg, [`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /XObject << /Im0 ${im} 0 R >> >> /Contents ${ct} 0 R >>`]);
      obj(im, [`<< /Type /XObject /Subtype /Image /Width ${p.w} /Height ${p.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpg.length} >>\nstream\n`, p.jpg, '\nendstream']);
      obj(ct, [`<< /Length ${cs.length} >>\nstream\n${cs}\nendstream`]);
    });
    const xref = len, total = 3 + n * 3;
    push(`xref\n0 ${total}\n0000000000 65535 f \n` + Array.from({ length: total - 1 }, (_, k) => String(offs[k + 1]).padStart(10, '0') + ' 00000 n \n').join(''));
    push(`trailer\n<< /Size ${total} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`);
    return new Blob(parts, { type: 'application/pdf' });
  }
  async function invoicesPdf(list, b, seller) {
    const copies = Math.max(1, Number(R.invoiceCopies) || 1), pages = [];
    for (const i of list) { const p = await invoicePage(i, seller); for (let k = 0; k < copies; k++) pages.push(p); }
    return new File([jpegsToPdf(pages)], `${list.length} فواتير ${b.channel === 'salla' ? 'سلة' : b.channel}.pdf`, { type: 'application/pdf' });
  }

  // ملف تجهيز أمازون: صفحة لكل طلب فيها صورة المنتج واسمه والكمية (من غير «طلب X من N») — قاعدة amazonPrep
  const hasAmazon = () => R.amazonPrep !== 'off' && (brand.channels || []).some(c => c.type === 'amazon' && c.status === 'live');
  function prepHtml(list) {
    const one = o => `<section class="o"><h2>أمازون ${esc(o.number)}</h2><div class="m">${esc(o.city)}${o.at ? ' · ' + esc(String(o.at).slice(0, 10)) : ''}</div>
      ${o.items.map(i => `<div class="it">${i.img ? `<img src="${i.img}">` : '<div class="no">مفيش صورة</div>'}<div><b>${esc(i.name)}</b><div class="q">الكمية: ${esc(i.qty)}</div><div class="m">${esc(i.sku)} ${esc(i.asin)}</div></div></div>`).join('')}</section>`;
    return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>تجهيز أمازون ${list.length}</title><style>
      body{font-family:system-ui,Tahoma,sans-serif;margin:0;color:#222}.o{page-break-after:always;padding:24px 28px;max-width:720px;margin:auto}
      h2{margin:0 0 4px}.m{color:#666;font-size:.9em}.it{display:flex;gap:16px;align-items:center;border:1px solid #ddd;border-radius:8px;padding:10px;margin-top:12px}
      .it img{width:220px;height:220px;object-fit:contain}.no{width:220px;height:220px;display:flex;align-items:center;justify-content:center;background:#f3f3f3;color:#999}
      .q{font-size:1.6em;font-weight:700;margin-top:6px}.bar{position:sticky;top:0;background:#fff;padding:8px;text-align:center;border-bottom:1px solid #ddd}@media print{.bar{display:none}}</style></head>
      <body><div class="bar"><button onclick="print()">🖨️ اطبع / احفظ PDF</button></div>${list.map(one).join('')}</body></html>`;
  }
  let prepFile = null;
  async function amazonPrepBtn(btn) {
    if (prepFile) { const fs = [prepFile]; prepFile = null; btn.textContent = '📦 ملف تجهيز أمازون';
      if (canShareFiles(fs)) return navigator.share({ files: fs }).catch(e => { if (e.name !== 'AbortError') saveAll(fs); });
      return saveAll(fs); }
    btn.disabled = true; const t = btn.textContent; btn.textContent = '⏳ بيجهّز صور المنتجات…';
    try { const r = await store.call('bundles', { brandId: brand.id, action: 'amazonPrep' });
      if (!r.orders?.length) { toast('مفيش طلبات أمازون مستنية تجهيز'); btn.textContent = t; return; }
      if (r.missing?.length) toast('ناقص: ' + r.missing.join(' · '));
      prepFile = new File([new TextEncoder().encode(prepHtml(r.orders))], `تجهيز أمازون ${r.orders.length}.html`, { type: 'text/html' });
      btn.textContent = `📤 ${r.orders.length} طلب جاهزين — دوس ابعت`;
    } catch (e) { toast('⚠️ ' + e.message); btn.textContent = t; } finally { btn.disabled = false; }
  }

  const esc = v => String(v ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const money = v => v == null || v === '' ? '' : Number(v).toFixed(2);
  function invoiceHtml(list, b) {
    const seller = R.invoiceSeller || brand.name, vat = R.invoiceVat || '', copies = Math.max(1, Number(R.invoiceCopies) || 1);
    const one = i => `<section class="inv"><header><div><h2>${esc(seller)}</h2>${vat ? `<div>الرقم الضريبي: ${esc(vat)}</div>` : ''}</div>
      <div class="meta"><b>${esc(i.type)}</b><div>رقم الفاتورة: ${esc(i.number)}</div><div>رقم الطلب: ${esc(i.ref)}</div><div>التاريخ: ${esc(i.date)}</div></div></header>
      <div class="cust">العميل: <b>${esc(i.customer.name)}</b> · ${esc(i.customer.city)} · <span dir="ltr">${esc(i.customer.phone)}</span></div>
      <table><thead><tr><th>المنتج</th><th>الكمية</th><th>السعر</th></tr></thead><tbody>${(i.items || []).map(x => `<tr><td>${esc(x.name)}</td><td>${esc(x.qty)}</td><td>${money(x.price)}</td></tr>`).join('')}</tbody></table>
      <table class="tot"><tr><td>المجموع قبل الضريبة</td><td>${money(i.subTotal)}</td></tr><tr><td>الشحن</td><td>${money(i.shipping)}</td></tr>${Number(i.discount) ? `<tr><td>الخصم</td><td>-${money(i.discount)}</td></tr>` : ''}
      <tr><td>الضريبة ${esc(i.taxPct)}%</td><td>${money(i.tax)}</td></tr><tr class="g"><td>الإجمالي</td><td>${money(i.total)} ر.س</td></tr></table>
      <footer>الدفع: ${esc(i.payment)}</footer></section>`;
    return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>${list.length} فواتير ${esc(b.id)}</title><style>
      body{font-family:system-ui,Tahoma,sans-serif;margin:0;color:#222}.inv{page-break-after:always;padding:24px 28px;max-width:720px;margin:auto}
      header{display:flex;justify-content:space-between;gap:16px;border-bottom:2px solid #333;padding-bottom:8px}h2{margin:0 0 4px}.meta{text-align:left}
      .cust{margin:12px 0}table{width:100%;border-collapse:collapse;margin-top:8px}th,td{border:1px solid #ccc;padding:6px;text-align:right}
      .tot{width:50%;margin-right:auto}.tot .g td{font-weight:700;font-size:1.1em}footer{margin-top:12px;color:#555}
      .bar{position:sticky;top:0;background:#fff;padding:8px;text-align:center;border-bottom:1px solid #ddd}@media print{.bar{display:none}}</style></head>
      <body><div class="bar"><button onclick="print()">🖨️ اطبع / احفظ PDF</button></div>${list.map(i => Array.from({ length: copies }, () => one(i)).join('')).join('')}</body></html>`;
  }
  function myBundles() {
    const list = (mine || []).filter(b => b.status === 'open' || (b.sentAt && Date.now() - new Date(b.sentAt) < 2 * 864e5));
    return h('div', { class: 'card' }, h('strong', {}, '📦 التجميعات'),
      h('div', { class: 'muted small' }, 'كل طلب بيتصدر بيدخل التجميعة المفتوحة. «📤 ابعت الكل» بيبعت البوليصات والفواتير مرة واحدة (واتساب للمجهز)، وبعد التسليم دوس «✅ اتبعتت» عشان تتقفل وأي طلب جديد يبدأ تجميعة جديدة.'),
      !list.length ? h('div', { class: 'muted small' }, 'مفيش تجميعة مفتوحة. أول ما تصدر طلبات هتظهر هنا.') : null,
      hasAmazon() ? h('div', {}, h('button', { class: 'btn small', onclick: e => amazonPrepBtn(e.currentTarget) }, '📦 ملف تجهيز أمازون'),
        h('span', { class: 'muted small' }, ' طلبات أمازون اللي لسه ماتشحنتش، بصورة كل منتج') ) : null,
      R.parcel ? h('div', { class: 'muted small' }, '📐 لو هتصدر بوليصة يدوي من المتجر: ' + R.parcel) : null,
      role !== 'viewer' ? h('button', { class: 'link small', disabled: busy, onclick: async e => {
        e.currentTarget.disabled = true;
        try { const r = await store.call('bundles', { brandId: brand.id, action: 'collect' }); toast(r.added ? `اتضاف ${r.added} طلب للتجميعة ${r.id}` : 'مفيش طلبات متصدرة برّه التجميعات (آخر 3 أيام)'); await load(); }
        catch (x) { toast('⚠️ ' + x.message); } } }, '➕ جمّع الطلبات اللي اتصدرت ومش في تجميعة') : null,
      list.map(b => h('div', { class: 'ff-bundle' },
        h('div', {}, h('b', {}, b.id), h('span', { class: 'muted small' }, ` · ${b.n} طلب · ${b.status === 'open' ? 'مفتوحة' : 'اتبعتت ' + ago(b.sentAt)}`)),
        h('div', { class: 'muted small' }, b.orders.map(o => o.ref + (o.tracking ? ' (' + o.tracking + ')' : '') + (o.gift ? ' 🎁' : '')).join(' · ')),
        b.orders.filter(o => o.problem).map(o => h('div', { class: 'small', style: 'background:#fdecea;border-radius:6px;padding:6px 8px;margin:4px 0' },
          h('b', {}, '⚠️ ' + o.ref + ': '), o.problem, o.admin ? h('a', { href: o.admin, target: '_blank', rel: 'noopener', style: 'margin-inline-start:6px' }, 'افتح الطلب في المتجر ↗') : null)),
        h('div', { class: 'ff-files' },
          h('button', { class: 'btn small primary', onclick: e => shareBundle(b, e.currentTarget) }, '📤 ابعت الكل'),
          h('button', { class: 'btn small', onclick: e => labels(b, e.currentTarget) }, '🧾 البوليصات PDF'),
          b.channel === 'salla' && b.orders.some(o => o.id) ? h('a', { class: 'btn small', target: '_blank', rel: 'noopener', title: 'محتاج تكون داخل لوحة سلة في نفس المتصفح',
            href: 'https://s.salla.sa/orders/print-invoices?lng=ar&' + b.orders.filter(o => o.id).map((o, k) => `list_order_id%5B${k}%5D=${o.id}`).join('&') }, '🧾 فواتير سلة الأصلية ↗') : null,
          h('button', { class: 'btn small', onclick: e => invoices(b, e.currentTarget) }, '📄 فواتير المنصة'),
          b.orders.some(o => o.gift) && R.giftFile !== 'off' ? h('button', { class: 'btn small', onclick: e => gifts(b, e.currentTarget) }, '🎁 ملف الإهداءات (' + b.orders.filter(o => o.gift).length + ')') : null,
          b.status === 'open' && role !== 'viewer' ? h('button', { class: 'btn small primary', onclick: () => confirmRun(`تأكيد إنك بعت التجميعة ${b.id}؟ أي طلب يتصدر بعد كده هيبدأ تجميعة جديدة.`, () => store.call('bundles', { brandId: brand.id, action: 'close', id: b.id })) }, '✅ اتبعتت') : null))));
  }

  function bundles() {
    const open = (board?.bundles || []).filter(b => !/اتبعت/.test(String(b['الحالة'] || ''))).slice(-10).reverse();
    if (!open.length) return null;
    const file = (u, label) => u ? h('a', { class: 'btn small', href: '#', 'data-label': label, onclick: e => { e.preventDefault(); openFile(u, e.currentTarget); } }, label) : null;
    return h('div', { class: 'card' }, h('strong', {}, 'تجميعات اللوحة القديمة'), h('div', { class: 'muted small' }, 'تجميعات لوحة الطلبات القديمة (اللي اتعملت قبل الإصدار من المنصة).'),
      open.map(b => h('div', { class: 'ff-bundle' },
        h('div', {}, h('b', {}, b['رقم التجميعة']), h('span', { class: 'muted small' }, ` · ${b['عدد الطلبات'] || 0} طلب · ${b['التكلفة'] || 0} ر.س · ${b['الحالة'] || ''}`)),
        h('div', { class: 'ff-files' }, (() => { const us = [b['رابط البوليصات'], b['رابط الفواتير'], b['رابط التجهيز']].filter(Boolean); if (!us.length) return null; prefetch(us);
            const btn = h('button', { class: 'btn small primary', onclick: e => shareAll(us, e.currentTarget) });
            const label = () => { const n = us.filter(u => ready.has(u)).length; btn.textContent = n === us.length ? '📤 ابعت الكل' : `⏳ بيحمّل الملفات ${n}/${us.length}`; };
            label(); us.forEach(u => fetchFile(u).then(label, label)); return btn; })(),
          file(b['رابط البوليصات'], '🧾 البوليصات'), file(b['رابط الفواتير'], '📄 الفواتير'), file(b['رابط التجهيز'], '📦 التجهيز'),
          role !== 'viewer' ? h('button', { class: 'btn small primary', onclick: () => confirmRun(`تأكيد إنك بعت التجميعة ${b['رقم التجميعة']}؟ أي طلب جديد هيتجمع في تجميعة جديدة.`, () => call('markBundleSent', b['رقم التجميعة'], true)) }, '✅ اتبعتت') : null))));
  }

  // تحويل بنكي مستني تأكيد: رسالة جاهزة لأبو فهد، ورسالة جاهزة من خدمة العملاء للعميل، و«اتأكد» يصدره على طول و«اتلغى» يلغيه في سلة.
  const first = n => String(n || '').trim().split(/\s+/).find(w => w.length > 1 && !/^(.)\1+$/.test(w)) || '';
  const wa = (phone, text) => `https://wa.me/${String(phone || '').replace(/\D/g, '').replace(/^05/, '9665')}?text=${encodeURIComponent(text)}`;
  const copy = async (t, what) => { try { await navigator.clipboard.writeText(t); toast(`اتنسخت ${what} ✓`); } catch { prompt('انسخها من هنا:', t); } };
  function transferBox(p) {
    const ref = String(p.ref), amt = p.total ? `${p.total} ر.س` : '';
    const owner = ['السلام عليكم 🌿', 'تحويل بنكي مستني تأكيدك:', `طلب #${ref} — ${p.customer || ''}${amt ? ' — ' + amt : ''}`, 'وصل؟ 🙏'].join('\n');
    const cust = `هلا ${first(p.customer)} 🌿\nمعك خدمة عملاء ${brand.name}. وصلنا طلبك رقم ${ref}${amt ? ' بقيمة ' + amt : ''} بالتحويل البنكي، ولو تكرّمت أرسل لنا صورة إيصال التحويل عشان نأكده ونشحن طلبك على طول. شكرًا لك 🤍`;
    const msg = (label, text, phone, kind) => h('details', { class: 'ff-msg' }, h('summary', {}, label),
      h('div', { class: 'ff-msg-text' }, text),
      h('div', { class: 'ff-files' }, h('a', { class: 'btn small primary', href: wa(phone, text), target: '_blank', rel: 'noopener' }, '📲 افتح واتساب'), h('button', { class: 'btn small', onclick: () => copy(text, 'الرسالة') }, '📋 نسخ'),
        kind ? handoffBtn(p, kind, text) : null));
    return h('div', { class: 'ff-transfer' },
      msg('💬 رسالة المالك (تأكيد التحويل)' + (R.ownerPhone ? '' : ' — رقمه مش متسجل في القواعد'), owner, R.ownerPhone || ''),
      msg('💬 رسالة الدعم للعميل', cust, p.phone, 'transfer'),
      isMgr || canIss ? h('div', { class: 'ff-files' },
        canIss ? h('button', { class: 'btn small primary', disabled: busy, onclick: () => issue([ref], [ref]) }, '✅ اتأكد — صدّره') : null,
        h('button', { class: 'btn small', disabled: busy, style: 'color:#b3261e', onclick: () => cancelOrder(p) }, '❌ اتلغى')) : null);
  }
  // «حوّلها لخدمة العملاء»: مهمة عاجلة في «مهامي» لأقل حد عنده شغل بدور خدمة العملاء في البراند + تنبيه
  const handoffBtn = (p, kind, text) => h('button', { class: 'btn small', onclick: async e => {
    const b = e.currentTarget; b.disabled = true;
    try { const r = await store.call('bundles', { brandId: brand.id, action: 'handoff', ref: String(p.ref), kind, text, phone: p.phone || '', customer: p.customer || '' });
      b.textContent = r.already ? `✓ عند ${r.assigneeName} من قبل` : `✓ اتحولت لـ ${r.assigneeName}`; toast(b.textContent); }
    catch (x) { b.disabled = false; toast('⚠️ ' + x.message); } } }, '📌 حوّلها لخدمة العملاء (عاجل)');
  // رسايل الدعم الجاهزة للإهداء والعنوان الناقص (زي اللوحة القديمة): واتساب العميل مباشرة أو نسخ.
  const support = R.supportPhone ? `\nولو حاب تكلمنا مباشرة: واتساب ${R.supportPhone}` : '';
  function supportBox(p) {
    const ref = String(p.ref), flags = String(p.flags || '') + ' ' + String(p.msg || '');
    const out = [];
    if (/عنوان ناقص/.test(flags)) out.push(['💬 رسالة العنوان للعميل', `هلا ${first(p.customer)} 🌿\nمعك خدمة عملاء ${brand.name}. طلبك رقم ${ref} جاهز للشحن، بس العنوان ناقص (الحي/الشارع/العنوان الوطني المختصر). ممكن ترسل لنا العنوان الوطني أو موقعك على الخريطة عشان نشحن لك على طول؟ شكرًا لك 🤍${support}`]);
    if (/إهداء|اهداء|🎁/.test(flags)) out.push(['💬 رسالة الإهداء للعميل', `هلا ${first(p.customer)} 🌿\nمعك خدمة عملاء ${brand.name}. وصلنا طلبك رقم ${ref} كإهداء 🎁 ممكن تأكد لنا اسم المُهدى إليه ورقمه، والعبارة اللي تحب نكتبها في كرت الإهداء؟ شكرًا لك 🤍${support}`]);
    if (!out.length) return null;
    return h('div', { class: 'ff-transfer' }, out.map(([label, text]) => h('details', { class: 'ff-msg' }, h('summary', {}, label),
      h('div', { class: 'ff-msg-text' }, text),
      h('div', { class: 'ff-files' }, p.phone ? h('a', { class: 'btn small primary', href: wa(p.phone, text), target: '_blank', rel: 'noopener' }, '📲 افتح واتساب') : null,
        h('button', { class: 'btn small', onclick: () => copy(text, 'الرسالة') }, '📋 نسخ'), handoffBtn(p, /العنوان/.test(label) ? 'address' : 'gift', text)))));
  }
  async function cancelOrder(p) {
    const ref = String(p.ref);
    await confirmRun(`إلغاء الطلب ${ref} (${p.customer || ''}) في سلة لأن التحويل ماوصلش؟\nحالته في سلة هتبقى «ملغي».`, async () => {
      const r = await store.call('sallaTools', { brandId: brand.id, action: 'setStatus', args: { refs: [ref], statusId: 624786152, note: 'اتلغى من المنصة: التحويل البنكي ماوصلش' } });
      const x = (r || [])[0];
      if (!x?.ok) throw new Error(x?.msg || 'سلة رفضت الإلغاء');
      toast(`اتلغى ${ref} ✓`);
    });
  }

  function actions() {
    if (role === 'viewer') return h('div', { class: 'ff-actions' }, h('button', { class: 'btn ghost', disabled: busy, onclick: () => load() }, '↻ تحديث'));
    return h('div', { class: 'ff-actions' },
      canIss ? h('button', { class: 'btn primary big', disabled: busy || !readyList().length, onclick: () => issue() }, `🚀 أصدر الجاهز (${readyList().length})`) : null,
      h('button', { class: 'btn', disabled: busy, onclick: async () => { busy = true; draw(); toast('بيسحب الطلبات الجديدة من سلة…'); try { await load(true); } finally { busy = false; draw(); } } }, '🔄 حدّث من سلة'),
      h('span', { class: 'muted small ff-ago' }, at ? `آخر تحديث ${ago(at)} · سلة بتتسحب لوحدها كل ربع ساعة` : ''));
  }

  const open_ = () => (plan || []).filter(p => !DONE.test(p.msg || ''));
  const readyList = () => open_().filter(p => p.id && !p.skip && p.ok !== false);
  const held = () => open_().filter(p => !readyList().includes(p));

  function orderCard(p) {
    const ok = readyList().includes(p), bank = /تحويل بنكي/.test(p.msg || '');
    return h('div', { class: 'ff-order' },
      h('div', { class: 'ff-o-head' }, h('b', {}, p.ref), h('span', {}, p.customer || ''), h('span', { class: 'muted small' }, p.city || '')),
      h('div', { class: 'ff-o-meta small' },
        p.courier ? h('span', { class: 'chip' }, '🚚 ' + (p.convert ? co(p.courier) + ' ← ' + (p.convertTo || 'الشركة البديلة') : now(p.courier))) : null,
        p.pay ? h('span', { class: 'chip' }, '💳 ' + p.pay) : null,
        p.total ? h('span', { class: 'chip' }, p.total + ' ر.س') : null,
        p.statusName ? h('span', { class: 'chip' }, p.statusName) : null,
        p.at ? h('span', { class: 'muted' }, ago(p.at)) : null,
        /عنوان ناقص/.test(p.flags || '') ? h('span', { class: 'chip', style: 'background:#fdecea' }, '📍 عنوان ناقص') : null,
        /إهداء|اهداء/.test(p.flags || '') ? h('span', { class: 'chip' }, '🎁 إهداء') : null,
        isLate(p) ? h('span', { class: 'chip', style: 'background:#fdecea;color:#b3261e' }, '⏰ متأخر') : null),
      p.items?.length ? h('div', { class: 'small' }, p.items.map(i => `${i.name}${i.qty > 1 ? ' × ' + i.qty : ''}`).join(' · ')) : null,
      ok ? h('div', { class: 'small', style: 'color:#2e7d32;font-weight:700' }, '✓ جاهز للإصدار')
        : h('div', { class: 'small', style: 'color:#b26a00;font-weight:700' }, '⚠️ ' + (p.msg || 'مش جاهز')),
      p.manual ? h('a', { class: 'btn small', href: p.manual, target: '_blank', rel: 'noopener' }, 'افتح الطلب في سلة ↗') : null,
      bank && role !== 'viewer' ? transferBox(p) : null,
      role !== 'viewer' ? supportBox(p) : null,
      canIss && ok ? h('button', { class: 'btn small', disabled: busy, onclick: () => issue([String(p.ref)]) }, 'صدّره دلوقتي') : null);
  }

  function orders() {
    if (err) return h('div', { class: 'card' }, empty('⚠️ ' + err));
    if (!plan) return h('div', { class: 'card' }, h('div', { class: 'loading' }, 'بيحمّل الطلبات من سلة…'));
    const done = (plan || []).filter(p => DONE.test(p.msg || ''));
    const late = open_().filter(isLate);
    return h('div', {},
      late.length ? h('div', { class: 'card ff-sec warn' }, h('strong', {}, `⏰ ${late.length} طلب متأخر — محتاج تدخلك`),
        h('div', { class: 'muted small' }, `فاتوا ${Number(R.lateHours) || 24} ساعة من غير بوليصة: `, late.map(p => `${p.ref} (${p.msg ? p.msg.split('—')[0].trim() : 'جاهز'})`).join(' · '))) : null,
      h('div', { class: 'card' }, h('strong', {}, `🟢 جاهز للإصدار (${readyList().length})`),
        readyList().length ? readyList().map(orderCard) : empty('مفيش طلبات جاهزة دلوقتي ✓')),
      held().length ? h('div', { class: 'card ff-sec warn' }, h('strong', {}, `⚠️ محتاج قرار (${held().length})`),
        h('div', { class: 'muted small' }, 'مستنيين حاجة قبل الإصدار حسب قواعد البراند (تحويل بنكي، احتيال، إهداء، عنوان ناقص، دولي…).'), held().map(orderCard)) : null,
      done.length ? h('div', { class: 'card' }, h('button', { class: 'link small', onclick: () => { showDone = !showDone; draw(); } }, showDone ? 'اخفي اللي اتصدر' : `✓ ${done.length} اتصدروا أو اتقفلوا في سلة — اعرضهم`),
        showDone ? done.map(p => h('div', { class: 'ff-line muted' }, `${p.ref} — ${p.customer || ''} — ${p.statusName || p.msg}`)) : null) : null);
  }

  // طلبات المنصات التانية (أمازون، نون، ترينديول…) اللي بتتشحن من عندنا ولسه مفتوحة. اللي المنصة بتشحنه بنفسها (FBA/FBN) مش هنا.
  let others = null;
  const OPEN = ['new', 'on_hold', 'preparing'], SELF = ['AFN', 'FBN'];
  store.ordersSince(brand.id, new Date(Date.now() - 30 * 864e5).toISOString()).then(os => {
    others = os.filter(o => o.channel !== 'salla' && OPEN.includes(o.status) && !SELF.includes(Object.values(o.ext || {})[0]?.fulfillment)); draw();
  }).catch(() => {});
  function otherChannels() {
    if (!others?.length) return null;
    const by = others.reduce((r, o) => ((r[o.channel] ||= []).push(o), r), {});
    return h('div', { class: 'card' }, h('b', {}, `🏪 طلبات منصات تانية بتتشحن من عندنا: ${others.length}`),
      h('div', { class: 'small muted' }, 'البوليصة بتطلع من لوحة المنصة نفسها لحد ما ربطها يكمل هنا.'),
      Object.entries(by).map(([ch, os]) => h('div', { class: 'ff-order' }, h('div', { class: 'ff-o-head' }, h('b', {}, `${CONNECTORS[ch]?.icon || ''} ${CONNECTORS[ch]?.name || ch}`), h('span', { class: 'chip' }, os.length)),
        h('div', { class: 'small', dir: 'auto', style: 'white-space:pre-line' }, os.slice(0, 10).map(o => `#${o.number} · ${(o.items || []).map(i => (i.name || i.sku) + ' ×' + i.qty).join('، ').slice(0, 80)}`).join('\n')),
        h('a', { class: 'btn small', href: `#/${brand.id}/channels` }, 'تفاصيل المنصة ←'))));
  }

  function draw() {
    if (full) return;
    root.replaceChildren(...[
      actions(), orders(), otherChannels(), myBundles(), bundles(),
      h('div', { class: 'ff-foot' }, h('button', { class: 'link', onclick: showFull }, 'افتح لوحة الطلبات القديمة ↗'))].filter(Boolean));
  }

  async function showFull() {
    full = true;
    const legacy = await import('./fulfillment-legacy.js');
    const back = h('button', { class: 'btn small', onclick: () => { full = false; draw(); } }, '← رجوع للشاشة الجديدة');
    root.replaceChildren(back, await legacy.render(ctx));
  }

  draw();
  load();
  // تحديث تلقائي كل 3 دقايق طول ما الشاشة مفتوحة وظاهرة (كل تحديث بيسأل سلة عن حالة كل طلب)
  const timer = setInterval(() => { if (!root.isConnected) return clearInterval(timer); if (!document.hidden && !busy) load(); }, 180000);
  return root;
}
