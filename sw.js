// network-first: دايمًا أحدث نسخة، والكاش للأوفلاين بس. غيّر الرقم مع كل إصدار.
const CACHE = 'mahal-v0.191.0';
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
self.addEventListener('push', e => {
  let p = {}; try { p = e.data?.json() || {}; } catch { p = { data: { title: e.data?.text() } }; }
  const d = p.data || p.notification || {};
  // tag: إشعارات نفس الموضوع (زي محادثة واحدة) بتحل محل بعض بدل ما تتكوّم، وrenotify عشان يرن تاني
  e.waitUntil(self.registration.showNotification(d.title || 'Mahal Comp', {
    body: d.body || '', icon: 'assets/icon-192.png', badge: 'assets/icon-192.png', dir: 'rtl', lang: 'ar',
    silent: false, vibrate: d.strong ? [300, 120, 300, 120, 500] : [200, 100, 200], ...(d.strong ? { requireInteraction: true } : {}), // المنشن: بيفضل على الشاشة لحد ما تفتحه
    ...(d.tag ? { tag: d.tag, renotify: true } : {}), data: { link: d.link || '' },
  }));
});
// الضغط على الإشعار: يفتح المكان اللي الإشعار بيتكلم عنه (المحادثة، المهمة، الطلب…) مش التطبيق بس.
// لو التطبيق مفتوح: بنبعتله اللينك يروح له. لو مقفول: بنفتحه على اللينك، وبنحفظ اللينك كمان
// (الآيفون ساعات بيفتح الصفحة الرئيسية ويتجاهل اللينك، فالتطبيق بيقراه أول ما يفتح).
self.addEventListener('notificationclick', e => {
  e.notification.close();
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
