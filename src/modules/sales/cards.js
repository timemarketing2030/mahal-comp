// كروت وشاشات المبيعات المشتركة بين «شغلي» (الموظف) وتابات المدير: كارت العميل والسلة والرضا والمتابعة،
// شاشة المتابعات، «عميل رد؟»، وتقرير المحادثات. الشكل والكلام زي تطبيق المبيعات القديم.
// act: أفعال الموظف (فتح الواتساب، التسجيل...). المدير مابيبعتهاش، فالكارت بيبقى عرض + لينك المحادثة.
import { h } from '../../core/ui.js';
import { uiCopy } from '../../core/dialog.js';
import * as M from './manage-model.js';
import * as P from './rep-model.js';

const { ST } = M;
export const fmt = v => Math.round(+v || 0).toLocaleString('en');
export const timeTx = iso => new Date(iso).toLocaleTimeString('ar-EG-u-nu-latn', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Riyadh' });
const whenTx = ms => new Date(ms).toLocaleString('ar-EG-u-nu-latn', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Riyadh' });
export const toast = m => { const t = h('div', { class: 'ff-toast' }, m); document.body.append(t); setTimeout(() => t.remove(), 4500); };
export function dialog(...kids) {
  const d = h('dialog', { class: 'sw-dlg' }); const close = () => { d.close(); d.remove(); };
  d.append(h('div', { class: 'noprint', style: 'text-align:end' }, h('button', { class: 'btn small', type: 'button', onclick: close }, 'إغلاق ✕')), ...kids.flat().filter(Boolean));
  d.addEventListener('close', () => d.remove());
  document.body.append(d); d.showModal(); return close;
}
export function printNode(el) {
  const w = h('div', { id: 'swPrint' }); w.append(el.cloneNode(true)); document.body.append(w); document.body.classList.add('sw-printing');
  print(); setTimeout(() => { w.remove(); document.body.classList.remove('sw-printing'); }, 500);
}
const WA = '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2a8.2 8.2 0 0 1-4.2-1.1l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8s-.4-.1-.6.1-.7.8-.8 1-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.2-.4.3-.4.8-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.8 11.9 11.9 0 0 0 4.6 4c1.7.7 2.3.8 3.2.7a2.7 2.7 0 0 0 1.8-1.3 2.2 2.2 0 0 0 .2-1.3c-.1-.1-.3-.2-.5-.3z"/></svg>';
export const waIcon = () => { const s = h('span', { class: 'wa-i' }); s.innerHTML = WA; return s; };
export const waHref = (p, text) => `https://wa.me/${String(p).replace(/\D/g, '')}${text ? '?text=' + encodeURIComponent(text) : ''}`;
// فتح محادثة موجودة: من غير رسالة ومن غير ما يتحسب من حد اليوم
export const chatBtn = (p, label = 'المحادثة', cls = 'wa') => h('a', { class: 'btn ' + cls, href: waHref(p), target: '_blank', rel: 'noopener' }, waIcon(), label ? ' ' + label : null);
export const tag = (t, cls = '') => h('span', { class: 'tag ' + cls }, t);
export const dl = (t, cls = '') => h('div', { class: 'dl ' + cls }, t);
export const divider = (t, n) => h('div', { class: 'divider' }, h('span', {}, `${t} · ${n}`));
export const field = (l, el, hint) => h('label', { class: 'f' }, h('span', {}, l), el, hint ? h('small', { class: 'muted' }, hint) : null);
export const repName = (team, e) => team.reps?.[e] || team.names?.[e] || (e ? e.split('@')[0] : '—');
const agoTx = ls => { if (!ls) return 'ما اشترى'; const d = P.daysBetween(ls); return d < 1 ? 'النهارده' : d < 30 ? `من ${d} يوم` : d < 365 ? `من ${Math.round(d / 30)} شهر` : `من ${(d / 365).toFixed(1)} سنة`; };
const stars = r => '★'.repeat(r || 0) + '☆'.repeat(5 - (r || 0));
const IMG = /^https:\/\/cdn\.(salla\.sa|files\.salla\.network)\//;
const copy = (t, ok) => (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(() => toast(ok), () => uiCopy('انسخ', t));

export function makeCards({ R, team, today = M.ymd(), rep = null, watch = false, canClose = false, act = {}, redraw = () => {} }) {
  const who = !rep; // المدير بيشوف اسم الموظف على كل كارت
  const end = team.shiftEnd || '17:00';
  const by = e => who ? ' · ' + repName(team, e) : '';
  const wide = { style: 'grid-column:1/-1' };
  const histBtn = (p, n) => h('button', { class: 'btn', type: 'button', ...wide, onclick: () => history(p, n) }, 'تقرير المحادثات');
  const noWa = (kind, ref, p, n) => act.noWa ? h('button', { class: 'btn quiet', type: 'button', ...wide, onclick: () => act.noWa(kind, ref, p, n) }, '📵 الرقم مفيهوش واتساب') : null;
  const top = (n, sub, tags) => h('div', { class: 'cc-top' }, h('div', { class: 'av' }, P.initials(n)), h('div', { class: 'cc-id' }, h('div', { class: 'nm' }, n || 'عميل'), h('div', { class: 'sub' }, sub)), h('div', { class: 'cc-tags' }, tags));
  const stats = L => h('div', { class: 'cc-stats' }, L.map(([v, t]) => h('div', {}, h('b', {}, v), h('span', {}, t))));

  // الإثبات: السكرين والفويس لو فيه
  async function proof(r, box) {
    box.replaceChildren('بيحمّل…'); const kids = [];
    try { const pf = String((await R.one('proofs', r.id))?.proof || ''); if (pf.startsWith('data:image/')) kids.push(h('img', { class: 'shot', src: pf, alt: 'إثبات التواصل' })); } catch { /* مفيش صورة */ }
    if (r.hasAudio) try { const au = String((await R.one('proofs', r.id + '_a'))?.proof || ''); if (/^data:(audio|video|application\/ogg)/.test(au)) { const a = h('audio', { controls: true, style: 'width:100%' }); a.src = au; kids.push(a); } } catch { /* مفيش فويس */ }
    box.replaceChildren(...(kids.length ? kids : [h('span', { class: 'sub' }, 'مفيش صورة.')]));
  }
  const proofDialog = r => { const box = h('div', {}); dialog(h('div', { class: 'nm' }, r.n || r.p), h('div', { class: 'sub' }, `${r.repName || ''} · ${ST[r.st] || r.st}${r.order ? ' · طلب ' + r.order : ''}`), box); proof(r, box); };

  // تقرير المحادثات: كل اللي اتسجل مع العميل (الموظف بيشوف اللي سجّله هو)
  async function history(p, n) {
    const { F } = R, body = h('div', { class: 'sub' }, 'جاري التحميل…');
    const page = h('div', {}, h('div', { class: 'nm' }, n || p), h('div', { class: 'sub', dir: 'ltr', style: 'text-align:end' }, '+' + p), body);
    dialog(page, h('button', { class: 'btn', type: 'button', style: 'margin-top:8px', onclick: () => printNode(page) }, '🖨️ طباعة / PDF تقرير العميل'));
    try {
      const L = M.undone(await R.list('contacts', F.where('p', '==', String(p)), ...(rep && !watch ? [F.where('rep', '==', rep)] : []))).sort((a, b) => M.atMs(b) - M.atMs(a));
      body.replaceChildren(...(L.length ? L.map(r => { const box = h('div', {});
        return h('div', { class: 'log' }, h('b', {}, ST[r.st] || r.st), ` · ${r.repName || repName(team, r.rep)}${r.rating ? ' · ' + stars(r.rating) : ''}`,
          h('div', {}, whenTx(M.atMs(r)), r.order ? ` · طلب ${r.order}${r.verified ? ' (متأكد)' : ''}` : ''), r.cart ? h('div', {}, `سلة متروكة بـ ${fmt(r.cartTotal)} ر.س`) : null,
          r.note ? h('div', { class: 'log-n' }, r.note) : null, r.interest ? h('div', {}, h('b', {}, 'مهتم بـ: '), r.interest) : null, r.objection ? h('div', {}, h('b', {}, 'الاعتراض: '), r.objection) : null,
          r.next ? h('div', {}, 'المتابعة الجاية: ' + r.next) : null, h('button', { class: 'btn small noprint', type: 'button', onclick: () => proof(r, box) }, 'الإثبات'), box); }) : ['مفيش تواصل مسجل مع العميل ده.']));
    } catch (e) { body.textContent = 'ما قدرنا نجيب السجل (' + (e.code || e.message) + ')'; }
  }

  function cust(c, o = {}) {
    const prods = (c.pr || '').split('،').map(x => x.trim()).filter(Boolean).slice(0, 4), late = c.next && c.next < today;
    return h('article', { class: 'cc' + (o.done ? ' done' : '') + (c.vip ? ' isvip' : '') },
      top(c.n, c.c || 'بدون مدينة', [c.vip ? tag('من الكبار', 'vip') : null, o.lateFrom ? tag(`متأخر ${P.daysBetween(o.lateFrom)} يوم`, 'due') : null, o.due ? tag('متابعة', 'due') : null, o.waiting ? tag('📨 مستني تقريرك', 'warn') : o.done ? tag('تم ✓', 'ok') : null]),
      stats([[fmt(c.s), 'ر.س مشتريات'], [c.o || 0, c.o === 1 ? 'طلب' : 'طلبات'], [agoTx(c.ls), 'آخر شراء']]),
      o.plan && !o.done ? dl(o.lateFrom ? `⏰ كان المفروض يتكلم يوم ${o.lateFrom} — متأخر` : late ? `⏰ معاد المتابعة كان ${c.next} — متأخر ${P.daysBetween(c.next)} يوم` : `⏰ آخر معاد: النهارده الساعة ${end}`, o.lateFrom || late ? 'bad' : '') : null,
      c.seg ? h('div', { class: 'cc-seg' }, c.seg) : null, prods.length ? h('div', { class: 'cc-prods' }, prods.map(p => h('span', {}, p))) : null,
      c.st && c.st !== 'new' ? h('div', { class: 'cc-last' }, 'آخر حالة: ', h('b', {}, ST[c.st] || c.st), c.ln ? ' — ' + c.ln : '') : null,
      h('div', { class: 'cc-act' }, act.wa ? act.wa({ p: c.id, n: c.n, k: 'cust' }, act.custMsg(c)) : chatBtn(c.id, 'واتساب'), act.log ? h('button', { class: 'btn g', type: 'button', onclick: () => act.log(c) }, 'سجّل التواصل') : null,
        noWa('cust', c.id, c.id, c.n), c.st && c.st !== 'new' ? histBtn(c.id, c.n) : null));
  }

  function coupon(k) {
    const c = k.outcome === 'open' ? P.couponInfo(k.coupon) : null; if (!c) return null;
    return h('div', { class: 'dl cpn' + (c.live ? ' warn' : '') }, h('span', {}, '🎁 سلة بعتتله كود: ', h('b', { dir: 'ltr' }, c.code), ' — ' + c.what, h('br'), h('span', { class: 'sub' }, c.note)),
      c.live ? h('button', { class: 'btn small', type: 'button', onclick: () => copy(c.code, 'اتنسخ الكود ✓') }, 'نسخ الكود') : null);
  }
  function cart(k) {
    const items = k.items || [], open = k.outcome === 'open', touched = !P.cartNew(k);
    const oc = k.outcome === 'won' ? (k.wonCheck === 'self' ? tag('اشترى لوحده') : tag(k.wonCheck === 'rep' ? (who ? 'اشترى بعد التواصل ✓' : 'اشترى بعد تواصلك ✓') : 'اشترى ✓', 'ok')) : k.outcome === 'lost' ? tag('ما اشترى') : tag('مفتوحة', 'due');
    return h('article', { class: 'cc' + (k.outcome === 'won' ? ' isvip' : '') + (open ? '' : ' closed') },
      top(k.n, `${k.c || ''}${k.created ? ' · ' + P.cartAge(k.created) : ''}${by(k.rep)}`, [oc, touched ? tag(ST[k.st] || k.st) : null]),
      stats([[fmt(k.total), 'ر.س في السلة'], [items.reduce((a, x) => a + (+x.q || 1), 0), 'قطعة'], k.outcome === 'won' ? [k.wonOrder || '✓', 'رقم الطلب'] : [k.p ? 'عنده جوال' : '—', 'التواصل']]),
      h('div', { class: 'cart-items' }, items.slice(0, 6).map(x => h('div', {}, IMG.test(x.img || '') ? h('img', { src: x.img, alt: '', loading: 'lazy' }) : h('span', { class: 'noimg' }), h('span', {}, x.n, x.q > 1 ? ` ×${x.q}` : ''))), items.length > 6 ? h('div', { class: 'sub' }, `+${items.length - 6} منتجات تانية`) : null),
      k.recent && open ? dl(`ℹ️ العميل ده اتكلم من ${P.daysBetween(k.recent.lc)} يوم من قايمة اليوم (${ST[k.recent.st] || k.recent.st})${k.recent.ln ? ' — ' + k.recent.ln : ''}. راجع تقرير المحادثات قبل ما تكلّمه.`, 'warn') : null,
      P.cartLines(k, team, today).map(([c, t]) => c.startsWith('note') ? h('div', { class: 'sub' + (c.includes('late') ? ' neg' : ''), style: 'margin-top:8px' }, t) : dl(t, c)),
      coupon(k), k.ln ? h('div', { class: 'cc-last' }, k.ln) : null,
      h('div', { class: 'cc-act' }, k.p ? (act.wa && open ? act.wa({ p: k.p, n: k.n, k: 'cart', ref: k.id }, act.cartMsg(k)) : chatBtn(k.p, 'واتساب')) : null,
        act.log && open && k.p ? h('button', { class: 'btn g', type: 'button', onclick: () => act.log({ id: k.p, n: k.n, c: k.c }, k) }, 'سجّل التواصل') : null,
        act.log && open && k.p && touched ? h('button', { class: 'btn p', type: 'button', ...wide, onclick: () => act.log({ id: k.p, n: k.n, c: k.c }, k, { st: 'sold' }) }, '💰 اشترى؟ حط رقم الطلب') : null,
        open && k.p ? noWa('cart', k.id, k.p, k.n) : null,
        k.n ? h('a', { class: 'btn', ...wide, href: 'https://s.salla.sa/marketing/carts?keyword=' + encodeURIComponent(k.n.trim()), target: '_blank', rel: 'noopener' }, '🛒 افتح السلة في سلة') : null,
        k.p && (who || touched) ? histBtn(k.p, k.n) : null));
  }

  const VIA = { cart: '🛒 بيعة من سلة متروكة', sat: '⭐ بيعة من متابعة الرضا' };
  function sat(f) {
    const open = f.status === 'open', late = open && f.due < today, comp = f.complaint && f.complaintStatus !== 'closed';
    const right = f.status === 'done' ? tag(stars(f.rating), 'ok') : f.status === 'noanswer' ? tag('ما ردّ') : f.status === 'wait' ? tag('مستني يوصل الطلب') : f.status === 'expired' ? tag('عدّى وقته') : f.status === 'nowa' ? tag('مفيهوش واتساب') : late ? tag(`متأخرة ${P.daysBetween(f.due, today)} يوم`, 'due') : tag(f.due || '');
    return h('article', { class: 'cc' + (comp ? ' isvip' : '') },
      top(f.n, `${f.c || ''} · طلب ${f.order || ''} · ${f.deliveredAt ? 'اتسلّم ' + new Date(f.deliveredAt).toLocaleDateString('ar-EG-u-nu-latn', { day: 'numeric', month: 'short', timeZone: 'Asia/Riyadh' }) : f.orderAt || ''}${by(f.rep)}`, right),
      f.via ? h('div', { style: 'margin-top:8px' }, tag(`${VIA[f.via] || '🔁 بيعة من العملاء القدام'} — ${rep && f.soldBy === rep ? 'بيعتك انت' : repName(team, f.soldBy || f.rep)}`, f.via === 'cart' ? 'blue' : 'ok')) : null,
      f.prod ? h('div', { class: 'cc-prods' }, h('span', {}, f.prod)) : null,
      f.assumed && open ? dl(`📦 حالته في سلة لسه «${f.sallaStatus || 'جاري التوصيل'}» من ${f.orderAt || ''} — غالباً وصل. اسأله الأول «وصلك الطلب؟» ولو ماوصلش سجّلها شكوى.`, 'warn') : null,
      f.status === 'wait' ? h('div', { class: 'sub', style: 'margin-top:8px' }, '⏳ هيتحوّل لمستحق تلقائي تاني يوم ما المندوب يسلّم الطلب.') : null,
      open ? dl(`⏰ ${late ? `كان المفروض يتسأل يوم ${f.due}` : f.due === today ? `النهارده قبل الساعة ${end}` : `معادها ${f.due}`}${f.tries ? ` · محاولة ${f.tries + 1}` : ''}`, late ? 'bad' : f.due === today ? 'warn' : '') : null,
      f.status === 'done' && (f.comment || f.onTime === false || f.asExpected === false) ? h('div', { class: 'cc-last' }, f.onTime === false ? '⚠️ التوصيل اتأخر · ' : '', f.asExpected === false ? '⚠️ المنتج مش زي المتوقع · ' : '', f.comment || '') : null,
      f.complaint ? dl(comp ? '⚠️ شكوى مفتوحة — محتاجة حل' : '✓ الشكوى اتقفلت: ' + (f.resolution || ''), comp ? 'bad' : '') : null,
      h('div', { class: 'cc-act' }, open && act.wa ? [act.wa({ p: f.p, n: f.n, k: 'sat', ref: f.id }, act.satMsg(f), '⭐ قيّم عن طريق الواتساب', () => act.sat(f, true), true), h('button', { class: 'btn g', type: 'button', ...wide, onclick: () => act.sat(f) }, 'سجّل التقييم (لو كلّمته)'), noWa('sat', f.id, f.p, f.n)] : f.p ? chatBtn(f.p, 'واتساب') : null,
        canClose && comp ? h('button', { class: 'btn g', type: 'button', onclick: () => closeComplaint(f) }, 'قفل الشكوى') : null, f.p ? histBtn(f.p, f.n) : null));
  }
  function closeComplaint(f) {
    const res = h('textarea', { rows: 3 }), msg = h('p', { class: 'small neg' }), ok = h('button', { class: 'btn p', type: 'button', style: 'width:100%;margin-top:10px' }, 'قفل الشكوى');
    const close = dialog(h('div', { class: 'nm' }, 'قفل شكوى ' + (f.n || '')), h('div', { class: 'cc-last' }, f.comment || ''), field('اتحلت إزاي؟', res), ok, msg);
    ok.onclick = async () => { const t = res.value.trim().slice(0, 300); if (t.length < 5) return msg.textContent = 'اكتب اتحلت إزاي.'; ok.disabled = true;
      try { const u = { complaintStatus: 'closed', resolution: t, closedAt: new Date().toISOString() }; await R.F.updateDoc(R.F.doc(R.db, 'followups', f.id), u); Object.assign(f, u); close(); toast('الشكوى اتقفلت ✓'); redraw(); }
      catch (e) { ok.disabled = false; msg.textContent = 'ما اتحفظش: ' + (e.code || e.message); } };
  }

  const chatHead = (l, sub) => h('a', { class: 'chatlink', href: waHref(l.p), target: '_blank', rel: 'noopener' }, h('div', { class: 'nm' }, l.n || l.p, ' ', h('span', { class: 'sub' }, '↗')), h('div', { class: 'sub' }, sub));
  function lead(l) {
    const d = P.leadLeft(l, today), done = String(l.lastAt || '').slice(0, 10) === today;
    return h('article', { class: 'cc' + (done ? ' done' : '') },
      h('div', { class: 'r' }, chatHead(l, `${l.c || ''} · ${ST[l.lastSt] || 'تواصلت معاه'} · ${l.touches || 1} مرة${by(l.rep)}`), done ? tag('اتابع النهارده ✓', 'ok') : d <= 0 ? tag('آخر يوم النهارده', 'due') : tag(d === 1 ? 'فاضل بكرة' : `فاضل ${d} أيام`)),
      l.lastNote ? h('div', { class: 'sub', style: 'margin-top:6px' }, '📝 ' + l.lastNote) : null,
      h('div', { class: 'cc-act' }, chatBtn(l.p), act.follow ? [h('button', { class: 'btn g', type: 'button', onclick: () => { if (!watch) window.open(waHref(l.p), '_blank', 'noopener'); act.follow(l); } }, 'اكتب المتابعة'),
        h('button', { class: 'btn p', type: 'button', ...wide, onclick: () => act.follow(l, 'sold') }, '💰 اشترى؟ حط رقم الطلب'), noWa('lead', l.id, l.p, l.n)] : histBtn(l.p, l.n)));
  }
  const need = l => h('div', { class: 'r line' }, chatHead(l, `${l.c || ''} · ${l.from || ''}${by(l.rep)} · افتح المحادثة`), chatBtn(l.p, ''),
    act.proofLead ? [h('button', { class: 'btn g', type: 'button', onclick: () => act.proofLead(l) }, 'حط الإثبات / رقم الطلب'), h('button', { class: 'btn', type: 'button', onclick: () => act.voidLead(l) }, 'ماكلمتوش')] : null);
  const needCard = L => h('div', { class: 'card red' }, h('div', { class: 'nm' }, '✍️ كلّمتهم قبل كده ومحتاجين إثبات'), h('div', { class: 'sub' }, 'افتح المحادثة، وحط سكرين شوت بوقتها. ولو اشترى اختار «اشترى» واكتب رقم الطلب. ولو مكلّمتوش دوس «ماكلمتوش».'), L.map(need));

  // شاشة المتابعات كاملة: أرقام، بحث، فلاتر، الكروت، واللي اشتروا آخر 30 يوم
  function leadsView(L, title) {
    const B = P.leadBoard(L, today), win = Math.max(1, +(team.leadDays || 3)), list = h('div', { class: 'cards' }), chips = h('div', { class: 'fchips' });
    const big = (v, t, cls = '') => h('div', {}, h('div', { class: 'big ' + cls }, v), h('div', { class: 'sub' }, t));
    if (LU.f === 'need' && !B.need.length) LU.f = 'all';
    const paint = () => {
      const shown = P.findLeads(B.lists[LU.f], LU.q);
      chips.replaceChildren(...P.LEAD_F.map(([k, t]) => h('button', { type: 'button', class: 'fchip' + (LU.f === k ? ' on' : ''), onclick: () => { LU.f = k; paint(); } }, `${t} ${B.lists[k].length}`)));
      list.replaceChildren(...(!shown.length ? [h('div', { class: 'card center sub' }, B.open.length || B.need.length ? 'مفيش عملاء هنا.' : 'مفيش متابعات مفتوحة دلوقتي.')] : LU.f === 'need' ? [needCard(shown)] : shown.slice(0, 200).map(lead)));
    };
    const q = h('input', { type: 'search', placeholder: '🔍 دوّر بالاسم أو الرقم', value: LU.q, oninput: e => { LU.q = e.target.value; paint(); } });
    paint();
    return [h('div', { class: 'card' }, h('div', { class: 'nm' }, title), h('div', { class: 'sub' }, `أي عميل ${who ? 'الفريق يتكلم' : 'تتكلم'} معاه بيفضل هنا ${win} أيام. لو اشترى سجّل رقم الطلب، ولو عدّت المدة بيطلع لوحده.`),
      h('div', { class: 'nums' }, big(B.open.length, 'مفتوحة'), big(B.won.length, 'اشتروا · 30 يوم'), big(fmt(B.revenue), 'ريال'), big(B.conv + '%', 'نسبة الشراء'), B.need.length ? big(B.need.length, 'محتاجين إثبات', 'neg') : null)),
    B.open.length || B.need.length ? h('div', { class: 'card stick' }, q, chips) : null, list,
    B.won.length ? h('div', { class: 'card' }, h('div', { class: 'nm' }, 'اشتروا · آخر 30 يوم'), B.won.map(l => { const [c, t] = P.checkState(l);
      return h('div', { class: 'r line' }, h('div', { class: 'grow' }, h('b', {}, l.n || l.p), h('div', { class: 'sub' }, `طلب ${l.order || '—'} · ${l.value ? fmt(l.value) + ' ر.س' : 'القيمة هتتسحب من سلة'} · ${String(l.wonAt || '').slice(0, 10)}${by(l.rep)}`)), tag(t, c)); })) : null];
  }
  return { cust, cart, sat, lead, need, needCard, leadsView, history, proofDialog };
}
const LU = { f: 'all', q: '' };

// المتابعات اللي عدّت مدتها من غير شراء بتتقفل «ما اشتراش» (نفس اللي القديم بيعمله لما الشاشة تتفتح)
export async function expireLeads(R, L, today = M.ymd()) {
  for (const l of P.leadExpired(L, today)) { const u = { status: 'lost', closedAt: new Date().toISOString() }; try { await R.F.updateDoc(R.F.doc(R.db, 'leads', l.id), u); Object.assign(l, u); } catch { /* مالوش صلاحية عليها */ } }
}

// عميل رد على الواتساب: تبع مين؟ ولو تبع زميل يتحوّل له. mine: كارت العميل لو طلع تبع الموظف نفسه
export function searchBox({ R, team, em, name, normP, canSend = true, mine = () => null }) {
  const { F, db } = R, q = h('input', { inputmode: 'tel', placeholder: '+966 5x xxx xxxx أو 05xxxxxxxx' }), res = h('div', { class: 'stack' });
  const run = async () => {
    const d = normP(q.value); if (d.length < 9) return toast('اكتب الرقم كامل');
    res.replaceChildren(h('div', { class: 'card center' }, 'بندوّر…'));
    const c = await R.one('customers', d).catch(() => null); let rep = c?.rep || null, src = 'عميل', o = null;
    if (!rep) { o = await R.one('owners', d).catch(() => null); if (o) { rep = o.rep; src = o.src === 'cart' ? 'سلة متروكة' : 'عميل'; } }
    if (!rep) return res.replaceChildren(h('div', { class: 'card' }, h('b', {}, 'العميل ده مش متوزع على حد.'), h('div', { class: 'sub' }, 'رقم جديد مالوش سجل عندنا — اللي استلم الرسالة يرد عليه.')));
    if (rep === em) return res.replaceChildren(...[dl(`✓ العميل ده تبعك (${src}) — رد عليه وسجّل التواصل.`), c ? mine(c) : null].filter(Boolean));
    const repN = repName(team, rep), note = h('textarea', { rows: 2, placeholder: 'مثلاً: بيسأل عن سعر منتج' }), send = h('button', { class: 'btn g', type: 'button', style: 'width:100%;margin-top:8px' }, 'حوّله لـ ' + repN);
    send.onclick = async () => { send.disabled = true;
      try { await F.addDoc(F.collection(db, 'replies'), { p: d, n: c?.n || o?.n || '', to: rep, toName: repN, from: em, fromName: name, note: note.value.trim().slice(0, 500), at: F.serverTimestamp(), day: M.ymd(), status: 'open' });
        toast('اتحوّل ✓ — هيظهر عنده فوق في مهام اليوم'); res.replaceChildren(); q.value = ''; } catch (x) { send.disabled = false; toast('ما اتحوّلش: ' + (x.code || x.message)); } };
    res.replaceChildren(h('div', { class: 'card' }, h('div', { class: 'nm' }, c?.n || o?.n || 'عميل'), dl(`العميل ده تبع ${repN} (${src})`, 'warn'),
      c?.lc ? h('div', { class: 'sub', style: 'margin-top:6px' }, `آخر تواصل ${c.lc}${c.ln ? ' — ' + c.ln : ''}`) : null, canSend ? [field('العميل قال إيه؟ (اختياري)', note), send] : null));
  };
  q.onkeydown = e => { if (e.key === 'Enter') run(); };
  return [h('div', { class: 'card' }, h('div', { class: 'nm' }, 'عميل رد على الواتساب؟'), h('div', { class: 'sub' }, 'الصق رقمه هنا — هنقولك العميل ده تبع مين، ولو تبع زميلك حوّله له بضغطة.'),
    field('رقم الجوال', q), h('button', { class: 'btn p', type: 'button', style: 'width:100%;margin-top:8px', onclick: run }, 'مين صاحبه؟')), res];
}

// المدير: الردود المحوّلة آخر 7 أيام
export async function repliesBoard(R, team) {
  const L = await R.list('replies', R.F.where('day', '>=', M.addDays(-7))).catch(() => []); if (!L.length) return null;
  return h('div', { class: 'card' }, h('div', { class: 'nm' }, 'الردود المحوّلة · آخر 7 أيام'), h('div', { class: 'table-wrap' }, h('table', {}, h('tr', {}, ['الموظف', 'اتحوّل له', 'لسه ما ردّش', 'رد'].map(x => h('th', {}, x))),
    P.repliesByRep(L, Object.entries(team.reps || {})).map(x => h('tr', {}, h('td', {}, x.n), h('td', {}, x.all), h('td', { class: 'neg' }, x.open), h('td', {}, x.done))))),
    L.filter(r => r.status === 'open').map(r => h('div', { class: 'sub', style: 'margin-top:6px' }, `• ${r.n || r.p} ← ${r.toName || repName(team, r.to)} (من ${r.fromName || ''})${r.note ? ' — ' + r.note : ''}`)));
}

export const rulesCard = team => h('details', { class: 'card' }, h('summary', {}, h('b', {}, '📜 قواعد النظام (ثابتة لكل الموظفين)')), h('p', { class: 'small muted' }, 'بتتطبق على أي حد واخد الدور، مش بالاسم. الأرقام من إعدادات الفريق.'),
  P.rulesText(team).map(([t, d]) => h('div', { style: 'margin-top:8px' }, h('b', {}, t), h('div', { class: 'small muted' }, d))));
