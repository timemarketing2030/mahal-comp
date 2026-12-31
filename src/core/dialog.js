// رسايل المنصة (تأكيد، تنبيه، خطأ، كتابة سطر، نسخ) بشكل واحد بدل رسايل المتصفح confirm/alert/prompt.
//   if (!await uiConfirm('تمسح ده؟ مش هيرجع تاني.', { ok: 'امسح', danger: true })) return;
//   const note = await uiPrompt('ملاحظة؟', '', { long: true });   // null = لغى
//   uiAlert('✅ اتحفظ'); uiError(e.message); uiCopy('انسخها من هنا', text);
// النص بيتقسم لوحده: السؤال أو أول جملة عنوان، والباقي شرح، والسطور اللي بعد عنوان آخره «:» قايمة.
import { h } from './ui.js';
import { pageDir } from './dialect.js';

const ICON = { ask: '؟', danger: '!', ok: '✓', warn: '!', info: 'i', copy: '⧉' };

export function splitText(text) {
  let s = String(text ?? '').trim(), tone = null;
  const m = s.match(/^(✅|⚠️|⚠)\s*/);
  if (m) { tone = m[1] === '✅' ? 'ok' : 'warn'; s = s.slice(m[0].length); }
  let [title, ...rest] = s.split('\n').map(x => x.trim()).filter(Boolean);
  title ||= '';
  const cut = title.match(/^(.{2,90}?(?:؟|[^\d\s]\.(?=\s)))\s+(.+)$/);
  if (cut) { title = cut[1]; rest = [cut[2], ...rest]; }
  const paras = [], items = [];
  let list = /[:：]$/.test(title);
  for (const l of rest) {
    if (l.startsWith('•')) items.push(l.replace(/^•\s*/, ''));
    else if (list) items.push(l);
    else { paras.push(l); list = /:$/.test(l); }
  }
  const bare = p => p.replace(/^\(([^()]*)\)\.?$/, '$1');
  return { tone, title: title.replace(/[:.]$/, ''), paras: paras.map(bare), items };
}

// صفوف مرتبة لأي قايمة جوه الرسالة: { title, sub, tag, tone }
export const uiRows = (label, rows, tone) => rows.length ? h('section', { class: 'mdlg-sec' + (tone ? ' ' + tone : '') },
  label ? h('h4', {}, label, h('span', { class: 'n' }, rows.length)) : null,
  h('ul', {}, rows.map(r => h('li', {},
    h('div', { class: 'who' }, h('b', { dir: 'auto' }, r.title), r.sub ? h('small', { dir: 'auto' }, r.sub) : null),
    r.tag ? h('span', { class: 'tag2' }, r.tag) : null)))) : null;

let seq = 0;
function open({ text, title, tone, body, ok, cancel, danger, field, onOk, value, choices }) {
  const t = splitText(text), id = 'mdlg' + ++seq;
  const kind = danger ? 'danger' : tone || t.tone || 'info';
  // عنوان مكتوب من بره: كلام النص كله بينزل تحته
  const paras = title ? [t.title, ...t.paras].filter(Boolean) : t.paras;
  return new Promise(resolve => {
    let result = value;
    const err = h('p', { class: 'mdlg-err', role: 'alert', hidden: true });
    const d = h('dialog', { class: 'mdlg ' + kind + (field ? ' has-field' : ''), 'aria-labelledby': id });
    const done = v => { result = v; d.close(); };
    const okB = choices ? null : h('button', { type: 'submit', class: 'mdlg-ok' }, ok || 'تمام');
    const picks = choices?.map(c => h('button', { type: 'button', class: 'mdlg-pick', onclick: () => done(c.value) }, h('b', {}, c.label), c.note ? h('small', {}, c.note) : null));
    const noB = cancel ? h('button', { type: 'button', class: 'mdlg-no', onclick: () => done(value) }, cancel) : null;
    const form = h('form', { onsubmit: async e => {
      e.preventDefault(); if (!okB) return;
      const r = await onOk(okB);
      if (r?.error) { err.textContent = r.error; err.hidden = false; field?.focus(); return; }
      if (r) done(r.value);
    } },
      h('div', { class: 'mdlg-head' }, h('span', { class: 'mdlg-ic', 'aria-hidden': 'true' }, ICON[kind]), h('h3', { id, dir: 'auto' }, title || t.title)),
      h('div', { class: 'mdlg-body' }, paras.map(p => h('p', { dir: pageDir() }, p)),
        t.items.length ? h('ul', { class: 'mdlg-items' }, t.items.map(x => h('li', { dir: pageDir() }, x))) : null, body, picks ? h('div', { class: 'mdlg-picks' }, picks) : null, field, err),
      h('div', { class: 'mdlg-foot' }, okB, noB));
    d.append(form);
    // الضغط بره الكارت يقفل، إلا لو فيه كتابة ممكن تضيع
    let downOut = false;
    d.addEventListener('pointerdown', e => { downOut = e.target === d; });
    d.addEventListener('click', e => { e.stopPropagation(); if (e.target === d && downOut && !field) done(value); });
    d.addEventListener('close', () => { d.remove(); resolve(result); });
    document.body.append(d); d.showModal();
    (field || (danger && noB) || okB || picks[0]).focus();
    if (field?.select) field.select();
  });
}

export const uiConfirm = (text, o = {}) => open({ cancel: 'إلغاء', tone: 'ask', ...o, text, value: false, onOk: () => ({ value: true }) });
// زرار بيعمل حاجة جوه الضغطة نفسها (زي طلب إذن الإشعارات اللي Safari بيرفضه لو اتأخر). لو فشلت الرسالة بتظهر جوه.
export const uiAction = (text, run, o = {}) => open({ cancel: 'بعدين', tone: 'ask', ...o, text, value: false, onOk: b => {
  b.disabled = true;
  let p; try { p = Promise.resolve(run()); } catch (e) { p = Promise.reject(e); } // run() جوه الضغطة على طول
  return p.then(() => ({ value: true }), e => { b.disabled = false; return { error: e.message || String(e) }; });
} });
// اختيار من كذا طريق: كل اختيار زرار { value, label, note }. بيرجّع value، أو null لو لغى.
export const uiChoice = (text, choices, o = {}) => open({ cancel: 'إلغاء', tone: 'ask', ...o, text, choices, value: null });
// حوار بمحتوى خاص (field) وحفظ جواه: onOk بيرجّع { value } أو { error }، والكلام مايضيعش لو الحفظ وقع
export const uiSheet = (text, o = {}) => open({ cancel: 'إلغاء', tone: 'ask', value: null, ...o, text });
export const uiAlert = (text, o = {}) => open({ ...o, text, onOk: () => ({ value: undefined }) });
export const uiError = (text, o = {}) => uiAlert(text, { title: 'ماكملتش', tone: 'warn', ...o });

// بيرجّع النص، أو null لو لغى. check(v) بترجّع رسالة خطأ تظهر تحت الخانة من غير ما الكلام يضيع.
export function uiPrompt(text, def = '', { long, rows, ltr, placeholder, check, ...o } = {}) {
  const field = h(long ? 'textarea' : 'input', { class: 'mdlg-in', dir: ltr ? 'ltr' : 'auto', placeholder, 'aria-label': String(text), ...(long ? { rows: rows || 3 } : { autocomplete: 'off' }) });
  field.value = def || '';
  return open({ cancel: 'إلغاء', tone: 'ask', ...o, text, field, value: null,
    onOk: () => { const error = check?.(field.value.trim()); return error ? { error } : { value: field.value }; } });
}

// كذا خانة في رسالة واحدة. fields: { اسم: [العنوان، input/select/textarea] }، وبيرجّع { اسم: القيمة } أو null.
// خليها قصيرة (مفيش سكرول جواها)، واللي بيرجّع ضغطة بالغلط يبقى زرار ظاهر في الشاشة نفسها مش هنا.
export function uiForm(text, fields, { check, ...o } = {}) {
  const els = Object.values(fields).map(f => f[1]), get = () => Object.fromEntries(Object.entries(fields).map(([k, f]) => [k, f[1].value.trim()]));
  for (const e of els) e.classList.add('mdlg-in');
  return open({ cancel: 'إلغاء', tone: 'ask', ...o, text, value: null,
    field: h('div', { class: 'mdlg-form', tabindex: '-1' }, Object.values(fields).map(([label, el]) => h('label', {}, h('span', {}, label), el))),
    onOk: () => { const v = get(), error = check?.(v); return error ? { error } : { value: v }; } });
}

// لما المتصفح يرفض النسخ لوحده: النص قدامه متعلّم وزرار ينسخه
export function uiCopy(text, content) {
  const field = h('textarea', { class: 'mdlg-in', dir: 'auto', rows: 5, readonly: true, 'aria-label': String(text) });
  field.value = content ?? '';
  return open({ text, tone: 'copy', field, ok: 'انسخ', cancel: 'إغلاق', onOk: async b => {
    let ok = false;
    try { await navigator.clipboard.writeText(field.value); ok = true; } catch { field.focus(); field.select(); try { ok = document.execCommand('copy'); } catch { ok = false; } }
    if (!ok) return { error: 'المتصفح منع النسخ. النص متعلّم، انسخه بإيدك.' };
    b.textContent = '✓ اتنسخ'; await new Promise(r => setTimeout(r, 600)); return { value: true };
  } });
}
