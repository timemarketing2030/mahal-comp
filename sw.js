// network-first: دايمًا أحدث نسخة، والكاش للأوفلاين بس. غيّر الرقم مع كل إصدار.
const CACHE = 'mahal-v0.294.0';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE && k !== 'mahal-pending').map(k => caches.delete(k)))).then(() => self.clients.claim())));
// الشبكة لو قطعت في ملف واحد (بتحصل كتير على النت الضعيف) كان القسم كله مابيفتحش. دلوقتي: النسخة المحفوظة لو موجودة،
// ولو مش موجودة بنحاول مرتين كمان. ورد السيرفر الغلط مابيتحفظش عشان مايرجعش يتعرض بعدين.
// ولو السيرفر مابيردش خالص (الاتصال معلّق من غير خطأ) بنقطع بعد 12 ثانية ونحاول تاني بدل ما الشاشة تفضل «بيحمّل…» للأبد.
const wait = ms => new Promise(r => setTimeout(r, ms));
async function load(req) {
  let bad = null;
  for (const pause of [0, 500, 1500]) {
    if (pause) await wait(pause);
    const stop = new AbortController(), t = setTimeout(() => stop.abort(), 12e3);
    try {
      // no-cache: يسأل السيرفر كل مرة (رد 304 سريع لو مفيش تغيير)، فأي تحديث يوصل فورًا من غير ما يستنى كاش المتصفح.
      const r = await fetch(req, { cache: 'no-cache', signal: stop.signal });
      clearTimeout(t); // بدأ يوصل: الملف الكبير ياخد وقته
      if (r.status === 200) { const c = r.clone(); caches.open(CACHE).then(x => x.put(req, c)).catch(() => {}); }
      if (r.status < 500) return r;
      bad = r;
    } catch { clearTimeout(t); bad = null; }
    const kept = await caches.match(req);
    if (kept) return kept;
    if (!navigator.onLine) break;
  }
  return bad || Response.error();
}
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith(load(e.request));
});

// إشعارات الموبايل (push من السيرفر، notify.js): بنعرضها احنا عشان تظهر مرة واحدة وبشكل ثابت.
// رنة المكالمة (رسالة «📞 مكالمة» بمنشن من chatSend): إشعار باسم المتصل وزرار «رد»، وبيرن تاني كل 6 ثواني لحد 5 مرات
// طول ما الإشعار لسه موجود ومحدش فاتح المنصة. الآيفون مابيسمحش بالتكرار ولا الاهتزاز ولا الأزرار، فبياخد إشعار واحد.
const RING = { // كلام الرنة بلغة اللي بيستلم (d.lang من notify.js)
  eg: ['حد', 'اتصال شخصي. دوس عشان ترد.', '📞 رد', 'مش دلوقتي', 'بيتصل', ' بيك'], sa: ['أحد', 'اتصال شخصي. اضغط عشان ترد.', '📞 رد', 'مو الحين', 'يتصل', ' بك'], ye: ['واحد', 'اتصال شخصي. اضغط عشان ترد.', '📞 رد', 'مش ذلحين', 'يتصل', ' بك'],
  sd: ['زول', 'اتصال شخصي. اضغط عشان ترد.', '📞 رد', 'ما هسع', 'بيتصل', ' بيك'], ar: ['شخص', 'مكالمة شخصية. اضغط للرد.', '📞 رد', 'ليس الآن', 'يتصل', ' بك'],
  en: ['Someone', 'Private call. Tap to answer.', '📞 Answer', 'Not now', 'is calling', ' you'] };
const dirOf = d => d.lang === 'en' ? { dir: 'ltr', lang: 'en' } : { dir: 'rtl', lang: 'ar' };
const isRing = d => String(d.body || '').startsWith('📞 مكالمة') && String(d.tag || '').startsWith('mention-');
async function ring(d) {
  const R = RING[d.lang] || RING.eg;
  const who = (/^📣 (.+?) عملك منشن/.exec(d.title || '') || [])[1] || R[0], dm = /chat\/dm(~|%7E)/i.test(d.link || '');
  const link = String(d.link || '').replace('#/all/chat/', '#/all/chat/answer~');
  const opt = { body: dm ? R[1] : String(d.body).slice(0, 200), icon: 'assets/icon-192.png', badge: 'assets/icon-192.png', ...dirOf(d), silent: false,
    vibrate: [700, 300, 700, 300, 700, 300, 700], requireInteraction: true, tag: d.tag, renotify: true, data: { link },
    actions: [{ action: 'answer', title: R[2] }, { action: 'later', title: R[3] }] };
  const once = /iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent);
  for (let i = 0; i < (once ? 1 : 5); i++) {
    if (i) {
      await wait(6000);
      if (!(await self.registration.getNotifications({ tag: d.tag })).length) return; // اتداس أو اتشال
      if ((await self.clients.matchAll({ type: 'window' })).some(c => c.visibilityState === 'visible')) return; // فتح المنصة: الشريط اللي جواها بيرن
    }
    await self.registration.showNotification(`📞 ${who} ${R[4]}${dm ? R[5] : ''}`, opt);
  }
}
self.addEventListener('push', e => {
  let p = {}; try { p = e.data?.json() || {}; } catch { p = { data: { title: e.data?.text() } }; }
  const d = p.data || p.notification || {};
  if (isRing(d)) return e.waitUntil(ring(d));
  // «مكالمة فائتة» أو أي رسالة بعد الرنة: إشعار الرنة يتشال (والرنة تقف)
  const stopRing = String(d.tag || '').startsWith('chat-') ? self.registration.getNotifications({ tag: 'mention-' + d.tag.slice(5) }).then(l => l.forEach(n => { if (String(n.title).startsWith('📞')) n.close(); })).catch(() => {}) : null;
  // tag: إشعارات نفس الموضوع (زي محادثة واحدة) بتحل محل بعض بدل ما تتكوّم، وrenotify عشان يرن تاني
  e.waitUntil(Promise.all([stopRing, self.registration.showNotification(d.title || 'Mahal Comp', {
    body: d.body || '', icon: 'assets/icon-192.png', badge: 'assets/icon-192.png', ...dirOf(d),
    silent: false, vibrate: d.strong ? [300, 120, 300, 120, 500] : [200, 100, 200], ...(d.strong ? { requireInteraction: true } : {}), // المنشن: بيفضل على الشاشة لحد ما تفتحه
    ...(d.tag ? { tag: d.tag, renotify: true } : {}), data: { link: d.link || '', at: Date.now() }, // at: seen.js بيشيله لما يتقري من مكان تاني
  })]));
});
// الضغط على الإشعار: يفتح المكان اللي الإشعار بيتكلم عنه (المحادثة، المهمة، الطلب…) مش التطبيق بس.
// لو التطبيق مفتوح: بنبعتله اللينك يروح له. لو مقفول: بنفتحه على اللينك، وبنحفظ اللينك كمان
// (الآيفون ساعات بيفتح الصفحة الرئيسية ويتجاهل اللينك، فالتطبيق بيقراه أول ما يفتح).
self.addEventListener('notificationclick', e => {
  e.notification.close();
  if (e.action === 'later') return; // «مش دلوقتي» على رنة المكالمة: الإشعار يتقفل وبس
  let link = e.notification.data?.link || '#/all/notifications';
  link = link.startsWith('#') ? link : '#' + link.replace(/^#?\/?/, '/');
  const url = new URL(self.registration.scope + link, self.location).href;
  e.waitUntil((async () => {
    const c = await caches.open('mahal-pending');
    await c.put('pending-link', new Response(JSON.stringify({ link, at: Date.now() })));
    const list = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const w = list.find(x => x.url.startsWith(self.registration.scope));
    if (w) {
      w.postMessage({ type: 'mahal-open', link });
      await w.focus().catch(() => {});
      return;
    }
    await self.clients.openWindow(url);
  })());
});
