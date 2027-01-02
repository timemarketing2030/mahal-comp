// متجر البراند المفتوح دلوقتي: اسمه في كلام الشاشات، وشكل رقم الطلب فيه. app.js بيحدده مع كل صفحة زي currency.js.
// ووكومرس بيرقّم الطلبات من أول 1، فأرقامه قصيرة. سلة أرقامها 6 لـ 12 خانة.
// وإضافات الترقيم في ووكومرس بتحط حروف قبل الرقم (ab35)، فالرقم بيتاخد زي ما هو والسيرفر بيرجّع المكتوب في المتجر.
import { cleanNo, digitsOf } from '../shared/order-no.js';
const STORES = { salla: { name: 'سلة', min: 6, sample: '302799589' }, woocommerce: { name: 'المتجر', min: 2, sample: '1042' }, custom_site: { name: 'الموقع', min: 1, sample: '1042' } };
let type = 'salla';
export const storeType = brand => Object.keys(STORES).find(t => (brand?.channels || []).some(c => c.type === t && ['live', 'on'].includes(c.status))) || 'salla';
export const setStore = brand => { type = storeType(brand); };
export const isSalla = () => type === 'salla';
export const storeName = () => STORES[type].name;
export const orderSample = () => STORES[type].sample;
// اللي الموظف كتبه: سلة أرقام بس، وغيرها بحروفه
export const orderNo = v => isSalla() ? digitsOf(v) : cleanNo(v);
export const orderKeys = () => isSalla() ? 'numeric' : 'text';
export const orderOk = v => isSalla() ? new RegExp(`^\\d{${STORES.salla.min},12}$`).test(String(v || '')) : new RegExp(`^(?=.*\\d)[\\w.-]{${STORES[type].min},30}$`).test(String(v || ''));
