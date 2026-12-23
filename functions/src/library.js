// «📸 صور المنتجات» في مكتبة استوديو المحتوى: أي حد ليه دور في المحتوى (أو المنتجات) يشوف صور منتجات البراند بأقسامها،
// من غير ما يقرا قسم المنتجات نفسه (الأسعار والرحلة). قراية بس.
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { getFirestore } from 'firebase-admin/firestore';
import { modRole } from './roles.js';
import { loadSettings } from './products-sync.js';
import { homeChannel } from './stock-model.js';
import { productImages } from './library-model.js';

const WS = 'workspaces/mahal';
export const libraryProducts = onCall({ region: 'europe-west1', timeoutSeconds: 60, memory: '512MiB' }, async req => {
  const db = getFirestore('mahal'), { brandId } = req.data || {};
  const email = req.auth?.token?.email?.toLowerCase();
  if (!email || !req.auth.token.email_verified) throw new HttpsError('unauthenticated', 'لازم تسجّل دخول.');
  if (!/^[\w-]{1,60}$/.test(brandId || '')) throw new HttpsError('invalid-argument', 'براند مش معروف.');
  const B = `${WS}/brands/${brandId}`;
  const [m, b] = (await Promise.all([db.doc(`${WS}/members/${email}`).get(), db.doc(B).get()])).map(x => x.data());
  const role = m && !m.disabled ? (b?.modules?.content?.enabled === true && modRole(m, brandId, 'content')) || (b?.modules?.products?.enabled === true && modRole(m, brandId, 'products')) : null;
  if (!role) throw new HttpsError('permission-denied', 'مالكش صلاحية على مكتبة البراند ده.');
  const fields = ['channel', 'ref', 'sku', 'name', 'category', 'categories', 'images', 'status', 'deleted', 'variantOf', 'links', 'imagesFolder', 'journey.steps.images.done', 'journey.data.images'];
  const home = homeChannel(b, await loadSettings(db, B));
  const [items, remotes] = (await Promise.all([db.collection(`${B}/m/products/items`).select(...fields).get(), db.collection(`${B}/m/products/remote`).select(...fields).get()])).map(s => s.docs.map(d => ({ id: d.id, ...d.data() })));
  // شجرة أقسام المتجر (رئيسي وفرعي) لاختيار القسم في الكامبينات
  const tree = home ? (await db.doc(`${B}/m/products/config/cats_${home}`).get()).data()?.list || [] : [];
  return { home, tree, products: productImages({ items, remotes, home }) };
});
