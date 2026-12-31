// «تقارير المتجر» في إدارة البراند ← المتجر والدفع والشحن: زيارات المتجر وخطوات الشراء اللي بتظهر في قسم الإعلانات.
// موافقة مرة واحدة من حساب المتجر، وبعدها السيرفر بيسحب كل 6 ساعات. من غيرها الأرقام بتيجي من أناليتكس لو متربط.
import { h } from '../core/ui.js';
import { openLink } from '../core/open-link.js';
import { uiConfirm, uiError } from '../core/dialog.js';

const when = v => v ? new Date(v).toLocaleString('ar-EG', { dateStyle: 'medium', timeStyle: 'short' }) : '';
function returned() {
  const q = new URLSearchParams(location.search), v = q.get('reports'); if (!v) return null;
  history.replaceState(null, '', location.pathname + location.hash);
  return { ok: v === 'ok', text: v === 'ok' ? '✅ اتربطت تقارير المتجر. دوس «اسحب دلوقتي» لأول أرقام.' : `⚠️ الربط ماكملش: ${q.get('m') || ''}` };
}
// openGoogle: بيفتح ربط أناليتكس للبراند (للمتاجر اللي أرقامها بتيجي منه)
export function storeReportsLink(b, store, { openGoogle } = {}) {
  const back = returned(), box = h('div', {}, h('p', { class: 'muted small' }, 'بيقرا الحالة…')), call = action => store.call('storeReports', { brandId: b.id, action });
  const run = (label, busy, fn, cls = 'btn small') => h('button', { class: cls, onclick: async e => { const bt = e.currentTarget; bt.disabled = true; bt.textContent = busy; try { const s = await fn(); if (s) return draw(s); } catch (x) { uiError(x.message); } bt.disabled = false; bt.textContent = label; } }, label);
  function draw(s) {
    const ga = !!b.modules?.seo?.gaProperty, waitGa = !s.canConnect && !ga; // المتجر ده مالوش تقارير مباشرة، وأناليتكس لسه مش متربط
    const st = s.connected ? ['green', 'تقارير المتجر متوصلة'] : s.src === 'ga' ? ['orange', 'من أناليتكس'] : ['orange', waitGa ? 'مستنية ربط أناليتكس' : s.canConnect ? 'مش متربطة' : 'أناليتكس متربط، مستنية أول سحب'];
    box.replaceChildren(...[h('p', {}, h('span', { class: 'pill ' + st[0] }, st[1]), s.lastSync ? h('small', { class: 'muted' }, ` آخر سحب ${when(s.lastSync)} (كل 6 ساعات)`) : ''),
      s.lastError ? h('p', { class: 'small err' }, '⚠️ ' + s.lastError) : null,
      s.busy ? h('p', { class: 'small muted' }, 'فيه سحب شغال دلوقتي.') : null,
      h('p', { class: 'muted small' }, s.canConnect ? 'الربط بيفتح صفحة المتجر توافق منها مرة واحدة، والمنصة بتقرا التقارير بس. أول مرة بتتسحب آخر 14 يوم، والباقي لحد شهرين بيكمل لوحده.' : waitGa ? 'زيارات المتجر ده وخطوات الشراء بتيجي من جوجل أناليتكس. اربطه مرة واحدة، وبعدها الأرقام بتتسحب لوحدها كل 6 ساعات.' : 'الأرقام هنا بتيجي من جوجل أناليتكس.'),
      h('div', { class: 'chips' }, s.canConnect ? run(s.connected ? '🔁 اربط تاني' : '🔗 اربط تقارير المتجر', 'بيفتح…', async () => { await openLink(async () => (await call('connect')).url, { redraw: async () => draw(await call('status')) }); }, 'btn small primary') : waitGa && openGoogle ? h('button', { type: 'button', class: 'btn small primary', onclick: openGoogle }, '🔎 اربط أناليتكس') : null,
        s.connected || s.src || (!s.canConnect && ga) ? run('⟳ اسحب دلوقتي', 'بيسحب… ممكن ياخد دقايق', () => call('sync'), 'btn small auto-go') : null,
        s.connected ? run('افصل الربط', 'بيفصل…', async () => await uiConfirm('تفصل تقارير المتجر؟ الأرقام اللي اتسحبت هتفضل، والجديد مش هييجي منها.', { ok: 'افصل', danger: true }) ? call('off') : null, 'link danger') : null)].filter(Boolean));
  }
  call('status').then(draw).catch(e => box.replaceChildren(h('p', { class: 'small err' }, '⚠️ ' + e.message)));
  return h('details', { class: 'rules-group', open: true }, h('summary', {}, '🛒 تقارير المتجر (الزيارات وخطوات الشراء)'), back ? h('p', { class: back.ok ? 'small pos' : 'small err' }, back.text) : null, box);
}
