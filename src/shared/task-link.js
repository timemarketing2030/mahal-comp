// نسخة تلقائية من functions/src/task-link.js. ماتعدّلش هنا: عدّل الأصل وشغّل node functions/sync-shared.mjs
// ربط المهام: اللي عليه مهمة يوزّع منها على فريقه، والمهمة اللي وزّعها بتتربط بالأصلية وحالتها بتبان فيها. من غير firebase.
// على الأصلية: kids = [{ id, title, assignee, assigneeName, due, key, label }] (نسخة بتتجدد مع كل حركة)، وعلى الموزّعة: parentId.
// صاحب الأصلية هو اللي بيربط ويفك، ومهام نزّلها هو بس. عنوان الأصلية مابيتكتبش على الموزّعة، عشان الموظف مايشوفش مهمة مديره.
import { taskStage } from './task-stage.js';
import { EDIT_TASK, pieceHref } from './piece-chat.js';

export const MAX_KIDS = 20;
// مهام بتتعمل وتتقفل لوحدها من مكان تاني (خطة المحتوى، النشر اليدوي، الطلب المحوّل، التصعيد)
const AUTO = ['plan', EDIT_TASK, 'socialHand', 'handoff', 'escalation'];
const alive = t => !!t && !t.done && !t.cancelled;

// «▶️ شغال عليها»: صاحب المهمة بس، وهي مفتوحة
export const canStart = (t, email) => alive(t) && t.assignee === email && t.ref?.kind !== 'handoff';
// مهمة خطة المحتوى: شغلها ورفعه في الاستوديو. الكتابة والمراجعة والاعتماد من الخطة، والتصوير والتصميم من «مطلوب مني»
export const planHref = t => (t?.ref?.kind === EDIT_TASK && t.brandId ? pieceHref(t.brandId, t.ref.piece) : t?.ref?.kind === 'plan' && t.brandId ? `#/${t.brandId}/content/content:${/~plan_/.test(String(t.id)) ? 'content-plan' : 'content-mine'}` : '');
export const planLabel = t => (t?.ref?.kind === EDIT_TASK ? '✏️ افتح القطعة وعدّلها' : /~plan_/.test(String(t?.id)) ? '📅 افتح الخطة' : /-(final|raw)_ok(~|$)/.test(String(t?.id)) ? '✅ افتح الشغل واعتمده' : '🎬 افتح الشغل وارفعه');
export const canHoldKids = (t, email) => alive(t) && t.assignee === email && t.ref?.kind !== 'handoff';
export const canBeKid = (t, email) => alive(t) && t.by === email && t.assignee !== email && !t.parentId && !AUTO.includes(t.ref?.kind);

export const kidLine = k => { const s = taskStage(k); return { id: k.id, title: k.title || '', assignee: k.assignee, assigneeName: k.assigneeName || k.assignee || '', due: k.due || null, key: s.key, label: s.label }; };
export const withKid = (kids, k) => { const l = kids || [], line = kidLine(k); return l.some(x => x.id === k.id) ? l.map(x => x.id === k.id ? line : x) : [...l, line]; };
export const openKids = t => (t.kids || []).filter(k => !['done', 'approved', 'cancelled'].includes(k.key));

// سبب منع الربط، أو null. above = المهام اللي فوق الأصلية (عشان مايحصلش ربط في دايرة)
export function linkBlock(parent, kid, email, above = []) {
  if (!canHoldKids(parent, email)) return 'المهمة دي مش عليك أو اتقفلت.';
  if (!kid || kid.by !== email || kid.assignee === email) return 'تقدر تربط مهمة إنت وزّعتها على حد تاني بس.';
  if (!alive(kid)) return 'المهمة اللي بتربطها اتقفلت.';
  if (AUTO.includes(kid.ref?.kind)) return 'المهمة دي بتتعمل لوحدها من مكانها، ومابتتربطش.';
  if (kid.parentId && kid.parentId !== parent.id) return 'المهمة دي مربوطة بمهمة تانية. فكّها الأول.';
  if (kid.id === parent.id || above.includes(kid.id)) return 'المهمتين مربوطين ببعض بالعكس.';
  if (kid.parentId !== parent.id && (parent.kids || []).length >= MAX_KIDS) return `أقصى حاجة ${MAX_KIDS} مهمة مربوطة.`;
  return null;
}
