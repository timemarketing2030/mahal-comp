// network-first: دايمًا أحدث نسخة، والكاش للأوفلاين بس. غيّر الرقم مع كل إصدار.
const CACHE = 'mahal-v0.9.11';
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
