// التاب المفتوح من ساعات بيفضل على النسخة القديمة، فالتصليح مايوصلوش. هنا بنسأل عن رقم النسخة كل شوية:
// راجع للتاب ومفيش حاجة مفتوحة أو مكتوبة = بيتحدّث لوحده، وإلا شريط «حدّث دلوقتي».
import { APP_VERSION } from './config.js';
import { undoToast } from './undo.js';
import { callNow } from './call.js';
const EVERY = 5 * 6e4, KEY = 'mahal_fresh'; let last = 0, told = '', on = false;
export const newer = (a, b) => { const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); return false; };
const busy = () => !!callNow() || !!document.querySelector('dialog[open]') || [...document.querySelectorAll('textarea, input:not([type=checkbox]):not([type=radio]):not([type=hidden])')].some(x => x.value !== x.defaultValue);
async function check(back) {
  if (document.hidden || Date.now() - last < 6e4) return; last = Date.now();
  let v = ''; try { v = /APP_VERSION = '([\d.]+)'/.exec(await (await fetch(new URL('./config.js', import.meta.url), { cache: 'no-cache' })).text())?.[1] || ''; } catch { return; }
  if (!v || !newer(v, APP_VERSION) || told === v) return;
  if (back && !busy() && sessionStorage.getItem(KEY) !== v) { sessionStorage.setItem(KEY, v); location.reload(); return; } // مرة واحدة لكل نسخة
  told = v; undoToast('🆕 نزل تحديث للمنصة', () => { location.reload(); return new Promise(() => {}); }, { secs: 6 * 3600, label: 'حدّث دلوقتي' });
}
export function watchFresh() { if (on) return; on = true; last = Date.now(); setInterval(() => check(false), EVERY); document.addEventListener('visibilitychange', () => { if (!document.hidden) check(true); }); }
