# Mahal Comp — ملاحظات لأي جلسة Claude بتشتغل هنا

- اكتب للمستخدم بالعامية المصرية. اسم المنصة Mahal Comp.
- المنصة عامة متعددة البراندات. ممنوع تكتب اسم براند في كود النواة؛ أي حاجة خاصة ببراند = إعداد في مستنده أو «إضافة» (extensions).
- كلام الواجهة بيتكتب بالمصري بس، و`src/core/dialect.js` بيعرضه سعودي أو يمني أو سوداني أو عربية بيضاء حسب لغة الشخص (القاموس والتصريف في `functions/src/dialect-text.js`) (`memberLang` في `shared/lang.js`: اختياره، وإلا لغة البراند). بعد شاشات أو رسايل جديدة شغّل `node functions/dialect-words.mjs`، ولو اختبار «مفيش كلمة مصري بتفضل» وقع ضيف مقابل الكلمة في `COMMON` أو جدول اللهجة في `functions/src/dialect-text.js`. كلام كتبه شخص بنفسه = `class: 'no-dialect'`. شاشة الدخول عربية بيضاء أو إنجليزي بس: أي نص فيها = سطر في `src/core/login-lang.js`.
- فوق القواعد فيه قاموس جمل متراجعة لكل لهجة (`functions/src/lines-ar.js` و`-sa` و`-ye` و`-sd`، والمحرك `lines.js`): سطر `[المصري زي ما هو، الجملة الصح]` بيغلب القاعدة. جملة طالعة غلط في لهجة = سطر هناك (لو الغلط في كلمة متكررة صلّح القاعدة في `dialect-text.js`)، وبعدها `node functions/sync-shared.mjs`. لو غيّرت جملة مصري في الشاشة غيّرها في القاموس كمان.
- الإنجليزي ترجمة جملة بجملة (مش تصريف): بعد أي شاشة أو رسالة جديدة شغّل `node functions/english-missing.mjs all`، وترجم السطور اللي بيطلّعها وضيفها في `functions/src/english-words.js`، وبعدها `node functions/sync-shared.mjs`. اللي مايتترجمش (رسايل العملاء وتعليمات الذكاء) في `functions/english-skip.mjs`. والشاشات بتتقلب من الشمال لليمين، فالـ CSS يتكتب بـ inline-start وinline-end مش left وright.
- واجهة من غير build: ES modules مباشرة على GitHub Pages. ماتضيفش framework أو bundler من غير ما المستخدم يوافق.
- أي رسالة تأكيد أو تنبيه أو كتابة سطر = `src/core/dialog.js` (uiConfirm / uiAlert / uiError / uiPrompt / uiCopy). ممنوع `confirm` و`alert` و`prompt` بتوع المتصفح. اكتبها سؤال قصير ثم الشرح، وزرار الموافقة باسم الفعل (`ok: 'امسح'`)، والمسح `danger: true`.
- زرار بضغطة واحدة بيخفي حاجة أو بيغيّر حالتها = بعده `undoToast` من `src/core/undo.js`، ومعاه مكان ثابت يترجّع منه بعد ما الشريط يختفي. اللي مالوش رجوع (بيتبعت لعميل أو بيتنفذ على منصة) = `uiConfirm` قبله.
- قسم جديد: فولدر/ملف في `src/modules/` بيصدّر `render(ctx)` + سطر في `src/modules/index.js`. بياناته تحت `brands/<id>/m/<moduleId>/…` عشان القواعد تغطيه لوحدها.
- موصّل جديد: سطر في `src/connectors/index.js` + `functions/src/normalize/<connector>.js` بيطلع «الطلب الموحّد» (شوف order.js) + اختبار ببيانات وهمية.
- الفروق بين المتاجر على نفس المنصة (زي إضافات ووكومرس) بتتحل بـ `channels[].metaMap` في مستند البراند، مش بكود.
- الطلب الموحّد مافيهوش رقم أو إيميل العميل صريح (phoneHash بس). الأسرار في `secrets/` اللي القواعد قافلاها.
- الأنظمة القديمة لأرض الأجداد (ajdad-products/content/sales/orders/dashboard) بتفتح جوه إطار (status: 'legacy') لحد ما تتنقل.
- قبل أي push: `cd functions && node --test test/*.test.js`، وغيّر رقم الكاش في `sw.js` و`APP_VERSION`.
- أي شاشة تتعمل أو تتعدل لازم تتظبط على الموبايل والكمبيوتر مع بعض: نفس المحتوى على المقاسين، ومفيش حاجة تطلع بره عرض الشاشة (جرّب على 360 و390 و1280 قبل الـ push).
- الواجهة ماتستوردش من `functions/src` (لينك web.app للي شبكته قافلة GitHub Pages بيقدّم `src` و`assets` بس). ملف مشترك مع السيرفر = الأصل في `functions/src` + اسمه في `functions/sync-shared.mjs`، وبعد أي تعديل `node functions/sync-shared.mjs`، والاستيراد من `src/shared/`.
