// الخطة الشهرية في استوديو المحتوى: المنطق الصافي (من غير واجهة) عشان يتجرب لوحده.
// نفس قواعد الاستوديو: المسودة سطور (PL_F)، والإرسال بيحوّلها لشكل الرفع (planUpload)، والجمعة والتاريخ برّه الشهر ممنوعين.
export const PL_F = ['date', 'type', 'product', 'design', 'tov', 'caption', 'subtitle', 'ref', 'shoot', 'notes'];
export const PL_TYPES = ['بوست', 'ريل', 'ستوري', 'كاروسيل'];
export const SH_DRAFT = 'مسودات الخطة', SH_ARCH = 'أرشيف الخطط';
// الخانات اللي بتظهر حسب النوع
export const PL_TF = {
  'بوست': [['design', 'فكرة التصميم'], ['tov', 'الكلام على التصميم'], ['caption', 'الكابشن']],
  'ريل': [['design', 'فكرة الريل / السيناريو'], ['tov', 'الكلام اللي في الفيديو'], ['subtitle', 'عنوان الريل'], ['caption', 'الكابشن']],
  'ستوري': [['design', 'فكرة الستوري'], ['tov', 'الكلام على الستوري']],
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
export const draftRows = rows => rows.map(r => { const o = blank(); PL_F.forEach(f => { o[f] = r[f] || o[f]; }); o.date = day(o.date); if (r.idea_id) o.idea_id = r.idea_id; return o; });

// حالة خطة الشهر من قطع الاستوديو: none | plan_draft | plan_review | plan_ok | live (اتعتمدت واتوزعت)
export function planState(ideas, month) {
  const items = ideas.filter(i => String(i.plan) === month);
  if (!items.length) return { state: 'none', items };
  const st = String(items[0].stage);
  return { state: ['plan_draft', 'plan_review', 'plan_ok'].includes(st) ? st : 'live', items };
}
// قطع الخطة ← سطور بشكل المسودة (لو الخطة اترفعت من شيت ومفيش مسودة)
export function itemsAsRows(items, draft = []) {
  return items.map(i => { const n = parseInt(String(i.id).split('-').pop(), 10), x = draft.find(r => Number(r.n) === n) || {};
    return { date: day(i.publish_date), type: i.content_type, product: i.product, design: x.design || i.final_idea, tov: x.tov || '', caption: i.caption || i.brief || x.caption || '',
      subtitle: x.subtitle || '', ref: x.ref || i.link || '', shoot: String(i.needs_shoot) === 'لا' ? 'تصميم' : 'تصوير', notes: x.notes || i.how_to_apply || '' }; });
}

const norm = s => String(s || '').replace(/[ً-ٟـ]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').toLowerCase().replace(/\s+/g, ' ').trim();
// تنبيهات السطر: [نوع، نص] — bad بيوقف الإرسال، warn اقتراح
export function hints(rows, k, month, today) {
  const r = rows[k], out = [];
  if (!r.type && filled(r)) out.push(['bad', '🧩 اختار النوع']);
  const d = day(r.date);
  if (d) {
    if (d.slice(0, 7) !== month) out.push(['bad', '📅 التاريخ مش في ' + monthName(month)]);
    else if (isFriday(d)) out.push(['bad', '📅 يوم جمعة: اختار يوم تاني']);
    else if (today && d < today) out.push(['warn', '📅 التاريخ ده فات']);
    const same = rows.filter((x, j) => j !== k && day(x.date) === d).length;
    if (same >= 2) out.push(['warn', `📅 فيه ${same + 1} منشورات في نفس اليوم`]);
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
  return rows.filter(r => r.type && (r.design || r.tov || r.caption || r.product)).map(r0 => {
    const r = { ...r0 }; ['design', 'tov', 'caption', 'subtitle'].forEach(f => { if (!hasF(r.type, f)) r[f] = ''; });
    const extra = [r.tov && ('الكلام على التصميم (Tov):\n' + r.tov), r.subtitle && ('عنوان الريل: ' + r.subtitle), r.design && ('فكرة التصميم: ' + r.design), r.ref && ('المرجع: ' + r.ref)].filter(Boolean).join('\n\n');
    return { date: day(r.date), type: r.type, product: r.product, idea: r.design || first(r.tov) || r.subtitle || first(r.caption), caption: r.caption, script: extra, ref: r.ref, shoot: r.shoot, notes: r.notes };
  });
}
// ليه الخطة ماينفعش تتبعت دلوقتي ('' = تمام)
export function sendError(rows, month) {
  if (!toUpload(rows).length) return 'الخطة فاضية';
  const at = f => rows.map((r, k) => [r, k]).filter(([r]) => f(r)).map(([, k]) => k + 1).join('، ');
  const noT = at(r => !r.type && filled(r));
  if (noT) return 'اختار النوع في سطر ' + noT;
  const bad = at(r => r.type && r.type !== 'ستوري' && (!day(r.date) || day(r.date).slice(0, 7) !== month || isFriday(day(r.date))));
  if (bad) return 'صلّح التاريخ في سطر ' + bad + ' (فاضي أو برّه الشهر أو جمعة)';
  const st = at(r => r.type === 'ستوري' && day(r.date) && (day(r.date).slice(0, 7) !== month || isFriday(day(r.date))));
  if (st) return 'صلّح تاريخ الستوري في سطر ' + st + ' (برّه الشهر أو جمعة)';
  const noIdea = at(r => r.type && filled(r) && !toUpload([r]).some(u => u.idea));
  return noIdea ? 'اكتب الفكرة أو الكابشن في سطر ' + noIdea : '';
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
