// تجهيز الطلبات: نفس شاشة لوحة الطلبات اللي الفريق متعود عليها، بس جوه المنصة وبدخول المنصة
// (من غير باسورد اللوحة القديمة). كل حركة بتعدّي على سيرفر المنصة بصلاحية الشخص في القسم،
// وكل قراية بتتحفظ نسخة منها على Firebase. اللوحة القديمة لسه هي اللي بتكلّم Claude وبتكتب في الشيت.
import { h, empty } from '../core/ui.js';

const BRIDGE = `<style>header button[onclick^="openPw"],header button[onclick^="logout"]{display:none!important}#login{display:none!important}</style>
<script>(function(){
  var seq=0,P={};
  addEventListener('message',function(e){var d=e.data||{};if(!d.__fr||!P[d.id])return;var p=P[d.id];delete P[d.id];d.ok?p.res(d.result):p.rej(new Error(d.error))});
  window.call=function(fn){var args=[].slice.call(arguments,2);return new Promise(function(res,rej){var id=++seq;P[id]={res:res,rej:rej};parent.postMessage({__fr:1,id:id,fn:fn,args:args},'*')})};
  window.logout=function(){};window.openPw=function(){};window.fbWatch=function(){};window.fbOut=function(){};
  try{localStorage.removeItem('ob_t')}catch(e){}
  function go(){S.token='mahal';call('getData').then(function(d){start(d.user,d)}).catch(function(e){var m=document.getElementById('main');document.getElementById('app').classList.remove('hidden');if(m)m.innerHTML='<div class="empty">'+String(e.message||e)+'</div>'})}
  if(document.readyState==='loading')addEventListener('DOMContentLoaded',go);else go();
})();<\/script>`;

let cache = {};

export async function render({ brand, store }) {
  let html = cache[brand.id];
  if (!html) {
    try { html = await store.call('fulfillment', { brandId: brand.id, action: 'app' }); }
    catch (e) { return empty('⚠️ ' + e.message); }
    if (!html || html.length < 3000) return empty('لوحة التجهيز ماردّتش. جرّب تاني كمان شوية.');
    cache[brand.id] = html;
  }
  const frame = h('iframe', { class: 'module-frame', title: 'تجهيز الطلبات', sandbox: 'allow-scripts allow-same-origin allow-popups allow-downloads allow-modals', allow: 'web-share; clipboard-write' });
  frame.srcdoc = html.replace(/<\/body>/i, BRIDGE + '</body>');
  const onMsg = async e => {
    if (e.source !== frame.contentWindow) return;
    const d = e.data || {};
    if (!d.__fr) return;
    try {
      const result = await store.call('fulfillment', { brandId: brand.id, action: d.fn, args: d.args || [] });
      frame.contentWindow.postMessage({ __fr: 1, id: d.id, ok: true, result }, '*');
    } catch (err) { frame.contentWindow.postMessage({ __fr: 1, id: d.id, ok: false, error: err.message }, '*'); }
  };
  window.addEventListener('message', onMsg);
  const wrap = h('div', { class: 'legacy' }, frame);
  // لما القسم يتقفل، نشيل المستمع
  new MutationObserver((_, o) => { if (!wrap.isConnected) { window.removeEventListener('message', onMsg); o.disconnect(); } }).observe(document.body, { childList: true, subtree: true });
  return wrap;
}
