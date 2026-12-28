// حسابات لوحة «الأمين العام» من غير واجهة (بتتختبر في functions/test/secretary.test.js)
import { taskStage, msOf } from '../shared/task-stage.js';

const lateBy = (t, day) => t.due ? Math.round((Date.parse(day) - Date.parse(String(t.due).slice(0, 10))) / 864e5) : 0;
const who = t => t.assigneeName || String(t.assignee || '').split('@')[0];

// «محتاجة تدخلك»: مفتوحة ومتأخرة أكتر من after يوم، ومحدش اتحرك فيها (تذكير، استلام، خطوة، رجوع) من after يوم.
// بيرجّع [{ t, late, quiet }]: late = أيام التأخير، quiet = أيام من آخر حركة (null = محدش اتحرك فيها خالص)
export const HAND_AFTER = 3;
export function needsHand(tasks, day, now = Date.now(), after = HAND_AFTER) {
  return tasks.filter(t => !t.done && !t.cancelled && t.due).map(t => {
    const moved = Math.max(0, ...['nudgedAt', 'seenAt', 'stepAt', 'reworkAt', 'reopenedAt'].map(k => msOf(t[k])));
    return { t, late: lateBy(t, day), quiet: moved ? Math.floor((now - moved) / 864e5) : null };
  }).filter(x => x.late > after && (x.quiet == null || x.quiet >= after)).sort((a, b) => b.late - a.late);
}

// أجندة اجتماع المتابعة مع مدير البراند: نص جاهز يتبعت في الشات، من الواقف في برانده. '' = مفيش حاجة واقفة.
// tasks = مهام البراند (المفتوح + اللي خلص ومستني اعتماد)، stuck = الواقف في أقسامه [{ text, count }]
export function agendaText({ brandName, name, tasks, day, stuck = [], now = Date.now(), max = 6 }) {
  const open = tasks.filter(t => !t.done && !t.cancelled), hand = needsHand(open, day, now), inHand = new Set(hand.map(x => x.t));
  const late = open.filter(t => lateBy(t, day) > 0 && !inHand.has(t)).sort((a, b) => lateBy(b, day) - lateBy(a, day));
  const wait = open.filter(t => ['new', 'viewed'].includes(taskStage(t).key) && lateBy(t, day) <= 0);
  const review = tasks.filter(t => t.done && !t.approvedAt && !t.cancelled);
  const sec = (title, list, line) => list.length ? ['', `${title} (${list.length})`, ...list.slice(0, max).map(x => '• ' + line(x)), ...(list.length > max ? [`• و${list.length - max} كمان`] : [])] : [];
  const body = [
    ...sec('🚨 متأخرة ومحدش اتحرك فيها', hand, x => `${x.t.title} (عند ${who(x.t)}، متأخرة ${x.late} يوم)`),
    ...sec('⏰ متأخرة', late, t => `${t.title} (عند ${who(t)}، ${lateBy(t, day)} يوم)`),
    ...sec('✅ خلصت ومستنية اعتماد', review, t => `${t.title} (${who(t)})`),
    ...sec('⏳ نزلت ولسه مااتستلمتش', wait, t => `${t.title} (${who(t)})`),
    ...sec('⚠️ واقف في الأقسام', stuck, s => s.text + (s.count != null && s.count !== '!' ? ` ${s.count}` : '')),
  ];
  return body.length ? [`📋 أجندة متابعة ${brandName}`, `يا ${name}، دي النقط اللي هنقف عليها في الاجتماع:`, ...body].join('\n').slice(0, 3800) : '';
}


// «المحتوى اللي هينزل»: القطع اللي خلص تنفيذها (مستنية الاعتماد الأخير أو جاهزة للنشر) وقطع الكامبينات الجاهزة، الأقرب ميعادًا الأول.
// ideas = قطع الاستوديو (piecesFrom). بيرجّع [{ id, title, type, camp, date, stage, state, caption, hashtags, files, product }]
export const FINAL_STAGES = { final_ok: 'خلص ومستني الاعتماد الأخير', ready: 'معتمد وجاهز للنشر', camp_ok: 'مستنية اعتماد للكامبين', camp_ready: 'جاهزة للإعلانات' };
export function finalPieces(ideas, today) {
  return ideas.filter(p => FINAL_STAGES[p.stage]).map(p => {
    const camp = p.stage.startsWith('camp_') || p.kind === 'حملة', name = typeof p.campaign === 'string' && p.campaign && !/^[[{]/.test(p.campaign.trim()) ? p.campaign.trim().slice(0, 60) : '';
    return { id: String(p.id), title: String(p.final_idea || p.summary || p.caption || p.id).split('\n')[0].slice(0, 110), type: p.content_type || (camp ? 'إعلان' : 'منشور'), camp, campName: name,
      date: /^\d{4}-\d{2}-\d{2}/.test(String(p.publish_date || '')) ? String(p.publish_date).slice(0, 10) : '', stage: p.stage, state: FINAL_STAGES[p.stage], caption: String(p.caption || '').trim(), hashtags: String(p.hashtags || '').trim(),
      files: /^https:\/\//.test(String(p.files_link || '').trim()) ? String(p.files_link).trim() : '', product: String(p.product || '').slice(0, 60) };
  }).sort((a, b) => (a.date || '9').localeCompare(b.date || '9') || a.id.localeCompare(b.id)).map(x => ({ ...x, late: !!x.date && x.date < today }));
}
