// عملة البراند المفتوح دلوقتي (brand.currency من الإدارة). app.js بيحددها مع كل صفحة، والشاشات بتكتب العلامة من هنا بدل ما تبقى ثابتة.
const SIGNS = { SAR: 'ر.س', AED: 'د.إ', KWD: 'د.ك', QAR: 'ر.ق', BHD: 'د.ب', OMR: 'ر.ع', EGP: 'ج.م', USD: '$' };
let code = 'SAR';
export const setCurrency = c => { code = SIGNS[c] ? c : 'SAR'; };
export const curCode = () => code;
export const curSign = (c = code) => SIGNS[c] || c;
