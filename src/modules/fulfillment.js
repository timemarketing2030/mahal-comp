// تجهيز الطلبات — شاشة المنصة نفسها (مناسبة للموبايل). البيانات لايف من لوحة الطلبات عن طريق سيرفر المنصة
// بصلاحية الشخص في القسم، وكل أمر («أصدر»، «إصدار استثنائي»، «اتبعتت»...) بيروح لنفس اللوحة ويشغّل Claude فورًا.
// «النسخة الكاملة» بتفتح شاشة اللوحة القديمة زي ما هي لأي حاجة لسه مش هنا.
import { h, empty } from '../core/ui.js';
import { canIssue } from '../core/rules.js';

const ACTIVE = ['بانتظار الإصدار', 'بانتظار تأكيد التحويل', 'دفع عند الاستلام', 'استلام من الفرع', 'اتصدر', 'اتصدرت', 'اتجمعت'];
const DONE_CMD = /^(تم|ملغي|اتلغى|فشل)/;
const val = (S, k) => S?.[k]?.v ?? '';
const ago = t => { if (!t) return ''; const m = Math.round((Date.now() - new Date(t)) / 60000); return m < 1 ? 'دلوقتي' : m < 60 ? `من ${m} دقيقة` : m < 1440 ? `من ${Math.round(m / 60)} ساعة` : `من ${Math.round(m / 1440)} يوم`; };

export async function render(ctx) {
  const { brand, store, role, member } = ctx;
  const isMgr = role === 'manager';
  // الإصدار حسب «قواعد الشغل» في البراند (مثلًا مدير النظام بس)، مش أي مدير قسم
  const canIss = canIssue(brand, member, role);
  const call = (action, ...args) => store.call('fulfillment', { brandId: brand.id, action, args });
  const root = h('div', { class: 'ff' });
  let data = null, stage = 'بانتظار الإصدار', full = false, busy = false;

  const toast = msg => { const t = h('div', { class: 'ff-toast' }, msg); document.body.append(t); setTimeout(() => t.remove(), 3500); };
  const confirmRun = async (text, fn) => { if (!confirm(text)) return; try { busy = true; draw(); await fn(); } catch (e) { toast('⚠️ ' + e.message); } finally { busy = false; await load(); } };
  const send = (type, details = '') => call('sendCommand', type, details);

  // الحالة الحقيقية من سلة للطلبات اللي اللوحة لسه شايفاها «بانتظار الإصدار» (اللوحة بتتأخر في التحديث)
  let live = {}; // ref -> {skip, msg}
  async function checkLive() {
    if (!isMgr || !data) return;
    const refs = (data.orders || []).filter(o => o['المرحلة'] === 'بانتظار الإصدار').map(o => String(o['رقم الطلب']));
    if (!refs.length) return;
    try { const r = await store.call('sallaIssue', { brandId: brand.id, refs, dryRun: true }); live = Object.fromEntries(r.plan.map(p => [String(p.ref), p])); draw(); } catch { }
  }
  // «محتاج تدخلك»: بنقرا حالة كل طلب مذكور فيه من سلة دلوقتي، واللي خلص (اتصدر/اتلغى/اتسلّم) بيستخبى
  let states = {}, statesKey = '', showDone = false;
  const PENDING = new Set(['under_review', 'payment_pending', 'in_progress']);
  // طلب أمازون في السطر: نجيب رقم طلب سلة المقابل من ملاحظاته في اللوحة («طلب سلة #…»)
  const amzLink = a => { const o = (data?.orders || []).find(x => String(x['رقم الطلب']) === a || String(x['رقم أمازون'] || '') === a); const m = String(o?.['ملاحظات'] || '').match(/طلب سلة\s*#?(\d{6,12})/); return m ? m[1] : null; };
  const refsIn = x => [...new Set([...(String(x).match(/\b\d{8,10}\b/g) || []), ...(String(x).match(/\b\d{3}-\d{7}-\d{7}\b/g) || []).map(a => amzLink(a) || a)])];
  async function checkStates() {
    if (!data) return;
    const transfers = (data.orders || []).filter(o => o['المرحلة'] === 'بانتظار تأكيد التحويل').map(o => String(o['رقم الطلب']));
    const refs = [...new Set([...refsIn(val(data.state || {}, 'محتاج تدخلك')), ...transfers])].filter(r => /^\d{6,12}$/.test(r));
    const key = refs.join(','); if (!refs.length || key === statesKey) return;
    try { states = await store.call('sallaTools', { brandId: brand.id, action: 'orderStates', args: { refs } }) || {}; statesKey = key; draw(); } catch { }
  }
  // سطور الملفات والصلاحيات والرصيد بتفضل لحد ما Claude يشيلها (مش مربوطة بحالة الطلب)
  const bundleSent = x => (String(x).match(/[أا]?[\u0600-\u06FF]+-\d+/g) || []).some(n => (data?.bundles || []).some(b => String(b['رقم التجميعة']) === n && /اتبعت/.test(String(b['الحالة'] || ''))));
  const lineDone = x => { if (bundleSent(x)) return true; if (/ملفات|فولدر|إذن|رصيد|المحفظة/.test(x)) return false; const r = refsIn(x); return r.length > 0 && r.every(n => states[n] && !PENDING.has(states[n].slug)); };
  async function load() {
    try { data = await call('getData'); } catch (e) { root.replaceChildren(empty('⚠️ ' + e.message)); return; }
    draw(); checkLive(); checkStates();
  }

  // «أصدر» = إصدار مباشر على سلة من السيرفر (تطبيق سلة بصلاحية الطلبات): معاينة الأول، وبعد التأكيد بيحوّل الشركة حسب القواعد ويعمل البوليصة.
  async function issue(refs = null, bankConfirmed = []) {
    let pre;
    try { busy = true; draw(); toast('بيجهّز المعاينة من سلة…'); pre = await store.call('sallaIssue', { brandId: brand.id, refs, dryRun: true, bankConfirmed }); }
    catch (e) { toast('⚠️ ' + e.message); busy = false; draw(); return; }
    busy = false; draw();
    const go = pre.plan.filter(p => p.id && !p.skip && p.ok !== false), skip = pre.plan.filter(p => !go.includes(p));
    const conv = go.filter(p => p.convert).length;
    const lines = [
      go.length ? `هيتصدر ${go.length} طلب على سلة:` : 'مفيش طلبات جاهزة للإصدار دلوقتي.',
      ...go.map(p => `• ${p.ref} — ${p.convert ? 'يتحول سحاب (من ' + p.courier.replace(/\s*←.*$/, '') + ')' : p.courier}`),
      skip.length ? `\nمش هيتصدر (${skip.length}):` : '',
      ...skip.map(p => `• ${p.ref} — ${p.msg || 'مش جاهز'}`),
    ].filter(Boolean).join('\n');
    if (!go.length) { alert(lines); return; }
    await confirmRun(`${lines}\n\n${conv ? `${conv} طلب هيتحول لسحاب بنفس سعر الشحن. ` : ''}ضغطتك دي هي الموافقة.`, async () => {
      const r = await store.call('sallaIssue', { brandId: brand.id, refs: go.map(p => p.ref), dryRun: false, bankConfirmed });
      const ok = r.plan.filter(p => p.ok), bad = r.plan.filter(p => p.ok === false && !p.skip);
      alert([ok.length ? `✅ اتبعت ${ok.length} طلب لسلة يتعملهم بوليصة. سلة بتنفذها في ثواني، واللوحة هتسحب البوليصات وتعمل التجميعة.` : '',
        ...bad.map(p => `⚠️ ${p.ref}: ${p.msg}`)].filter(Boolean).join('\n'));
    });
  }
  async function issueViaClaude() {
    const line = val(data.state, 'سطر الإصدار المنتظر') || 'الطلبات المستنية';
    await confirmRun(`الإصدار عن طريق Claude بالمتصفح (الطريقة القديمة):\n${line}`, async () => {
      const r = await send('أصدر');
      if (r?.id) await send('وافق على الإصدار', r.id);
      toast(r?.fired === false ? 'الأمر اتبعت وهيتنفذ في التشغيلة الجاية' : 'Claude بدأ الإصدار — تابع «حالة الإصدار»');
    });
  }
  async function exceptional(ids = '') {
    const v = ids || prompt('إصدار استثنائي برّه المواعيد. اكتب أرقام الطلبات (أو سيبها فاضية لكل الجاهز):', '');
    if (v === null) return;
    await confirmRun(`إصدار استثنائي${v ? ' للطلبات: ' + v : ' لكل الجاهز'}؟`, async () => { await send('إصدار استثنائي', v.trim()); toast('اتبعت لـ Claude'); });
  }
  async function noteClaude() {
    const v = prompt('ملاحظة لـ Claude (هيقراها في التشغيلة الجاية):', ''); if (!v) return;
    await confirmRun('أبعت الملاحظة؟', async () => { await send('ملاحظة لـ Claude', v); toast('اتبعتت'); });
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

  // الوضع: سطر واحد للإصدار، والباقي أقسام بتتفتح بدوسة (مقفولة افتراضيًا عشان الشاشة تفضل نضيفة على الموبايل)
  const openSec = new Set();
  function statusBox() {
    const S = data.state || {};
    const lines = k => String(val(S, k)).split(/\s*[•·]\s+|\n+/).map(x => x.trim()).filter(Boolean);
    const wallet = val(S, 'رصيد محفظة الشحن');
    const sec = (k, ic, title, warn) => {
      let L = lines(k); if (!L.length) return null;
      let hidden = [];
      if (k === 'محتاج تدخلك') { hidden = L.filter(lineDone); L = L.filter(x => !lineDone(x)); if (!L.length && !hidden.length) return null; }
      const d = h('details', { class: 'ff-sec' + (warn ? ' warn' : ''), ...(openSec.has(k) ? { open: true } : {}),
        ontoggle: e => e.currentTarget.open ? openSec.add(k) : openSec.delete(k) },
        h('summary', {}, h('span', {}, `${ic} ${title}`), h('span', { class: 'ff-count' }, L.length)),
        h('div', { class: 'ff-sec-body' }, L.length ? L.map(x => h('div', { class: 'ff-line' }, x)) : h('div', { class: 'ff-line muted' }, 'مفيش حاجة مستنياك دلوقتي ✓'),
          hidden.length ? h('button', { class: 'link small', onclick: e => { e.preventDefault(); showDone = !showDone; draw(); } }, showDone ? 'اخفي اللي خلص' : `✓ ${hidden.length} خلصوا (اتصدروا أو اتلغوا) — اعرضهم`) : null,
          showDone ? hidden.map(x => h('div', { class: 'ff-line muted', style: 'text-decoration:line-through' }, x, ' ', ...refsIn(x).map(n => states[n] ? h('span', { class: 'chip' }, states[n].name) : null))) : null));
      return d;
    };
    const head = lines('حالة الإصدار')[0];
    return h('div', { class: 'card ff-status' },
      h('div', { class: 'ff-status-head' },
        h('strong', {}, 'الوضع دلوقتي'),
        wallet !== '' ? h('span', { class: 'chip' }, `💳 ${wallet} ر.س`) : null,
        h('span', { class: 'muted small ff-ago' }, `🤖 ${ago(val(S, 'آخر تشغيل لـ Claude'))}`)),
      head ? h('div', { class: 'ff-headline' }, '🚚 ', head) : null,
      sec('محتاج تدخلك', '⚠️', 'محتاج تدخلك', true),
      sec('رسالة من Claude', '💬', 'رسالة من Claude'),
      sec('شحنات محتاجة متابعة', '📍', 'شحنات محتاجة متابعة'),
      sec('سطر الإصدار المنتظر', '⏳', 'المستني الإصدار (حسب اللوحة)'));
  }


  function actions() {
    if (role === 'viewer') return null;
    return h('div', { class: 'ff-actions' },
      canIss ? h('button', { class: 'btn primary big', disabled: busy, onclick: () => issue() }, '🚀 أصدر من سلة') : null,
      canIss ? h('button', { class: 'btn', disabled: busy, onclick: () => exceptional() }, '⚡ إصدار استثنائي') : null,
      h('button', { class: 'btn', disabled: busy, onclick: () => confirmRun('أخلي Claude يسحب طلبات سلة الجديدة دلوقتي؟', async () => { await send('ابحث سلة'); toast('Claude بيسحب طلبات سلة'); }) }, '🔄 اسحب سلة'),
      h('button', { class: 'btn', disabled: busy, onclick: () => confirmRun('أخلي Claude يسحب طلبات أمازون دلوقتي؟', async () => { await send('ابحث أمازون'); toast('Claude بيسحب طلبات أمازون'); }) }, '🅰️ اسحب أمازون'),
      isMgr ? h('button', { class: 'btn', disabled: busy, onclick: noteClaude }, '✍️ ملاحظة لـ Claude') : null,
      canIss ? h('button', { class: 'btn ghost', disabled: busy, onclick: issueViaClaude }, '🤖 أصدر بـ Claude') : null,
      h('button', { class: 'btn ghost', onclick: () => load() }, '↻ تحديث'));
  }

  function pendingCmds() {
    // أوامر آخر يومين بس (الأقدم غالبًا اتنسى)، في قسم بيتفتح بدوسة
    const open = (data.cmds || []).filter(c => !DONE_CMD.test(String(c['الحالة'] || '')) && Date.now() - new Date(c['الوقت'] || 0) < 2 * 864e5).slice(-6).reverse();
    if (!open.length) return null;
    return h('details', { class: 'card ff-sec ff-cmds', ...(openSec.has('cmds') ? { open: true } : {}), ontoggle: e => e.currentTarget.open ? openSec.add('cmds') : openSec.delete('cmds') },
      h('summary', {}, h('span', {}, '⚙️ أوامر شغالة'), h('span', { class: 'ff-count' }, open.length)),
      open.map(c => h('div', { class: 'ff-row' },
        h('div', { style: 'flex:1;min-width:0' }, h('div', { class: 'ff-clamp' }, `${c['الأمر']}${c['التفاصيل'] ? ' — ' + c['التفاصيل'] : ''}`), h('div', { class: 'muted small' }, `${c['الحالة'] || 'مستني'} · ${c['المستخدم'] || ''} · ${ago(c['الوقت'])}`), c['الرد'] ? h('div', { class: 'small ff-clamp' }, c['الرد']) : null),
        isMgr ? h('button', { class: 'btn ghost small', onclick: () => confirmRun('تلغي الأمر ده؟', () => call('cancelCommand', c['المعرف'])) }, 'إلغاء') : null)));
  }


  function bundles() {
    const open = (data.bundles || []).filter(b => !/اتبعت/.test(String(b['الحالة'] || ''))).slice(-4).reverse();
    if (!open.length) return null;
    const file = (u, label) => u ? h('a', { class: 'btn small', href: '#', 'data-label': label, onclick: e => { e.preventDefault(); openFile(u, e.currentTarget); } }, label) : null;
    return h('div', { class: 'card' }, h('strong', {}, 'التجميعات المفتوحة'),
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
  function transferBox(o) {
    const ref0 = String(o['رقم الطلب']), st = states[ref0], trk = String(o['رقم البوليصة'] || '').trim();
    // اتصدر بالفعل (بوليصة في اللوحة أو حالته في سلة مش مستنية) — مايتعرضش للتأكيد عشان مايتصدرش مرتين
    if (trk || (st && !PENDING.has(st.slug))) return h('div', { class: 'small', style: 'color:#2e7d32;font-weight:700;margin-top:6px' }, `✅ اتصدر خلاص${trk ? ' (بوليصة ' + trk + ')' : ''}${st ? ' — حالته في سلة «' + st.name + '»' : ''} — اللوحة لسه ماتحدثتش`);
    if (!st && statesKey === '') return h('div', { class: 'small muted', style: 'margin-top:6px' }, '… بيتأكد من حالته في سلة');
    const ref = ref0, amt = o['المبلغ'] ? `${o['المبلغ']} ر.س` : '', note = String(o['ملاحظات'] || '').split('\n').find(x => /حو[ّ]?ل/.test(x)) || '';
    const owner = ['السلام عليكم 🌿', 'تحويل بنكي مستني تأكيدك:', `طلب #${ref} — ${o['العميل'] || ''}${amt ? ' — ' + amt : ''}`, note && !note.includes(ref) ? note : '', 'وصل؟ 🙏'].filter(Boolean).join('\n');
    const cust = `هلا ${first(o['العميل'])} 🌿\nمعك خدمة عملاء ${brand.name}. وصلنا طلبك رقم ${ref}${amt ? ' بقيمة ' + amt : ''} بالتحويل البنكي، ولو تكرّمت أرسل لنا صورة إيصال التحويل عشان نأكده ونشحن طلبك على طول. شكرًا لك 🤍`;
    const msg = (label, text, phone) => h('details', { class: 'ff-msg' }, h('summary', {}, label),
      h('div', { class: 'ff-msg-text' }, text),
      h('div', { class: 'ff-files' }, h('a', { class: 'btn small primary', href: wa(phone, text), target: '_blank', rel: 'noopener' }, '📲 افتح واتساب'), h('button', { class: 'btn small', onclick: () => copy(text, 'الرسالة') }, '📋 نسخ')));
    return h('div', { class: 'ff-transfer' },
      msg('💬 رسالة أبو فهد', owner, ''),
      msg('💬 رسالة الدعم للعميل', cust, o['الجوال']),
      isMgr ? h('div', { class: 'ff-files' },
        canIss ? h('button', { class: 'btn small primary', disabled: busy, onclick: () => issue([ref], [ref]) }, '✅ اتأكد — صدّره') : null,
        h('button', { class: 'btn small', disabled: busy, style: 'color:#b3261e', onclick: () => cancelOrder(o) }, '❌ اتلغى')) : null);
  }
  async function cancelOrder(o) {
    const ref = String(o['رقم الطلب']);
    await confirmRun(`إلغاء الطلب ${ref} (${o['العميل'] || ''}) في سلة لأن التحويل ماوصلش؟\nحالته في سلة هتبقى «ملغي».`, async () => {
      const r = await store.call('sallaTools', { brandId: brand.id, action: 'setStatus', args: { refs: [ref], statusId: 624786152, note: 'اتلغى من المنصة: التحويل البنكي ماوصلش' } });
      const x = (r || [])[0];
      if (!x?.ok) throw new Error(x?.msg || 'سلة رفضت الإلغاء');
      await send('ملاحظة لـ Claude', `الطلب ${ref} اتلغى في سلة من المنصة (التحويل ماوصلش). حدّث مرحلته في اللوحة لـ «ملغي/مرتجع» وشيله من «محتاج تدخلك».`).catch(() => {});
      toast(`اتلغى ${ref} ✓`);
    });
  }

  function orders() {
    const all = data.orders || [];
    const stages = [...new Set([...ACTIVE, ...all.map(o => o['المرحلة'])])].filter(Boolean);
    const count = s => all.filter(o => o['المرحلة'] === s).length;
    const list = all.filter(o => o['المرحلة'] === stage).slice().reverse().sort((a, b) => !!live[String(a['رقم الطلب'])]?.skip - !!live[String(b['رقم الطلب'])]?.skip);
    return h('div', { class: 'card' },
      h('div', { class: 'ff-tabs' }, stages.filter(s => count(s) || ACTIVE.slice(0, 4).includes(s)).map(s =>
        h('button', { class: 'chip' + (s === stage ? ' on' : ''), onclick: () => { stage = s; draw(); } }, `${s} ${count(s)}`))),
      list.length ? list.slice(0, 60).map(o => h('div', { class: 'ff-order' },
        h('div', { class: 'ff-o-head' }, h('b', {}, o['رقم الطلب']), h('span', {}, o['العميل']), h('span', { class: 'muted small' }, o['المدينة'])),
        h('div', { class: 'ff-o-meta small' },
          o['المصدر'] ? h('span', { class: 'chip' }, o['المصدر']) : null,
          o['شركة الشحن'] ? h('span', { class: 'chip' }, '🚚 ' + o['شركة الشحن']) : null,
          o['الدفع'] ? h('span', { class: 'chip' }, '💳 ' + o['الدفع']) : null,
          o['المبلغ'] ? h('span', { class: 'chip' }, o['المبلغ'] + ' ر.س') : null,
          o['رقم البوليصة'] ? h('span', { class: 'chip' }, '🧾 ' + o['رقم البوليصة']) : null),
        o['المنتج'] ? h('div', { class: 'small' }, `${o['المنتج']}${o['الكمية'] ? ' × ' + o['الكمية'] : ''}`) : null,
        o['ملاحظات'] ? h('div', { class: 'small muted ff-clamp', onclick: e => e.currentTarget.classList.toggle('ff-clamp') }, '📝 ' + o['ملاحظات']) : null,
        (L => L?.skip ? (/حالته|بوليصة|واتصدر/.test(L.msg) ? h('div', { class: 'small', style: 'color:#2e7d32;font-weight:700' }, L.amazon ? `✅ ${L.msg} — اللوحة لسه ماتحدثتش` : `✅ اتصدر على سلة (${L.statusName || 'فيه بوليصة'}) — اللوحة لسه ماتحدثتش`)
          : h('div', { class: 'small', style: 'color:#b26a00;font-weight:700' }, '⚠️ ' + L.msg)) : null)(live[String(o['رقم الطلب'])]),
        o['المرحلة'] === 'بانتظار تأكيد التحويل' && role !== 'viewer' ? transferBox(o) : null,
        canIss && stage === 'بانتظار الإصدار' && !live[String(o['رقم الطلب'])]?.skip ? h('button', { class: 'btn small', onclick: () => /سلة/.test(o['المصدر'] || 'سلة') ? issue([String(o['رقم الطلب'])]) : exceptional(String(o['رقم الطلب'])) }, 'صدّره دلوقتي') : null))
        : empty('مفيش طلبات في المرحلة دي.'));
  }

  function draw() {
    if (full) return;
    root.replaceChildren(...[
      actions(), statusBox(), pendingCmds(), bundles(), orders(),
      h('div', { class: 'ff-foot' }, h('button', { class: 'link', onclick: showFull }, 'افتح النسخة الكاملة من اللوحة ↗'))].filter(Boolean));
  }

  async function showFull() {
    full = true;
    const legacy = await import('./fulfillment-legacy.js');
    const back = h('button', { class: 'btn small', onclick: () => { full = false; draw(); } }, '← رجوع للشاشة الجديدة');
    root.replaceChildren(back, await legacy.render(ctx));
  }

  root.append(h('div', { class: 'loading' }, 'بيحمّل الطلبات…'));
  load();
  // تحديث تلقائي كل دقيقة ونص طول ما الشاشة مفتوحة وظاهرة
  const timer = setInterval(() => { if (!root.isConnected) return clearInterval(timer); if (!document.hidden && !busy) load(); }, 90000);
  return root;
}
