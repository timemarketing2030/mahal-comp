// الجلسة: مين فاتح المنصة دلوقتي، من إمتى، وقعد قد إيه فعليًا.
// كل دقيقة والشاشة ظاهرة والشخص بيتحرك (أو بيشتغل جوه قسم) = دقيقة نشاط. غاب أكتر من 30 دقيقة = جلسة جديدة.
// + جرس الإشعارات: عدد اللي ماتقريش، بيتحدث لحظيًا.
import { store, deviceName } from './store.js';
import { chime } from './sound.js';

const BEAT = 60e3, IDLE = 10 * 60e3, GAP = 30 * 60e3;
let sid = null, lastBeat = 0, lastMove = Date.now(), timer = null, method = 'google', unwatch = null;
const SID = 'mahal_sid';

const active = () => document.visibilityState === 'visible' && (Date.now() - lastMove < IDLE || document.hasFocus());
['pointerdown', 'keydown', 'scroll', 'touchstart', 'mousemove'].forEach(ev => addEventListener(ev, () => { lastMove = Date.now(); }, { passive: true, capture: true }));

async function open() {
  sid = await store.startSession({ device: deviceName(), method });
  sessionStorage.setItem(SID, JSON.stringify({ id: sid, at: Date.now() }));
  lastBeat = Date.now();
}

async function beat() {
  try {
    const now = Date.now();
    if (!active()) return; // قبل فتح جلسة جديدة: التاب المنسي في الخلفية كان بيسجّل دخول وهمي كل نص ساعة
    if (!sid || now - lastBeat > GAP) return open();
    await store.beatSession(sid, Math.round(Math.min(now - lastBeat, BEAT * 2) / 1000));
    lastBeat = now; sessionStorage.setItem(SID, JSON.stringify({ id: sid, at: now }));
  } catch (e) { console.warn('session', e.message); if (/not.found|NOT_FOUND/i.test(e.message)) sid = null; }
}

export async function startPresence(user) {
  method = sessionStorage.getItem('mahal_method') || 'google';
  const prev = JSON.parse(sessionStorage.getItem(SID) || 'null'); // تحديث الصفحة = نفس الجلسة
  if (prev && Date.now() - prev.at < GAP) { sid = prev.id; lastBeat = prev.at; } else await open().catch(e => console.warn('session', e.message));
  clearInterval(timer); timer = setInterval(beat, BEAT);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') beat(); });
}

export async function stopPresence() {
  clearInterval(timer); timer = null; unwatch?.(); unwatch = null;
  if (sid) await store.endSession(sid).catch(() => {});
  sid = null; sessionStorage.removeItem(SID); sessionStorage.removeItem('mahal_method');
}

// ── جرس الإشعارات ──
let notes = [], loaded = false;
const listeners = new Set();
export const notifications = () => notes;
export const notesLoaded = () => loaded;
export const unreadCount = () => notes.filter(n => !n.read).length;
export function onNotifications(cb) { listeners.add(cb); return () => listeners.delete(cb); }
export function watchNotifications(email) {
  unwatch?.();
  let first = true;
  unwatch = store.watchNotifications(email, list => {
    const fresh = first ? [] : list.filter(n => !n.read && !notes.some(o => o.id === n.id));
    notes = list; first = false; loaded = true;
    listeners.forEach(f => f(list, fresh));
    if (fresh.some(n => n.type !== 'chat')) chime('note'); // رسايل الشات ليها صوتها في core/chat.js
    const c = unreadCount();
    document.title = (c ? `(${c}) ` : '') + 'Mahal Comp';
    navigator.setAppBadge?.(c).catch?.(() => {});
  });
}
