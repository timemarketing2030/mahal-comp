# Mahal Comp — منصة إدارة البراندات

منصة تشغيل لأي براند تجارة إلكترونية: لينك واحد، دخول واحد، وكل براند بهويته ومنصاته وأقسامه وفريقه.
أرض الأجداد وبروق أول براندين.

المعمارية الكاملة: https://claude.ai/artifact/TV64SnxUmvuwaC58JcXwpW

## المكعبات

| المكعب | فين في الكود |
|---|---|
| البراند (هوية، قنوات، أقسام) | بيانات: `workspaces/mahal/brands/<id>`، وبيتعدّل من «الإدارة» |
| الموصّلات (سلة، ووكومرس، أمازون، نون، ترينديول، ميسر، OTO…) | `src/connectors/index.js` + `functions/src/normalize/` |
| الأقسام | `src/modules/index.js` (السجل) + ملف لكل قسم |
| الفريق والصلاحيات | `src/core/permissions.js` + `firestore.rules` |
| البيانات الموحّدة (طلب، معاملة مالية، مهمة، حدث) | `functions/src/normalize/order.js` |

## الوضع التجريبي

`src/core/config.js` فيه `FIREBASE = null`، فالمنصة بتشتغل ببيانات تجريبية في المتصفح وتختار تدخل بأي شخص.
افتح `index.html` من أي سيرفر بسيط (مثلاً `npx serve .`) أو من GitHub Pages.

## التشغيل الحقيقي

1. مشروع Firebase جديد على حساب time.marketing، باقة Blaze. فعّل Authentication (Google) و Firestore.
2. حط `firebaseConfig` في `src/core/config.js`.
3. في Firestore اعمل `workspaces/mahal/members/<إيميلك>` فيه `isAdmin: true`، والباقي من شاشة الإدارة.
4. `firebase deploy --only firestore:rules,firestore:indexes,functions` (الاستضافة: GitHub Pages، والعنوان التاني mahal-comp.web.app (ومعاه القديم ajdad-products.web.app) بيقرا منها لوحده؛ أول مرة بس: `--only functions:site` وبعدها `--only hosting`).
5. لكل براند وموصّل: المفاتيح في `workspaces/mahal/secrets/<brandId>_<connector>` (من الكونسول، مش من الكود)،
   والتنبيهات على `https://<domain>/hooks/<connector>/<brandId>`.

## الاختبارات

```
cd functions && node --test test/*.test.js
```
