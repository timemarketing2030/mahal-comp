// أي زرار «اربط» بيفتح صفحة موافقة بره المنصة بيعدّي من هنا: يا إما تتفتح هنا، يا إما اللينك يتنسخ لمتصفح تاني
// (الحساب ساعات بيكون مفتوح على متصفح غير اللي عليه المنصة). السيرفر بيعرف صاحب الطلب من اللينك نفسه، فمش محتاج دخول المنصة هناك.
//   const r = await openLink(async () => (await store.call('adOAuthStart', {...})).url, { redraw });
// بيرجّع 'here' (الصفحة بتتنقل) أو 'done' (وافق على متصفح تاني والشاشة اتحدّثت) أو null (لغى). خطأ السيرفر بيطلع للي نادى.
import { h } from './ui.js';
import { uiChoice, uiSheet } from './dialog.js';

const ASK = 'تفتح صفحة الموافقة فين؟ لازم المتصفح اللي هتفتحها عليه يكون داخل بالحساب اللي هتربطه.';
export async function openLink(getUrl, { text = ASK, redraw } = {}) {
  const where = await uiChoice(text, [
    { value: 'here', label: 'افتحها هنا', note: 'الحساب مفتوح على المتصفح ده، وهترجع للمنصة لوحدك' },
    { value: 'other', label: 'متصفح تاني', note: 'هتاخد لينك تلصقه في المتصفح اللي عليه الحساب' }]);
  if (!where) return null;
  const url = await getUrl();
  if (where === 'here') { location.href = url; return 'here'; }
  if (!await copySheet(url)) return null;
  if (redraw) await redraw(); else location.reload();
  return 'done';
}

function copySheet(url) {
  const box = h('textarea', { class: 'mdlg-in', dir: 'ltr', rows: 3, readonly: true, 'aria-label': 'لينك الموافقة', onfocus: () => box.select() }); box.value = url;
  const tip = h('p', { class: 'small ok', role: 'status', hidden: true }, '✓ اتنسخ. الصقه في المتصفح التاني ووافق، وبعدها ارجع هنا.');
  let copied = false;
  return uiSheet('انسخ لينك الموافقة\nالصقه في المتصفح اللي عليه الحساب ووافق من هناك.\nاللينك شغال ربع ساعة ومرة واحدة، فماتبعتوش لحد. لو بعد الموافقة المتصفح التاني طلب دخول المنصة، اقفله وارجع هنا.', {
    tone: 'copy', field: h('div', {}, box, tip), ok: 'انسخ اللينك', cancel: 'إغلاق',
    onOk: async b => {
      if (copied) return { value: true };
      let ok = false;
      try { await navigator.clipboard.writeText(url); ok = true; } catch { box.focus(); box.select(); try { ok = document.execCommand('copy'); } catch { ok = false; } }
      copied = true; b.textContent = 'وافقت، حدّث الحالة';
      if (!ok) return { error: 'المتصفح منع النسخ. اللينك متعلّم، انسخه بإيدك.' };
      tip.hidden = false;
    } });
}
