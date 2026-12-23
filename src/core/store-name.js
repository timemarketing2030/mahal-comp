// متجر البراند المفتوح دلوقتي: اسمه في كلام الشاشات، وشكل رقم الطلب فيه. app.js بيحدده مع كل صفحة زي currency.js.
// ووكومرس بيرقّم الطلبات من أول 1، فأرقامه قصيرة. سلة أرقامها 6 لـ 12 خانة.
const STORES = { salla: { name: 'سلة', min: 6, sample: '302799589' }, woocommerce: { name: 'المتجر', min: 3, sample: '1042' } };
let type = 'salla';
export const storeType = brand => Object.keys(STORES).find(t => (brand?.channels || []).some(c => c.type === t && ['live', 'on'].includes(c.status))) || 'salla';
export const setStore = brand => { type = storeType(brand); };
export const isSalla = () => type === 'salla';
export const storeName = () => STORES[type].name;
export const orderSample = () => STORES[type].sample;
export const orderOk = v => new RegExp(`^\\d{${STORES[type].min},12}$`).test(String(v || ''));
