// الإعلانات: غرفة متابعة الإعلانات جوه المنصة.
// الشاشة نفسها (dashboard.html) اتنقلت هنا من التطبيق القديم، وأرقامها بتيجي من مصدر بيانات البراند
// (سكريبت جوجل اللي بيقرا ملفات «متابعة الإعلانات» وأرقام سلة). كل براند ليه مصدره في إعداداته.
import { h, empty } from '../../core/ui.js';

const shim = api => '<script>(function(){var API=' + JSON.stringify(api) + ';var MAP={getData:"data",pullSalla:"pull"};' +
  'function mk(ok,fail){return new Proxy({},{get:function(_,k){' +
  'if(k==="withSuccessHandler")return function(h){return mk(h,fail)};' +
  'if(k==="withFailureHandler")return function(h){return mk(ok,h)};' +
  'if(k==="withUserObject")return function(){return mk(ok,fail)};' +
  'return function(){fetch(API+"?api="+(MAP[k]||k)+"&t="+Date.now(),{credentials:"omit"}).then(function(r){return r.json()})' +
  '.then(function(d){if(d&&d.error&&fail)fail(new Error(d.error));else if(ok)ok(d)})' +
  '.catch(function(e){if(fail)fail(e)})}}})}' +
  'window.google={script:{run:mk(null,null)}};})();<\/script>';

export async function render({ brand }) {
  const api = brand.modules?.ads?.dataUrl;
  if (!api) return empty('قسم الإعلانات محتاج مصدر بيانات. من الإدارة ← البراندات ← إعدادات البراند ← «مصدر بيانات الإعلانات».');
  const html = await (await fetch(new URL('./dashboard.html', import.meta.url), { cache: 'no-cache' })).text();
  const frame = h('iframe', { class: 'module-frame', title: 'الإعلانات', sandbox: 'allow-scripts allow-popups allow-popups-to-escape-sandbox allow-same-origin' });
  frame.srcdoc = html.replace(/<head[^>]*>/i, m => m + shim(api));
  return h('div', { class: 'legacy' }, frame);
}
