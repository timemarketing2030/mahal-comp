// السوشيال في الوضع التجريبي: أرقام وهمية ثابتة لكل منصة، والرد بيتمثّل بس.
const iso = (d, h = 17) => { const t = new Date(Date.now() - d * 864e5); t.setUTCHours(h, 0, 0, 0); return t.toISOString(); };
const BASE = { instagram: ['@demo.store', 18400, 5200, 3], facebook: ['صفحة المتجر', 9100, 1500, 5], tiktok: ['@demo.store', 26500, 11800, 4], youtube: ['قناة المتجر', 3200, 900, 9] };
const TEXT = ['إزاي تختار العود المناسب للمجلس', 'فتح علبة الهدايا الجديدة', 'الفرق بين الدهن والعطر', 'لحظة تبخير هادية', 'سؤال وجواب مع العملاء'];
function account(net, days) {
  const [name, followers, base, step] = BASE[net], posts = [];
  for (let i = 0, d = 1; d <= days; d += step, i++) { const kind = net === 'youtube' || net === 'tiktok' || i % 3 === 0 ? 'video' : i % 3 === 1 ? 'image' : 'carousel', views = Math.round(base * (kind === 'video' ? 1.9 : 0.8) * (0.6 + (i * 37 % 80) / 100) * (i === 2 ? 3 : 1)), likes = Math.round(views * .05), comments = i % 5 + 2, shares = Math.round(views * .006);
    posts.push({ id: net + i, net, kind, text: TEXT[i % 5], url: 'https://example.com/' + net + i, thumb: null, at: iso(d, 9 + i * 5 % 12), views, reach: null, likes, comments, shares, saves: null, engagement: likes + comments + shares }); }
  const S = k => posts.reduce((s, p) => s + p[k], 0), k = { instagram: .8, facebook: 1.6, tiktok: .7, youtube: 1.05 }[net], m = v => ({ cur: v, prev: Math.round(v * k) });
  return { key: net + '_demo', net, name, followers, metrics: { views: m(S('views')), engagement: m(S('engagement')), comments: m(S('comments')), posts: { cur: posts.length, prev: Math.round(posts.length * .9) }, newFollowers: m(Math.round(followers * .012 * days / 30)) }, posts, postsCut: 0 };
}
const C = [
  { key: 'instagram_demo', net: 'instagram', postId: 'p1', text: TEXT[0], url: 'https://example.com/p1', comments: [{ id: 'c1', user: 'سارة', text: 'بكام التوصيل لجدة؟', at: iso(0, 8), replied: false, canReply: true, replies: [] }, { id: 'c2', user: 'فهد', text: 'وصلني الطلب، ريحته فخمة 👏', at: iso(1), replied: true, canReply: true, replies: [{ mine: true, user: 'إحنا', text: 'نورتنا يا فهد 🌹', at: iso(1, 19) }] }] },
  { key: 'tiktok_demo', net: 'tiktok', postId: 'p2', text: TEXT[1], url: null, comments: [{ id: 'c3', user: 'نورة', text: 'متى يرجع متوفر؟', at: iso(1, 12), replied: false, canReply: true, replies: [] }] },
];
const MSG = { v1: [{ id: 'm1', mine: false, text: 'السلام عليكم، عندكم تغليف هدايا؟', at: iso(0, 7) }], v2: [{ id: 'm2', mine: false, text: 'وين وصل طلبي؟', at: iso(1, 10) }, { id: 'm3', mine: true, text: 'طلبك مع شركة الشحن ويوصلك بكرة إن شاء الله.', at: iso(1, 11) }] };
export function demoSocial(d, canReply) {
  if (d.action === 'stats') return { days: d.days, at: new Date().toISOString(), accounts: [...Object.keys(BASE).map(n => account(n, d.days)), { id: 'oneup_snapchat', net: 'snapchat', name: '@demo.store', via: 'oneup', public: true, url: 'https://example.com/snap', note: 'المتابعين والمشاهدات محتاجين باقة OneUp أعلى من Basic. الظاهر هنا اللي اتنشر من OneUp بس.', followers: null, metrics: { posts: { cur: 1, prev: null } }, posts: [{ id: 'sn1', net: 'snapchat', kind: 'video', text: TEXT[3], url: null, thumb: null, at: iso(2), views: null, reach: null, likes: null, comments: null, shares: null, saves: null, engagement: null }], postsCut: 0 }] };
  if (d.action === 'comments') return { canReply, accounts: Object.keys(BASE).map(n => ({ key: n + '_demo', net: n })), posts: structuredClone(C), errors: [] };
  if (d.action === 'replyComment') { const c = C.flatMap(p => p.comments).find(x => x.id === d.commentId); c.replied = true; c.replies.push({ mine: true, user: 'إحنا', text: d.text, at: new Date().toISOString() }); return { ok: true }; }
  if (d.action === 'conversations') return { canReply, next: null, items: d.key === 'instagram_demo' ? [['v1', 'هند', 1], ['v2', 'عبدالعزيز', 0]].map(([id, name, unread]) => { const l = MSG[id].at(-1); return { id, name, unread, last: l.text, mine: l.mine, at: l.at }; }) : [] };
  if (d.action === 'messages') return { items: structuredClone(MSG[d.id]) };
  if (d.action === 'sendMessage') { MSG[d.id].push({ id: 'x' + Date.now(), mine: true, text: d.text, at: new Date().toISOString() }); return { ok: true }; }
}
