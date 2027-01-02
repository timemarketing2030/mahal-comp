// ستوري الخطة: من كلام القطعة لقالب. صافي (من غير صور ولا قاعدة بيانات) وله اختبار.
// الملصقات التفاعلية (تصويت، سؤال) مش متاحة في الربط الرسمي لإنستجرام وفيسبوك وسناب، فالسؤال والاختيارات بيتكتبوا جوه الصورة والرد بيبقى رسالة.
import { createHash } from 'node:crypto';
import { splitScript } from '../plan-script.js';
import { noDesign } from './times.js';

export const TPL = { poll: 'سؤال واختيارات', ask: 'سؤال مفتوح', product: 'منتج', text: 'كلام' };
export const LOOKS = { dark: 'غامق', light: 'فاتح', photo: 'صورة المنتج' };
// السطر اللي تحت: كلام للعميل فبيتكتب عربي بسيط يمشي مع أي بلد، والبراند يقدر يغيّره
export const CALL = { poll: 'رد على الستوري برقم اختيارك', ask: 'رد على الستوري وقل لنا رأيك', product: 'اطلبه الآن من المتجر', text: '' };
const EMOJI = /[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\u{1F3FB}-\u{1F3FF}\uFE0F\u200D\u20E3]/gu;
// الخط مافيهوش إيموجي: بيتشال من الصورة بدل ما يطلع مربع فاضي
export const clean = s => String(s || '').replace(EMOJI, '').replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{2,}/g, '\n').trim();
const HEAD = /^\s*(?:ال)?(?:اختيارات|خيارات|إجابات|اجابات)(?:\s+المتاحة)?\s*[:：\-–]?\s*/;
const bare = s => clean(s).replace(/^(?:[•*\-–—]|[\d٠-٩]{1,2}\s*[.)\-:]|[أابجدA-Da-d]\s*[.)\-:])\s*/, '').replace(/[.،,]+$/, '').trim();
// «الاختيارات: أ / ب / ج» أو كل اختيار في سطر. بيرجّع [] لو الكلام مش اختيارات (كابشن عادي)
export function optionsOf(caption) {
  const t = String(caption || '').trim(), marked = HEAD.test(t), body = t.replace(HEAD, '');
  if (!body) return [];
  let l = body.split('\n').map(x => x.trim()).filter(Boolean);
  if (l.length === 1) l = body.split(/\s*[|/\\]\s*|\s+[-–—]\s+/).map(x => x.trim()).filter(Boolean);
  if (l.length === 1 && marked) l = body.split(/\s*[،,؛;]\s*|\s+أو\s+|\s+او\s+/).filter(Boolean);
  l = l.map(bare).filter(Boolean);
  return l.length >= 2 && l.length <= 4 && l.every(x => x.length <= (marked ? 60 : 32)) ? l : [];
}
const isAsk = s => /[؟?]/.test(s);
// ov = تعديلات الفريق على الستوري ده { tpl, look, question, options, call, skip }. looks = الأشكال المتاحة بالدور
export function storySpec(p, ov = {}, { look = 'dark', hasPic = false } = {}) {
  const t = splitScript(p.script), cap = String(p.caption || '').trim(), said = clean(t.tov || t.rest);
  const auto = optionsOf(cap), options = (Array.isArray(ov.options) ? ov.options.map(clean).filter(Boolean).slice(0, 4) : auto);
  const question = clean(ov.question ?? (said || (auto.length ? '' : cap)));
  const product = clean(p.product), tpl = Object.hasOwn(TPL, ov.tpl || '') ? ov.tpl : options.length >= 2 ? 'poll' : isAsk(question) ? 'ask' : product && hasPic ? 'product' : 'text';
  const l = Object.hasOwn(LOOKS, ov.look || '') ? ov.look : look;
  return { tpl, look: l === 'photo' && !hasPic ? 'dark' : l, question, options: tpl === 'poll' ? options : [], product, call: clean(ov.call ?? CALL[tpl]) };
}
// ناقص إيه قبل ما الستوري يتعمل؟ الفاضي = جاهز
export const storyMissing = s => !s.question ? 'الستوري ده مالوش كلام يتكتب عليه. اكتب السؤال أو الكلام.' : s.question.length > 220 ? 'الكلام طويل على ستوري (أكتره 220 حرف).' : s.tpl === 'poll' && s.options.length < 2 ? 'السؤال ده محتاج اختيارين على الأقل.' : '';

// الستوري اللي الخطة بتنشره: معتمد وجاهز، وله تاريخ
export const isPlanStory = p => noDesign(p) && /^\d{4}-\d{2}-\d{2}$/.test(String(p.publish_date || '').slice(0, 10));
// مكانه وسط ستوريهات الخطة ← شكله، عشان اللي ورا بعض مايبقوش زي بعض
export function lookFor(list, id) { const k = [...list].sort((a, b) => String(a.publish_date).localeCompare(String(b.publish_date)) || String(a.id).localeCompare(String(b.id))).findIndex(p => p.id === id); return Object.keys(LOOKS)[Math.max(0, k) % 3]; }

// إعدادات البراند: modules.content.stories = { on, by, hour, nets, bgs, logo }. logo = لوجو الواجهة لو البراند مالوش لوجو محفوظ في هويته
export const NETS = ['instagram', 'facebook', 'snapchat'];
export const storyCfg = c => { const s = c?.stories || {}, h = Number(s.hour), nets = Array.isArray(s.nets) ? NETS.filter(n => s.nets.includes(n)) : []; return { on: s.on === true, by: String(s.by || ''),
  hour: Number.isInteger(h) && h >= 0 && h <= 23 && s.hour !== '' && s.hour != null ? h : 17, nets: nets.length ? nets : NETS, bgs: (Array.isArray(s.bgs) ? s.bgs : []).filter(u => /^https:\/\//.test(u)).slice(0, 6), logo: /^https:\/\//.test(s.logo || '') ? s.logo : '' }; };
// ميعاد النزول بتوقيت الرياض. كذا ستوري في نفس اليوم = ساعة بين كل واحد والتاني
export const storyTime = (date, hour, nth = 0) => `${date}T${String(Math.min(23, hour + nth)).padStart(2, '0')}:00`;
export const sigOf = x => createHash('sha256').update(JSON.stringify(x)).digest('hex').slice(0, 24);

// تعديل الفريق على ستوري: المسموح بس، والفاضي بيرجّع للتلقائي (كلام الخطة)
export function cleanOv(x = {}) {
  const o = {}, s = (k, n) => { const v = String(x[k] ?? '').trim().slice(0, n); if (v) o[k] = v; };
  if (Object.hasOwn(TPL, x.tpl || '')) o.tpl = x.tpl; if (Object.hasOwn(LOOKS, x.look || '')) o.look = x.look;
  s('question', 220); if (x.call === '') o.call = ''; else s('call', 60);
  if (Array.isArray(x.options)) { const l = x.options.map(v => String(v ?? '').trim().slice(0, 60)).filter(Boolean).slice(0, 4); if (l.length) o.options = l; }
  return o;
}
