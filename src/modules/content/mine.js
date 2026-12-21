// «🧪 مطلوب مني» في استوديو المحتوى (تجريبي، المرحلة الأولى من النقل): قراية بس من داتا الاستوديو القديم
// (Firestore بتاعه، مستندات rows بشكل الشيت {s, o, v}) بالدخول الموحّد وبصلاحيات الشخص نفسه هناك.
// بيعرض القطع اللي مستنية دوري حسب مرحلتها، والمتأخر، وخط الإنتاج كله. أي إجراء لسه من «الاستوديو».
import { h, empty } from '../../core/ui.js';
import { remoteDb } from '../../core/remote.js';

// نفس مراحل الاستوديو (logic.js STAGES): المرحلة ← الدور المسؤول
export const STAGES = {
  new: ['فكرة جديدة', 'approver'], brief: ['البريف والسيناريو', 'writer'], review: ['مراجعة واعتماد السيناريو', 'reviewer'],
  script_ok: ['اعتماد السيناريو', 'approver'], shoot: ['التصوير', 'shooter'], edit: ['التصميم والمونتاج', 'designer'],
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
    return o;
  });
}
export const rolesOf = teamRow => String(teamRow?.v?.[2] || '').split(/[,،]/).map(x => x.trim()).filter(Boolean);
const days = s => { const t = Date.parse(s); return isNaN(t) ? null : Math.floor((Date.now() - t) / 864e5); };

export async function render(ctx) {
  const { store } = ctx;
  const root = h('div', {}, h('div', { class: 'loading' }, 'بيحمّل من الاستوديو…'));
  (async () => {
    try {
      const R = await remoteDb(store, 'studio');
      const em = String(ctx.viewAs?.email || R.email || '').toLowerCase(); // «شوف بعينه»: الشاشة قراية بس أصلاً
      const me = await R.one('rows', 'team__' + em);
      if (!me) return root.replaceChildren(empty('إيميلك مش في فريق الاستوديو.'));
      const roles = rolesOf(me), admin = roles.includes('admin');
      const ideas = piecesFrom(await R.list('rows', R.F.where('s', '==', 'الأفكار')));
      const today = new Date(Date.now() + 3 * 36e5).toISOString().slice(0, 10);
      const live = ideas.filter(p => STAGES[p.stage] && !(p.snooze_until && String(p.snooze_until).slice(0, 10) > today));
      const mine = live.filter(p => admin || roles.includes(STAGES[p.stage][1]));
      const late = p => { const d = p.deadlines?.[p.stage]; return d && String(d).slice(0, 10) < today; };
      const card = p => h('div', { class: 'ff-order' },
        h('div', { class: 'ff-o-head' }, h('b', {}, p.final_idea || p.summary || p.id), late(p) ? h('span', { class: 'chip', style: 'background:#fdecea;color:#b3261e' }, '⏰ متأخر') : null),
        h('div', { class: 'small muted' }, [STAGES[p.stage][0], p.content_type, p.product, days(p.stage_since) != null ? `في المرحلة من ${days(p.stage_since)} يوم` : '',
          p.deadlines?.[p.stage] ? 'الموعد ' + String(p.deadlines[p.stage]).slice(0, 10) : ''].filter(Boolean).join(' · ')),
        p.files_link ? h('a', { class: 'small', href: String(p.files_link), target: '_blank', rel: 'noopener' }, '📁 الملفات') : null);
      const byStage = Object.keys(STAGES).map(k => [k, mine.filter(p => p.stage === k)]).filter(([, l]) => l.length);
      const pipe = Object.keys(STAGES).map(k => [k, live.filter(p => p.stage === k).length]).filter(([, n]) => n);
      root.replaceChildren(
        h('div', { class: 'card' }, h('strong', {}, `مطلوب منك: ${mine.length}`), mine.filter(late).length ? h('span', { class: 'chip', style: 'margin-inline-start:8px;color:#b3261e' }, `${mine.filter(late).length} متأخر`) : null,
          h('div', { class: 'muted small' }, '🧪 تجريبي وقراية بس: الإجراءات (اعتماد، إرجاع، رفع ملفات) لسه من تاب «الاستوديو».')),
        byStage.length ? byStage.map(([k, l]) => h('details', { class: 'card', open: true }, h('summary', {}, h('strong', {}, `${STAGES[k][0]} (${l.length})`)),
          l.sort((a, b) => (late(b) - late(a)) || String(a.stage_since).localeCompare(String(b.stage_since))).map(card))) : h('div', { class: 'card' }, empty('مفيش حاجة مستنياك دلوقتي ✓')),
        h('div', { class: 'card' }, h('strong', {}, 'خط الإنتاج كله'), h('div', { class: 'chips' }, pipe.map(([k, n]) => h('span', { class: 'chip' }, `${STAGES[k][0]}: ${n}`)))));
    } catch (e) { root.replaceChildren(h('p', { class: 'err' }, '⚠️ مقدرتش أقرا داتا الاستوديو: ', e.message)); }
  })();
  return root;
}
