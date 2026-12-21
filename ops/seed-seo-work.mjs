// تشغيل مرة واحدة من Cloud Shell جوه فولدر functions في الريبو:
//   node /path/seed-seo-work.mjs <brandId> <items.json> [--dry]
// بيكتب بنود «شغل السيو» في brands/<brandId>/m/seo/work/<id> (من غير مايمسح حالة بند اتعلّم قبل كده)
// وبينزّل مهمة واحدة لكل عضو ليه دور «seo» في البراند (غير المدير)، باسم مالك المنصة.
import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { readFileSync } from 'node:fs';
const [brandId, file, flag] = process.argv.slice(2);
if (!brandId || !file) { console.log('usage: node seed-seo-work.mjs <brandId> <items.json> [--dry]'); process.exit(1); }
const dry = flag === '--dry';
initializeApp();
const db = getFirestore('mahal'), WS = 'workspaces/mahal';
const items = JSON.parse(readFileSync(file, 'utf8'));
const brand = (await db.doc(`${WS}/brands/${brandId}`).get()).data();
if (!brand) throw new Error('brand not found: ' + brandId);
console.log('brand:', brand.name, '| seo enabled:', !!brand.modules?.seo?.enabled, '| gscSite:', brand.modules?.seo?.gscSite || '-');
const members = (await db.collection(`${WS}/members`).get()).docs.map(d => ({ email: d.id, ...d.data() }));
const owner = members.find(m => m.isOwner) || members.find(m => m.isAdmin);
const seoPeople = members.filter(m => m.brands?.[brandId]?.modules?.seo && m.brands[brandId].modules.seo !== 'viewer' && m.brands[brandId].modules.seo !== 'manager');
console.log('owner:', owner?.email, '| seo people:', seoPeople.map(m => `${m.name} <${m.email}> ${m.brands[brandId].modules.seo}`).join(', ') || 'NONE');
const col = db.collection(`${WS}/brands/${brandId}/m/seo/work`);
for (const it of items) {
  const { id, ...data } = it;
  const old = (await col.doc(id).get()).data();
  const doc = { ...data, status: old?.status || 'open', source: 'gsc-review-2026-12-21', at: new Date().toISOString(), by: 'Claude' };
  console.log(dry ? '[dry]' : 'write', id, '-', it.title);
  if (!dry) await col.doc(id).set(doc, { merge: true });
}
const high = items.filter(i => i.priority === 'high').map(i => '• ' + i.title).join('\n');
for (const p of seoPeople) {
  const t = { assignee: p.email, assigneeName: p.name || p.email, title: `شغل السيو من مراجعة سيرش كونسول (${items.length} بند)`,
    details: `البنود في قسم السيو ← «🧹 شغل السيو». علّم كل بند «خلصت» واكتب اللي عملته.\nالأهم:\n${high}`,
    brandId, brandName: brand.name || null, module: 'seo', due: null, priority: 'high',
    done: false, by: owner.email, byName: (owner.name || owner.email) + ' (Claude)', at: new Date() };
  console.log(dry ? '[dry] task' : 'task', '→', p.email);
  if (!dry) await db.collection(`${WS}/tasks`).add(t);
}
console.log('done');
