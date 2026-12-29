// قسم «السوشيال»: داشبورد الأرقام، المنشورات، التعليقات، الرسائل، ومتابعة اليوم.
// البيانات من السيرفر (socialDash) من حسابات البراند المتربطة مباشرة. الربط من الإدارة ← «حسابات السوشيال».
import { h } from '../../core/ui.js';
import { n0, bars } from '../seo/parts.js';
import { render as todayTab } from '../inbox-today.js';
import * as M from './model.js';

const ui = { days: 30, tab: null, metric: 'views', net: '', sort: 'at', only: true, acc: '' };
const TABS = [['dash', '📊 الداشبورد'], ['posts', '🖼️ المنشورات'], ['comments', '💬 التعليقات'], ['msgs', '✉️ الرسائل'], ['today', '✅ متابعة اليوم']];
const when = iso => iso ? new Date(iso).toLocaleString('ar-EG-u-nu-latn', { ...(Date.now() - new Date(iso) > 300 * 864e5 ? { year: 'numeric' } : {}), day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Riyadh' }) : '';
const P = (cls, ...t) => h('p', { class: cls }, ...t);
const short = v => v == null ? '—' : v >= 1e6 ? (v / 1e6).toFixed(1) + 'M' : v >= 1e4 ? (v / 1e3).toFixed(1) + 'K' : n0(v);
const pct = v => v == null ? '—' : v.toFixed(1) + '%';
const delta = c => c == null ? null : c === 0 ? h('small', { class: 'muted' }, ' ثابت') : h('small', { class: c > 0 ? 'pos' : 'neg' }, ` ${c > 0 ? '▲' : '▼'} ${Math.abs(c)}%`);
const net = n => `${M.netIcon(n)} ${M.netName(n)}`;

export async function render(ctx) {
  const want = sessionStorage.getItem('mahal_tab'); // جاي من «صفحتي»
  if (want?.startsWith('inbox:')) { sessionStorage.removeItem('mahal_tab'); ui.tab = want.slice(6); }
  ui.net = ''; ui.acc = '';
  const tabs = h('div', { class: 'tabs' }), body = h('div', {}), VIEWS = { dash, posts, comments, msgs, today: todayTab };
  let run = 0;
  const go = async t => {
    const me = ++run; ui.tab = t;
    tabs.replaceChildren(...TABS.map(([k, l]) => h('button', { class: k === t ? 'on' : '', onclick: () => go(k) }, l)));
    body.replaceChildren(P('muted', 'بيحمّل…'));
    let el; try { el = await VIEWS[t](ctx, go); } catch (e) { el = h('div', { class: 'card' }, P('err', '⚠️ ' + e.message), h('button', { class: 'btn', onclick: () => go(t) }, '🔄 جرّب تاني')); }
    if (me === run) body.replaceChildren(el);
  };
  await go(VIEWS[ui.tab] ? ui.tab : ctx.role === 'agent' ? 'today' : 'dash');
  return h('div', { class: 'seo soc' }, tabs, body);
}

// كاش قصير عشان التنقل بين التابات مايعيدش التحميل
const cache = new Map();
function stats({ store, brand }, fresh) {
  const k = `${brand.id}|${ui.days}`, hit = cache.get(k);
  if (hit && !fresh && Date.now() - hit.at < 10 * 6e4) return hit.p;
  const p = store.call('socialDash', { action: 'stats', brandId: brand.id, days: ui.days, fresh: !!fresh });
  cache.set(k, { at: Date.now(), p }); p.catch(() => cache.delete(k)); return p;
}
const notLinked = ({ member }) => h('div', { class: 'card' }, h('h4', {}, 'لسه مفيش حسابات متربطة بالبراند ده'),
  P('', 'أول ما تتربط، الأرقام والمنشورات والتعليقات هتظهر هنا لوحدها.'),
  P('muted small', member.isAdmin ? ['الربط من ', h('a', { href: '#/all/admin' }, 'الإدارة'), ' ← «حسابات السوشيال»: اربط المنصة بضغطة واختار البراند جنب كل حساب.'] : 'الربط عند مدير النظام. لحد ما يخلص، رد من لينكات «✅ متابعة اليوم».'));

function bar(redraw, at) {
  return h('div', { class: 'chips seo-bar' }, [7, 30, 90].map(d => h('button', { class: ui.days === d ? 'on' : '', onclick: () => { ui.days = d; redraw(); } }, `آخر ${d} يوم`)),
    h('button', { onclick: () => redraw(true) }, '🔄 حدّث'), at ? h('small', { class: 'muted' }, `آخر سحب ${when(at)}`) : null);
}
// صفحة بتتحمّل وتتعاد لوحدها لما الفترة تتغير
function page(load) {
  const box = h('div', {}); let run = 0;
  const draw = async fresh => { const me = ++run; box.replaceChildren(P('muted', 'بيجيب الأرقام من المنصات…'));
    let el; try { el = await load(draw, fresh === true); } catch (e) { el = [bar(draw), P('err', '⚠️ ' + e.message)]; }
    if (me === run) box.replaceChildren(...[el].flat(9).filter(Boolean)); };
  draw(); return box;
}
const problems = (ctx, list) => list.filter(a => a.error || a.warn).map(a => P('small err', `⚠️ ${net(a.net)} (${a.name}): ${a.error || a.warn}`));

// ─────────── الداشبورد ───────────
const METRICS = { views: ['المشاهدات', a => a.metrics?.views?.cur, short], engagement: ['التفاعل', a => a.metrics?.engagement?.cur, short], rate: ['نسبة التفاعل', a => M.rate(a), pct], followers: ['المتابعين', a => a.followers, short], newFollowers: ['متابعين جداد', a => a.metrics?.newFollowers?.cur, short], posts: ['المنشورات', a => a.metrics?.posts?.cur, n0] };
function dash(ctx, go) {
  return page(async (draw, fresh) => {
    const r = await stats(ctx, fresh), list = r.accounts;
    if (!list.length) return notLinked(ctx);
    const target = +ctx.brand.modules?.inbox?.postsPerWeek || M.POSTS_PER_WEEK, T = M.totals(list), sug = M.suggestions(list, r.days, { target });
    const kpi = (l, v, d, note) => h('div', { class: 'kpi' }, h('b', {}, v, d), h('span', {}, l), note ? h('small', { class: 'muted' }, note) : null);
    const top = list.flatMap(a => a.posts).filter(p => p.views != null || p.reach != null).sort((a, b) => (b.views ?? b.reach) - (a.views ?? a.reach)).slice(0, 3);
    return [bar(draw, r.at), problems(ctx, list),
      h('div', { class: 'kpis' }, kpi('إجمالي المتابعين', short(T.followers), null, `${list.length} حساب`), kpi('المشاهدات', short(T.views.cur), delta(T.views.change)), kpi('التفاعل', short(T.engagement.cur), delta(T.engagement.change), 'إعجاب وتعليق ومشاركة وحفظ'),
        kpi('متابعين جداد', short(T.newFollowers.cur), delta(T.newFollowers.change)), kpi('منشورات', short(T.posts.cur), delta(T.posts.change))),
      compare(list), list.filter(a => a.via && a.note).map(a => P('muted small', `${net(a.net)}: ${a.note}`)), days(list),
      h('div', { class: 'card' }, h('h4', {}, '💡 اقتراحات من الأرقام'), sug.length ? h('ol', { class: 'seo-acts' }, sug.map(s => h('li', {}, `${s.icon} ${s.text} `, s.url ? h('a', { href: s.url, target: '_blank', rel: 'noopener' }, 'افتحه ↗') : null, h('small', { class: 'muted', style: 'display:block' }, s.why)))) : P('muted', 'لسه مفيش أرقام كفاية نطلّع منها اقتراح.')),
      h('h3', {}, '🏅 تقييم المنصات'), h('div', { class: 'grid' }, list.map(a => scoreCard(a, r.days, target))),
      top.length ? [h('h3', {}, '🔥 أعلى المنشورات'), h('div', { class: 'soc-posts' }, top.map(postCard)), h('button', { class: 'btn', onclick: () => go('posts') }, 'كل المنشورات')] : null];
  });
}
// مقارنة المنصات برقم واحد في المرة
function compare(list) {
  const box = h('div', { class: 'card' });
  const draw = () => { const [label, get, fmt] = METRICS[ui.metric], rows = list.map(a => ({ a, v: get(a) })).sort((x, y) => (y.v ?? -1) - (x.v ?? -1)), max = Math.max(...rows.map(r => r.v || 0), 0);
    box.replaceChildren(h('h4', {}, 'مقارنة المنصات'), h('div', { class: 'chips' }, Object.entries(METRICS).map(([k, [l]]) => h('button', { class: ui.metric === k ? 'on' : '', onclick: () => { ui.metric = k; draw(); } }, l))),
      h('div', { class: 'soc-cmp', role: 'img', 'aria-label': `${label}: ${rows.map(r => `${M.netName(r.a.net)} ${fmt(r.v)}`).join('، ')}` }, rows.map(({ a, v }) => [h('span', {}, net(a.net)), h('div', { class: 'soc-track' }, v > 0 && max ? h('i', { style: `width:${Math.max(1, v / max * 100)}%` }) : null), h('b', {}, v == null ? 'مش متاح' : fmt(v))]))); };
  draw(); return box;
}
// منشورات كل يوم (الأسبوع لو 90 يوم)
function days(list) {
  const step = ui.days > 30 ? 7 : 1, n = Math.ceil(ui.days / step), end = Date.parse(new Date().toISOString().slice(0, 10)), all = list.flatMap(a => a.posts);
  if (!all.length) return null;
  return bars(step > 1 ? 'المنشورات أسبوع بأسبوع' : 'المنشورات يوم بيوم', Array.from({ length: n }, (_, i) => { const to = end - (n - 1 - i) * step * 864e5, from = to - step * 864e5; return { k: new Date(from).toISOString().slice(0, 10), v: all.filter(p => { const t = Date.parse(p.at); return t >= from && t < to; }).length }; }), 'منشور');
}
function scoreCard(a, d, target) {
  const s = M.score(a, d, target), g = s.grade && M.GRADES[s.grade], m = a.metrics || {};
  return h('div', { class: 'card' }, h('div', { class: 'soc-head' }, h('b', {}, net(a.net)), g ? h('span', { class: 'pill ' + g[1] }, `${s.value}/100 · ${g[0]}`) : h('span', { class: 'pill' }, 'مفيش أرقام كفاية')),
    P('muted small', a.name, a.note ? ' · ' + a.note : a.public ? ' · من البروفايل العام بس' : '', a.url ? [' · ', h('a', { href: a.url, target: '_blank', rel: 'noopener' }, 'افتح الحساب ↗')] : null),
    P('small', `${short(a.followers)} متابع`, m.views?.cur != null ? ` · ${short(m.views.cur)} مشاهدة${m.views.fromPosts ? ' (لمنشورات الفترة)' : ''}` : '', M.rate(a) != null ? ` · تفاعل ${pct(M.rate(a))}` : ''),
    s.parts.map(p => h('div', { class: 'soc-part' }, h('span', {}, p.label), h('div', { class: 'soc-track' }, h('i', { style: `width:${Math.round(p.v * 100)}%` })), h('small', { class: 'muted' }, p.why))));
}

// ─────────── المنشورات ───────────
function postCard(p) {
  const img = p.thumb ? h('img', { src: p.thumb, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer' }) : null; img?.addEventListener('error', () => img.remove(), { once: true });
  const st = [['👁️', p.views ?? p.reach], ['❤️', p.likes], ['💬', p.comments], ['↗️', p.shares], ['🔖', p.saves]].filter(([, v]) => v != null), r = M.postRate(p);
  return h('article', { class: 'card soc-post' }, h('div', { class: 'soc-thumb' }, M.netIcon(p.net), img),
    h('div', { class: 'soc-pb' }, P('muted small', `${net(p.net)} · ${M.KINDS[p.kind] || ''} · ${when(p.at)}`), P('soc-txt', p.text || 'من غير نص'),
      P('small soc-st', st.map(([i, v]) => h('span', {}, `${i} ${short(v)}`))), P('small', r != null ? h('span', { class: 'muted' }, `تفاعل ${pct(r)} `) : null, p.url ? h('a', { href: p.url, target: '_blank', rel: 'noopener' }, 'افتح المنشور ↗') : null)));
}
const SORTS = { at: ['الأحدث', p => Date.parse(p.at) || 0], views: ['الأعلى مشاهدة', p => p.views ?? p.reach ?? -1], engagement: ['الأعلى تفاعل', p => p.engagement ?? -1], rate: ['أعلى نسبة تفاعل', p => M.postRate(p) ?? -1] };
function posts(ctx) {
  return page(async (draw, fresh) => {
    const r = await stats(ctx, fresh); if (!r.accounts.length) return notLinked(ctx);
    const all = r.accounts.flatMap(a => a.posts), via = r.accounts.filter(a => a.via), nets = [...new Set([...all, ...via].map(p => p.net))], grid = h('div', {}); let shown = 24;
    if (!nets.includes(ui.net)) ui.net = '';
    const chip = (on, l, f) => h('button', { class: on ? 'on' : '', onclick: () => { f(); shown = 24; paint(); } }, l);
    const paint = () => { const xs = all.filter(p => !ui.net || p.net === ui.net).sort((a, b) => SORTS[ui.sort][1](b) - SORTS[ui.sort][1](a));
      grid.replaceChildren(...[h('div', { class: 'chips' }, chip(!ui.net, `الكل (${all.length})`, () => { ui.net = ''; }), nets.map(n => chip(ui.net === n, `${net(n)} (${all.filter(p => p.net === n).length})`, () => { ui.net = n; }))),
        h('div', { class: 'chips', style: 'margin-top:8px' }, Object.entries(SORTS).map(([k, [l]]) => chip(ui.sort === k, l, () => { ui.sort = k; }))),
        via.filter(a => a.net === ui.net).map(a => P('muted small', a.name, a.note ? ' · ' + a.note : '', a.url ? [' ', h('a', { href: a.url, target: '_blank', rel: 'noopener' }, 'افتح الحساب ↗')] : null)),
        xs.length ? h('div', { class: 'soc-posts' }, xs.slice(0, shown).map(postCard)) : P('muted', 'مفيش منشورات في الفترة دي.'),
        xs.length > shown ? h('button', { class: 'btn', onclick: () => { shown += 24; paint(); } }, `اعرض كمان (${xs.length - shown})`) : null].flat().filter(Boolean)); };
    paint();
    return [bar(draw, r.at), problems(ctx, r.accounts), r.accounts.filter(a => a.postsCut).map(a => P('muted small', `${net(a.net)}: ظاهر أحدث 80 منشور، وفيه ${a.postsCut} أقدم في الفترة.`)), grid];
  });
}

// ─────────── الرد (تعليق أو رسالة) ───────────
// بعد الإرسال الزرار مايرجعش يبعت نفس النص تاني، ولو الرد وقع النص بيفضل مكتوب
let boxes = 0;
const EMOJIS = '🤍 ❤️ 💛 💚 🌹 🌸 🌿 🌷 ✨ 🌟 🎁 🎉 😊 🥰 😍 😇 🤗 😄 🙂 😅 🙏 🤝 👍 👏 👌 💪 🙌 👋 🤲 💐 🔥 💯 ✅ ⭐ 📦 🚚 🛒 📩 📞 📍 ⏰ 👇'.split(' ');
function replyBox(send, done, viewAs) {
  if (viewAs) return P('muted small', 'الرد مقفول في «شوف بعينه».');
  const t = h('textarea', { rows: 2, maxlength: 1000, placeholder: 'اكتب الرد…', 'aria-label': 'الرد' }), msg = h('small', { class: 'err' });
  const b = h('button', { class: 'btn primary', onclick: async () => { const text = t.value.trim(); if (!text || b.disabled) return;
    b.disabled = true; b.textContent = 'بيبعت…'; msg.textContent = '';
    try { await send(text); await done(text); } catch (e) { msg.textContent = '⚠️ ' + e.message; b.disabled = false; b.textContent = 'ابعت الرد'; } } }, 'ابعت الرد');
  // الإيموجي بيدخل مكان المؤشر، واللوحة بتفضل مفتوحة لو عايز أكتر من واحد
  const put = x => { if (t.value.length + x.length > t.maxLength) return; t.setRangeText(x, t.selectionStart, t.selectionEnd, 'end'); };
  const panel = h('div', { class: 'soc-emo', id: 'soc-emo-' + (++boxes), hidden: true }, EMOJIS.map(x => h('button', { type: 'button', 'aria-label': 'ضيف ' + x, onclick: () => put(x) }, x)));
  const e = h('button', { class: 'btn', type: 'button', 'aria-expanded': 'false', 'aria-controls': panel.id, onclick: () => { panel.hidden = !panel.hidden; e.setAttribute('aria-expanded', String(!panel.hidden)); } }, '😊 إيموجي');
  return h('div', { class: 'soc-reply' }, t, h('div', {}, b, ' ', e, ' ', msg), panel);
}
const bubble = (m, who) => h('div', { class: 'soc-msg' + (m.mine ? ' me' : '') }, who ? h('b', {}, who) : null, h('div', {}, m.text), h('small', { class: 'muted' }, when(m.at)));

// ─────────── التعليقات ───────────
async function comments(ctx, go) {
  const { store, brand } = ctx, r = await store.call('socialDash', { action: 'comments', brandId: brand.id });
  if (!r.accounts.length) return notLinked(ctx);
  const box = h('div', {}), nets = [...new Set(r.posts.map(p => p.net))];
  const one = (p, c) => { const el = h('div', { class: 'soc-cm' }, bubble(c, c.user), c.replies.map(x => bubble(x, x.mine ? 'إحنا' : x.user)));
    if (c.replied) el.append(h('span', { class: 'pill green' }, '✓ اتردّ عليه'));
    if (r.canReply && c.canReply) { const b = h('button', { class: 'btn', onclick: () => b.replaceWith(replyBox(text => store.call('socialDash', { action: 'replyComment', brandId: brand.id, key: p.key, postId: p.postId, commentId: c.id, text }),
      text => { c.replies.push({ mine: true, user: 'إحنا', text, at: new Date().toISOString() }); c.replied = true; paint(); }, ctx.viewAs)) }, c.replied ? 'رد تاني' : '↩️ رد'); el.append(' ', b); }
    return el; };
  // سناب مابيسمحش بقراية التعليقات أو الرد من بره تطبيقه
  const snapNote = brand.modules?.inbox?.snapUser ? P('muted small', '👻 تعليقات سناب بتتقري وبيترد عليها من تطبيق سناب نفسه. لينكه في ', h('button', { class: 'btn', onclick: () => go('today') }, '✅ متابعة اليوم')) : null;
  const paint = () => { const left = M.waiting(r.posts), xs = r.posts.filter(p => !ui.net || p.net === ui.net).map(p => ({ p, cs: p.comments.filter(c => !ui.only || !c.replied) })).filter(x => x.cs.length);
    const chip = (on, l, f) => h('button', { class: on ? 'on' : '', onclick: () => { f(); paint(); } }, l);
    box.replaceChildren(...[P('', h('b', {}, left ? `${left} تعليق مستني رد` : 'كل التعليقات الظاهرة اتردّ عليها 👌'), h('small', { class: 'muted' }, ' من أحدث المنشورات')),
      r.errors.map(e => P('small err', '⚠️ ' + e)),
      h('div', { class: 'chips' }, chip(ui.only, 'مستني رد', () => { ui.only = true; }), chip(!ui.only, 'الكل', () => { ui.only = false; }), nets.length > 1 ? [chip(!ui.net, 'كل المنصات', () => { ui.net = ''; }), nets.map(n => chip(ui.net === n, net(n), () => { ui.net = n; }))] : null, h('button', { onclick: () => go('comments') }, '🔄 حدّث')),
      xs.map(({ p, cs }) => h('div', { class: 'card' }, P('muted small', net(p.net), ' · ', p.url ? h('a', { href: p.url, target: '_blank', rel: 'noopener' }, p.text || 'المنشور') : p.text || 'المنشور'), cs.map(c => one(p, c)))),
      xs.length ? null : P('muted', 'مفيش تعليقات هنا.'), snapNote].flat(9).filter(Boolean)); };
  if (!nets.includes(ui.net)) ui.net = '';
  paint(); return box;
}

// ─────────── الرسائل (فيسبوك وإنستجرام) ───────────
async function msgs(ctx, go) {
  const { store, brand } = ctx, r = await stats(ctx), accs = r.accounts.filter(a => a.key && ['facebook', 'instagram'].includes(a.net));
  const others = P('muted small', 'رسائل تيك توك وسناب بتتفتح من ', h('button', { class: 'btn', onclick: () => go('today') }, '✅ متابعة اليوم'), ' لأن منصاتهم مش بتسمح بقرايتها هنا.');
  if (!accs.length) return h('div', {}, r.accounts.some(a => a.key) ? h('div', { class: 'card' }, P('', 'فيسبوك وإنستجرام لسه مش متربطين بالبراند ده.')) : notLinked(ctx), others);
  if (!accs.some(a => a.key === ui.acc)) ui.acc = accs[0].key;
  const call = (action, x) => store.call('socialDash', { action, brandId: brand.id, key: ui.acc, ...x });
  const list = h('div', { class: 'soc-list' }), view = h('div', { class: 'soc-view' }, P('muted', 'اختار محادثة.')), wrap = h('div', { class: 'soc-inbox' }, list, view), tabs = h('div', { class: 'chips' });
  let canReply = false, sel = 0;
  const open = async c => { const me = ++sel; wrap.classList.add('open'); view.replaceChildren(P('muted', 'بيفتح المحادثة…'));
    const head = h('div', { class: 'soc-head' }, h('b', {}, c.name), h('button', { class: 'btn soc-back', onclick: () => wrap.classList.remove('open') }, 'رجوع للقايمة'));
    try { const { items } = await call('messages', { id: c.id }); if (me !== sel) return;
      const log = h('div', { class: 'soc-log' }, items.map(m => bubble(m)));
      view.replaceChildren(head, log, canReply ? replyBox(text => call('sendMessage', { id: c.id, text }), () => { if (me === sel) return open(c); }, ctx.viewAs) : ''); log.scrollTop = log.scrollHeight; }
    catch (e) { if (me === sel) view.replaceChildren(head, P('err', '⚠️ ' + e.message)); } };
  const load = async after => { const acc = ui.acc; if (!after) list.replaceChildren(P('muted', 'بيحمّل…'));
    try { const x = await call('conversations', { after }); if (acc !== ui.acc) return; canReply = x.canReply; if (!after) list.replaceChildren();
      list.append(...x.items.map(c => h('button', { class: 'soc-conv' + (c.unread ? ' unread' : ''), onclick: () => open(c) }, h('b', {}, c.name, c.unread ? h('span', { class: 'pill red' }, String(c.unread)) : null), h('span', {}, (c.mine ? 'إحنا: ' : '') + c.last), h('small', { class: 'muted' }, when(c.at)))));
      if (!list.children.length) list.append(...(accs.find(a => a.key === acc)?.net === 'instagram'
        ? [P('muted', 'إنستجرام مابعتش ولا محادثة.'), P('muted small', 'لو فيه رسائل فعلًا، افتح تطبيق إنستجرام بحساب البراند ← الإعدادات ← الرسائل والردود على القصص ← التحكم في الرسائل ← الأدوات المرتبطة، وفعّل «السماح بالوصول إلى الرسائل». لو مفعّل، يبقى مستنيين موافقة ميتا على التطبيق.'), P('small', h('a', { href: 'https://business.facebook.com/latest/inbox/all', target: '_blank', rel: 'noopener' }, 'افتح صندوق ميتا ↗'))]
        : [P('muted', 'مفيش محادثات ظاهرة.')]));
      if (x.next) { const b = h('button', { class: 'btn', onclick: () => { b.remove(); load(x.next); } }, 'محادثات أقدم'); list.append(b); } }
    catch (e) { if (acc === ui.acc) list.replaceChildren(P('err', '⚠️ ' + e.message), P('small', h('a', { href: 'https://business.facebook.com/latest/inbox/all', target: '_blank', rel: 'noopener' }, 'افتح صندوق ميتا ↗'))); } };
  const pick = () => { sel++; tabs.replaceChildren(...accs.map(a => h('button', { class: a.key === ui.acc ? 'on' : '', onclick: () => { ui.acc = a.key; wrap.classList.remove('open'); view.replaceChildren(P('muted', 'اختار محادثة.')); pick(); } }, `${net(a.net)} ${a.name}`))); load(); };
  pick(); return h('div', {}, tabs, wrap, others);
}
