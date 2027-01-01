// بيجمع سجلات الشغل لـ teamTask/teamWork (المالك ومدير النظام بس). العدّ نفسه في team-work.js.
import { counter, EVENT_TYPES } from './team-work.js';
import { salesReader, nativeFs, salesOn, salesNative, repCounts } from './sales-db.js';

const KEEP = 5 * 60e3, seen = new Map();
const quiet = (what, p) => p.catch(e => { console.warn('teamWork', what, e.message); return []; });
// صفوف استوديو المنصة: أول صف في كل شيت هو العناوين (نفس piecesFrom في الواجهة)
export function sheetRows(rows, s) {
  const l = rows.filter(r => r.s === s).sort((a, b) => (+a.o || 0) - (+b.o || 0)), head = l.shift()?.v || [];
  return l.filter(r => r.v?.[0]).map(r => Object.fromEntries(head.map((k, i) => [k, r.v[i] ?? ''])));
}

export async function teamWork({ db, WS, brandIds, from, to }) {
  const key = [from, to, ...brandIds.slice().sort()].join('|'), old = seen.get(key);
  if (old && Date.now() - old.at < KEEP) return old.out;
  const docs = async q => (await q.get()).docs.map(d => ({ id: d.id, ...d.data() }));
  const C = counter({ members: (await docs(db.collection(`${WS}/members`).select('name', 'email'))).map(m => ({ name: m.name, email: m.id })), from, to });
  // براند براند عشان الذاكرة: سجل القطع كبير وبيتحوّل لأرقام على طول
  for (const id of brandIds) {
    const base = `${WS}/brands/${id}`, mods = (await db.doc(base).get()).data()?.modules || {}, studio = mods.content;
    const own = !!studio && !!(studio.native || !studio.legacyUrl), sells = salesOn(mods.sales) && salesNative(mods.sales);
    const [rows, bundles, sales] = await Promise.all([
      own ? quiet('studio', docs(db.collection(`${base}/m/studio/rows`).where('s', 'in', ['الأفكار', 'الفريق', 'الكامبينات']).select('s', 'o', 'v'))) : [],
      quiet('bundles', docs(db.collection(`${base}/bundles`).select('pack', 'orders'))),
      sells ? quiet('sales', repCounts(salesReader(nativeFs(db, WS, id)), from, to)) : [],
    ]);
    C.brand({ id, pieces: sheetRows(rows, 'الأفكار'), camps: sheetRows(rows, 'الكامبينات'), team: rows.filter(r => r.s === 'الفريق').map(r => r.v || []), bundles, sales: Object.fromEntries(sales) });
  }
  const start = new Date(from + 'T00:00:00+03:00'), ids = new Set(brandIds), mine = x => !x.brandId || ids.has(x.brandId);
  // النوع بس في الشرط: فلترة النوع مع الوقت محتاجة index مركّب، والأنواع دي حركتها قليلة
  const [events, tasks] = await Promise.all([
    quiet('events', docs(db.collection(`${WS}/events`).where('type', 'in', EVENT_TYPES).select('type', 'by', 'brandId', 'text', 'at', 'result'))),
    quiet('tasks', docs(db.collection(`${WS}/tasks`).where('doneAt', '>=', start).select('assignee', 'brandId', 'done', 'doneAt', 'cancelled', 'reworks'))),
  ]);
  C.events(events.filter(mine)); C.tasks(tasks.filter(mine));
  const out = { from, to, people: C.people };
  if (seen.size > 20) seen.clear();
  seen.set(key, { at: Date.now(), out });
  return out;
}
