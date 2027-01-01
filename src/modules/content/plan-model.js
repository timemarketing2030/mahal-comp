// الخطة الشهرية في استوديو المحتوى: المنطق الصافي (من غير واجهة) عشان يتجرب لوحده.
// نفس قواعد الاستوديو: المسودة سطور (PL_F)، والإرسال بيحوّلها لشكل الرفع (planUpload)، والجمعة والتاريخ برّه الشهر ممنوعين.
import { onlySearch } from '../../shared/ref-link.js';
import { joinScript, splitScript } from '../../shared/plan-script.js';
export const PL_F = ['date', 'type', 'product', 'design', 'tov', 'caption', 'subtitle', 'ref', 'shoot', 'notes'];
export const PL_TYPES = ['بوست', 'ريل', 'ستوري', 'كاروسيل'];
export const SH_DRAFT = 'مسودات الخطة', SH_ARCH = 'أرشيف الخطط';
// الخانات اللي بتظهر حسب النوع
export const PL_TF = {
  'بوست': [['design', 'فكرة التصميم'], ['tov', 'الكلام على التصميم'], ['caption', 'الكابشن']],
  'ريل': [['design', 'فكرة الريل / السيناريو'], ['tov', 'الكلام اللي في الفيديو'], ['subtitle', 'عنوان الريل'], ['caption', 'الكابشن']],
  'ستوري': [['design', 'فكرة الستوري'], ['tov', 'الكلام على الستوري'], ['caption', 'الاختيارات أو الكابشن']],
  'كاروسيل': [['design', 'فكرة الكاروسيل: عدد الشرايح وشكلها'], ['tov', 'كلام الشرايح: كل شريحة في سطر'], ['caption', 'الكابشن']],
};
export const blank = () => ({ date: '', type: '', product: '', design: '', tov: '', caption: '', subtitle: '', ref: '', shoot: 'تصميم', notes: '' });
export const day = s => String(s || '').slice(0, 10);
export const hasF = (t, f) => !!(PL_TF[t] || []).some(x => x[0] === f);
export const filled = r => !!(r.product || r.design || r.tov || r.caption || r.subtitle);
export const isFriday = d => new Date(d + 'T12:00:00Z').getUTCDay() === 5;
export const batchOf = d => { const n = +day(d).slice(8, 10); return !n ? 0 : n <= 10 ? 1 : n <= 20 ? 2 : 3; };
export const addMonth = (mk, n) => { let [y, m] = mk.split('-').map(Number); m += n; while (m < 1) { m += 12; y--; } while (m > 12) { m -= 12; y++; } return y + '-' + String(m).padStart(2, '0'); };
const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
export const monthName = mk => /^\d{4}-\d{2}$/.test(String(mk)) ? `${MONTHS[+mk.slice(5, 7) - 1]} ${mk.slice(0, 4)}` : String(mk);

// صفوف شيت (مسودات/أرشيف) من مستندات الاستوديو {o, v}: أول صف عناوين
export function sheetRows(docs, key) {
  const sorted = docs.slice().sort((a, b) => (+a.o || 0) - (+b.o || 0));
  if (!sorted.length) return [];
  const head = sorted[0].v.map(x => String(x).trim());
  return sorted.slice(1).map(d => { const o = {}; head.forEach((k, i) => { o[k] = d.v[i] == null ? '' : String(d.v[i]); }); return o; })
    .filter(o => !key || o.month === key).sort((a, b) => Number(a.n) - Number(b.n));
}
export const draftRows = rows => rows.map(r => { const o = blank(); PL_F.forEach(f => { o[f] = r[f] || o[f]; }); o.date = day(o.date); ['idea_id', 'noProduct', 'tag', 'auto', 'rid'].forEach(f => { if (r[f]) o[f] = r[f]; }); return o; });

// حالة خطة الشهر من قطع الاستوديو: none | plan_draft | plan_review | plan_ok | live (اتعتمدت واتوزعت)
export function planState(ideas, month) {
  const items = ideas.filter(i => String(i.plan) === month);
  if (!items.length) return { state: 'none', items, live: [] };
  // خطة معتمدة واتضاف عليها جزء: الحالة للجزء اللي لسه بيتراجع، والمعتمد في live
  const wait = items.filter(i => ['plan_draft', 'plan_review', 'plan_ok'].includes(String(i.stage))), live = items.filter(i => !wait.includes(i));
  return wait.length ? { state: String(wait[0].stage), items: wait, live } : { state: 'live', items, live };
}
// الإضافة على خطة معتمدة مسودتها في مستند لوحده جنب مسودة الشهر، وأرقام قطعها بتكمّل بعد آخر رقم معتمد
export const addId = month => month + '~add';
export const lastNo = items => Math.max(0, ...items.map(i => parseInt(String(i.id).split('-').pop(), 10) || 0));
const hasUrl = t => /https?:\/\/\S/.test(String(t || ''));
// مرجع القطعة هو الأصل، والمسودة ممكن تكون لسه فيها الكلمة من غير لينكها
const bestRef = (piece, draft) => [piece, draft].find(hasUrl) || draft || piece || '';
// خطة رجعت للكاتب: لو المسودة فيها كلمة والقطعة نفسها عليها لينك، اللينك مايضيعش مع الإرسال التاني. base = آخر رقم قبل الإضافة
export function keepRefs(rows, items, base = 0) {
  const by = new Map(items.map(i => [parseInt(String(i.id).split('-').pop(), 10), i])); let n = base;
  return rows.map(r => { if (!uploadable([r]).length) return r; const i = by.get(++n);
    return i && r.ref && !hasUrl(r.ref) && hasUrl(i.link) && day(r.date) === day(i.publish_date) && r.type === i.content_type ? { ...r, ref: i.link } : r; });
}
// نفس الفكرة للكلام: اللي المراجعة عدّلته على القطعة بعد آخر حفظ للمسودة (at) بيبان عند الكاتب، ومايرجعش للقديم مع الإرسال التاني
const edited = i => { let l = i.log; if (typeof l === 'string') try { l = JSON.parse(l || '[]'); } catch { l = []; } return [...(l || [])].reverse().find(x => x.text === 'عدّل في الخطة')?.at || ''; };
export function keepEdits(rows, items, at = '', base = 0) {
  const by = new Map(items.map(i => [parseInt(String(i.id).split('-').pop(), 10), i])); let n = base;
  return rows.map(r => { if (!uploadable([r]).length) return r; const i = by.get(++n);
    if (!i || !(edited(i) > at) || day(r.date) !== day(i.publish_date)) return r;
    const t = splitScript(i.script); return { ...r, type: i.content_type || r.type, product: i.product || r.product, design: i.final_idea || t.design, tov: t.tov || t.rest, subtitle: t.subtitle, caption: i.caption || i.brief || '', ref: bestRef(i.link, r.ref), shoot: String(i.needs_shoot) === 'لا' ? 'تصميم' : 'تصوير' }; });
}
// كلام القطعة بخاناته للعرض والتعديل: من القطعة نفسها، والعنوان والهدف متسجلين جوه الملاحظات
const N_TITLE = 'العنوان: ';
export function pieceText(i) {
  const t = splitScript(i.script), { goal, notes } = splitGoal(String(i.how_to_apply || '')), l = notes.split('\n'), k = l.findIndex(x => x.startsWith(N_TITLE)), title = t.subtitle || (k < 0 ? '' : l[k].slice(N_TITLE.length).trim());
  return { title, goal, notes: l.filter((x, n) => n !== k).join('\n').trim(), design: String(i.final_idea || t.design || i.summary || ''), tov: t.tov || t.rest, subtitle: t.subtitle, caption: String(i.caption || i.brief || '') };
}
// الخانات المعدّلة ← حقول القطعة (planEdit). المرجع بيتكتب في مكانه وفي السيناريو
export function pieceFields(i, v) {
  const r = { ...v }; ['tov', 'caption', 'subtitle'].forEach(f => { if (!hasF(v.type, f)) r[f] = ''; });
  return { final_idea: v.design, caption: r.caption, brief: r.caption, script: joinScript({ ...r, ref: v.ref }), link: v.ref, product: v.product, content_type: v.type, needs_shoot: v.shoot };
}
// البوست والريل والكاروسيل لازم لهم كابشن. الستوري الكابشن فيه اختياري
export const noCaption = (type, caption) => hasF(type, 'caption') && type !== 'ستوري' && !String(caption || '').trim();
export const noCaptionRows = rows => rows.map((r, k) => (uploadable([r]).length && noCaption(r.type, r.caption) ? k + 1 : 0)).filter(Boolean);
// قطع الخطة ← سطور بشكل المسودة (لو الخطة اترفعت من شيت ومفيش مسودة)
export function itemsAsRows(items, draft = []) {
  return items.map(i => { const n = parseInt(String(i.id).split('-').pop(), 10), x = draft.find(r => Number(r.n) === n) || {}, t = splitScript(i.script);
    return { date: day(i.publish_date), type: i.content_type, product: i.product, design: x.design || i.final_idea, tov: x.tov || t.tov || t.rest, caption: i.caption || i.brief || x.caption || '',
      subtitle: x.subtitle || t.subtitle, ref: bestRef(i.link, x.ref), shoot: String(i.needs_shoot) === 'لا' ? 'تصميم' : 'تصوير', notes: x.notes || i.how_to_apply || '' }; });
}

const norm = s => String(s || '').replace(/[ً-ٟـ]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').toLowerCase().replace(/\s+/g, ' ').trim();
// تنبيهات السطر: [نوع، نص] — bad بيوقف الإرسال، warn اقتراح. friday: هل الجمعة مسموحة (محتوى ديني) ولا ممنوعة
export function hints(rows, k, month, today, { friday = false } = {}) {
  const r = rows[k], out = [];
  if (!r.type && filled(r)) out.push(['bad', '🧩 اختار النوع']);
  const d = day(r.date);
  if (d) {
    if (d.slice(0, 7) !== month) out.push(['bad', '📅 التاريخ مش في ' + monthName(month)]);
    else if (isFriday(d) && !friday) out.push(['bad', '📅 يوم جمعة: اختار يوم تاني']);
    else if (today && d < today) out.push(['warn', '📅 التاريخ ده فات']);
    const same = rows.filter((x, j) => j !== k && day(x.date) === d && x.type !== 'ستوري').length;
    if (same >= 2 && r.type !== 'ستوري') out.push(['warn', `📅 فيه ${same + 1} منشورات في نفس اليوم`]);
  } else if (r.type && r.type !== 'ستوري') out.push(['bad', '📅 لسه مفيش تاريخ']);
  const pk = norm(r.product);
  if (pk) { const dup = rows.map((x, j) => j).filter(j => j !== k && norm(rows[j].product) === pk);
    if (dup.length) out.push(['warn', '🔁 المنتج متكرر في نفس الشهر (سطر ' + dup.map(j => j + 1).join('، ') + ')']); }
  return out;
}
export function counts(rows) { const c = Object.fromEntries(PL_TYPES.map(t => [t, 0])); rows.forEach(r => { if (c[r.type] != null) c[r.type]++; }); return c; }

// سطور المسودة ← شكل الرفع (زي قراية الشيت بالظبط في الاستوديو)
export function toUpload(rows) {
  const first = t => String(t).split('\n').map(x => x.trim()).filter(Boolean)[0] || '';
  return rows.filter(r => r.type && (r.design || r.tov || r.caption || r.product)).map(r0 => { // نفس شرط uploadable
    const r = { ...r0 }; ['design', 'tov', 'caption', 'subtitle'].forEach(f => { if (!hasF(r.type, f)) r[f] = ''; });
    return { date: day(r.date), type: r.type, product: r.product, idea: r.design || first(r.tov) || r.subtitle || first(r.caption), caption: r.caption, script: joinScript(r), ref: r.ref, shoot: r.shoot, notes: r.notes };
  });
}
// السطور اللي هتتبعت فعلاً (بنفس ترتيب أرقام القطع M…-01، 02…)
export const uploadable = rows => rows.filter(r => r.type && (r.design || r.tov || r.caption || r.product));
// السطور اللي ليها نوع ولسه مفيش فيها كلام (زي سطور «وزّع الشهر» قبل ما تتكتب): مابتتبعتش، فالخطة تبقى ناقصة. بترجّع أرقام السطور
export const emptyRows = rows => rows.map((r, k) => r.type && !uploadable([r]).length ? k + 1 : 0).filter(Boolean);
// منشورات مرجعها كلمة («مرجع الفكرة») أو بحث بس («بنترست: منتج تقني») من غير لينك صورة أو فيديو بعينه: تنبيه قبل الإرسال مش منع
export const searchRefRows = rows => rows.map((r, k) => r.ref && (!hasUrl(r.ref) || onlySearch({ link: r.ref })) ? k + 1 : 0).filter(Boolean);
// منشورات من غير منتج ومن غير ما الكاتب يختار «بدون منتج» (الستوري برّه): تنبيه قبل الإرسال مش منع. بترجّع أرقام السطور
export const noProductRows = rows => rows.map((r, k) => r.type && r.type !== 'ستوري' && !r.product && !r.noProduct ? k + 1 : 0).filter(Boolean);
// ليه الخطة ماينفعش تتبعت دلوقتي ('' = تمام)
export function sendError(rows, month, { friday = false } = {}) {
  if (!toUpload(rows).length) return 'الخطة فاضية';
  const at = f => rows.map((r, k) => [r, k]).filter(([r]) => f(r)).map(([, k]) => k + 1).join('، ');
  const fri = d => isFriday(d) && !friday;
  const noT = at(r => !r.type && filled(r));
  if (noT) return 'اختار النوع في سطر ' + noT;
  const bad = at(r => r.type && r.type !== 'ستوري' && (!day(r.date) || day(r.date).slice(0, 7) !== month || fri(day(r.date))));
  if (bad) return 'صلّح التاريخ في سطر ' + bad + ' (فاضي أو برّه الشهر' + (friday ? '' : ' أو جمعة') + ')';
  const st = at(r => r.type === 'ستوري' && day(r.date) && (day(r.date).slice(0, 7) !== month || fri(day(r.date))));
  if (st) return 'صلّح تاريخ الستوري في سطر ' + st + ' (برّه الشهر' + (friday ? '' : ' أو جمعة') + ')';
  const noIdea = at(r => r.type && filled(r) && !toUpload([r]).some(u => u.idea));
  if (noIdea) return 'اكتب الفكرة أو الكابشن في سطر ' + noIdea;
  const e = emptyRows(rows);
  return e.length ? `${e.length} من ${rows.length} سطر لسه فاضيين، والخطة هتتبعت ناقصة. اكتبهم أو امسح اللي مش محتاجه (سطر ${e.slice(0, 8).join('، ')}${e.length > 8 ? '…' : ''})` : '';
}
// توزيع التواريخ بالتساوي على أيام الشهر من غير الجمعة (الستوري بيفضل زي ما هو)
export function spread(rows, month) {
  const [y, m] = month.split('-').map(Number), last = new Date(Date.UTC(y, m, 0)).getUTCDate(), days = [];
  for (let d = 1; d <= last; d++) { const s = month + '-' + String(d).padStart(2, '0'); if (!isFriday(s)) days.push(s); }
  const list = rows.filter(r => r.type !== 'ستوري');
  list.forEach((r, j) => { r.date = days[Math.min(days.length - 1, Math.floor(j * days.length / list.length))]; });
  return list.length;
}

// ───── الكامبينات: تقدّم الكامبين من قطعها ─────
export function campProgress(pieces, today) {
  const done = pieces.filter(p => p.stage === 'camp_done').length, held = pieces.filter(p => p.stage === 'camp_hold').length;
  const dead = pieces.filter(p => ['rejected', 'archived', 'merged'].includes(p.stage)).length;
  const total = pieces.length - dead, working = total - done - held;
  const late = pieces.filter(p => !['camp_done', 'camp_hold', 'rejected', 'archived', 'merged'].includes(p.stage) && p.deadlines?.[p.stage] && day(p.deadlines[p.stage]) < today).length;
  return { total, done, held, working, late, pct: total ? Math.round(done * 100 / total) : 0 };
}
// الكامبينات مرتبة: الشغالة الأول بالأقرب ميعاد، وبعدها المقفولة بالأحدث
export const sortCamps = camps => camps.slice().sort((a, b) => (a.status === 'active' ? 0 : 1) - (b.status === 'active' ? 0 : 1)
  || (a.status === 'active' ? day(a.due).localeCompare(day(b.due)) : String(b.created_at).localeCompare(String(a.created_at))));

// ───── تقييم الفريق الشهري (نفس حساب الاستوديو score.js) ─────
// stages: { مفتاح: [اسم المرحلة, الدور] } — التسليم بيتقرا من سجل القطعة «مرحلة ← مرحلة»، والإرجاع من «رجّعها لـ … — سبب»
const ryDay = iso => new Date(new Date(iso).getTime() + 3 * 36e5).toISOString().slice(0, 10);
const SCORED = ['brief', 'review', 'shoot', 'raw_ok', 'edit', 'final_ok', 'ready', 'camp_ok', 'camp_ready', 'script_ok'];
export const parseLog = l => { if (Array.isArray(l)) return l; try { return JSON.parse(l || '[]'); } catch { return []; } };
export const monthRange = ym => [ym + '-01', addMonth(ym, 1) + '-01'];
export function scoreMonth(ideas, team, chat, results, from, to, stages) {
  const S = Object.fromEntries(Object.entries(stages).map(([k, v]) => [v[0], k])), byName = {}, rows = {}, workers = {};
  team.forEach(m => { byName[m.name] = m; rows[m.email] = { email: m.email, name: m.name, roles: m.roles, done: 0, withDue: 0, onTime: 0, returned: 0, stars: [], ideas: 0, ideasOk: 0, ment: 0, replied: 0, mins: [] }; });
  const inM = iso => { const d = ryDay(iso); return d >= from && d < to; };
  ideas.forEach(i => {
    const dl = i.deadlines || {};
    parseLog(i.log).forEach(l => {
      const m = byName[l.by], t = String(l.text || ''), adv = t.split(' ← ');
      if (adv.length === 2 && S[adv[0]] !== undefined) {
        const st = S[adv[0]];
        if (m && SCORED.includes(st)) { (workers[i.id] ||= {})[m.email] = 1;
          if (inM(l.at)) { const r = rows[m.email]; r.done++; if (dl[st]) { r.withDue++; if (ryDay(l.at) <= day(dl[st])) r.onTime++; } } }
        return;
      }
      const back = /^رجّعها لـ (.+?) — /.exec(t);
      if (back && inM(l.at) && S[back[1]]) { const role = stages[S[back[1]]][1]; team.forEach(x => { if (x.roles.includes(role) && rows[x.email]) rows[x.email].returned++; }); }
    });
    const by = String(i.created_by_email || '').toLowerCase();
    if (by !== 'platform' && i.created_at && inM(i.created_at) && rows[by]) { rows[by].ideas++; if (!['new', 'rejected', 'archived', 'merged'].includes(i.stage)) rows[by].ideasOk++; }
  });
  Object.keys(results || {}).forEach(id => { const res = results[id]; if (!res || !res.stars || !res.at || !inM(res.at)) return;
    Object.keys(workers[id] || {}).forEach(e => { if (rows[e]) rows[e].stars.push(Number(res.stars)); }); });
  const msgs = (chat || []).filter(m => m.kind !== 'sys' && m.at).sort((a, b) => String(a.at).localeCompare(String(b.at)));
  msgs.forEach((m, k) => { if (!inM(m.at)) return;
    (m.mentions || []).forEach(e => { const r = rows[e]; if (!r) return; r.ment++;
      for (let j = k + 1; j < msgs.length; j++) { const x = msgs[j]; if (x.room === m.room && x.by === e) { r.replied++; r.mins.push((new Date(x.at) - new Date(m.at)) / 60000); break; } } }); });
  return team.map(m => { const r = rows[m.email];
    r.onTimePct = r.withDue ? Math.round(r.onTime / r.withDue * 100) : null;
    r.avgStars = r.stars.length ? r.stars.reduce((a, b) => a + b, 0) / r.stars.length : null;
    r.replyMin = r.mins.length ? r.mins.slice().sort((a, b) => a - b)[Math.floor(r.mins.length / 2)] : null;
    return r; }).filter(r => r.done || r.ideas || r.ment || r.returned || r.stars.length);
}
export const fmtMin = x => x == null ? '—' : x < 60 ? Math.round(x) + ' دقيقة' : x < 1440 ? (x / 60).toFixed(1) + ' ساعة' : (x / 1440).toFixed(1) + ' يوم';
// جدول النشر الجاي: عدد المنشورات المجدولة (من غير قطع الكامبين) في كل أسبوع، الأسبوع من الأحد للسبت
const addDays = (ymd, n) => { const d = new Date(ymd + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
export function weeksAhead(ideas, today, k = 4) {
  const start = addDays(today, -new Date(today + 'T12:00:00Z').getUTCDay());
  return Array.from({ length: k }, (_, w) => { const from = addDays(start, w * 7), to = addDays(from, 7);
    return { from, to: addDays(to, -1), n: ideas.filter(i => { const p = day(i.publish_date); return p && p >= from && p < to && !i.campaign && !['rejected', 'archived', 'merged'].includes(i.stage); }).length }; });
}

// ───── مكتبة الميديا: ملفات شيت المكتبة + ملفات القطع اللي مش متسجلة فيه، من غير تكرار ─────
export function mediaItems(libRows, ideas) {
  const kindOf = mime => /^video\//.test(String(mime)) ? 'video' : /^image\//.test(String(mime)) ? 'image' : 'file';
  const out = libRows.filter(r => r.file_id || r.url).map(r => ({ ...r, by: r.byName || r.by, kind: r.kind || kindOf(r.mime), sub: r.sub === 'raw' ? 'raw' : 'final', size: Number(r.size) || 0 }));
  const have = new Set(out.map(r => String(r.file_id)).filter(Boolean)), byId = Object.fromEntries(ideas.map(i => [i.id, i]));
  out.forEach(r => { const i = byId[r.idea_id]; if (i) { r.title = i.final_idea || i.summary; r.stage = i.stage; } });
  ideas.forEach(i => { let a = []; try { a = JSON.parse(i.assets || '[]'); } catch {}
    a.forEach(x => { if (x?.id && (x.thumb || x.view)) out.filter(r => String(r.file_id) === String(x.id)).forEach(r => { r.thumb ||= x.thumb; r.view ||= x.view; }); if (!x || (!x.id && !x.url) || have.has(String(x.id))) return; if (x.id) have.add(String(x.id));
      out.push({ id: '', file_id: x.id || '', name: x.name || '', mime: x.mime || '', size: Number(x.size) || 0, url: x.url || (x.id ? `https://drive.google.com/file/d/${x.id}/view` : ''), kind: kindOf(x.mime), ...(x.thumb ? { thumb: x.thumb } : {}), ...(x.view ? { view: x.view } : {}), sub: x.sub === 'raw' ? 'raw' : 'final',
        idea_id: i.id, product: i.product || '', campaign: i.campaign || '', month: i.plan || day(i.publish_date).slice(0, 7) || day(x.at).slice(0, 7), status: '', note: '', by: x.by || '', by_email: '', at: x.at || '', title: i.final_idea || i.summary, stage: i.stage }); }); });
  return out.sort((a, b) => String(b.at).localeCompare(String(a.at)));
}
export const fmtSize = n => !n ? '' : n < 1048576 ? Math.max(1, Math.round(n / 1024)) + ' ك.ب' : n < 1073741824 ? (n / 1048576).toFixed(1) + ' ميجا' : (n / 1073741824).toFixed(2) + ' جيجا';

// ───── توزيع شغل الشهر لوحده ─────
// يوم بوست ويوم فيديو (ريل) بالتبادل، الجمعة محتوى ديني (لو مسموحة)، تهنئة أو محتوى في أول يوم كل موسم، وتمهيد قبله،
// وسطر واحد للستوري اليومي (من غير تاريخ: بيمشي طول الشهر وبيتراجع آخره من التحليلات). الأيام اللي فيها سطور بتفضل زي ما هي.
export const WEEKDAYS = ['الأحد', 'الاتنين', 'التلات', 'الأربع', 'الخميس', 'الجمعة', 'السبت'];
export const weekday = d => day(d) ? WEEKDAYS[new Date(day(d) + 'T12:00:00Z').getUTCDay()] : '';
// إعدادات الخطة اللي بيختارها اللي بيعملها: عدد كل نوع في الشهر (0 = النوع مش في الخطة) + ستوري يومي ثابت
export const FEED = ['بوست', 'ريل', 'كاروسيل'];
export const cleanSetup = s => { if (!s || typeof s !== 'object') return null; const types = {};
  PL_TYPES.forEach(t => { types[t] = Math.max(0, Math.min(Math.round(Number(s.types?.[t]) || 0), 60)); });
  return PL_TYPES.some(t => types[t]) ? { types, dailyStory: s.dailyStory !== false && types['ستوري'] > 0 } : null; };
// اقتراح أول مرة: من تارجت البراند لو موجود، وإلا من السطور الموجودة، وإلا يوم بوست ويوم ريل
export const defaultSetup = (rows = [], targets = {}) => { const c = counts(rows), any = PL_TYPES.some(t => Number(targets?.[t]) > 0), has = rows.length > 0;
  return cleanSetup({ types: Object.fromEntries(PL_TYPES.map(t => [t, any ? targets[t] : has ? c[t] : ({ 'بوست': 13, 'ريل': 9, 'كاروسيل': 4, 'ستوري': 1 })[t]])), dailyStory: true }); };
// توزيع بالأعداد: المواسم والجمعة ثابتين (بوستات)، والباقي بيتوزّع بالتساوي على أيام الشهر الفاضية والأنواع بالتبادل حسب نسبتها
function planByCounts(rows, month, { events, friday, setup }) {
  const [y, m] = month.split('-').map(Number), last = new Date(Date.UTC(y, m, 0)).getUTCDate(), add = [];
  const taken = new Set(rows.filter(r => r.type !== 'ستوري').map(r => day(r.date)).filter(Boolean)), have = counts(rows), free = [];
  const need = Object.fromEntries(FEED.map(t => [t, Math.max(0, setup.types[t] - have[t])]));
  for (let d = 1; d <= last; d++) {
    const s = month + '-' + String(d).padStart(2, '0'), ev = events.filter(e => e.date === s), fri = isFriday(s);
    if ((fri && !friday) || taken.has(s)) continue;
    const start = ev.find(e => e.type === 'start');
    if (!start && !fri) { free.push(s); continue; }
    if (!setup.types['بوست']) { if (!fri) free.push(s); continue; }
    const r = blank(); r.date = s; r.auto = true; r.type = 'بوست';
    if (start) { const greet = ['religious', 'national'].includes(start.season.k); r.noProduct = greet; r.tag = 'season'; r.design = (greet ? 'تهنئة: ' : 'بداية موسم: ') + start.season.n; r.notes = 'موسم: ' + start.season.n; }
    else { r.noProduct = true; r.tag = 'friday'; r.design = 'محتوى الجمعة (ديني): دعاء أو ذكر أو تهنئة بالجمعة'; }
    need['بوست'] = Math.max(0, need['بوست'] - 1); add.push(r);
  }
  const N = FEED.reduce((a, t) => a + need[t], 0), given = Object.fromEntries(FEED.map(t => [t, 0]));
  for (let i = 0; i < N; i++) {
    const t = FEED.filter(x => given[x] < need[x]).sort((a, b) => (need[b] * (i + 1) / N - given[b]) - (need[a] * (i + 1) / N - given[a]))[0]; given[t]++;
    const r = blank(); r.auto = true; r.type = t; r.shoot = t === 'ريل' ? 'تصوير' : 'تصميم'; r.date = free.length ? free[Math.min(free.length - 1, Math.floor(i * free.length / N))] : '';
    const lead = events.find(e => e.type === 'lead' && e.date === r.date); if (lead) { r.tag = 'lead'; r.notes = 'تمهيد لموسم: ' + lead.season.n + ' (بيبدأ ' + lead.season.s + ')'; }
    add.push(r);
  }
  for (let k = have['ستوري']; k < setup.types['ستوري']; k++) { const r = blank(); r.type = 'ستوري'; r.auto = true;
    if (setup.dailyStory && !k && !rows.some(x => x.tag === 'daily')) { r.noProduct = true; r.tag = 'daily'; r.design = 'ستوري يومي: أسئلة وتفاعل مع المتابعين'; r.notes = 'يومي طول الشهر. نوعه بيتراجع آخر كل شهر من التحليلات.'; }
    add.push(r); }
  rows.push(...add);
  rows.sort((a, b) => (day(a.date) || '9999').localeCompare(day(b.date) || '9999'));
  return add.length;
}
export function autoPlan(rows, month, { events = [], friday = false, dailyStory = true, setup = null } = {}) {
  if (cleanSetup(setup)) return planByCounts(rows, month, { events, friday, setup: cleanSetup(setup) });
  const [y, m] = month.split('-').map(Number), last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const taken = new Set(rows.filter(r => r.type !== 'ستوري').map(r => day(r.date)).filter(Boolean)), add = [];
  let video = false; // أول يوم بوست، واللي بعده فيديو
  for (let d = 1; d <= last; d++) {
    const s = month + '-' + String(d).padStart(2, '0'), ev = events.filter(e => e.date === s), fri = isFriday(s);
    if (fri && !friday) continue;
    if (taken.has(s)) { if (!fri) video = !video; continue; }
    const r = blank(); r.date = s; r.auto = true;
    const start = ev.find(e => e.type === 'start'), lead = ev.find(e => e.type === 'lead');
    if (start) { const greet = ['religious', 'national'].includes(start.season.k);
      r.type = 'بوست'; r.noProduct = greet; r.tag = 'season'; r.design = (greet ? 'تهنئة: ' : 'بداية موسم: ') + start.season.n; r.notes = 'موسم: ' + start.season.n + (start.season.ap ? ' (التاريخ تقريبي لحد الإعلان الرسمي)' : ''); }
    else if (fri) { r.type = 'بوست'; r.noProduct = true; r.tag = 'friday'; r.design = 'محتوى الجمعة (ديني): دعاء أو ذكر أو تهنئة بالجمعة'; }
    else { r.type = video ? 'ريل' : 'بوست'; r.shoot = video ? 'تصوير' : 'تصميم'; video = !video;
      if (lead) { r.tag = 'lead'; r.notes = 'تمهيد لموسم: ' + lead.season.n + ' (بيبدأ ' + lead.season.s + ')'; } }
    add.push(r);
  }
  if (dailyStory && !rows.some(r => r.type === 'ستوري' && r.tag === 'daily')) { const r = blank(); r.type = 'ستوري'; r.noProduct = true; r.tag = 'daily'; r.auto = true;
    r.design = 'ستوري يومي: أسئلة وتفاعل مع المتابعين'; r.notes = 'يومي طول الشهر. نوعه بيتراجع آخر كل شهر من التحليلات.'; add.push(r); }
  rows.push(...add);
  rows.sort((a, b) => (day(a.date) || '9999').localeCompare(day(b.date) || '9999'));
  return add.length;
}

// صف scoreMonth بمفاتيح مقاييس دور «المحتوى» في الموظف المثالي
export const starRow = r => ({ name: r.name, onTimePct: r.onTimePct ?? null, delivered: r.done || 0, stars: r.avgStars ?? null, ideas: r.ideasOk || 0,
  replyMin: r.replied ? r.replyMin : null, returned: r.returned || 0 });

// ===== الخطة من شيت وإليه (قالب يتنزّل CSV ويتملى برّه، ثم يترفع أو يتلصق) =====
// أعمدة القالب بالترتيب. أي شيت تاني بيتقري بأسماء الأعمدة (SHEET_ALIASES) حتى لو ترتيبه مختلف أو متقسم أقسام (البوستات / الريلز…).
export const SHEET_COLS = [['date', 'التاريخ'], ['type', 'النوع'], ['shoot', 'تصميم ولا تصوير'], ['product', 'المنتج'], ['title', 'عنوان الفكرة'], ['design', 'الفكرة وشرح التصميم'],
  ['tov', 'الكلام على التصميم أو في الفيديو'], ['caption', 'الكابشن'], ['fixed', 'مراجعة الكابشن'], ['ref', 'ريفيرنس'], ['notes', 'ملاحظات'], ['state', 'الحالة (من المنصة)'], ['rid', 'رقم السطر (ماتغيّروش)']];
// عناوين بيدوّر بيها السيرفر على أعمدة الشيت (الشيتات القديمة بتتكمّل بالناقص)
export const SHEET_HEADS = { rid: 'رقم السطر', state: 'الحالة', ensure: ['الحالة (من المنصة)'] };
const SHEET_ALIASES = {
  date: ['التاريخ', 'تاريخ النشر', 'اليوم', 'date', 'publish date', 'publishing date', 'post date'], type: ['النوع', 'نوع المحتوى', 'type', 'content type'], shoot: ['تصميم ولا تصوير', 'تصوير ولا تصميم', 'التنفيذ'], product: ['المنتج', 'اسم المنتج', 'product'],
  cat: ['القسم', 'قسم المنتج', 'category'], img: ['الصورة', 'صورة المنتج'], // مساعدين للاختيار في الشيت بس، مابيتنقلوش للخطة
 
  shots: ['المشاهد المطلوبة', 'المشاهد', 'shot list', 'scenes'], goal: ['الهدف', 'goal', 'objective'],
  title: ['عنوان الفكرة', 'تايتل الفكرة', 'العنوان', 'التايتل', 'عنوان الريل', 'title', 'subtitle', 'reel title'], design: ['الفكرة وشرح التصميم', 'الفكرة', 'فكرة المحتوى', 'فكرة التصميم', 'شرح التصميم', 'السيناريو', 'design idea', 'idea', 'design', 'concept'],
  hook: ['الهوك', 'hook'], script: ['النص المنطوق', 'النص أو التعليق', 'النص', 'التعليق الصوتي', 'الاسكريبت', 'السكريبت', 'script'], tov: ['الكلام على التصميم أو في الفيديو', 'tov', 'الكلام على التصميم', 'نص التصميم'],
  caption: ['الكابشن', 'caption', 'الكابتشن'], fixed: ['مراجعة الكابشن', 'مراجعة وتصحيح', 'الكابشن بعد المراجعة', 'تصحيح الكابشن'], ref: ['ريفيرنس', 'المرجع', 'مرجع', 'reference', 'ref'], notes: ['ملاحظات', 'ملاحظة', 'notes'], rid: ['رقم السطر'], state: ['الحالة'], plink: ['لينك المنتج', 'رابط المنتج'],
};
const SECTION = [['كاروسيل', /كاروسيل|كروسيل|carousel/i], ['ريل', /ريل|فيديو|reel/i], ['ستوري', /ستوري|story/i], ['بوست', /بوست|تصميم|post/i]];
const nrm = s => String(s ?? '').replace(/[\u200e\u200f]/g, '').trim();
const cellVal = s => { const v = nrm(s); return /^[—–-]+$/.test(v) || /^#(ERROR!|REF!|N\/A|VALUE!|NAME\?|DIV\/0!|NUM!|NULL!)$/i.test(v) ? '' : v; }; // خانة فيها خطأ معادلة = فاضية
export const typeOf = s => { const v = nrm(s); return v ? (SECTION.find(([, re]) => re.test(v)) || [''])[0] : ''; };
export const colOf = head => { const hname = nrm(head).toLowerCase(); if (!hname) return null;
  if (/^مراجعة\s.*(ال|لل)كابشن/.test(hname)) return 'fixed'; // الشيتات القديمة كان فيها اسم المراجع في العنوان
  for (const [k, al] of Object.entries(SHEET_ALIASES)) if (al.some(a => hname === a.toLowerCase())) return k;
  for (const [k, al] of Object.entries(SHEET_ALIASES)) if (al.some(a => hname.startsWith(a.toLowerCase()))) return k;
  return null; };

// CSV/TSV ← جدول (بيفهم الخلايا اللي فيها سطور جديدة وعلامات تنصيص). الفاصل بيتعرف لوحده.
export function parseTable(text) {
  const s = String(text || '').replace(/^\ufeff/, ''), head = s.slice(0, 4000), n = re => (head.match(re) || []).length;
  const d = n(/\t/g) && n(/\t/g) >= n(/,/g) / 3 ? '\t' : n(/,/g) ? ',' : n(/;/g) ? ';' : '\t';
  const out = []; let row = [], cur = '', q = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) { if (c === '"') { if (s[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"' && cur === '') q = true;
    else if (c === d) { row.push(cur); cur = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && s[i + 1] === '\n') i++; row.push(cur); cur = ''; out.push(row); row = []; }
    else cur += c;
  }
  if (cur !== '' || row.length) { row.push(cur); out.push(row); }
  return out.filter(r => r.some(x => nrm(x)));
}
const ar = x => String(x).replace(/[أإآ]/g, 'ا');
// تاريخ الشيت ← YYYY-MM-DD جوه شهر الخطة: «2027-01-05»، «5/1/2027»، «5/1»، أو رقم اليوم بس
export function sheetDate(v, month) {
  const s = nrm(v).replace(/[٠-٩]/g, x => '٠١٢٣٤٥٦٧٨٩'.indexOf(x)); if (!s) return '';
  const p2 = n => String(n).padStart(2, '0'); let m;
  if ((m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) return `${m[1]}-${p2(m[2])}-${p2(m[3])}`;
  if ((m = s.match(/^(\d{1,2})[\/.\-](\d{1,2})(?:[\/.\-](\d{2,4}))?$/))) return `${m[3] ? (m[3].length === 2 ? '20' + m[3] : m[3]) : month.slice(0, 4)}-${p2(m[2])}-${p2(m[1])}`;
  // «الجمعة 1 يناير» أو «1 يناير 2027»
  if ((m = s.match(/(?:^|\s)(\d{1,2})\s+([^\d\s]+)(?:\s+(\d{4}))?$/))) { const k = MONTHS.findIndex(x => ar(x) === ar(m[2])); if (k >= 0 && +m[1] >= 1 && +m[1] <= 31) return `${m[3] || month.slice(0, 4)}-${p2(k + 1)}-${p2(m[1])}`; }
  if ((m = s.match(/^(\d{1,2})$/)) && +m[1] >= 1 && +m[1] <= 31) return `${month}-${p2(m[1])}`;
  return '';
}
// كلام القطعة في خانة واحدة على المنصة = 3 أعمدة في الشيت: النص، وTOV (هوك + دعوة)، والمشاهد المطلوبة. الهدف بيتحفظ أول سطر في الملاحظات.
const T_HOOK = 'Hook + CTA:', T_SHOTS = 'المشاهد المطلوبة للتصوير:', N_GOAL = 'الهدف: ';
export function splitTov(t) {
  let text = String(t || ''), hook = '', shots = '', i;
  const cut = mark => { i = text.startsWith(mark + '\n') ? 0 : text.indexOf('\n' + mark + '\n'); if (i < 0) return ''; const v = text.slice(i).trim().slice(mark.length).trim(); text = text.slice(0, i).trim(); return v; };
  shots = cut(T_SHOTS); hook = cut(T_HOOK);
  return { text, hook, shots };
}
export function joinTov(text, hook, shots) {
  const lines = x => String(x || '').split('\n').map(y => y.trim()).filter(Boolean), have = new Set(lines(text));
  const h = !text ? hook : lines(hook).every(x => have.has(x)) ? '' : T_HOOK + '\n' + hook; // TOV مكرر من النص: مايتكتبش مرتين
  return [text, h, shots ? T_SHOTS + '\n' + shots : ''].filter(Boolean).join('\n\n');
}
export const splitGoal = n => { const l = String(n || '').split('\n'), has = l[0].startsWith(N_GOAL); return { goal: has ? l[0].slice(N_GOAL.length).trim() : '', notes: has ? l.slice(1).join('\n').trim() : String(n || '') }; };
// جدول ← سطور مسودة. بيرجّع { rows, skipped, unknown } (unknown = أعمدة مافهمناهاش).
export function fromSheet(table, month) {
  const rows = [], unknown = new Set(); let map = null, sect = '', skipped = 0;
  for (const line of table) {
    const cells = line.map(nrm), full = cells.filter(Boolean);
    // صف عناوين تاني وسط الجدول لازم نصه عناوين على الأقل، عشان سطر كلامه بيبدأ بـ«اليوم…» مايتحسبش عناوين
    const keys = cells.map(colOf), hits = keys.filter(Boolean).length;
    if (hits >= 2 && (!map || hits * 2 >= full.length) && keys.some(k => ['caption', 'design', 'date', 'type'].includes(k))) { map = keys; cells.forEach((c, i) => { if (c && !keys[i] && !/^(م|#|رقم|no\.?|num\.?|number)$/i.test(c)) unknown.add(c); }); continue; }
    if (full.length === 1 && typeOf(full[0]) && full[0].length < 40) { sect = typeOf(full[0]); continue; }
    if (!map) continue;
    const g = {}; map.forEach((k, i) => { let v = k ? cellVal(line[i]) : ''; if (!v) return;
      if (k === 'ref' && !/https?:/.test(v) && line.links?.[i]) v = line.links[i]; // «مرجع الفكرة» كلمة عليها لينك: اللينك هو اللي يهم
      g[k] = g[k] ? g[k] + '\n' + v : v; });
    if (!(g.design || g.caption || g.tov || g.title || g.script || g.product || g.rid)) { if (full.length > 1) skipped++; continue; }
    if (g.rid && !(g.design || g.caption || g.tov || g.title || g.script || g.product || g.hook || g.fixed || g.date || g.type)) continue; // سطر المنصة اتفضّى في الشيت: مفيهوش حاجة تتنقل
    const r = blank(); r.type = typeOf(g.type) || sect || 'بوست';
    r.date = sheetDate(g.date, month); r.product = g.product || '';
    r.design = g.design || g.title || '';
    r.tov = joinTov([g.hook && r.type === 'ريل' ? 'الهوك: ' + g.hook : g.hook, g.script].filter(Boolean).join('\n'), g.tov || '', g.shots || '');
    if (r.type === 'ريل') r.subtitle = g.title || '';
    r.caption = g.fixed || g.caption || ''; r.ref = g.ref || '';
    if (r.type === 'ستوري' && !r.tov) { r.tov = r.caption; r.caption = ''; } // الستوري مالوش كابشن: كلامه بيروح «الكلام على الستوري»
    r.notes = [g.goal ? N_GOAL + g.goal.replace(/\s*\n\s*/g, ' ') : '', g.notes, g.title && r.type !== 'ريل' && g.design ? 'العنوان: ' + g.title : '', g.fixed && g.caption && g.fixed !== g.caption ? 'الكابشن قبل المراجعة:\n' + g.caption : ''].filter(Boolean).join('\n');
    if (g.rid) r.rid = g.rid;
    r.shoot = /تصوير/.test(g.shoot || '') ? 'تصوير' : /تصميم/.test(g.shoot || '') ? 'تصميم' : r.type === 'ريل' ? 'تصوير' : 'تصميم';
    rows.push(r);
  }
  return { rows, skipped, unknown: [...unknown] };
}
// سطور المسودة ← CSV بيفتح في جوجل شيت وإكسيل (BOM + CRLF)
export function toCsv(rows) {
  const q = v => { const s = String(v ?? ''); return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const line = r => SHEET_COLS.map(([k]) => q(k === 'title' ? (r.subtitle || '') : k === 'shoot' ? (r.type === 'ستوري' ? '' : r.shoot) : r[k])).join(',');
  return '\ufeff' + [SHEET_COLS.map(c => q(c[1])).join(','), ...rows.map(line)].join('\r\n') + '\r\n';
}
// دمج المرفوع مع المسودة: مفيش سطر بيتشال (قرار المالك: الرفع مايحذفش حاجة).
// السطر اللي جاي برقم سطر موجود (rid) بيحدّث نفس السطر، والباقي بيتضاف. الخانة الفاضية في الشيت مابتمسحش المكتوب هنا.
// سطر الشيت ← سطره هنا: برقمه (rid)، ولو same (السحب من شيت الشهر نفسه) والرقم ضاع عشان الخطة اتكتبت من جديد: نفس اليوم والنوع والمنتج
// (أو نفس الفكرة لو من غير منتج)، بشرط إنه واحد بس في الناحيتين
export function sheetPairs(rows, incoming, same = false) {
  const by = new Map(rows.filter(r => r.rid).map(r => [String(r.rid), r])), out = new Map();
  incoming.forEach(n => { const o = n.rid && by.get(String(n.rid)); if (o) out.set(n, o); });
  if (!same) return out;
  const key = r => { const x = norm(r.product || r.design); return x && day(r.date) && r.type ? [day(r.date), r.type, x].join('|') : ''; };
  const used = new Set(out.values()), group = l => { const m = new Map(); l.forEach(r => { const k = key(r); if (k) m.set(k, [...(m.get(k) || []), r]); }); return m; };
  const here = group(rows.filter(r => !used.has(r))), there = group(incoming.filter(n => !out.has(n)));
  there.forEach((l, k) => { const o = here.get(k); if (l.length === 1 && o?.length === 1) out.set(l[0], o[0]); });
  return out;
}
const TEXTS = ['design', 'tov', 'caption', 'subtitle'];
// قبل السحب أو الرفع: noCap = سطور هتفضل من غير كابشن بعده (عددها لكل نوع)، kept = سطور فيها خانة فاضية في الشيت ومكتوبة هنا (اللي هنا بيفضل)
export function sheetGaps(rows, incoming, same = false) {
  const pair = sheetPairs(rows, incoming, same), noCap = {}; let kept = 0;
  incoming.forEach(n => { const o = pair.get(n), type = n.type || o?.type;
    if (o && TEXTS.some(f => !n[f] && o[f])) kept++;
    if (uploadable([{ ...n, type }]).length && noCaption(type, n.caption || o?.caption)) noCap[type] = (noCap[type] || 0) + 1; });
  return { noCap, kept };
}
// الإرسال من جديد بيبدّل اللي عند المراجعة: أرقام السطور اللي قطعتها عليها كلام (كابشن أو فكرة أو نص) والسطر هنا فاضي منه
export function lostText(rows, items, base = 0) {
  const by = new Map(items.map(i => [parseInt(String(i.id).split('-').pop(), 10), i])), out = []; let n = base;
  rows.forEach((r, k) => { if (!uploadable([r]).length) return; const at = by.get(++n), same = items.filter(x => day(x.publish_date) === day(r.date) && x.content_type === r.type && norm(x.product) === norm(r.product));
    const i = same.includes(at) ? at : same.length === 1 ? same[0] : null; if (!i) return; // الأرقام بتتزحزح لو اتضاف سطر في النص
    const t = pieceText(i); if (['caption', 'design', 'tov'].some(f => hasF(r.type, f) && t[f].trim() && !String(r[f] || '').trim())) out.push(k + 1); });
  return out;
}
export function mergeSheet(rows, incoming, same = false) {
  const pair = sheetPairs(rows, incoming, same), add = [];
  for (const n of incoming) {
    const old = pair.get(n);
    if (!old) { add.push(n); continue; }
    // خطة متلصقة فوق سطر تلقائي: النوع اتغير، فـ«تصميم/تصوير» والملاحظة الباقيين في الصف بتوع السطر القديم مش بتوعها
    const other = n.type && old.type && n.type !== old.type, over = old.auto && (other || (n.date && n.date !== old.date));
    if (over) { if (other) n.shoot = n.type === 'ريل' ? 'تصوير' : 'تصميم'; if (n.notes === old.notes) n.notes = ''; old.notes = ''; delete old.tag; }
    if (old.auto && uploadable([n]).length) delete old.auto;
    for (const f of PL_F) if (n[f] && !(f === 'shoot' && !n.type)) old[f] = n[f];
  }
  const out = [...rows, ...add];
  return out.map((r, i) => [r, i]).sort((a, b) => (a[0].date || '9999').localeCompare(b[0].date || '9999') || a[1] - b[1]).map(x => x[0]);
}
// أوراق الملف المرفوع ← سطور: كل ورقة لوحدها، واسم الورقة بيحدد النوع لو كان «ريلز» أو «بوستات»
export function fromSheets(sheets, month) {
  const l = sheets.map(s => fromSheet([[s.name || ''], ...s.rows], month));
  return { rows: l.flatMap(x => x.rows), skipped: l.reduce((a, x) => a + x.skipped, 0), unknown: [...new Set(l.flatMap(x => x.rows.length ? x.unknown : []))] };
}
// الملف المرفوع مكان السطور الفاضية اللي «وزّع الشهر» عملها: السطر بيملا الفاضي اللي في نفس يومه (ونفس النوع الأول)،
// واللي يفضل فاضي وتلقائي بيتشال (مفيهوش كلام). أي سطر مكتوب بيفضل زي ما هو.
export function fillEmpty(rows, incoming) {
  const empty = r => !!r.type && !uploadable([r]).length, by = new Set(rows.map(r => r.rid).filter(Boolean)), used = new Set(), fresh = [];
  const kept = rows.map(r => ({ ...r }));
  for (const n of incoming) {
    const free = n.rid && by.has(n.rid) || !n.date ? null : [r => r.type === n.type, () => true].map(f => kept.find(r => empty(r) && !used.has(r) && r.date === n.date && f(r))).find(Boolean);
    if (!free) { fresh.push(n); continue; }
    const { rid, tag } = free; Object.assign(free, n, { rid: n.rid || rid, tag }); delete free.auto; used.add(free);
  }
  const left = kept.filter(r => !(r.auto && empty(r) && !(r.rid && fresh.some(n => n.rid === r.rid))));
  return { rows: mergeSheet(left, fresh), filled: used.size, dropped: kept.length - left.length };
}
export const newRid = () => 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
// سطور المسودة ← صفوف جوجل شيت (نفس أعمدة القالب)
export const sheetHeader = () => SHEET_COLS.map(c => c[1]);
export const toSheetRows = rows => rows.map(r => SHEET_COLS.map(([k]) => String((k === 'title' ? r.subtitle : k === 'shoot' ? (r.type === 'ستوري' ? '' : r.shoot) : r[k]) ?? '')));
// رقم الشيت من لينكه
export const sheetIdOf = u => (String(u || '').match(/\/spreadsheets\/d\/([\w-]{20,})/) || [])[1] || '';

// ===== شكل جوجل شيت الخطة (شكل اختاره المالك 31-12): جدول واحد مترتب حسب النوع ثم الأيام، 14 عمود للكاتب، وبعدهم أعمدة المنصة بلون مختلف =====
export const G_COLS = [['date', 'التاريخ', 120], ['type', 'نوع المحتوى', 90], ['cat', 'القسم', 130], ['product', 'المنتج أو المجموعة', 180], ['img', 'الصورة', 80], ['design', 'فكرة المحتوى', 260], ['script', 'النص أو التعليق الصوتي (هوك 3 ثواني + مشاهد)', 280],
  ['shots', 'المشاهد المطلوبة للتصوير والتوقيت التقريبي', 280], ['goal', 'الهدف من المحتوى', 180], ['tov', 'TOV (Hook + CTA)', 200], ['caption', 'الكابشن', 300], ['plink', 'رابط المنتج', 130], ['ref', 'ريفيرنس', 130], ['shoot', 'التنفيذ', 90],
  ['title', 'عنوان الريل', 160], ['fixed', 'مراجعة الكابشن', 260], ['notes', 'ملاحظات واقتراحات', 200], ['state', 'الحالة (من المنصة)', 160], ['rid', 'رقم السطر (ماتغيّروش)', 110]];
export const G_STYLE = { title: '#16232e', head: '#1f4457', own: '#5b6b75', alt: '#f4f7f9', line: '#d6dee3', chips: { 'بوست': '#a6743c', 'ريل': '#2f6f8f', 'ستوري': '#7a5c8e', 'كاروسيل': '#3f7d5f' } };
const gi = k => G_COLS.findIndex(c => c[0] === k);
const SHEET_DAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
export const sheetDay = d => /^\d{4}-\d{2}-\d{2}$/.test(day(d)) ? `${SHEET_DAYS[new Date(day(d) + 'T12:00:00Z').getUTCDay()]} ${+day(d).slice(8)} ${MONTHS[+day(d).slice(5, 7) - 1]}` : String(d || '');
export const sheetDays = month => Array.from({ length: new Date(Date.UTC(+month.slice(0, 4), +month.slice(5, 7), 0)).getUTCDate() }, (_, i) => sheetDay(`${month}-${String(i + 1).padStart(2, '0')}`));
// سطور المسودة ← { title, header, sections: [{ name: '', rows }], cols, style, widths, own (أول عمود من أعمدة المنصة), spare }
// prods: منتجات المتجر، عشان قسم المنتج المكتوب يظهر جنبه
export function sheetLayout(rows, title, prods = []) {
  const catOf = new Map(prods.map(p => [p.name, p.cat]));
  const cell = (r, k) => { const t = splitTov(r.tov), n = splitGoal(r.notes);
    return k === 'date' ? sheetDay(r.date) : k === 'cat' ? catOf.get(r.product) || '' : k === 'script' ? t.text : k === 'tov' ? t.hook : k === 'shots' ? t.shots : k === 'goal' ? n.goal : k === 'notes' ? n.notes : k === 'title' ? r.subtitle
      : k === 'shoot' ? (r.type === 'ستوري' ? '' : r.shoot) : ['img', 'plink', 'fixed', 'state'].includes(k) ? '' : r[k]; };
  // حسب النوع (بوست، ريل، …) وجوه كل نوع بترتيب الأيام
  const ord = r => (PL_TYPES.indexOf(r.type) + 1) || 99;
  const sorted = [...rows].sort((a, b) => ord(a) - ord(b) || (day(a.date) || '9999').localeCompare(day(b.date) || '9999'));
  return { title, header: G_COLS.map(c => c[1]), spare: 15, style: G_STYLE, widths: G_COLS.map(c => c[2]), own: gi('title'),
    sections: [{ name: '', rows: sorted.map(r => G_COLS.map(([k]) => String(cell(r, k) ?? ''))) }],
    cols: { date: gi('date'), type: gi('type'), cat: gi('cat'), product: gi('product'), img: gi('img'), plink: gi('plink'), shoot: gi('shoot'), rid: gi('rid') } };
}
// قوايم الاختيار في الشيت: { رقم العمود: القيم }
export const sheetLists = (L, month, prods = []) => ({ [L.cols.date]: sheetDays(month), [L.cols.type]: PL_TYPES, [L.cols.shoot]: ['تصميم', 'تصوير'], [L.cols.cat]: [...new Set(sheetProducts(prods).map(p => p[0]))].filter(Boolean) });
// الشيت المتولّد كجدول واحد (زي ما السحب بيرجّعه): للاختبار والوضع التجريبي
export const layoutTable = L => [[L.title], L.header, ...L.sections.flatMap(s => [...(s.name ? [[s.name]] : []), ...s.rows])];
// منتجات الكتالوج لتاب «المنتجات» في الشيت: [القسم، الاسم، اللينك، الصورة] مترتبة بالقسم
export const sheetProducts = prods => [...prods].sort((a, b) => a.cat.localeCompare(b.cat, 'ar') || a.name.localeCompare(b.name, 'ar'))
  .map(p => [p.cat, p.name, /^https:\/\//.test(p.url || '') ? p.url : '', /^https:\/\//.test(p.img || '') ? p.img : '']);
