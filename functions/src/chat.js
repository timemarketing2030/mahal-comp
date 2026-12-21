// الشات الداخلي: قنوات حسب الصلاحية + رسايل خاصة + جروبات. الكتابة كلها من السيرفر (chatSend) عشان يبعت push.
// المعرّفات:
//   all                 كل الفريق
//   b~<brand>           فريق البراند
//   bm~<brand>~<module> فريق قسم في البراند (+ مدير البراند والمديرين)
//   dm~<a>~<b>          رسايل خاصة بين اتنين (الإيميلين مترتبين)
//   g~<id>              جروب: أعضاؤه في members بتاع مستند الشات
const boss = m => !!(m?.isOwner || m?.isAdmin);

export function parseChatId(id) {
  const s = String(id || '');
  if (s === 'all') return { kind: 'channel', scope: 'all' };
  const p = s.split('~');
  if (p[0] === 'b' && p.length === 2 && p[1]) return { kind: 'channel', scope: 'brand', brandId: p[1] };
  if (p[0] === 'bm' && p.length === 3 && p[1] && p[2]) return { kind: 'channel', scope: 'module', brandId: p[1], module: p[2] };
  if (p[0] === 'dm' && p.length === 3 && p[1] && p[2] && p[1] < p[2]) return { kind: 'dm', members: [p[1], p[2]] };
  if (p[0] === 'g' && p.length === 2 && /^[\w-]{6,40}$/.test(p[1])) return { kind: 'group' };
  return null;
}

export const dmId = (a, b) => 'dm~' + [String(a).toLowerCase(), String(b).toLowerCase()].sort().join('~');

// مين يقدر يشوف/يكتب في الشات ده. chat = مستند الشات (للجروبات بس)
export function canChat(m, id, chat = null) {
  const c = parseChatId(id);
  if (!m || !c) return false;
  if (c.kind === 'dm') return c.members.includes(m.email);
  if (c.kind === 'group') return !!chat?.members?.includes(m.email);
  if (c.scope === 'all' || boss(m)) return true;
  const b = m.brands?.[c.brandId];
  if (!b) return false;
  if (c.scope === 'brand') return true;
  return !!(b.manager || b.modules?.[c.module]);
}

// المستلمين: كل اللي يقدر يشوف الشات، ماعدا الباعت واللي كاتم الشات
export function chatRecipients(members, id, chat, sender, muted = new Set()) {
  return members.filter(m => m.email && m.email !== sender && !muted.has(m.email) && canChat(m, id, chat)).map(m => m.email);
}

// «قائد» يقدر يعمل جروب: المالك، مدير النظام، مدير براند، أو مدير قسم
export const canMakeGroup = m => boss(m) || Object.values(m?.brands || {}).some(b => b?.manager || Object.values(b?.modules || {}).includes('manager'));

export const cleanText = t => String(t || '').replace(/\r/g, '').trim().slice(0, 4000);

// ستيكر = كود إيموجي متحرك من Noto (زي 1f602 أو 1f44d_1f3fb)
export const cleanSticker = s => (/^[0-9a-f]{4,6}(_[0-9a-f]{4,6}){0,4}$/.test(String(s || '')) ? String(s) : '');
