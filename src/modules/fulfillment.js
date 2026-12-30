// تجهيز الطلبات — شاشة المنصة نفسها (مناسبة للموبايل).
// الطلبات المستنية الإصدار جاية من المنصة نفسها: سلة متوصلة وبتتسحب كل ربع ساعة (و«حدّث» بيسحب الجديد دلوقتي)،
// وكل طلب بيتفحص بحالته الحقيقية في سلة وقواعد البراند. الإصدار مباشر على سلة من السيرفر، مفيش Claude ولا متصفح.
// كل منصة بيع تاب لوحدها: طلباتها وتجميعاتها وقواعد إصدارها (brand.rules.channels.<المنصة>). سلة تنفيذها هنا، والباقي لوحته في channel-issue.js.
// التجميعات من المنصة: كل طلب بيتصدر بيدخل التجميعة المفتوحة لقناته، والبوليصات PDF من السيرفر والفواتير بتتطبع من هنا.
// اللوحة القديمة اختيارية لكل براند (modules.fulfillment.legacyBoard، من «الإدارة»): طول ما هي مفتوحة تجميعاتها بتظهر تحت، ولما تتقفل مفيش أي اعتماد عليها.
import { curSign } from '../core/currency.js';
import qrcode from '../vendor/qrcode.js';
import { h, empty } from '../core/ui.js';
import { uiAlert, uiConfirm, uiCopy, uiError, uiPrompt, uiRows } from '../core/dialog.js';
import { undoToast } from '../core/undo.js';
import { canIssue, rulesOf } from '../core/rules.js';
import { CONNECTORS } from '../connectors/index.js';
import { payName, payOf, sallaOrderUrl } from '../core/order-info.js';
import { orderItems, optsText } from './order-items.js';
import { STATUS } from './orders.js';
import { roleIn } from '../core/permissions.js';
import { ownerBox } from './fulfillment-transfer.js';
import { giftCard, pickupCard, pickupPay, toFile } from './fulfillment-files.js';
import { pickupDesk } from './pickup-desk.js';
import { fillOpen, listenFill } from './order-fill.js';
import { issuePanel, rulesPanel, rulesFor, stepsOf, chLabel, chIcon } from './channel-issue.js';
import { CARRIERS, carrierOf, bundleGaps, channelHold, payNeed, deskHold, noteHold, NAMED } from '../shared/channel-issue-model.js';
import { warnHours, shipStage, leftText, dueText, lateStats, pct, RATE_TARGET } from '../shared/ship-watch-model.js';

const ago = t => { if (!t) return ''; const m = Math.round((Date.now() - new Date(t)) / 60000); return m < 1 ? 'دلوقتي' : m < 60 ? `من ${m} دقيقة` : m < 1440 ? `من ${Math.round(m / 60)} ساعة` : `من ${Math.round(m / 1440)} يوم`; };
const DONE = /حالته في سلة|ليه بوليصة|واتصدر|دخل التجميعة|عند المحل/;
const count = n => n === 1 ? 'طلب واحد' : n === 2 ? 'طلبين' : n <= 10 ? `${n} طلبات` : `${n} طلب`;
const co = c => String(c || '').replace(/\s*←.*$/, ''); // اللوحة بتكتب «لوجستيك ← سحاب» في نفس الخانة
const now = c => { const m = String(c || '').match(/←\s*(.+)$/); return (m ? m[1] : String(c || '')).trim(); }; // الشركة اللي عليها الطلب دلوقتي

const orderUrl = (b, o) => (b.channel === 'salla' ? sallaOrderUrl(o.id, o.admin) : o.admin || null);
const itemLine = i => `${i.name}${i.our ? ` (عندنا: ${i.our})` : ''}${i.qty > 1 ? ' × ' + i.qty : ''}${i.opts?.length ? ` (${optsText(i)})` : ''}`;

export async function render(ctx) {
  const { brand, store, role, member } = ctx;
  const isMgr = role === 'manager';
  // الإصدار حسب «قواعد الشغل» في البراند (مثلًا مدير النظام بس)، مش أي مدير قسم
  let canIss = canIssue(brand, member, role);
  let R = rulesOf(brand);
  const late_ = (at, r) => at && Date.now() - new Date(at) > (Number(r.lateHours) || 24) * 3600e3, isLate = p => late_(p.at, R);
  // منصات البيع المتوصلة: المتجر الأساسي (سلة) الأول وبعده الباقي. براند من غير سلة مابيتسألش عنها
  const liveCh = c => (brand.channels || []).some(x => x.type === c && (x.status === 'live' || (store.mode === 'demo' && x.status === 'on')));
  const sellers = [...new Set((brand.channels || []).map(c => c.type))].filter(c => CONNECTORS[c]?.kind === 'sales');
  const hasStore = !sellers.length || sellers.includes('salla');
  const issuesOn = c => c === 'salla' ? canIss : canIssue(brand, member, role, rulesFor(brand, c));
  const TAB = `mahal_ff_tab:${brand.id}`;
  let tab = sessionStorage.getItem(TAB) || '';
  // جاي من زرار «املى» في صفحة الطلب على المنصة: افتح تاب المنصة، ولوحة الإصدار أول ما الطلبات توصل (fill:<منصة>:<رقم الطلب>)
  const want = sessionStorage.getItem('mahal_tab') || ''; let fillFor = null;
  if (want.startsWith('fill:')) { sessionStorage.removeItem('mahal_tab'); fillFor = tab = want.split(':')[1]; sessionStorage.setItem(TAB, tab); }
  listenFill(brand.id, c => { fillFor = tab = c; draw(); });
  const call = (action, ...args) => store.call('fulfillment', { brandId: brand.id, action, args });
  const root = h('div', { class: 'ff' });
  const legacyOn = () => (link ? link.linked && link.on : brand.modules?.fulfillment?.legacyBoard !== false); // السيرفر هو المرجع أول ما يرد
  let packers = [], picks = [], outside = null, picked = new Set();
  let link = null, health = null, plan = null, board = null, mine = null, err = '', at = null, full = false, busy = false, showDone = false;

  const toast = msg => { const t = h('div', { class: 'ff-toast' }, msg); document.body.append(t); setTimeout(() => t.remove(), 3500); };
  const confirmRun = async (text, opts, fn) => { if (!await uiConfirm(text, opts)) return; try { busy = true; draw(); await fn(); } catch (e) { toast('⚠️ ' + e.message); } finally { busy = false; await load(); } };

  // التجميعات بتتعرض أول ما توصل: مراجعة طلبات سلة ممكن تاخد دقيقة، والتجميعة المفتوحة كانت بتبان إنها مش موجودة لحد ما تخلص
  let bundlesErr = '', loadNo = 0;
  async function loadBundles(no) {
    try { const x = await store.call('bundles', { brandId: brand.id, action: 'list' }); if (no !== loadNo) return;
      mine = x.bundles || []; packers = x.packers || []; picks = x.pickups || []; bundlesErr = ''; }
    catch (e) { if (no !== loadNo) return; bundlesErr = e.message; }
    if (!busy) draw();
  }
  // مكان التجميعات لما مفيش حاجة تتعرض: لسه بتحمّل، أو ماتقرتش، أو فعلًا مفيش
  const noBundles = () => mine ? h('div', { class: 'muted small' }, 'مفيش تجميعة مفتوحة. أول ما تصدر طلبات هتظهر هنا.')
    : bundlesErr ? h('div', { class: 'ff-warn small' }, '⚠️ مقدرتش أقرا التجميعات: ' + bundlesErr) : h('div', { class: 'loading' }, 'بيحمّل التجميعات…');
  async function load(fresh = false) {
    const no = ++loadNo, [p, b] = await Promise.allSettled([
      hasStore ? store.call('sallaIssue', { brandId: brand.id, refs: null, dryRun: true, fresh }) : { plan: [] },
      legacyOn() ? call('getData') : null, loadBundles(no)]);
    if (p.status === 'fulfilled') { plan = p.value.plan || []; link = p.value.board || null; health = p.value.health || null; err = ''; at = new Date(); } else err = p.reason?.message || 'مقدرتش أقرا الطلبات';
    board = b.status === 'fulfilled' ? b.value || null : null;
    if (fresh) await loadOthers();
    draw(); loadLines();
  }
  // منتجات كل طلب من سلة (صورة وسعر) بتيجي بعد القايمة عشان ماتأخرهاش. لو ماجتش: الاسم والكمية، والصورة من قسم المنتجات
  const lines = new Map(); let linesBusy = false;
  async function loadLines() {
    const ids = [...open_(), ...picks.filter(p => p.state !== 'done')].map(p => p.id && String(p.id)).filter(id => id && !lines.has(id));
    if (!ids.length || linesBusy) return;
    linesBusy = true;
    try { const r = await store.call('bundles', { brandId: brand.id, action: 'lines', ids }); for (const [id, l] of Object.entries(r.lines || {})) lines.set(id, l); if (Object.keys(r.lines || {}).length && !busy) draw(); }
    catch (e) { console.warn('order lines', e.message); } finally { linesBusy = false; }
  }
  const linesOf = p => lines.get(String(p.id)) || (Array.isArray(p.items) ? p.items : []);
  const inStore = (p, cls = '') => { const u = sallaOrderUrl(p.id, p.admin || p.manual); return /^https:\/\//.test(u || '') ? h('a', { class: 'btn small ' + cls, href: u, target: '_blank', rel: 'noopener' }, 'افتح الطلب في سلة ↗') : null; };

  // «أصدر» = إصدار مباشر على سلة من السيرفر: معاينة الأول، وبعد التأكيد بيحوّل الشركة حسب القواعد ويعمل البوليصة.
  async function issue(refs = null, bankConfirmed = [], fraudAccepted = []) {
    let pre;
    // الاستلام من الفرع الجاهز بيروح لتجهيز المحل مع أي إصدار
    if (refs) refs = [...new Set([...refs, ...readyList().filter(p => p.pickup).map(p => String(p.ref))])];
    try { busy = true; draw(); toast('بيجهّز المعاينة من سلة…'); pre = await store.call('sallaIssue', { brandId: brand.id, refs, dryRun: true, bankConfirmed, fraudAccepted }); }
    catch (e) { toast('⚠️ ' + e.message); busy = false; draw(); return; }
    busy = false; draw();
    const go = pre.plan.filter(p => p.id && !p.skip && p.ok !== false), skip = pre.plan.filter(p => !go.includes(p) && !DONE.test(p.msg || ''));
    const conv = go.filter(p => p.convert).length, pick = go.filter(p => p.pickup), ship = go.filter(p => !p.pickup);
    const risky = go.filter(p => fraudAccepted.includes(String(p.ref)));
    const why = [
      risky.length ? h('p', { class: 'mdlg-note' }, `⚠️ على ${risky.map(p => `الطلب ${p.ref}`).join(' و')} تنبيه احتيال من سلة. لو صاحب البطاقة اشتكى، المسؤولية على المتجر.`) : null,
      uiRows('هيتصدر', ship.map(p => ({ title: p.customer || `طلب ${p.ref}`, sub: p.customer ? `طلب ${p.ref}` : '',
        tag: p.convert ? `${co(p.courier)} ← ${p.convertTo || 'الشركة البديلة'}` : p.courier ? now(p.courier) : 'شركة سلة' }))),
      uiRows('استلام من الفرع: هيروح لتجهيز المحل من غير بوليصة', pick.map(p => ({ title: p.customer || `طلب ${p.ref}`, sub: p.customer ? `طلب ${p.ref}` : '', tag: pickupPay(p) }))),
      uiRows('مش هيتصدر', skip.map(p => ({ title: p.customer || `طلب ${p.ref}`, sub: `${p.customer ? `طلب ${p.ref} · ` : ''}${p.msg || 'مش جاهز'}` })), 'off'),
      conv ? h('p', { class: 'mdlg-note' }, `🚚 ${count(conv)} ${conv === 1 ? 'هتتغير شركته' : 'هتتغير شركتهم'} بنفس سعر الشحن.`) : null];
    if (!go.length) { uiAlert('مفيش طلبات جاهزة للإصدار دلوقتي.', { body: why, tone: 'warn' }); return; }
    await confirmRun(!ship.length ? `تبعت ${count(pick.length)} استلام من الفرع للمحل؟` : `تصدر ${count(ship.length)} على سلة${pick.length ? `، ومعاهم ${count(pick.length)} استلام من الفرع` : ''}؟`, { body: why, ok: ship.length ? `أصدر ${count(ship.length)}` : 'ابعتها للمحل' }, async () => {
      const r = await store.call('sallaIssue', { brandId: brand.id, refs: go.map(p => p.ref), dryRun: false, bankConfirmed, fraudAccepted });
      const ok = r.plan.filter(p => p.ok && !p.pickup), inB = r.plan.filter(p => p.ok && p.pickup), bad = r.plan.filter(p => p.ok === false && !p.skip);
      uiAlert([ok.length ? `اتبعت ${count(ok.length)} لسلة. سلة بتعمل البوليصات في ثواني.` : ship.length ? 'مفيش بوليصة اتصدرت.' : '', inB.length ? `${count(inB.length)} استلام من الفرع راح لتجهيز المحل.` : ''].filter(Boolean).join('\n') || 'مفيش حاجة اتصدرت.', { tone: bad.length || !(ok.length || inB.length) ? 'warn' : 'ok',
        body: uiRows('ماتصدرش', bad.map(p => ({ title: p.customer || `طلب ${p.ref}`, sub: `${p.customer ? `طلب ${p.ref} · ` : ''}${p.msg || ''}` })), 'off') });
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
      if (r.missing?.length) { uiAlert((r.pdf ? `اتنزّل ${r.pages} صفحة. ` : '') + 'ناقص:\n' + r.missing.join('\n'), { tone: 'warn' }); await load(); }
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
  const stamp = b => [b.n, ...b.orders.map(o => (o.tracking || '') + (o.invoice || ''))].join('|'); // ملف جديد (بوليصة أو فاتورة) = الملفات تتجهز تاني
  async function shareBundle(b, btn) {
    const have = bundleFiles.get(`${b.id}:${stamp(b)}`);
    if (have) {
      if (canShareFiles(have)) return navigator.share({ files: have }).catch(e => { if (e.name !== 'AbortError') { toast('⚠️ المشاركة ماشتغلتش (' + e.name + ') — نزّلت الملفات'); saveAll(have); } });
      toast(isMobile ? '⚠️ الجهاز ده مش بيسمح بمشاركة الملفات — نزّلتها' : '⬇️ نزّلت الملفات — ابعتها من واتساب ويب أو الديسكتوب'); if (!isMobile) window.open('https://web.whatsapp.com/', '_blank'); return saveAll(have);
    }
    const t = btn.textContent; btn.disabled = true; btn.textContent = '⏳ بيجهّز الملفات…';
    try { const miss = await gather(b); if (miss.length) toast('ناقص: ' + miss.join(' · ')); btn.textContent = '📤 جاهزين — دوس ابعت'; }
    catch (e) { toast('⚠️ ' + e.message); btn.textContent = t; }
    finally { btn.disabled = false; }
  }
  // بيجهّز ملفات التجميعة كلها ويرجّع الناقص منها
  async function gather(b) {
    // منصة تانية: البوليصات اللي طلعت من هنا والفواتير اللي اترفعت، والناقص حسب قواعد المنصة
    if (b.channel !== 'salla') {
      const fs = [], bad = [], get = async (action, has) => { if (!b.orders.some(has)) return;
        const r = await store.call('bundles', { brandId: brand.id, action, id: b.id }); if (r.pdf) fs.push(toFile(r.pdf, r.name, 'application/pdf'));
        bad.push(...(r.missing || []).filter(m => has(b.orders.find(o => m.startsWith(o.ref + ':')) || {}))); };
      await get('labels', o => o.tracking); await get('originalInvoices', o => o.invoice);
      if (fs.length) bundleFiles.set(`${b.id}:${stamp(b)}`, fs);
      return [...bundleGaps(b, rulesFor(brand, b.channel)), ...bad];
    }
    const l = await store.call('bundles', { brandId: brand.id, action: 'labels', id: b.id }), fs = []; b.waiting = l.waiting || [];
    if (l.pdf) fs.push(toFile(l.pdf, /\.pdf$/i.test(l.name || '') ? l.name : (l.name || 'بوليصات') + '.pdf', 'application/pdf'));
    // فواتير سلة الأصلية بس (قرار المالك: مفيش نسخة بديلة من المنصة)
    const orig = await store.call('bundles', { brandId: brand.id, action: 'originalInvoices', id: b.id }).catch(e => ({ missing: [e.message] }));
    if (!orig.pdf || orig.missing?.length) throw new Error('فواتير سلة الأصلية ماطلعتش كلها: ' + (orig.missing || []).join(' · '));
    fs.push(toFile(orig.pdf, orig.name, 'application/pdf'));
    const gf = await giftFiles(b).catch(e => ({ files: [], missing: ['الإهداءات: ' + e.message] })); fs.push(...gf.files);
    fs.push(...await Promise.all(b.orders.filter(o => o.pickup).map(pickupCard)));
    if (!fs.length) throw new Error('مفيش ملفات جاهزة للتجميعة دي');
    bundleFiles.set(`${b.id}:${stamp(b)}`, fs);
    return [...(l.missing || []), ...gf.missing];
  }
  // «📥 ابعتها للمجهز»: بنتأكد إن الملفات كاملة الأول، وبعدها توصله على شاشته. الواتساب فاضل زي ما هو جنبها.
  async function sendPack(b, btn) {
    const t = btn?.textContent; if (btn) { btn.disabled = true; btn.textContent = '⏳ بيراجع الملفات…'; } else toast('بيراجع ملفات التجميعة…'); // من غير زرار = سؤال لوحده لما تكمل
    let miss = []; try { miss = await gather(b); } catch (e) { miss = [e.message]; }
    if (btn) { btn.disabled = false; btn.textContent = t; }
    const who = packers.join(' و'), wait = b.waiting || [], n = b.n - wait.length;
    // من غير بوليصة = مايروحش للمجهز. الباقي بيتبعت، وده بيستنى في تجميعة مفتوحة
    if (wait.length && !n) { uiAlert(`التجميعة ماتتبعتش دلوقتي: البوليصة لسه ماطلعتش في سلة\n${wait.map(r => '• ' + r).join('\n')}\nلو الإصدار من شوية، جرّب بعد دقيقة. ولو طوّل، راجع عنوان الطلب في سلة وأصدره تاني.`, { tone: 'warn' }); await load(); return; }
    miss = miss.filter(m => !wait.some(r => m.startsWith(r + ':')));
    const note = await uiPrompt(`تبعت ${count(n)}${b.channel === 'salla' ? '' : ' ' + chLabel(b.channel)} لـ ${who}؟\n${miss.length ? 'فيه حاجة ناقصة:\n' + miss.map(m => '• ' + m).join('\n') : b.channel === 'salla' || b.orders.some(o => o.invoice) ? 'البوليصات والفواتير كاملة.' : 'التجميعة كاملة.'}${wait.length ? `\nمش هيتبعت (بوليصته لسه ماطلعتش) وهيستنى في تجميعة مفتوحة: ${wait.join('، ')}` : ''}${b.status === 'open' ? '\nالتجميعة هتتقفل، وأي طلب جديد هيبدأ تجميعة جديدة.' : ''}`, '',
      { ok: miss.length ? 'ابعتها ناقصة' : 'ابعت', placeholder: 'ملاحظة للمجهز (اختياري)', tone: miss.length ? 'warn' : 'ask' });
    if (note === null) return;
    try { busy = true; draw(); const r = await store.call('bundles', { brandId: brand.id, action: 'toPack', id: b.id, note }); toast(`✓ وصلت لـ ${r.to.join(' و')}`); showSent = true; }
    catch (e) { uiError(e.message); } finally { busy = false; await load(); }
  }
  const packBtn = b => packers.length && role !== 'viewer' && !b.pack ? h('button', { class: 'btn small primary', disabled: busy, onclick: e => sendPack(b, e.currentTarget) }, `📥 ابعتها لـ ${packers.join(' و')}`) : null;
  const packLine = b => !b.pack ? null : h('div', { class: 'small ff-pack' + (b.pack.status === 'done' ? ' ok' : '') }, b.pack.status === 'done' ? `✅ اتجهزت ${ago(b.pack.doneAt)}${b.pack.doneBy ? ' · ' + b.pack.doneBy : ''}`
    : `📥 عند المجهز · ${b.pack.seenAt ? 'شافها ' + ago(b.pack.seenAt) : 'لسه ماشافهاش'} · جهز ${b.pack.ready} من ${b.n}`);
  // اتصدروا من لوحة المتجر نفسها: بيتختاروا ويدخلوا التجميعة
  function outsideBox() {
    if (!outside) return null;
    if (!outside.length) return h('div', { class: 'muted small' }, 'مفيش طلبات «تم التنفيذ» برّه التجميعات (آخر 7 أيام).');
    return h('div', { class: 'ff-out' }, h('b', {}, 'اتصدروا من سلة ومش في تجميعة:'),
      outside.map(o => h('label', {}, h('input', { type: 'checkbox', checked: picked.has(o.ref), onchange: e => { e.target.checked ? picked.add(o.ref) : picked.delete(o.ref); draw(); } }), h('span', {}, [o.ref, o.customer, o.city, ago(o.at), o.origin?.cs && '🎧 خدمة العملاء', !o.origin?.cs && o.origin?.source && 'المصدر: ' + o.origin.source].filter(Boolean).join(' · ')))),
      h('button', { class: 'btn small primary', disabled: busy || !picked.size, onclick: async () => {
        try { busy = true; draw(); const r = await store.call('bundles', { brandId: brand.id, action: 'addOutside', refs: [...picked] }); toast(`اتضاف ${count(r.added)} للتجميعة`); outside = null; picked = new Set(); }
        catch (e) { uiError(e.message); } finally { busy = false; await load(); } } }, `➕ ضيف ${picked.size ? count(picked.size) : ''} للتجميعة`));
  }
  // ملف الإهداءات: صورة PNG لكل طلب إهداء باسم رقمه (النص والمستلم وصورة الإهداء لو فيه) — قاعدة giftFile
  async function giftFiles(b) {
    if (R.giftFile === 'off' || !b.orders.some(o => o.gift)) return { files: [], missing: [] };
    const r = await store.call('bundles', { brandId: brand.id, action: 'gifts', id: b.id });
    return { files: await Promise.all((r.gifts || []).map(giftCard)), missing: r.missing || [] };
  }
  async function gifts(b, btn) {
    btn.disabled = true; const t = btn.textContent; btn.textContent = '⏳ بيجهّز الإهداءات…';
    try { const r = await giftFiles(b); if (r.files.length) saveAll(r.files); if (r.missing.length) uiAlert('ناقص:\n' + r.missing.join('\n'), { tone: 'warn' }); }
    catch (e) { toast('⚠️ ' + e.message); } finally { btn.disabled = false; btn.textContent = t; }
  }

  // الفواتير PDF من غير مكتبات: كل فاتورة بتترسم على صفحة A4 (الكانفاس بيكتب العربي صح) وبتتحط JPEG في ملف PDF
  // QR الزكاة (المرحلة الأولى): TLV للبائع والرقم الضريبي والوقت والإجمالي والضريبة، base64
  function zatcaQr(sellerName, vat, when, total, tax) {
    const enc = new TextEncoder(), parts = [];
    [sellerName, vat, when, Number(total || 0).toFixed(2), Number(tax || 0).toFixed(2)].forEach((v, k) => { const b = enc.encode(String(v)); parts.push(k + 1, b.length, ...b); });
    return btoa(String.fromCharCode(...parts));
  }
  // باركود Code128-B لرقم الطلب (زي فاتورة المتجر)
  const C128 = [1740, 1644, 1638, 1176, 1164, 1100, 1224, 1220, 1124, 1608, 1604, 1572, 1436, 1244, 1230, 1484, 1260, 1254, 1650, 1628, 1614, 1764, 1652, 1902, 1868, 1836, 1830, 1892, 1844, 1842, 1752, 1734, 1590, 1304, 1112, 1094, 1416, 1128, 1122, 1672, 1576, 1570, 1464, 1422, 1134, 1496, 1478, 1142, 1910, 1678, 1582, 1768, 1762, 1774, 1880, 1862, 1814, 1896, 1890, 1818, 1914, 1602, 1930, 1328, 1292, 1200, 1158, 1068, 1062, 1424, 1412, 1232, 1218, 1076, 1074, 1554, 1616, 1978, 1556, 1146, 1340, 1212, 1182, 1508, 1268, 1266, 1956, 1940, 1938, 1758, 1782, 1974, 1400, 1310, 1118, 1512, 1506, 1960, 1954, 1502, 1518, 1886, 1966, 1668, 1680, 1692];
  function code128(text) {
    const v = [...String(text)].map(ch => ch.charCodeAt(0) - 32).filter(n => n >= 0 && n < 95);
    const sum = v.reduce((a, n, k) => a + n * (k + 1), 104) % 103;
    return [104, ...v, sum].map(n => C128[n].toString(2)).join('') + '1100011101011';
  }
  // خط شبه خط فواتير المتجر (بيتحمّل مرة واحدة من خطوط جوجل، ولو ماتحمّلش بنكمّل بخط الجهاز)
  let fontReady = null;
  const FONT = '"IBM Plex Sans Arabic", Tahoma, sans-serif';
  function loadFont() {
    if (!fontReady) fontReady = (async () => {
      if (!document.querySelector('link[data-inv-font]')) document.head.append(h('link', { rel: 'stylesheet', 'data-inv-font': '1', href: 'https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Arabic:wght@400;700&display=swap' }));
      await Promise.race([Promise.all(['400 20px', '700 20px'].map(w => document.fonts.load(`${w} "IBM Plex Sans Arabic"`, 'فاتورة'))), new Promise(r => setTimeout(r, 4000))]).catch(() => {});
    })();
    return fontReady;
  }
  const enDate = d => { if (!d) return ''; const t = new Date(String(d).replace(' ', 'T') + (/[zZ+]/.test(String(d).slice(10)) ? '' : '+03:00'));
    if (isNaN(t)) return String(d);
    const o = { timeZone: 'Asia/Riyadh' };
    return `${t.toLocaleDateString('en-GB', { ...o, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).replace(',', '')} | ${t.toLocaleTimeString('en-US', { ...o, hour: '2-digit', minute: '2-digit' })}`; };
  // صفحة الفاتورة بنفس ترتيب فاتورة المتجر الأصلية (A4): اللوجو و«فاتورة»، الراس، مصدرة من/إلى، الدفع/الشحن، المنتجات، المجاميع، التواصل
  async function invoicePage(i, seller = {}) {
    await loadFont();
    const W = 1240, H = 1754, c = document.createElement('canvas'); c.width = W; c.height = H;
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, W, H); x.direction = 'rtl';
    const F = (sz, b) => `${b ? '700 ' : '400 '}${sz}px ${FONT}`;
    const T = (t, xx, yy, sz, o = {}) => { x.font = F(sz, o.b); x.fillStyle = o.c || '#222'; x.textAlign = o.a || 'right'; x.direction = o.ltr ? 'ltr' : 'rtl'; x.fillText(String(t ?? ''), xx, yy); return x.measureText(String(t ?? '')).width; };
    const line = (y, x1 = 89, x2 = 1152, col = '#e6e6e6', hh = 1) => { x.fillStyle = col; x.fillRect(x1, y, x2 - x1, hh); };
    const RR = 1136, name = R.invoiceSeller || seller.name || brand.name, vat = R.invoiceVat || seller.vat || '', SAR = v => 'SAR ' + money(v);
    x.fillStyle = '#efefef'; x.fillRect(0, 0, W, 22);
    // اللوجو و«فاتورة»
    if (seller.logo) { const im = await loadImg(seller.logo); if (im) { const s2 = Math.min(48 / im.width, 48 / im.height); x.drawImage(im, W / 2 - im.width * s2 / 2, 62, im.width * s2, im.height * s2); } }
    T('فاتورة', W / 2, 165, 34, { a: 'center' });
    line(200);
    // الراس: يمين نوع الفاتورة ورقمها، شمال التواريخ والباركود
    T(`${i.type || 'فاتورة ضريبية'}  #${i.number || ''}`, RR, 252, 29, { b: 1 });
    T(`رقم الطلب : ${i.ref}`, RR, 290, 21, { b: 1 });
    T('رمز الفاتورة : 0200000', RR, 322, 21, { b: 1 });
    if (vat) T(`الرقم الضريبي : ${vat}`, RR, 354, 21, { b: 1 });
    const dl = (lab, d, y) => { const w = T(lab, 430, y, 17, { c: '#555' }); T(enDate(d), 430 - w - 6, y, 17, { c: '#333', ltr: 1, a: 'right' }); };
    dl('تاريخ الطلب: |', i.orderDate || i.issuedAt, 244);
    dl('تاريخ الفاتورة :', i.issuedAt, 278);
    const bars = code128(i.ref), bw = 2.2; x.fillStyle = '#000';
    for (let k = 0; k < bars.length; k++) if (bars[k] === '1') x.fillRect(123 + k * bw, 300, bw, 40);
    T(i.ref, 123 + bars.length * bw / 2, 358, 13, { a: 'center', ltr: 1, c: '#000' });
    line(389);
    // مصدرة من / مصدرة إلى
    const head = (t, xr, y) => { const w = T(t, xr, y, 21, { b: 1 }); x.fillStyle = '#222'; x.fillRect(xr - w, y + 5, w, 2); };
    head('مصدرة من :', RR, 422); head('مصدرة إلى :', 604, 422);
    const from = [name, seller.country, seller.city, seller.address, seller.email, seller.phone].filter(Boolean);
    const isL = t => /^[+\d\sA-Za-z@._/-]+$/.test(t);
    from.forEach((t, k) => T(t, RR, 458 + k * 34, 19, { b: 1, c: '#333', ltr: isL(t) }));
    const cu = i.customer || {}, to = [cu.name, cu.country, cu.city, ...(cu.address ? (x.font = F(19, 1), wrap(x, cu.address, 480).slice(0, 3)) : []), cu.phone, cu.email].filter(Boolean);
    to.forEach((t, k) => T(t, 604, 458 + k * 34, 19, { b: 1, c: '#333', ltr: isL(t) }));
    let y = 458 + Math.max(from.length, to.length) * 34 + 8;
    line(y, 105, RR); y += 36;
    // تفاصيل الدفع / الشحن
    head('تفاصيل الدفع :', RR, y); head('تفاصيل الشحن :', 604, y); y += 36;
    const row = (lab, val, xr, xv, yy) => { T(lab, xr, yy, 19, { b: 1, c: '#333' }); T(val, xv, yy, 19, { b: 1, c: '#333' }); };
    row('المبلغ:', SAR(i.paid ?? i.total), RR, 887, y); row('بواسطة:', i.ship?.courier || '', 604, 355, y); y += 34;
    row('طريقة الدفع:', PAY[i.payment] || i.payment || '', RR, 887, y); row('رقم الشحنة:', i.ship?.tracking || '', 604, 355, y); y += 30;
    line(y, 105, RR); y += 34;
    // المنتجات
    x.fillStyle = '#f5f5f5'; x.fillRect(89, y, 1063, 48);
    T('المنتج', 1135, y + 32, 20, { b: 1 }); T('الكمية', 701, y + 32, 20, { b: 1 }); T('السعر', 587, y + 32, 20, { b: 1 }); T('المجموع', 105, y + 32, 20, { b: 1, a: 'left' });
    y += 62;
    for (const it of (i.items || []).slice(0, 6)) {
      x.strokeStyle = '#e3e3e3'; x.lineWidth = 2; x.beginPath(); x.roundRect?.(1011, y, 108, 108, 8); x.stroke();
      if (it.img) { const im = await loadImg(it.img); if (im) { const s2 = Math.min(96 / im.width, 96 / im.height); x.drawImage(im, 1065 - im.width * s2 / 2, y + 54 - im.height * s2 / 2, im.width * s2, im.height * s2); } }
      x.font = F(21, 1); const nl = wrap(x, it.name || '', 270).slice(0, 3);
      nl.forEach((l, k) => T(l, 978, y + 22 + k * 28, 21, { b: 1 }));
      T(it.qty, 701, y + 22, 21, { b: 1 });
      T(SAR(it.price), 587, y + 22, 21, { b: 1 });
      if (it.tax != null) T(`الضريبة (${it.taxPct ?? 15}%) : ${SAR(it.tax)}`, 587, y + 54, 18, { c: '#555' });
      if (it.withTax != null) T(`السعر شامل الضريبة : SAR ${Number(it.withTax).toString()}`, 587, y + 85, 18, { c: '#555' });
      T(SAR(it.total ?? it.price), 105, y + 22, 21, { b: 1, a: 'left', ltr: 1 });
      y += Math.max(126, nl.length * 28 + 30);
    }
    x.fillStyle = '#e8e8e8'; x.fillRect(89, y, 1063, 7); y += 7;
    // المجاميع (صفوف بالتبادل أبيض/رمادي)
    const tot = [['الإجمالي الفرعي (غير شامل الضريبة)', SAR(i.subTotal)], ['تكلفة الشحن', SAR(i.shipping) + ' +'], ...(Number(i.discount) ? [['الخصم', SAR(i.discount) + ' -']] : []), [`الضريبة (${i.taxPct ?? 15}%)`, SAR(i.tax) + ' +'], ['إجمالي الطلب', SAR(i.total)]];
    tot.forEach(([k, v], n) => { if (n % 2) { x.fillStyle = '#f5f5f5'; x.fillRect(89, y, 1063, 53); } T(k, 1135, y + 34, 19, { b: 1 }); T(v, 105, y + 36, 24, { b: 1, a: 'left', ltr: 1 }); y += 53; });
    y += 40;
    // بيانات التواصل
    T('بيانات التواصل', 406, y, 21, { b: 1 }); y += 36;
    [name, seller.phone, seller.email].filter(Boolean).forEach(t => { T(t, 406, y, 19, { b: 1, c: '#333', ltr: isL(t) }); y += 34; });
    // الشريط اللي تحت
    const fy = Math.max(y + 40, 1500); x.fillStyle = '#efefef'; x.fillRect(0, fy, W, 32);
    T('شكراً لشرائك من المتجر . نتمنى لك يوماً رائعاً !', W / 2, fy + 23, 18, { a: 'center', c: '#444' });
    return new Promise(ok => c.toBlob(b => b.arrayBuffer().then(a => ok({ jpg: new Uint8Array(a), w: W, h: H })), 'image/jpeg', 0.9));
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

  // نظام تجهيز لكل منصة بيع: ملف بصورة كل منتج + الخطوات من قاعدة channelSteps + لينك الطلب في لوحة المنصة (عام لأي براند وأي منصة)
  const chName = chIcon, live = liveCh;
  function prepHtml(list, c = 'amazon') {
    const nm = CONNECTORS[c]?.name || c;
    const one = o => `<section class="o"><h2>${esc(nm)} ${esc(o.number)}</h2><div class="m">${esc(o.city)}${o.at ? ' · ' + esc(String(o.at).slice(0, 10)) : ''}</div>
      ${o.items.map(i => `<div class="it">${i.img ? `<img src="${i.img}">` : '<div class="no">مفيش صورة</div>'}<div><b>${esc(i.name)}</b>${i.our ? `<div class="q">عندنا: ${esc(i.our)}</div>` : ''}<div class="q">الكمية: ${esc(i.qty)}</div><div class="m">${esc(i.sku)} ${esc(i.asin)}</div></div></div>`).join('')}</section>`;
    return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>تجهيز ${esc(nm)} ${list.length}</title><style>
      body{font-family:system-ui,Tahoma,sans-serif;margin:0;color:#222}.o{page-break-after:always;padding:24px 28px;max-width:720px;margin:auto}
      h2{margin:0 0 4px}.m{color:#666;font-size:.9em}.it{display:flex;gap:16px;align-items:center;border:1px solid #ddd;border-radius:8px;padding:10px;margin-top:12px}
      .it img{width:220px;height:220px;object-fit:contain}.no{width:220px;height:220px;display:flex;align-items:center;justify-content:center;background:#f3f3f3;color:#999}
      .q{font-size:1.6em;font-weight:700;margin-top:6px}.bar{position:sticky;top:0;background:#fff;padding:8px;text-align:center;border-bottom:1px solid #ddd}@media print{.bar{display:none}}</style></head>
      <body><div class="bar"><button onclick="print()">🖨️ اطبع / احفظ PDF</button></div>${list.map(one).join('')}</body></html>`;
  }
  const prepFiles = {};
  async function prepBtn(btn, c = 'amazon') {
    const label = `📦 ملف تجهيز ${CONNECTORS[c]?.name || c}`;
    if (prepFiles[c]) { const fs = [prepFiles[c]]; prepFiles[c] = null; btn.textContent = label;
      if (canShareFiles(fs)) return navigator.share({ files: fs }).catch(e => { if (e.name !== 'AbortError') saveAll(fs); });
      return saveAll(fs); }
    btn.disabled = true; btn.textContent = '⏳ بيجهّز صور المنتجات…';
    try { const r = await store.call('bundles', { brandId: brand.id, action: 'prep', channel: c });
      if (!r.orders?.length) { toast('مفيش طلبات مستنية تجهيز'); btn.textContent = label; return; }
      if (r.missing?.length) toast('ناقص: ' + r.missing.join(' · '));
      prepFiles[c] = new File([new TextEncoder().encode(prepHtml(r.orders, c))], `تجهيز ${CONNECTORS[c]?.name || c} ${r.orders.length}.html`, { type: 'text/html' });
      btn.textContent = `📤 ${r.orders.length} طلب جاهزين — دوس ابعت`;
    } catch (e) { toast('⚠️ ' + e.message); btn.textContent = label; } finally { btn.disabled = false; }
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
      <tr><td>الضريبة ${esc(i.taxPct)}%</td><td>${money(i.tax)}</td></tr><tr class="g"><td>الإجمالي</td><td>${money(i.total)} ${curSign()}</td></tr></table>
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
    const list = (mine || []).filter(b => b.status === 'open' && b.channel === 'salla');
    return h('div', { class: 'card' }, h('strong', {}, '📦 التجميعات'),
      h('div', { class: 'muted small' }, 'كل طلب بيتصدر بيدخل التجميعة المفتوحة. ' + (packers.length ? `«📥 ابعتها لـ ${packers.join(' و')}» بتوصّلها كاملة على شاشته وتقفلها، و«📤 واتساب» بيبعت نفس الملفات.` : '«📤 ابعت الكل» بيبعت البوليصات والفواتير مرة واحدة (واتساب للمجهز)، وبعد التسليم دوس «✅ اتبعتت» عشان تتقفل وأي طلب جديد يبدأ تجميعة جديدة.')),
      !list.length ? noBundles() : null,
      R.parcel ? h('div', { class: 'muted small' }, '📐 لو هتصدر بوليصة يدوي من المتجر: ' + R.parcel) : null,
      role !== 'viewer' ? h('button', { class: 'link small', disabled: busy, onclick: async e => {
        e.currentTarget.disabled = true;
        try { const r = await store.call('bundles', { brandId: brand.id, action: 'collect' }); if (r.added) toast(`اتضاف ${r.added} طلب للتجميعة ${r.id}`);
          outside = (await store.call('bundles', { brandId: brand.id, action: 'outside' })).orders; picked = new Set(); await load(); }
        catch (x) { toast('⚠️ ' + x.message); } } }, '➕ جمّع الطلبات اللي اتصدرت ومش في تجميعة') : null,
      outsideBox(),
      list.map(b => h('div', { class: 'ff-bundle' },
        h('div', {}, h('b', {}, b.id), h('span', { class: 'muted small' }, ` · ${chName(b.channel)} · ${b.n} طلب · مفتوحة`)),
        h('div', { class: 'muted small' }, b.orders.filter(o => !o.pickup).map(o => o.ref + (o.tracking ? ' (' + o.tracking + ')' : '') + (o.gift ? ' 🎁' : '')).join(' · ')),
        b.orders.filter(o => o.noLabel).map(o => labelRow(b, o)),
        b.orders.filter(o => o.problem).map(o => h('div', { class: 'small', style: 'background:#fdecea;border-radius:6px;padding:6px 8px;margin:4px 0' },
          h('b', {}, '⚠️ ' + o.ref + ': '), o.problem, orderUrl(b, o) ? h('a', { href: orderUrl(b, o), target: '_blank', rel: 'noopener', style: 'margin-inline-start:6px' }, 'افتح الطلب في المتجر ↗') : null)),
        h('div', { class: 'ff-files' },
          packBtn(b),
          b.channel === 'salla' ? h('button', { class: 'btn small' + (packers.length ? '' : ' primary'), onclick: e => shareBundle(b, e.currentTarget) }, packers.length ? '📤 واتساب' : '📤 ابعت الكل') : null,
          b.channel === 'salla' && b.orders.some(o => !o.pickup || o.tracking) ? h('button', { class: 'btn small', onclick: e => labels(b, e.currentTarget) }, '🧾 البوليصات PDF') : null,
          b.channel === 'salla' ? h('button', { class: 'btn small', onclick: async e => { const bt = e.currentTarget; bt.disabled = true; const t = bt.textContent; bt.textContent = '⏳ بيجيب فواتير سلة…';
            try { const r = await store.call('bundles', { brandId: brand.id, action: 'originalInvoices', id: b.id }); if (r.pdf) download(r.pdf, r.name); if (r.missing?.length) uiAlert((r.pdf ? `اتنزّل ${r.pages} صفحة. ` : '') + 'ناقص:\n' + r.missing.join('\n'), { tone: 'warn' }); }
            catch (x) { toast('⚠️ ' + x.message); } finally { bt.disabled = false; bt.textContent = t; } } }, '🧾 فواتير سلة الأصلية') : null,
          b.orders.some(o => o.gift) && R.giftFile !== 'off' ? h('button', { class: 'btn small', onclick: e => gifts(b, e.currentTarget) }, '🎁 ملف الإهداءات (' + b.orders.filter(o => o.gift).length + ')') : null,
          b.status === 'open' && role !== 'viewer' ? h('button', { class: 'btn small' + (packers.length ? '' : ' primary'), onclick: () => confirmRun(`بعت التجميعة ${b.id}؟ أي طلب يتصدر بعد كده هيبدأ تجميعة جديدة.`, { ok: 'أيوه، اتبعتت' }, () => store.call('bundles', { brandId: brand.id, action: 'close', id: b.id })) }, '✅ اتبعتت') : null))));
  }

  // ✅ تجميعات اتبعتت: تتقفل من «التجميعات» وتيجي هنا، وكل واحدة تتفتح وتعرض الطلبات اللي جواها وملفاتها
  let openSent = null, showSent = false;
  // طلب اتجهز ومحتاج يتعمل تاني: بيرجع لقايمة المجهز من هنا، لأي منصة. البوليصة والفاتورة وتأكيد الشحن مابيتغيروش
  async function repack(b, ref, on = false) {
    if (busy) return;
    busy = true; draw(); let ok = false;
    try { await store.call('bundles', { brandId: brand.id, action: 'repack', id: b.id, ref: String(ref), on }); ok = true; }
    catch (e) { uiError(e.message); } finally { busy = false; await load(); }
    if (ok) on ? toast(`الطلب ${ref} رجع «جهز»`) : undoToast(`الطلب ${ref} رجع لقايمة المجهز`, () => repack(b, ref, true));
  }
  const packStep = (b, o) => { if (!b.pack) return null;
    const ok = b.pack.status === 'done' || (b.pack.ticks || []).includes(String(o.ref));
    return h('div', { class: 'ff-files' }, h('span', { class: 'small ' + (ok ? 'ff-step ok' : 'ff-step') }, ok ? '✓ اتجهز' : o.factory ? '🏭 في التصنيع والتعبئة' : '○ لسه عند المجهز'),
      ok && b.pack.ticks && role !== 'viewer' ? h('button', { class: 'btn small', disabled: busy, onclick: () => repack(b, o.ref) }, '↩️ رجّعه للتجهيز') : null); };
  function sentBundles() {
    const list = (mine || []).filter(b => b.status === 'sent' && b.channel === tab).sort((a, b) => String(b.sentAt).localeCompare(String(a.sentAt)));
    if (!list.length) return null;
    return h('div', { class: 'card' },
      h('button', { class: 'link', onclick: () => { showSent = !showSent; draw(); } }, h('strong', {}, `✅ تجميعات اتبعتت (${list.length}) ${showSent ? '▴' : '▾'}`)),
      showSent ? list.map(b => h('div', { class: 'ff-bundle' },
        h('button', { class: 'link', style: 'text-align:start', onclick: () => { openSent = openSent === b.id ? null : b.id; draw(); } },
          h('b', {}, (openSent === b.id ? '▾ ' : '▸ ') + b.id), h('span', { class: 'muted small' }, ` · ${chName(b.channel)} · ${b.n} طلب · اتبعتت ${ago(b.sentAt)}${b.sentBy ? ' · ' + b.sentBy.split('@')[0] : ''}`)), packLine(b),
        openSent === b.id ? h('div', {},
          b.channel !== 'salla' ? h('div', { class: 'ff-sent-list' }, b.orders.map(o => channelRow(b, o))) : h('div', { class: 'ff-sent-list' }, b.orders.map(o => h('div', { class: 'ff-line small' },
            h('b', {}, o.ref), o.customer ? ' · ' + o.customer : '', o.city ? ' · ' + o.city : '',
            o.tracking ? h('span', { class: 'chip', style: 'margin-inline-start:6px' }, '🚚 ' + (o.courier ? o.courier.replace(/\s*\(.*\)$/, '') + ' ' : '') + o.tracking) : null,
            o.gift ? ' 🎁' : '',
            o.pickup ? h('span', { class: 'chip', style: 'margin-inline-start:6px' }, '🏬 ' + pickupPay(o)) : null,
            Array.isArray(o.items) && o.items.length ? h('div', { class: 'muted' }, o.items.map(i => typeof i === 'string' ? i : itemLine(i)).join(' · ')) : typeof o.items === 'string' ? h('div', { class: 'muted' }, o.items) : null,
            orderUrl(b, o) ? h('a', { href: orderUrl(b, o), target: '_blank', rel: 'noopener' }, 'افتح الطلب ↗') : null, packStep(b, o)))),
          h('div', { class: 'ff-files' }, packBtn(b),
            b.channel === 'salla' ? h('button', { class: 'btn small', onclick: e => shareBundle(b, e.currentTarget) }, '📤 واتساب') : channelFiles(b),
            b.channel === 'salla' && b.orders.some(o => !o.pickup || o.tracking) ? h('button', { class: 'btn small', onclick: e => labels(b, e.currentTarget) }, '🧾 البوليصات PDF') : null,
            b.channel === 'salla' ? h('button', { class: 'btn small', onclick: async e => { const bt = e.currentTarget; bt.disabled = true; const t = bt.textContent; bt.textContent = '⏳ بيجيب فواتير سلة…';
              try { const r = await store.call('bundles', { brandId: brand.id, action: 'originalInvoices', id: b.id }); if (r.pdf) download(r.pdf, r.name); if (r.missing?.length) uiAlert((r.pdf ? `اتنزّل ${r.pages} صفحة. ` : '') + 'ناقص:\n' + r.missing.join('\n'), { tone: 'warn' }); }
              catch (x) { toast('⚠️ ' + x.message); } finally { bt.disabled = false; bt.textContent = t; } } }, '🧾 فواتير سلة الأصلية') : null)) : null)) : null);
  }

  function bundles() {
    const open = (board?.bundles || []).filter(b => !/اتبعت/.test(String(b['الحالة'] || ''))).slice(-10).reverse();
    if (!open.length) return null;
    const file = (u, label) => u ? h('a', { class: 'btn small', href: '#', 'data-label': label, onclick: e => { e.preventDefault(); openFile(u, e.currentTarget); } }, label) : null;
    return h('div', { class: 'card' }, h('strong', {}, 'تجميعات اللوحة القديمة'), h('div', { class: 'muted small' }, 'تجميعات لوحة الطلبات القديمة (اللي اتعملت قبل الإصدار من المنصة).'),
      open.map(b => h('div', { class: 'ff-bundle' },
        h('div', {}, h('b', {}, b['رقم التجميعة']), h('span', { class: 'muted small' }, ` · ${b['عدد الطلبات'] || 0} طلب · ${b['التكلفة'] || 0} ${curSign()} · ${b['الحالة'] || ''}`)),
        h('div', { class: 'ff-files' }, (() => { const us = [b['رابط البوليصات'], b['رابط الفواتير'], b['رابط التجهيز']].filter(Boolean); if (!us.length) return null; prefetch(us);
            const btn = h('button', { class: 'btn small primary', onclick: e => shareAll(us, e.currentTarget) });
            const label = () => { const n = us.filter(u => ready.has(u)).length; btn.textContent = n === us.length ? '📤 ابعت الكل' : `⏳ بيحمّل الملفات ${n}/${us.length}`; };
            label(); us.forEach(u => fetchFile(u).then(label, label)); return btn; })(),
          file(b['رابط البوليصات'], '🧾 البوليصات'), file(b['رابط الفواتير'], '📄 الفواتير'), file(b['رابط التجهيز'], '📦 التجهيز'),
          role !== 'viewer' ? h('button', { class: 'btn small primary', onclick: () => confirmRun(`بعت التجميعة ${b['رقم التجميعة']}؟ أي طلب جديد هيتجمع في تجميعة جديدة.`, { ok: 'أيوه، اتبعتت' }, () => call('markBundleSent', b['رقم التجميعة'], true)) }, '✅ اتبعتت') : null))));
  }

  // تحويل بنكي مستني تأكيد: رسالة جاهزة لأبو فهد، ورسالة جاهزة من خدمة العملاء للعميل، و«اتأكد» يصدره على طول و«اتلغى» يلغيه في سلة.
  const first = n => String(n || '').trim().split(/\s+/).find(w => w.length > 1 && !/^(.)\1+$/.test(w)) || '';
  const wa = (phone, text) => `https://wa.me/${String(phone || '').replace(/\D/g, '').replace(/^05/, '9665')}?text=${encodeURIComponent(text)}`;
  const copy = async (t, what) => { try { await navigator.clipboard.writeText(t); toast(`اتنسخت ${what} ✓`); } catch { uiCopy('انسخها من هنا:', t); } };
  const receipts = new Map();
  function transferBox(p) {
    const ref = String(p.ref), amt = p.total ? `${p.total} ${curSign()}` : '';
    const cust = `هلا ${first(p.customer)} 🌿\nمعك خدمة عملاء ${brand.name}. وصلنا طلبك رقم ${ref}${amt ? ' بقيمة ' + amt : ''} بالتحويل البنكي، ولو تكرّمت أرسل لنا صورة إيصال التحويل عشان نأكده ونشحن طلبك على طول. شكرًا لك 🤍`;
    const msg = (label, text, phone, kind) => h('details', { class: 'ff-msg' }, h('summary', {}, label),
      h('div', { class: 'ff-msg-text' }, text),
      h('div', { class: 'ff-files' }, h('a', { class: 'btn small primary', href: wa(phone, text), target: '_blank', rel: 'noopener' }, '📲 افتح واتساب'), h('button', { class: 'btn small', onclick: () => copy(text, 'الرسالة') }, '📋 نسخ'),
        kind && p.handoff?.status !== 'open' ? handoffBtn(p, kind, text) : null));
    const team = p.teamMade || (p.handoff?.status === 'open' && p.handoff.kind === 'teamTransfer');
    return h('div', { class: 'ff-transfer' },
      team ? h('div', { class: 'small' }, h('b', {}, `👥 الطلب ده معمول من الفريق${p.teamBy ? ` (${p.teamBy})` : ''}`), '، فالقرار عندهم: متأكدين من التحويل، أو محتاجين تأكيد المالك.') : null,
      p.askedBy ? h('div', { class: 'small' }, h('b', {}, `🏦 ${p.askedBy}: محتاج تأكيد المالك`), '. الرسالة والإيصال جاهزين تحت، ابعتهم للمالك.') : null,
      team && p.handoff?.status !== 'open' ? handoffBtn(p, 'teamTransfer', `الطلب #${ref}${p.customer ? ' — ' + p.customer : ''}${amt ? ' — ' + amt : ''} معمول من عندنا بتحويل بنكي. الدفع تمام؟`, `📌 اطلب التأكيد من ${p.teamBy || 'الفريق'}`) : null,
      team ? null : ownerBox(p, { cache: receipts, open: !!p.askedBy, phone: R.ownerPhone || '', wa, copy, toast, isMobile, fetchReceipt: o => store.call('bundles', { brandId: brand.id, action: 'receipt', id: String(o.id) }) }),
      team || p.askedBy ? null : msg('💬 رسالة الدعم للعميل', cust, p.phone, 'transfer'),
      isMgr || canIss ? h('div', { class: 'ff-files' },
        canIss ? h('button', { class: 'btn small primary', disabled: busy, onclick: () => issue([ref], [ref], fraudHold(p) && member?.isAdmin ? [ref] : []) }, '✅ اتأكد — صدّره') : null,
        isMgr ? h('button', { class: 'btn small', disabled: busy, style: 'color:#b3261e', onclick: () => cancelOrder(p) }, '❌ اتلغى') : null) : null);
  }
  // «حوّلها لخدمة العملاء»: مهمة عاجلة في «مهامي» لأقل حد عنده شغل بدور خدمة العملاء في البراند + تنبيه
  const handoffBtn = (p, kind, text, label = '📌 حوّلها لخدمة العملاء (عاجل)') => h('button', { class: 'btn small', onclick: async e => {
    const b = e.currentTarget; b.disabled = true;
    try { const r = await store.call('bundles', { brandId: brand.id, action: 'handoff', ref: String(p.ref), kind, text, phone: p.phone || '', customer: p.customer || '', teamBy: p.teamBy || '' });
      b.textContent = r.already ? `✓ عند ${r.assigneeName} من قبل` : `✓ اتحولت لـ ${r.assigneeName}`; toast(b.textContent); load(); }
    catch (x) { b.disabled = false; toast('⚠️ ' + x.message); } } }, label);
  // رسايل الدعم الجاهزة للإهداء والعنوان الناقص (زي اللوحة القديمة): واتساب العميل مباشرة أو نسخ.
  const support = R.supportPhone ? `\nولو حاب تكلمنا مباشرة: واتساب ${R.supportPhone}` : '';
  function supportBox(p) {
    const ref = String(p.ref), flags = String(p.flags || '') + ' ' + String(p.msg || '');
    const out = [];
    const hello = `هلا ${first(p.customer)} 🌿\nمعك خدمة عملاء ${brand.name}. `;
    if (p.addressIssue || /عنوان ناقص|عنوان الشحن ناقص/.test(flags)) out.push(['address', '💬 رسالة العنوان للعميل', `هلا ${first(p.customer)} 🌿\nمعك خدمة عملاء ${brand.name}. طلبك رقم ${ref} جاهز للشحن، بس العنوان ناقص (الحي/الشارع/العنوان الوطني المختصر). ممكن ترسل لنا العنوان الوطني أو موقعك على الخريطة عشان نشحن لك على طول؟ شكرًا لك 🤍${support}`]);
    else if (p.flipped) out.push(['delivery', '💬 رسالة عنوان التوصيل للعميل', `${hello}بخصوص طلبك رقم ${ref}، ممكن ترسل لنا العنوان الوطني المختصر عشان نأكد التوصيل ونشحن لك على طول؟ شكرًا لك 🤍${support}`]);
    if (/إهداء|اهداء|🎁/.test(flags)) out.push(['gift', '💬 رسالة الإهداء للعميل', `هلا ${first(p.customer)} 🌿\nمعك خدمة عملاء ${brand.name}. وصلنا طلبك رقم ${ref} كإهداء 🎁 ممكن تأكد لنا اسم المُهدى إليه ورقمه، والعبارة اللي تحب نكتبها في كرت الإهداء؟ شكرًا لك 🤍${support}`]);
    if (!out.length) return null;
    return h('div', { class: 'ff-transfer' }, out.map(([kind, label, text]) => h('details', { class: 'ff-msg' }, h('summary', {}, label),
      h('div', { class: 'ff-msg-text' }, text),
      h('div', { class: 'ff-files' }, p.phone ? h('a', { class: 'btn small primary', href: wa(p.phone, text), target: '_blank', rel: 'noopener' }, '📲 افتح واتساب') : null,
        h('button', { class: 'btn small', onclick: () => copy(text, 'الرسالة') }, '📋 نسخ'), handoffBtn(p, kind, text)))));
  }
  async function cancelOrder(p) {
    const ref = String(p.ref);
    await confirmRun(`إلغاء الطلب ${ref} (${p.customer || ''}) في سلة لأن التحويل ماوصلش؟\nحالته في سلة هتبقى «ملغي».`, { ok: 'الغي الطلب', cancel: 'رجوع', danger: true }, async () => {
      const r = await store.call('sallaTools', { brandId: brand.id, action: 'setStatus', args: { refs: [ref], slug: 'canceled', note: 'اتلغى من المنصة: التحويل البنكي ماوصلش' } });
      const x = (r || [])[0];
      if (!x?.ok) throw new Error(x?.msg || 'سلة رفضت الإلغاء');
      toast(`اتلغى ${ref} ✓`);
    });
  }

  // ملاحظة على الطلب، و«وقّف» بيمنع إصداره (من السيرفر كمان) لحد ما حد يفكّه
  const saveNote = async (p, text, hold) => { busy = true; draw(); try { await store.call('bundles', { brandId: brand.id, action: 'note', ref: String(p.ref), text, hold, ...(p.ch ? { channel: p.ch } : {}) }); return true; } catch (e) { toast('⚠️ ' + e.message); } finally { busy = false; if (p.ch) { await loadBoard(p.ch); draw(); } else await load(); } };
  // استلام من الفرع عند المحل: يتشال بضغطة، ويرجع من «تراجع» أو من «محتاج قرار»
  const dropPick = async o => { busy = true; draw(); let r = null; toast('بيشيله من المحل…');
    try { r = await store.call('bundles', { brandId: brand.id, action: 'pickup', act: 'drop', ref: o.ref }); } catch (e) { toast('⚠️ ' + e.message); } finally { busy = false; await load(); }
    if (r) undoToast(`اتشال الطلب ${o.ref} من تجهيز المحل`, () => saveNote(o, r.prev || '', false)); };
  // سلة ماادتش ملف البوليصة للمنصة: بيتحط رابطه بالإيد مرة واحدة
  const labelRow = (b, o) => h('div', { class: 'ff-pickrow small' }, h('span', {}, h('b', {}, '🧾 ' + o.ref), ` · ملف بوليصة ${now(o.courier) || 'الشركة'} ناقص`),
    orderUrl(b, o) ? h('a', { class: 'btn small', href: orderUrl(b, o), target: '_blank', rel: 'noopener' }, 'افتح الطلب في سلة ↗') : null,
    role !== 'viewer' ? h('button', { class: 'btn small', disabled: busy, onclick: async () => {
      const u = await uiPrompt(`رابط بوليصة الطلب ${o.ref}`, '', { long: true, placeholder: 'من سلة: «طباعة بوليصة الشحن»، وانسخ رابط الملف اللي هيفتح', ok: 'احفظ', check: v => (v.trim() ? '' : 'حط الرابط') });
      if (u === null) return;
      try { busy = true; draw(); await store.call('bundles', { brandId: brand.id, action: 'setLabel', id: b.id, ref: o.ref, url: u.trim() }); toast('اتحفظ، والبوليصة هتنزل مع التجميعة'); }
      catch (e) { uiError(e.message); } finally { busy = false; await load(); } } }, '📎 حط رابط البوليصة') : null);
  const folds = {};
  const desk = () => pickupDesk(picks, { can: role !== 'viewer', folds, images: async () => Object.fromEntries(picks.map(o => [o.ref, o.items.map(i => [(lines.get(String(o.id)) || []).find(l => l.name === i.name)?.image].filter(Boolean))])), reload: load, act: (act, o, collected) => store.call('bundles', { brandId: brand.id, action: 'pickup', act, ref: o.ref, collected }),
    extra: o => [inStore({ ...o, id: o.id }), role !== 'viewer' ? h('button', { class: 'btn small', disabled: busy, onclick: () => dropPick(o) }, '⛔ شيله من المحل') : null, pickupBtn(o)] });
  // منتج جه من المنصة باسم مش عربي: الاسم العربي بيتصحّح من هنا (بيتغيّر عندنا بس، مش في إعلان المنصة)
  const nameBtns = (c, o) => role === 'viewer' || !Array.isArray(o.items) ? [] : o.items.filter(i => i.nameOrig).map((i, k, a) => h('button', { class: 'btn small', disabled: busy, onclick: async () => {
    const t = await uiPrompt(`الاسم العربي للمنتج؟\nالاسم على ${chLabel(c)}: ${i.nameOrig}`, i.name, { title: 'اسم المنتج', long: true, ok: 'احفظ', placeholder: 'سيبه فاضي عشان يرجع للاسم التلقائي', check: v => (v && !/[\u0621-\u064A]{2,}/.test(v) ? 'اكتب الاسم بالعربي.' : null) });
    if (t === null || t.trim() === i.name) return;
    busy = true; draw();
    try { await store.call('bundles', { brandId: brand.id, action: 'itemName', channel: c, key: i.productRef || i.sku || i.nameOrig, orig: i.nameOrig, name: t.trim() }); await loadOthers(); toast('الاسم اتحفظ لكل طلبات المنتج ده'); }
    catch (e) { uiError(e.message); } finally { busy = false; draw(); } } }, a.length > 1 ? `✏️ اسم المنتج ${k + 1}` : '✏️ اسم المنتج'));
  // المنتج ده اسمه إيه عندنا؟ بيتحفظ للمنتج، فيظهر في كل طلباته هنا وعند المجهز
  const ourBtns = (c, o) => role === 'viewer' || !NAMED.includes(c) || !Array.isArray(o.items) ? [] : o.items.map((i, k, a) => h('button', { class: 'btn small', disabled: busy, onclick: async () => {
    const t = await uiPrompt(`المنتج ده اسمه إيه عندنا؟\nاسمه على ${chLabel(c)}: ${i.name}`, i.our || '', { title: 'اسمه عندنا', long: true, ok: 'احفظ', placeholder: 'اكتب كوده في المتجر (زي Mkh_029) والاسم والصورة هييجوا لوحدهم، أو اكتب الاسم' });
    if (t === null || t.trim() === (i.our || '')) return;
    busy = true; draw();
    try { await store.call('bundles', { brandId: brand.id, action: 'ourName', channel: c, rows: [{ key: i.productRef || i.sku || i.nameOrig || i.name, our: t.trim() }] }); await loadOthers(); toast('اتحفظ، وهيظهر في كل طلبات المنتج ده'); }
    catch (e) { uiError(e.message); } finally { busy = false; draw(); } } }, a.length > 1 ? `🏷️ اسم المنتج ${k + 1} عندنا` : '🏷️ اسمه عندنا'));
  function noteBox(p) {
    const n = p.note, edit = role !== 'viewer';
    const ask = async hold => { const t = await uiPrompt(hold ? `توقف الطلب ${p.ref}؟ مش هيتصدر لحد ما حد يفكّه.` : `ملاحظة على الطلب ${p.ref}`, n?.text || '', { long: true, placeholder: hold ? 'السبب، مثلًا: مستنيين رد العميل' : 'مثلًا: غلّفه كويس', ok: hold ? 'وقّفه' : 'احفظ', check: v => (hold && !v ? 'اكتب السبب عشان اللي بعدك يعرف.' : null) });
      if (t !== null) await saveNote(p, t.trim(), hold); };
    return h('div', { class: 'ff-note' + (n?.hold ? ' hold' : '') },
      n ? h('div', { class: 'small' }, n.hold ? '⛔ ' : '📝 ', h('b', { dir: 'auto' }, n.text), h('span', { class: 'muted' }, ` — ${n.byName || ''} ${ago(n.at)}`)) : null,
      edit ? h('div', { class: 'ff-files' },
        n?.dropped ? h('button', { class: 'btn small', disabled: busy, onclick: () => saveNote(p, n.prev || '', false) }, '↩️ رجّعه للمحل') : n?.hold ? h('button', { class: 'btn small', disabled: busy, onclick: () => saveNote(p, n.text, false) }, '▶️ فكّ الوقف') : h('button', { class: 'btn small', disabled: busy, onclick: () => ask(true) }, '⛔ وقّف الطلب'),
        h('button', { class: 'btn small', disabled: busy, onclick: () => ask(!!n?.hold) }, n ? '✏️ عدّل الملاحظة' : '📝 ملاحظة'),
        n && !n.hold ? h('button', { class: 'btn small', disabled: busy, onclick: async () => { if (await saveNote(p, '', false)) undoToast(`اتشالت ملاحظة الطلب ${p.ref}`, () => saveNote(p, n.text, false)); } }, '✕ شيلها') : null) : null);
  }
  // استلام من الفرع: مالوش بوليصة، وفاتورته بتنزل لوحدها كمان لو العميل جه قبل التجميعة
  const pickupBtn = p => p.id && p.pickup ? h('div', { class: 'ff-files' }, h('button', { class: 'btn small', onclick: async e => {
    const bt = e.currentTarget, t = bt.textContent; bt.disabled = true; bt.textContent = '⏳ بيجيب الفاتورة…';
    try { const r = await store.call('bundles', { brandId: brand.id, action: 'invoiceOne', id: String(p.id), ref: String(p.ref) }); if (!r.pdf) throw new Error((r.missing || []).join(' · ') || 'سلة ماطلعتش الفاتورة'); download(r.pdf, r.name); }
    catch (x) { toast('⚠️ ' + x.message); } finally { bt.disabled = false; bt.textContent = t; } } }, '🧾 فاتورة الاستلام من الفرع')) : null;

  // الوصلة بسلة: تنبيه ظاهر بس لو فيه مشكلة أو المفتاح قرب يخلص
  function healthBox() {
    if (!health) return null;
    const out = [], days = health.expires ? Math.floor((Date.parse(health.expires) - Date.now()) / 864e5) : null;
    if (health.failSince && Date.now() - Date.parse(health.failSince) > 10 * 60e3) out.push(`⛔ سحب الطلبات من سلة واقف ${ago(health.failSince)}. الأرقام اللي تحت ممكن تكون ناقصة.`);
    else if (health.okAt && Date.now() - Date.parse(health.okAt) > 45 * 60e3) out.push(`⛔ آخر سحب ناجح من سلة ${ago(health.okAt)}. الأرقام اللي تحت ممكن تكون ناقصة.`);
    if (days != null && days <= 4) out.push(days < 0 ? '🔑 مفتاح سلة خلص، فالسحب والإصدار واقفين.' : `🔑 مفتاح سلة هيخلص ${days === 0 ? 'النهارده' : days === 1 ? 'بكرة' : `بعد ${days} أيام`}. بعدها السحب والإصدار هيقفوا.`);
    if (!out.length) return null;
    return h('div', { class: 'card ff-sec warn' }, out.map(x => h('div', {}, x)), member?.isAdmin ? h('a', { href: `#/${brand.id}/admin` }, 'افتح وصلة التجهيز في الإدارة ←') : h('div', { class: 'muted small' }, 'مدير النظام بيوصله تنبيه بيها.'));
  }

  function actions() {
    if (role === 'viewer') return h('div', { class: 'ff-actions' }, h('button', { class: 'btn ghost', disabled: busy, onclick: () => load() }, '↻ تحديث'));
    return h('div', { class: 'ff-actions' },
      canIss ? h('button', { class: 'btn primary big', disabled: busy || !readyList().length, onclick: () => issue() }, `🚀 أصدر الجاهز (${readyList().length})`) : null,
      rulesBtn('salla'),
      h('button', { class: 'btn', disabled: busy, onclick: async () => { busy = true; draw(); toast('بيسحب الطلبات الجديدة من سلة…'); try { await load(true); } finally { busy = false; draw(); } } }, '🔄 حدّث من سلة'),
      h('span', { class: 'muted small ff-ago' }, at ? `آخر تحديث ${ago(at)} · سلة بتتقري لوحدها كل دقيقتين${health?.hookAt ? ' ومع كل تنبيه' : ''}` : ''));
  }

  const open_ = () => (plan || []).filter(p => !DONE.test(p.msg || ''));
  const readyList = () => open_().filter(p => p.id && !p.skip && p.ok !== false);
  const atSupport = () => open_().filter(p => p.handoff?.status === 'open');
  const held = () => open_().filter(p => !readyList().includes(p) && !atSupport().includes(p));
  // «عند خدمة العملاء» / «خلصت»: مين، من امتى، وملاحظته
  function handoffLine(p) {
    const x = p.handoff; if (!x) return null;
    if (x.status === 'done' && p.askedBy) return h('div', { class: 'muted small' }, `رجع من ${x.assigneeName} ${ago(x.doneAt)}${x.note ? ' — ' + x.note : ''}`);
    if (x.status === 'done') return h('div', { class: 'small', style: 'color:#2e7d32' }, `${x.decision === 'sure' ? '✅ متأكد من التحويل' : `✅ خدمة العملاء خلصت (${x.label})`} — ${x.assigneeName} ${ago(x.doneAt)}${x.note ? ' — ' + x.note : ''}`);
    return h('div', { class: 'ff-files' }, h('span', { class: 'muted small' }, `اتحول ${ago(x.at)}`),
      role !== 'viewer' ? h('button', { class: 'btn small', disabled: busy, onclick: () => confirmRun(`ترجّع الطلب ${p.ref} لقايمة الإصدار من غير ما تستنى خدمة العملاء؟`, { ok: 'رجّعه' }, () => store.call('bundles', { brandId: brand.id, action: 'handoffBack', ref: String(p.ref), channel: p.ch }).then(() => p.ch && loadBoard(p.ch))) }, '↩️ رجّعه للقايمة') : null);
  }

  // طلب منصة محتاج حد يكلّم العميل أو المنصة: اللي بيحوّل بيكتب المطلوب، والطلب بيقف لحد ما المهمة تخلص
  const askDesk = (c, ref) => role === 'viewer' ? null : h('div', { class: 'ff-files' }, h('button', { class: 'btn small', disabled: busy, onclick: async () => {
    const t = await uiPrompt(`تحوّل الطلب ${ref} لخدمة العملاء؟\nهيقف عن الإصدار لحد ما يخلصوا أو ترجّعه بنفسك.`, '', { title: 'خدمة العملاء', long: true, placeholder: 'المطلوب، مثلًا: اتأكد من العنوان مع العميل', ok: 'حوّله', check: v => (v ? null : 'اكتب المطلوب عشان اللي هيستلمه يعرف.') });
    if (t === null) return;
    busy = true; draw();
    try { const r = await store.call('bundles', { brandId: brand.id, action: 'handoff', channel: c, ref: String(ref), kind: 'support', text: t.trim() }); toast(r.already ? `عند ${r.assigneeName} من قبل` : `✓ اتحول لـ ${r.assigneeName}`); await loadBoard(c); }
    catch (e) { uiError(e.message); } finally { busy = false; draw(); } } }, '📌 حوّله لخدمة العملاء'));

  // تنبيه احتيال من المتجر: القرار لمدير النظام، بعد ما يراجع العميل
  const fraudHold = p => R.fraud === 'hold' && /احتيال/.test(p.flags || '');
  const fraudBox = p => fraudHold(p) && /احتيال/.test(p.msg || '') && canIss && member?.isAdmin ? h('div', { class: 'ff-transfer' },
    h('div', { class: 'small' }, 'راجع العميل والدفع الأول. ' + (p.convert ? `اقبله من هنا مش من سلة: سلة بتصدره أول ما تقبله على «${co(p.courier)}» من غير ما يتحول لـ${p.convertTo || 'الشركة البديلة'}.` : 'لو قبلته هيتصدر ويدخل التجميعة.')),
    h('div', { class: 'ff-files' }, h('button', { class: 'btn small primary', disabled: busy, onclick: () => issue([String(p.ref)], [], [String(p.ref)]) }, p.pickup ? '✅ راجعته، ابعته للمحل' : '✅ راجعته، صدّره'))) : null;

  // جه منين (إعلان، بحث، مباشر…)، ولو عن طريق خدمة العملاء: مين
  const VIA = { made: 'عمل الطلب للعميل من لوحة المتجر', sold: 'العميل اشترى بعد التواصل معاه', coupon: 'العميل استخدم كوبون الموظف' };
  const originChips = g => !g ? [] : [
    g.cs ? h('span', { class: 'chip ff-cs', title: VIA[g.cs.via] || '' }, '🎧 خدمة العملاء' + (g.cs.by ? ': ' + g.cs.by : '')) : null,
    g.source ? h('span', { class: 'chip ff-src' }, '🔗 المصدر: ', h('bdi', {}, g.source)) : null];

  // شكل كارت الطلب واحد لكل المنصات: الرقم والعميل ولينكه، البيانات، المنتجات، حالته، وبعدها أزراره
  const cardShell = ({ ref, who, city, ok, link, chips, items, state, warn, more }) => h('div', { class: 'ff-order' },
    h('div', { class: 'ff-o-head' }, h('b', { dir: 'ltr' }, ref), who ? h('span', {}, who) : null, city ? h('span', { class: 'muted small' }, city) : null, ok ? link() : null),
    h('div', { class: 'ff-o-meta small' }, chips), items,
    h('div', { class: 'small', style: `color:${ok ? '#2e7d32' : '#b26a00'};font-weight:700` }, state), warn || null,
    // اللي محتاج قرار: الزرار تحت سبب الوقفة على طول، مش فوق جنب الاسم
    ok ? null : h('div', { class: 'ff-files' }, link('primary')), more);

  function orderCard(p) {
    const ok = readyList().includes(p), bank = /تحويل بنكي/.test(p.msg || '') || p.handoff?.status === 'open' && p.handoff.kind === 'teamTransfer';
    return cardShell({ ref: p.ref, who: p.customer, city: p.city, ok, link: cls => inStore(p, cls), chips: [originChips(p.origin),
        p.courier ? h('span', { class: 'chip' }, '🚚 ' + (p.convert ? co(p.courier) + ' ← ' + (p.convertTo || 'الشركة البديلة') : now(p.courier))) : null,
        p.pickup ? h('span', { class: 'chip' }, '🏬 استلام من الفرع') : null,
        p.pickup ? h('span', { class: 'chip', style: p.paid ? 'background:#e6f4ea' : 'background:#fff4e0' }, pickupPay(p)) : null,
        p.pay ? h('span', { class: 'chip' }, '💳 ' + payName(p.pay)) : null,
        p.total ? h('span', { class: 'chip' }, 'الإجمالي ' + p.total + ' ' + curSign()) : null,
        p.statusName ? h('span', { class: 'chip' }, p.statusName) : null,
        p.at ? h('span', { class: 'muted' }, ago(p.at)) : null,
        /عنوان ناقص/.test(p.flags || '') ? h('span', { class: 'chip', style: 'background:#fdecea' }, '📍 عنوان ناقص') : null,
        /إهداء|اهداء/.test(p.flags || '') ? h('span', { class: 'chip' }, '🎁 إهداء') : null,
        isLate(p) ? h('span', { class: 'chip', style: 'background:#fdecea;color:#b3261e' }, '⏰ متأخر') : null],
      items: linesOf(p).length ? orderItems(store, brand.id, { channel: 'salla', items: linesOf(p) }, 4, curSign()) : null,
      state: ok ? (p.pickup ? '✓ جاهز، هيظهر في تجهيز المحل لوحده من غير بوليصة' : '✓ جاهز للإصدار') : '⚠️ ' + (p.msg || 'مش جاهز'),
      warn: p.addressIssue && p.handoff?.status !== 'open' ? h('div', { class: 'small', style: 'color:#b26a00;font-weight:700' }, '📍 ' + p.addressIssue) : null,
      more: [handoffLine(p),
      bank && role !== 'viewer' ? transferBox(p) : null, fraudBox(p),
      role !== 'viewer' && p.handoff?.status !== 'open' ? supportBox(p) : null,
      pickupBtn(p), noteBox(p),
      canIss && ok ? h('button', { class: 'btn small', disabled: busy, onclick: () => issue([String(p.ref)]) }, p.pickup ? 'ابعته للمحل دلوقتي' : 'صدّره دلوقتي') : null] });
  }

  function orders() {
    if (err) return h('div', { class: 'card' }, empty('⚠️ ' + err));
    if (!plan) return h('div', { class: 'card' }, h('div', { class: 'loading' }, 'بيحمّل الطلبات من سلة…'));
    const done = (plan || []).filter(p => DONE.test(p.msg || ''));
    const late = open_().filter(isLate);
    return h('div', {}, ...sellers.filter(c => c !== 'salla').map(nearBox),
      late.length ? h('div', { class: 'card ff-sec warn' }, h('strong', {}, `⏰ ${late.length} طلب متأخر — محتاج تدخلك`),
        h('div', { class: 'muted small' }, `فاتوا ${Number(R.lateHours) || 24} ساعة من غير بوليصة: `, late.map(p => `${p.ref} (${p.msg ? p.msg.split('—')[0].trim() : 'جاهز'})`).join(' · '))) : null,
      h('div', { class: 'card' }, h('strong', {}, `🟢 جاهز للإصدار (${readyList().length})`),
        (n => n ? h('div', { class: 'muted small' }, `🎧 منهم ${count(n)} عن طريق خدمة العملاء`) : null)(readyList().filter(p => p.origin?.cs).length),
        readyList().length ? readyList().map(orderCard) : empty('مفيش طلبات جاهزة دلوقتي ✓')),
      held().length ? h('div', { class: 'card ff-sec warn' }, h('strong', {}, `⚠️ محتاج قرار (${held().length})`),
        h('div', { class: 'muted small' }, 'مستنيين حاجة قبل الإصدار حسب قواعد البراند (تحويل بنكي، احتيال، إهداء، عنوان ناقص، دولي…).'), held().map(orderCard)) : null,
      atSupport().length ? h('div', { class: 'card ff-sec' }, h('strong', {}, `📌 عند خدمة العملاء (${atSupport().length})`),
        h('div', { class: 'muted small' }, 'مش هيتصدروا لحد ما خدمة العملاء تدوس «تم»، وبعدها يرجعوا للقايمة لوحدهم.'), atSupport().map(orderCard)) : null,
      done.length ? h('div', { class: 'card' }, h('button', { class: 'link small', onclick: () => { showDone = !showDone; draw(); } }, showDone ? 'اخفي اللي اتصدر' : `✓ ${done.length} اتصدروا أو اتقفلوا في سلة — اعرضهم`),
        showDone ? done.map(p => h('div', { class: 'ff-line muted' }, `${p.ref} — ${p.customer || ''} — ${p.statusName || p.msg}`)) : null) : null);
  }

  // طلبات المنصات التانية (أمازون، نون، ترينديول…) اللي بتتشحن من عندنا ولسه مفتوحة. اللي المنصة بتشحنه بنفسها (FBA/FBN) مش هنا.
  let others = null, originOf = null; // مصدر الطلب للمتاجر التانية (ووكومرس) بيتحسب هنا
  const OPEN = ['new', 'on_hold', 'preparing'], SELF = ['AFN', 'FBN'];
  const loadOthers = () => store.ordersSince(brand.id, new Date(Date.now() - 30 * 864e5).toISOString()).then(os => {
    others = os.filter(o => o.channel !== 'salla' && OPEN.includes(o.status) && !SELF.includes(Object.values(o.ext || {})[0]?.fulfillment)); if (!busy) draw();
    if (!originOf && others.some(o => o.attribution)) import('../shared/order-origin.js').then(m => { originOf = m.orderOrigin; if (!busy) draw(); }).catch(e => console.warn('origin', e.message));
    for (const c of new Set(others.map(o => o.channel))) loadBoard(c);
    return loadShip();
  }).catch(e => { others ||= []; console.warn('channel orders', e.message); });
  // صور المنتجات والملاحظات بتاعة طلبات المنصة بتيجي بعد القايمة. لو ماجتش: الصورة من قسم المنتجات ومن غير زراير الملاحظات
  const boards = new Map();
  const loadBoard = c => store.call('bundles', { brandId: brand.id, action: 'channelBoard', channel: c }).then(b => { boards.set(c, b); if (!busy) draw(); }).catch(e => console.warn('channel board', e.message));
  // ميعاد الشحن: السيرفر (shipWatch) بينبّه ويسجّل، وهنا العدّاد ونسبة التأخير
  const ship = new Map();
  async function loadShip() {
    const cs = [...new Set([...sellers.filter(c => c !== 'salla' && liveCh(c)), ...others.filter(o => o.shipDue).map(o => o.channel)])], got = await Promise.all(cs.map(c => store.mdoc(brand.id, 'fulfillment', 'status', `ship_${c}`).catch(() => null)));
    cs.forEach((c, k) => got[k] && ship.set(c, got[k])); if (got.some(Boolean) && !busy) draw();
  }
  const rowsOf = c => new Map((mine || []).filter(b => b.channel === c).flatMap(b => b.orders).filter(o => o.tracking || o.confirmed).map(o => [String(o.ref), o]));
  // كل اللي لسه شحنه ماتأكدش، حتى اللي في التجميعة، والأقرب ميعاد الأول
  const dueList = c => { const r = rowsOf(c); return (others || []).filter(o => o.channel === c && o.shipDue && !r.get(String(o.number))?.confirmed).map(o => ({ o, row: r.get(String(o.number)) })).sort((a, b) => a.o.shipDue.localeCompare(b.o.shipDue)); };
  const dueChip = (o, c) => { const s = shipStage(o.shipDue, Date.now(), warnHours(rulesFor(brand, c)) || 12); return h('span', { class: 'chip ff-due ' + (s || '') }, `${s === 'missed' ? '❌' : s ? '⏳' : '🕒'} ${leftText(o.shipDue)} · ${dueText(o.shipDue)}`); };
  const nearDue = c => { const w = warnHours(rulesFor(brand, c)); return w ? dueList(c).filter(x => shipStage(x.o.shipDue, Date.now(), w)) : []; };
  const nearBox = c => { const l = nearDue(c); return !l.length ? null : h('div', { class: 'card ff-sec warn' }, h('strong', {}, `⏳ ${count(l.length)} ${chLabel(c)} لازم ${l.length === 1 ? 'يتأكد شحنه' : 'يتأكد شحنهم'} قبل الميعاد`),
    l.map(({ o, row }) => h('div', { class: 'ff-line small ff-dueline' }, h('b', { dir: 'ltr' }, '#' + o.number), dueChip(o, c), row ? h('span', {}, 'البوليصة طالعة والشحن لسه ماتأكدش') : null))); };
  const PERF = { amazon: 'https://sellercentral.amazon.sa/performance/dashboard' };
  function shipCard(c) {
    const d = ship.get(c), w = warnHours(rulesFor(brand, c)), l = dueList(c);
    if (!d && !l.length) return null;
    const own = lateStats(d?.log || []), off = d?.official?.late, rate = off ? off.rate : own.rate, bad = rate != null && rate >= (off?.target || RATE_TARGET);
    const tile = (n, label, warn) => h('div', { class: 'ff-sum' + (warn ? ' warn' : '') }, h('b', {}, n), h('span', {}, label));
    return h('div', { class: 'card' }, h('strong', {}, `⏱️ مواعيد الشحن على ${chLabel(c)}`),
      h('div', { class: 'ff-sums' }, tile(l.length, 'مستني تأكيد الشحن'), tile(l.length ? leftText(l[0].o.shipDue).replace(/^فاضل /, '') : '—', l.length && shipStage(l[0].o.shipDue, Date.now(), 1) === 'missed' ? 'أقرب ميعاد فات' : 'لأقرب ميعاد', l.length && !!shipStage(l[0].o.shipDue, Date.now(), w || 12)),
        tile(rate == null ? '—' : pct(rate), 'تأخير آخر 30 يوم', bad)),
      h('div', { class: 'muted small' }, off ? `الرقم من ${chLabel(c)}: ${off.count} من ${off.orders} طلب اتأكدوا متأخر.` : own.n ? `محسوب من المنصة هنا: ${own.late} من ${own.n} طلب اتأكدوا متأخر من أول ما المراقبة اشتغلت.` : 'النسبة هتبدأ تظهر من أول طلب يتأكد شحنه بعد تشغيل المراقبة.', ` المسموح أقل من ${pct(off?.target || RATE_TARGET)}. المواعيد بتوقيت السعودية.`),
      !w ? h('div', { class: 'ff-warn small' }, '⚠️ التنبيه قبل الميعاد مقفول من قواعد المنصة.') : d?.blind ? h('div', { class: 'ff-warn small' }, '⚠️ سحب الطلبات واقف، فممكن يكون فيه طلبات ميعادها مش باين هنا.') : null,
      PERF[c] ? h('a', { class: 'btn small', href: PERF[c], target: '_blank', rel: 'noopener' }, `أداء الحساب في ${chLabel(c)} ↗`) : null);
  }
  loadOthers();

  // طلب المنصة خرج من القايمة: في تجميعة مفتوحة، أو طلعتله بوليصة من هنا قبل كده
  const waiting = c => { const own = !!carrierOf(rulesFor(brand, c)), out = new Set((mine || []).filter(b => b.channel === c).flatMap(b => b.orders.filter(o => b.status === 'open' || o.tracking || !own).map(o => o.ref)));
    return (others || []).filter(o => o.channel === c && !out.has(String(o.number))).sort((a, b) => String(a.shipDue || '9').localeCompare(String(b.shipDue || '9')) || String(a.createdAt).localeCompare(String(b.createdAt))); };
  const openOf = c => (mine || []).filter(b => b.channel === c && b.status === 'open');

  // قواعد كل منصة من تابها: مدير النظام بيعدّل، والباقي بيشوفها
  const rulesBtn = c => h('button', { class: 'btn', disabled: busy, onclick: async () => {
    if (!await rulesPanel({ store, brand, channel: c, canEdit: !!member?.isAdmin && role !== 'viewer' })) return;
    R = rulesOf(brand); canIss = canIssue(brand, member, role); toast(`✓ اتحفظت قواعد ${chLabel(c)}`); draw(); if (c === 'salla') load();
  } }, `⚙️ قواعد إصدار ${chLabel(c)}`);

  // «أصدر» للمنصة: اللوحة بتطلّع البوليصات، ولو التجميعة كملت بنسأل على طول تتبعت للمجهز ولا لأ
  async function issueChannel(c, only = null) {
    const done = await issuePanel({ store, brand, channel: c, only });
    if (!done.length) return;
    // التجميعة الأول لوحدها: مراجعة طلبات المتجر في load بتاخد وقت، والطلب كان بيفضل باين إنه لسه ماتصدرش
    try { mine = (await store.call('bundles', { brandId: brand.id, action: 'list' })).bundles || mine; draw(); } catch (e) { console.warn('bundles', e.message); }
    load(); await askSend(c, done[0].bundle);
  }
  async function askSend(c, id) {
    const b = openOf(c).find(x => x.id === id);
    if (b && !b.pack && packers.length && role !== 'viewer' && !bundleGaps(b, rulesFor(brand, c)).length) await sendPack(b);
  }
  // فاتورة المنصة: PDF من لوحتها على الطلب، وبتنزل مع التجميعة عند المجهز
  const pickInvoice = (b, o) => { const inp = h('input', { type: 'file', accept: 'application/pdf,.pdf', onchange: async () => {
    const f = inp.files[0]; if (!f) return;
    if (f.size > 4 * 1024 * 1024) return uiError('الملف كبير (الحد 4 ميجا).');
    let ok = false;
    try { busy = true; draw(); toast(`بيرفع فاتورة ${o.ref}…`);
      const pdf = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.onerror = () => rej(new Error('الملف ماتقراش')); r.readAsDataURL(f); });
      await store.call('bundles', { brandId: brand.id, action: 'setInvoice', id: b.id, ref: o.ref, pdf }); ok = true; toast(`✓ اترفعت فاتورة ${o.ref}`); }
    catch (e) { uiError(e.message); } finally { busy = false; await load(); }
    if (ok) await askSend(b.channel, b.id);
  } }); inp.click(); };

  // طلب جوه تجميعة منصة: بوليصته وتأكيده وفاتورته، والناقص عليه زراره
  function channelRow(b, o) {
    const r = rulesFor(brand, b.channel), edit = role !== 'viewer', c = b.channel;
    const step = (ok, yes, no) => h('span', { class: 'ff-step' + (ok ? ' ok' : '') }, ok ? '✓ ' + yes : '○ ' + no);
    return h('div', { class: 'ff-chrow small' },
      h('div', { class: 'ff-o-head' }, h('b', { dir: 'ltr' }, o.ref), o.customer ? h('span', {}, o.customer) : null, o.city ? h('span', { class: 'muted' }, o.city) : null,
        o.admin ? h('a', { href: o.admin, target: '_blank', rel: 'noopener' }, `افتحه في ${chLabel(c)} ↗`) : null),
      Array.isArray(o.items) ? h('div', { class: 'muted' }, o.items.map(i => itemLine(i)).join(' · ')) : null,
      h('div', { class: 'ff-steps' },
        carrierOf(r) || o.tracking ? step(o.tracking, `البوليصة ${o.tracking}`, 'من غير بوليصة') : null,
        c === 'amazon' && o.tracking ? step(o.confirmed, 'الشحن متأكد', 'الشحن لسه ماتأكدش') : null,
        r.platformInvoice === 'need' || o.invoice ? step(o.invoice, 'الفاتورة', 'الفاتورة لسه') : null),
      o.confirmError && !o.confirmed ? h('div', { class: 'ff-warn' }, `⚠️ تأكيد الشحن ماتمش: ${o.confirmError}`) : null,
      edit ? h('div', { class: 'ff-files' },
        !o.tracking && carrierOf(r) && live(carrierOf(r)) && issuesOn(c) && b.status === 'open' ? h('button', { class: 'btn small', disabled: busy, onclick: () => issueChannel(c, [o.ref]) }, '🚀 أصدر بوليصته') : null,
        c === 'amazon' && o.tracking && !o.confirmed ? h('button', { class: 'btn small', disabled: busy, onclick: async () => { let ok = false;
          try { busy = true; draw(); const x = await store.call('bundles', { brandId: brand.id, action: 'amazonConfirm', number: o.ref }); ok = x.ok; if (ok) toast(`✓ اتأكد شحن ${o.ref} على أمازون`); else uiError(x.error); }
          catch (x) { uiError(x.message); } finally { busy = false; await load(); } if (ok) await askSend(c, b.id); } }, '📮 أكّد على أمازون') : null,
        r.platformInvoice === 'need' || o.invoice ? h('button', { class: 'btn small', disabled: busy, onclick: () => pickInvoice(b, o) }, o.invoice ? '📎 بدّل الفاتورة' : '📎 ارفع الفاتورة') : null) : null, packStep(b, o));
  }
  const channelFiles = b => [
    b.orders.some(o => o.tracking) ? h('button', { class: 'btn small', onclick: e => labels(b, e.currentTarget) }, '🏷️ البوليصات PDF') : null,
    b.orders.some(o => o.invoice) ? h('button', { class: 'btn small', onclick: async e => { const bt = e.currentTarget, t = bt.textContent; bt.disabled = true; bt.textContent = '⏳ بيجهّز الفواتير…';
      try { const r = await store.call('bundles', { brandId: brand.id, action: 'originalInvoices', id: b.id }); if (r.pdf) download(r.pdf, r.name); if (r.missing?.length) uiAlert((r.pdf ? `اتنزّل ${r.pages} صفحة. ` : '') + 'ناقص:\n' + r.missing.join('\n'), { tone: 'warn' }); }
      catch (x) { toast('⚠️ ' + x.message); } finally { bt.disabled = false; bt.textContent = t; } } }, '🧾 الفواتير PDF') : null,
    b.orders.some(o => o.tracking || o.invoice) ? h('button', { class: 'btn small', onclick: e => shareBundle(b, e.currentTarget) }, '📤 واتساب') : null];

  function channelBundles(c) {
    const list = openOf(c), r = rulesFor(brand, c);
    return h('div', { class: 'card' }, h('strong', {}, `📦 تجميعة ${chLabel(c)}`),
      !list.length ? noBundles() : null,
      list.map(b => { const gaps = bundleGaps(b, r);
        return h('div', { class: 'ff-bundle' }, h('div', {}, h('b', { dir: 'ltr' }, b.id), h('span', { class: 'muted small' }, ` · ${count(b.n)}`)),
          h('div', { class: 'ff-gap small' + (gaps.length ? '' : ' ok') }, gaps.length ? `ناقصها ${gaps.length === 1 ? 'حاجة واحدة' : gaps.length === 2 ? 'حاجتين' : gaps.length + ' حاجات'} قبل ما تكمل` : '✅ كاملة'),
          b.orders.map(o => channelRow(b, o)),
          c === 'amazon' && r.platformInvoice === 'need' && b.orders.some(o => !o.invoice) ? h('div', { class: 'muted small' }, 'فاتورة أمازون بتظهر في صفحة الطلب، «إدارة الفاتورة»، بعد تأكيد الشحن بحوالي 5 لـ 9 دقايق. نزّلها PDF وارفعها على الطلب.') : null,
          h('div', { class: 'ff-files' }, packBtn(b), channelFiles(b),
            role !== 'viewer' ? h('button', { class: 'btn small' + (packers.length ? '' : ' primary'), disabled: busy, onclick: () => confirmRun(`بعت التجميعة ${b.id}؟ أي طلب يتصدر بعد كده هيبدأ تجميعة جديدة.`, { ok: 'أيوه، اتبعتت' }, () => store.call('bundles', { brandId: brand.id, action: 'close', id: b.id })) }, '✅ اتبعتت') : null)); }));
  }

  function channelView(c) {
    const r = rulesFor(brand, c), nm = chLabel(c), os = waiting(c), steps = stepsOf(r, c), own = carrierOf(r), who = own && CARRIERS[own].name, can = issuesOn(c) && role !== 'viewer';
    const bd = boards.get(c), hold = os.map(o => [o, deskHold(bd?.handoffs?.[o.number]) || noteHold(bd?.notes?.[o.number]) || channelHold(o, r, bd?.payOk?.[o.number])]), ready = hold.filter(([, x]) => !x).map(([o]) => o), atDesk = hold.filter(([o]) => deskHold(bd?.handoffs?.[o.number])), stopped = hold.filter(x => x[1] && !atDesk.includes(x));
    const late = os.filter(o => !o.shipDue && late_(o.createdAt, r)); // اللي ليه ميعاد شحن بيتراقب بميعاده
    const page = o => c === 'amazon' ? `https://sellercentral.amazon.sa/orders-v3/order/${encodeURIComponent(o.number)}` : null;
    const payText = o => { const p = payOf(o); return p && !/^other$/i.test(p) ? p : o.payment?.status === 'paid' || c === 'amazon' ? `مدفوع على ${nm}` : ''; };
    const addOne = (list, q, opts) => confirmRun(q, opts, async () => {
      const x = await store.call('bundles', { brandId: brand.id, action: 'addChannel', channel: c, numbers: list.map(o => String(o.number)) });
      toast(x.added ? `اتضاف ${count(x.added)} للتجميعة` : 'كلهم في التجميعة قبل كده'); });
    // «الفلوس وصلت»: بيفك وقف التحويل البنكي (أو مراجعة الدفع عند الاستلام)، وبيترجّع من نفس الكارت
    const setPay = async (o, ok) => {
      const put = async v => { await store.call('bundles', { brandId: brand.id, action: 'payOk', channel: c, ref: String(o.number), ok: v }); await loadBoard(c); draw(); };
      try { busy = true; draw(); await put(ok); busy = false; draw(); undoToast(ok ? `الطلب ${o.number} اتأكد` : `الطلب ${o.number} رجع يستنى التأكيد`, () => put(!ok)); }
      catch (e) { busy = false; draw(); uiError(e.message); }
    };
    const payBtn = o => { const need = payNeed(o, r), done = bd?.payOk?.[o.number]; if (!need || !can || !bd) return null;
      return done?.kind === need ? h('button', { class: 'btn small', disabled: busy, title: `أكّده ${done.byName || ''}`, onclick: () => setPay(o, false) }, '↩️ رجّعه لانتظار التأكيد')
        : h('button', { class: 'btn small primary', disabled: busy, onclick: () => setPay(o, true) }, need === 'bank' ? '💰 الفلوس وصلت' : '✅ راجعته، يتجهز'); };
    const orderRow = ([o, why]) => { const src = originOf && o.attribution ? originOf(o) : null, pay = payText(o), carrier = own ? who : o.shipping?.provider;
      return cardShell({ ref: o.number, who: o.customer?.name, city: o.customer?.city, ok: !why, link: (cls = '') => page(o) ? h('a', { class: 'btn small ' + cls, href: page(o), target: '_blank', rel: 'noopener' }, `افتح الطلب في ${nm} ↗`) : null,
        chips: [originChips(src || { source: nm }), carrier ? h('span', { class: 'chip' }, '🚚 ' + carrier) : null, pay ? h('span', { class: 'chip' }, '💳 ' + pay) : null,
          o.total ? h('span', { class: 'chip' }, `الإجمالي ${o.total} ${curSign()}`) : null, STATUS[o.status] ? h('span', { class: 'chip' }, STATUS[o.status][0]) : null, o.createdAt ? h('span', { class: 'muted' }, ago(o.createdAt)) : null,
          o.shipDue ? dueChip(o, c) : late_(o.createdAt, r) ? h('span', { class: 'chip', style: 'background:#fdecea;color:#b3261e' }, '⏰ متأخر') : null],
        items: orderItems(store, brand.id, { ...o, items: Array.isArray(o.items) ? o.items.map(i => ({ ...i, image: i.image || bd?.images?.[i.productRef || i.sku] })) : o.items }, 4, curSign()),
        state: why ? '⚠️ ' + why : own ? '✓ جاهز للإصدار' : '✓ جاهز للتجميعة',
        more: [payBtn(o), bd ? handoffLine({ ref: o.number, ch: c, handoff: bd.handoffs?.[o.number] }) : null, bd?.handoffs && !deskHold(bd.handoffs[o.number]) ? askDesk(c, o.number) : null, bd ? noteBox({ ref: o.number, ch: c, note: bd.notes?.[o.number] }) : null, ...nameBtns(c, o), ...ourBtns(c, o),
          why || !can ? null : own ? (live(own) ? h('button', { class: 'btn small', disabled: busy, onclick: () => issueChannel(c, [String(o.number)]) }, 'صدّره دلوقتي') : null)
            : h('button', { class: 'btn small', disabled: busy, onclick: () => addOne([o], `تضيف الطلب ${o.number} للتجميعة؟`, { ok: 'ضيفه' }) }, 'ضيفه للتجميعة دلوقتي')] }); };
    // السحب من المنصة نفسها لمدير الطلبات ومدير النظام (نفس شرط السيرفر)، وغيرهم بيقرا آخر حاجة اتسحبت
    const sync = async () => { busy = true; draw(); toast(`بيسحب الطلبات الجديدة من ${nm}…`);
      try { if (member?.isAdmin || roleIn(member, brand.id, 'orders') === 'manager') for (const [index, x] of (brand.channels || []).entries()) if (x.type === c && liveCh(c)) { const g = await store.call('syncNow', { brandId: brand.id, index }); if (g?.error) throw new Error(g.error); } }
      catch (e) { toast('⚠️ ' + e.message); } finally { await Promise.all([loadOthers(), load()]); busy = false; draw(); } };
    const add = !can || !ready.length ? null : h('button', { class: 'btn' + (own ? '' : ' primary big'), disabled: busy, onclick: () => addOne(ready, `تضيف ${count(ready.length)} ${nm} للتجميعة${own ? ' من غير بوليصة من هنا' : ''}؟`,
      { ok: 'ضيفهم للتجميعة', body: own ? h('p', { class: 'mdlg-note' }, 'ده للطلبات اللي بوليصتها طالعة من مكان تاني.') : null }) }, own ? 'ضيفهم من غير بوليصة' : `📦 ضيف الكل للتجميعة (${ready.length})`);
    return [
      h('div', { class: 'ff-actions' },
        own && can ? h('button', { class: 'btn primary big', disabled: busy || !mine || !ready.length || !live(own), onclick: () => issueChannel(c) }, `🚀 أصدر الجاهز (${ready.length})`) : null,
        rulesBtn(c), h('button', { class: 'btn', disabled: busy, onclick: sync }, role === 'viewer' ? '↻ تحديث' : `🔄 حدّث من ${nm}`), add,
        R.amazonPrep !== 'off' && live(c) && os.length ? h('button', { class: 'btn', onclick: e => prepBtn(e.currentTarget, c) }, `📦 ملف تجهيز ${nm}`) : null),
      own && !live(own) ? h('div', { class: 'card ff-sec warn' }, h('div', {}, `قواعد ${nm} بتقول البوليصة من ${who}، و${who} مش متوصلة للبراند ده. وصّلها من الإدارة، القنوات والربط، أو غيّر القاعدة.`)) : null,
      nearBox(c), late.length ? h('div', { class: 'card ff-sec warn' }, h('strong', {}, `⏰ ${count(late.length)} متأخر`), h('div', { class: 'muted small' }, `فاتوا ${Number(r.lateHours) || 24} ساعة من غير تجهيز: ${late.map(o => o.number).join(' · ')}`)) : null,
      !others || !mine && !bundlesErr ? h('div', { class: 'card' }, h('div', { class: 'loading' }, `بيحمّل الطلبات من ${nm}…`)) : h('div', { class: 'card' }, h('strong', {}, `🟢 جاهز ${own ? 'للإصدار' : 'للتجميعة'} (${ready.length})`),
        ready.length ? ready.map(o => orderRow([o, null])) : empty('مفيش طلبات جاهزة دلوقتي ✓')),
      stopped.length ? h('div', { class: 'card ff-sec warn' }, h('strong', {}, `⚠️ محتاج قرار (${stopped.length})`),
        h('div', { class: 'muted small' }, 'موقوفين بقواعد المنصة أو حد وقّفهم.'), stopped.map(orderRow)) : null,
      atDesk.length ? h('div', { class: 'card ff-sec' }, h('strong', {}, `📌 عند خدمة العملاء (${atDesk.length})`),
        h('div', { class: 'muted small' }, 'مش هيتصدروا لحد ما خدمة العملاء تدوس «تم»، وبعدها يرجعوا للقايمة لوحدهم.'), atDesk.map(orderRow)) : null,
      channelBundles(c), shipCard(c), sentBundles(),
      steps ? h('div', { class: 'card' }, h('details', { class: 'ff-msg' }, h('summary', {}, '🧭 خطوات التجهيز'), h('div', { class: 'ff-msg-text' }, steps))) : null,
      h('div', { class: 'ff-foot' }, h('a', { class: 'link', href: `#/${brand.id}/channels`, onclick: () => sessionStorage.setItem('mahal_tab', 'channels:' + c) }, `مساحة ${nm} كلها ←`))];
  }

  // التابات: سلة الأول، وبعدها كل منصة بيع متوصلة أو ليها طلبات أو تجميعة مفتوحة. الرقم = اللي مستني شغل
  const tabList = () => [...(hasStore ? ['salla'] : []), ...new Set([...sellers.filter(liveCh), ...(others || []).map(o => o.channel), ...(mine || []).filter(b => b.status === 'open').map(b => b.channel)])].filter((c, k, a) => c && a.indexOf(c) === k);
  function tabBar(list) {
    if (list.length < 2) return null;
    const n = c => c === 'salla' ? open_().length : waiting(c).length;
    return h('div', { class: 'tabs ff-plat' }, list.map(c => h('button', { class: tab === c ? 'on' : '', 'aria-pressed': String(tab === c), onclick: () => { tab = c; sessionStorage.setItem(TAB, c); draw(); } },
      chName(c), n(c) ? h('span', { class: 'ch-badge' }, n(c)) : null)));
  }

  // المدير اللي مش هو اللي بيصدر (مدير البراند مثلًا): ملخص بالأرقام والمتأخر اللي محتاج تدخله، والتفاصيل ورا زرار
  const brief = isMgr && !canIss && !sellers.some(issuesOn);
  let details = false;
  function summary() {
    if (err) return h('div', { class: 'card' }, empty('⚠️ ' + err));
    if (!plan) return h('div', { class: 'card' }, h('div', { class: 'loading' }, 'بيحمّل الطلبات من سلة…'));
    const late = open_().filter(isLate), oth = (others || []).length, openB = (mine || []).filter(b => b.status === 'open').length;
    const tile = (n, label, warn) => h('div', { class: 'ff-sum' + (warn && n ? ' warn' : '') }, h('b', {}, n), h('span', {}, label));
    return h('div', {},
      late.length ? h('div', { class: 'card ff-sec warn' }, h('strong', {}, `⏰ ${late.length} طلب متأخر — محتاج تدخلك`),
        h('div', { class: 'muted small' }, `فاتوا ${Number(R.lateHours) || 24} ساعة من غير بوليصة:`),
        late.map(p => h('div', { class: 'ff-line small' }, h('b', {}, p.ref), ' · ', p.msg ? p.msg.split('—')[0].trim() : 'جاهز ولسه ماتصدرش'))) : null,
      h('div', { class: 'card' }, h('strong', {}, 'حالة التجهيز دلوقتي'),
        h('div', { class: 'ff-sums' }, tile(readyList().length, 'جاهز للإصدار'), tile(held().length, 'واقف محتاج قرار', true), tile(atSupport().length, 'عند خدمة العملاء'),
          oth ? tile(oth, 'طلبات منصات تانية') : null, openB ? tile(openB, 'تجميعات مفتوحة') : null),
        h('div', { class: 'muted small' }, late.length ? 'الباقي ماشي مع اللي بيصدر، وانت محتاج تبص على المتأخر بس.' : 'مفيش حاجة متأخرة، والشغل ماشي مع اللي بيصدر ✓')),
      h('div', { class: 'ff-foot' }, h('button', { class: 'link', onclick: () => { details = true; draw(); } }, 'اعرض الطلبات بالتفصيل ←')));
  }

  function draw() {
    if (full) return;
    if (brief && !details) return root.replaceChildren(...[healthBox(), summary()].filter(Boolean));
    const list = tabList(); if (!list.includes(tab)) tab = list[0] || 'salla';
    const store_ = () => [actions(), healthBox(), orders(), desk(), myBundles(), sentBundles(), legacyOn() ? bundles() : null,
      legacyOn() && plan ? h('div', { class: 'ff-foot' }, h('button', { class: 'link', onclick: showFull }, 'افتح لوحة الطلبات القديمة ↗')) : null];
    root.replaceChildren(...[
      brief ? h('button', { class: 'btn small', onclick: () => { details = false; draw(); } }, '← رجوع للملخص') : null,
      tabBar(list), ...(tab === 'salla' ? store_() : channelView(tab))].filter(Boolean));
    if (fillFor && fillOpen()) fillFor = null;
    if (fillFor && others && mine && !busy) { const c = fillFor, own = carrierOf(rulesFor(brand, c)); fillFor = null;
      if (own && live(own) && issuesOn(c) && role !== 'viewer') issueChannel(c); }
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
