// تجهيز الطلبات — شاشة المنصة نفسها (مناسبة للموبايل).
// الطلبات المستنية الإصدار جاية من المنصة نفسها: سلة متوصلة وبتتسحب كل ربع ساعة (و«حدّث» بيسحب الجديد دلوقتي)،
// وكل طلب بيتفحص بحالته الحقيقية في سلة وقواعد البراند. الإصدار مباشر على سلة من السيرفر، مفيش Claude ولا متصفح.
// التجميعات المفتوحة (ملفات البوليصات والفواتير) لسه من لوحة الطلبات القديمة لحد ما الملفات تتعمل من السيرفر.
import { h, empty } from '../core/ui.js';
import { canIssue, rulesOf } from '../core/rules.js';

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
  let plan = null, board = null, err = '', at = null, full = false, busy = false, showDone = false;

  const toast = msg => { const t = h('div', { class: 'ff-toast' }, msg); document.body.append(t); setTimeout(() => t.remove(), 3500); };
  const confirmRun = async (text, fn) => { if (!confirm(text)) return; try { busy = true; draw(); await fn(); } catch (e) { toast('⚠️ ' + e.message); } finally { busy = false; await load(); } };

  async function load(fresh = false) {
    const [p, b] = await Promise.allSettled([
      store.call('sallaIssue', { brandId: brand.id, refs: null, dryRun: true, fresh }),
      call('getData')]);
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
  async function shareAll(us, btn) {
    const have = us.map(u => ready.get(u));
    if (have.every(Boolean)) { // جاهزين: المشاركة لازم تتنادى في نفس الضغطة
      if (navigator.canShare?.({ files: have })) return navigator.share({ files: have }).catch(e => { if (e.name !== 'AbortError') { toast('⚠️ المشاركة ماشتغلتش (' + e.name + ') — نزّلت الملفات'); saveAll(have); } });
      toast('⚠️ الجهاز ده مش بيسمح بمشاركة الملفات — نزّلتها'); return saveAll(have);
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

  function bundles() {
    const open = (board?.bundles || []).filter(b => !/اتبعت/.test(String(b['الحالة'] || ''))).slice(-10).reverse();
    if (!open.length) return null;
    const file = (u, label) => u ? h('a', { class: 'btn small', href: '#', 'data-label': label, onclick: e => { e.preventDefault(); openFile(u, e.currentTarget); } }, label) : null;
    return h('div', { class: 'card' }, h('strong', {}, 'التجميعات المفتوحة'), h('div', { class: 'muted small' }, 'ملفات البوليصات والفواتير من لوحة الطلبات القديمة.'),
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
    const msg = (label, text, phone) => h('details', { class: 'ff-msg' }, h('summary', {}, label),
      h('div', { class: 'ff-msg-text' }, text),
      h('div', { class: 'ff-files' }, h('a', { class: 'btn small primary', href: wa(phone, text), target: '_blank', rel: 'noopener' }, '📲 افتح واتساب'), h('button', { class: 'btn small', onclick: () => copy(text, 'الرسالة') }, '📋 نسخ')));
    return h('div', { class: 'ff-transfer' },
      msg('💬 رسالة أبو فهد', owner, ''),
      msg('💬 رسالة الدعم للعميل', cust, p.phone),
      isMgr || canIss ? h('div', { class: 'ff-files' },
        canIss ? h('button', { class: 'btn small primary', disabled: busy, onclick: () => issue([ref], [ref]) }, '✅ اتأكد — صدّره') : null,
        h('button', { class: 'btn small', disabled: busy, style: 'color:#b3261e', onclick: () => cancelOrder(p) }, '❌ اتلغى')) : null);
  }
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
        h('button', { class: 'btn small', onclick: () => copy(text, 'الرسالة') }, '📋 نسخ')))));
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

  function draw() {
    if (full) return;
    root.replaceChildren(...[
      actions(), orders(), bundles(),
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
