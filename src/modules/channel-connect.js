// صف قناة في البراند (متجر، دفع، شحن): حالتها وربطها وسحبها. نفس الصف في «المتجر» و«إعدادات مدير النظام» جوه «إدارة البراند».
// اللي بيختلف بينهم هو طريق الحفظ (ops): مدير النظام بيكتب مستند البراند، ومالك البراند عن طريق السيرفر (brandSetup).
import { h } from '../core/ui.js';
import { openLink } from '../core/open-link.js';
import { uiAlert, uiConfirm, uiError } from '../core/dialog.js';
import { CONNECTORS, CAPABILITY_LABELS, CONNECT_FIELDS } from '../connectors/index.js';
import { guideBox } from '../connectors/guides.js';
import { showSiteKey, siteLive, siteWaiting } from './site-connect.js';
import { hungerAppBox, hungerWaiting } from './hunger-connect.js';

export const CHANNEL_STATUS = { pending: 'مش متوصلة', live: 'متوصلة', waiting: 'مستنية التفعيل', error: 'الربط فيه مشكلة', off: 'موقوفة' };
export const STATUS_PILL = { pending: 'gray', live: 'green', waiting: 'gray', error: 'red', off: 'gray' };
// القنوات اللي السيرفر بيسحب منها (طلبات، أو حركات دفع وشحن للحسابات)
const SYNCABLE = ['woocommerce', 'salla', 'trendyol', 'noon', 'amazon', 'tiktok_shop', 'moyasar', 'tabby', 'oto'];
// رسالة الرجوع من صفحة موافقة منصة بيع (?ch=ok|err)
export function channelReturnNotice() {
  const q = new URLSearchParams(location.search);
  if (!q.get('ch')) return null;
  const ok = q.get('ch') === 'ok';
  history.replaceState(null, '', location.pathname + location.hash);
  return h('p', { class: ok ? 'small ok' : 'small err' }, ok ? `✅ اتربطت (${q.get('n') || ''}). الطلبات هتتسحب في أول دورة (كل ربع ساعة) أو دوس «اسحب دلوقتي».` : `⚠️ الربط ماكملش: ${q.get('m') || ''}`);
}
export const statusOf = ch => (ch.status === 'on' ? 'live' : CHANNEL_STATUS[ch.status] ? ch.status : 'pending');
const field = (label, input) => h('label', { class: 'field' }, h('span', {}, label), input);

// team = وعد بقايمة الناس اللي ينفع يبقوا مسؤولين عن القناة. admin = مدير نظام (المفتاح المحفوظ وبيانات تطبيق المنصة)
// ops = { label(ch,i,v), owner(ch,i,email,name), toggle(ch,i,on), remove(ch,i) }
export function channelRow(ch, i, { b, store, ops, team, redraw, refresh, admin }) {
  // مسؤول قناة البيع (زي أمازون/نون): بيظهرله طلباتها ومنتجاتها اللي لسه مااترفعتش في «صفحتي»، ومنتجات منصته جوه «المنصات»
  const ownerSel = () => {
    const sel = h('select', { title: 'مسؤول القناة', onchange: e => ops.owner(ch, i, e.target.value || null, e.target.selectedOptions[0]?.textContent || 'محدش') },
      h('option', { value: '' }, '👤 مسؤولها: محدش'));
    team.then(ms => sel.append(...ms.map(m => h('option', { value: m.email, selected: String(ch.owner || '').toLowerCase() === m.email.toLowerCase() }, '👤 ' + (m.name || m.email)))));
    return sel;
  };
  const c = CONNECTORS[ch.type];
  const spec = CONNECT_FIELDS[ch.type];
  const st = statusOf(ch);
  const caps = (ch.capabilities || c?.capabilities || []).map(x => CAPABILITY_LABELS[x] || x).join('، ');
  const panel = h('div');
  const openForm = () => {
    const vals = {};
    const msg = h('p', { class: 'small' });
    const go = h('button', { class: 'primary', onclick: async () => {
      // مفتاح جديد بيوقّف القديم
      if (ch.type === 'custom_site' && ['live', 'waiting'].includes(st) && !await uiConfirm('تعمل مفتاح جديد؟ المفتاح القديم هيقف، والموقع مش هيبعت طلبات لحد ما المفتاح الجديد يتحط فيه.', { ok: 'اعمل مفتاح جديد', danger: true })) return;
      const missing = vals.shared ? [] : (spec?.fields || []).filter(f => f.required && !vals[f.id]).map(f => '«' + f.label + '»');
      const bad = vals.shared ? null : (spec?.fields || []).find(f => f.reject && f.reject[String(vals[f.id] || '').toUpperCase()]);
      if (bad) { msg.className = 'small err'; msg.textContent = `⚠️ «${bad.label}»: ${bad.reject[String(vals[bad.id]).toUpperCase()]}.`; return; }
      if (missing.length) { msg.className = 'small err'; msg.textContent = '⚠️ لسه فاضي: ' + missing.join('، ') + '. الكلام الرمادي جوه الخانة مثال بس، لازم تكتب القيمة بإيدك.'; return; }
      go.disabled = true; go.textContent = 'بيجرّب الربط…'; msg.textContent = ''; msg.className = 'small';
      try {
        const r = await store.call('connectChannel', { brandId: b.id, index: i, fields: vals });
        Object.assign(ch, { status: r.info?.waiting ? 'waiting' : 'live', info: r.info, lastError: null, lastCheck: new Date().toISOString() });
        if (r.reveal) await showSiteKey(r.reveal);
        if (r.sync && !r.sync.error) uiAlert(`✅ اتربطت. اتسحب ${r.sync.count} طلب.`);
        await redraw(); refresh();
      } catch (e) {
        msg.textContent = '⚠️ ' + e.message; msg.className = 'small err'; go.disabled = false; go.textContent = 'جرّب واربط';
        ch.lastError = e.message; const old = panel.closest('li')?.querySelector('.ch-err'); if (old) old.textContent = ' ⚠️ ' + e.message;
      }
    } }, 'جرّب واربط');
    // ووكومرس: ربط بضغطة. ووردبريس بيسألك توافق، ومفاتيح القراية والكتابة بتتبعت للسيرفر لوحدها.
    const oneClick = ch.type === 'woocommerce' ? (() => {
      const site = h('input', { value: /\./.test(ch.label || '') ? ch.label : '', placeholder: 'example.com', dir: 'ltr', size: 24 });
      const m2 = h('p', { class: 'small' });
      const btn = h('button', { class: 'primary', onclick: async () => {
        if (!site.value.trim()) { m2.textContent = '⚠️ اكتب لينك المتجر.'; m2.className = 'small err'; return; }
        btn.disabled = true; m2.textContent = '';
        try { if (await openLink(async () => (await store.call('wooAuthStart', { brandId: b.id, index: i, url: site.value.trim() })).url, { redraw }) === 'here') return; }
        catch (e) { m2.textContent = '⚠️ ' + e.message; m2.className = 'small err'; }
        btn.disabled = false;
      } }, '🔗 اربط بضغطة');
      return h('div', { class: 'shared-key' }, h('div', { class: 'chips' }, site, btn),
        h('p', { class: 'muted small' }, 'هيفتحلك صفحة موافقة في ووردبريس، هنا أو على متصفح تاني داخل عليه كأدمن. دوس «Approve» والمتجر يتربط، من غير ما تنسخ أي مفاتيح.'), m2,
        h('p', { class: 'muted small' }, 'أو بالمفاتيح يدوي:'));
    })() : null;
    // تيك توك شوب: تطبيق المنصة بيتسجّل مرة واحدة (App key/secret + Service ID)، وبعدين أي براند بيوافق بضغطة
    if (ch.type === 'tiktok_shop') {
      const app = {};
      const appBox = h('div');
      const m3 = h('p', { class: 'small' });
      const btn = h('button', { class: 'primary', onclick: async () => {
        btn.disabled = true; m3.textContent = '';
        try { if (await openLink(async () => (await store.call('ttsAuthStart', { brandId: b.id, index: i, ...app })).url, { redraw }) === 'here') return; }
        catch (e) { m3.textContent = '⚠️ ' + e.message; m3.className = 'small err'; }
        btn.disabled = false;
      } }, '🔗 اربط بضغطة');
      store.call('ttsAppStatus', { brandId: b.id }).then(r => appBox.replaceChildren(r.ready
        ? h('p', { class: 'muted small' }, '✅ تطبيق المنصة متسجّل. دوس «اربط بضغطة»، ادخل بحساب صاحب المتجر على تيك توك شوب، ووافق.')
        : !admin ? h('p', { class: 'small err' }, '⚠️ تطبيق تيك توك شوب لسه مش متجهّز على المنصة. كلّم مدير النظام.')
        : h('div', {}, h('p', { class: 'muted small' }, `أول مرة بس: من TikTok Shop Partner Center افتح تطبيق «Mahal Comp» وخلّي Redirect URL هو ${r.redirect}، وانسخ الـ 3 دول:`),
          h('div', { class: 'row' }, [['appKey', 'App key'], ['appSecret', 'App secret'], ['serviceId', 'Service ID']].map(([k, l]) => field(l, h('input', {
            type: 'text', class: k === 'appSecret' ? 'masked' : '', dir: 'ltr', autocomplete: 'one-time-code', 'data-lpignore': 'true', spellcheck: 'false',
            oninput: e => { app[k] = e.target.value.trim(); } }))))))).catch(e => appBox.replaceChildren(h('p', { class: 'small err' }, '⚠️ ' + e.message)));
      panel.replaceChildren(h('div', { class: 'connect-box' },
        h('p', { class: 'muted small' }, spec.help), guideBox(ch.type, true), appBox,
        h('div', { class: 'chips' }, btn, h('button', { class: 'link', onclick: () => panel.replaceChildren() }, 'إلغاء')), m3,
        h('p', { class: 'muted small' }, '🔒 الموافقة بتتعمل في صفحة تيك توك نفسها، والتوكن بيتحفظ على السيرفر بس وبيتجدد لوحده.')));
      return;
    }
    panel.replaceChildren(h('div', { class: 'connect-box' },
      oneClick,
      spec.shared && admin ? h('div', { class: 'shared-key' },
        h('button', { class: 'primary', onclick: () => { for (const k in vals) delete vals[k]; vals.shared = true; go.click(); } }, '🔑 ' + spec.shared.label),
        h('p', { class: 'muted small' }, spec.shared.note),
        h('p', { class: 'muted small' }, 'أو بطريقة تانية:')) : null,
      h('p', { class: 'muted small', dir: 'auto' }, spec.help.replace('{brand}', b.id)),
      guideBox(ch.type, true),
      ch.type === 'hungerstation' ? hungerAppBox({ store, b, admin, go }) : null,
      spec.fields.length ? h('div', { class: 'row' }, spec.fields.map(f => field(f.label, h('input', {
        type: 'text', class: f.secret ? 'masked' : '', name: 'mc_' + f.id + '_' + Math.random().toString(36).slice(2), placeholder: f.placeholder || '', autocomplete: 'one-time-code', 'data-lpignore': 'true', 'data-1p-ignore': 'true', spellcheck: 'false', dir: 'ltr',
        oninput: e => { vals[f.id] = e.target.value.trim(); },
      })))) : null,
      h('div', { class: 'chips' }, go, h('button', { class: 'link', onclick: () => panel.replaceChildren() }, 'إلغاء')),
      msg,
      h('p', { class: 'muted small' }, '🔒 المفاتيح بتتبعت للسيرفر مرة واحدة وبتتحفظ هناك بس. محدش يقدر يشوفها تاني من المنصة، ولا حتى انت.')));
  };
  const info = ch.info ? [ch.info.account, ch.info.orders != null ? `${ch.info.orders} طلب` : null, ch.info.payments != null ? `${ch.info.payments} عملية دفع` : null,
    ch.info.shipments30d != null ? `${ch.info.shipments30d} شحنة آخر 30 يوم` : null, ch.info.carriers?.length ? ch.info.carriers.join('، ') : null,
    ch.info.version ? `نسخة ${ch.info.version}` : null, ch.info.products || null].filter(Boolean).join(' · ') : '';
  const unit = c?.kind === 'payment' ? 'عملية' : c?.kind === 'shipping' ? 'شحنة' : 'طلب';
  return h('li', { class: 'channel' },
    h('div', { class: 'channel-head' },
      h('span', {}, c?.icon || '🔌', ' ', h('b', {}, c?.name || ch.type), ' ',
        h('span', { class: 'pill ' + STATUS_PILL[st] }, CHANNEL_STATUS[st]), ' ',
        h('input', { value: ch.label || '', placeholder: 'اسم الحساب / الدومين', size: 16, onchange: e => ops.label(ch, i, e.target.value) }),
        c?.kind === 'sales' ? [' ', ownerSel()] : null),
      h('span', { class: 'chips' },
        spec ? h('button', { class: ['live', 'waiting'].includes(st) ? '' : 'primary', onclick: openForm }, ['live', 'waiting'].includes(st) ? 'إعادة ربط' : 'ربط') :
          h('small', { class: 'muted' }, c?.wait ? 'مستني بيانات الربط' : 'الربط بالـ API للمنصة دي لسه بيتبني'),
        st === 'live' && SYNCABLE.includes(ch.type) ? h('button', { class: 'link', onclick: async e => {
          e.target.disabled = true; e.target.textContent = 'بيسحب…';
          try { const r = await store.call('syncNow', { brandId: b.id, index: i }); r.error ? uiError(r.error) : uiAlert(`✅ اتسحب ${r.count} ${unit} جديد أو متعدّل.`); await redraw(); }
          catch (err) { uiError(err.message); e.target.disabled = false; e.target.textContent = 'اسحب دلوقتي'; }
        } }, 'اسحب دلوقتي') : null,
        ['live', 'waiting'].includes(st) ? h('button', { class: 'link', onclick: async () => {
          if (!await uiConfirm(`تفصل ${c?.name}؟ المفاتيح هتتمسح من السيرفر.`, { ok: 'افصل', danger: true })) return;
          try { await store.call('disconnectChannel', { brandId: b.id, index: i }); ch.status = 'pending'; delete ch.info; await redraw(); refresh(); } catch (e) { uiError(e.message); }
        } }, 'فصل') : null,
        h('button', { class: 'link', title: 'إيقاف مؤقت: القناة ماتتحسبش في البراند', onclick: () => ops.toggle(ch, i, st === 'off') }, st === 'off' ? 'تشغيل' : 'إيقاف'),
        h('button', { class: 'x', title: 'شيل القناة', onclick: async () => { if (await uiConfirm(`تشيل ${c?.name || ch.type} من ${b.name}؟`, { ok: 'شيل القناة', danger: true })) ops.remove(ch, i); } }, '×'))),
    c?.wait ? h('p', { class: 'muted small' }, c.wait, ' لحد ما يتربط، اكتب مبيعاته في «يومية المبيعات».') : h('small', { class: 'muted' }, info || caps),
    ch.type === 'custom_site' && ch.info?.hook ? (st === 'waiting' ? siteWaiting(ch) : st === 'live' ? siteLive(ch) : null) : st === 'waiting' ? hungerWaiting(ch) : null,
    ch.lastSync ? h('small', { class: 'muted' }, ` · آخر سحب ${new Date(ch.lastSync).toLocaleString('ar-EG', { dateStyle: 'short', timeStyle: 'short' })} (${ch.lastSyncCount || 0} ${unit})`) : null,
    ch.syncError ? h('small', { class: 'err', style: 'overflow-wrap:anywhere' }, ' ⚠️ ', ch.syncError, ch.syncErrorSince ? ` (من ${new Date(ch.syncErrorSince).toLocaleString('ar-EG', { dateStyle: 'short', timeStyle: 'short' })})` : null) : null,
    ch.lastError ? h('small', { class: 'err ch-err' }, ' ⚠️ ', ch.lastError) : null,
    panel);
}
