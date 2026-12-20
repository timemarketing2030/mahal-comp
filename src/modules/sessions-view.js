// الحضور والجلسات (للمالك ومدير النظام): مين دخل، إمتى، قعد قد إيه، ومين فاتح دلوقتي.
// «النشاط» = دقايق الشاشة كانت ظاهرة والشخص بيشتغل. «المدة» = من أول دخول لآخر ظهور.
import { h, card, empty } from '../core/ui.js';

export const dur = sec => { sec = Math.round(sec || 0); const hh = Math.floor(sec / 3600), mm = Math.round((sec % 3600) / 60); return hh ? `${hh} س ${mm} د` : `${mm} د`; };
const time = iso => iso ? new Date(iso).toLocaleTimeString('ar-EG', { hour: 'numeric', minute: '2-digit' }) : '—';
const day = iso => new Date(iso).toLocaleDateString('en-CA'); // YYYY-MM-DD بالتوقيت المحلي
const dayLabel = d => new Date(d + 'T12:00').toLocaleDateString('ar-EG', { weekday: 'long', day: 'numeric', month: 'short' });
const ONLINE = 3 * 60e3;
export const isOnline = s => !s.end && Date.now() - Date.parse(s.lastSeen) < ONLINE;

const ui = { range: 7, who: '' };

// تجميع لكل شخص ولكل يوم (بيستخدمه الموظف المثالي كمان)
export function byPersonDay(sessions) {
  const map = new Map();
  for (const s of sessions) {
    const k = s.email + '|' + day(s.start);
    const r = map.get(k) || { email: s.email, name: s.name, day: day(s.start), first: s.start, last: s.lastSeen, activeSec: 0, count: 0, devices: new Set(), passkey: 0, online: false };
    if (s.start < r.first) r.first = s.start;
    if (s.lastSeen > r.last) r.last = s.lastSeen;
    r.activeSec += s.activeSec || 0; r.count++; if (s.device) r.devices.add(s.device); if (s.method === 'passkey') r.passkey++;
    r.online ||= isOnline(s);
    map.set(k, r);
  }
  return [...map.values()].sort((a, b) => b.day.localeCompare(a.day) || a.first.localeCompare(b.first));
}

export async function sessionsView({ store }) {
  const box = h('div');
  const draw = async () => {
    box.replaceChildren(h('div', { class: 'loading' }, 'بيحمّل…'));
    const since = new Date(); since.setHours(0, 0, 0, 0); since.setDate(since.getDate() - (ui.range - 1));
    const [sessions, members] = await Promise.all([store.sessions({ since: since.toISOString() }), store.members()]);
    const nameOf = e => members.find(m => m.email === e)?.name || sessions.find(s => s.email === e)?.name || e;
    const rows = byPersonDay(sessions).filter(r => !ui.who || r.email === ui.who);
    const online = [...new Set(sessions.filter(isOnline).map(s => s.email))];

    // ملخص لكل شخص في المدة
    const people = members.map(m => {
      const mine = rows.filter(r => r.email === m.email);
      const act = mine.reduce((t, r) => t + r.activeSec, 0);
      return { email: m.email, name: m.name || m.email, days: mine.length, act, avg: mine.length ? act / mine.length : 0, last: mine[0]?.last };
    }).filter(p => !ui.who || p.email === ui.who).sort((a, b) => b.act - a.act);

    const sel = h('select', { onchange: e => { ui.who = e.target.value; draw(); } }, h('option', { value: '' }, 'كل الفريق'),
      members.map(m => h('option', { value: m.email, selected: m.email === ui.who }, m.name || m.email)));
    const ranges = h('div', { class: 'tabs' }, [[1, 'النهارده'], [7, 'آخر 7 أيام'], [30, 'آخر 30 يوم']].map(([n, l]) =>
      h('button', { class: ui.range === n ? 'on' : '', onclick: () => { ui.range = n; draw(); } }, l)));

    box.replaceChildren(
      card('🟢 فاتحين دلوقتي', online.length ? h('div', { class: 'chips' }, online.map(e => h('span', { class: 'chip' }, '🟢 ', nameOf(e)))) : h('p', { class: 'muted' }, 'محدش فاتح المنصة دلوقتي.')),
      card('الحضور', h('div', { class: 'chips' }, ranges, sel),
        h('div', { class: 'table-wrap' }, h('table', {},
          h('thead', {}, h('tr', {}, ['مين', 'أيام الدخول', 'وقت النشاط', 'متوسط اليوم', 'آخر ظهور'].map(x => h('th', {}, x)))),
          h('tbody', {}, people.map(p => h('tr', { class: p.days ? '' : 'muted' },
            h('td', {}, h('b', {}, p.name)), h('td', {}, p.days || '—'), h('td', {}, p.days ? dur(p.act) : '—'),
            h('td', {}, p.days ? dur(p.avg) : '—'), h('td', { class: 'small' }, p.last ? new Date(p.last).toLocaleString('ar-EG', { dateStyle: 'short', timeStyle: 'short' }) : 'مادخلش')))))),
        h('p', { class: 'muted small' }, 'وقت النشاط = الدقايق اللي المنصة كانت مفتوحة قدامه وبيشتغل فيها (مش مجرد سايبها مفتوحة).')),
      card('كل يوم بيومه', rows.length ? h('div', { class: 'table-wrap' }, h('table', {},
        h('thead', {}, h('tr', {}, ['اليوم', 'مين', 'أول دخول', 'آخر ظهور', 'المدة', 'النشاط', 'مرات الفتح', 'الجهاز'].map(x => h('th', {}, x)))),
        h('tbody', {}, rows.map(r => h('tr', {},
          h('td', { class: 'small' }, dayLabel(r.day)), h('td', {}, r.online ? '🟢 ' : '', nameOf(r.email)),
          h('td', {}, time(r.first)), h('td', {}, time(r.last)),
          h('td', {}, dur((Date.parse(r.last) - Date.parse(r.first)) / 1000)), h('td', {}, h('b', {}, dur(r.activeSec))),
          h('td', {}, r.count), h('td', { class: 'small muted' }, [...r.devices].join('، '), r.passkey ? ' · 🔐' : '')))))) : empty('مفيش دخول في المدة دي.')));
  };
  await draw();
  return box;
}
