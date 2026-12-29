// تاب «النشر» في الوضع التجريبي: حسابات وهمية بالطريقين، والجدولة بتتمثّل بس.
const at = h => new Date(Date.now() + h * 36e5).toISOString(), local = iso => new Date(Date.parse(iso) + 3 * 36e5).toISOString().slice(0, 16).replace('T', ' ');
const AR = { youtube: 'يوتيوب', facebook: 'فيسبوك', instagram: 'إنستجرام', tiktok: 'تيك توك', snapchat: 'سناب' }, ST = { draft: 'مسودة', scheduled: 'متجدول', cancelled: 'ملغي', published: 'اتنشر', failed: 'فشل', check: 'راجعه بنفسك', waiting: 'مستني ينزل باليد', partial: 'نزل على شوية بس' };
const DIRECT = [['youtube', 'قناة المتجر'], ['facebook', 'صفحة المتجر'], ['instagram', '@demo.store']].map(([net, name]) => ({ key: net + '_demo', net, network: AR[net], name }));
const HAND = { key: 'hand_snapchat', net: 'snapchat', network: AR.snapchat, name: 'مسؤولة السوشيال', hand: true };
const T = (net, status, x = {}) => ({ net, network: AR[net], name: [...DIRECT, HAND].find(a => a.net === net)?.name || '', hand: net === 'snapchat', status, url: null, error: null, warn: null, ...x });
const posts = [
  { id: 'demopost0001', at: at(-2), when: local(at(5)), status: 'scheduled', title: 'إزاي تختار العود المناسب للمجلس', text: '', targets: [T('youtube', 'scheduled'), T('instagram', 'scheduled')] },
  { id: 'demopost0002', at: at(-30), when: local(at(-20)), status: 'partial', title: '', text: 'فتح علبة الهدايا الجديدة', targets: [T('facebook', 'published', { url: 'https://example.com/fb' }), T('instagram', 'failed', { error: 'إنستجرام رفض الملف: مقاس الفيديو مش مدعوم.' })] },
];
posts.unshift({ id: 'demopost0003', at: at(-1), when: local(at(-0.2)), status: 'waiting', title: 'كواليس تجهيز الطلبات', text: '', targets: [T('instagram', 'published', { url: 'https://example.com/ig' }), T('snapchat', 'waiting')] });
// سناب عن طريق OneUp لحد ما الربط المباشر يتفعّل
const up = { hasKey: true, lastSync: at(-1), lastError: null, categories: [{ id: '1', name: 'حسابات المتجر', paused: false, brandId: null, off: false, accounts: [{ id: '2', network: 'سناب', name: 'demo.store', brandId: 'ajdad', off: false }, { id: '9', network: 'سناب', name: 'second.store', brandId: null, off: false }] }] };
const upPost = { id: 'demooneup001', at: at(-3), when: local(at(20)), title: 'لحظة تبخير هادية', text: '', accounts: ['سناب demo.store'], byName: 'مدير المحتوى', errors: [], statusAr: ['متجدول'], canCancel: true };
const show = p => ({ kind: 'video', story: false, by: 'demo', byName: 'مدير المحتوى', mediaGone: false, ...p, statusAr: ST[p.status], targets: p.targets.map(t => ({ ...t, statusAr: ST[t.status] })) });
export function demoPublish(name, d) {
  if (name === 'oneup' && d.action === 'status') return structuredClone(up);
  if (name === 'oneup' && d.action === 'assign') { const a = up.categories[0].accounts.find(x => x.id === d.accountId); if (a) Object.assign(a, { brandId: d.brandId || null, off: !!d.off }); return { ok: true }; }
  if (name === 'oneup' && d.action === 'cancel') { upPost.canCancel = false; upPost.statusAr = ['اتلغى']; return { ok: true }; }
  if (name === 'oneup' && d.action === 'refresh') return { categories: 1, accounts: up.categories[0].accounts.length };
  if (name === 'oneup') return d.action === 'accounts' ? { canSchedule: true, accounts: [['1', 'تيك توك', '@demo.store'], ['2', 'سناب', 'demo.store'], ['3', 'يوتيوب', 'قناة المتجر']].map(([id, network, n]) => ({ id, network, name: n })) } : d.action === 'posts' ? { canSchedule: true, posts: [{ ...upPost }] } : { postIds: ['x'], errors: [] };
  if (d.action === 'accounts') return { canSchedule: true, accounts: [...DIRECT, HAND] };
  if (d.action === 'posts') return { canSchedule: true, posts: structuredClone(posts).map(show) };
  if (d.action === 'schedule') { const s = d.draft ? 'draft' : 'scheduled', id = 'demopost' + Date.now(); posts.unshift({ id, at: at(0), when: String(d.when).replace('T', ' '), status: s, title: d.title, text: d.text, targets: d.keys.map(k => T(k.replace('hand_', '').split('_')[0], s)) }); return { id }; }
  const p = posts.find(x => x.id === d.id), to = d.action === 'cancel' ? 'cancelled' : 'scheduled'; p.status = to; p.targets.forEach(t => { if (t.status !== 'published') { t.status = to; t.error = null; } }); return { ok: true };
}
