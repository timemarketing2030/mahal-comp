// نقل داتا الاستوديو من النظام القديم لقاعدة المنصة (مدير النظام بس): نسخ بنفس المعرّفات، من غير مسح أي حاجة من القديم.
// بيتعاد بأمان (بيكتب فوق نفس المستندات). بعد النقل: «إدارة البراند ← إعدادات مدير النظام ← استوديو المحتوى ← الاستوديو جوه المنصة».
import { h } from '../../core/ui.js';
import { remoteDb } from '../../core/remote.js';
import { uiConfirm, uiError } from '../../core/dialog.js';

const COLS = [['rows', 'الأفكار والخطة والكامبينات والفريق'], ['results', 'نتائج المنشورات'], ['settings', 'الإعدادات'], ['chatMeta', 'غرف الشات'], ['reads', 'علامات القراية'], ['chat', 'رسايل الشات']];
// Timestamp ← نص ISO (الدالة بتستقبل JSON)
const plain = v => v?.toDate ? v.toDate().toISOString() : Array.isArray(v) ? v.map(plain) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, plain(x)])) : v;
// دفعات على قد الحجم: 200 مستند أو ~2 ميجا (رسايل الشات ممكن يبقى فيها مرفقات)
export function chunks(docs, maxN = 200, maxBytes = 2e6) {
  const out = []; let cur = [], size = 0;
  for (const d of docs) { const n = JSON.stringify(d).length; if (cur.length && (cur.length >= maxN || size + n > maxBytes)) { out.push(cur); cur = []; size = 0; } cur.push(d); size += n; }
  if (cur.length) out.push(cur); return out;
}

export async function render(ctx) {
  const { store, brand } = ctx, log = h('div', { class: 'small', style: 'line-height:2' });
  const say = t => log.append(h('div', {}, t));
  const go = h('button', { class: 'btn primary', onclick: async () => {
    if (!await uiConfirm('ننقل داتا الاستوديو للمنصة؟\nهننسخ الأفكار والخطة والكامبينات والفريق والشات والنتايج من الاستوديو القديم. القديم مش هيتغير، ولو اتنقلت قبل كده هتتحدّث.', { ok: 'انقل' })) return;
    go.disabled = true; log.replaceChildren();
    try {
      const R = await remoteDb(store, 'studio'); // القديم دايمًا (من غير brand)
      for (const [col, name] of COLS) {
        const docs = (await R.list(col).catch(() => [])).map(plain);
        let n = 0;
        for (const part of chunks(docs)) { n += (await store.call('studio', { brandId: brand.id, action: 'import', payload: { col, docs: part } })).written; }
        say(`✅ ${name}: ${n} من ${docs.length}`);
      }
      const [old, now] = await Promise.all([R.list('rows'), store.mdocs(brand.id, 'studio', 'rows')]);
      say(old.length === now.length ? `🟢 المطابقة: ${now.length} صف هنا = ${old.length} في القديم.` : `🟠 العدد مختلف: ${now.length} هنا و${old.length} في القديم. عيد النقل.`);
    } catch (e) { uiError(e.message || String(e)); } finally { go.disabled = false; }
  } }, '🚚 انقل الداتا دلوقتي');
  return h('div', { class: 'card' }, h('h3', {}, '🚚 نقل الاستوديو للمنصة'),
    h('p', { class: 'muted small' }, brand.modules?.content?.native ? 'الاستوديو شغال من المنصة. ماتنقلش تاني إلا لو لسه حد بيشتغل على القديم، عشان النقل بيكتب فوق اللي هنا.' : 'الخطوة الأولى قبل قفل التطبيق القديم. انقل، وبعدها فعّل «الاستوديو جوه المنصة» من الإدارة، ولو الفريق اشتغل على القديم بين الخطوتين عيد النقل.'),
    go, log);
}
