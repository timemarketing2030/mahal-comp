// «مطلوب مني» في استوديو المحتوى: القطع اللي مستنية دوري من داتا الاستوديو القديم (Firestore بتاعه، rows {s, o, v})
// بالدخول الموحّد، والإجراءات (فلترة الفكرة، حفظ، تسليم للمرحلة الجاية، إرجاع بسبب، رفع ملف خام/نهائي، لينك المنشور)
// بتروح لسيرفر الاستوديو نفسه (brand.modules.content.studioApi) بنفس منطقه بالظبط: الصلاحيات، فولدرات الدرايف، فحص الملفات، السجل.
import { send } from './upload.js';
import { previewOf } from './preview.js';
import { h, empty } from '../../core/ui.js';
import { remoteDb } from '../../core/remote.js';
import { captionTools } from './caption-tools.js';
import { brandSeasons } from '../../core/seasons.js';
import { autoIdeasCard } from './auto-ideas.js';
import { makeupFor } from '../products/makeup.js';
import { workFiles, liveRaw, nextStage, missingFor, shot } from './work-model.js';
import { linksOf } from '../../shared/ref-link.js';
import { workStrip, workCell, look, linkBtn, folderBtn } from './work.js';
import { briefSlot, campOf, sizeSlots } from './camp-work.js';
import { pieceSizes, sizeState } from '../../shared/camp-sizes.js';
import { dragWork } from './drag.js';
import { pieceChat } from './piece-chat.js';
import { editTurn, pieceClosed } from '../../shared/piece-chat.js';
import { uiConfirm, uiError, uiPrompt } from '../../core/dialog.js';
import { monthName } from './plan-model.js';
import { noDesign } from './times.js';
import { autoStory } from './stories.js';

// نفس مراحل الاستوديو (logic.js STAGES): المرحلة ← الدور المسؤول
export const STAGES = {
  new: ['فكرة جديدة', 'approver'], brief: ['البريف والسيناريو', 'writer'], review: ['مراجعة واعتماد السيناريو', 'reviewer'],
  script_ok: ['اعتماد السيناريو', 'approver'], shoot: ['التصوير', 'shooter'], raw_ok: ['اعتماد التصوير الخام', 'approver'], edit: ['التصميم والمونتاج', 'designer'],
  final_ok: ['اعتماد التنفيذ', 'approver'], ready: ['جاهز للنشر', 'publisher'],
  plan_draft: ['الخطة رجعت للكتابة', 'writer'], plan_review: ['مراجعة الخطة', 'reviewer'], plan_ok: ['اعتماد الخطة', 'approver'],
  camp_ok: ['اعتماد قطعة الكامبين', 'ads'], camp_ready: ['جاهزة للإعلانات', 'ads'],
};
export const COLS = ['id', 'created_at', 'created_by_email', 'created_by_name', 'kind', 'source_platform', 'link', 'summary', 'how_to_apply', 'stage', 'stage_since',
  'decision', 'decision_note', 'final_idea', 'merged_from', 'merged_into', 'content_type', 'needs_shoot', 'brief', 'script', 'review_note', 'files_link', 'publish_date',
  'post_link', 'updated_at', 'log', 'product', 'deadlines', 'folder', 'plan', 'request', 'snooze_until', 'caption', 'hashtags', 'assets', 'campaign'];

// صفوف الشيت ← قطع: أول صف (o أصغر) هو العناوين لو فيه 'id'، وإلا ترتيب COLS
export function piecesFrom(rows) {
  const sorted = rows.slice().sort((a, b) => (+a.o || 0) - (+b.o || 0));
  let head = COLS;
  if (sorted[0]?.v?.[0] === 'id') head = sorted.shift().v;
  return sorted.filter(r => r.v?.[0]).map(r => {
    const o = {}; head.forEach((k, i) => { o[k] = r.v[i] ?? ''; });
    try { o.deadlines = typeof o.deadlines === 'string' ? (o.deadlines ? JSON.parse(o.deadlines) : {}) : (o.deadlines || {}); } catch { o.deadlines = {}; }
    if (r.b) o._b = r.b;
    return o;
  });
}
export const rolesOf = teamRow => String(teamRow?.v?.[2] || '').split(/[,،]/).map(x => x.trim()).filter(Boolean);
const BACK = { review: 'brief', script_ok: 'brief', shoot: 'review', raw_ok: 'shoot', final_ok: 'edit', ready: 'edit', camp_ok: 'edit' };
// الحقول اللي كل مرحلة تعدّلها (logic.js EDITABLE)
const EDITABLE = { brief: ['brief', 'script', 'caption', 'content_type', 'needs_shoot'], review: ['script', 'caption', 'review_note', 'needs_shoot'],
  script_ok: ['decision_note', 'needs_shoot', 'product'], shoot: ['files_link'], raw_ok: ['decision_note'], edit: ['files_link'], final_ok: ['decision_note', 'publish_date', 'product', 'caption'],
  ready: ['publish_date', 'post_link', 'caption'], camp_ok: ['decision_note', 'caption'], camp_ready: ['post_link', 'decision_note'] };
const LABEL = { brief: 'البريف', script: 'السيناريو', caption: 'الكابشن', content_type: 'نوع المحتوى', needs_shoot: 'محتاج تصوير؟', review_note: 'ملاحظات المراجعة',
  decision_note: 'ملاحظة', product: 'المنتج', files_link: 'لينك الملفات (درايف)', publish_date: 'ميعاد النشر', post_link: 'لينك المنشور' };
const NEXT = { brief: 'سلّم للمراجعة', review: 'اعتمد السيناريو', script_ok: 'اعتمد', shoot: 'سلّم التصوير', raw_ok: 'اعتمد التصوير', edit: 'سلّم التصميم', final_ok: 'اعتمد التنفيذ',
  ready: 'اتنشر ✓', camp_ok: 'اعتمد للإعلانات', camp_ready: 'اترفعت على الإعلانات' };
const TYPES = ['ريل', 'بوست', 'ستوري', 'كاروسيل', 'تصميم مفرد', 'فيديو'];
const UPLOAD = { shoot: 'raw', edit: 'final', final_ok: 'final', ready: 'final' };
const days = s => { const t = Date.parse(s); return isNaN(t) ? null : Math.floor((Date.now() - t) / 864e5); };

// مصدر الفكرة: الفريق كتبها بإيده (كود F)، ولا مقترح جاي لوحده (P)، ولا من الخطة الشهرية (M)
export const origin = p => /^F\d+$/.test(String(p.id)) && !['حملة', 'خطة'].includes(p.kind) ? 'team' : /^P/.test(String(p.id)) ? 'auto' : 'plan';
export const OFF_STAGES = { archived: 'مؤرشفة', published: 'اتنشرت ✓', rejected: 'مرفوضة', merged: 'اتدمجت مع فكرة تانية', camp_done: 'خلصت في الإعلانات ✓', camp_hold: '⏸ موقوفة (ملاحظات)' };
const teamChip = p => origin(p) === 'team' ? h('span', { class: 'chip team-idea' }, '💡 فكرة ' + String(p.created_by_name || 'الفريق')) : null;
// مين يقدر يشتغل على القطعة دي دلوقتي (نفس قاعدة الاستوديو): صاحب دور المرحلة، أو المدير البديل بعد 48 ساعة على الفكرة الجديدة
export const canDoWith = roles => {
  const admin = roles.includes('admin'), isBackup = roles.includes('manager') && !roles.includes('owner') && !roles.includes('approver');
  return p => admin || roles.includes(STAGES[p.stage]?.[1]) || (p.stage === 'new' && isBackup && (Date.now() - Date.parse(p.stage_since || p.created_at)) / 36e5 >= 48);
};
const ryToday = () => new Date(Date.now() + 3 * 36e5).toISOString().slice(0, 10);
export const livePieces = (ideas, today = ryToday()) => ideas.filter(p => STAGES[p.stage] && !(p.snooze_until && String(p.snooze_until).slice(0, 10) > today));
export const isLate = (p, today = ryToday()) => { const d = p.deadlines?.[p.stage]; return !!d && String(d).slice(0, 10) < today; };
export const CAMP_ROLES = ['admin', 'approver', 'manager', 'ads', 'owner'];
// صفوف شيت الكامبينات ← كامبينات (أول صف هو العناوين)
export function campRows(rows) {
  const sorted = rows.slice().sort((a, b) => (+a.o || 0) - (+b.o || 0)), head = sorted.shift()?.v || [];
  return sorted.map(r => Object.fromEntries(head.map((k, i) => [k, r.v?.[i] ?? ''])));
}
// مدير النظام يقدر يشتغل على أي قطعة، بس اللي مش بدوره «واقف عند غيره»: بيتقسم بالمرحلة وصاحبها
export const splitMine = (pieces, roles) => {
  const own = pieces.filter(canDoWith(roles.filter(r => r !== 'admin')));
  return { own, others: roles.includes('admin') ? pieces.filter(p => !own.includes(p)) : [] };
};
export const waitingBy = (pieces, team) => Object.keys(STAGES).map(k => ({ stage: k, name: STAGES[k][0], n: pieces.filter(p => p.stage === k).length, late: pieces.filter(p => p.stage === k && isLate(p)).length,
  who: (team || []).filter(t => t.roles.includes(STAGES[k][1])).map(t => t.name) })).filter(x => x.n);
// عدّاد «صفحتي»: كام قطعة مستنية الشخص ده وكام منهم متأخر
// الخطة خطوة واحدة على الشهر كله (مراجعة أو اعتماد أو كتابة)، مش شغل على كل قطعة: قطع الخطة ← سطر لكل شهر ومرحلة
export const isPlan = p => String(p.stage || '').startsWith('plan_');
// القرار ده هو الاعتماد النهائي؟ اللي معاه المراجعة والاعتماد الاتنين بيعتمد مرة واحدة (نفس قاعدة planDecide في السيرفر)
export const planFinal = (stage, roles) => stage === 'plan_ok' || stage === 'plan_review' && roles.includes('approver');
export const planDone = (stage, r) => stage === 'plan_ok' || r?.live ? 'الخطة اتعتمدت واتوزعت ✓' : 'اتبعتت للاعتماد ✓';
const PLAN_DO = { plan_draft: 'عدّل خطة', plan_review: 'راجع خطة', plan_ok: 'اعتمد خطة' };
export function planGroups(pieces, today = ryToday()) {
  const by = new Map();
  for (const p of pieces.filter(isPlan)) {
    const month = String(p.plan || '').replace(/^'/, ''), k = month + p.stage;
    const g = by.get(k) || by.set(k, { month, stage: p.stage, n: 0, design: 0, shoot: 0, direct: 0, late: false, due: '', since: p.stage_since }).get(k);
    g.n++; g[String(p.needs_shoot) !== 'لا' ? 'shoot' : noDesign(p) ? 'direct' : 'design']++;
    if (isLate(p, today)) g.late = true;
    g.due ||= String(p.deadlines?.[p.stage] || '').slice(0, 10);
  }
  return [...by.values()].map(g => ({ ...g, title: `${PLAN_DO[g.stage]} ${/^\d{4}-\d{2}$/.test(g.month) ? monthName(g.month) : 'المحتوى'} (${g.n} ${g.n > 2 && g.n < 11 ? 'قطع' : 'قطعة'})` }));
}
// «6 بوست، 2 ريل»، ولكل دفعة في الخطة: العدد بالنوع وآخر ميعاد. الشخص يعرف عليه إيه ولحد إمتى من أول سطر
export const kindsOf = l => { const m = new Map(); for (const p of l) m.set(p.content_type || 'قطعة', (m.get(p.content_type || 'قطعة') || 0) + 1); return [...m].map(([k, n]) => `${n} ${k}`).join('، '); };
export function batchesOf(l) { const by = new Map();
  for (const p of l.filter(p => p.plan && p.deadlines?.batch)) { const k = `${String(p.plan).replace(/^'/, '')}|${p.deadlines.batch}`; by.set(k, [...(by.get(k) || []), p]); }
  const many = new Set([...by.keys()].map(k => k.split('|')[0])).size > 1;
  return [...by].sort(([a], [b]) => a.localeCompare(b)).map(([k, x]) => { const [m, n] = k.split('|'), due = x.map(p => String(p.deadlines[p.stage] || '').slice(0, 10)).filter(Boolean).sort().pop();
    return `دفعة ${n}${many && /^\d{4}-\d{2}$/.test(m) ? ' ' + monthName(m) : ''}: ${kindsOf(x)}${due ? ` لحد ${+due.slice(8)}/${+due.slice(5, 7)}` : ''}`; }); }
// أقسام «مطلوب مني» بالترتيب ده دايمًا: أفكار الفريق، الكامبينات، محتوى الخطة، وبعدهم أي حاجة تانية (زي مقترحات المنصة)
export const MINE_ORDER = [['team', '💡 أفكار الفريق'], ['camp', '📣 الكامبينز'], ['plan', '📅 محتوى الخطة'], ['rest', '✨ مقترحات وشغل تاني']];
export const mineKind = p => p.campaign || String(p.stage).startsWith('camp_') || p.kind === 'حملة' ? 'camp' : p.plan || p.kind === 'خطة' ? 'plan' : origin(p) === 'team' ? 'team' : 'rest';
const signOf = l => l.map(p => [p.id, p.stage, p.updated_at].join()).join('|');
const dueText = (due, late) => due ? (late ? '⚠️ متأخرة من ' : 'لحد ') + due : '';

export async function myCount(store, email, brand) {
  const R = await remoteDb(store, 'studio', brand, email);
  const em = String(email || R.email || '').toLowerCase();
  const me = await R.one('rows', 'team__' + em);
  if (!me) return null;
  const roles = rolesOf(me);
  const { own: mine, others } = splitMine(livePieces(piecesFrom(await R.list('rows', R.F.where('s', '==', 'الأفكار')))), roles);
  const team = others.length ? (await R.list('rows', R.F.where('s', '==', 'الفريق')).catch(() => [])).filter(r => String(r.v?.[0] || '').includes('@')).map(r => ({ name: String(r.v[1] || r.v[0]), roles: rolesOf(r) })) : [];
  // اللي يقدر يفتح كامبين (الميديا باير، المعتمد، المدير، المالك، مدير النظام): كام كامبين شغالة، حتى لو صفر، عشان فتح الكامبين يبان في صفحته
  let camps = null;
  if (CAMP_ROLES.some(r => roles.includes(r))) { const rows = await R.list('rows', R.F.where('s', '==', 'الكامبينات')).catch(() => null); if (rows) camps = { active: campRows(rows).filter(c => c.id && c.status === 'active').length }; }
  const plans = planGroups(mine), work = mine.filter(p => !isPlan(p));
  return { n: work.length + plans.length, plans: plans.length, late: work.filter(p => isLate(p)).length + plans.filter(g => g.late).length, fresh: mine.filter(p => p.stage === 'new').length, camps, others: waitingBy(others, team),
    list: [...plans.map(g => ({ text: '📅 ' + g.title, sub: [STAGES[g.stage][0], dueText(g.due, g.late)].filter(Boolean).join(' · ') })),
      ...work.sort((a, b) => isLate(b) - isLate(a) || String(a.stage_since).localeCompare(String(b.stage_since))).map(p => ({ text: String(p.final_idea || p.summary || p.id).slice(0, 120), sub: [STAGES[p.stage][0], dueText(String(p.deadlines?.[p.stage] || '').slice(0, 10), isLate(p))].filter(Boolean).join(' · ') }))] };
}

// تفاصيل القطعة وسجلها (قراية)
export function pieceInfo(p) {
  const log = Array.isArray(p.log) ? p.log : (() => { try { return JSON.parse(p.log || '[]'); } catch { return []; } })();
  return h('div', { class: 'small', style: 'line-height:1.8' },
    h('b', { style: 'font-size:1.1em' }, `${p.id} — ${p.final_idea || p.summary}`), workStrip(p),
    p.final_idea && p.summary && p.final_idea !== p.summary ? h('div', { class: 'muted' }, 'الفكرة الأصلية: ', p.summary) : null,
    p.how_to_apply ? h('div', {}, '🛠 إزاي نطبقها: ', p.how_to_apply) : null,
    p.link ? h('div', {}, String(p.link).split('\n').map(l => { const t = l.split(/\s+—/)[0].trim(), u = /^https?:/.test(t) ? t : linksOf({ link: l })[0]; return u ? h('div', {}, linkBtn(u, '🔗 ' + l, 'المرجع', 'wk-link')) : h('div', {}, l); })) : null,
    h('div', { class: 'muted' }, [p.kind, p.content_type, p.product, p.publish_date ? 'النشر ' + String(p.publish_date).slice(0, 10) : ''].filter(Boolean).join(' · ')),
    log.length ? h('details', {}, h('summary', {}, 'السجل'), log.slice(-8).reverse().map(x => h('div', { class: 'muted' }, `${String(x.at).slice(0, 10)} · ${x.by}: ${x.text}`))) : null);
}

// سيرفر الاستوديو: نفس الطلب اللي التطبيق القديم بيبعته (action + payload + idToken)
export const studioApi = (ctx, R) => async (action, payload) => {
  const apiUrl = ctx.brand?.modules?.content?.studioApi;
  if (ctx.viewAs) throw new Error('👁️ إنت بتشوف بعين حد تاني — مفيش إجراءات هنا');
  // الاستوديو جوه المنصة: نفس الإجراء ونفس المنطق من دالة studio على سيرفر المنصة
  if (R.native) return (await ctx.store.call('studio', { brandId: R.brandId, action, payload })).data;
  if (!apiUrl) throw new Error('لينك سيرفر الاستوديو مش متحط في إعدادات المحتوى');
  const r = await fetch(apiUrl, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action, payload, idToken: await R.token() }) });
  const j = await r.json().catch(() => ({ ok: false, error: 'رد غريب من سيرفر الاستوديو' }));
  if (!j.ok) throw new Error(j.error || 'ماتحفظش'); return j.data;
};

// كارت القطعة الواحد: صورتها وتفاصيلها والرفع والحفظ والتسليم والاعتماد والإرجاع. بيتفتح من «مطلوب مني» وخط الإنتاج وشبكة الخطة.
// redraw = إعادة رسم الشاشة اللي فتحته بعد أي حفظ.
export function pieceDesk(ctx, R, api, roles, redraw) {
  const { store } = ctx, draw = redraw, canDo = canDoWith(roles);
  let prods = [], items = null;
  if (ctx.brand?.modules?.products?.enabled) store.mdocs(ctx.brand.id, 'products', 'items').then(l => { items = l; prods = [...new Set(l.filter(i => !i.deleted).map(i => i.name).filter(Boolean))].slice(0, 800); }).catch(() => {});
  const toast = m => { const t = h('div', { class: 'ff-toast' }, m); document.body.append(t); setTimeout(() => t.remove(), 4000); };
  // ───── حوار القطعة: الإجراءات حسب المرحلة ─────
  const dialog = (...kids) => { const d = h('dialog', { class: 'sw-dlg' }), close = () => { d.close(); d.remove(); };
    d.append(h('div', { style: 'text-align:end' }, h('button', { class: 'btn small', onclick: close }, 'إغلاق ✕')), ...kids.filter(Boolean)); document.body.append(d); d.showModal(); return close; };
  const field = (l, el) => h('label', { class: 'f' }, h('span', {}, l), el);
  const prodList = () => h('datalist', { id: 'stProds' }, prods.map(n => h('option', { value: n })));
  const run = async (btn, msg, action, payload, done) => {
    btn.disabled = true; msg.textContent = 'بيحفظ في الاستوديو…';
    try { await api(action, payload); done(); toast('اتحفظ ✓'); await draw(); }
    catch (e) { btn.disabled = false; msg.textContent = '⚠️ ' + e.message; }
  };
  const uploader = (p, sub, msg, others = []) => {
      const f = h('input', { type: 'file', multiple: R.native }), ub = h('button', { class: 'btn' }, '⬆️ ارفع للفولدر'), st = h('div', { class: 'small', role: 'status', style: 'margin-top:8px' });
      const btns = [ub, ...others].filter(Boolean), has = R.native && (sub === 'final' ? workFiles(p) : liveRaw(p)).length > 0;
      // فيه شغل مرفوع قبل كده: الجديد بيحل محله في الخطة، إلا لو قال إنه زيادة عليه
      const swap = has ? h('input', { type: 'checkbox', checked: true }) : null; let first = true;
      // قطعة كامبين: كل مقاس له خانة، والتبديل للمقاس نفسه بس
      const slots = R.native && p.campaign && sub === 'final' ? sizeSlots(R, p, x => { left = left.filter(y => y !== x); }) : null, sent = {};
      const one = async (file, tag) => {
        if (R.native) { // جوه المنصة: الملف بيتقطّع ويترفع على درايف البراند، وبعدين يتسجل على القطعة
          const show = x => { st.textContent = `⏳ بيرفع ${tag}… ${Math.round(x * 100)}%، سيب الصفحة مفتوحة`; }; show(0);
          await slots?.ready();
          const ratio = slots?.ratio(file) || '', again = sent[ratio] || 0, n = again + 1 + (slots && swap && !swap.checked ? slots.count(ratio) : 0);
          const fl = await send(api, file, { id: p.id, sub, ...(slots ? { ratio, n } : {}) }, show);
          const preview = await previewOf(file);
          if (slots) { const keep = swap && !swap.checked || again; const r = await api('libAdd', { ...fl, id: p.id, sub, orig: file.name, ratio, ...(preview ? { preview } : {}), ...(keep ? { add: true } : swap ? { swap: true, same: !!ratio } : {}) }); sent[ratio] = again + 1; slots.done(file); return r; }
          return api('libAdd', { ...fl, id: p.id, sub, orig: file.name, ...(preview ? { preview } : {}), ...(swap ? (first && swap.checked ? { swap: true } : !swap.checked ? { add: true } : {}) : {}) }).then(r => { first = false; return r; });
        }
        if (file.size > 40e6) throw new Error('الملف أكبر من 40 ميجا. ارفعه على الفولدر من الدرايف وحط اللينك.');
        const data = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.onerror = rej; r.readAsDataURL(file); });
        return api('uploadAsset', { id: p.id, sub, name: file.name, mime: file.type, data });
      };
      let left = [];
      f.onchange = () => { left = [...f.files]; st.textContent = ''; slots?.set(left); };
      const upload = async () => {
        if (!left.length) return true;
        msg.textContent = ''; btns.forEach(b => { b.disabled = true; }); f.disabled = true;
        const lock = await navigator.wakeLock?.request('screen').catch(() => null); // الشاشة لو قفلت على الموبايل الرفع بيقف
        const total = left.length;
        try {
          while (left.length) { await one(left[0], total > 1 ? `ملف ${total - left.length + 1} من ${total}` : 'الملف'); left.shift(); } // اللي اترفع مايتعادش لو اللي بعده وقف
          f.value = ''; st.textContent = `✅ اترفع ${total > 1 ? total + ' ملفات' : 'الملف'} واتسجّل على القطعة`; return true;
        } catch (e) { st.textContent = ''; msg.textContent = '⚠️ الرفع وقف: ' + e.message + (total > 1 ? ` (اترفع ${total - left.length} من ${total})` : '') + '. دوس تاني يكمّل.'; if (!msg.isConnected) toast(msg.textContent); return false; }
        finally { lock?.release().catch(() => {}); btns.forEach(b => { b.disabled = false; }); f.disabled = false; }
      };
      ub.onclick = async () => { if (!left.length) { msg.textContent = 'اختار ملف الأول'; return; } if (await upload()) draw().catch(() => {}); };
      const el = h('div', { class: 'card' }, h('b', {}, sub === 'raw' ? '📷 ملفات التصوير (خام)' : '🎬 الملف النهائي'), h('div', { class: 'small muted' }, R.native ? 'بيتحط في فولدر القطعة على الدرايف (لحد 5 جيجا للملف). لو مرفوع عندك على الدرايف حط لينكه تحت.' : 'بيتحط في فولدر القطعة على الدرايف. لو الملف كبير ارفعه من الدرايف وحط اللينك تحت.'), f, slots?.el, swap ? h('label', { class: 'small', style: 'display:flex;gap:8px;align-items:center;margin:8px 0' }, swap, h('span', {}, slots ? 'بدّل الملف القديم اللي بنفس المقاس. لو ده زيادة عليه شيل العلامة.' : 'بدّل الشغل اللي موجود. لو ده زيادة عليه شيل العلامة.')) : null, ub, st);
      return { el, upload, missing: async () => slots ? slots.missing() : [] };
  };
  // المصمم يبدّل شغله (والمصوّر تصويره) وهو مستني الاعتماد، من غير ما القطعة ترجعله
  const SWAP = { final_ok: ['designer', 'final'], camp_ok: ['designer', 'final'], raw_ok: ['shooter', 'raw'] };
  const canSwap = p => R.native && !ctx.viewAs && !!SWAP[p.stage] && !canDo(p) && roles.includes(SWAP[p.stage][0]);
  const swapWork = p => { const msg = h('p', { class: 'small', style: 'color:#b3261e' }); dialog(pieceInfo(p), briefSlot(R, p), uploader(p, SWAP[p.stage][1], msg).el, msg); };
  // مقاس ناقص وقت التسليم: تنبيه مش منع
  const okMissing = async (p, l) => p.stage !== 'edit' || !l.length || uiConfirm(`ناقص ${l.join('، ')}. تسلّم كده؟\nالناقص هيفضل باين في كارت الكامبين، وتقدر ترفعه وهي مستنية الاعتماد.`, { ok: 'سلّم كده' });
  function open(p) {
    const msg = h('p', { class: 'small', style: 'color:#b3261e' });
    let close;
    if (p.stage === 'new') {
      const dec = h('select', {}, h('option', { value: 'approve' }, 'معتمدة زي ما هي'), h('option', { value: 'modify' }, 'معدّلة على شغلنا'), h('option', { value: 'reject' }, 'مرفوضة'));
      const fin = h('textarea', { rows: 3, placeholder: 'الفكرة بعد التعديل' }), prod = h('input', { list: 'stProds', value: p.product || '', placeholder: 'اسم المنتج' });
      const def = new Date(Date.now() + (p.kind === 'ترند' ? 3 : 7) * 864e5 + 3 * 36e5).toISOString().slice(0, 10);
      const pub = h('input', { type: 'date', value: def }), type = h('select', {}, h('option', { value: '' }, '— من غير —'), TYPES.map(t => h('option', { value: t, selected: p.content_type === t }, t)));
      const note = h('textarea', { rows: 2, placeholder: 'ملاحظة (اختياري، وإجباري تقريبًا مع الرفض)' });
      const finF = field('الفكرة بعد التعديل', fin); finF.style.display = 'none';
      const rest = h('div', {}, field('المنتج', prod), field('ميعاد النشر', pub), field('نوع المحتوى', type));
      dec.onchange = () => { finF.style.display = dec.value === 'modify' ? '' : 'none'; rest.style.display = dec.value === 'reject' ? 'none' : ''; };
      const go = h('button', { class: 'btn primary', style: 'width:100%;margin-top:12px' }, 'احفظ القرار');
      go.onclick = () => run(go, msg, 'decide', { id: p.id, decision: dec.value, final_idea: fin.value.trim(), product: prod.value.trim(), publish_date: pub.value, content_type: type.value, note: note.value.trim() }, () => close());
      close = dialog(pieceInfo(p), prodList(), field('القرار', dec), finF, rest, field('ملاحظة', note), go, msg);
      return;
    }
    const keys = EDITABLE[p.stage] || [], inputs = {};
    const fields = keys.map(k => {
      const v = String(p[k] ?? '');
      const el = k === 'needs_shoot' ? h('select', {}, ['', 'نعم', 'لا'].map(x => h('option', { value: x, selected: v === x }, x || '—')))
        : k === 'content_type' ? h('select', {}, h('option', { value: '' }, '—'), TYPES.map(t => h('option', { value: t, selected: v === t }, t)))
        : k === 'publish_date' ? h('input', { type: 'date', value: v.slice(0, 10) })
        : k === 'product' ? h('input', { list: 'stProds', value: v })
        : ['brief', 'script', 'caption', 'review_note', 'decision_note'].includes(k) ? h('textarea', { rows: k === 'script' || k === 'brief' ? 6 : 3, value: v })
        : h('input', { value: v, dir: 'ltr', placeholder: 'https://' });
      if (el.tagName === 'TEXTAREA') el.value = v;
      inputs[k] = el;
      if (k === 'caption') return h('div', {}, field(LABEL[k], el), captionTools(el, () => ({ brandName: ctx.brand?.name, market: ctx.brand?.market || 'sa', extra: ctx.brand?.modules?.content?.hashtags || [], product: inputs.product?.value || p.product || '', type: inputs.content_type?.value || p.content_type || '', date: String(inputs.publish_date?.value || p.publish_date || '').slice(0, 10), title: p.final_idea || '', seasons: brandSeasons(ctx.brand) })));
      return field(LABEL[k] || k, el);
    });
    const vals = () => Object.fromEntries(Object.entries(inputs).map(([k, el]) => [k, el.value.trim()]));
    const save = h('button', { class: 'btn' }, '💾 احفظ من غير تسليم'), next = h('button', { class: 'btn primary' }, '➡️ ' + (NEXT[p.stage] || 'سلّم'));
    // ملف متختار ولسه مااترفعش: الحفظ والتسليم بيرفعوه الأول، فمحدش يسلّم والملف لسه على جهازه
    let upload = async () => true, missing = async () => [];
    save.onclick = async () => { if (await upload()) run(save, msg, 'save', { id: p.id, fields: vals() }, () => { save.disabled = false; msg.textContent = ''; }); };
    next.onclick = async () => { if (await upload() && await okMissing(p, await missing())) run(next, msg, 'advance', { id: p.id, fields: vals() }, () => close()); };
    // إرجاع بسبب
    let back = null, backBtn = null;
    if (BACK[p.stage]) {
      const why = h('textarea', { rows: 2, placeholder: 'سبب الإرجاع (إجباري)' }), b = h('button', { class: 'btn' }, `↩️ رجّعها لـ ${STAGES[noDesign(p) && p.stage === 'ready' ? (String(p.needs_shoot) === 'لا' ? 'brief' : 'shoot') : BACK[p.stage]][0]}`);
      backBtn = b;
      b.onclick = () => { if (!why.value.trim()) { msg.textContent = 'اكتب سبب الإرجاع'; return; } run(b, msg, 'sendBack', { id: p.id, note: why.value.trim() }, () => close()); };
      back = h('details', { class: 'card' }, h('summary', {}, '↩️ فيها ملاحظات؟ رجّعها'), why, b);
    }
    // رفع ملف للفولدر (خام في التصوير، نهائي في التصميم والاعتماد والنشر)
    let up = null;
    if (UPLOAD[p.stage]) { const u = uploader(p, UPLOAD[p.stage], msg, [save, next, backBtn]); up = u.el; upload = u.upload; missing = u.missing; }
    const acts = h('div', { class: 'pc-act' }, briefSlot(R, p), makeupFor(store, ctx.brand, p.product, items), prodList(), up, ...fields, h('div', { class: 'ff-files', style: 'margin-top:12px' }, next, save), back, msg);
    if (!R.native) { close = dialog(pieceInfo(p), acts); return; }
    // الشات جوه الكارت: المعتمد بيكتب التعديل فيه فبينزل للموظف، و«رجّعها» القديمة بتفضل بس لو الشات مافتحش
    const sent = h('div', { class: 'pc-sent', role: 'status', hidden: true }), turn = editTurn(p.stage, r => roles.includes('admin') || roles.includes(r), s => STAGES[s]?.[1]);
    if (back && turn && !turn.add) back.hidden = true;
    const talk = pieceChat(ctx, api, p, { failed: () => { if (back) back.hidden = false; },
      edited: (note, t) => { if (t.add) return; acts.hidden = true; sent.hidden = false; sent.replaceChildren(h('b', {}, `↩️ القطعة رجعت لـ«${t.label}»`), h('div', { class: 'small' }, 'أي كلام تاني تكتبه هنا بيتزاد على نفس التعديل.')); draw().catch(() => {}); },
      undone: () => { acts.hidden = false; sent.hidden = true; draw().catch(() => {}); } });
    close = card(h('div', { class: 'pc-main' }, pieceInfo(p), sent, acts), talk);
  }
  // كارت فيه شات: جنب بعض على الكمبيوتر، وتحت بعض على الموبايل
  const card = (main, talk) => { const c = dialog(main, talk); if (talk) { const d = main.parentElement; d.classList.add('pc'); d.firstChild.prepend(h('button', { type: 'button', class: 'btn small pc-go', onclick: () => talk.scrollIntoView({ behavior: 'smooth', block: 'end' }) }, '💬 الشات')); } return c; };
  const canUndo = p => { if (isPlan(p)) return false; const b = String(p.deadlines?.back || '').split('|'); return R.native && !ctx.viewAs && b[1] === String(R.email || ctx.user?.email || '').toLowerCase() && b[2] === String(p.stage_since) && !!STAGES[b[0]]; };
  // قطعة مش عندي: نفس الكارت قراية بكل كلامها، ومعاه تبديل الملف لو شغلي ولسه مستني الاعتماد
  const show = (p, at = '') => {
    if (isPlan(p)) return import('./plan-piece.js').then(m => m.openPlanPiece({ ctx, R, api, roles, toast, redraw: () => draw(), card, prods: prods.slice() }, p, at)).catch(e => uiError(e.message));
    if (canDo(p) && !ctx.viewAs) return open(p);
    const msg = h('p', { class: 'small', style: 'color:#b3261e' }), text = (l, v) => String(v || '').trim() ? h('div', { class: 'small pre', style: 'margin-top:8px' }, h('b', {}, l + ': '), String(v)) : null;
    const undo = canUndo(p) ? h('button', { class: 'btn', onclick: e => run(e.currentTarget, msg, 'editUndo', { id: p.id }, () => close()) }, '↩️ رجّعتها بالغلط؟ رجّعها لـ' + STAGES[String(p.deadlines.back).split('|')[0]][0]) : null;
    const talk = R.native && !ctx.viewAs && STAGES[p.stage] && p.stage !== 'new' && !pieceClosed(p.stage) ? pieceChat(ctx, api, p, { edited: () => draw().catch(() => {}) }) : null;
    const close = card(h('div', { class: 'pc-main' }, pieceInfo(p), briefSlot(R, p), undo, text('الكابشن', p.caption || p.brief), text('السيناريو', p.script), h('div', { class: 'ff-files' }, linkBtn(p.post_link, '🔗 المنشور'), folderBtn(p)), canSwap(p) ? uploader(p, SWAP[p.stage][1], msg).el : null, msg), talk);
  };
  // ───── قرار سريع من أي مكان القطعة ظاهرة فيه: زرار «اعتمد»، أو سحب الكارت وإفلاته. اللي دوره بس، والسيرفر بيراجع نفس الشرط ─────
  const OKS = ['new', 'review', 'script_ok', 'raw_ok', 'final_ok', 'camp_ok'], nameOf = p => String(p.final_idea || p.summary || p.id).split('\n')[0].slice(0, 80);
  const mineNow = p => !ctx.viewAs && !isPlan(p) && canDo(p) && !!STAGES[p.stage];
  const stageName = s => STAGES[s]?.[0] || OFF_STAGES[s] || s;
  const send1 = async (action, payload, ok) => { try { const r = await api(action, payload); toast(typeof ok === 'function' ? ok(r) : ok); await draw(); } catch (e) { uiError(e.message); } };
  const forward = async p => {
    const miss = missingFor(p); if (miss) { toast(`ناقص ${miss}. كمّلها هنا وسلّم.`); return open(p); }
    if (p.stage === 'edit' && p.campaign) { const c = await campOf(R, p).catch(() => null); if (c && !await okMissing(p, sizeState(pieceSizes(c, p.content_type), workFiles(p)).missing.map(s => `${s.name} ${s.ratio}`))) return; }
    const ok = OKS.includes(p.stage), to = nextStage(p);
    if (!await uiConfirm(ok ? `تعتمد «${nameOf(p)}»؟\nهتتنقل لـ«${stageName(to)}» وتوصل للي عليه الدور.` : `تسلّم «${nameOf(p)}»؟\nهتتنقل لـ«${stageName(to)}» وتوصل للي عليه الدور.`, { ok: ok ? 'اعتمد' : 'سلّم' })) return;
    if (p.stage === 'new') { const pub = String(p.publish_date || '').slice(0, 10) || new Date(Date.now() + (p.kind === 'ترند' ? 3 : 7) * 864e5 + 3 * 36e5).toISOString().slice(0, 10);
      return send1('decide', { id: p.id, decision: 'approve', final_idea: '', product: p.product, publish_date: pub, content_type: p.content_type || '', note: '' }, 'اعتمدتها ✓'); }
    return send1('advance', { id: p.id, fields: {} }, ok ? 'اعتمدتها ✓' : 'اتسلّمت ✓');
  };
  const backward = async p => { const no = p.stage === 'new', why = await uiPrompt(no ? `ليه «${nameOf(p)}» مرفوضة؟` : `إيه المطلوب تعديله في «${nameOf(p)}»؟`, '', { long: true, ok: no ? 'ارفضها' : 'رجّعها', check: v => String(v || '').trim() ? '' : 'اكتب السبب' });
    if (!String(why || '').trim()) return;
    return no ? send1('decide', { id: p.id, decision: 'reject', note: why.trim() }, 'اترفضت') : send1('sendBack', { id: p.id, note: why.trim() }, 'رجعت للتعديل'); };
  const zones = (p, who) => {
    if (ctx.viewAs || !STAGES[p.stage]) return [];
    // قطعة لسه في الخطة: قرارها على خطة الشهر كلها مرة واحدة، فالسحب بيعمل نفس قرار شاشة الخطة
    if (isPlan(p) && canDo(p)) return p.stage === 'plan_draft' ? [{ id: 'plan', label: '📅 افتح الخطة' }] : [{ id: 'planOk', tone: 'ok', stage: planFinal(p.stage, roles) ? '' : 'plan_ok', label: planFinal(p.stage, roles) ? '✅ اعتمد الخطة كلها' : '✅ ابعت الخطة كلها للاعتماد' }, { id: 'planBack', tone: 'bad', stage: 'plan_draft', label: '↩️ رجّع الخطة للكتابة' }];
    if (!mineNow(p)) return [{ id: 'no', locked: true, label: `🔒 دورها عند ${who?.(STAGES[p.stage][1]) || 'المختص'}` }];
    const ok = OKS.includes(p.stage), to = nextStage(p);
    return [{ id: 'go', tone: 'ok', stage: to, label: ok ? '✅ اعتمد' : `➡️ ${NEXT[p.stage] || 'سلّم'}` }, ...(p.stage === 'new' ? [{ id: 'back', tone: 'bad', label: '✕ ارفضها' }] : BACK[p.stage] ? [{ id: 'back', tone: 'bad', stage: BACK[p.stage], label: `↩️ رجّعها لـ ${stageName(BACK[p.stage])}` }] : [])];
  };
  const planDrop = async (p, id) => {
    if (id === 'plan') return ctx.goTab?.('content-plan');
    const month = String(p.plan || '').replace(/^'/, ''), name = monthName(month), last = planFinal(p.stage, roles);
    if (id === 'planBack') { const why = await uiPrompt(`إيه المطلوب تعديله في خطة ${name}؟`, '', { long: true, ok: 'رجّعها', check: v => String(v || '').trim() ? '' : 'اكتب السبب' });
      return String(why || '').trim() ? send1('planDecide', { month, decision: 'return', note: why.trim() }, 'رجعت للكتابة') : undefined; }
    if (await uiConfirm(last ? `تعتمد خطة ${name} كلها؟\nكل قطع الشهر هتتوزع على التصوير والتصميم بمواعيدها.` : `تبعت خطة ${name} كلها للاعتماد؟\nكل قطع الشهر هتتنقل مع بعض.`, { ok: last ? 'اعتمد ووزّع' : 'ابعتها' })) return send1('planDecide', { month, decision: 'approve' }, r => planDone(p.stage, r));
  };
  const drag = (el, p, who) => dragWork(el, () => zones(p, who), z => (z.id.startsWith('plan') ? planDrop(p, z.id) : z.id === 'go' ? forward(p) : backward(p)));
  const quick = p => mineNow(p) && shot(p) ? h('button', { type: 'button', class: 'btn small pg-q', onclick: e => { e.stopPropagation(); forward(p); } }, '📤 ابعته للاعتماد') : mineNow(p) && OKS.includes(p.stage) ? h('button', { type: 'button', class: 'btn small pg-q', onclick: e => { e.stopPropagation(); forward(p); } }, '✅ اعتمد') : null;
  const cell = (p, o, who) => drag(workCell(p, ctx, { quick: quick(p), onclick: () => show(p), title: nameOf(p), ...o }), p, who);
  return { open, show, canDo, canSwap, swapWork, dialog, field, run, cell, drag, quick };
}

export async function render(ctx) {
  const { store } = ctx;
  const root = h('div', {}, h('div', { class: 'loading' }, 'بيحمّل من الاستوديو…'));
  (async () => {
    try {
      const R = await remoteDb(store, 'studio', ctx.brand, ctx.member?.email);
      const api = studioApi(ctx, R);
      const em = String(ctx.viewAs?.email || R.email || '').toLowerCase(); // «شوف بعينه»: الشاشة قراية بس أصلاً
      const me = await R.one('rows', 'team__' + em);
      if (!me) return root.replaceChildren(empty('إيميلك مش في فريق الاستوديو.'));
      const roles = rolesOf(me), admin = roles.includes('admin');
      const { open, show, canDo, canSwap, swapWork, dialog, field, run, cell, drag, quick } = pieceDesk(ctx, R, api, roles, () => draw());
      const readIdeas = async () => piecesFrom(await R.list('rows', R.F.where('s', '==', 'الأفكار')));
      let shown = '', readAt = 0, mineF = '';
      let team = null;
      const loadTeam = async () => { team ||= (await R.list('rows', R.F.where('s', '==', 'الفريق')).catch(() => [])).filter(r => String(r.v?.[0] || '').includes('@')).map(r => ({ name: String(r.v[1] || r.v[0]), roles: rolesOf(r) })); };
      const draw = async () => {
      const ideas = await readIdeas(); shown = signOf(ideas); readAt = Date.now();
      const today = new Date(Date.now() + 3 * 36e5).toISOString().slice(0, 10);
      const live = ideas.filter(p => STAGES[p.stage] && !(p.snooze_until && String(p.snooze_until).slice(0, 10) > today));
      const mine = live.filter(p => canDo(p) && !autoStory(ctx.brand, p, today));
      const late = p => { const d = p.deadlines?.[p.stage]; return d && String(d).slice(0, 10) < today; };
      const card = p => cell(p, { late: late(p), day: p.publish_date ? 'نشر ' + String(p.publish_date).slice(8, 10).replace(/^0/, '') + '/' + String(p.publish_date).slice(5, 7).replace(/^0/, '') : '',
        sub: [late(p) ? '⏰ متأخر' : '', STAGES[p.stage][0], p.content_type, days(p.stage_since) ? `عندك من ${days(p.stage_since)} يوم` : '', origin(p) === 'team' ? '💡 ' + String(p.created_by_name || 'الفريق') : ''].filter(Boolean).join(' · '), note: p.review_note ? '↩️ ' + String(p.review_note).slice(0, 120) : '' });
      if (ctx.board) return drawBoard(live, late);
      if (ctx.myIdeas) return drawMyIdeas(ideas);
      const plans = planGroups(mine, today), work = mine.filter(p => !isPlan(p)), lateN = work.filter(late).length + plans.filter(g => g.late).length;
      if (plans.length) await loadTeam();
      const doer = role => team.filter(t => t.roles.includes(role)).map(t => t.name).join('، ') || 'المسؤول عنه';
      const planCard = g => h('div', { class: 'card' },
        h('div', { class: 'ff-o-head' }, h('b', {}, '📅 ' + g.title), g.late ? h('span', { class: 'chip', style: 'background:#fdecea;color:#b3261e' }, '⏰ متأخر') : null),
        h('div', { class: 'small muted' }, [days(g.since) != null ? `عندك من ${days(g.since)} يوم` : '', dueText(g.due, g.late)].filter(Boolean).join(' · ')),
        h('p', { class: 'small' }, `المطلوب منك ${{ plan_draft: 'تعديل الكلام', plan_review: planFinal(g.stage, roles) ? 'مراجعة الخطة واعتمادها' : 'مراجعة الكلام وتعديله', plan_ok: 'قرار الاعتماد' }[g.stage]} بس. التنفيذ بيتوزع بعد الاعتماد: ${[g.design ? `${g.design} تصميم على ${doer('designer')}` : '', g.shoot ? `${g.shoot} تصوير على ${doer('shooter')}` : '', g.direct ? `${g.direct} ستوري جاهز للنشر على طول` : ''].filter(Boolean).join('، و')}.`),
        h('div', { class: 'ff-files' }, h('button', { class: 'btn small primary', onclick: () => ctx.goTab?.('content-plan') }, { plan_draft: '✏️ افتح الخطة وعدّلها', plan_review: planFinal(g.stage, roles) ? '✅ افتح الخطة وراجعها واعتمدها' : '✏️ افتح الخطة وراجعها وعدّلها', plan_ok: '✅ افتح الخطة واعتمدها' }[g.stage])));
      const pipe = Object.keys(STAGES).map(k => [k, live.filter(p => p.stage === k).length]).filter(([, n]) => n);
      // فلتر بالمطلوب عمله (فلترة، اعتماد، تصميم…)، والأقسام ترتيبها ثابت
      const stages = Object.keys(STAGES).map(k => [k, work.filter(p => p.stage === k).length]).filter(([, n]) => n); if (!stages.some(([k]) => k === mineF)) mineF = '';
      const chips = h('div', { class: 'pg-f', style: 'margin-top:10px' }), secs = h('div', {});
      const fill = () => {
        chips.replaceChildren(...(stages.length > 1 ? [['', work.length], ...stages].map(([k, n]) => h('button', { type: 'button', class: k === mineF ? 'on' : '', 'aria-pressed': String(k === mineF), onclick: () => { mineF = k; fill(); } }, `${k ? STAGES[k][0] : 'الكل'} ${n}`)) : []));
        const parts = MINE_ORDER.map(([id, name]) => [id, name, work.filter(p => mineKind(p) === id && (!mineF || p.stage === mineF))]).filter(([id, , l]) => l.length || id === 'plan' && plans.length && !mineF);
        secs.replaceChildren(...(parts.length ? parts.map(([id, name, l]) => h('details', { class: 'card', open: true }, h('summary', {}, h('strong', {}, `${name} (${l.length + (id === 'plan' && !mineF ? plans.length : 0)})`)),
          id === 'plan' && !mineF ? plans.map(planCard) : null, l.length ? h('div', { class: 'pg' }, l.sort((a, b) => (late(b) - late(a)) || String(a.stage_since).localeCompare(String(b.stage_since))).map(card)) : null)) : [h('div', { class: 'card' }, empty('مفيش حاجة مستنياك دلوقتي ✓'))]));
      };
      fill();
      root.replaceChildren(
        h('div', { class: 'card' }, h('strong', {}, `مطلوب منك: ${work.length + plans.length}`), lateN ? h('span', { class: 'chip', style: 'margin-inline-start:8px;color:#b3261e' }, `${lateN} متأخر`) : null,
          work.length ? h('div', { class: 'small muted', style: 'margin-top:4px' }, kindsOf(work)) : null, batchesOf(work).length ? h('div', { class: 'chips', style: 'margin-top:8px' }, batchesOf(work).map(t => h('span', { class: 'chip' }, t))) : null, chips), secs,
        h('div', { class: 'card' }, h('strong', {}, 'خط الإنتاج كله'), h('div', { class: 'chips' }, pipe.map(([k, n]) => h('span', { class: 'chip' }, `${STAGES[k][0]}: ${n}`)))));
      };
      // ───── «أفكاري»: الأفكار اللي الشخص كتبها، وصلت فين، وإضافة فكرة جديدة ─────
      const drawMyIdeas = ideas => {
        const my = ideas.filter(p => String(p.created_by_email || '').toLowerCase().split(',').map(x => x.trim()).includes(em))
          .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
        const label = p => STAGES[p.stage]?.[0] || OFF_STAGES[p.stage] || p.stage;
        const tone = p => p.stage === 'rejected' ? 'color:#b3261e' : ['published', 'camp_done'].includes(p.stage) ? 'color:#1b7a3d' : p.stage === 'new' ? 'color:#b26a00' : '';
        const n = f => my.filter(f).length;
        const sum = e => h('textarea', { rows: 3, placeholder: e });
        const idea = sum('اشرح الفكرة: شفت إيه وليه ممكن تنجح عندنا'), how = sum('إزاي نطبقها (اختياري)');
        const kind = h('select', {}, ['ترند', 'ثابت', 'حملة'].map(k => h('option', { value: k }, k)));
        const plat = h('input', { placeholder: 'شفتها فين؟ (تيك توك، إنستجرام…)' }), link = h('input', { placeholder: 'لينك (اختياري)', dir: 'ltr' });
        const msg = h('p', { class: 'small', style: 'color:#b3261e' }), go = h('button', { class: 'btn primary' }, '➕ ابعت الفكرة للفلترة');
        go.onclick = () => { if (!idea.value.trim()) { msg.textContent = 'اكتب شرح الفكرة'; return; }
          run(go, msg, 'addIdea', { summary: idea.value.trim(), how_to_apply: how.value.trim(), kind: kind.value, source_platform: plat.value.trim(), link: link.value.trim() }, () => {}); };
        root.replaceChildren(
          ctx.viewAs ? '' : h('details', { class: 'card st-form', open: !my.length }, h('summary', {}, h('strong', {}, '➕ فكرة جديدة')),
            field('الفكرة', idea), field('إزاي نطبقها', how), field('النوع', kind), field('المصدر', plat), field('اللينك', link), go, msg),
          autoIdeasCard(ctx, R, api, draw) || '',
          h('div', { class: 'card' }, h('strong', {}, `أفكاري: ${my.length}`), h('div', { class: 'chips' },
            h('span', { class: 'chip' }, `مستنية قرار: ${n(p => p.stage === 'new')}`), h('span', { class: 'chip' }, `شغالة: ${n(p => STAGES[p.stage] && p.stage !== 'new')}`),
            h('span', { class: 'chip' }, `اتنشرت: ${n(p => ['published', 'camp_done'].includes(p.stage))}`), h('span', { class: 'chip' }, `مرفوضة: ${n(p => p.stage === 'rejected')}`))),
          my.length ? h('div', { class: 'pg' }, my.map(p => cell(p, { quick: null, sub: h('span', { style: tone(p) }, label(p)), day: String(p.created_at).slice(0, 10), note: p.decision_note ? '💬 ' + String(p.decision_note).slice(0, 120) : '' })))
            : h('div', { class: 'card' }, empty('لسه ماكتبتش أفكار. أي ترند أو فكرة تشوفها ضيفها من فوق.')));
      };
      // ───── لوحة خط الإنتاج (الكانبان): كل القطع بمراحلها، عند مين، والمتأخر ─────
      let q = '', onlyLate = false, onlyTeam = false, who = '';
      const drawBoard = async (live, late) => {
        await loadTeam();
        const owners = k => team.filter(t => t.roles.includes(STAGES[k][1])).map(t => t.name);
        const hit = p => (!q || [p.id, p.final_idea, p.summary, p.product, p.content_type, p.campaign].join(' ').toLowerCase().includes(q)) && (!onlyLate || late(p)) && (!onlyTeam || origin(p) === 'team') && (!who || owners(p.stage).includes(who));
        const roleWho = r => team.filter(t => t.roles.includes(r)).map(t => t.name).join('، ');
        const mini = p => drag(h('div', { class: 'kb-card' + (late(p) ? ' late' : '') + (shot(p) || p.stage === 'raw_ok' ? ' shot' : '') + (origin(p) === 'team' ? ' team-idea-card' : '') },
          look(p, ctx, { cls: 'wk-wide' }), teamChip(p),
          h('b', {}, String(p.final_idea || p.summary || p.id).slice(0, 110)),
          h('div', { class: 'small muted' }, [p.id, p.content_type, p.product, days(p.stage_since) != null ? days(p.stage_since) + ' يوم' : '', p.publish_date ? 'النشر ' + String(p.publish_date).slice(0, 10) : ''].filter(Boolean).join(' · ')),
          late(p) ? h('div', { class: 'small', style: 'color:#b3261e' }, '⏰ متأخر عن ' + String(p.deadlines[p.stage]).slice(0, 10)) : null,
          h('div', { class: 'ff-files' },
            canDo(p) && isPlan(p) ? h('button', { class: 'btn small', onclick: () => ctx.goTab?.('content-plan') }, '📅 افتح الخطة')
              : canDo(p) && !ctx.viewAs ? h('button', { class: 'btn small primary', onclick: () => open(p) }, p.stage === 'new' ? '✅ افلترها' : '✍️ اشتغل عليها')
              : h('button', { class: 'btn small', onclick: () => show(p) }, '👁️ التفاصيل'),
            canSwap(p) ? h('button', { class: 'btn small', onclick: () => swapWork(p) }, '🔄 بدّل الملف') : null,
            quick(p), folderBtn(p, '📁'))), p, roleWho);
        const cols = h('div', { class: 'kb' });
        const fill = () => {
          const shown = live.filter(hit);
          cols.replaceChildren(...Object.keys(STAGES).map(k => [k, shown.filter(p => p.stage === k)]).filter(([, l]) => l.length).map(([k, l]) => // المراحل الفاضية مابتاخدش مكان
            h('div', { class: 'kb-col', 'data-stage': k }, h('div', { class: 'kb-head' }, h('b', {}, STAGES[k][0]), h('span', { class: 'chip' }, String(l.length))),
              h('div', { class: 'small muted', style: 'margin-bottom:6px' }, owners(k).join('، ') || '—'),
              // عمود التصوير: اللي اتصوّر فعلًا (ليه خام مرفوع) لوحده فوق، والباقي تحته
              ...(l.sort((a, b) => (late(b) - late(a)) || String(a.stage_since).localeCompare(String(b.stage_since))), k === 'shoot' && l.some(shot)
                ? [h('div', { class: 'kb-sec ok' }, `🎥 اتصوّر، ومستني يتبعت للاعتماد (${l.filter(shot).length})`), ...l.filter(shot).map(mini), l.every(shot) ? '' : h('div', { class: 'kb-sec' }, `⏳ لسه ماتصوّرش (${l.filter(p => !shot(p)).length})`), ...l.filter(p => !shot(p)).map(mini)] : l.map(mini)))));
          if (!shown.length) cols.replaceChildren(empty('مفيش قطع هنا دلوقتي.'));
          sum.textContent = `${shown.length} قطعة شغالة · ${shown.filter(late).length} متأخرة`;
        };
        const sum = h('span', { class: 'muted small' });
        const names = [...new Set(team.filter(t => Object.values(STAGES).some(x => t.roles.includes(x[1]))).map(t => t.name))];
        root.replaceChildren(h('div', { class: 'card', style: 'display:flex;gap:8px;flex-wrap:wrap;align-items:center' },
          h('input', { placeholder: '🔍 دوّر بالفكرة أو المنتج أو الرقم', value: q, style: 'flex:1;min-width:180px', oninput: e => { q = e.target.value.trim().toLowerCase(); fill(); } }),
          h('select', { onchange: e => { who = e.target.value; fill(); } }, h('option', { value: '' }, 'عند أي حد'), names.map(n => h('option', { value: n, selected: who === n }, 'عند ' + n))),
          h('label', { class: 'small' }, h('input', { type: 'checkbox', checked: onlyLate, onchange: e => { onlyLate = e.target.checked; fill(); } }), ' المتأخر بس'),
          h('label', { class: 'small' }, h('input', { type: 'checkbox', checked: onlyTeam, onchange: e => { onlyTeam = e.target.checked; fill(); } }), ' 💡 أفكار الفريق بس'), sum), cols);
        fill();
      };
      await draw();
      // جاي من إشعار تعديل أو من شات القطعة: كارتها بيتفتح على طول
      const jump = !ctx.board && !ctx.myIdeas && sessionStorage.getItem('mahal_piece');
      if (jump) { sessionStorage.removeItem('mahal_piece'); const p = (await readIdeas()).find(x => String(x.id) === jump); if (p) show(p); }
      // الصفحة المفتوحة بتتحدّث لوحدها لو حد تاني اعتمد أو سلّم: لما الشخص يرجع لها وكل 5 دقايق. مش وهو فاتح قطعة أو بيكتب
      const fresh = async () => {
        if (!root.isConnected) { clearInterval(timer); document.removeEventListener('visibilitychange', fresh); return; }
        const busy = () => document.hidden || document.querySelector('dialog[open]') || root.contains(document.activeElement) && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName) || ctx.myIdeas && [...root.querySelectorAll('textarea')].some(t => t.value.trim());
        if (busy() || Date.now() - readAt < 3e4) return;
        readAt = Date.now();
        try { if (signOf(await readIdeas()) !== shown && !busy() && root.isConnected) await draw(); } catch (e) { console.warn('studio refresh', e.message); }
      };
      const timer = setInterval(fresh, 5 * 6e4);
      document.addEventListener('visibilitychange', fresh);
    } catch (e) { root.replaceChildren(h('p', { class: 'err' }, '⚠️ مقدرتش أقرا داتا الاستوديو: ', e.message)); }
  })();
  return root;
}
