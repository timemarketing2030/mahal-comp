// الرد على السوشيال: لينك مباشر لصندوق كل منصة، و«راجعت ورديت» كل يوم. المدير بيشوف آخر 7 أيام.
import { h, card, empty } from '../core/ui.js';
import { netsFor, pending, today, dayId } from './inbox-model.js';

const time = v => { const d = v?.toDate ? v.toDate() : v ? new Date(v) : null; return d && !isNaN(d) ? d.toLocaleTimeString('ar-EG-u-nu-latn', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Riyadh' }) : ''; };
const dayName = d => new Date(d + 'T12:00:00Z').toLocaleDateString('ar-EG-u-nu-latn', { weekday: 'short', day: 'numeric', month: 'numeric', timeZone: 'UTC' });

export async function render(ctx) {
  const { store, brand, member, role } = ctx;
  const nets = netsFor(brand.modules?.inbox);
  if (!nets.length) return empty('مفيش منصات متعلّمة للبراند ده. مدير النظام يظبطها من إعدادات القسم في الإدارة.');
  // «شوف بعينه» والمالك المراقب والمتابع قراية بس
  const canWrite = ['agent', 'manager'].includes(role) && !ctx.viewAs && !(member.isOwner && !member.isAdmin);
  const box = h('div', { class: 'grid' }), week = h('div', { style: 'margin-top:16px' });

  async function draw() {
    const date = today();
    const rows = await store.mwhere(brand.id, 'inbox', 'days', 'date', date);
    const left = pending(nets, rows).length;
    head.textContent = left ? `فاضل ${left} من ${nets.length} النهارده.` : 'كل المنصات اتراجعت النهارده 👌';
    box.replaceChildren(...nets.map(n => netCard(n, rows.find(r => r.net === n.id), date)));
  }
  const netCard = (n, r, date) => {
    const note = h('textarea', { rows: 2, maxlength: 500, style: 'width:100%;box-sizing:border-box', placeholder: 'ملاحظة للمدير (اختياري): شكوى، سؤال متكرر…' }, r?.note || '');
    const err = h('p', { class: 'small err' });
    const save = async (btn, done) => {
      btn.disabled = true; err.textContent = '';
      try { await store.setMdoc(brand.id, 'inbox', 'days', dayId(date, n.id), { date, net: n.id, done, note: note.value.trim(), byName: member.name || member.email }); await draw(); if (role === 'manager') drawWeek(); }
      catch (e) { btn.disabled = false; err.textContent = '⚠️ ماتسجّلش: ' + e.message; }
    };
    const btn = canWrite ? h('button', { class: r?.done ? '' : 'primary', onclick: () => save(btn, !r?.done) }, r?.done ? '↩️ رجّعها' : '✓ راجعت ورديت') : null;
    return card(`${n.icon} ${n.name}`,
      h('div', { class: 'chips' }, n.links.map(l => h('a', { class: 'chip', href: l.url, target: '_blank', rel: 'noopener' }, l.label, ' ↗'))),
      h('p', { class: 'small' }, r?.done ? h('span', { class: 'pill green' }, `✓ ${r.byName || ''} ${time(r.at)}`) : h('span', { class: 'pill orange' }, 'لسه مااتراجعتش النهارده')),
      canWrite && !r?.done ? note : r?.note ? h('p', { class: 'small' }, '📝 ', r.note) : null,
      btn, err);
  };

  async function drawWeek() {
    const days = Array.from({ length: 7 }, (_, i) => today(-i));
    try {
      const all = await Promise.all(days.map(d => store.mwhere(brand.id, 'inbox', 'days', 'date', d)));
      const notes = all.flat().filter(r => r.note);
      week.replaceChildren(card('آخر 7 أيام',
        h('div', { class: 'table-wrap' }, h('table', {},
          h('thead', {}, h('tr', {}, h('th', {}, 'اليوم'), nets.map(n => h('th', {}, n.icon, ' ', n.name)))),
          h('tbody', {}, days.map((d, i) => h('tr', {}, h('td', {}, dayName(d)), nets.map(n => { const r = all[i].find(x => x.net === n.id && x.done); return h('td', {}, r ? `✓ ${r.byName || ''}` : '—'); })))))),
        notes.length ? [h('h4', {}, 'الملاحظات'), h('ul', { class: 'list' }, notes.map(r => h('li', {}, h('span', {}, nets.find(n => n.id === r.net)?.icon || '', ' ', r.note), h('small', { class: 'muted' }, `${r.byName || ''} · ${dayName(r.date)}`))))] : null));
    } catch (e) { week.replaceChildren(h('p', { class: 'small err' }, '⚠️ ' + e.message)); }
  }

  const head = h('b', {});
  await draw();
  if (role === 'manager') drawWeek();
  return h('div', {}, h('p', {}, head, ' ', h('span', { class: 'muted small' }, 'افتح الصندوق، رد على العملاء من هناك، وبعدين علّم إنك راجعته.')), box, week);
}
