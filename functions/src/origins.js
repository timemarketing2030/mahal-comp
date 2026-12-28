// المواقع اللي المنصة نفسها بتفتح منها: العنوان الأساسي (GitHub Pages) والعنوان التاني (Firebase Hosting)،
// للي شبكة النت عنده قافلة GitHub Pages. أي دالة بتتأكد من الموقع تاخد القايمة من هنا.
export const MAIN_ORIGIN = 'https://timemarketing2030.github.io';
export const APP_ORIGINS = [
  MAIN_ORIGIN,
  'https://mahal-comp.web.app',
  'https://mahal-comp.firebaseapp.com',
  'https://ajdad-products.web.app', // العنوان القديم، شغال للي حافظينه
  'https://ajdad-products.firebaseapp.com',
];
