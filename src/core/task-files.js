// شغل المهمة على الكارت: صاحبها يرفع صور/ملفات/لينك ويبعت للاعتماد، والمعتمد يشوف ويعتمد أو يعلّم اللي محتاج تعديل.
// القواعد في functions/src/task-files.js، والرفع من دالة taskFile.
import { h, safeHref } from './ui.js';
import { uiConfirm, uiError, uiForm } from './dialog.js';
import { canAttach, embedUrl, fileBlock, swapPending, waitsFor, takesFiles } from '../shared/task-files.js';
import { judgeBtns } from './task-stage.js';
import { judgeStep, teamLeft } from '../shared/task-crew.js';
import { followBox } from './task-crew.js';
import { isLeader } from './permissions.js';
import { taskTitle } from './task-card.js';

export { waitsFor, takesFiles, swapPending };
const isImg = f => /^image\//.test(f.type || ''), isVid = f => /^video\//.test(f.type || '');
const icon = f => f.type === 'link' ? '🔗' : isVid(f) ? '🎬' : /pdf/.test(f.type) ? '📕' : /zip|rar/.test(f.type + f.name) ? '🗜️' : '📄';
const mb = n => n >= 1048576 ? (n / 1048576).toFixed(1) + ' ميجا' : Math.max(1, Math.round(n / 1024)) + ' ك.ب';
// اللي المعتمد علّم عليه «يتعدّل» (بيروح مع «محتاج تعديل»)
const marks = new Map();
export const marked = t => [...(marks.get(t.id) || [])];

// عرض الصور والفيديو بالحجم الكامل، مع تقليب
export function viewFiles(files, id) {
  const l = files.filter(f => isImg(f) || isVid(f)); let i = Math.max(0, l.findIndex(f => f.id === id));
  if (!l.length) return;
  const stage = h('div', { class: 'iv-stage' }), name = h('b', { class: 'no-dialect', dir: 'auto' }), count = h('small', { class: 'iv-n' }), dl = h('a', { class: 'iv-btn', title: 'افتح الأصل أو نزّله', 'aria-label': 'افتح الأصل أو نزّله', target: '_blank', rel: 'noopener' }, '⬇️');
  const go = d => { if (l[i + d]) { i += d; show(); } };
  const show = () => { const f = l[i]; name.textContent = f.name; count.textContent = l.length > 1 ? `${i + 1} / ${l.length}` : ''; dl.href = f.url;
    stage.replaceChildren(...[isVid(f) ? h('video', { class: 'iv-img', src: f.url, controls: true, playsinline: true }) : h('img', { class: 'iv-img', src: f.url, alt: f.name }),
      i ? h('button', { type: 'button', class: 'iv-nav iv-prev', 'aria-label': 'اللي قبلها', onclick: () => go(-1) }, '›') : null, i < l.length - 1 ? h('button', { type: 'button', class: 'iv-nav iv-next', 'aria-label': 'اللي بعدها', onclick: () => go(1) }, '‹') : null].filter(Boolean)); };
  // dialog عشان يطلع فوق أي رسالة مفتوحة
  const view = h('dialog', { class: 'img-view tf-view', 'aria-label': 'معاينة الشغل' }, h('div', { class: 'iv-head' }, h('button', { type: 'button', class: 'iv-btn', 'aria-label': 'رجوع', onclick: () => view.close() }, '✕'), h('div', { class: 'iv-who' }, name), count, dl), stage);
  view.addEventListener('close', () => view.remove());
  view.addEventListener('keydown', e => { if (e.key === 'ArrowLeft') go(1); else if (e.key === 'ArrowRight') go(-1); });
  let x0 = null;
  view.addEventListener('touchstart', e => { x0 = e.touches.length === 1 ? e.touches[0].clientX : null; }, { passive: true });
  view.addEventListener('touchend', e => { if (x0 == null) return; const d = e.changedTouches[0].clientX - x0; x0 = null; if (Math.abs(d) > 50) go(d > 0 ? 1 : -1); });
  stage.addEventListener('click', e => { if (e.target === stage) view.close(); });
  show(); document.body.append(view); view.showModal();
}

// شبكة الشغل. pick: المعتمد يعلّم اللي محتاج تعديل، drop(f): صاحبها يشيل
export function filesGrid(t, { pick = false, drop = null, show = null, can = () => true } = {}) {
  const l = t.files || []; if (!l.length) return null;
  const on = marks.get(t.id) || new Set();
  return h('div', { class: 'tf-grid' }, l.map(f => {
    const seen = isImg(f) || isVid(f), href = safeHref(f.url), tag = f.redo ? h('span', { class: 'tf-tag red' }, '↩️ يتعدّل') : f.fresh && t.reworks ? h('span', { class: 'tf-tag green' }, 'جديد') : null;
    const open = h('a', { class: 'tf-open', href, target: '_blank', rel: 'noopener', title: f.name, onclick: e => { if (show && !e.ctrlKey && !e.metaKey) { e.preventDefault(); show(f); } else if (seen && !e.ctrlKey && !e.metaKey) { e.preventDefault(); viewFiles(l, f.id); } } },
      isImg(f) ? h('img', { src: f.thumb || f.url, alt: f.name, loading: 'lazy' }) : h('span', { class: 'tf-ic' }, icon(f)), isImg(f) ? null : h('small', { class: 'no-dialect', dir: 'auto' }, f.name), t.team?.length && f.byName ? h('small', { class: 'tf-by no-dialect', dir: 'auto' }, f.byName) : null);
    const box = h('div', { class: 'tf-item' + (f.redo ? ' redo' : '') + (on.has(f.id) ? ' marked' : '') }, open, tag,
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
    bar.replaceChildren(h('b', { class: 'no-dialect', dir: 'auto' }, f.name), t.team?.length && f.byName ? h('small', { class: 'muted no-dialect', dir: 'auto' }, f.byName) : '', out, embed ? h('small', { class: 'muted' }, 'لو ماظهرش، افتح اللينك: محتاج يكون متشارك معاك.') : '');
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
  const input = h('input', { type: 'file', multiple: true, class: 'tf-in', hidden: true, tabindex: -1, onchange: () => { const l = [...input.files]; input.value = ''; send(l); } });
  let busy = false;
  const setBusy = v => { busy = v; onBusy?.(v); draw(); };
  const act = async run => { if (busy) return; setBusy(true); try { await run(); } catch (e) { uiError(e.message); } st.textContent = ''; setBusy(false); onChange?.(); };
  const send = l => l.length && act(async () => {
    const bad = [];
    for (const [i, f] of l.entries()) {
      const no = fileBlock(f); if (no) { bad.push(`${f.name}: ${no}`); continue; }
      const say = p => { st.textContent = `⏳ بيترفع${l.length > 1 ? ` ${i + 1} من ${l.length}` : ''}… ${Math.round(p * 100)}%`; }; say(0);
      try { t.files = await store.taskUpload(t.id, f, say); draw(); } catch (e) { bad.push(`${f.name}: ${e.message}`); }
    }
    if (bad.length) throw new Error('ماترفعش:\n' + bad.join('\n'));
  });
  const link = async () => {
    const v = await uiForm('لينك الشغل؟ درايف أو أي لينك يفتح عند اللي هيعتمد.', { url: ['اللينك', h('input', { type: 'url', dir: 'ltr', placeholder: 'https://' })], name: ['اسمه (اختياري)', h('input', { maxlength: 80 })] }, { ok: 'ضيفه', check: x => (/^https:\/\/\S+\.\S+/.test(x.url.trim()) ? null : 'اللينك لازم يبدأ بـ https://') });
    if (v) act(async () => { t.files = (await store.call('taskFile', { action: 'link', id: t.id, url: v.url.trim(), name: v.name })).files; });
  };
  const drop = async f => { if (busy || !await uiConfirm(`تمسح «${f.name}»؟ مش هيرجع تاني.`, { ok: 'امسح', danger: true })) return; act(async () => { t.files = (await store.call('taskFile', { action: 'drop', id: t.id, file: f.id })).files; }); };
  function draw() {
    const redo = (t.files || []).filter(f => f.redo).length;
    box.replaceChildren(...[filesGrid(t, { drop: busy ? null : drop, can: f => me === t.assignee || f.by === me }),
      redo ? h('small', { class: 'muted' }, swapPending(t.files) ? 'ارفع النسخة المعدّلة، واللي عليه «يتعدّل» هيتمسح لوحده لما تبعتها.' : 'اللي عليه «يتعدّل» هيتمسح لما تبعت الجديد.') : null,
      h('div', { class: 'chips' }, h('button', { type: 'button', class: 'btn', disabled: busy, onclick: () => input.click() }, '📎 ', redo ? 'ارفع المعدّل' : t.files?.length ? 'ارفع كمان' : 'ارفع الشغل'), h('button', { type: 'button', class: 'btn', disabled: busy, onclick: link }, '🔗 لينك'), st), input].filter(Boolean));
  }
  box.addEventListener('dragover', e => { e.preventDefault(); box.classList.add('over'); });
  box.addEventListener('dragleave', () => box.classList.remove('over'));
  box.addEventListener('drop', e => { e.preventDefault(); box.classList.remove('over'); send([...e.dataTransfer.files]); });
  draw(); return box;
}
// قبل «ابعت للاعتماد»: طُلب بديل ومارفعش حاجة
export const swapOk = async t => await teamOk(t) && (!swapPending(t.files) || uiConfirm('لسه مارفعتش النسخة المعدّلة. هتبعت نفس الشغل القديم زي ما هو؟', { ok: 'ابعته زي ما هو' }));
// فيه حد شغال معاه ولسه ماقالش خلصت
const teamOk = async t => { const l = teamLeft(t).map(p => p.name || p.email); return !l.length || uiConfirm(`لسه ماخلصش: ${l.join('، ')}. لو بعتها دلوقتي مش هيقدروا يرفعوا إلا لو رجعت للتعديل.`, { title: 'تبعتها من غيرهم؟', ok: 'ابعتها' }); };

// كارت الشغل عند المعتمد: مين، إيه، الملفات، وزرارين واضحين
export function reviewItem(store, t, { brand = '', after, view = false, me = '' } = {}) {
  return h('li', { class: 'tf-review' },
    h('div', {}, taskTitle(t, { after }), ' ', t.followOkAt ? h('span', { class: 'pill green' }, '👁️ ', h('span', { class: 'no-dialect' }, t.followOkName || t.followName), ' اعتمدها') : t.follow === me ? h('span', { class: 'pill purple' }, '👁️ إنت المتابع') : null, ' ', t.reworks ? h('span', { class: 'pill blue' }, 'نسخة معدّلة') : null),
    h('small', { class: 'muted' }, [t.assigneeName || t.assignee, brand, t.doneAt ? new Date(t.doneAt?.toDate?.() || t.doneAt).toLocaleString('ar-EG-u-nu-latn', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Riyadh' }) : ''].filter(Boolean).join(' · ')),
    t.reworkNote ? h('div', { class: 'small' }, '↩️ كان المطلوب: ', h('span', { class: 'no-dialect' }, t.reworkNote)) : null,
    t.note ? h('div', { class: 'small' }, '💬 ', h('span', { class: 'no-dialect' }, t.note)) : null,
    filesGrid(t, { pick: !view }), view ? null : h('div', { class: 'chips tf-judge' }, judgeBtns(store, t, after, true, judgeStep(t, me))));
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
