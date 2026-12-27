// مهمة «نشر باليد»: المنصة اللي لسه مالهاش نشر مباشر. كل اللي محتاجه صاحب المهمة في مكان واحد: ينزل فين وامتى، والملف، والنص، وفتح التطبيق.
// البيانات بتيجي جاهزة من السيرفر في task.hand (handTask في functions/src/social-publish.js).
import { h } from './ui.js';
import { uiCopy, uiError } from './dialog.js';

export const isHandPost = t => t?.ref?.kind === 'socialHand' && !!t.hand;
const WEB = { snapchat: 'https://my.snapchat.com/', instagram: 'https://www.instagram.com/', facebook: 'https://business.facebook.com/latest/composer', tiktok: 'https://www.tiktok.com/upload', youtube: 'https://studio.youtube.com/' };
const phone = () => matchMedia('(pointer: coarse)').matches;

async function copy(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { return !!await uiCopy('نص المنشور', text); }
}
// على الموبايل: الملف بيتحمّل جوه الصفحة، وبعدها ضغطة تفتح قايمة المشاركة والفيديو جاهز جوه التطبيق.
// ضغطتين مش واحدة، لأن المتصفح بيرفض يفتح المشاركة لو عدّى وقت بعد الضغطة.
function sendBtn(p) {
  if (!phone() || !p.files.length || !navigator.canShare?.({ files: [new File(['x'], 'x.jpg', { type: 'image/jpeg' })] })) return null;
  let files = null;
  const b = h('button', { type: 'button', class: 'primary', onclick: async () => {
    if (files) { try { await navigator.share({ files }); } catch (e) { if (e.name !== 'AbortError') uiError('الموبايل مافتحش المشاركة. نزّل الملف وارفعه من التطبيق.'); } return; }
    b.disabled = true; b.textContent = '⏳ بيجهّز الملف…';
    try {
      files = await Promise.all(p.files.map(async (f, i) => { const r = await fetch(f.url); if (!r.ok) throw new Error(String(r.status)); const v = f.type === 'video';
        return new File([await r.blob()], `post-${i + 1}.${v ? 'mp4' : 'jpg'}`, { type: v ? 'video/mp4' : 'image/jpeg' }); }));
      if (p.text) await navigator.clipboard.writeText(p.text).catch(() => {});
      b.textContent = `📤 افتحه في ${p.network}`;
    } catch { files = null; b.textContent = `📤 ابعته لـ ${p.network}`; uiError('الملف ماتحمّلش. جرّب تاني أو نزّله من الزرار اللي جنبه.'); }
    b.disabled = false;
  } }, `📤 ابعته لـ ${p.network}`);
  return b;
}
export function handPostBox(t) {
  const p = { files: [], ...t.hand }, one = p.files.length === 1;
  const cp = p.text ? h('button', { type: 'button', class: 'btn', onclick: async () => { if (await copy(p.text)) { cp.textContent = '✓ اتنسخ'; setTimeout(() => { cp.textContent = '📋 انسخ النص'; }, 2000); } } }, '📋 انسخ النص') : null;
  return h('div', { class: 'hand-post' },
    h('div', { class: 'hand-where' }, h('span', { class: 'pill purple' }, `📍 ${p.network}: ${p.place}`)),
    h('div', { class: 'chips' }, sendBtn(p),
      p.files.map((f, i) => h('a', { class: 'btn', href: f.url + '?dl=1', target: '_blank', rel: 'noopener' }, `⬇️ نزّل ${f.type === 'video' ? 'الفيديو' : 'الصورة'}${one ? '' : ' ' + (i + 1)}`)),
      cp, WEB[p.net] && !phone() ? h('a', { class: 'btn', href: WEB[p.net], target: '_blank', rel: 'noopener' }, `↗ افتح ${p.network}`) : null),
    p.text ? h('div', { class: 'hand-text', dir: 'auto' }, p.text) : null);
}
