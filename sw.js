// network-first: دايمًا أحدث نسخة، والكاش للأوفلاين بس. غيّر الرقم مع كل إصدار.
const CACHE = 'mahal-v0.27.0';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  // no-cache: يسأل السيرفر كل مرة (رد 304 سريع لو مفيش تغيير)، فأي تحديث يوصل فورًا من غير ما يستنى كاش المتصفح.
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(r => { const c = r.clone(); caches.open(CACHE).then(x => x.put(e.request, c)); return r; })
    .catch(() => caches.match(e.request)));
});

// إشعارات الموبايل (push من السيرفر، notify.js): بنعرضها احنا عشان تظهر مرة واحدة وبشكل ثابت.
self.addEventListener('push', e => {
  let p = {}; try { p = e.data?.json() || {}; } catch { p = { data: { title: e.data?.text() } }; }
  const d = p.data || p.notification || {};
  // tag: إشعارات نفس الموضوع (زي محادثة واحدة) بتحل محل بعض بدل ما تتكوّم، وrenotify عشان يرن تاني
  e.waitUntil(self.registration.showNotification(d.title || 'Mahal Comp', {
    body: d.body || '', icon: 'assets/icon-192.png', badge: 'assets/icon-192.png', dir: 'rtl', lang: 'ar',
    ...(d.tag ? { tag: d.tag, renotify: true } : {}), data: { link: d.link || '' },
  }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const link = e.notification.data?.link || '';
  const url = new URL(self.registration.scope + (link.startsWith('#') ? link : link ? '#' + link.replace(/^#?\/?/, '/') : ''), self.location).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    const w = list.find(c => c.url.startsWith(self.registration.scope));
    if (w) { w.navigate?.(url); return w.focus(); }
    return self.clients.openWindow(url);
  }));
});
