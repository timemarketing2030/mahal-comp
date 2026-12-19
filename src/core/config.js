// إعدادات التشغيل.
// FIREBASE = null → وضع تجريبي: بيانات تجريبية في المتصفح، وتختار تدخل بأي شخص.
// لما مشروع Firebase يتعمل: حط هنا firebaseConfig من Project settings ← Your apps ← Web app.
// (القيم دي مش سرية، أي تطبيق ويب بيكشفها. الحماية في firestore.rules.)
export const FIREBASE = null;

// الشركة. كل البيانات تحت workspaces/<WORKSPACE_ID>. مساحة تانية = عميل تاني مستقبلاً.
export const WORKSPACE_ID = 'mahal';

export const APP_NAME = 'Mahal Comp';
export const APP_VERSION = '0.1.0';
