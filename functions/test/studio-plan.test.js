import test from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../../src/modules/content/plan-model.js';

const row = (o = {}) => ({ ...M.blank(), ...o });

test('الخطة الشهرية: الجمعة والتاريخ برّه الشهر والسطر من غير نوع بيوقفوا الإرسال', () => {
  const ok = row({ date: '2027-01-02', type: 'بوست', design: 'فكرة', caption: 'كابشن' });
  assert.equal(M.sendError([ok], '2027-01'), '');
  assert.match(M.sendError([], '2027-01'), /فاضية/);
  assert.match(M.sendError([row({ date: '2027-01-01', type: 'بوست', design: 'x' })], '2027-01'), /سطر 1/); // 1 يناير 2027 جمعة
  assert.match(M.sendError([ok, row({ date: '2027-02-03', type: 'ريل', design: 'x' })], '2027-01'), /سطر 2/);
  assert.match(M.sendError([ok, row({ design: 'من غير نوع' })], '2027-01'), /النوع في سطر 2/);
  assert.equal(M.sendError([ok, row({ type: 'ستوري', design: 'ستوري من غير تاريخ' })], '2027-01'), '');
  assert.match(M.sendError([row({ date: '2027-01-04', type: 'بوست', product: 'منتج بس' })], '2027-01'), /الفكرة أو الكابشن/);
});

test('الخطة الشهرية: شكل الرفع زي الاستوديو، والخانات اللي مش بتاعة النوع بتتشال', () => {
  const up = M.toUpload([row({ date: '2027-01-02', type: 'ستوري', design: 'فكرة', tov: 'كلام', caption: 'الاختيارات: أ / ب', subtitle: 'مش للستوري', ref: 'https://x', shoot: 'تصوير' }), row({ notes: 'فاضي' })]);
  assert.equal(up.length, 1);
  assert.equal(up[0].idea, 'فكرة'); assert.equal(up[0].caption, 'الاختيارات: أ / ب'); assert.equal(up[0].shoot, 'تصوير');
  assert.match(up[0].script, /الكلام على التصميم \(Tov\):\nكلام/); assert.match(up[0].script, /المرجع: https:\/\/x/); assert.doesNotMatch(up[0].script, /عنوان الريل/);
  assert.equal(M.toUpload([row({ type: 'ريل', tov: '\nأول سطر\nتاني' })])[0].idea, 'أول سطر');
});

test('الخطة الشهرية: التنبيهات والتوزيع والحالة', () => {
  const rows = [row({ date: '2027-01-02', type: 'بوست', product: 'عود أ', design: 'a' }), row({ date: '2027-01-02', type: 'ريل', product: 'عود  أ', design: 'b' }), row({ date: '2027-01-02', type: 'بوست', design: 'c' }), row({ type: 'بوست', design: 'd' })];
  const h0 = M.hints(rows, 0, '2027-01', '2026-12-21').map(x => x[1]).join('|');
  assert.match(h0, /3 منشورات في نفس اليوم/); assert.match(h0, /متكرر في نفس الشهر \(سطر 2\)/);
  assert.deepEqual(M.hints(rows, 3, '2027-01').map(x => x[0]), ['bad']);
  assert.deepEqual(M.counts(rows), { 'بوست': 3, 'ريل': 1, 'ستوري': 0, 'كاروسيل': 0 });
  const sp = [row({ type: 'بوست' }), row({ type: 'ستوري' }), row({ type: 'ريل' }), row({ type: 'بوست' })];
  assert.equal(M.spread(sp, '2027-01'), 3);
  assert.equal(sp[1].date, ''); assert.ok(sp[0].date < sp[2].date && sp[2].date < sp[3].date);
  assert.ok(sp.filter(r => r.date).every(r => r.date.startsWith('2027-01') && !M.isFriday(r.date)));
  assert.equal(M.batchOf('2027-01-10'), 1); assert.equal(M.batchOf('2027-01-11'), 2); assert.equal(M.batchOf('2027-01-21'), 3);
  assert.equal(M.addMonth('2026-12', 1), '2027-01'); assert.equal(M.addMonth('2027-01', -2), '2026-11');
  const ideas = [{ id: 'M2701-01', plan: '2027-01', stage: 'plan_review' }, { id: 'M2612-01', plan: '2026-12', stage: 'shoot' }, { id: 'F001', plan: '', stage: 'new' }];
  assert.equal(M.planState(ideas, '2027-01').state, 'plan_review'); assert.equal(M.planState(ideas, '2026-12').state, 'live'); assert.equal(M.planState(ideas, '2027-02').state, 'none');
});

test('الخطة الشهرية: قراية شيت المسودات (أول صف عناوين) وتحويل قطع الخطة لسطور', () => {
  const docs = [{ o: 5, v: ['2027-01', 2, '2027-01-05', 'ريل', 'منتج', 'فكرة٢', '', '', '', '', 'تصوير', '', '', 't', 'u'] }, { o: 1, v: ['month', 'n', ...M.PL_F, 'idea_id', 'at', 'by'] },
    { o: 3, v: ['2027-01', 1, '2027-01-04', 'بوست', '', 'فكرة١', '', '', '', '', 'تصميم', '', '', 't', 'u'] }, { o: 4, v: ['2026-12', 1, '', 'بوست', '', 'قديم', '', '', '', '', '', '', '', '', ''] }];
  const d = M.sheetRows(docs, '2027-01');
  assert.deepEqual(d.map(r => r.design), ['فكرة١', 'فكرة٢']);
  assert.equal(M.draftRows(d)[1].shoot, 'تصوير'); assert.equal(M.sheetRows(docs).length, 3);
  const r = M.itemsAsRows([{ id: 'M2701-02', publish_date: '2027-01-05T00:00', content_type: 'ريل', final_idea: 'من القطعة', needs_shoot: 'لا', caption: 'ك' }], d);
  assert.equal(r[0].design, 'فكرة٢'); assert.equal(r[0].shoot, 'تصميم'); assert.equal(r[0].date, '2027-01-05');
});

test('الكامبينات: التقدّم من القطع (المرفوضة برّه الحساب) والترتيب', () => {
  const ps = [{ stage: 'camp_done' }, { stage: 'camp_hold' }, { stage: 'brief', deadlines: { brief: '2026-12-01' } }, { stage: 'edit', deadlines: { edit: '2026-12-30' } }, { stage: 'rejected' }];
  assert.deepEqual(M.campProgress(ps, '2026-12-21'), { total: 4, done: 1, held: 1, working: 2, late: 1, pct: 25 });
  assert.equal(M.campProgress([], '2026-12-21').pct, 0);
  const c = M.sortCamps([{ id: 'a', status: 'done', created_at: '1' }, { id: 'b', status: 'active', due: '2027-02-01' }, { id: 'c', status: 'active', due: '2027-01-01' }, { id: 'd', status: 'done', created_at: '2' }]);
  assert.deepEqual(c.map(x => x.id), ['c', 'b', 'd', 'a']);
});

test('تقييم الفريق الشهري: التسليم في الميعاد، الإرجاع، النجوم، الأفكار، سرعة الرد', () => {
  const stages = { brief: ['البريف والسيناريو', 'writer'], review: ['مراجعة واعتماد السيناريو', 'reviewer'], edit: ['التصميم والمونتاج', 'designer'], new: ['فكرة جديدة', 'approver'] };
  const team = [{ email: 'w@x', name: 'كاتب', roles: ['writer'] }, { email: 'r@x', name: 'مراجع', roles: ['reviewer'] }, { email: 'd@x', name: 'مصمم', roles: ['designer'] }];
  const ideas = [{ id: 'F1', stage: 'edit', created_by_email: 'W@x', created_at: '2026-12-02T08:00:00Z', deadlines: { brief: '2026-12-05', review: '2026-12-06' },
    log: JSON.stringify([{ by: 'كاتب', at: '2026-12-05T20:00:00Z', text: 'البريف والسيناريو ← مراجعة واعتماد السيناريو' }, { by: 'مراجع', at: '2026-12-08T09:00:00Z', text: 'رجّعها لـ البريف والسيناريو — ناقص' },
      { by: 'كاتب', at: '2026-12-09T09:00:00Z', text: 'البريف والسيناريو ← مراجعة واعتماد السيناريو' }, { by: 'مراجع', at: '2026-11-30T09:00:00Z', text: 'مراجعة واعتماد السيناريو ← التصميم والمونتاج' }]) },
    { id: 'F2', stage: 'rejected', created_by_email: 'w@x', created_at: '2026-12-10T08:00:00Z', log: '' }];
  const chat = [{ room: 'a', by: 'r@x', at: '2026-12-03T10:00:00Z', mentions: ['w@x'] }, { room: 'a', by: 'w@x', at: '2026-12-03T10:30:00Z', mentions: [] }, { room: 'a', by: 'x', at: '2026-12-04T10:00:00Z', mentions: ['d@x'] }];
  const r = M.scoreMonth(ideas, team, chat, { F1: { stars: 4, at: '2026-12-20T00:00:00Z' } }, ...M.monthRange('2026-12'), stages);
  const w = r.find(x => x.email === 'w@x'), rv = r.find(x => x.email === 'r@x'), d = r.find(x => x.email === 'd@x');
  assert.equal(w.done, 2); assert.equal(w.onTime, 1); assert.equal(w.onTimePct, 50); assert.equal(w.returned, 1); assert.equal(w.ideas, 2); assert.equal(w.ideasOk, 1);
  assert.equal(w.avgStars, 4); assert.equal(w.replyMin, 30); assert.equal(M.fmtMin(w.replyMin), '30 دقيقة');
  assert.equal(rv.done, 0); assert.equal(rv.avgStars, 4); // سلّم الشهر اللي فات بس اشتغل على القطعة
  assert.equal(d.ment, 1); assert.equal(d.replied, 0);
  assert.deepEqual(M.monthRange('2026-12'), ['2026-12-01', '2027-01-01']);
});

test('جدول النشر الجاي ومكتبة الميديا', () => {
  const ideas = [{ id: 'A', publish_date: '2026-12-21', stage: 'ready' }, { id: 'B', publish_date: '2026-12-27', stage: 'rejected' }, { id: 'C', publish_date: '2026-12-28', stage: 'edit', campaign: 'C1' }, { id: 'D', publish_date: '2026-12-29', stage: 'edit' }];
  const w = M.weeksAhead(ideas, '2026-12-21', 2); // 21-12-2026 يوم اتنين، الأسبوع بيبدأ الأحد 20
  assert.deepEqual(w.map(x => [x.from, x.to, x.n]), [['2026-12-20', '2026-12-26', 1], ['2026-12-27', '2027-01-02', 1]]);
  const m = M.mediaItems([{ id: 'L1', file_id: 'f1', name: 'a.mp4', mime: 'video/mp4', size: '2097152', sub: 'raw', idea_id: 'A', at: '2026-12-02' }],
    [{ id: 'A', final_idea: 'فكرة', stage: 'ready', product: 'منتج', publish_date: '2026-12-21', assets: JSON.stringify([{ id: 'f1', name: 'a.mp4' }, { id: 'f2', name: 'b.png', mime: 'image/png', sub: 'final', at: '2026-12-05', by: 'مصمم' }]) }, { id: 'Z', assets: 'خربان' }]);
  assert.equal(m.length, 2); assert.equal(m[0].file_id, 'f2'); assert.equal(m[0].kind, 'image'); assert.equal(m[0].month, '2026-12'); assert.equal(m[0].product, 'منتج');
  assert.equal(m[1].kind, 'video'); assert.equal(m[1].title, 'فكرة'); assert.equal(M.fmtSize(m[1].size), '2.0 ميجا');
});

test('توزيع شغل الشهر لوحده: يوم بوست ويوم فيديو، المواسم، الجمعة، الستوري اليومي', async () => {
  const { brandSeasons, seasonEvents, seasonsAt } = await import('../../src/core/seasons.js');
  const ev = seasonEvents(brandSeasons({}), '2027-01');
  assert.ok(ev.some(e => e.type === 'start' && e.date === '2027-01-07')); assert.ok(ev.some(e => e.type === 'lead' && e.season.id === 'ramadan27' && e.date === '2027-01-25'));
  const rows = [{ ...M.blank(), date: '2027-01-03', type: 'كاروسيل', design: 'موجود' }];
  const n = M.autoPlan(rows, '2027-01', { events: ev });
  const dated = rows.filter(r => r.date);
  assert.equal(dated.length, 26); assert.equal(n, 26); // 31 يوم − 5 جمعة = 26 (واحد موجود + 25 جديد) + ستوري يومي
  assert.ok(dated.every(r => !M.isFriday(r.date))); assert.equal(rows.filter(r => r.date === '2027-01-03').length, 1);
  assert.deepEqual(dated.slice(0, 4).map(r => r.type), ['بوست', 'كاروسيل', 'بوست', 'ريل']); // 2 بوست، 3 الموجود (مكان فيديو)، 4 بوست، 5 ريل
  const s = rows.find(r => r.date === '2027-01-07'); assert.equal(s.tag, 'season'); assert.match(s.design, /بداية موسم/);
  assert.equal(rows.find(r => r.date === '2027-01-25').tag, 'lead');
  const st = rows.filter(r => r.type === 'ستوري'); assert.equal(st.length, 1); assert.equal(st[0].tag, 'daily'); assert.equal(st[0].date, '');
  assert.equal(M.autoPlan(rows, '2027-01', { events: ev }), 0); // مرة تانية مابتكررش
  assert.equal(M.sendError(rows.map(r => ({ ...r, design: r.design || 'فكرة' })), '2027-01'), '');
  const fr = []; M.autoPlan(fr, '2027-01', { friday: true, dailyStory: false });
  assert.equal(fr.length, 31); assert.equal(fr.find(r => r.date === '2027-01-01').tag, 'friday'); assert.equal(M.sendError(fr.map(r => ({ ...r, design: r.design || 'فكرة' })), '2027-01', { friday: true }), '');
  assert.match(M.sendError(fr, '2027-01'), /جمعة/);
  assert.equal(M.weekday('2027-01-01'), 'الجمعة');
  const own = brandSeasons({ seasons: [{ id: 'winter26', off: true }, { n: 'افتتاح فرع', s: '2027-01-10' }] });
  assert.ok(!own.some(x => x.id === 'winter26')); assert.ok(seasonEvents(own, '2027-01').some(e => e.season.n === 'افتتاح فرع' && e.type === 'start'));
  assert.equal(seasonsAt(brandSeasons({}), '2027-01-20').find(x => x.id === 'ramadan27').phase, 'lead');
});

test('مواسم الإعلانات: المراحل حسب التاريخ', async () => {
  const { brandSeasons, adSeasons } = await import('../../src/core/seasons.js');
  const all = brandSeasons({}), at = (d, id) => adSeasons(all, d).find(x => x.id === id)?.phase;
  assert.equal(at('2026-11-20', 'ramadan27'), 'soon');
  assert.equal(at('2027-01-10', 'ramadan27'), 'prep');
  assert.equal(at('2027-02-03', 'ramadan27'), 'warm');
  assert.equal(at('2027-02-15', 'ramadan27'), 'peak');
  assert.equal(at('2027-03-08', 'ramadan27'), 'last');
  assert.equal(at('2027-03-12', 'ramadan27'), 'review');
  assert.equal(at('2027-03-20', 'ramadan27'), undefined);
  assert.equal(at('2027-02-22', 'founding27'), 'peak');
  const r = adSeasons(all, '2027-01-10').find(x => x.id === 'ramadan27');
  assert.equal(r.warmFrom, '2027-02-01'); assert.match(r.tip, /تهنئة/);
});

test('أرقام المحتوى للموظف المثالي: مفاتيح مقاييس الدور', () => {
  assert.deepEqual(M.starRow({ name: 'س', onTimePct: 80, done: 5, avgStars: 4.5, ideasOk: 2, replied: 3, replyMin: 40, returned: 1 }),
    { name: 'س', onTimePct: 80, delivered: 5, stars: 4.5, ideas: 2, replyMin: 40, returned: 1 });
  assert.equal(M.starRow({ name: 'ص', done: 0, replied: 0, replyMin: 0 }).replyMin, null);
});

test('أقسام المكتبة: خطط، كامبينات، بلوجرز، خام، وحسب المنتج', async () => {
  const L = await import('../../src/modules/content/library-model.js');
  const ideas = [{ id: 'M1', plan: '2027-01', product: 'عود أزرق', stage: 'edit', final_idea: 'أ' }, { id: 'M2', plan: '2027-01', stage: 'brief' }, { id: 'M3', plan: '2027-01', stage: 'rejected' }, { id: 'C1', campaign: 'K1', stage: 'camp_done' }];
  const base = M.mediaItems([{ id: 'a', file_id: 'f1', mime: 'video/mp4', sub: 'raw', idea_id: 'M1' }, { id: 'b', file_id: 'f2', mime: 'video/mp4', idea_id: 'C1' },
    { id: 'c', file_id: 'f3', mime: 'image/png', product: 'عود  ازرق', plan: '2026-12', own: true }], ideas);
  const items = L.libraryItems(base, ideas, [{ id: 'x', file_id: 'f9', mime: 'video/mp4', personId: 'p1', product: '' }, { id: 'y', file_id: 'f8', deleted: true }], [{ id: 'p1', name: 'سارة' }]);
  const n = Object.fromEntries(L.SECTIONS.map(s => [s.id, items.filter(s.test).length]));
  assert.deepEqual(n, { plans: 2, videos: 1, camps: 1, bloggers: 1, site: 0, raw: 2, images: 1, products: 2, files: 0 });
  assert.deepEqual(L.byType(items).map(g => g.items.length), [1, 2, 1]); assert.deepEqual(L.groupsFor(L.SECTIONS.find(s => s.id === 'plans')), ['plan', 'product']); assert.deepEqual(L.groupsFor(L.SECTIONS.find(s => s.id === 'videos')), ['product', 'month']);
  const plans = L.folders(items.filter(i => i.plan), 'plan', { ideas });
  assert.deepEqual(plans.map(p => [p.key, p.items.length, p.pieces.length]), [['2027-01', 1, 2], ['2026-12', 1, 0]]);
  assert.deepEqual(L.missing(plans[0]).map(p => p.id), ['M2']);
  const pr = L.folders(items, 'product'); // نفس المنتج باختلاف الهمزة والمسافات = فولدر واحد، واللي من غير منتج في الآخر
  assert.equal(pr.length, 2); assert.equal(pr[0].items.length, 2); assert.equal(pr[1].label, 'من غير منتج');
  assert.deepEqual(L.folders([], 'campaign', { camps: [{ id: 'K1', name: 'الشتا' }, { id: 'K2', name: 'رمضان' }], ideas }).map(f => f.label).sort(), ['الشتا', 'رمضان'].sort());
  assert.equal(L.folders(items.filter(i => i.personId), 'person')[0].label, 'سارة');
});

test('الخطة من شيت: شيت متقسم أقسام (بوستات/ريلز) بأعمدة الفريق بيتقري صح', async () => {
  const M = await import('../../src/modules/content/plan-model.js');
  const csv = ['أفكار محتوى - بيعية', 'البوستات', 'م,التاريخ,تايتل الفكرة,الفكرة وشرح التصميم,الهوك (أول 3 ثواني),النص المنطوق (مقسم مشاهد),المنتج,لينك المنتج,TOV,الكابشن,ريفيرنس,,مراجعة وتصحيح للكابشن',
    '1,,عنوان أول,"تصوير ماكرو، إضاءة دافئة",—,—,منتج تجربة,https://x.test/p1,كلام على التصميم,"سطر أول\nسطر ""تاني""",https://x.test/ref,,كابشن مصحح', '', 'الريلز',
    'م,التاريخ,تايتل الفكرة,الفكرة وشرح التصميم,الهوك (أول 3 ثواني),النص المنطوق (مقسم مشاهد),المنتج', '1,5/1,ريل تجربة,فكرة الريل,هوك,مشهد 1,منتج تاني', '2,7,,,,,'].join('\n');
  const { rows, unknown } = M.fromSheet(M.parseTable(csv), '2027-01');
  assert.equal(rows.length, 2);
  assert.deepEqual([rows[0].type, rows[0].shoot, rows[0].date, rows[0].product, rows[0].design, rows[0].tov, rows[0].caption], ['بوست', 'تصميم', '', 'منتج تجربة', 'تصوير ماكرو، إضاءة دافئة', 'كلام على التصميم', 'كابشن مصحح']);
  assert.match(rows[0].notes, /العنوان: عنوان أول/); assert.match(rows[0].notes, /سطر "تاني"/);
  assert.deepEqual([rows[1].type, rows[1].shoot, rows[1].date, rows[1].subtitle, rows[1].tov], ['ريل', 'تصوير', '2027-01-05', 'ريل تجربة', 'الهوك: هوك\nمشهد 1']);
  assert.deepEqual(unknown, []);
});

test('الخطة من شيت: القالب بيتنزّل ويترفع زي ما هو، ولصق الخلايا (تاب) شغال، والدمج بيسيب المكتوب', async () => {
  const M = await import('../../src/modules/content/plan-model.js');
  const a = { ...M.blank(), date: '2027-01-03', type: 'ريل', shoot: 'تصوير', product: 'منتج, بفاصلة', design: 'فكرة\nعلى سطرين', tov: 'كلام', subtitle: 'عنوان', caption: 'كابشن "مهم"', ref: 'r', notes: 'n' };
  const b = { ...M.blank(), date: '2027-01-04', type: 'ستوري', design: 'سؤال اليوم' };
  const back = M.fromSheet(M.parseTable(M.toCsv([a, b])), '2027-01').rows;
  for (const f of M.PL_F) assert.equal(back[0][f], a[f], f);
  assert.deepEqual([back[1].type, back[1].date, back[1].design], ['ستوري', '2027-01-04', 'سؤال اليوم']);
  const tsv = 'التاريخ\tالنوع\tالكابشن\n12\tكاروسيل\t"كابشن\nبسطرين"\n';
  const p = M.fromSheet(M.parseTable(tsv), '2027-02').rows;
  assert.deepEqual([p[0].date, p[0].type, p[0].caption], ['2027-02-12', 'كاروسيل', 'كابشن\nبسطرين']);
  assert.equal(M.sheetDate('٥/٢', '2027-02'), '2027-02-05'); assert.equal(M.sheetDate('غلط', '2027-02'), '');
  const merged = M.mergeSheet([{ ...M.blank(), date: '2027-01-02', type: 'بوست' }, a], [b]);
  assert.deepEqual(merged.map(r => r.date), ['2027-01-02', '2027-01-03', '2027-01-04']); // مفيش سطر بيتشال
});

test('الخطة على جوجل شيت: السحب بيحدّث نفس السطر برقمه وبيضيف الجديد، والفاضي مابيمسحش', async () => {
  const M = await import('../../src/modules/content/plan-model.js');
  const a = { ...M.blank(), rid: 'r1', date: '2027-01-03', type: 'بوست', design: 'قديم', caption: 'كابشن هنا', idea_id: 'M1' };
  const b = { ...M.blank(), rid: 'r2', date: '2027-01-04', type: 'ريل', shoot: 'تصوير' };
  const table = [M.sheetHeader(), ...M.toSheetRows([a, b]), ['2027-01-09', 'كاروسيل', '', '', '', 'سطر جديد من الشيت', '', '', '', '', '']];
  assert.equal(table[1].at(-1), 'r1');
  table[1][5] = 'فكرة اتعدلت في الشيت'; table[1][7] = ''; table[2][0] = '2027-01-06'; table[2][5] = 'فكرة الريل';
  const { rows: inc } = M.fromSheet(table, '2027-01');
  assert.equal(inc.length, 3);
  const out = M.mergeSheet([a, b], inc);
  assert.equal(out.length, 3);
  assert.deepEqual([a.design, a.caption, a.idea_id], ['فكرة اتعدلت في الشيت', 'كابشن هنا', 'M1']);
  assert.deepEqual([b.date, b.design, b.type, b.shoot], ['2027-01-06', 'فكرة الريل', 'ريل', 'تصوير']);
  assert.equal(out[2].type, 'كاروسيل');
  assert.equal(M.mergeSheet(out.map(r => ({ ...r })), M.fromSheet(table, '2027-01').rows).length, 4); // الرفع: السطر اللي من غير رقم بيتضاف
  assert.equal(M.mergeSheet(out.map(r => ({ ...r })), M.fromSheet(table, '2027-01').rows, true).length, 3); // السحب من شيت الشهر: نفس اليوم والنوع والفكرة = نفس السطر
  assert.equal(M.sheetIdOf('https://docs.google.com/spreadsheets/d/1VbltAkqtd9zExqbqDLcLbhUHikChqpeCu1mW-GNa7Uc/edit?gid=0'), '1VbltAkqtd9zExqbqDLcLbhUHikChqpeCu1mW-GNa7Uc');
});

test('الخطة اتكتبت من جديد في الشيت من غير كابشن: السحب بيسيب المكتوب هنا وبيقول إيه الناقص', () => {
  const R = o => ({ ...M.blank(), type: 'ريل', shoot: 'تصوير', design: 'فكرة', ...o });
  const here = [R({ rid: 'r1', date: '2027-01-03', product: 'عود', caption: 'كابشن قديم' }), R({ rid: 'r2', date: '2027-01-05', product: 'دخون' })];
  const sheet = [R({ date: '2027-01-03', product: 'عود', design: 'فكرة جديدة' }), R({ date: '2027-01-05', product: 'دخون' }), R({ date: '2027-01-09', product: 'معطر' }), { ...R({ date: '2027-01-09', product: 'معطر' }), type: 'ستوري' }];
  assert.deepEqual(M.sheetGaps(here, sheet, true), { noCap: { 'ريل': 2 }, kept: 1 });
  assert.deepEqual(M.sheetGaps([], sheet), { noCap: { 'ريل': 3 }, kept: 0 });
  const out = M.mergeSheet(here.map(r => ({ ...r })), sheet, true);
  assert.equal(out.length, 4); assert.deepEqual([out[0].caption, out[0].design, out[0].rid], ['كابشن قديم', 'فكرة جديدة', 'r1']);
  // سطرين بنفس اليوم والنوع والمنتج: مابيتخمنش، بيتضافوا
  assert.equal(M.mergeSheet([R({ date: '2027-01-03', product: 'عود' })], [sheet[0], { ...sheet[0] }], true).length, 3);
});

test('إرسال الخطة من جديد: اللي مكتوب عند المراجعة وفاضي هنا بيتقال قبل ما يتمسح', () => {
  const R = o => ({ ...M.blank(), type: 'ريل', design: 'فكرة', product: 'عود', ...o });
  const I = (n, o) => ({ id: 'M2701-0' + n, content_type: 'ريل', product: 'عود', final_idea: 'فكرة', publish_date: '2027-01-03', caption: 'كابشن', ...o });
  const rows = [R({ date: '2027-01-02', product: 'جديد' }), R({ date: '2027-01-03' }), R({ date: '2027-01-05', caption: 'موجود' })];
  assert.deepEqual(M.lostText(rows, [I(3), I(4, { publish_date: '2027-01-05' })], 2), [2]);
  assert.deepEqual(M.lostText(rows, [I(3, { caption: '', brief: '' })], 2), []);
});

test('شيت الخطة: عمود المراجعة بيبقى هو الكابشن، وعمود الحالة مابيتقراش كمحتوى', async () => {
  const S = await import('../src/studio/sheet.js');
  assert.deepEqual(M.SHEET_HEADS, S.HEADS);
  const head = M.sheetHeader(), ci = k => M.SHEET_COLS.findIndex(c => c[0] === k);
  for (const hd of S.HEADS.ensure) assert.ok(head.includes(hd));
  assert.ok(head[ci('rid')].startsWith(S.HEADS.rid)); assert.ok(head[ci('state')].startsWith(S.HEADS.state));
  const line = o => head.map((_, i) => o[M.SHEET_COLS[i][0]] || '');
  const t = [head, line({ date: '2027-01-03', type: 'بوست', design: 'فكرة', caption: 'كابشن اصلي', fixed: 'كابشن مصحح', state: 'اتبعتت للمراجعة', rid: 'r1' }), line({ state: 'اتبعتت للمراجعة' })];
  const r = M.fromSheet(t, '2027-01');
  assert.equal(r.rows.length, 1); assert.equal(r.unknown.length, 0);
  assert.equal(r.rows[0].caption, 'كابشن مصحح'); assert.match(r.rows[0].notes, /كابشن اصلي/);
  assert.deepEqual(S.planSheetState('planUpload', {}), { state: 'اتبعتت للمراجعة', lock: false });
  assert.equal(S.planSheetState('planDecide', { decision: 'return', note: 'عدّل' }).state, 'رجعت بملاحظة: عدّل');
  assert.equal(S.planSheetState('planDecide', { decision: 'approve' }, 'plan_ok').lock, false);
  assert.deepEqual(S.planSheetState('planDecide', { decision: 'approve' }, 'shoot'), { state: 'اتعتمدت ✓', lock: true });
  assert.equal(S.planSheetState('save', {}), null);
});

test('شيت الخطة جدول واحد مترتب بالنوع ثم الأيام، ويتقري زي ما اتولد', () => {
  const a = { ...M.blank(), date: '2027-01-03', type: 'بوست', design: 'فكرة بوست', tov: 'كلام التصميم', caption: 'ك1', product: 'عود', rid: 'r1' };
  const b = { ...M.blank(), date: '2027-01-02', type: 'ريل', design: 'فكرة ريل', tov: 'نص الريل', subtitle: 'عنوان', shoot: 'تصوير', rid: 'r2' };
  const c = { ...M.blank(), type: 'ستوري', design: 'ستوري يومي', rid: 'r3' };
  const L = M.sheetLayout([a, b, c], 'خطة محتوى يناير 2027');
  assert.deepEqual(L.sections.map(x => [x.name, x.rows.length]), [['', 3]]);
  assert.deepEqual(L.sections[0].rows.map(x => x[0]), ['الأحد 3 يناير', 'السبت 2 يناير', '']); assert.equal(L.widths.length, L.header.length); assert.equal(L.own, 14);
  assert.equal(L.header[L.cols.product], 'المنتج أو المجموعة'); assert.ok(L.header[L.cols.rid].startsWith(M.SHEET_HEADS.rid));
  for (const hd of M.SHEET_HEADS.ensure) assert.ok(L.header.includes(hd));
  const reel = L.sections[0].rows[1], ci = k => M.G_COLS.findIndex(x => x[0] === k);
  assert.equal(reel[ci('script')], 'نص الريل'); assert.equal(reel[ci('tov')], ''); assert.equal(L.sections[0].rows[0][ci('script')], 'كلام التصميم');
  const t = M.layoutTable(L); t.push(L.header.map((_, i) => i === ci('design') ? 'سطر جديد اتكتب تحت' : i === ci('type') ? 'ستوري' : ''));
  const r = M.fromSheet(t, '2027-01');
  assert.equal(r.unknown.length, 0); assert.equal(r.rows.length, 4);
  const by = Object.fromEntries(r.rows.map(x => [x.rid || 'new', x]));
  assert.equal(by.r1.type, 'بوست'); assert.equal(by.r1.tov, 'كلام التصميم'); assert.equal(by.r1.product, 'عود');
  assert.equal(by.r2.type, 'ريل'); assert.equal(by.r2.tov, 'نص الريل'); assert.equal(by.r2.subtitle, 'عنوان'); assert.equal(by.r2.shoot, 'تصوير');
  assert.equal(by.r3.type, 'ستوري'); assert.equal(by.new.type, 'ستوري');
  const merged = M.mergeSheet([a, b, c].map(x => ({ ...x })), r.rows);
  assert.equal(merged.length, 4);
  assert.deepEqual(M.sheetProducts([{ name: 'ب', cat: 'عطور', url: 'https://x/b', img: 'http://bad' }, { name: 'أ', cat: 'العود', url: '', img: 'https://x/a.jpg' }]), [['العود', 'أ', '', 'https://x/a.jpg'], ['عطور', 'ب', 'https://x/b', '']]);
});

test('هاشتاجات الكابشن: اقتراح من المنتج والموسم، وإضافة وشيل من غير تكرار', async () => {
  const C = await import('../../src/modules/content/caption-tools.js').catch(e => { if (/document|ui\.js/.test(String(e))) return null; throw e; });
  if (!C) return;
  assert.equal(C.tagOf('دقة عود مروكي طبيعي محسن 125 جرام'), '#دقة_عود_مروكي');
  const g = C.hashtagIdeas({ brandName: 'متجر تجربة', product: 'عود كلمنتان فاخر 1 كيلو', cat: 'العود', type: 'ريل', date: '2027-01-07', seasons: [{ n: 'إجازة منتصف العام', s: '2027-01-07', e: '2027-01-16', lead: 14 }] });
  const all = g.flatMap(x => x[1]);
  assert.ok(all.includes('#عود_كلمنتان_فاخر') && all.includes('#العود') && all.includes('#إجازة_منتصف_العام') && all.includes('#ريلز') && all.includes('#متجر_تجربة'));
  let t = C.addTag('كابشن تجربة', '#العود'); t = C.addTag(t, '#ريلز'); t = C.addTag(t, '#العود');
  assert.equal(t, 'كابشن تجربة\n\n#العود #ريلز');
  assert.equal(C.dropTag(t, '#العود'), 'كابشن تجربة\n\n#ريلز');
  assert.equal(C.dropTag('#العود_الفاخر #العود', '#العود'), '#العود_الفاخر');
});

test('منتجات المتجر: الظاهر بس ومن المتجر الأساسي', async () => {
  const P = await import('../../src/modules/products/model.js');
  const l = P.storefront([{ name: 'أ', channel: 'salla', status: 'live' }, { name: 'ب', channel: 'salla', status: 'hidden' }, { name: 'ج', channel: 'amazon', status: 'live' }, { name: 'د', channel: 'salla', status: 'out' }], {});
  assert.deepEqual(l.map(x => x.name), ['أ', 'د']);
});

test('إعدادات الخطة: التوزيع بالأعداد والشيت بنفس الأنواع', () => {
  const setup = { types: { 'بوست': 10, 'ريل': 6, 'كاروسيل': 4, 'ستوري': 2 }, dailyStory: true }, rows = [];
  const n = M.autoPlan(rows, '2027-01', { friday: true, setup });
  const c = M.counts(rows);
  assert.equal(n, 22); assert.deepEqual([c['بوست'], c['ريل'], c['كاروسيل'], c['ستوري']], [10, 6, 4, 2]);
  assert.ok(rows.filter(r => r.type !== 'ستوري').every(r => /^2027-01-\d\d$/.test(r.date)));
  assert.equal(rows.filter(r => r.tag === 'friday').length, 5);
  assert.equal(new Set(rows.filter(r => r.type !== 'ستوري').map(r => r.date)).size, 20); // كل قطعة في يوم لوحدها
  assert.equal(M.autoPlan(rows, '2027-01', { friday: true, setup }), 0); // مابيكررش
  // زوّد الكاروسيل: الناقص بس بيتضاف
  assert.equal(M.autoPlan(rows, '2027-01', { friday: true, setup: { ...setup, types: { ...setup.types, 'كاروسيل': 6 } } }), 2);
  const L = M.sheetLayout(rows, 'خطة'), dates = L.sections[0].rows.map(x => M.sheetDate(x[0], '2027-01')).filter(Boolean);
  assert.equal(L.sections[0].rows.length, rows.length); 
  const types = L.sections[0].rows.map(x => x[1]), runs = types.filter((t, i) => t !== types[i - 1]);
  assert.deepEqual(runs, M.PL_TYPES.filter(t => types.includes(t))); // كل نوع ورا بعضه مرة واحدة
  for (const t of runs) { const d = L.sections[0].rows.filter(x => x[1] === t).map(x => M.sheetDate(x[0], '2027-01')).filter(Boolean); assert.deepEqual(d, [...d].sort()); }
  assert.equal(M.cleanSetup({ types: {} }), null);
});

test('صور المنتجات في المكتبة: منتجات المتجر الأساسي + اللي لسه في الكتالوج، بأقسامها ومن غير أسعار', async () => {
  const LM = await import('../src/library-model.js');
  const items = [{ id: 'Oud_001', sku: 'Oud_001', name: 'عود', category: 'عود', price: 200, images: ['https://d/1.jpg'], imagesFolder: 'https://drive/f', links: { salla: { ref: '9001' } } },
    { id: 'Dhn_001', sku: 'Dhn_001', name: 'دهن', category: 'العطور › دهن العود', images: [{ url: 'https://d/9.jpg' }] }, { id: 'X', sku: 'X', images: [] }, { id: 'V', variantOf: 'Oud_001', images: ['https://d/v.jpg'] }, { id: 'Z', deleted: true, images: ['https://d/z.jpg'] }];
  const remotes = [{ channel: 'salla', ref: '9001', sku: 'Oud_001', name: 'عود مروكي', category: 'عود', price: 230, cost: 90, images: ['https://s/1.jpg', 'https://d/1.jpg', 'x'] },
    { channel: 'salla', ref: '9002', sku: 'Mkh', name: 'مبخرة', category: null, status: 'hidden', images: ['https://s/2.jpg'] }, { channel: 'salla', ref: '9003', name: 'بلا صور', images: [] }, { channel: 'amazon', ref: 'A1', sku: 'Oud_001', images: ['https://a/1.jpg'] }];
  const ps = LM.productImages({ items, remotes, home: 'salla' });
  assert.deepEqual(ps.map(p => p.id).sort(), ['Dhn_001', 'salla_9001', 'salla_9002']);
  const oud = ps.find(p => p.id === 'salla_9001'); assert.deepEqual(oud.images, ['https://d/1.jpg']); assert.deepEqual(oud.old, ['https://s/1.jpg']); assert.equal(oud.fresh, true); // صور الكتالوج الجديدة بس، والقديمة في old
  const mkh = ps.find(p => p.id === 'salla_9002'); assert.equal(mkh.fresh, false);
  { const r2 = LM.productImages({ items: [{ id: 'J', sku: 'Mkh', images: [], journey: { steps: { images: { done: true } } } }, { id: 'K', sku: 'Kx', images: [], journey: { data: { images: ['https://d/k.jpg'] } } }], remotes, home: 'salla' }); const m2 = r2.find(p => p.id === 'salla_9002');
    assert.equal(m2.fresh, true); assert.equal(m2.own, false); assert.deepEqual(m2.images, ['https://s/2.jpg']); assert.deepEqual(r2.find(p => p.id === 'K').images, ['https://d/k.jpg']); } // مرحلة الصور خلصت = متجدد حتى لو الروابط على الدرايف بس
  assert.equal(LM.productImages({ items: [{ id: 'I', sku: 'Mkh', images: ['https://s/2.jpg'] }], remotes, home: 'salla' }).find(p => p.id === 'salla_9002').fresh, false); // مستورد بنفس صور المتجر = مش جديد assert.deepEqual(mkh.old, []); assert.deepEqual(mkh.images, ['https://s/2.jpg']); assert.equal(oud.folder, 'https://drive/f');
  assert.ok(ps.every(p => !('price' in p) && !('cost' in p) && !('qty' in p)));
  assert.equal(ps.find(p => p.id === 'Dhn_001').soon, true); assert.equal(ps.find(p => p.id === 'Dhn_001').category, 'دهن العود'); assert.equal(ps.find(p => p.id === 'salla_9002').hidden, true);
  const cats = LM.productCats(ps); assert.equal(cats.at(-1).key, LM.NO_CAT); assert.equal(cats.length, 3);
  assert.equal(LM.productImages({ items, remotes, home: null }).length, 2); // من غير متجر أساسي: الكتالوج بس
  assert.equal(ps.filter(p => LM.matchProduct(p, 'oud_')).length, 1);
});

test('الخطة الناقصة مابتتبعتش: سطور «وزّع الشهر» الفاضية بتوقف الإرسال وبتتعدّ', async () => {
  const M = await import('../../src/modules/content/plan-model.js');
  const row = x => ({ ...M.blank(), ...x });
  const l = [row({ date: '2027-01-07', type: 'بوست', design: 'بداية موسم' }), row({ date: '2027-01-09', type: 'بوست' }), row({ date: '2027-01-10', type: 'ريل' }), row({})];
  assert.deepEqual(M.emptyRows(l), [2, 3]); // السطر الفاضي خالص مش محسوب
  assert.match(M.sendError(l, '2027-01'), /2 من 4 سطر لسه فاضيين.*سطر 2، 3/);
  assert.equal(M.sendError([l[0]], '2027-01'), '');
});

test('منشورات من غير منتج: تنبيه للبوست والريل، والستوري و«بدون منتج» برّه', () => {
  assert.deepEqual(M.noProductRows([{ type: 'بوست' }, { type: 'ريل', product: 'عطر' }, { type: 'ستوري' }, { type: 'بوست', noProduct: true }, { type: 'ريل' }, { type: '' }]), [1, 5]);
});

test('شيت الكاتب بشكل «نوع المحتوى / النص / المشاهد / الهدف / TOV»: بيتقري كله ويرجع لنفس أعمدته', () => {
  const head = ['التاريخ', 'نوع المحتوى', 'المنتج أو المجموعة', 'فكرة المحتوى', 'النص أو التعليق الصوتي (هوك 3 ثواني + مشاهد)', 'المشاهد المطلوبة للتصوير والتوقيت التقريبي', 'الهدف من المحتوى', 'TOV (Hook + CTA)', 'الكابشن', 'رابط المنتج', 'ريفيرنس', 'التنفيذ'];
  const a = ['الجمعة 1 يناير', 'تصميم', 'مجموعة', 'فكرة أ', 'خل 2027 تحمل توقيعك\n\nاكتشف عطرك', 'صور المنتجات مع الرقم', 'ربط البراند\nبالموسم', 'خل 2027 تحمل توقيعك\n\nاكتشف عطرك', 'كابشن أ', 'رابط المنتج', 'مرجع الفكرة', 'تصميم'];
  const b = ['الأحد 3 يناير', 'فيديو', 'عطر', 'فكرة ب', 'المشهد الأول\nنص', 'المشهد الأول  0 إلى 3 ث\nماكرو', 'تعريف', 'أول رشة\n\nاطلب', 'كابشن ب', 'رابط المنتج', 'https://x/ref', 'تصوير'];
  a.links = { 9: 'https://x/p', 10: 'https://x/pin' };
  const r = M.fromSheets([{ name: 'Sheet1', rows: [['براند | خطة محتوى يناير 2027'], head, a, b] }], '2027-01');
  assert.deepEqual(r.unknown, []); assert.equal(r.rows.length, 2);
  const [x, y] = r.rows;
  assert.deepEqual([x.date, x.type, x.shoot, x.ref, x.design], ['2027-01-01', 'بوست', 'تصميم', 'https://x/pin', 'فكرة أ']);
  assert.ok(!x.tov.includes('Hook + CTA')); assert.match(x.tov, /المشاهد المطلوبة للتصوير:\nصور المنتجات/); assert.equal(x.notes, 'الهدف: ربط البراند بالموسم');
  assert.deepEqual([y.date, y.type, y.shoot], ['2027-01-03', 'ريل', 'تصوير']);
  assert.deepEqual(M.splitTov(y.tov), { text: 'المشهد الأول\nنص', hook: 'أول رشة\n\nاطلب', shots: 'المشهد الأول  0 إلى 3 ث\nماكرو' });
  const out = M.sheetLayout(r.rows, 'خ').sections[0].rows[1];
  assert.deepEqual(out.slice(0, 11), ['الأحد 3 يناير', 'ريل', '', 'عطر', '', ...b.slice(3, 9)]);
  const back = M.fromSheet(M.layoutTable(M.sheetLayout(r.rows, 'خ')), '2027-01').rows;
  for (const f of M.PL_F) assert.deepEqual(back.map(z => z[f]), r.rows.map(z => z[f]), f);
  const c = [...b]; c[7] = 'اليوم آخر فرصة\n\nمر علينا'; c[10] = 'مرجع الفكرة'; // كلام بيبدأ باسم عمود مايتحسبش صف عناوين
  assert.equal(M.fromSheet([head, a, c, b], '2027-01').rows.length, 3);
  assert.equal(M.sheetDays('2027-02').length, 28); assert.equal(M.sheetDate('الإثنين ٤ يناير ٢٠٢٧', '2027-01'), '2027-01-04'); assert.equal(M.sheetDate('كلام 4 حاجات', '2027-01'), '');
});

test('القسم والصورة في الشيت مساعدين للاختيار: القسم بيتملى من المتجر، والاتنين مابيتنقلوش للخطة', () => {
  const prods = [{ name: 'عطر', cat: 'العطور' }, { name: 'عود', cat: 'الأعواد' }, { name: 'عطر 2', cat: 'العطور' }];
  const L = M.sheetLayout([{ ...M.blank(), date: '2027-01-03', type: 'ريل', product: 'عطر', design: 'ف' }], 'خ', prods), C = L.cols, row = L.sections[0].rows[0];
  assert.deepEqual([row[C.cat], row[C.product], row[C.img]], ['العطور', 'عطر', '']);
  assert.deepEqual(M.sheetLists(L, '2027-01', prods)[C.cat], ['الأعواد', 'العطور']);
  const only = L.header.map((_, i) => i === C.cat ? 'العطور' : i === C.type ? 'بوست' : ''); // قسم من غير أي محتوى مش سطر
  const r = M.fromSheet([...M.layoutTable(L), only], '2027-01');
  assert.deepEqual(r.unknown, []); assert.equal(r.rows.length, 1); assert.equal(r.rows[0].product, 'عطر'); assert.ok(!JSON.stringify(r.rows).includes('العطور'));
});
