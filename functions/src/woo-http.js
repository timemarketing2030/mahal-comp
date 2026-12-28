// قراءة ووكومرس مع تفسير الرفض: «المتجر نفسه رفض» (رد JSON من ووكومرس = مفتاح أو صلاحية)
// غير «حماية الاستضافة رفضت قبل ما الطلب يوصل للمتجر» (صفحة HTML أو رد من غير code).
// رقم الطلب عند الاستضافة (x-hcdn-request-id / cf-ray) هو اللي الدعم بيطلبه عشان يعمل استثناء، فبيتحفظ مع الخطأ.
export const WOO_UA = 'MahalComp/1.0';
const REQ_ID = ['x-hcdn-request-id', 'cf-ray', 'x-sucuri-id'];

export async function wooError(r) {
  const text = await r.text().catch(() => '');
  let code = null; try { code = JSON.parse(text)?.code || null; } catch {}
  if (r.status !== 403) return Object.assign(new Error(`HTTP ${r.status}`), { status: r.status });
  if (code) return Object.assign(new Error(`HTTP 403: ووكومرس رفض المفتاح أو صلاحيته (${String(code).slice(0, 60)})`), { status: 403 });
  const id = REQ_ID.map(k => r.headers.get(k)).find(Boolean);
  return Object.assign(new Error(`HTTP 403: حماية استضافة المتجر رفضت السيرفر قبل ما يوصل للمتجر${id ? `. رقم الطلب للدعم: ${String(id).slice(0, 80)}` : ''}`), { status: 403, hostBlocked: true });
}

export async function wooGet(url, headers, fetchFn = fetch) {
  const r = await fetchFn(url, { headers: { 'User-Agent': WOO_UA, Accept: 'application/json', ...headers }, signal: AbortSignal.timeout(30000) });
  if (!r.ok) throw await wooError(r);
  return { body: await r.json(), headers: r.headers };
}

// الحجب بيبقى على عنوان النسخة الشغالة من الدالة. لو أول طلب اترفض (يعني ماحصلش أي كتابة) الشاشة بتعيد لوحدها،
// والنسخة دي بتقفل نفسها بعد ما الرد يوصل عشان الإعادة تاخد نسخة بعنوان تاني.
// guard(): يتلف على كل رد؛ بيفهم الحجب ويقول هل الإعادة آمنة.
export function hostGuard() {
  let passed = false;
  return async r => {
    if (r.status !== 403) { passed = true; return r; }
    const e = await wooError(r.clone()); if (!e.hostBlocked) { passed = true; return r; }
    console.warn('hostBlocked', new URL(r.url || 'https://unknown').pathname, e.message);
    throw Object.assign(e, { retry: !passed });
  };
}
export const BLOCKED_TEXT = 'حماية استضافة الموقع رفضت سيرفر المنصة. جرّب تاني بعد دقيقة.';
export function dropInstance(req, exit = () => process.exit(1)) { const res = req?.rawRequest?.res; if (res?.once) res.once('finish', () => setImmediate(exit)); } // من غير انتظار: بعد الرد المعالج بيتجمّد، والمؤقت كان بيقفل النسخة وسط الطلب اللي بعده
