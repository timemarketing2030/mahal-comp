// نسخة تلقائية من functions/src/work-chat.js. ماتعدّلش هنا: عدّل الأصل وشغّل node functions/sync-shared.mjs
// الشغل جوه شات المهمة وشات قطعة الاستوديو: بنود التعديل (بيتعلّم عليها «اتعمل»)، النسخة الجديدة بقبل وبعد، العلامات على الصورة، وملخص الاعتماد.
// من غير firebase: السيرفر والواجهة والوضع التجريبي نفس المنطق. البنود على مستند الشات نفسه (chats/<id>.edits) عشان تبان لحظي للكل.
// بند = { id, n, text, by, byName, at, round, done?, doneBy?, doneName?, file?, img?, thumb?, x?, y? }، وx وy نسبة من الصورة (0 لـ 1)
// رسالة الشغل = m.work: { k: 'edits', ids } | { k: 'ver', n, files, old, more? } | { k: 'ok', rounds, texts, more? }

export const MAX_EDITS = 40, MAX_ASK = 20, MAX_LINE = 400, MAX_SHOW = 12;
const clean = s => String(s || '').replace(/\s+/g, ' ').trim();
// كلام المعتمد ← بنود: كل سطر بند، من غير الشرط والأرقام اللي في أوله. سطر عنوان («التعديلات:») مش بند
export function linesOf(note) {
  const l = String(note || '').split('\n').map(x => clean(x).replace(/^(?:[•*▪◦-]\s*|[0-9٠-٩]{1,2}\s*[-.)ـ:]\s+)/, '').trim()).filter(Boolean);
  const real = l.filter(x => !/[:：]$/.test(x)), out = real.length ? real : l;
  return (out.length > MAX_ASK ? [...out.slice(0, MAX_ASK - 1), out.slice(MAX_ASK - 1).join(' · ')] : out).map(x => x.slice(0, MAX_LINE));
}
// العلامات اللي على الصور: لازم الملف يكون من شغل المهمة، والكلام مكتوب. لينك الصورة بييجي من الملف نفسه مش من المتصفح
export function cleanPins(pins, files = []) {
  const at = v => Math.round(Number(v) * 1e4) / 1e4, by = new Map(files.map(f => [String(f.id), f]));
  return (Array.isArray(pins) ? pins : []).slice(0, MAX_ASK).flatMap(p => {
    const f = by.get(String(p?.file || '')), text = clean(p?.text).slice(0, MAX_LINE), x = at(p?.x), y = at(p?.y);
    return f && text && x >= 0 && x <= 1 && y >= 0 && y <= 1 ? [{ text, file: String(f.id), x, y, ...picOf(f) }] : [];
  });
}
const https = u => (/^(https:|data:image\/)/.test(String(u || '')) ? String(u) : '');
const picOf = f => { const img = https(f.view) || (/^image\//.test(f.type || f.mime || '') ? https(f.url) : ''), thumb = https(f.thumb); return { ...(img ? { img } : {}), ...(thumb ? { thumb } : {}) }; };
// الكلام اللي بيروح في الإشعار ومهمة الموظف: البنود كلها سطر سطر
export const noteOf = l => l.map(x => '• ' + x.text).join('\n');
// طلب التعديل كله: العلامات الأول وبعدها السطور المكتوبة. { list, note }
export function askOf({ note = '', pins = [] } = {}, files = []) {
  const p = cleanPins(pins, files), seen = new Set(p.map(x => x.text)), list = [...p, ...linesOf(note).filter(t => !seen.has(t)).map(text => ({ text }))].slice(0, MAX_ASK);
  return { list, note: p.length ? noteOf(list) : String(note || '').trim() };
}
export const editsOf = c => (Array.isArray(c?.edits) ? c.edits : []);
export const editsLeft = l => (l || []).filter(e => !e.done).length;
// بنود جديدة على القديمة: الترقيم بيكمّل، ولو زادوا عن الحد بيخرج أقدم اللي اتعمل. back = القطعة أو المهمة رجعت (دورة جديدة)
export function addEdits(c, list, me, now, { back = false } = {}) {
  const old = editsOf(c), round = (c?.rounds || 0) + (back ? 1 : 0), top = Math.max(0, ...old.map(e => e.n || 0));
  const fresh = list.map((x, i) => ({ ...x, id: `e${round}-${top + i + 1}`, n: top + i + 1, by: me.email, byName: me.name || me.email, at: now, round }));
  let all = [...old, ...fresh];
  for (const e of old) { if (all.length <= MAX_EDITS) break; if (e.done) all = all.filter(x => x !== e); }
  return { up: { edits: all.slice(-MAX_EDITS), rounds: round }, fresh };
}
// «اتعمل» أو رجوع فيها
export function markEdit(c, id, on, me, now) {
  const l = editsOf(c); if (!l.some(e => e.id === id)) throw new Error('التعديل ده مابقاش موجود. حدّث الصفحة.');
  return l.map(e => { if (e.id !== id) return e; const { done, doneBy, doneName, ...x } = e; return on ? { ...x, done: now, doneBy: me.email, doneName: me.name || me.email } : x; });
}
// المعتمد تراجع عن إرجاعه: بنود الدورة دي بتتشال
export const dropRound = c => ({ edits: editsOf(c).filter(e => e.round !== c.rounds), rounds: Math.max(0, (c.rounds || 0) - 1) });

// ───────── قبل وبعد ─────────
const LIGHT = ['id', 'name', 'type', 'mime', 'url', 'thumb', 'view', 'w', 'h', 'slot', 'at', 'link'];
export const lightFile = f => Object.fromEntries(LIGHT.filter(k => f[k] != null && f[k] !== '').map(k => [k, f[k]]));
const kind = f => String(f.type || f.mime || '').split('/')[0];
// كل ملف جديد والقديم اللي جه بداله: نفس المقاس (بنر)، وإلا نفس الاسم، وإلا نفس النوع بالترتيب
export function pairFiles(old = [], files = []) {
  const left = [...old], take = f => { const i = left.findIndex(f); return i < 0 ? null : left.splice(i, 1)[0]; }, sure = files.map(f => take(o => (f.slot && o.slot === f.slot) || (o.name && o.name === f.name)));
  return files.map((f, i) => ({ now: f, was: sure[i] || take(o => kind(o) === kind(f)) }));
}
// رسالة النسخة: n = رقمها، files = اللي اتبعت، old = اللي اتشال بداله
export function verWork(n, files, old = []) {
  return { k: 'ver', n, files: files.slice(0, MAX_SHOW).map(lightFile), old: old.slice(0, MAX_SHOW).map(lightFile), ...(files.length > MAX_SHOW ? { more: files.length - MAX_SHOW } : {}) };
}
export const verText = (n, what = 'الشغل') => n > 1 ? `📤 نسخة ${n} من ${what}، ومستنية الاعتماد` : `📤 ${what} اتبعت، ومستني الاعتماد`;

// ───────── ملخص الاعتماد ─────────
export const timesText = n => (n === 1 ? 'مرة' : n === 2 ? 'مرتين' : `${n} ${n <= 10 ? 'مرات' : 'مرة'}`);
export function wrapOf(c, rounds = c?.rounds || 0) {
  const l = editsOf(c).map(e => (e.text.length > 70 ? e.text.slice(0, 69) + '…' : e.text)), max = 6;
  return { rounds: Math.max(rounds, 0), texts: l.slice(0, max), ...(l.length > max ? { more: l.length - max } : {}) };
}
export const wrapHead = w => (w.rounds ? `اتعدّلت ${timesText(w.rounds)}` : w.texts?.length ? 'اتعدّلت من غير ما ترجع' : 'اتعتمدت من أول مرة من غير تعديل');
export const wrapLine = w => wrapHead(w) + (w.texts?.length ? ': ' + w.texts.join(' · ') : '') + (w.more ? ` و${w.more} كمان` : '');
