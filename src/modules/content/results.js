// تاب «نتائج المنشورات»: أنهي محتوى نجح. الأرقام بتتسحب لوحدها كل يوم من حسابات السوشيال المتربطة، والمنشور بيتربط بقطعته لوحده.
// الربط الغلط أو الناقص بيتظبط من هنا بضغطة (دالة studio: resultsLink).
import { h, empty } from '../../core/ui.js';
import { uiError } from '../../core/dialog.js';
import { undoToast } from '../../core/undo.js';
import { remoteDb } from '../../core/remote.js';
import { piecesFrom, studioApi } from './mine.js';
import { netName, netIcon, KINDS } from '../social/model.js';
import * as M from './results-model.js';

const HOW = { manual: 'ربط يدوي', sched: 'اتجدول من المنصة', link: 'من لينك المنشور', text: 'من تطابق النص' };
const short = v => v == null ? '—' : v >= 1e6 ? (v / 1e6).toFixed(1) + 'M' : v >= 1e4 ? (v / 1e3).toFixed(1) + 'K' : new Intl.NumberFormat('en-US').format(Math.round(v));
const day = iso => iso ? new Date(iso).toLocaleDateString('ar-EG-u-nu-latn', { day: 'numeric', month: 'short', timeZone: 'Asia/Riyadh' }) : '';
const when = iso => new Date(iso).toLocaleString('ar-EG-u-nu-latn', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Riyadh' });
const first = s => String(s || '').split('\n')[0].slice(0, 110);
const nameOf = p => first(p?.final_idea || p?.summary || p?.id);
const DIMS = { kind: ['نوع المنشور', p => KINDS[p.kind]], type: ['نوع القطعة', p => p.idea?.content_type], product: ['المنتج', p => p.idea?.product], by: ['صاحب الفكرة', p => p.idea ? (p.idea.created_by_email === 'platform' ? 'المنصة' : p.idea.created_by_name) : null], net: ['المنصة', p => netName(p.net)] };
const ui = { days: 90, dim: 'kind', sort: 'ratio' };

export async function render(ctx) {
  const { store, brand } = ctx, R = await remoteDb(store, 'studio', brand, ctx.member?.email), api = studioApi(ctx, R), can = !ctx.viewAs && ctx.role !== 'viewer';
  const root = h('div', { class: 'seo soc res' });
  let pieces = [], results = [], meta = null, more = 12, moreP = 12;
  const load = async () => { const [rows, res, m] = await Promise.all([R.list('rows', R.F.where('s', '==', 'الأفكار')), R.list('results'), R.one('meta', 'postResults')]); pieces = piecesFrom(rows); results = res; meta = m; };
  const reload = async () => { await load(); draw(); };
  const chip = (on, label, f) => h('button', { type: 'button', class: on ? 'on' : '', 'aria-pressed': String(on), onclick: () => { f(); more = moreP = 12; draw(); } }, label);
  const pill = r => { const l = M.levelOf(r); return l ? h('span', { class: 'pill ' + M.LEVELS[l][1] }, `${M.LEVELS[l][0]} · ${M.times(r)}`) : null; };
  const nums = p => [['👁️', M.seen(p)], ['❤️', p.likes], ['💬', p.comments], ['↗️', p.shares], ['🔖', p.saves]].filter(([, v]) => v != null).map(([i, v]) => h('span', {}, `${i} ${short(v)}`));
  const link = async (p, piece, undoTo, text) => { try { await api('resultsLink', { key: `${p.net}:${p.id}`, piece }); await reload(); undoToast(text, async () => { await api('resultsLink', { key: `${p.net}:${p.id}`, piece: undoTo }); await reload(); }); } catch (e) { uiError(e.message); } };
  const early = p => Date.now() - Date.parse(p.at) < 7 * 864e5;

  // سطر منشور واحد جوه القطعة
  const line = p => h('div', { class: 'res-line' }, h('div', { class: 'soc-st' }, h('b', {}, `${netIcon(p.net)} ${netName(p.net)}`), nums(p), M.engRate(p) != null ? h('span', { class: 'muted' }, `تفاعل ${M.engRate(p).toFixed(1)}%`) : null),
    h('div', { class: 'small muted' }, `${day(p.at)} · ${p.ratio != null ? M.times(p.ratio) : early(p) ? 'بنحكم عليه بعد أسبوع من نزوله' : 'لسه مفيش منشورات كفاية نقارن بيها'} · ${HOW[p.how] || ''} `,
      p.url ? h('a', { href: p.url, target: '_blank', rel: 'noopener' }, 'افتحه ↗') : null, can ? h('button', { type: 'button', class: 'res-un', onclick: e => { e.target.disabled = true; link(p, 'none', p.piece, 'المنشور اتفصل عن القطعة'); } }, 'مش تبع القطعة دي') : null));
  const pieceCard = x => h('article', { class: 'card res-piece' }, h('div', { class: 'soc-head' }, h('b', {}, nameOf(x.idea) || x.id), pill(x.ratio)),
    h('p', { class: 'small muted' }, [x.id, x.idea?.content_type, x.idea?.product, x.idea?.created_by_name && x.idea.created_by_email !== 'platform' ? 'فكرة ' + x.idea.created_by_name : '', x.views != null ? `إجمالي ${short(x.views)} مشاهدة` : ''].filter(Boolean).join(' · ')), x.posts.map(line));
  // منشور من غير قطعة: زرار «اربطه» بيفتح قايمة القطع الأقرب لميعاده
  const loose = p => { const box = h('div', {}), btn = h('button', { type: 'button', class: 'soc-b', onclick: () => { const l = M.candidates(pieces, p.at);
    if (!l.length) return box.replaceChildren(h('small', { class: 'muted' }, 'مفيش قطع جاهزة أو منشورة في الاستوديو تتربط بيه.'));
    const s = h('select', { 'aria-label': 'القطعة', onchange: () => { if (s.value) { s.disabled = true; link(p, s.value, null, 'اتربط بالقطعة'); } } }, h('option', { value: '' }, 'اختار القطعة…'), l.map(i => h('option', { value: i.id }, `${nameOf(i).slice(0, 70)} (${i.id})`)));
    btn.replaceWith(s); s.focus(); } }, '🔗 اربطه بقطعة'); box.append(btn);
    return h('li', { class: 'res-loose' }, h('div', { class: 'soc-head' }, h('b', { class: 'res-txt' }, `${netIcon(p.net)} ${first(p.text) || 'من غير نص'}`), pill(p.ratio)),
      h('div', { class: 'soc-st small' }, nums(p), h('span', { class: 'muted' }, `${KINDS[p.kind] || ''} · ${day(p.at)}`), p.url ? h('a', { href: p.url, target: '_blank', rel: 'noopener' }, 'افتحه ↗') : null), can ? box : null); };

  const refresh = async b => { b.disabled = true; b.textContent = 'بيسحب من المنصات…'; try { const r = await api('resultsSync', {}); await reload(); if (r?.fresh) note('الأرقام لسه متحدّثة من أقل من 10 دقايق.'); } catch (e) { uiError(e.message); b.disabled = false; b.textContent = '🔄 حدّث'; } };
  const note = m => { const t = h('div', { class: 'ff-toast' }, m); document.body.append(t); setTimeout(() => t.remove(), 4000); };
  const more$ = (n, shown, f) => n > shown ? h('button', { type: 'button', class: 'btn', onclick: f }, `اعرض كمان (${n - shown})`) : null;

  function draw() {
    const all = M.flatten(results, meta?.other, pieces), posts = M.inDays(all, ui.days), P = M.byPiece(posts), other = posts.filter(p => !p.piece), hot = posts.filter(p => M.levelOf(p.ratio) === 'hot').length, vs = posts.map(M.seen).filter(v => v != null);
    const bar = h('div', { class: 'chips seo-bar' }, [30, 90, 0].map(d => chip(ui.days === d, d ? `آخر ${d} يوم` : 'الكل', () => { ui.days = d; })), can ? h('button', { type: 'button', onclick: e => refresh(e.currentTarget) }, '🔄 حدّث') : null, meta?.at ? h('small', { class: 'muted' }, `آخر سحب ${when(meta.at)}`) : null);
    const errs = (meta?.errors || []).map(e => h('p', { class: 'small err' }, '⚠️ ' + e));
    if (!all.length) return root.replaceChildren(bar, ...errs, h('div', { class: 'card' }, empty(meta?.accounts === 0 ? 'مفيش حسابات سوشيال متربطة بالبراند ده. مدير النظام يربطها من الإدارة ← حسابات السوشيال، والنتايج هتظهر هنا لوحدها.'
      : meta?.at ? 'لسه مفيش منشورات في آخر 90 يوم على الحسابات المتربطة.' : 'الأرقام بتتسحب لوحدها كل يوم الصبح. دوس «حدّث» عشان تسحبها دلوقتي.')));
    const dims = Object.entries(DIMS).filter(([, [, f]]) => posts.some(p => f(p) && p.ratio != null)); if (!dims.some(([k]) => k === ui.dim)) ui.dim = dims[0]?.[0] || 'kind';
    const G = M.groups(posts, DIMS[ui.dim][1]).slice(0, 10), max = Math.max(1, ...G.map(g => g.ratio));
    const sorted = P.sort(ui.sort === 'at' ? (a, b) => String(b.at).localeCompare(String(a.at)) : (a, b) => (b.ratio ?? -1) - (a.ratio ?? -1) || String(b.at).localeCompare(String(a.at)));
    const loosed = other.slice().sort((a, b) => (b.ratio ?? -1) - (a.ratio ?? -1) || String(b.at).localeCompare(String(a.at))), kpi = (v, l, n) => h('div', { class: 'kpi' }, h('b', {}, v), h('span', {}, l), n ? h('small', { class: 'muted' }, n) : null);
    root.replaceChildren(...[bar, errs,
      h('div', { class: 'kpis' }, kpi(short(posts.length), 'منشور', `${posts.length - other.length} مربوطين بقطع`), kpi(vs.length ? short(vs.reduce((a, b) => a + b, 0)) : '—', 'مشاهدة'), kpi(short(hot), 'منشور نجح', 'مرة ونص المعتاد أو أكتر')),
      h('div', { class: 'card' }, h('h4', {}, '🏆 أنهي محتوى نجح'), dims.length ? [h('div', { class: 'chips' }, dims.map(([k, [l]]) => chip(ui.dim === k, l, () => { ui.dim = k; }))),
        h('div', { class: 'res-groups' }, G.map(g => h('div', { class: 'res-g' }, h('div', { class: 'soc-head' }, h('b', {}, g.k), h('span', {}, M.times(g.ratio))), h('div', { class: 'soc-track' }, h('i', { style: `width:${Math.max(2, g.ratio / max * 100)}%` })),
          h('small', { class: 'muted' }, `${g.n} منشور${g.hot ? ` · ${g.hot} نجح` : ''}${g.eng != null ? ` · تفاعل ${g.eng.toFixed(1)}%` : ''}${g.n < 2 ? ' · منشور واحد مش كفاية نحكم' : ''}`)))),
        h('p', { class: 'small muted' }, '«المعتاد» = المشاهدات اللي منشورات نفس الحساب بتجيبها في العادة (من اللي عدّى عليها أسبوع). يعني منشور إنستجرام بيتقارن بإنستجرام بس.')]
        : h('p', { class: 'muted' }, 'لسه مفيش منشورات كفاية نقارن بيها (محتاجين 5 منشورات عدّى عليهم أسبوع على نفس الحساب).')),
      h('div', { class: 'soc-head' }, h('h3', {}, `🎬 القطع ونتايجها (${P.length})`), P.length > 1 ? h('div', { class: 'chips' }, chip(ui.sort === 'ratio', 'الأنجح', () => { ui.sort = 'ratio'; }), chip(ui.sort === 'at', 'الأحدث', () => { ui.sort = 'at'; })) : null),
      P.length ? sorted.slice(0, more).map(pieceCard) : h('div', { class: 'card' }, h('p', { class: 'muted' }, 'لسه مفيش منشور اتعرف قطعته. الربط بيحصل لوحده لما المنشور يتجدول من تاب «النشر» على القطعة، أو لينكه يتحط في «جاهز للنشر»، أو نصه يبقى نفس الكابشن.')),
      more$(P.length, more, () => { more += 12; draw(); }),
      other.length ? h('div', { class: 'card' }, h('h4', {}, `منشورات من غير قطعة (${other.length})`), h('p', { class: 'small muted' }, 'داخلة في المقارنة فوق، بس مش معروف طالعة من أنهي قطعة.'), h('ul', { class: 'res-list' }, loosed.slice(0, moreP).map(loose)), more$(other.length, moreP, () => { moreP += 12; draw(); })) : null].flat(9).filter(Boolean));
  }
  await reload();
  return root;
}
