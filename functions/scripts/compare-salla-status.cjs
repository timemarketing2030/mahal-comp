// مقارنة قراءة بس: حالة منتجات سلة في المنصة مقابل salla.json القديم (مابيكتبش حاجة)
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
initializeApp({ projectId: 'ajdad-products' });
const PUB = '\u0645\u0646\u0634\u0648\u0631', DRAFT = '\u0645\u0633\u0648\u062f\u0629';
(async () => {
  const s = await getFirestore('mahal').collection('workspaces/mahal/brands/ajdad/m/products/remote').get();
  const d = s.docs.filter(x => x.id.startsWith('salla_')).map(x => x.data());
  const old = await (await fetch('https://timemarketing2030.github.io/ajdad-products/salla.json')).json();
  const m = {};
  for (const p of d) {
    const st = (p.rawStatus ? p.rawStatus === 'sale' : p.status === 'live') ? PUB : DRAFT;
    for (const k of [p.sku, ...(p.variants || []).map(v => v.sku)].filter(Boolean))
      if (!m[k] || st === PUB) m[k] = { id: +p.ref, status: st, url: p.url };
  }
  let same = 0; const diff = [];
  for (const [k, v] of Object.entries(old)) {
    const n = m[k];
    if (n && n.id === v.id && n.status === v.status && n.url === v.url) same++;
    else diff.push([k, v.id, v.status, n && n.id, n && n.status]);
  }
  console.log('remote', d.length, 'map', Object.keys(m).length, 'old', Object.keys(old).length, 'same', same);
  console.log(JSON.stringify(diff));
})();
