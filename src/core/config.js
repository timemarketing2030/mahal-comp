// إعدادات التشغيل.
// FIREBASE = null → وضع تجريبي: بيانات تجريبية في المتصفح، وتختار تدخل بأي شخص.
// لما مشروع Firebase يتعمل: حط هنا firebaseConfig من Project settings ← Your apps ← Web app.
// (القيم دي مش سرية، أي تطبيق ويب بيكشفها. الحماية في firestore.rules.)
export const FIREBASE = {
  apiKey: 'AIzaSyC3GrtUG4kWfGi8IwcCzaE1HJ_FxAmH76Q',
  authDomain: 'ajdad-products.firebaseapp.com',
  projectId: 'ajdad-products',
  storageBucket: 'ajdad-products.firebasestorage.app',
  messagingSenderId: '476262795068',
  appId: '1:476262795068:web:ddd257ff05ce16db3cc039',
};

// الشركة. كل البيانات تحت workspaces/<WORKSPACE_ID>. مساحة تانية = عميل تاني مستقبلاً.
export const WORKSPACE_ID = 'mahal';

// اسم قاعدة Firestore جوه المشروع ('(default)' للقاعدة الأساسية). قاعدة منفصلة = بيانات وقواعد معزولة.
export const FIRESTORE_DB = 'mahal';

export const APP_NAME = 'Mahal Comp';
export const APP_VERSION = '0.137.0';

// الدخول برقم الموبايل (كود SMS بفلوس). false = الزرار وخانة الرقم يستخبوا. محتاج في Firebase: مزوّد Phone متفعّل،
// وSMS region policy = السعودية ومصر واليمن بس (زي LOCAL في phone-model.js).
export const PHONE_LOGIN = true;

// إشعارات الموبايل (push): مفتاح Web Push من Firebase ← Project settings ← Cloud Messaging ← Web Push certificates.
// المفتاح ده عام (مش سر). فاضي = الجرس جوه المنصة شغال، بس من غير إشعار على الموبايل.
export const PUSH_VAPID_KEY = 'BHZSaIv3SCJnKGthXExdp3aGuOZjEcxmZl8vzKc4ETZvg9C62Guqpc4DEQm5pDL7nUbLyiYe-WOsXV4Asy2p_E8';

// العنوان التاني لنفس المنصة (Firebase Hosting)، للي شبكته قافلة العنوان الأساسي
export const ALT_SITE = FIREBASE ? `https://${FIREBASE.projectId}.web.app/` : null;
