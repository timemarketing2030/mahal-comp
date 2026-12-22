// جدول سكريبتات الكامبين: سطر لكل بلوجر (السكريبت + لينك ريفرنس).
// نفس الشاشة بتفتح لمدير القسم من الكامبين، وللكاتب من مهمته في «صفحتي» (حتى لو مالوش دور في البلوجرز)؛ كله عن طريق دالة influencerScripts.
import { h } from '../../core/ui.js';
import { uiConfirm, uiError, uiForm, uiPrompt } from '../../core/dialog.js';
import { SCRIPT_STATUS, DELIVERY } from './model.js';

const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Riyadh' }).format(new Date());

export function openScripts({ store, brandId, id, onChange }) {
  const call = (action, x = {}) => store.call('influencerScripts', { action, brandId, id, ...x });
  const d = h('dialog', { class: 'inf-sheet', 'aria-label': 'جدول السكريبتات' });
  const body = h('div', { class: 'inf-sheet-body' }, h('p', { class: 'muted' }, 'بيحمّل…'));
  let dirty = false, data = null;
  const close = async () => { if (dirty && !await uiConfirm('تقفل من غير ما تحفظ؟\nاللي كتبته من آخر حفظ هيضيع.', { ok: 'اقفل', danger: true })) return; d.close(); };
  d.addEventListener('cancel', e => { e.preventDefault(); close(); });
  d.addEventListener('close', () => { d.remove(); onChange?.(); });
  d.append(h('div', { class: 'inf-sheet-head' }, h('b', { class: 'inf-sheet-title' }, '✍️ جدول السكريبتات'), h('button', { class: 'btn', onclick: close }, '✕ قفل')), body);
  document.body.append(d); d.showModal();

  const load = async () => {
    try { data = await call('get'); } catch (e) { body.replaceChildren(h('p', { class: 'mdlg-err' }, '⚠️ ' + e.message)); return; }
    dirty = false; draw();
  };
  function draw() {
    const { scripts: sc, me } = data, rows = structuredClone(sc.rows || {});
    let ref = sc.ref || '';
    const canWrite = me.editor || (me.writer && ['requested', 'changes'].includes(sc.status));
    const mark = () => { dirty = true; };
    d.querySelector('.inf-sheet-title').textContent = `✍️ سكريبتات «${data.name}»`;
    const info = h('div', { class: 'inf-sheet-info' },
      h('div', { class: 'chips' }, h('span', { class: 'pill' + (sc.status === 'approved' ? ' green' : sc.status === 'changes' ? ' red' : '') }, SCRIPT_STATUS[sc.status] || sc.status),
        data.brandName ? h('span', { class: 'chip' }, data.brandName) : null, data.date ? h('span', { class: 'chip' }, '📅 ' + data.date) : null,
        data.delivery ? h('span', { class: 'chip' }, DELIVERY[data.delivery]?.split(' (')[0] || '') : null,
        sc.by === 'writer' && sc.writerName ? h('span', { class: 'chip' }, '✍️ ' + sc.writerName + (sc.due ? ' · لحد ' + sc.due : '')) : null),
      data.products.length ? h('div', { class: 'small' }, '🎁 المنتجات: ', h('b', {}, data.products.join('، '))) : null,
      data.deliverables ? h('div', { class: 'small' }, '🎬 المطلوب: ', h('b', {}, data.deliverables)) : null,
      sc.note ? h('div', { class: 'small', style: { whiteSpace: 'pre-line' } }, '📝 ', sc.note) : null,
      sc.status === 'changes' && sc.reviewNote ? h('div', { class: 'ho-why' }, '↩️ المطلوب يتعدّل: ', h('b', {}, sc.reviewNote)) : null,
      data.general ? h('div', { class: 'small', style: { whiteSpace: 'pre-line' } }, '💡 فكرة عامة: ', data.general) : null,
      me.editor ? h('label', { class: 'inf-f' }, h('span', {}, 'ريفرنس للكامبين كله (لينك فيديو)'), h('input', { dir: 'ltr', value: ref, placeholder: 'https://…', oninput: e => { ref = e.target.value; mark(); } }))
        : ref ? h('div', { class: 'small' }, '🔗 الريفرنس: ', h('a', { href: ref, target: '_blank', rel: 'noopener' }, 'افتح')) : null);
    const list = h('div', { class: 'inf-sheet-rows' }, data.people.map(p => {
      const r = rows[p.id] ||= { text: '', ref: '' };
      return h('div', { class: 'inf-srow' },
        h('div', { class: 'inf-srow-who' }, h('b', {}, p.name), p.accounts.length ? h('small', { class: 'muted', dir: 'ltr' }, p.accounts.join(' · ')) : null,
          p.deliverables ? h('small', {}, '🎬 ', p.deliverables) : null, p.delivery ? h('small', { class: 'muted' }, [DELIVERY[p.delivery], p.time].filter(Boolean).join(' · ')) : null),
        canWrite ? h('textarea', { rows: 5, placeholder: 'السكريبت: البداية (الهوك)، الكلام، والختام…', oninput: e => { r.text = e.target.value; mark(); } }, r.text || '')
          : h('div', { class: 'inf-srow-text' }, r.text || h('span', { class: 'muted' }, 'لسه مااتكتبش')),
        me.editor ? h('input', { dir: 'ltr', placeholder: 'ريفرنس للبلوجر ده (اختياري) https://…', value: r.ref || '', oninput: e => { r.ref = e.target.value; mark(); } })
          : r.ref ? h('a', { class: 'small', href: r.ref, target: '_blank', rel: 'noopener' }, '🔗 ريفرنس') : null);
    }));
    const msg = h('span', { class: 'small' });
    const busy = async (btn, fn) => { btn.disabled = true; msg.textContent = '…'; try { await fn(); } catch (e) { msg.textContent = ''; uiError(e.message); } btn.disabled = false; };
    const save = (extra = {}) => call('save', { rows, ...(me.editor ? { ref } : {}), ...extra });
    const btns = [];
    if (canWrite) btns.push(h('button', { class: 'btn', onclick: e => busy(e.currentTarget, async () => { await save(); dirty = false; msg.textContent = '✓ اتحفظ'; }) }, '💾 احفظ'));
    if (me.writer && canWrite) btns.push(h('button', { class: 'primary', onclick: e => busy(e.currentTarget, async () => {
      if (!await uiConfirm('تسلّم الجدول للمراجعة؟\nمش هتقدر تعدّل فيه غير لو رجعلك بملاحظة.', { ok: 'سلّم' })) return;
      await save({ submit: true }); dirty = false; await load();
    }) }, '📨 سلّم للمراجعة'));
    if (me.editor) {
      btns.push(h('button', { class: 'btn', onclick: e => busy(e.currentTarget, async () => {
        const ws = await call('writers');
        const s1 = h('select', {}, ws.map(w => h('option', { value: w.email, selected: w.name === sc.writerName }, w.name)));
        const due = h('input', { type: 'date', min: today(), value: sc.due || '' });
        const note = h('textarea', { rows: 2, placeholder: 'زي: الهوك في أول 3 ثواني، ومن غير ذكر السعر' }, sc.note || '');
        const r = await uiForm('تبعت الجدول لمين يكتبه؟', { writer: ['الكاتب', s1], due: ['لحد إمتى', due], note: ['ملاحظة', note] }, { ok: 'ابعت' });
        if (!r) return;
        if (dirty) await save();
        await call('request', r); dirty = false; await load();
      }) }, sc.by === 'writer' ? '📨 ابعته تاني / غيّر الكاتب' : '📨 ابعته لكاتب المحتوى'));
      if (sc.status !== 'approved') btns.push(h('button', { class: 'primary', onclick: e => busy(e.currentTarget, async () => {
        if (dirty) await save();
        await call('review', { approve: true }); dirty = false; await load();
      }) }, '✅ اعتمد'));
      if (sc.by === 'writer' && sc.status === 'written') btns.push(h('button', { class: 'btn', onclick: e => busy(e.currentTarget, async () => {
        const note = await uiPrompt('إيه المطلوب يتعدّل؟', '', { long: true, ok: 'رجّعه', check: v => v ? null : 'اكتب الملاحظة' });
        if (note === null) return;
        if (dirty) await save();
        await call('review', { approve: false, note }); dirty = false; await load();
      }) }, '↩️ رجّعه بملاحظة'));
    }
    body.replaceChildren(...[info,
      !canWrite && me.writer ? h('p', { class: 'muted small' }, sc.status === 'approved' ? '✅ الجدول اتعتمد.' : '⏳ الجدول عند المراجعة دلوقتي.') : null,
      list, h('div', { class: 'inf-sheet-foot chips' }, ...btns, msg)].filter(Boolean));
  }
  load();
}
