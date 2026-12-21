// «شغلي» جوه المنصة (تجريبي): شغل موظف المبيعات اليومي على نفس داتا تطبيق المبيعات وبنفس قواعده،
// والتطبيق القديم فاضل هو الأساسي لحد ما الموظف يجرب ده. اللي هنا:
// عملاء اليوم (من خطة اليوم اللي التطبيق القديم بيجهزها)، السلات المتروكة، الرضا، المتابعات،
// وفتح الواتساب بنفس حماية الرقم (الحد اليومي والفاصل بين الرسايل) وتسجيل التواصل بالإثبات زي القديم بالظبط.
// تسجيل الرضا وتقرير اليوم والكوبون لسه من الشاشة القديمة.
import { h, empty } from '../../core/ui.js';

const ST = { talked: 'تواصلت معاه', interested: 'مهتم', noanswer: 'ما رد', later: 'يتواصل لاحقاً', sold: 'اشترى ✓', notint: 'غير مهتم', wrong: 'رقم غلط', nowa: 'مفيهوش واتساب', dnc: 'لا تتواصل معه' };
const OBJ = ['', 'السعر غالي', 'تكلفة/مدة الشحن', 'مش محتاج دلوقتي', 'جرّب قبل كده ومعجبوش', 'بيقارن بمكان تاني', 'مشكلة في الدفع', 'تاني'];
const FOLLOW = { talked: 90, interested: 90, noanswer: 90, later: 90 };
const LEAD_ST = ['talked', 'interested', 'later', 'noanswer'];
const GREET = ['هلا', 'مساء الخير', 'السلام عليكم', 'أهلين', 'حيّاك الله'];
const ALL_SCOPE = ['cust', 'carts', 'sat', 'leads'];
// القوالب الافتراضية عامة؛ قوالب البراند الحقيقية من team.tpl في التطبيق نفسه
const DEF_TPL = [{ n: 'رجعة عميل', t: 'هلا {الاسم} 🌿\nمعك {الموظف} من {البراند}. وحشتنا! عندنا جديد في {المنتج} وحبيت أعرف لو تحب أرسل لك التفاصيل.' }];
const CART_TPL = [
  { n: 'تذكير بالسلة', t: 'هلا {الاسم} 🌿\nمعك {الموظف} من {البراند}. لاحظنا إن سلتك فيها {المنتجات} وما كمّلت الطلب. تحتاج مساعدة في الدفع أو الشحن؟ أنا بخدمتك.' },
  { n: 'مساعدة في الطلب', t: 'هلا {الاسم}\nمعك {الموظف} من {البراند}. طلبك ({المنتجات}) لسه محفوظ في السلة بقيمة {المبلغ} ر.س. إذا عندك أي استفسار بلغني وأكمّل معك.' }];

// التاريخ بتوقيت الرياض (التطبيق القديم بياخد وقت الجهاز، والفريق كله في السعودية)
const ymd = (d = new Date()) => new Date(d.getTime() + 3 * 36e5).toISOString().slice(0, 10);
const addDays = (n, from = ymd()) => { const x = new Date(from + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const seedIdx = (p, n) => n ? [...String(p || '')].reduce((a, ch) => a + (+ch || 0), 0) % n : 0;
const fmt = v => Math.round(+v || 0).toLocaleString('en');

export async function myWork(R, team, brand, refresh) {
  const { F, db } = R, em = String(R.email || '').toLowerCase();
  if (!em || !(team.reps || {})[em]) return empty('الشاشة دي لموظفي المبيعات المسجلين في فريق التطبيق. انت مش في الفريق، فافتح «شغل الموظف» القديم.');
  const name = team.reps[em];
  const scope = Array.isArray(team.scope?.[em]) && team.scope[em].length ? team.scope[em] : ALL_SCOPE;
  const can = k => scope.includes(k);
  const today = ymd(), satCap = +(team.satDaily || 10), cartMin = +(team.cartMin ?? 100), leadWin = Math.max(1, +(team.leadDays || 3));
  const sig = t => t.includes(name) ? t : t + `\n— ${name} | ${brand.name}`;
  const vary = (t, p) => t.replace(/^هلا(?! والله)/, GREET[seedIdx(String(p).slice(-3), GREET.length)]);
  const fill = (t, x) => t.replaceAll('{الاسم}', (x.n || '').split(' ')[0]).replaceAll('{الموظف}', name).replaceAll('{البراند}', brand.name)
    .replaceAll('{المنتج}', (x.pr || '').split('،')[0].trim() || 'منتجاتنا').replaceAll('{المنتجات}', (x.items || []).slice(0, 3).map(i => i.n).join('، ') || 'منتجاتنا').replaceAll('{المبلغ}', fmt(x.total));
  const custTpl = team.tpl?.length ? team.tpl : DEF_TPL;
  const pickTpl = (p, L) => { const best = (team.tplRank || [])[0], bi = best ? L.findIndex(t => t.n === best) : -1; return bi >= 0 && seedIdx(String(p).slice(-4), 10) < 7 ? bi : seedIdx(p, L.length); };
  const msg = (x, cart, i) => { const L = cart ? CART_TPL : custTpl, t = L[i ?? (cart ? seedIdx(x.p, L.length) : pickTpl(x.id, L))] || L[0];
    return sig(vary(fill(t.t, x), cart ? x.p : x.id)) + (cart && x.url ? '\n\nرابط سلتك تكمّل منه الدفع مباشرة:\n' + x.url : ''); };

  const get = async q => { try { return (await F.getDocs(q)).docs.map(d => ({ id: d.id, ...d.data() })); } catch { return []; } };
  const col = c => F.collection(db, c);
  const [planDoc, carts, fus, leads, sends] = await Promise.all([
    R.one('plans', `${em}__${today}`),
    get(F.query(col('carts'), F.where('rep', '==', em), F.where('outcome', '==', 'open'))),
    get(F.query(col('followups'), F.where('rep', '==', em))),
    get(F.query(col('leads'), F.where('rep', '==', em))),
    get(F.query(col('sends'), F.where('rep', '==', em), F.where('logged', '==', false)))]);
  const pend = new Set(sends.map(s => s.p));
  const plan = planDoc || null;
  const custs = plan ? (await Promise.all((plan.ids || []).map(id => R.one('customers', id)))).filter(Boolean) : [];
  const done = new Set(plan?.done || []);

  const groups = {
    cust: { t: '👥 عملاء اليوم', all: custs, hit: c => done.has(c.id) || pend.has(c.id) },
    carts: { t: '🛒 السلات المتروكة', all: carts.filter(k => ((!k.st || k.st === 'new') && (+k.total || 0) >= cartMin) || (k.st && k.st !== 'new' && k.next && k.next <= today) || k.lc === today), hit: k => k.lc === today || pend.has(k.p) },
    sat: { t: '⭐ رضا العملاء', all: fus.filter(f => f.status === 'open' && f.due <= today).sort((a, b) => (!!b.via - !!a.via) || String(b.due).localeCompare(String(a.due))).slice(0, satCap), hit: f => pend.has(f.p) },
    leads: { t: '🔁 متابعات النهارده', all: leads.filter(l => l.status === 'open' && l.until >= today), hit: l => String(l.lastAt || '').slice(0, 10) === today },
  };
  const toast = m => { const t = h('div', { class: 'ff-toast' }, m); document.body.append(t); setTimeout(() => t.remove(), 4000); };

  // فتح الواتساب بنفس حماية الرقم المشترك: الحد اليومي (waDaily) والفاصل بين المحادثات الجديدة (waGap) من مستند pace/wa
  async function openWa(e, phone, n, k, ref) {
    e.preventDefault();
    const href = e.currentTarget.href, win = window.open('about:blank', '_blank');
    const go = () => { if (win) win.location.href = href; else location.href = href; };
    if (pend.has(phone)) return go(); // بعتله قبل كده: فتح نفس المحادثة مسموح
    try {
      const pace = (await R.one('pace', 'wa')) || {};
      const cap = +(team.waDaily || 25), used = pace.day === today ? +pace.n || 0 : 0;
      const gap = Math.max(0, +(team.waGap ?? 3)) * 6e4, left = (+pace.at || 0) + gap - Date.now();
      if (pace.p !== phone) {
        if (used >= cap) { win?.close(); return toast(`وصلنا الحد اليومي للرقم (${cap} محادثة جديدة) — كمّلوا بكرة.`); }
        if (left > 0) { win?.close(); const m = Math.floor(left / 6e4), s = Math.ceil(left % 6e4 / 1e3); return toast(`استنى ${m ? m + ' دقيقة و' : ''}${s} ثانية قبل الرسالة الجاية — ${pace.by && pace.by !== name ? pace.by + ' لسه باعت' : 'حماية للرقم من الحظر'}`); }
        await F.setDoc(F.doc(db, 'pace', 'wa'), { at: Date.now(), by: name, p: phone, day: today, n: used + 1 });
      }
      await F.addDoc(col('sends'), { rep: em, repName: name, p: phone, n: n || '', k, ref: ref || '', at: new Date().toISOString(), day: today, logged: false });
      pend.add(phone);
    } catch (x) { win?.close(); return toast('⚠️ ' + (x.code || x.message)); }
    go();
  }

  function compress(file) {
    return new Promise((res, rej) => { const img = new Image(); img.onload = () => { const m = 900, r = Math.min(1, m / Math.max(img.width, img.height)); const cv = document.createElement('canvas'); cv.width = Math.round(img.width * r); cv.height = Math.round(img.height * r); cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height); let q = .6, u = cv.toDataURL('image/jpeg', q); while (u.length > 350000 && q > .25) { q -= .1; u = cv.toDataURL('image/jpeg', q); } URL.revokeObjectURL(img.src); res(u); }; img.onerror = rej; img.src = URL.createObjectURL(file); });
  }

  // تسجيل التواصل: نفس الكتابات اللي التطبيق القديم بيعملها (contacts + proofs + العميل/السلة + followups للبيعة + الخطة + sends + leads + stats)
  function logDialog(c, cart) {
    const phone = cart ? cart.p : c.id;
    const dlg = h('dialog', { class: 'sw-dlg' });
    const sel = h('select', {}, Object.entries(ST).map(([k, v]) => h('option', { value: k }, v)));
    const ord = h('input', { inputmode: 'numeric', placeholder: 'رقم الطلب في سلة لو اشترى' });
    const when = h('input', { type: 'datetime-local' });
    { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); when.value = d.toISOString().slice(0, 16); }
    const next = h('input', { type: 'date' });
    const note = h('textarea', { rows: 4, placeholder: 'العميل قال إيه وإنت رديت بإيه' });
    const interest = h('input', { placeholder: 'المنتجات اللي سأل عنها' });
    const obj = h('select', {}, OBJ.map(o => h('option', { value: o }, o || '— مفيش اعتراض —')));
    const shotIn = h('input', { type: 'file', accept: 'image/*' }), prev = h('img', { class: 'shot', style: 'display:none;max-width:100%' });
    const out = h('p', { class: 'muted small' });
    let shot = null;
    const upd = () => { next.value = FOLLOW[sel.value] ? addDays(FOLLOW[sel.value]) : ''; };
    sel.onchange = upd; upd();
    ord.oninput = () => { if (ord.value.replace(/\D/g, '').length >= 6) { sel.value = 'sold'; upd(); } };
    shotIn.onchange = async () => { const f = shotIn.files[0]; if (!f) return; try { shot = await compress(f); prev.src = shot; prev.style.display = ''; } catch { shot = null; out.textContent = 'الصورة مش مقروءة، جرّب صورة تانية.'; } };
    const save = h('button', { class: 'btn primary', style: 'width:100%' }, 'حفظ التواصل');
    save.onclick = async () => {
      const st = sel.value, o = ord.value.replace(/\D/g, ''), n = note.value.trim().slice(0, 1500), nx = next.value;
      if (n.length < 15 && !['noanswer', 'wrong'].includes(st)) return out.textContent = 'اكتب تقرير المحادثة: العميل قال إيه وإنت رديت بإيه (سطر على الأقل).';
      if (!shot && !pend.has(phone)) return out.textContent = 'افتح الواتساب للعميل من الزرار الأول، أو ارفع سكرين شوت من المحادثة.';
      if (st === 'sold' && !/^\d{6,12}$/.test(o)) return out.textContent = 'اكتب رقم الطلب من سلة صح (أرقام بس).';
      const wD = new Date(when.value || Date.now());
      if (isNaN(wD) || wD > new Date(Date.now() + 6e4) || wD < new Date(Date.now() - 7 * 864e5)) return out.textContent = 'وقت التواصل مش مظبوط (آخر 7 أيام بس).';
      const w = wD.toISOString(), wDay = ymd(wD);
      save.disabled = true; out.textContent = 'جاري الحفظ…';
      try {
        const b = F.writeBatch(db), cref = F.doc(col('contacts'));
        const lref = F.doc(db, 'leads', phone + '__' + em.replace(/[^a-z0-9]/gi, '_'));
        const ld = await R.one('leads', lref.id).catch(() => null);
        b.set(cref, { p: phone, n: c.n, c: c.c || '', rep: em, repName: name, at: F.serverTimestamp(), when: w, day: today, st, order: o, verified: false, next: nx || '', note: n,
          interest: interest.value.trim().slice(0, 200), objection: obj.value, value: 0, tpl: '', hasProof: !!shot, ...(shot ? {} : { proofBy: 'wa-open' }), ...(cart ? { cart: cart.id, cartTotal: cart.total } : {}) });
        if (shot) b.set(F.doc(db, 'proofs', cref.id), { rep: em, proof: shot });
        if (cart) b.update(F.doc(db, 'carts', cart.id), { st, next: nx || '', lc: today, ln: n.slice(0, 120), ...(cart.firstContact ? {} : { firstContact: new Date().toISOString() }), ...(st === 'sold' ? { repOrder: o } : {}) });
        else b.update(F.doc(db, 'customers', c.id), { st, next: nx || null, lc: today, ln: n.slice(0, 120) });
        if (st === 'sold') b.set(F.doc(db, 'followups', 'r' + o), { p: phone, n: c.n, c: c.c || '', rep: em, via: cart ? 'cart' : 'cust', soldBy: em, order: o, value: 0, orderAt: today, due: addDays(30), type: 'sat', status: 'wait', tries: 0, src: 'rep' });
        if (!cart && plan && (plan.ids || []).includes(c.id) && !done.has(c.id)) { done.add(c.id); b.update(F.doc(db, 'plans', `${em}__${today}`), { done: [...done] }); }
        await b.commit();
        for (const s of sends.filter(s => s.p === phone)) F.updateDoc(F.doc(db, 'sends', s.id), { logged: true, loggedAt: new Date().toISOString() }).catch(() => {});
        pend.delete(phone);
        const kind = cart ? 'carts' : 'cust';
        F.setDoc(F.doc(db, 'stats', em + '__' + today), { rep: em, name, day: today, contacts: F.increment(1), [kind]: F.increment(1), ...(st === 'sold' ? { sales: F.increment(1) } : {}) }, { merge: true }).catch(() => {});
        // المتابعات: نفس قواعد leadWrite في التطبيق القديم
        const lb = F.writeBatch(db), base = { p: phone, n: c.n || '', c: c.c || '', rep: em, repName: name }, live = ld && ['open', 'needproof'].includes(ld.status);
        let wrote = true;
        if (st === 'sold') lb.set(lref, { ...base, ...(ld ? stripId(ld) : { from: wDay, until: addDays(leadWin, wDay) }), status: 'won', order: o, value: 0, src: 'rep', verified: false, wonAt: new Date().toISOString(), lastAt: w, lastNote: n.slice(0, 200), touches: (ld?.touches || 0) + 1, contact: cref.id });
        else if (LEAD_ST.includes(st)) {
          if (live && ld.status === 'open') lb.update(lref, { touches: (ld.touches || 0) + 1, lastAt: w, lastNote: n.slice(0, 200), lastSt: st });
          else if (ld && ld.status === 'won') wrote = false;
          else lb.set(lref, { ...base, from: wDay, until: addDays(leadWin, wDay), status: 'open', touches: 1, firstAt: w, lastAt: w, lastNote: n.slice(0, 200), lastSt: st, src: 'rep' });
        } else if (live) lb.update(lref, { status: st === 'noanswer' ? 'noreply' : 'closed', closedAt: new Date().toISOString(), lastAt: w, lastNote: n.slice(0, 200), lastSt: st });
        else wrote = false;
        if (wrote) await lb.commit().catch(x => console.warn('lead', x));
        dlg.close(); dlg.remove(); toast(st === 'sold' ? 'اتسجلت البيعة ✓' : 'اتسجل ✓'); refresh();
      } catch (x) { save.disabled = false; out.textContent = 'ما اتحفظش: ' + (x.code || x.message); }
    };
    const field = (l, el) => h('label', { class: 'f' }, l, el);
    dlg.append(h('div', { class: 'row' }, h('b', {}, c.n || phone), h('button', { class: 'btn small', onclick: () => { dlg.close(); dlg.remove(); } }, 'إغلاق')),
      h('div', { class: 'muted small', dir: 'ltr' }, '+' + phone),
      field('النتيجة', sel), field('💰 لو اشترى: رقم الطلب', ord), field('وقت التواصل الفعلي', when), field('يرجع لقائمة العملاء يوم', next),
      field(pend.has(phone) ? 'سكرين المحادثة (اختياري: فتحت الواتساب من هنا)' : 'سكرين المحادثة (إجباري)', shotIn), prev,
      field('تقرير المحادثة (إجباري)', note), field('المنتجات اللي سأل عنها', interest), field('سبب عدم الشراء', obj), save, out);
    document.body.append(dlg); dlg.showModal();
  }
  const stripId = x => { const { id, ...r } = x; return r; };

  const waBtn = (x, cart) => { const phone = cart ? x.p : x.id;
    return h('a', { class: 'btn small primary', href: `https://wa.me/${phone}?text=${encodeURIComponent(msg(x, cart))}`, target: '_blank', rel: 'noopener',
      onclick: e => openWa(e, phone, x.n, cart ? 'cart' : 'cust', cart ? x.id : '') }, pend.has(phone) ? '💬 افتح المحادثة' : '📲 واتساب'); };
  const card = (x, kind, hit) => {
    const phone = kind === 'carts' || kind === 'sat' || kind === 'leads' ? x.p : x.id;
    return h('div', { class: 'ff-order' + (hit ? ' muted' : '') },
      h('div', { class: 'ff-o-head' }, h('b', {}, x.n || phone), h('span', { class: 'muted small' }, x.c || ''), hit ? h('span', { class: 'chip' }, pend.has(phone) ? '📨 مستني تقريرك' : '✓ اتعمل') : null),
      kind === 'carts' ? h('div', { class: 'small' }, `${fmt(x.total)} ر.س · ${(x.items || []).slice(0, 3).map(i => i.n).join('، ')}`) : null,
      kind === 'cust' && x.ln ? h('div', { class: 'small muted' }, 'آخر مرة: ', x.ln) : null,
      kind === 'leads' ? h('div', { class: 'small muted' }, `لحد ${x.until} · ${x.lastNote || ''}`) : null,
      kind === 'sat' ? h('div', { class: 'small muted' }, `طلب ${x.order || ''} · مستحق ${x.due}`) : null,
      h('div', { class: 'ff-files' },
        kind === 'cust' || kind === 'carts' ? [waBtn(x, kind === 'carts'), h('button', { class: 'btn small', onclick: () => logDialog(kind === 'carts' ? { n: x.n, c: x.c } : x, kind === 'carts' ? x : null) }, '✍️ سجّل التواصل')]
          : h('a', { class: 'btn small', href: `https://wa.me/${phone}`, target: '_blank', rel: 'noopener', 'data-free': '1' }, '💬 المحادثة'),
        kind === 'sat' || kind === 'leads' ? h('span', { class: 'muted small' }, 'التسجيل من «شغل الموظف» القديم') : null));
  };

  const keys = Object.keys(groups).filter(k => can(k));
  const tot = keys.reduce((a, k) => a + groups[k].all.length, 0), totD = keys.reduce((a, k) => a + groups[k].all.filter(groups[k].hit).length, 0);
  return h('div', {},
    h('div', { class: 'card' }, h('div', { class: 'muted small' }, `مهام النهارده ${today} · ${name}`), h('div', { style: 'font-size:1.6em;font-weight:800' }, `${totD} / ${tot}`),
      h('div', { class: 'goal-bar' }, h('i', { style: `width:${tot ? Math.round(100 * totD / tot) : 0}%` })),
      pend.size ? h('div', { class: 'small', style: 'color:#b26a00;font-weight:700' }, `📨 بعتّ لـ ${pend.size} ولسه ماكتبتش تقريرهم`) : null,
      !plan && can('cust') ? h('div', { class: 'small', style: 'color:#b26a00' }, 'خطة عملاء النهارده لسه ماتجهزتش. افتح «شغل الموظف» القديم مرة وهي تتجهز، وبعدين ارجع هنا.') : null,
      h('div', { class: 'muted small' }, '🧪 تجريبي: نفس داتا التطبيق القديم. لو فيه حاجة مش مظبوطة كمّل من «شغل الموظف».')),
    keys.map(k => { const g = groups[k], d = g.all.filter(g.hit).length;
      return h('details', { class: 'card', open: k === 'cust' || k === 'carts' }, h('summary', {}, h('strong', {}, `${g.t} — خلّصت ${d} من ${g.all.length}`)),
        g.all.length ? g.all.map(x => card(x, k, g.hit(x))) : empty('مفيش النهارده ✓')); }));
}
