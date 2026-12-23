// نقل بيانات المبيعات من التطبيق القديم لقاعدة المنصة (مدير النظام بس). النسخ نفسه على السيرفر (functions/src/sales-move.js)،
// والشاشة بتمشي قسم قسم وبتعرض المطابقة. القديم مابيتمسحش منه حاجة.
import { h } from '../../core/ui.js';
import { uiConfirm, uiError } from '../../core/dialog.js';
import { salesNative } from '../../core/remote.js';

export const COLS = { config: 'إعدادات الفريق', customers: 'العملاء', owners: 'أصحاب الأرقام', contacts: 'التواصل', proofs: 'صور وفويسات الإثبات', carts: 'السلات', followups: 'مكالمات الرضا', leads: 'المتابعات', plans: 'خطط الأيام', sends: 'رسايل اتفتحت', replies: 'الردود المحوّلة', stats: 'عدّادات اليوم', dayreports: 'تقارير الأيام', pace: 'حماية رقم الواتساب' };
const num = n => Number(n || 0).toLocaleString('en-US');

export function moveView({ store, brand }) {
  const native = salesNative(brand), log = h('p', { class: 'small', role: 'status' }), table = h('div', { class: 'table-wrap' });
  const call = (action, x = {}) => store.call('salesMove', { brandId: brand.id, action, ...x });
  const count = async () => {
    const r = await call('count'), bad = r.rows.filter(x => x.old !== x.now);
    table.replaceChildren(h('table', {}, h('thead', {}, h('tr', {}, ['البيانات', 'في القديم', 'في المنصة', ''].map(x => h('th', {}, x)))),
      h('tbody', {}, r.rows.map(x => h('tr', {}, h('td', {}, COLS[x.col] || x.col), h('td', {}, num(x.old)), h('td', {}, num(x.now)), h('td', {}, x.old === x.now ? '✅' : native ? '' : '🟠'))))));
    return bad;
  };
  const go = h('button', { class: 'btn primary', onclick: async () => {
    if (!await uiConfirm(native ? 'تنسخ اللي اتكتب في القديم بعد التحويل؟\nالشغل اللي اتعمل على المنصة مش هيتغير.' : 'تنقل بيانات المبيعات للمنصة؟\nهتتنسخ من التطبيق القديم من غير ما يتمسح منه حاجة، والفريق يفضل شغال عادي. سيب الصفحة مفتوحة لحد ما يخلص.', { ok: native ? 'انسخ الجديد' : 'انقل' })) return;
    go.disabled = true;
    try {
      await call('start'); let total = 0;
      for (const [col, name] of Object.entries(COLS)) {
        let after = null, read = 0;
        do { const r = await call('copy', { col, after }); after = r.after; read += r.read; total += r.copied; log.textContent = `بينقل ${name}… ${num(read)}`; } while (after);
      }
      await call('finish'); const bad = await count();
      log.textContent = native ? `✅ خلص. اتنسخ ${num(total)} مستند جديد من القديم.` : bad.length ? `🟠 خلص، بس العدد مختلف في: ${bad.map(x => COLS[x.col]).join('، ')}. لو الفريق كان شغال وقت النقل ده طبيعي، دوس «انقل» تاني.` : `🟢 خلص والعدد مطابق في كل الأقسام (${num(total)} مستند اتنسخ).`;
    } catch (e) { log.textContent = '⚠️ النقل وقف. دوس تاني وهيكمّل.'; uiError(e.message || String(e)); } finally { go.disabled = false; }
  } }, native ? '🔁 انسخ اللي اتكتب في القديم بعد التحويل' : '🚚 انقل البيانات');
  log.textContent = 'بيعدّ…'; count().then(() => { log.textContent = ''; }).catch(e => { log.textContent = '⚠️ ' + (e.message || e); });
  return h('div', { class: 'card' }, h('h3', {}, '🚚 نقل بيانات المبيعات للمنصة'),
    h('p', { class: 'muted small' }, native ? 'المبيعات شغالة من قاعدة المنصة. الزرار ده لو حد فضل فاتح صفحة قديمة وكتب في التطبيق القديم بعد التحويل.' : 'الخطوات: انقل، اتأكد إن العدد مطابق، وبعدها فعّل «بيانات المبيعات جوه المنصة» من الإدارة ← البراند ← إعدادات المبيعات. انقل مرة أخيرة قبل التفعيل على طول، في وقت الفريق مش شغال فيه.'),
    go, log, table);
}
