// الإشعارات: كل اللي وصلك، وتبعت إشعار للفريق (المدير لأي حد، ومدير القسم لفريق قسمه).
import { h, card, empty } from '../core/ui.js';
import { notifications, onNotifications } from '../core/presence.js';
import { MODULES } from './index.js';

const TYPE_ICON = { chat: '💬', report: '📊', notice: '📣', security: '🔐', star: '🏆', task: '✅', order: '📦', info: '🔔' };
const when = iso => iso ? new Date(iso).toLocaleString('ar-EG', { dateStyle: 'medium', timeStyle: 'short' }) : '';

export async function render({ store, member, brands, user }) {
  const list = h('ul', { class: 'list notes' });
  const draw = items => list.replaceChildren(...(items.length ? items.map(n => h('li', { class: n.read ? '' : 'unread' },
    h('div', { class: 'note-body', onclick: () => { if (!n.read) store.readNotification(n.id).catch(() => {}); if (n.link) location.hash = n.link.replace(/^#/, ''); } },
      h('b', {}, TYPE_ICON[n.type] || '🔔', ' ', n.title),
      n.body ? h('div', { class: 'small', style: { whiteSpace: 'pre-line' } }, n.body) : null,
      h('small', { class: 'muted' }, when(n.at), n.from?.name ? ' · من ' + n.from.name : '')),
    h('div', { class: 'chips' },
      /^https:\/\//.test(n.url || '') ? h('a', { class: 'btn', href: n.url, target: '_blank', rel: 'noopener', onclick: () => { if (!n.read) store.readNotification(n.id).catch(() => {}); } }, '↗ افتحه على المنصة') : null,
      !n.read && h('button', { class: 'link', onclick: () => store.readNotification(n.id) }, 'اتقرا'),
      h('button', { class: 'link danger', onclick: () => store.deleteNotification(n.id) }, 'امسح'))))
    : [h('li', {}, empty('مفيش إشعارات لسه.'))]));
  draw(notifications());
  const off = onNotifications(items => { if (!list.isConnected) return off(); draw(items); });
  const readAll = h('button', { onclick: () => notifications().filter(n => !n.read).forEach(n => store.readNotification(n.id).catch(() => {})) }, '✓ علّم الكل مقروء');

  const out = h('div', { class: 'grid' }, card('الإشعارات', h('div', { class: 'chips' }, readAll, h('a', { class: 'btn', href: '#/all/me' }, '📱 فعّل الإشعارات على موبايلك')), list));
  const box = composer({ store, member, brands, user });
  if (box) out.append(box);
  if ((member.isOwner || member.isAdmin) && store.mode !== 'demo') out.append(pushStatus(store));
  return out;
}

// إرسال: المالك/مدير النظام لأي حد. مدير قسم = لفريق قسمه في البراند ده بس (السيرفر بيتأكد).
function composer({ store, member, brands }) {
  const boss = member.isOwner || member.isAdmin;
  const managed = brands.flatMap(b => Object.entries(member.brands?.[b.id]?.modules || {}).filter(([, r]) => r === 'manager').map(([m]) => ({ b, m })));
  const bms = brands.filter(b => member.brands?.[b.id]?.manager); // مدير البراند: لفريق البراند كله
  if (!boss && !managed.length && !bms.length) return null;
  const title = h('input', { placeholder: 'العنوان', maxlength: 120 });
  const body = h('textarea', { placeholder: 'التفاصيل (اختياري)', rows: 3, maxlength: 600 });
  const modName = id => MODULES.find(m => m.id === id)?.name || id;
  const opts = [
    ...(boss ? [['all', 'كل الفريق'], ['admins', 'المديرين بس'], ...brands.map(b => ['b:' + b.id, 'فريق ' + b.name])] : []),
    ...(boss ? brands.flatMap(b => MODULES.filter(m => m.scope === 'brand' && b.modules?.[m.id]?.enabled).map(m => ['bm:' + b.id + ':' + m.id, `${b.name} ← ${m.name}`]))
      : [...bms.map(b => ['b:' + b.id, 'فريق ' + b.name]), ...managed.map(({ b, m }) => ['bm:' + b.id + ':' + m, `${b.name} ← ${modName(m)}`])]),
    ...(boss ? [['to', 'إيميلات محددة…']] : []),
  ];
  const target = h('select', {}, opts.map(([v, l]) => h('option', { value: v }, l)));
  const emails = h('input', { placeholder: 'إيميلات بينها فاصلة', style: 'display:none' });
  target.addEventListener('change', () => { emails.style.display = target.value === 'to' ? '' : 'none'; });
  const msg = h('span', { class: 'small' });
  const send = h('button', { class: 'primary', onclick: async () => {
    const v = target.value; const t = {};
    if (v === 'all') t.all = true; else if (v === 'admins') t.admins = true;
    else if (v === 'to') t.to = emails.value.split(/[,\s،]+/).map(x => x.trim().toLowerCase()).filter(Boolean);
    else if (v.startsWith('b:')) t.brandId = v.slice(2);
    else { const [, b, m] = v.split(':'); Object.assign(t, { brandId: b, module: m }); }
    if (!title.value.trim()) return (msg.textContent = ' ⚠️ اكتب العنوان');
    send.disabled = true; msg.textContent = ' بيبعت…';
    try {
      const r = store.mode === 'demo' ? await store.sendNoticeLocal({ title: title.value, body: body.value, target: t })
        : await store.call('sendNotice', { title: title.value, body: body.value, target: t });
      msg.textContent = ` ✓ وصل لـ ${r.sent} شخص${r.pushed ? ` (${r.pushed} على الموبايل)` : ''}`; title.value = body.value = '';
    } catch (e) { msg.textContent = ' ⚠️ ' + e.message; }
    send.disabled = false;
  } }, 'ابعت');
  return card('ابعت إشعار', h('div', { class: 'form' }, target, emails, title, body, h('div', {}, send, msg)));
}

// للمديرين: مين فعّل الإشعارات على أنهي أجهزة، عشان تتابع مع اللي لسه
function pushStatus(store) {
  const body = h('div', {}, h('p', { class: 'muted small' }, 'بيحمّل…'));
  store.call('pushStatus', {}).then(({ people }) => {
    people.sort((a, b) => a.devices.length - b.devices.length || (a.name || a.email).localeCompare(b.name || b.email, 'ar'));
    const off = people.filter(p => !p.devices.length).length;
    body.replaceChildren(
      h('p', { class: 'small' }, off ? `⚠️ ${off} من ${people.length} لسه مافعّلوش على أي جهاز.` : '✓ الكل مفعّل على جهاز واحد على الأقل.'),
      h('ul', { class: 'list' }, people.map(p => h('li', {},
        h('span', {}, p.devices.length ? '✅ ' : '⬜ ', h('b', {}, p.name || p.email), h('br'),
          h('small', { class: 'muted' }, p.devices.length ? p.devices.map(d => d.device || 'جهاز').join(' · ') : 'مفيش جهاز متسجل'))))));
  }).catch(e => body.replaceChildren(empty('⚠️ ' + e.message)));
  return card('📱 مين فعّل الإشعارات', body);
}
