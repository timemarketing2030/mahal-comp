// وصلة التجهيز في «إدارة البراند ← المتجر والدفع والشحن»: المنصة شايفة سلة ولا لأ، تنبيهات سلة، تجديد المفتاح، واللوحة القديمة.
// الأسرار كتابة بس: السيرفر بيرجّع «متسجّل ولا لأ».
import { h } from '../core/ui.js';
import { CONNECTORS } from '../connectors/index.js';
import { uiAlert, uiConfirm, uiError, uiCopy, uiRows } from '../core/dialog.js';

const when = v => v ? new Date(v).toLocaleString('ar-EG', { dateStyle: 'medium', timeStyle: 'short' }) : '';
const line = (ok, title, text, ...more) => h('li', { class: 'fl-row' }, h('div', { class: 'fl-head' }, h('b', {}, title), h('span', { class: 'pill ' + (ok === true ? 'green' : ok === false ? 'red' : 'orange') }, text)), more);

// متجر غير سلة (ووكومرس وغيره): القراية من سحب القناة نفسها، فالسطر باسم المتجر الفعلي وحالته
export function storeLines(b) {
  const list = (b.channels || []).filter(c => CONNECTORS[c.type]?.kind === 'sales' && c.type !== 'salla' && c.status !== 'off');
  return list.map(c => { const on = c.status === 'live' || c.status === 'on', bad = c.syncError || (c.status === 'error' && c.lastError);
    return { ok: bad ? false : on && c.lastSync ? true : null, title: `قراية الطلبات من ${CONNECTORS[c.type].name}`, text: bad ? 'واقفة' : !on ? 'المتجر لسه مش متربط' : c.lastSync ? 'شغالة' : 'متربط، مستني أول سحب', at: on && c.lastSync ? c.lastSync : null, err: bad || null }; });
}

export function fulfillmentLink(b, store, { admin = true } = {}) {
  const box = h('div', {}, h('p', { class: 'muted small' }, 'بيقرا حالة الوصلة…'));
  const call = (action, extra = {}) => store.call('fulfillmentConnect', { brandId: b.id, action, ...extra });
  const run = async (btn, fn) => { btn.disabled = true; try { const s = await fn(); if (s) draw(s); } catch (e) { uiError(e.message); } finally { btn.disabled = false; } };

  // خانات سرية: بتتبعت مرة واحدة وبتتفضّى
  const secretForm = (what, fields, done, note) => {
    const ins = fields.map(([id, label, masked]) => [id, h('input', { type: 'text', class: masked ? 'masked' : '', dir: 'ltr', autocomplete: 'one-time-code', 'data-lpignore': 'true', 'data-1p-ignore': 'true', spellcheck: 'false', name: 'fl_' + id }), label]);
    return h('details', { class: 'fl-form' }, h('summary', {}, done ? `✓ ${what} متسجّل — غيّره` : `سجّل ${what}`),
      note ? h('p', { class: 'muted small' }, note) : null,
      ins.map(([, el, label]) => h('label', { class: 'fl-field' }, h('span', {}, label), el)),
      h('button', { class: 'primary', onclick: e => run(e.currentTarget, async () => {
        const vals = Object.fromEntries(ins.map(([id, el]) => [id, el.value.trim()]));
        if (Object.values(vals).some(v => !v)) throw new Error('كمّل الخانات الأول.');
        const s = await call('save', { fields: vals }); uiAlert('✅ اتسجّل على السيرفر.'); return s;
      }) }, 'احفظ'));
  };

  function draw(s) {
    const t = s.token, days = t?.expires ? Math.floor((Date.parse(t.expires) - Date.now()) / 864e5) : null;
    const stalled = s.failSince && Date.now() - Date.parse(s.failSince) > 30 * 60e3;
    const stores = s.salla ? [] : storeLines(b);
    box.replaceChildren(h('ul', { class: 'fl-list' },
      !s.salla ? stores.length ? stores.map(x => line(x.ok, x.title, x.text, x.at ? h('small', { class: 'muted' }, `آخر سحب ناجح: ${when(x.at)}`) : null, x.err ? h('small', { class: 'err' }, x.err) : null)) : line(null, 'قراية الطلبات', 'مفيش متجر متضاف لسه') : line(s.failSince ? false : s.okAt ? true : null, 'قراية الطلبات من سلة', s.failSince ? (stalled ? 'واقفة' : 'بتتعطل') : s.okAt ? 'شغالة' : 'لسه مفيش قراية متسجلة',
        s.okAt ? h('small', { class: 'muted' }, `آخر قراية ناجحة: ${when(s.okAt)}`) : null, s.error ? h('small', { class: 'err' }, s.error) : null),
      s.salla ? line(days == null ? null : days > 4 || t.auto ? true : false, 'مفتاح سلة', days == null ? 'ميعاده مش معروف' : days < 0 ? 'خلص' : `باقي ${days} يوم`,
        t?.expires ? h('small', { class: 'muted' }, `صالح لحد ${when(t.expires)}`) : null,
        h('small', { class: 'muted' }, t?.owner === 'shared' ? 'المفتاح لسه بييجي من نظام اللوحة القديمة، فالمنصة بتنبّه قبل ما يخلص بس ومابتجدّدوش.'
          : t?.auto ? 'المنصة صاحبة المفتاح وبتجدّده لوحدها قبل ما يخلص بـ 4 أيام.' : 'المنصة صاحبة المفتاح، بس التجديد التلقائي محتاج بيانات التطبيق.'),
        t?.failed ? h('small', { class: 'err' }, t.failed + '. حدّث التطبيق من متجر سلة عشان تبعت مفتاح جديد.') : null,
        secretForm('بيانات التطبيق', [['clientId', 'Client ID'], ['clientSecret', 'Client Secret', 1]], s.app, 'من بوابة شركاء سلة ← تطبيقك. بيتستخدموا بس لما المنصة تبقى صاحبة المفتاح.')) : null,
      s.salla ? line(s.hookAt ? true : null, 'تنبيهات سلة الفورية', s.hookAt ? 'بتوصل للمنصة' : 'لسه مش بتوصل للمنصة',
        s.hookAt ? h('small', { class: 'muted' }, `آخر تنبيه: ${when(s.hookAt)}`) : h('small', { class: 'muted' }, 'من غيرها المنصة بتقرا أحدث الطلبات كل دقيقتين. سجّل السر هنا الأول، وبعدها حط الرابط ده في إعدادات التطبيق عند سلة.'),
        s.hookRejectedAt && !(s.hookAt > s.hookRejectedAt) ? h('small', { class: 'err' }, `وصل تنبيه ${when(s.hookRejectedAt)} واترفض لأن السر ${s.webhookSecret ? 'مش مطابق' : 'مش متسجّل'}. راجع السر، أو رجّع الرابط القديم عند سلة لحد ما يتظبط.`) : null,
        h('div', { class: 'fl-url' }, h('code', { dir: 'ltr' }, s.hookUrl), h('button', { class: 'btn small', onclick: async () => { try { await navigator.clipboard.writeText(s.hookUrl); uiAlert('✅ اتنسخ الرابط.'); } catch { uiCopy('انسخ الرابط من هنا:', s.hookUrl); } } }, '📋 نسخ')),
        secretForm('سر التنبيهات', [['webhookSecret', 'سر التنبيهات (Webhook Secret)', 1]], s.webhookSecret, 'من صفحة التطبيق في بوابة شركاء سلة. من غيره المنصة بترفض أي تنبيه.')) : null,
      s.board.linked && admin ? line(s.board.on ? null : true, 'اللوحة القديمة', s.board.on ? 'لسه مفتوحة' : 'مقفولة، والشغل كله من المنصة',
        s.salla && s.board.on ? [h('small', { class: s.forwardError ? 'err' : 'muted' }, s.forwardError ? `نسخة التنبيه ماوصلتش اللوحة القديمة: ${s.forwardError}` : s.forward ? `المنصة بتبعتلها نسخة من كل تنبيه${s.forwardAt ? '، آخر نسخة ' + when(s.forwardAt) : ''}.` : 'قبل ما تحوّل رابط التنبيهات للمنصة، سجّل رابطها هنا عشان تفضل تاخد نسخة وماتقفش.'),
          secretForm('الرابط القديم', [['forwardUrl', 'رابط التنبيهات القديم (كامل)', 1]], s.forward, 'الرابط الموجود دلوقتي في إعدادات التطبيق عند سلة. فيه سر، فماتبعتوش في شات.'),
          s.forward ? h('button', { class: 'link', onclick: async e => { const bt = e.currentTarget; if (await uiConfirm('توقف نسخة التنبيه للوحة القديمة؟ الطلبات الجديدة مش هتوصلها بعد كده.', { ok: 'وقّفها', danger: true })) run(bt, () => call('forwardOff')); } }, 'وقّف النسخة') : null] : null,
        s.board.on ? h('button', { class: 'btn small', onclick: async e => {
          const bt = e.currentTarget, open = s.board.openBundles || [];
          const body = open.length ? uiRows('تجميعات لسه مفتوحة هناك', open.map(x => ({ title: x })), 'off') : null;
          if (await uiConfirm(`تقفل اللوحة القديمة في ${b.name}؟ المنصة هتبطّل تقراها خالص. ملاحظات الطلبات المستنية هتتنقل هنا كـ«موقوف» لحد ما حد يفكّها، وتقدر ترجّعها في أي وقت.`, { ok: 'اقفلها', body, tone: open.length ? 'warn' : 'ask' }))
            run(bt, async () => { const r = await call('legacy', { on: false }); (b.modules.fulfillment ||= {}).legacyBoard = false; uiAlert(`✅ اتقفلت.${r.moved ? ` اتنقلت ملاحظات ${r.moved} طلب كموقوفة.` : ''}`); return r; });
        } }, 'اقفل اللوحة القديمة') : h('button', { class: 'btn small', onclick: async e => { const bt = e.currentTarget; if (await uiConfirm('ترجّع اللوحة القديمة؟ المنصة هتقرا ملاحظاتها وتجميعاتها تاني.', { ok: 'رجّعها' })) run(bt, async () => { const r = await call('legacy', { on: true }); (b.modules.fulfillment ||= {}).legacyBoard = true; return r; }); } }, 'رجّعها')) : null));
  }
  call('status').then(draw).catch(e => box.replaceChildren(h('p', { class: 'small err' }, '⚠️ ' + e.message)));
  return h('details', { class: 'rules-group', open: true }, h('summary', {}, '🧾 وصلة تجهيز الطلبات'), box);
}
