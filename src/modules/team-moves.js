// «حركة الفريق»: لوج اليوم في صفحة مدير النظام. مين فتح المنصة، مين قفلها، وقعد قد إيه. بيتحدث لوحده كل دقيقة.
import { h } from '../core/ui.js';
import { dur } from './sessions-view.js';
import { dayMoves, dayStart, ryDay, shiftDay } from './moves-model.js';

const BACK = 7, SHORT = 6; // نرجع لورا أسبوع، ونوري آخر 6 حركات والباقي بزرار
const fmt = opt => { const f = new Intl.DateTimeFormat('ar-EG-u-nu-latn', { timeZone: 'Asia/Riyadh', ...opt }); return t => f.format(new Date(t)); };
const clock = fmt({ hour: 'numeric', minute: '2-digit' }), dateOf = fmt({ weekday: 'long', day: 'numeric', month: 'long' });
const stay = sec => sec < 60 ? 'أقل من دقيقة' : dur(sec);
const STATE = { on: ['green', 'فاتح دلوقتي'], away: ['orange', 'ساب الشاشة'], off: ['gray', 'قفل'], peek: ['gray', 'فتح لحظة بس'], none: ['gray', 'مادخلش'] };

export function teamMoves({ store }) {
  const ui = { day: ryDay(Date.now()), view: 'log', all: false };
  const body = h('div'), head = h('div', { class: 'mv-head' });
  const el = h('section', { class: 'card mv', style: 'grid-column:1 / -1' }, head, body);
  let data = null, seq = 0;

  const go = n => { ui.day = shiftDay(ui.day, n); ui.all = false; data = null; draw(); load(); };
  const drawHead = () => {
    const today = ryDay(Date.now()), name = ui.day === today ? 'النهارده' : ui.day === shiftDay(today, -1) ? 'امبارح' : '';
    head.replaceChildren(h('h3', {}, '👣 حركة الفريق'), h('div', { class: 'mv-day' },
      h('button', { class: 'btn small', 'aria-label': 'اليوم اللي قبله', disabled: ui.day <= shiftDay(today, -BACK), onclick: () => go(-1) }, '→'),
      h('span', {}, name ? h('b', {}, name, ' · ') : null, dateOf(dayStart(ui.day))),
      h('button', { class: 'btn small', 'aria-label': 'اليوم اللي بعده', disabled: ui.day >= today, onclick: () => go(1) }, '←')));
  };

  const line = ({ type, at, v }) => h('li', { class: 'mv-' + type }, h('time', {}, clock(at)), h('div', {},
    h('b', {}, v.name), ' ', { open: 'فتح المنصة', close: 'قفل', away: 'ساب الشاشة' }[type],
    type === 'open' ? (v.state === 'on' ? h('span', { class: 'pill green' }, 'لسه فاتح') : null) : [' · قعد ', h('b', {}, stay(v.stay))],
    h('small', { class: 'muted' }, type === 'open' ? v.devices.join('، ') : `شغل فعلي ${stay(v.active)}`)));

  const person = p => h('li', {}, h('div', {}, h('b', {}, p.name),
      h('small', { class: 'muted' }, p.visits.length
        ? `أول فتحة ${clock(p.first)}${p.state === 'on' ? '' : ` · آخر ظهور ${clock(p.last)}`} · ${p.visits.length === 1 ? 'فتحة واحدة' : p.visits.length === 2 ? 'فتحتين' : `${p.visits.length} فتحات`}`
        : p.peeks ? `الساعة ${clock(p.last)}` : '')),
    h('div', { class: 'mv-sum' }, h('span', { class: 'pill ' + STATE[p.state][0] }, STATE[p.state][1]),
      p.visits.length ? h('span', {}, 'قعد ', h('b', {}, stay(p.stay)), h('small', { class: 'muted' }, `شغل فعلي ${stay(p.active)}`)) : null));

  function draw() {
    drawHead();
    if (!data) return body.replaceChildren(h('p', { class: 'muted small' }, '⏳ بيجيب الحركة…'));
    if (data.error) return body.replaceChildren(h('p', { class: 'small' }, '⚠️ ', data.error, ' ', h('button', { class: 'btn small', onclick: load }, 'جرّب تاني')));
    const { events, people } = data, n = f => people.filter(f).length;
    const isToday = ui.day === ryDay(Date.now());
    const out = people.filter(p => p.state === 'none');
    const tab = (id, label) => h('button', { class: ui.view === id ? 'on' : '', onclick: () => { ui.view = id; draw(); } }, label);
    const shown = ui.all ? events : events.slice(0, SHORT);
    body.replaceChildren(...[
      h('div', { class: 'chips mv-stats' }, isToday ? h('span', { class: 'pill green' }, `فاتحين دلوقتي ${n(p => p.state === 'on')}`) : null,
        h('span', { class: 'pill gray' }, `دخلوا ${people.length - out.length} من ${people.length}`)),
      h('div', { class: 'tabs' }, tab('log', 'بالوقت'), tab('people', 'بالشخص')),
      ui.view === 'people' ? h('ul', { class: 'mv-people' }, people.map(person))
        : events.length ? h('ul', { class: 'mv-log' }, shown.map(line)) : h('p', { class: 'muted' }, isToday ? 'لسه محدش فتح المنصة النهارده.' : 'محدش فتح المنصة في اليوم ده.'),
      ui.view === 'log' && events.length > SHORT ? h('button', { class: 'btn small', onclick: () => { ui.all = !ui.all; draw(); } }, ui.all ? 'اعرض آخر الحركات بس' : `اعرض كل الحركات (${events.length})`) : null,
      ui.view === 'log' && out.length ? h('p', { class: 'small' }, h('b', {}, isToday ? 'لسه مادخلوش: ' : 'مادخلوش: '), out.map(p => p.name).join('، ')) : null,
      h('p', { class: 'muted small' }, 'الوقت بتوقيت السعودية، وممكن يفرق دقيقة أو اتنين. «قعد» من الفتح للقفل، و«شغل فعلي» الدقايق اللي المنصة كانت قدامه فيها.'),
    ].filter(Boolean));
  }

  async function load() {
    const my = ++seq, day = ui.day;
    try {
      // من 12 ساعة قبل اليوم: عشان اللي فتح قبل نص الليل وكمّل
      const [members, sessions] = await Promise.all([store.members(), store.sessions({ since: new Date(dayStart(day) - 12 * 36e5).toISOString() })]);
      if (my !== seq) return;
      data = dayMoves(sessions, members.filter(m => !m.isOwner && !m.isAdmin), day);
    } catch (e) { if (my !== seq) return; if (!data || data.error) data = { error: e.message }; }
    draw();
  }

  draw(); load();
  const timer = setInterval(() => {
    if (!el.isConnected) return clearInterval(timer);
    if (document.visibilityState === 'visible' && ui.day === ryDay(Date.now())) load();
  }, 60e3);
  return el;
}
