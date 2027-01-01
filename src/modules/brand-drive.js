// إدارة البراند ← «درايف البراند»: يربط حساب جوجل بتاعه، فملفاته الجديدة تنزل عنده، ويغيّر الحساب، وينسخ القديم. السيرفر: functions/src/brand-drive.js
import { h, card } from '../core/ui.js';
import { opener } from './brand-links.js';
import { uiConfirm, uiError } from '../core/dialog.js';

const when = iso => iso ? new Date(iso).toLocaleString('ar-EG', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '—';
const GB = 1024 ** 3, size = n => n >= 1024 * GB ? `${(n / 1024 / GB).toFixed(1)} تيرا` : n >= GB ? `${(n / GB).toFixed(1)} جيجا` : `${Math.round(n / 1024 ** 2)} ميجا`;
const files = n => n === 1 ? 'ملف واحد' : n === 2 ? 'ملفين' : `${n} ${n >= 3 && n <= 10 ? 'ملفات' : 'ملف'}`;
const DIRS = [['folder', '📁 فولدر البراند'], ['products', '🖼️ صور المنتجات'], ['content', '🎬 المحتوى'], ['backup', '🗄️ الباك أب'], ['copySheet', '🗂️ نسخة الباك أب']];
export const moving = m => m?.state === 'run' || m?.state === 'link';
// سطر الحالة على كارت الصفحة
export const driveLine = b => { const d = b.storage?.drive, q = d?.quota; if (!d) return { ok: false, text: 'على درايف المنصة' };
  return d.error ? { warn: true, text: 'محتاج يتربط تاني' } : q?.limit && q.used / q.limit >= .9 ? { warn: true, text: 'المساحة قربت تخلص' } : { ok: true, text: 'مربوط' }; };

function notice() {
  const q = new URLSearchParams(location.search), v = q.get('drive'); if (!v) return null;
  history.replaceState(null, '', location.pathname + location.hash);
  return h('p', { class: v === 'ok' ? 'small ok' : 'small err' }, v !== 'ok' ? `⚠️ الربط ماكملش: ${q.get('m') || ''}` : q.get('moving') ? '✅ الدرايف اتغيّر، والملفات القديمة بتتنسخ عليه دلوقتي.' : '✅ الدرايف اتربط، وأي ملف جديد هينزل عليه.');
}
function bar(q) {
  if (!q) return null; if (!q.limit) return h('p', { class: 'muted small' }, `المستعمل ${size(q.used)}، والمساحة مفتوحة.`);
  const pct = Math.min(100, Math.round(q.used / q.limit * 100)), hot = pct >= 90;
  return h('div', { class: 'bd-q' }, h('div', { class: 'bd-bar' + (hot ? ' hot' : ''), role: 'progressbar', 'aria-valuenow': String(pct), 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-label': 'مساحة الدرايف' }, h('i', { style: `inline-size:${pct}%` })),
    h('small', { class: hot ? 'err' : 'muted' }, `${hot ? '⚠️ ' : ''}المستعمل ${size(q.used)} من ${size(q.limit)} (${pct}%)`), hot ? h('p', { class: 'small' }, 'لو اتملى الرفع هيقف. كبّر مساحة نفس الحساب من جوجل ومش هتحتاج تعمل حاجة هنا، أو غيّر الدرايف لحساب تاني.') : null);
}

export async function driveView({ store, brand, redraw }) {
  const call = (action, data) => store.call('brandSetup', { brandId: brand.id, action, ...data }), s = await call('driveStatus'), d = s.drive, m = s.move, on = moving(m);
  const act = (label, run, cls = 'btn') => { const b = h('button', { type: 'button', class: cls, onclick: async () => { b.disabled = true; try { if (await run() !== false) { await redraw(); return; } } catch (e) { uiError(e.message); } b.disabled = false; } }, label); return b; };
  const start = () => call('driveStart');
  if (!s.linked) return card('☁️ درايف البراند', notice(),
    h('p', {}, 'ملفات البراند دلوقتي على درايف المنصة. اربط حساب جوجل بتاع البراند، وأي ملف جديد هينزل على درايفه هو.'),
    h('ul', { class: 'small' }, h('li', {}, 'الفولدرات بتتعمل لوحدها: صور المنتجات، والمحتوى.'), h('li', {}, 'الباك أب بيفضل على درايف المنصة، وتقدر تنزّل نسخة منه على درايفك بعد الربط.'), h('li', {}, 'المنصة بتشوف الملفات اللي هي عملتها بس، مش باقي درايفك.'), h('li', {}, 'نصوص السكريبتات وبيانات المنتجات والطلبات بتفضل محفوظة على المنصة.')),
    h('div', { class: 'chips' }, opener('🔗 اربط درايفك', true, start, redraw)), s.move?.state === 'off' ? h('p', { class: 'muted small' }, 'درايف البراند اتفصل قبل كده، وملفاته لسه موجودة عليه.') : null);

  const share = [...s.shared.names, ...(s.shared.more ? [s.shared.more === 1 ? 'براند تاني' : `${s.shared.more} براندات تانية`] : [])];
  const main = card('☁️ درايف البراند', notice(),
    h('p', {}, h('span', { class: 'pill ' + (d.error ? 'red' : 'green') }, d.error ? 'محتاج يتربط تاني' : 'مربوط'), ' ', h('b', { class: 'no-dialect', dir: 'ltr' }, d.email), ' ', h('small', { class: 'muted' }, `من ${when(d.at)}`)),
    d.error ? h('p', { class: 'small err' }, '⚠️ ' + d.error) : null, bar(d.quota),
    share.length ? h('p', { class: 'muted small' }, 'على نفس الحساب كمان: ', h('span', { class: s.shared.names.length ? 'no-dialect' : '' }, share.join('، ')), '. كل براند في فولدر لوحده، والمساحة مشتركة بينهم.') : null,
    h('div', { class: 'chips' }, DIRS.map(([k, t]) => s.dirs[k] ? h('a', { href: s.dirs[k], target: '_blank', rel: 'noopener', class: 'btn' }, t) : null)),
    h('div', { class: 'chips bd-acts' }, d.error ? opener('🔗 اربط تاني', true, start, redraw) : act('🔄 راجع الفولدرات والمساحة', () => call('driveCheck')),
      on ? null : h('button', { type: 'button', class: 'btn', onclick: async e => { const b = e.currentTarget;
        if (!await uiConfirm('تغيّر الدرايف لحساب تاني؟ الملفات الجديدة هتنزل على الحساب الجديد على طول، والقديمة هتتنسخ عليه لوحدها. مفيش حاجة هتتمسح من الحساب القديم.', { ok: 'غيّر الدرايف' })) return;
        b.replaceWith(opener('🔗 اختار الحساب الجديد', true, start, redraw)); } }, '🔁 غيّر الدرايف'),
      on ? null : act('افصل', async () => { if (!await uiConfirm(`تفصل درايف ${brand.name}؟ الملفات الجديدة هترجع تنزل على درايف المنصة. ملفات البراند بتفضل على درايفه، بس المنصة مش هتقدر تقرا منه شيتات الخطة ولا الملفات المقفولة.`, { ok: 'افصل', danger: true })) return false; await call('driveOff'); }, 'link danger')));

  const bk = card('🗄️ نسخة الباك أب', h('p', {}, d.backup ? 'نسخة من الباك أب بتنزل على الدرايف ده كل يوم.' : 'الباك أب على درايف المنصة بس، ومابينزلش على الدرايف ده.'),
    h('p', { class: 'muted small' }, 'الباك أب فيه الطلبات والمصاريف ومرفقات الشات، وصاحب حساب الدرايف بيشوفه كله.'),
    h('div', { class: 'chips' }, d.backup ? act('اقفل النسخة', () => call('driveBackup', { on: false })) : act('نزّل نسخة هنا كمان', async () => {
      if (!await uiConfirm(`تنزّل نسخة الباك أب على الدرايف ده؟ أي حد داخل بحساب ${d.email} هيشوف الطلبات والمصاريف ومرفقات الشات.`, { ok: 'نزّل النسخة' })) return false; await call('driveBackup', { on: true }); })));
  const old = m?.from === 'central' || !s.prev.length ? 'درايف المنصة' : 'الحساب القديم', left = s.old || s.prev.length;
  if (!on && !left && m?.state !== 'done' ) return h('div', {}, main, bk);
  const go = (label, cls) => act(label, () => call('driveMove'), cls), total = m ? Math.max(m.of, m.n) : 0, kept = h('p', { class: 'muted small' }, 'ده نسخ بس. الملفات القديمة بتفضل في مكانها ومابتتمسحش.');
  let inner;
  if (on) inner = [h('p', {}, m.state === 'link' ? 'الملفات اتنسخت، والمنصة بتحوّل اللينكات للنسخ الجديدة.' : `اتنسخ ${m.n} من ${total} ملف لحد دلوقتي (${size(m.bytes)}).`), h('p', { class: 'muted small' }, 'النسخ شغال لوحده، تقدر تقفل الصفحة. العدد بيزيد وإحنا بنلف على الفولدرات.'),
    h('div', { class: 'chips' }, act('🔄 حدّث', async () => {}), act('وقّف النسخ', () => call('driveStop')))];
  else if (m?.state === 'wait' || m?.state === 'stopped') inner = [h('p', { class: m.state === 'wait' ? 'err' : '' }, m.state === 'wait' ? `⚠️ النسخ وقف: ${m.error}` : 'إنت وقّفت النسخ.'), h('p', { class: 'small' }, `اتنسخ ${m.n} من ${total} ملف، وهيكمّل من مكان ما وقف.`), h('div', { class: 'chips' }, go('▶️ كمّل النسخ', 'primary'))];
  else if (m?.state === 'done' && (m.failed || !left)) inner = [h('p', {}, `✅ اتنسخ ${files(m.n)} (${size(m.bytes)}) يوم ${when(m.doneAt)}.`), m.skipped ? h('p', { class: 'muted small' }, `${files(m.skipped)} من نوع مابيتنسخش (زي الاختصارات والفورمات).`) : null,
    m.failed ? [h('p', { class: 'err' }, `⚠️ ${files(m.failed)} ماتنسخش:`), h('ul', { class: 'small' }, m.fails.map(f => h('li', {}, h('b', { class: 'no-dialect' }, f.name), f.error ? ` — ${f.error}` : ''))), h('div', { class: 'chips' }, go('🔁 جرّبهم تاني', 'primary'))] : null];
  else inner = [h('p', {}, `فيه ملفات قديمة لسه على ${old}. انسخها عشان كل شغل البراند يبقى في مكان واحد، واللينكات جوه المنصة هتتحوّل للنسخ الجديدة لوحدها.`), h('div', { class: 'chips' }, go('📥 انسخ الملفات القديمة', 'primary'))];
  return h('div', {}, main, card('📦 الملفات القديمة', inner, kept), bk);
}
