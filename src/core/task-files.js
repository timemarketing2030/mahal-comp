// شغل المهمة على الكارت: صاحبها يرفع صور/ملفات/لينك ويبعت للاعتماد، والمعتمد يشوف ويعتمد أو يعلّم اللي محتاج تعديل.
// القواعد في functions/src/task-files.js، والرفع من دالة taskFile.
import { editsLeft } from '../shared/work-chat.js';
import { h, safeHref } from './ui.js';
import { uiAlert, uiConfirm, uiError, uiForm, uiPrompt } from './dialog.js';
import { closeOk } from './task-link.js';
import { doneToast } from './task-undo.js';
import { canAttach, driveRef, embedUrl, fileBlock, pullable, pullBlock, swapPending, urlBlock, waitsFor, takesFiles } from '../shared/task-files.js';
import { SLOTS, isSite, slotOf, slotsLeft } from '../shared/task-land.js';
import { judgeBtns } from './task-stage.js';
import { judgeStep, teamLeft } from '../shared/task-crew.js';
import { followBox } from './task-crew.js';
import { isLeader } from './permissions.js';
import { viewFiles } from './file-view.js';
import { taskTitle } from './task-card.js';

export { viewFiles, waitsFor, takesFiles, swapPending };
const isImg = f => /^image\//.test(f.type || ''), isVid = f => /^video\//.test(f.type || '');
const icon = f => f.type === 'link' ? '🔗' : isVid(f) ? '🎬' : /pdf/.test(f.type) ? '📕' : /zip|rar/.test(f.type + f.name) ? '🗜️' : '📄';
const mb = n => n >= 1048576 ? (n / 1048576).toFixed(1) + ' ميجا' : Math.max(1, Math.round(n / 1024)) + ' ك.ب';
// اللي المعتمد علّم عليه «يتعدّل» (بيروح مع «محتاج تعديل»)
const marks = new Map();
export const marked = t => [...(marks.get(t.id) || [])];

// لينك الدرايف: المنصة بتسحب ملفاته على المهمة نفسها، ملف ملف. src = { url } لينك جديد، أو { from } لينك متسلّم قبل كده
async function pull(store, t, src, say) {
  say('⏳ بنفتح لينك الدرايف…');
  const { pull: l, skip = [] } = await store.call('taskFile', { action: 'link', id: t.id, ...src }), bad = [];
  for (const [i, f] of l.entries()) {
    say(`⏳ بيتسحب من الدرايف ${i + 1} من ${l.length}…`);
    try { t.files = (await store.call('taskFile', { action: 'pull', id: t.id, ...src, file: f.file, last: i === l.length - 1 && !bad.length })).files; } catch (e) { bad.push(`${f.name}: ${e.message}`); }
  }
  if (bad.length) throw new Error('ماتسحبش:\n' + bad.join('\n'));
  if (skip.length) await uiAlert('نوعها مش مسموح على المهمة، فمااتسحبتش: ' + skip.join('، '), { title: 'الباقي اتسحب' });
}
const stuck = t => (t.files || []).filter(pullable);
// شغل اتسلّم بلينك درايف قبل كده: زرار بيجيب ملفاته هنا عشان تبان وتنزل في مكانها
export function pullBar(store, t, { me, boss = false, after }) {
  const l = stuck(t); if (!l.length || pullBlock(t, me, boss)) return null;
  const st = h('small', { class: 'tf-st', role: 'status' }, 'الشغل لسه على الدرايف. هاته هنا عشان تشوفه، وينزل في مكانه لما يتعتمد.');
  return h('div', { class: 'chips tf-pull' }, h('button', { type: 'button', class: 'btn', onclick: async e => { const b = e.currentTarget; b.disabled = true; try { for (const f of l) await pull(store, t, { from: f.id }, x => { st.textContent = x; }); } catch (x) { uiError(x.message); } b.disabled = false; await after?.(); } }, '⬇️ هات الملفات من الدرايف'), st);
}
// قبل الاعتماد: لينك الدرايف بيتسحب الأول، وإلا الشغل مش هينزل في مكانه. false = ماتعتمدش
export async function pulledOk(store, t) {
  if (!stuck(t).length) return true;
  try { for (const f of stuck(t)) await pull(store, t, { from: f.id }, () => {}); return true; } catch (e) { return uiConfirm(`${e.message}\nلو اعتمدت كده الشغل مش هينزل في المكتبة ولا فولدر البراند.`, { title: 'تعتمد من غير الملفات؟', ok: 'اعتمد كده' }); }
}

// بنر «واجهة الموقع»: مقاس كل ملف (كمبيوتر أو موبايل)
const slotText = k => `${SLOTS[k].icon} ${SLOTS[k].name}`;
const slotTag = (t, f) => { const k = isSite(t) && slotOf(f, t.files); return k ? h('span', { class: 'tf-slot' }, slotText(k)) : null; };
// شبكة الشغل. pick: المعتمد يعلّم اللي محتاج تعديل، drop(f): صاحبها يشيل
export function filesGrid(t, { pick = false, drop = null, show = null, can = () => true } = {}) {
  const l = t.files || []; if (!l.length) return null;
  const on = marks.get(t.id) || new Set();
  return h('div', { class: 'tf-grid' }, l.map(f => {
    const seen = isImg(f) || isVid(f), href = safeHref(f.url), tag = f.redo ? h('span', { class: 'tf-tag red' }, '↩️ يتعدّل') : f.fresh && t.reworks ? h('span', { class: 'tf-tag green' }, 'جديد') : null;
    const open = h('a', { class: 'tf-open', href, target: '_blank', rel: 'noopener', title: f.name, onclick: e => { if (show && !e.ctrlKey && !e.metaKey) { e.preventDefault(); show(f); } else if (seen && !e.ctrlKey && !e.metaKey) { e.preventDefault(); viewFiles(l, f.id); } } },
      isImg(f) ? h('img', { src: f.thumb || f.url, alt: f.name, loading: 'lazy' }) : h('span', { class: 'tf-ic' }, icon(f)), isImg(f) ? null : h('small', { class: 'no-dialect', dir: 'auto' }, f.name), t.team?.length && f.byName ? h('small', { class: 'tf-by no-dialect', dir: 'auto' }, f.byName) : null);
    const box = h('div', { class: 'tf-item' + (f.redo ? ' redo' : '') + (on.has(f.id) ? ' marked' : '') }, open, tag, slotTag(t, f),
      drop && can(f) ? h('button', { type: 'button', class: 'tf-x', 'aria-label': 'امسح ' + f.name, onclick: () => drop(f) }, '✕') : null);
    if (pick && l.length > 1) box.append(h('button', { type: 'button', class: 'tf-mark', 'aria-pressed': String(on.has(f.id)), onclick: e => {
      on.has(f.id) ? on.delete(f.id) : on.add(f.id); marks.set(t.id, on); const v = on.has(f.id); box.classList.toggle('marked', v); e.currentTarget.setAttribute('aria-pressed', String(v)); e.currentTarget.textContent = v ? '✓ يتعدّل' : 'يتعدّل؟';
    } }, on.has(f.id) ? '✓ يتعدّل' : 'يتعدّل؟'));
    return box;
  }));
}

// الشغل كبير جوه كارت المهمة: الصورة بالكامل، والفيديو بيشتغل مكانه، والباقي تحته مصغّر. بيفضل على نفس الملف لما الكارت يترسم تاني
const last = new Map();
export function workView(t, { pick = false } = {}) {
  const l = t.files || []; if (!l.length) return null;
  const stage = h('div', { class: 'tf-stage' }), bar = h('div', { class: 'tf-cap' });
  const show = f => {
    last.set(t.id, f.id);
    const href = safeHref(f.url), embed = f.type === 'link' ? embedUrl(f.url) : '', out = h('a', { class: 'btn', href, target: '_blank', rel: 'noopener' }, f.type === 'link' ? '🔗 افتح اللينك' : '⬇️ افتح الأصل');
    const none = text => h('div', { class: 'tf-none' }, h('span', { class: 'tf-ic' }, icon(f)), h('p', { class: 'muted small' }, text));
    stage.replaceChildren(isImg(f) ? h('button', { type: 'button', class: 'tf-full', title: 'كبّرها', 'aria-label': 'كبّرها', onclick: () => viewFiles(l, f.id) }, h('img', { src: f.url, alt: f.name }))
      : isVid(f) ? h('video', { src: f.url, poster: f.thumb || null, controls: true, playsinline: true, preload: 'metadata', onerror: () => stage.replaceChildren(none('المتصفح مش بيشغّل النوع ده. افتح الأصل ونزّله.')) })
      : embed ? h('iframe', { src: embed, title: f.name, allow: 'fullscreen; autoplay', allowfullscreen: true, loading: 'lazy' }) : none(f.type === 'link' ? 'اللينك ده بيتفتح بره المنصة.' : 'الملف ده بيتفتح أو بينزل من الزرار.'));
    bar.replaceChildren(slotTag(t, f) || '', h('b', { class: 'no-dialect', dir: 'auto' }, f.name), isSite(t) && f.w ? h('small', { class: 'muted', dir: 'ltr' }, `${f.w}×${f.h}`) : '', t.team?.length && f.byName ? h('small', { class: 'muted no-dialect', dir: 'auto' }, f.byName) : '', out, embed ? h('small', { class: 'muted' }, 'لو ماظهرش، افتح اللينك: محتاج يكون متشارك معاك.') : '');
    strip?.querySelectorAll('.tf-item').forEach((x, i) => x.classList.toggle('on', l[i] === f));
  };
  const strip = l.length > 1 ? filesGrid(t, { pick, show: f => { show(f); stage.scrollIntoView({ block: 'nearest' }); } }) : null;
  show(l.find(f => f.id === last.get(t.id)) || l.find(f => f.fresh) || l[0]);
  return h('div', { class: 'tf-work' }, stage, bar, strip);
}

// صاحب المهمة: ارفع / لينك / امسح. onBusy(true) والرفع شغال، onChange بعد أي تغيير
export function uploadBox(store, t, { onChange = null, onBusy = null, me = t.assignee } = {}) { // me = صاحبها أو حد شغال معاه
  if (!canAttach(t, me)) return null;
  const box = h('div', { class: 'tf-box' }), st = h('small', { class: 'tf-st', role: 'status' });
  const input = h('input', { type: 'file', multiple: true, class: 'tf-in', hidden: true, tabindex: -1, onchange: () => { const l = [...input.files]; input.value = ''; send(l, slot); } });
  let busy = false, slot = '';
  const ask = k => { slot = k; input.click(); };
  const setBusy = v => { busy = v; onBusy?.(v); draw(); };
  const act = async run => { if (busy) return; setBusy(true); try { await run(); } catch (e) { uiError(e.message); } st.textContent = ''; setBusy(false); onChange?.(); };
  const send = (l, k = '') => l.length && act(async () => {
    const bad = [];
    for (const [i, f] of l.entries()) {
      const no = fileBlock(f); if (no) { bad.push(`${f.name}: ${no}`); continue; }
      const say = p => { st.textContent = `⏳ بيترفع${l.length > 1 ? ` ${i + 1} من ${l.length}` : ''}… ${Math.round(p * 100)}%`; }; say(0);
      try { t.files = await store.taskUpload(t.id, f, say, k); draw(); } catch (e) { bad.push(`${f.name}: ${e.message}`); }
    }
    if (bad.length) throw new Error('ماترفعش:\n' + bad.join('\n'));
  });
  const link = async () => {
    const v = await uiForm('لينك ملف أو فولدر على الدرايف: المنصة بتسحب الملفات منه وتحطها هنا على المهمة. لازم يكون مفتوح لأي حد معاه اللينك.', { url: ['اللينك', h('input', { type: 'url', dir: 'ltr', placeholder: 'https://drive.google.com/…' })], name: ['اسمه (اختياري)', h('input', { maxlength: 80 })] }, { title: 'لينك الشغل', ok: 'ضيفه', check: x => urlBlock(x.url) });
    if (v) act(async () => { const url = v.url.trim(); if (driveRef(url)) return pull(store, t, { url }, x => { st.textContent = x; }); t.files = (await store.call('taskFile', { action: 'link', id: t.id, url, name: v.name })).files; });
  };
  const drop = async f => { if (busy || !await uiConfirm(`تمسح «${f.name}»؟ مش هيرجع تاني.`, { ok: 'امسح', danger: true })) return; act(async () => { t.files = (await store.call('taskFile', { action: 'drop', id: t.id, file: f.id })).files; }); };
  function draw() {
    const redo = (t.files || []).filter(f => f.redo).length, site = isSite(t), left = site ? slotsLeft(t) : [];
    box.replaceChildren(...[filesGrid(t, { drop: busy ? null : drop, can: f => me === t.assignee || f.by === me }),
      redo ? h('small', { class: 'muted' }, swapPending(t.files) ? 'ارفع النسخة المعدّلة، واللي عليه «يتعدّل» هيتمسح لوحده لما تبعتها.' : 'اللي عليه «يتعدّل» هيتمسح لما تبعت الجديد.') : null,
      site && left.length ? h('small', { class: 'muted' }, left.length > 1 ? 'البنر بمقاسين: واحد للكمبيوتر وواحد للموبايل.' : `ناقص مقاس ال${SLOTS[left[0]].name}.`) : null,
      h('div', { class: 'chips' }, site ? Object.keys(SLOTS).map(k => h('button', { type: 'button', class: 'btn', disabled: busy, onclick: () => ask(k) }, slotText(k), left.includes(k) ? ': ارفعه' : ' ✓')) : null, h('button', { type: 'button', class: 'btn', disabled: busy, onclick: () => ask('') }, '📎 ', site ? 'ملف تاني' : redo ? 'ارفع المعدّل' : t.files?.length ? 'ارفع كمان' : 'ارفع الشغل'), h('button', { type: 'button', class: 'btn', disabled: busy, onclick: link }, '🔗 لينك'), st), input].filter(Boolean));
  }
  box.addEventListener('dragover', e => { e.preventDefault(); box.classList.add('over'); });
  box.addEventListener('dragleave', () => box.classList.remove('over'));
  box.addEventListener('drop', e => { e.preventDefault(); box.classList.remove('over'); send([...e.dataTransfer.files]); });
  draw(); return box;
}
// قبل «ابعت للاعتماد»: طُلب بديل ومارفعش حاجة
// تعديلات لسه ماتعلّمش عليها «اتعمل»
const leftOk = async t => { const n = editsLeft(t.edits); return !n || uiConfirm('اللي بيعتمد هيشوف إنها لسه ماتعلّمش عليها.', { title: n === 1 ? 'فاضل تعديل واحد. تبعت كده؟' : `فاضل ${n} تعديلات. تبعت كده؟`, ok: 'ابعت كده' }); };
export const swapOk = async t => await leftOk(t) && await teamOk(t) && await sizesOk(t) && (!swapPending(t.files) || uiConfirm('لسه مارفعتش النسخة المعدّلة. هتبعت نفس الشغل القديم زي ما هو؟', { ok: 'ابعته زي ما هو' }));
// بنر واجهة الموقع ناقص مقاس
const sizesOk = async t => { const l = t.files?.length && isSite(t) ? slotsLeft(t) : []; return !l.length || uiConfirm(`البنر لسه ناقص مقاس ${l.map(k => `ال${SLOTS[k].name}`).join(' ومقاس ')}.`, { title: 'تبعته كده؟', ok: 'ابعته كده' }); };
// رفع الشغل وتسليمه من كارت المهمة نفسه (زي «صفحتي»). done: صاحبها بس اللي بيبعت
export function handIn(store, t, { me, after, onBusy }) {
  const mine = t.assignee === me, send = h('button', { type: 'button', class: 'primary' }), say = () => { send.textContent = t.files?.length ? '📤 ابعت للاعتماد' : '✓ خلصت من غير ملف'; };
  const up = uploadBox(store, t, { me, onBusy: v => { send.disabled = v; onBusy?.(v); }, onChange: () => { say(); after?.(); } }); if (!up) return null;
  send.onclick = async () => {
    if (!await closeOk(t) || !await swapOk(t)) return;
    const note = await uiPrompt(t.files?.length ? 'تبعت الشغل للاعتماد؟ اكتب ملاحظة للي هيراجعه لو تحب (اختياري).' : 'تحب تكتب ملاحظة للي نزّل المهمة؟ (اختياري)', '', { long: true, ok: t.files?.length ? '📤 ابعته' : '✓ خلصت' }); if (note === null) return;
    send.disabled = true;
    try { await store.call('teamTask', { action: 'done', id: t.id, note }); await after?.(); doneToast(store, t, after); } catch (e) { send.disabled = false; uiError(e.message); }
  };
  say(); return h('div', { class: 'tf-in-card' }, up, mine ? send : h('small', { class: 'muted' }, 'بعد ما تخلص، صاحب المهمة هو اللي بيبعت الشغل كله للاعتماد.'));
}
// فيه حد شغال معاه ولسه ماقالش خلصت
const teamOk = async t => { const l = teamLeft(t).map(p => p.name || p.email); return !l.length || uiConfirm(`لسه ماخلصش: ${l.join('، ')}. لو بعتها دلوقتي مش هيقدروا يرفعوا إلا لو رجعت للتعديل.`, { title: 'تبعتها من غيرهم؟', ok: 'ابعتها' }); };

// كارت الشغل عند المعتمد: مين، إيه، الملفات، وزرارين واضحين
export function reviewItem(store, t, { brand = '', after, view = false, me = '' } = {}) {
  return h('li', { class: 'tf-review' },
    h('div', {}, taskTitle(t, { after }), ' ', t.followOkAt ? h('span', { class: 'pill green' }, '👁️ ', h('span', { class: 'no-dialect' }, t.followOkName || t.followName), ' اعتمدها') : t.follow === me ? h('span', { class: 'pill purple' }, '👁️ إنت المتابع') : null, ' ', t.reworks ? h('span', { class: 'pill blue' }, 'نسخة معدّلة') : null),
    h('small', { class: 'muted' }, [t.assigneeName || t.assignee, brand, t.doneAt ? new Date(t.doneAt?.toDate?.() || t.doneAt).toLocaleString('ar-EG-u-nu-latn', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Riyadh' }) : ''].filter(Boolean).join(' · ')),
    t.reworkNote ? h('div', { class: 'small' }, '↩️ كان المطلوب: ', h('span', { class: 'no-dialect' }, t.reworkNote)) : null,
    t.note ? h('div', { class: 'small' }, '💬 ', h('span', { class: 'no-dialect' }, t.note)) : null,
    filesGrid(t, { pick: !view }), view ? null : pullBar(store, t, { me, boss: true, after }), view ? null : h('div', { class: 'chips tf-judge' }, judgeBtns(store, t, after, true, judgeStep(t, me))));
}
// «شغل مستني اعتمادك» في صفحتي: بيظهر لما يبقى فيه حاجة بس
const PEEK = 5;
export function reviewBox(c) {
  const { store, user, brands, member } = c, following = followBox(c);
  const me = String(user.email || '').toLowerCase(), box = h('section', { class: 'card tf-wait', hidden: true });
  let all = [], full = false;
  const draw = () => { box.hidden = !all.length; const l = full ? all : all.slice(0, PEEK);
    box.replaceChildren(h('h3', {}, `✅ شغل مستني اعتمادك · ${all.length}`), h('ul', { class: 'tf-list' }, l.map(t => reviewItem(store, t, { brand: brands.find(b => b.id === t.brandId)?.name || '', after: load, me, view: !!user.realEmail }))),
      all.length > l.length ? h('button', { type: 'button', class: 'btn', onclick: () => { full = true; draw(); } }, `＋ ${all.length - l.length} كمان`) : ''); };
  const load = () => store.call('teamTask', isLeader(member) ? { action: 'open', review: true } : { action: 'following' }).then(l => { l = Array.isArray(l) ? l : []; following.draw(l, load); all = l.filter(t => waitsFor(t, me)).sort((a, b) => !!b.files?.length - !!a.files?.length || String(b.doneAt || '').localeCompare(String(a.doneAt || ''))); draw(); }).catch(e => console.warn('review box', e.message));
  load(); return [box, ...following.el];
}
