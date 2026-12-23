// شاشات مدير المبيعات وخدمة العملاء جوه المنصة (كانت في لوحة الإدارة بتاعة تطبيق المبيعات القديم):
// الفريق النهارده بالتفصيل، الأسبوع والشهر، تقارير التواصل، اتصال فقط، سجّل طلب لموظف، المكتبة، وإعدادات الفريق.
// بتقرا وتكتب نفس داتا تطبيق المبيعات (Firebase بتاعه بالدخول الموحّد) وبنفس شكلها، فالتطبيق القديم يفضل شغال جنبها.
// env: { R, team, draw, canWrite } — canWrite: مدير القسم بنفسه (مش «شوف بعينه» ولا المالك المراقب).
import { h, money, empty } from '../../core/ui.js';
import { curSign } from '../../core/currency.js';
import { storeName, orderOk } from '../../core/store-name.js';
import { uiConfirm, uiCopy } from '../../core/dialog.js';
import { undoToast } from '../../core/undo.js';
import * as M from './manage-model.js';
import { restoreNowa } from './nowa.js';
import { DEF_TPL } from './templates.js';
import { rulesCard } from './cards.js';

const fmt = v => Math.round(+v || 0).toLocaleString('en');
const kpi = (label, v, cls = '') => h('div', { class: 'kpi ' + cls }, h('b', {}, v), h('span', {}, label));
const table = (heads, rows) => h('div', { class: 'table-wrap' }, h('table', {}, h('thead', {}, h('tr', {}, heads.map(x => h('th', {}, x)))), h('tbody', {}, rows)));
const toast = m => { const t = h('div', { class: 'ff-toast' }, m); document.body.append(t); setTimeout(() => t.remove(), 4500); };
const errTx = e => e?.code === 'permission-denied' ? 'مالكش صلاحية على ده في المبيعات' : (e?.message || e?.code || 'حصلت مشكلة');
const timeTx = iso => iso ? new Date(iso).toLocaleTimeString('ar-EG-u-nu-latn', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Riyadh' }) : '';
const whenTx = ms => ms ? new Date(ms).toLocaleString('ar-EG-u-nu-latn', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Riyadh' }) : '';
const ago = t => { if (!t) return 'ولا مرة'; const m = Math.round((Date.now() - Date.parse(t)) / 6e4); return m < 60 ? `من ${m} دقيقة` : m < 1440 ? `من ${Math.round(m / 60)} ساعة` : `من ${Math.round(m / 1440)} يوم`; };
const bar = (d, a) => h('div', { class: 'goal-bar' }, h('i', { style: `width:${a ? Math.min(100, Math.round(100 * d / a)) : 0}%` }));
const repsOf = team => Object.entries(team.reps || {});
const repName = (team, e) => team.reps?.[e] || team.names?.[e] || team.adminNames?.[e] || (e ? e.split('@')[0] : '—');
function dialog(...kids) {
  const d = h('dialog', { class: 'sw-dlg' }); const close = () => { d.close(); d.remove(); };
  d.append(h('div', { style: 'display:flex;justify-content:flex-end' }, h('button', { type: 'button', onclick: close }, 'إغلاق')), ...kids);
  d.addEventListener('cancel', () => d.remove());
  document.body.append(d); d.showModal(); return close;
}
// الفويس data:audio (h بيرفض أي data: غير الصور، فبنحطه بعد ما نتأكد من نوعه)
const audio = d => { const a = h('audio', { controls: true, style: 'width:100%;margin-top:6px' }); a.src = d; return a; };
const ui = { rFrom: null, rTo: null, rRep: 'all', lib: 'all' };

// ───── الفريق النهارده: لكل موظف خطته، اللي بعته وسجّله، تقرير اليوم، الأقسام الأربعة، ومتابعاته ─────
export async function dayView({ R, team, draw }) {
  const { F } = R, today = M.ymd(), reps = repsOf(team), g = (col, ...w) => R.list(col, ...w).catch(() => []);
  const [plans, cs, sends, drs, leads, wonCarts, fuDone, sync] = await Promise.all([
    g('plans', F.where('date', '==', today)), R.list('contacts', F.where('day', '==', today)), g('sends', F.where('day', '==', today)), g('dayreports', F.where('day', '==', today)),
    g('leads'), g('carts', F.where('outcome', '==', 'won')), g('followups', F.where('status', '==', 'done')), R.one('config', 'sync').catch(() => null)]);
  const rows = M.dayRows({ reps, plans, contacts: cs, sends, dayreports: drs, startBy: team.startBy || '12:00', shiftEnd: team.shiftEnd || '17:00' });
  // لكل موظف: سلاته المفتوحة ومتابعات رضاه (عشان شرايط الأقسام)، وعدد عملاءه
  const cnt = async (...w) => { try { return (await F.getCountFromServer(F.query(F.collection(R.db, 'customers'), ...w))).data().count; } catch { return null; } };
  const per = await Promise.all(reps.map(async ([e]) => {
    const [carts, fus, all, fresh] = await Promise.all([g('carts', F.where('rep', '==', e), F.where('outcome', '==', 'open')), g('followups', F.where('rep', '==', e)),
      cnt(F.where('rep', '==', e)), cnt(F.where('rep', '==', e), F.where('st', '==', 'new'))]);
    const mine = leads.filter(l => l.rep === e);
    return { sec: M.sectionProgress({ plan: rows.find(r => r.e === e)?.plan, carts, fus, leads: mine, rows: M.undone(cs.filter(x => x.rep === e)), today, cartMin: +(team.cartMin ?? 100), satCap: +(team.satDaily || 10) }), ld: M.leadStats(mine, today), all, fresh };
  }));
  const isToday = s => !!s && M.dStr(s) === today;
  const T = k => rows.reduce((a, r) => a + r[k], 0);
  const SY = sync || {}, hr = Math.floor(M.nowMin() / 60), cartsLate = !SY.carts || (hr >= 9 && hr < 18 && Date.now() - Date.parse(SY.carts) > 3 * 36e5), ordLate = !SY.orders || Date.now() - Date.parse(SY.orders) > 26 * 36e5;
  const sec = (t, [d, a]) => h('div', {}, h('div', { class: 'small', style: 'display:flex;justify-content:space-between' }, h('span', {}, t), h('b', {}, `${d}/${a}`)), bar(d, a));
  return h('div', {},
    h('div', { class: 'kpis ads-kpis' }, kpi('تواصل النهارده', T('logged')), kpi('اتباع من التواصل', T('sold')),
      kpi('سلات رجعت اشترت', wonCarts.filter(k => isToday(k.wonAt)).length), kpi('تقييمات اتعملت', fuDone.filter(f => isToday(f.doneAt)).length)),
    h('p', { class: 'small ' + (cartsLate || ordLate ? 'err' : 'muted') }, `🔄 آخر سحب للسلات: ${ago(SY.carts)} · آخر تحديث لطلبات ${storeName()}: ${ago(SY.orders)}`, cartsLate || ordLate ? ' — ⚠️ المزامنة متأخرة' : '',
      team.shiftEnd ? ` · ⏰ الدوام لحد ${team.shiftEnd}` : ''),
    rows.length ? h('div', { class: 'grid' }, rows.map((r, i) => { const x = per[i], ld = x.ld;
      return h('div', { class: 'card' },
        h('div', { class: 'member-head' }, h('b', {}, r.n), h('span', { title: r.notif ? 'الإشعارات مفعّلة' : 'الإشعارات مش مفعّلة' }, r.notif ? '🔔' : '🔕')),
        h('p', { class: 'small' }, `عملاء اليوم: ${r.opened ? `${r.dn} / ${r.tot}` : r.plan ? `لسه مافتحش (${r.tot} جاهزين)` : 'لسه مافتحش'} · فتح واتساب لـ ${r.sends} · سجّل ${r.logged}`,
          r.cart || r.sat ? ` (سلات ${r.cart} · رضا ${r.sat})` : '', ` · باع ${r.sold}`, r.unlogged ? h('b', { class: 'neg' }, ` · ${r.unlogged} ما بعتش تقريرهم`) : null),
        h('div', { style: 'display:grid;grid-template-columns:repeat(auto-fit,minmax(110px,1fr));gap:8px;margin:6px 0' }, sec('👥 عملاء اليوم', x.sec.cust), sec('⭐ الرضا', x.sec.sat), sec('🛒 السلات', x.sec.carts), sec('🔁 المتابعات', x.sec.leads)),
        r.report ? h('p', { class: 'small pos' }, `📤 بعت تقرير اليوم الساعة ${timeTx(r.report.at)} ✓`) : r.reportLate ? h('p', { class: 'small neg' }, '📤 لسه ما بعتش تقرير اليوم') : null,
        r.idle ? h('p', { class: 'small neg' }, `⚠️ مابدأش لسه — مفيش ولا تواصل النهارده لحد ${team.startBy || '12:00'}`) : null,
        h('p', { class: 'small' }, `متابعات مفتوحة ${ld.open} · اشترى منهم ${ld.won} بـ ${fmt(ld.rev)} ${curSign()} في 30 يوم`, ld.rate != null ? ` · نسبة الشراء ${ld.rate}%` : '',
          ld.need ? h('b', { class: 'neg' }, ` · ${ld.need} محتاجين إثبات`) : null, ld.flag ? h('b', { class: 'neg' }, ` · ⚠️ ${ld.flag} بيعة عليها ملاحظة`) : null),
        h('p', { class: 'small muted' }, `عملاءه: ${x.all == null ? '—' : fmt(x.all)} · لسه ما اتكلمش ${x.fresh == null ? '—' : fmt(x.fresh)}`),
        h('div', { class: 'chips' }, h('button', { onclick: () => { ui.rRep = r.e; ui.rFrom = ui.rTo = today; draw('report'); } }, '📑 تقريره النهارده')));
    })) : empty('مفيش موظفين في فريق المبيعات.'),
    h('p', { class: 'muted small' }, 'الأرقام من بيانات المبيعات نفسها لحظة ما فتحت الشاشة.'));
}

// ───── الأسبوع والشهر: كارت الأسبوع، التارجت والترتيب، وأداء رسايل الواتساب ─────
export async function weekView({ R, team }) {
  const { F } = R, today = M.ymd(), m0 = today.slice(0, 8) + '01', from = M.addDays(-6) < m0 ? M.addDays(-6) : m0, reps = repsOf(team), g = (col, ...w) => R.list(col, ...w).catch(() => []);
  const [C, K, Ld, Fu, mc, mf] = await Promise.all([R.list('contacts', F.where('day', '>=', from)), g('carts', F.where('outcome', '==', 'won')), g('leads', F.where('status', '==', 'won')),
    g('followups', F.where('status', '==', 'done')), g('carts', F.where('created', '>=', m0)), g('followups', F.where('due', '>=', M.addDays(-60)))]);
  const w = M.weekReport({ reps, contacts: C, cartsWon: K, leadsWon: Ld, fusDone: Fu, days: 7, today });
  const monthC = C.filter(r => r.day >= m0), mo = M.monthRows({ reps, contacts: monthC, carts: mc, fus: mf, targets: team.targets || {} }), tp = M.tplStats(monthC);
  const prog = (v, goal) => goal ? h('div', {}, bar(v, goal), h('small', { class: 'muted' }, `${fmt(v)} من ${fmt(goal)} (${Math.round(100 * v / goal)}%)`)) : h('b', {}, fmt(v));
  const sales = r => { if (!r.salesList.length) return toast('مفيش بيعات مؤكدة له في الأسبوع ده');
    dialog(h('b', {}, `💰 بيعات ${r.name} المؤكدة — آخر 7 أيام`), table(['الطلب', 'العميل', 'القيمة', 'اليوم', 'اتحسبت إزاي'], r.salesList.map(s => h('tr', {}, h('td', {}, '#' + s.order), h('td', {}, s.n), h('td', {}, money(s.value)), h('td', {}, s.day), h('td', { class: 'small' }, s.how))))); };
  return h('div', {},
    h('h3', {}, `الأسبوع ده — من ${w.from} لـ ${w.to}`),
    h('div', { class: 'kpis ads-kpis' }, kpi('طلب جابه الفريق', w.orders), kpi('قيمتها', money(w.value)), kpi('تواصل', w.contacts), kpi('شكاوى', w.complaints, w.complaints ? 'neg' : '')),
    table(['الموظف', 'أيام شغل', 'تواصل', 'طلبات مؤكدة', 'قيمتها', 'رضا', 'شكاوى'], w.reps.map(r => h('tr', {}, h('td', {}, r.name), h('td', {}, `${r.activeDays}/6`), h('td', {}, r.contacts),
      h('td', {}, r.orders ? h('button', { onclick: () => sales(r) }, r.orders) : 0), h('td', {}, money(r.salesValue)),
      h('td', {}, r.satRated ? `${r.satRated} · ${r.satAvg}★` : '—'), h('td', { class: r.complaints ? 'neg' : '' }, r.complaints)))),
    h('p', { class: 'small muted' }, `🛒 السلات اللي رجعت اشترت: ${w.cartsByReps} بعد تواصل الفريق (${fmt(w.cartsByRepsValue)} ${curSign()}) · ${w.cartsAlone} اشترت لوحدها (${fmt(w.cartsAloneValue)} ${curSign()}) — ${w.cartsPct}% جت بعد التواصل`),
    h('h3', {}, 'الشهر ده — التارجت والترتيب'),
    mo.length ? table(['#', 'الموظف', 'التواصل', 'الطلبات', 'المبيعات ' + curSign(), 'نسبة البيع', 'رد السلات', 'رضا العملاء'], mo.map((d, i) => h('tr', {}, h('td', {}, i === 0 && d.rev ? '🥇' : i + 1), h('td', {}, h('b', {}, d.n)),
      h('td', {}, prog(d.c, d.tg.contacts)), h('td', {}, prog(d.o, d.tg.orders)), h('td', {}, prog(d.rev, d.tg.revenue)), h('td', {}, d.conv + '%'), h('td', {}, d.resp ? M.fmtDur(d.resp) : '—'), h('td', {}, d.avg ? d.avg.toFixed(1) + ' ★' : '—')))) : empty('مفيش فريق.'),
    Object.keys(team.targets || {}).length ? null : h('p', { class: 'small muted' }, 'حط التارجت الشهري لكل موظف من تاب «🛠️ إدارة» عشان تظهر نسبة الإنجاز.'),
    h('h3', {}, 'أداء رسايل الواتساب (الشهر ده)'),
    tp.length ? table(['الرسالة', 'اتبعتت', 'جابت طلب', 'النسبة', 'مبيعات ' + curSign()], tp.map((t, i) => h('tr', {}, h('td', {}, (i === 0 && t.s ? '⭐ ' : '') + t.name), h('td', {}, t.n), h('td', {}, t.s), h('td', {}, t.pct + '%'), h('td', {}, fmt(t.v))))) : empty('لسه مفيش بيانات الشهر ده.'));
}

// ───── تقارير التواصل: بفترة وموظف، تنزيل إكسيل، الإثبات، تأكيد البيعة، والإضافة للمكتبة ─────
export async function reportView(env) {
  const { R, team, canWrite } = env, { F } = R, today = M.ymd();
  ui.rFrom ||= today; ui.rTo ||= today;
  const from = h('input', { type: 'date', value: ui.rFrom }), to = h('input', { type: 'date', value: ui.rTo });
  const rep = h('select', {}, h('option', { value: 'all' }, 'الكل'), repsOf(team).map(([e, n]) => h('option', { value: e, selected: ui.rRep === e }, n)));
  const out = h('div', {});
  const proof = async r => {
    const box = h('div', {}, h('p', { class: 'muted' }, 'بيحمّل…'));
    dialog(h('b', {}, r.n || 'عميل'), h('p', { class: 'small muted' }, `${r.repName || ''} · ${M.ST[r.st] || r.st}${r.order ? ' · طلب ' + r.order : ''}`), r.note ? h('p', { style: 'white-space:pre-wrap' }, r.note) : null, box);
    const kids = [];
    try { const pf = String((await R.one('proofs', r.id))?.proof || ''); if (pf.startsWith('data:image/')) kids.push(h('img', { src: pf, alt: 'إثبات التواصل', style: 'max-width:100%;border-radius:10px' })); } catch { /* مفيش صورة */ }
    if (r.hasAudio) try { const au = String((await R.one('proofs', r.id + '_a'))?.proof || ''); if (/^data:(audio|video|application\/ogg)/.test(au)) kids.push(audio(au)); } catch { /* مفيش فويس */ }
    box.replaceChildren(...(kids.length ? kids : [h('p', { class: 'muted' }, 'مفيش صورة.')]));
  };
  const upd = async (r, patch, btn, done) => { btn.disabled = true; try { await F.updateDoc(F.doc(R.db, 'contacts', r.id), patch); Object.assign(r, patch); btn.replaceWith(h('span', { class: 'pill green' }, done)); toast('اتحفظ ✓'); } catch (e) { btn.disabled = false; toast('ما اتحفظش: ' + errTx(e)); } };
  const run = async () => {
    ui.rFrom = from.value || today; ui.rTo = to.value || ui.rFrom; ui.rRep = rep.value;
    out.replaceChildren(h('p', { class: 'muted' }, 'بيحمّل…'));
    try {
      const a = F.Timestamp.fromDate(new Date(ui.rFrom + 'T00:00:00+03:00')), b = F.Timestamp.fromDate(new Date(ui.rTo + 'T23:59:59+03:00'));
      const rows = M.reportRows(await R.list('contacts', F.where('at', '>=', a), F.where('at', '<=', b), F.orderBy('at', 'desc')), ui.rRep), s = M.reportSummary(rows), byRep = Object.entries(s.byRep);
      out.replaceChildren(
        h('div', { class: 'kpis ads-kpis' }, kpi('تواصل', s.total), kpi('طلبات اتقفلت', s.sold), kpi('مهتم', s.interested), kpi('ما ردش', s.noanswer), kpi('غير مهتم', s.notint)),
        byRep.length > 1 ? table(['الموظف', 'تواصل', 'باع'], byRep.map(([k, v]) => h('tr', {}, h('td', {}, k), h('td', {}, v.n), h('td', {}, v.sold)))) : null,
        h('div', { class: 'chips' }, h('button', { class: 'primary', disabled: !rows.length, onclick: () => { const a = h('a', { href: URL.createObjectURL(new Blob([M.reportCsv(rows)], { type: 'text/csv;charset=utf-8' })), download: `تقرير-الفريق-${ui.rFrom}-${ui.rTo}.csv` }); document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500); } }, '⬇️ تنزيل إكسيل (CSV)')),
        rows.length ? table(['الوقت', 'الموظف', 'العميل', 'النتيجة', 'رقم الطلب', 'تقرير المحادثة', 'الإثبات'], rows.slice(0, 500).map(r => h('tr', {},
          h('td', { class: 'small' }, whenTx(M.atMs(r))), h('td', {}, r.repName || repName(team, r.rep)),
          h('td', {}, r.n || 'عميل', h('div', { class: 'small muted', dir: 'ltr' }, '+' + r.p)),
          h('td', {}, M.ST[r.st] || r.st, r.rating ? ' ' + '★'.repeat(r.rating) : '', r.hasAudio ? ' 🎤' : '', r.replaces ? h('small', { class: 'muted' }, ' (اتعدّل)') : null,
            r.star || r.inLib ? h('span', { class: 'pill orange' }, '⭐ مميز') : canWrite && r.st === 'sat' ? h('button', { onclick: e => upd(r, { inLib: true, libHide: false }, e.target, '⭐ مميز') }, '📚 للمكتبة') : null),
          h('td', {}, r.order || '', r.st === 'sold' ? (r.verified ? h('span', { class: 'pill green' }, 'متأكد') : canWrite ? h('button', { onclick: e => upd(r, { verified: true }, e.target, 'متأكد') }, 'أكّد') : h('span', { class: 'pill gray' }, 'بيتراجع')) : null),
          h('td', { class: 'small', style: 'white-space:pre-wrap' }, r.note || '', r.interest ? h('div', { class: 'muted' }, 'مهتم: ' + r.interest) : null, r.objection ? h('div', { class: 'muted' }, 'اعتراض: ' + r.objection) : null),
          h('td', {}, h('button', { onclick: () => proof(r) }, 'عرض'))))) : empty('مفيش تواصل في الفترة دي.'),
        rows.length > 500 ? h('p', { class: 'small muted' }, `ظاهر أول 500 من ${rows.length}. نزّل الإكسيل عشان تشوف الكل.`) : null);
    } catch (e) { out.replaceChildren(h('p', { class: 'err' }, '⚠️ مقدرتش أجيب التقرير: ', errTx(e))); }
  };
  const quick = n => h('button', { onclick: () => { from.value = M.addDays(-n); to.value = today; run(); } }, n ? `آخر ${n} يوم` : 'النهارده');
  run();
  return h('div', {}, h('div', { class: 'chips' }, h('label', {}, 'من ', from), h('label', {}, 'إلى ', to), h('label', {}, 'الموظف ', rep), h('button', { class: 'primary', onclick: run }, 'اعرض'), quick(0), quick(7), quick(30)), out);
}

// ───── اتصال فقط: أرقام مفيهاش واتساب، وسلاتها ورضاها بييجوا هنا للمدير ─────
async function callOnly({ R, team, canWrite }, redraw) {
  const { F } = R, g = (col, ...w) => R.list(col, ...w).catch(() => []);
  const [marked, undos, carts, fus] = await Promise.all([g('contacts', F.where('st', '==', 'nowa')), g('contacts', F.where('st', '==', 'undo')), g('carts', F.where('st', '==', 'nowa')), g('followups', F.where('status', '==', 'call'))]);
  const nowa = M.undone([...marked, ...undos]);
  const owners = {}; await Promise.all([...new Set(nowa.map(c => c.p))].map(async p => { const o = await R.one('owners', p).catch(() => null); if (o) owners[p] = o; }));
  const L = M.callOnlyList({ nowa, carts, fus, owners });
  // الموظف علّمه بالغلط: يرجع لمهام نفس الموظف
  const giveBack = async (x, btn) => {
    if (!await uiConfirm(`ترجّع ${x.n || x.p} لمهام ${x.who || 'الموظف'}؟ هيظهر عنده تاني وهيقدر يبعتله واتساب.`, { ok: 'رجّعه' })) return;
    btn.disabled = true;
    try { for (const c of x.marks) await restoreNowa(R, c, { today: M.ymd(), satExpire: +(team.satExpire || 7), admin: true }); toast('رجع لمهام الموظف ✓'); redraw(); } catch (e) { btn.disabled = false; toast('ما اتحفظش: ' + errTx(e)); } };
  const done = async (x, note, btn) => {
    if (!await uiConfirm(`خلصت مكالمة ${x.n || x.p}؟ هيتشال من القايمة${x.items.length ? '، وسلاته ومتابعاته هتتقفل' : ''}.`, { ok: 'اتصلت' })) return;
    btn.disabled = true; const now = new Date().toISOString(); note = String(note || '').slice(0, 300);
    try { const b = F.writeBatch(R.db); b.set(F.doc(R.db, 'owners', x.p), { callDone: now, callNote: note }, { merge: true });
      for (const i of x.items) i.t === 'cart' ? b.update(F.doc(R.db, 'carts', i.id), { outcome: 'lost', lostWhy: 'called', ln: 'اتصلت الإدارة' + (note ? ' — ' + note : '') }) : b.update(F.doc(R.db, 'followups', i.id), { status: 'done', comment: note || 'اتصال من الإدارة', doneAt: now });
      await b.commit(); toast('اتسجل ✓'); redraw(); } catch (e) { btn.disabled = false; toast('ما اتحفظش: ' + errTx(e)); } };
  return h('div', { class: 'card' }, h('h3', {}, `📞 اتصال فقط — ${L.length}`), h('p', { class: 'small muted' }, 'أرقام الفريق علّمها «مفيهاش واتساب». مابتنزلش للفريق تاني، وسلاتها ورضاها الجديد بييجي هنا.'),
    L.length ? h('ul', { class: 'list' }, L.map(x => { const note = h('input', { placeholder: 'حصل إيه في المكالمة؟ (اختياري)', style: 'flex:1;min-width:0' });
      return h('li', { style: 'display:block' }, h('div', { class: 'member-head' }, h('b', {}, x.n || '—'), h('a', { class: 'btn', href: 'tel:+' + x.p, dir: 'ltr' }, '📞 +' + x.p)),
        x.items.map(i => h('div', { class: 'small' }, i.text)), x.who ? h('div', { class: 'small muted' }, `علّمه ${x.who}${x.at ? ' — ' + String(x.at).slice(0, 10) : ''}`) : null,
        canWrite ? h('div', { class: 'chips', style: 'margin-top:6px' }, note, h('button', { class: 'primary', onclick: e => done(x, note.value, e.target) }, '✓ اتصلت'), x.marks?.length ? h('button', { onclick: e => giveBack(x, e.target) }, '↩️ عنده واتساب، رجّعه') : null) : null); })) : empty('مفيش أرقام مستنية اتصال 👌'));
}

// ───── سجّل طلب لموظف: رقم طلب + موظف، والمزامنة بتكمّل بياناته من سلة وتحسبه بيعة باسمه ─────
async function assign({ R, team, canWrite }, redraw) {
  const { F } = R, L = await R.list('leads', F.where('src', '==', 'admin')).catch(() => []);
  const pend = L.filter(l => l.status === 'pending'), last = L.filter(l => l.status === 'won').sort((a, b) => String(b.lastAt || '').localeCompare(String(a.lastAt || ''))).slice(0, 5);
  const ord = h('input', { inputmode: 'numeric', dir: 'ltr', placeholder: 'رقم الطلب', style: 'flex:1;min-width:130px' }), rep = h('select', { style: 'flex:1;min-width:130px' }, repsOf(team).map(([e, n]) => h('option', { value: e }, n)));
  const note = h('input', { placeholder: 'ملاحظة (اختياري)', style: 'width:100%;margin-top:8px' });
  const go = async e => { const o = String(ord.value || '').replace(/\D/g, ''), em = rep.value, nm = repName(team, em);
    if (!orderOk(o)) return toast('اكتب رقم طلب صحيح');
    e.target.disabled = true;
    try { const ex = await R.list('leads', F.where('order', '==', o)), w = ex.find(l => l.status === 'won' && l.verified);
      if (w && w.rep === em) { toast('الطلب ده متسجل لـ' + nm + ' أصلاً'); return; }
      if (w && !await uiConfirm(`تنقله لـ${nm}؟ الطلب ده متسجل دلوقتي لـ${repName(team, w.rep)}.`, { ok: 'انقله' })) return;
      const b = F.writeBatch(R.db);
      if (w) for (const l of ex.filter(l => l.status === 'won')) b.update(F.doc(R.db, 'leads', l.id), { status: 'moved', verified: false, check: 'moved', lastNote: 'اتنقل لـ' + nm + ' (قرار الإدارة)' });
      b.set(F.doc(R.db, 'leads', 'adm_' + o), { order: o, rep: em, repName: nm, src: 'admin', status: 'pending', check: 'pending', verified: false, note: String(note.value || '').slice(0, 200), by: R.email, lastAt: new Date().toISOString(), touches: 0 });
      await b.commit(); toast('اتسجل ✓ — هيتكمّل مع المزامنة الجاية'); redraw();
    } catch (x) { toast('ما اتحفظش: ' + errTx(x)); } finally { e.target.disabled = false; } };
  const cancel = async (l, btn) => { btn.disabled = true; try { await F.deleteDoc(F.doc(R.db, 'leads', l.id)); redraw(); } catch (e) { btn.disabled = false; toast(errTx(e)); } };
  return h('div', { class: 'card' }, h('h3', {}, '➕ سجّل طلب لموظف'), h('p', { class: 'small muted' }, `اكتب رقم الطلب واختار الموظف. السيستم بيجيب بيانات الطلب من ${storeName()} في المزامنة الجاية ويسجّله بيعة باسمه، ورضا العميل بيروح له بعد التوصيل.`),
    canWrite ? h('div', {}, h('div', { class: 'chips' }, ord, rep, h('button', { class: 'primary', onclick: go }, 'سجّل')), note) : null,
    pend.length ? h('div', { class: 'small', style: 'margin-top:10px' }, h('b', {}, `⏳ مستني بيانات ${storeName()} (${pend.length})`), pend.map(l => h('div', { class: 'member-head' }, h('span', {}, `#${l.order} ← ${l.repName || repName(team, l.rep)}${l.note ? ' — ' + l.note : ''}`), canWrite ? h('button', { onclick: e => cancel(l, e.target) }, 'إلغاء') : null))) : null,
    last.length ? h('div', { class: 'small', style: 'margin-top:10px' }, h('b', {}, '✓ آخر اللي اتسجل'), last.map(l => h('div', {}, `#${l.order} ${l.n || ''} — ${fmt(l.value)} ${curSign()} ← ${l.repName || repName(team, l.rep)}`))) : null);
}

// ───── إعدادات الفريق: التارجت، العدد اليومي، آخر الدوام، مهلة السلة، تنبيه الفريق، وقوالب الواتساب ─────
function settings({ R, team, canWrite }, redraw) {
  const { F } = R, reps = repsOf(team), num = (v, min, max) => h('input', { type: 'number', min, max, value: v, style: 'width:110px' });
  const tg = Object.fromEntries(reps.map(([e]) => { const t = (team.targets || {})[e] || {}; return [e, [num(t.contacts || '', 0), num(t.orders || '', 0), num(t.revenue || '', 0)]]; }));
  const quota = num(+team.quota || 30, 5, 200), sla = num(+team.cartSla || 2, 1, 48), end = h('input', { type: 'time', value: team.shiftEnd || '17:00' });
  const notice = h('textarea', { rows: 6, style: 'width:100%' }, team.notice?.text || ''), tpl = h('textarea', { rows: 10, style: 'width:100%' }, M.tplText(team.tpl?.length ? team.tpl : DEF_TPL));
  const save = async e => {
    const targets = {}; for (const [em, [c, o, r]] of Object.entries(tg)) if (+c.value || +o.value || +r.value) targets[em] = { contacts: +c.value || 0, orders: +o.value || 0, revenue: +r.value || 0 };
    if (!M.parseTpl(tpl.value).length) return toast('لازم رسالة واتساب واحدة على الأقل (أول سطر اسمها وتحته نصها)');
    const patch = M.settingsPatch(team, { notice: notice.value, targets, quota: quota.value, shiftEnd: end.value, cartSla: sla.value, tpl: tpl.value });
    e.target.disabled = true;
    try { await F.updateDoc(F.doc(R.db, 'config', 'team'), patch); Object.assign(team, patch); toast('اتحفظ ✓'); redraw(); } catch (x) { toast('ما اتحفظش: ' + errTx(x)); } finally { e.target.disabled = false; }
  };
  const lock = el => { if (!canWrite) el.querySelectorAll('input,textarea,select').forEach(x => { x.disabled = true; }); return el; };
  return lock(h('div', { class: 'card' }, h('h3', {}, '⚙️ إعدادات الفريق'), h('p', { class: 'small muted' }, 'الفريق نفسه وأدواره من «الإدارة ← الفريق» في المنصة. الأرقام دي بتتطبق على كل الموظفين.'),
    h('b', {}, 'التارجت الشهري'),
    reps.length ? table(['الموظف', 'عدد التواصل', 'عدد الطلبات', 'المبيعات ' + curSign()], reps.map(([e, n]) => h('tr', {}, h('td', {}, n), tg[e].map(i => h('td', {}, i))))) : empty('مفيش موظفين.'),
    h('div', { class: 'chips', style: 'margin-top:10px' }, h('label', {}, 'عدد العملاء القدام لكل موظف في اليوم ', quota), h('label', {}, 'آخر الدوام ', end), h('label', {}, 'السلة لازم يتكلم فيها خلال (ساعات) ', sla)),
    h('label', { class: 'small', style: 'display:block;margin-top:10px' }, 'تنبيه للفريق — بيظهر لكل الموظفين أول ما يفتحوا ولازم يدوسوا «فهمت». كل سطر نقطة. سيبه فاضي لو مش عايز تنبيه', notice),
    h('label', { class: 'small', style: 'display:block;margin-top:10px' }, 'رسايل الواتساب — كل رسالة فقرة، أول سطر اسمها. المتغيرات: {الاسم} {المنتج} {الموظف}', tpl),
    canWrite ? h('button', { class: 'primary', style: 'margin-top:10px', onclick: save }, 'حفظ') : h('p', { class: 'small muted' }, 'قراية بس: التعديل لمدير القسم.')));
}

// تاب «إدارة»: سجّل طلب + اتصال فقط + الإعدادات
export async function manageView(env) {
  const box = h('div', { class: 'grid' }), redraw = async () => { const [a, c] = await Promise.all([assign(env, redraw), callOnly(env, redraw)]); const s = settings(env, redraw); const r = rulesCard(env.team); for (const x of [a, c, s, r]) x.style.gridColumn = '1 / -1'; box.replaceChildren(a, c, s, r); };
  await redraw();
  return box;
}

// ───── المكتبة: آراء العملاء الحلوة (نص وسكرين وفويس) للتسويق ─────
export async function libView(env) {
  const { R, team, draw, canWrite } = env, { F } = R;
  const L = (await R.list('contacts', F.where('st', '==', 'sat'))).filter(M.libPick).sort((a, b) => M.atMs(b) - M.atMs(a)), list = L.filter(M.LIB_FILTERS[ui.lib][1]);
  const set = async (c, patch, btn, undo) => { btn.disabled = true; try { await F.updateDoc(F.doc(R.db, 'contacts', c.id), patch); draw(); if (undo) undoToast('اتشال من المكتبة', async () => { await F.updateDoc(F.doc(R.db, 'contacts', c.id), undo); draw(); }); } catch (e) { btn.disabled = false; toast('ما اتحفظش: ' + errTx(e)); } };
  const media = async (c, id, box, btn) => { btn.disabled = true;
    try { const d = String((await R.one('proofs', id))?.proof || '');
      if (d.startsWith('data:image/')) box.append(h('img', { src: d, alt: 'سكرين الرأي', style: 'max-width:100%;border-radius:10px;margin-top:6px' }));
      else if (/^data:(audio|video|application\/ogg)/.test(d)) { const dl = h('a', { class: 'small', download: 'رأي-عميل-' + c.id + '.' + ((d.match(/^data:[^/]+\/([a-z0-9]+)/) || [])[1] || 'ogg') }, '⬇️ تنزيل الفويس'); dl.href = d; box.append(audio(d), dl); }
      else { btn.disabled = false; toast('مش موجود'); } } catch (e) { btn.disabled = false; toast('مقدرتش أحمّله'); } };
  return h('div', {},
    h('p', { class: 'small muted' }, 'الكلام الحلو اللي العملاء قالوه في متابعة الرضا. أي تقييم 4 أو 5 نجوم، أو فويس، أو «تقييم مميز» من الموظفين بيدخل هنا لوحده. تنفع للتسويق بعد إذن العميل.'),
    /^[\w-]{10,}$/.test(team.libFolder || '') ? h('p', {}, h('a', { href: 'https://drive.google.com/drive/folders/' + team.libFolder, target: '_blank', rel: 'noopener' }, '📁 فولدر المكتبة على الدرايف')) : null,
    h('div', { class: 'kpis ads-kpis' }, kpi('رأي', L.length), kpi('فويس', L.filter(c => c.hasAudio).length), kpi('مميز', L.filter(c => c.star || c.inLib).length), kpi('اتنشر', L.filter(c => c.published).length)),
    h('div', { class: 'chips' }, Object.entries(M.LIB_FILTERS).map(([k, [t, f]]) => h('button', { class: ui.lib === k ? 'on primary' : '', onclick: () => { ui.lib = k; draw(); } }, `${t} (${L.filter(f).length})`))),
    list.length ? h('div', { class: 'grid' }, list.slice(0, 150).map(c => { const box = h('div', {});
      return h('div', { class: 'card' },
        h('div', { class: 'member-head' }, h('b', {}, String(c.n || '').split(' ')[0] || 'عميل', c.c ? h('small', { class: 'muted' }, ' — ' + c.c) : null), h('span', { style: 'color:#b8862f' }, '★'.repeat(c.rating || 0))),
        h('p', { class: 'small muted' }, `${c.repName || ''} · ${whenTx(M.atMs(c)).split(/[,،]/)[0]}${c.satOrder ? ' · طلب ' + c.satOrder : ''} `, c.star || c.inLib ? h('span', { class: 'pill orange' }, '⭐ مميز') : null, c.published ? h('span', { class: 'pill green' }, '✓ اتنشر') : null),
        c.note ? h('p', { style: 'line-height:1.9' }, `«${c.note}»`) : null, box,
        h('div', { class: 'chips' },
          c.note ? h('button', { onclick: () => navigator.clipboard.writeText(c.note).then(() => toast('اتنسخ ✓'), () => uiCopy('انسخ', c.note)) }, 'نسخ الكلام') : null,
          h('button', { onclick: e => media(c, c.id, box, e.target) }, '🖼 السكرين'),
          c.hasAudio ? h('button', { onclick: e => media(c, c.id + '_a', box, e.target) }, '🎤 اسمع الفويس') : null,
          /^https:\/\//.test(c.driveLink || '') ? h('a', { class: 'btn', href: c.driveLink, target: '_blank', rel: 'noopener' }, '📁 على الدرايف') : null,
          canWrite ? h('button', { onclick: e => set(c, { published: !c.published }, e.target) }, c.published ? 'رجّعها مش منشورة' : '✓ اتنشر') : null,
          canWrite ? h('button', { onclick: e => set(c, { libHide: true }, e.target, { libHide: false }) }, 'شيل من المكتبة') : null)); })) : empty('مفيش آراء هنا لسه.'),
    list.length > 150 ? h('p', { class: 'small muted' }, `ظاهر أول 150 من ${list.length}.`) : null);
}
