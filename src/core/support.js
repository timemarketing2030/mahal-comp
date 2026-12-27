// «🛠️ ملاحظة للدعم الفني» من أي شاشة: كلام وصوت وصور في رسالة واحدة. المكان والجهاز والإصدار بيتبعتوا لوحدهم.
import { h } from './ui.js';
import { uiSheet, uiAlert } from './dialog.js';
import { APP_VERSION } from './config.js';
import { deviceName, prepChatFile } from './store.js';
import { startRecorder, fmtDur } from './recorder.js';

const MAX = 6;
// المسودة بتفضل لو الحوار اتقفل بالغلط أو الإرسال وقع، وبتتمسح بعد الإرسال بس
const newDraft = () => ({ text: '', files: [] });
let draft = newDraft();

// خانة الكتابة + 🎤 + 📷: للملاحظة الجديدة وللرد. d = { text, files: [{ file, url, up? }] }
export function composer(store, d, { placeholder, rows = 4 } = {}) {
  const err = h('div', { class: 'sup-err', role: 'alert', hidden: true });
  const fail = t => { err.textContent = t || ''; err.hidden = !t; };
  const text = h('textarea', { class: 'mdlg-in', rows, maxlength: 3000, dir: 'auto', placeholder, 'aria-label': placeholder, oninput: () => { d.text = text.value; } });
  text.value = d.text;
  const list = h('div', { class: 'sup-files' });
  const paint = () => list.replaceChildren(...d.files.map(x => h('div', { class: 'sup-f' + (/^audio/.test(x.file.type) ? ' aud' : '') },
    /^audio/.test(x.file.type) ? [h('span', {}, '🎤 ' + fmtDur(x.file.dur || 0)), h('audio', { controls: true, preload: 'metadata', src: x.url })] : h('img', { src: x.url, alt: x.file.name }),
    h('button', { type: 'button', class: 'sup-x', title: 'شيله', 'aria-label': 'شيل المرفق', onclick: () => { URL.revokeObjectURL(x.url); d.files = d.files.filter(y => y !== x); paint(); } }, '✕'))));
  const add = files => {
    fail('');
    for (const f of files) {
      if (!/^(image\/(jpeg|png|webp|gif|heic|heif)|audio\/)/.test(f.type)) { fail('ينفع صور وتسجيل صوت بس.'); continue; }
      if (d.files.length >= MAX) { fail(`أقصى عدد ${MAX} مرفقات في المرة.`); break; }
      d.files.push({ file: f, url: URL.createObjectURL(f) });
    }
    paint();
  };
  const pick = h('input', { type: 'file', accept: 'image/*', multiple: true, hidden: true, onchange: () => { add([...pick.files]); pick.value = ''; } });
  let rec = null, busy = false, gone = false;
  const recB = h('button', { type: 'button', class: 'btn', onclick: () => rec ? stopRec() : startRec() });
  const recX = h('button', { type: 'button', class: 'btn', onclick: async () => { const r = rec; rec = null; label(); await r?.cancel(); } }, '✕ إلغاء التسجيل');
  const label = s => { recB.textContent = rec ? `⏹ وقّف التسجيل ${fmtDur(s || 0)}` : '🎤 سجّل صوت'; recB.classList.toggle('sup-rec', !!rec); recX.hidden = !rec; };
  const startRec = async () => {
    if (busy) return;
    if (d.files.length >= MAX) return fail(`أقصى عدد ${MAX} مرفقات في المرة.`);
    busy = true; fail('');
    try { const r = await startRecorder({ onTick: s => rec && label(s), onMax: () => stopRec() }); if (gone) r.cancel(); else { rec = r; label(); } }
    catch (e) { fail(e.message); }
    busy = false;
  };
  const stopRec = async () => { const r = rec; rec = null; label(); const f = await r?.stop(); if (f) add([f]); else if (r) fail('التسجيل كان قصير قوي. سجّل تاني.'); };
  text.addEventListener('paste', e => { const fs = [...(e.clipboardData?.files || [])]; if (fs.length) { e.preventDefault(); add(fs); } });
  label(); paint();
  const el = h('div', { class: 'sup-c', tabindex: '-1' }, text, h('div', { class: 'chips' }, recB, recX, h('button', { type: 'button', class: 'btn', onclick: () => pick.click() }, '📷 ضيف صورة'), pick), list, err);
  return {
    el,
    // لو الحوار اتقفل والتسجيل شغال: المايك يتقفل واللي اتسجل يفضل في المسودة
    async close() { gone = true; if (rec) await stopRec(); },
    // بيقفل التسجيل ويرفع المرفقات (اللي اترفع قبل كده مايترفعش تاني) ويرجّع { text, files }
    async collect() {
      if (rec) await stopRec();
      if (!d.text.trim() && !d.files.length) throw new Error('اكتب الملاحظة أو سجّل صوت أو ضيف صورة.');
      for (const x of d.files) if (!x.up) {
        const p = await prepChatFile(x.file);
        if (p.size > 10 * 1024 * 1024) throw new Error(`«${x.file.name}» أكبر من 10 ميجا.`);
        x.up = { ...await store.call('support', { action: 'upload', name: p.name, type: p.type.split(';')[0], data: p.data }), ...(x.file.dur ? { dur: x.file.dur } : {}) };
      }
      return { text: d.text.trim(), files: d.files.map(x => x.up) };
    },
  };
}

export async function openSupport(store) {
  const ctx = { page: location.hash.split('/').slice(0, 3).join('/'), title: document.querySelector('header.top h1')?.textContent || '', version: APP_VERSION, device: deviceName(), width: innerWidth };
  const c = composer(store, draft, { placeholder: 'إيه اللي محتاج يتصلّح أو يتحسّن؟' });
  const sent = await uiSheet('ملاحظة للدعم الفني', {
    ok: 'ابعت', field: c.el, body: h('p', {}, 'اكتب أو سجّل صوت أو ضيف صورة. مكانك في المنصة ونوع جهازك بيوصلوا معاها.'),
    onOk: async b => {
      b.disabled = true; b.textContent = 'بيبعت…';
      try { await store.call('support', { action: 'send', ctx, ...await c.collect() }); return { value: true }; }
      catch (e) { return { error: e.message }; }
      finally { b.disabled = false; b.textContent = 'ابعت'; }
    },
  });
  await c.close();
  if (!sent) return;
  draft.files.forEach(x => URL.revokeObjectURL(x.url)); draft = newDraft();
  dispatchEvent(new Event('mahal-support'));
  uiAlert('✅ ملاحظتك وصلت للدعم الفني. الرد هييجيلك في الإشعارات، وتلاقيه في صفحة «الدعم الفني».');
}
