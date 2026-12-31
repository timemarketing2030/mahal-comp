// قايمة «المستني الإصدار» من سلة: قرايتها بتسأل سلة عن كل طلب، فممكن تاخد دقيقة.
// «صفحتي» وشاشة التجهيز بيقروا نفس القايمة: لو حد فيهم لسه بيقراها التاني بيستنى نفس الرد بدل ما يبدأ من الأول،
// وآخر رد بيفضل في الذاكرة (مش على الجهاز، فيه أسامي عملاء) عشان الشاشة تفتح عليه على طول وهي بتتحدّث.
// للعرض بس: الإصدار نفسه بيعمل معاينة جديدة من سلة كل مرة.
const KEEP = 30 * 60e3;
const last = new Map(), running = new Map();
const keyOf = (user, brandId) => `${String(user || '').toLowerCase()}|${brandId}`;

export function lastPlan(user, brandId, now = Date.now()) {
  const x = last.get(keyOf(user, brandId));
  return x && now - x.at < KEEP ? x : null;
}
// join: خد الرد اللي في الطريق لو فيه. من غيرها (بعد إصدار أو تعديل، أو «حدّث») قراية جديدة دايمًا
export function readPlan(store, user, brandId, { fresh = false, join = false } = {}) {
  const k = keyOf(user, brandId);
  if (join && !fresh && running.has(k)) return running.get(k);
  const p = store.call('sallaIssue', { brandId, refs: null, dryRun: true, fresh }).then(value => {
    if (running.get(k) === p) last.set(k, { value, at: Date.now() }); // قراية أقدم وصلت متأخر ماتكتبش فوق الأجدد
    return value;
  }).finally(() => { if (running.get(k) === p) running.delete(k); });
  running.set(k, p);
  return p;
}
