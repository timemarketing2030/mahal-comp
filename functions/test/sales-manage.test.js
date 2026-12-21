import test from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../../src/modules/sales/manage-model.js';

const A = 'a@x.test', B = 'b@x.test', reps = [[A, 'موظف أ'], [B, 'موظف ب']], today = '2027-01-10';

test('مدير المبيعات: تقدم الأقسام الأربعة لموظف بنفس قواعد شاشته', () => {
  const s = M.sectionProgress({ today, cartMin: 100, satCap: 2,
    plan: { ids: ['1', '2', '3'], done: ['1'] },
    carts: [{ id: 'k1', total: 150 }, { id: 'k2', total: 50 }, { id: 'k3', st: 'talked', next: '2027-01-09' }, { id: 'k4', st: 'talked', lc: today }],
    fus: [{ id: 'f1', status: 'open', due: '2027-01-08' }, { id: 'f2', status: 'open', due: today }, { id: 'f3', status: 'open', due: '2027-01-05' }, { id: 'f4', status: 'done', doneAt: today + 'T09:00:00Z' }],
    leads: [{ id: 'l1', status: 'open', until: '2027-01-12', lastAt: today + 'T08:00:00Z' }, { id: 'l2', status: 'open', until: '2027-01-11' }, { id: 'l3', status: 'open', until: '2027-01-01' }],
    rows: [{ lead: 'l2' }] });
  assert.deepEqual(s.cust, [1, 3]);
  assert.deepEqual(s.carts, [1, 3]); // k1 (فوق الحد) + k3 (معاد متابعته جه) + k4 اتكلمت النهارده؛ k2 تحت الحد
  assert.deepEqual(s.sat, [1, 2]);   // اتعمل واحد، والحد اليومي 2 فالمطلوب واحد كمان بس
  assert.deepEqual(s.leads, [2, 2]); // l3 خلصت مدته
});

test('مدير المبيعات: سطر النهارده (مافتحش، ما بعتش تقرير، مابدأش، تقرير اليوم)', () => {
  const at = h => new Date(`2027-01-10T${h}:00+03:00`);
  const r = M.dayRows({ reps, startBy: '12:00', shiftEnd: '17:00', now: at('17:30'),
    plans: [{ rep: A, byRep: true, ids: ['1', '2'], done: ['1'], openedAt: 'x', notif: 'granted' }, { rep: B, byRep: true, ids: ['9'] }, { rep: B, ids: ['7'] }],
    contacts: [{ rep: A, st: 'sold' }, { rep: A, st: 'talked', cart: 'k' }, { rep: A, st: 'sat', followup: 'f' }],
    sends: [{ rep: A, logged: true }, { rep: A }], dayreports: [{ rep: A, at: '2027-01-10T14:00:00Z' }] });
  assert.deepEqual([r[0].dn, r[0].tot, r[0].opened, r[0].notif, r[0].sends, r[0].unlogged, r[0].logged, r[0].cart, r[0].sat, r[0].sold], [1, 2, true, true, 2, 1, 3, 1, 1, 1]);
  assert.ok(r[0].report); assert.equal(r[0].reportLate, false); assert.equal(r[0].idle, false);
  assert.deepEqual([r[1].tot, r[1].opened, r[1].notif, r[1].idle, r[1].reportLate], [1, false, false, true, true]);
  assert.equal(M.dayRows({ reps, now: at('10:00') })[1].idle, false); // قبل معاد البداية مفيش إنذار
});

test('مدير المبيعات: البيعات المؤكدة من غير تكرار نفس الطلب', () => {
  const d = { contacts: [{ rep: A, st: 'sold', verified: true, order: 100, value: 200, day: '2027-01-09' }, { rep: A, st: 'sold', order: 101, value: 50, day: '2027-01-09' }, { rep: A, st: 'sold', verified: true, order: 90, value: 70, day: '2026-12-01' }],
    carts: [{ rep: A, outcome: 'won', wonCheck: 'rep', wonBy: A, wonOrder: 100, wonValue: 200, wonAt: '2027-01-09T10:00:00Z' }, { rep: A, outcome: 'won', wonCheck: 'rep', wonBy: A, wonOrder: 102, wonValue: 300, wonAt: '2027-01-08T10:00:00Z' }, { rep: A, outcome: 'won', wonCheck: 'self', wonBy: A, wonOrder: 103, wonValue: 999, wonAt: '2027-01-08' }],
    leads: [{ rep: A, status: 'won', order: 104, value: 80, wonAt: '2027-01-07', src: 'admin' }, { rep: B, status: 'won', order: 105, value: 10, wonAt: '2027-01-07' }] };
  const s = M.salesFrom(d, A, '2027-01-04', today);
  assert.deepEqual(s.list.map(x => x.order).sort(), ['100', '102', '104']);
  assert.equal(s.value, 580); assert.match(s.list.find(x => x.order === '104').how, /الإدارة/);
});

test('مدير المبيعات: كارت الأسبوع', () => {
  const w = M.weekReport({ reps, today, days: 7,
    contacts: [{ rep: A, day: '2027-01-09', st: 'sold', verified: true, order: 1, value: 100 }, { rep: A, day: '2027-01-08', st: 'talked' }, { rep: A, day: '2027-01-01', st: 'talked' }, { rep: B, day: today, st: 'noanswer' }],
    cartsWon: [{ rep: B, outcome: 'won', wonCheck: 'rep', wonBy: B, wonOrder: 2, wonValue: 250, wonAt: '2027-01-06' }, { outcome: 'won', wonCheck: 'self', wonValue: 400, wonAt: '2027-01-05' }, { outcome: 'won', wonCheck: 'rep', wonValue: 1, wonAt: '2026-12-01' }],
    fusDone: [{ rep: A, doneAt: '2027-01-09T10:00:00Z', rating: 5 }, { rep: A, doneAt: '2027-01-09T11:00:00Z', rating: 2, complaint: true }] });
  assert.equal(w.from, '2027-01-04');
  assert.deepEqual([w.reps[0].activeDays, w.reps[0].contacts, w.reps[0].orders, w.reps[0].salesValue, w.reps[0].satRated, w.reps[0].satAvg, w.reps[0].complaints], [2, 2, 1, 100, 2, 3.5, 1]);
  assert.deepEqual([w.reps[1].orders, w.reps[1].salesValue], [1, 250]);
  assert.deepEqual([w.orders, w.value, w.contacts, w.complaints, w.cartsWon, w.cartsByReps, w.cartsAlone, w.cartsAloneValue, w.cartsPct], [2, 350, 3, 1, 2, 1, 1, 400, 50]);
});

test('مدير المبيعات: الشهر بالتارجت والترتيب، وأداء الرسايل', () => {
  const contacts = [{ rep: A, st: 'sold', value: 100, tpl: 'ترحيب' }, { rep: A, st: 'talked', tpl: 'ترحيب' }, { rep: A, st: 'sat' }, { rep: B, st: 'sold', value: 500, tpl: 'عرض' }];
  const m = M.monthRows({ reps, contacts, targets: { [A]: { contacts: 10 } },
    carts: [{ rep: A, created: '2027-01-01T10:00:00Z', firstContact: '2027-01-01T11:00:00Z' }], fus: [{ rep: A, status: 'done', rating: 4 }] });
  assert.deepEqual(m.map(x => x.n), ['موظف ب', 'موظف أ']);
  assert.deepEqual([m[1].c, m[1].o, m[1].conv, m[1].resp, m[1].avg, m[1].tg.contacts], [2, 1, 50, 36e5, 4, 10]);
  assert.deepEqual(M.tplStats(contacts).map(t => [t.name, t.n, t.s, t.pct]), [['عرض', 1, 1, 100], ['ترحيب', 2, 1, 50]]);
  assert.equal(M.fmtDur(36e5), '1 ساعة');
});

test('مدير المبيعات: متابعات الموظف ونسبة الشراء في 30 يوم', () => {
  const t = M.leadStats([{ status: 'open' }, { status: 'needproof' }, { status: 'won', wonAt: '2027-01-02', value: 300, check: 'late' }, { status: 'won', wonAt: '2026-11-01', value: 900 }, { status: 'lost', closedAt: '2027-01-03' }, { status: 'closed', closedAt: '2026-10-01' }], today);
  assert.deepEqual([t.open, t.need, t.won, t.rev, t.lost, t.flag, t.rate], [1, 1, 1, 300, 1, 1, 50]);
  assert.equal(M.leadStats([], today).rate, null);
});

test('مدير المبيعات: تقرير التواصل (السطر المتعدّل، الفلتر، الملخص، الإكسيل)', () => {
  const at = s => ({ toMillis: () => Date.parse(s), toDate: () => new Date(s) });
  const rows = [{ id: '1', rep: A, repName: 'أ', st: 'noanswer', at: at('2027-01-10T08:00:00Z') }, { id: '2', rep: A, repName: 'أ', st: 'sold', replaces: '1', order: 55, verified: true, n: 'عميل "مهم"', p: '9665', note: 'سطر\nتاني', at: at('2027-01-10T09:00:00Z') }, { id: '3', rep: B, repName: 'ب', st: 'dnc', at: at('2027-01-10T10:00:00Z') }];
  const all = M.reportRows(rows);
  assert.deepEqual(all.map(r => r.id), ['3', '2']);
  assert.deepEqual(M.reportRows(rows, A).map(r => r.id), ['2']);
  const s = M.reportSummary(all);
  assert.deepEqual([s.total, s.sold, s.notint, s.byRep['أ'].sold, s.byRep['ب'].n], [2, 1, 1, 1, 1]);
  const csv = M.reportCsv(M.reportRows(rows, A));
  assert.ok(csv.startsWith('\ufeff"التاريخ"')); assert.match(csv, /"عميل ""مهم"""/); assert.match(csv, /"سطر تاني"/); assert.match(csv, /"\+9665"/); assert.match(csv, /"نعم"/);
});

test('مدير المبيعات: اتصال فقط (اللي اتصلنا بيه بيتشال إلا لو ليه سلة أو رضا جديد)', () => {
  const L = M.callOnlyList({ nowa: [{ p: '1', n: 'أول', repName: 'أ', when: '2027-01-05' }, { p: '1', n: 'أول', repName: 'ب', when: '2027-01-07' }, { p: '2', n: 'تاني', when: '2027-01-02' }, { p: '3', n: 'تالت', when: '2027-01-02' }],
    carts: [{ id: 'k', p: '3', n: 'تالت', outcome: 'open', total: 120, items: [{ n: 'منتج' }] }, { id: 'k2', p: '2', outcome: 'won' }], fus: [{ id: 'f', p: '4', n: 'رابع', order: 77 }],
    owners: { 2: { callDone: '2027-01-03' }, 3: { callDone: '2027-01-03' }, 1: { callDone: '2027-01-06' } } });
  assert.deepEqual(L.map(x => x.p).sort(), ['1', '3', '4']);
  assert.equal(L.find(x => x.p === '1').who, 'ب');
  assert.match(L.find(x => x.p === '3').items[0].text, /120/); assert.equal(L.find(x => x.p === '4').items[0].t, 'sat');
});

test('مدير المبيعات: المكتبة والإعدادات', () => {
  assert.equal(M.libPick({ st: 'sat', rating: 5 }), true); assert.equal(M.libPick({ st: 'sat', rating: 3 }), false);
  assert.equal(M.libPick({ st: 'sat', rating: 3, hasAudio: true }), true); assert.equal(M.libPick({ st: 'sat', star: true, libHide: true }), false); assert.equal(M.libPick({ st: 'sold', rating: 5 }), false);
  const tpl = [{ n: 'ترحيب', t: 'هلا {الاسم}\nكيف الحال' }, { n: 'عرض', t: 'عندنا عرض' }];
  assert.deepEqual(M.parseTpl(M.tplText(tpl)), tpl);
  const team = { notice: { text: 'قديم', v: 5 } };
  const same = M.settingsPatch(team, { notice: 'قديم', targets: {}, quota: 2, shiftEnd: '', cartSla: 0, tpl: '' }, 9);
  assert.deepEqual(same, { notice: { text: 'قديم', v: 5 }, targets: {}, quota: 5, shiftEnd: '17:00', cartSla: 2 }); // التنبيه اللي مااتغيرش مايرجعش يظهر للفريق، والقوالب الفاضية ماتمسحش الموجود
  const ch = M.settingsPatch(team, { notice: 'جديد', targets: { [A]: { contacts: 1, orders: 2, revenue: 3 } }, quota: 12, shiftEnd: '18:00', cartSla: 3, tpl: M.tplText(tpl) }, 9);
  assert.deepEqual(ch.notice, { text: 'جديد', v: 9 }); assert.equal(ch.tpl.length, 2); assert.equal(ch.quota, 12);
  assert.equal(M.settingsPatch(team, { notice: ' ' }, 9).notice, null);
});
