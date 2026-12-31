// «مكتبة الميديا» في استوديو المحتوى: كل الملفات اللي اترفعت (خام ونهائي) من القطع ومن الرفع العام، بفلترة ولينك الدرايف،
// شكلها فولدرات: المكتبة ← القسم (بلانات الشهور، فيديوهات، كامبينات، بلوجرز، فيديوهات خام، صور، حسب المنتج) ← الفولدر ← الملفات مترتبة بالنوع (library-model.js).
// «📸 صور المنتجات»: صور منتجات البراند من دالة libraryProducts (قراية بس، من غير أسعار)، فولدرات بأقسام المتجر وجواها المنتجات.
// أي حد ليه دور في المحتوى بيشوف المكتبة؛ اللي مش في فريق الاستوديو بيشوفها من غير رفع ولا تصنيف.
// ملفات البلوجرز بتتقري من قسم البلوجرز (m/influencers/media) لمن له دور فيه بس، ورفعها من هناك.
// ورفع ملف عام على الدرايف بأي حجم (أجزاء ٨ ميجا) بسيرفر الاستوديو (libUploadStart / libUploadChunk).
// سجل الملفات العامة على المنصة نفسها: brands/<b>/m/content/media/<id> (سيرفر الاستوديو القديم مافيهوش libAdd).
import { h, empty } from '../../core/ui.js';
import { remoteDb } from '../../core/remote.js';
import { STAGES, OFF_STAGES, piecesFrom, rolesOf, studioApi } from './mine.js';
import * as M from './plan-model.js';
import * as L from './library-model.js';
import { openFile, filePic } from './work.js';
import { send } from './upload.js';
import * as PM from '../../shared/library-model.js';
import { SLOTS, slotOf } from '../../shared/task-land.js';
import { roleIn } from '../../core/permissions.js';

const ICON = { video: '🎬', image: '🖼️', file: '📄' };
export async function render(ctx) {
  const { store } = ctx;
  const root = h('div', {}, h('div', { class: 'loading' }, 'بيحمّل من الاستوديو…'));
  (async () => {
    try {
      const R = await remoteDb(store, 'studio', ctx.brand, ctx.member?.email), api = studioApi(ctx, R);
      const em = String(ctx.viewAs?.email || R.email || '').toLowerCase();
      const me = await R.one('rows', 'team__' + em);
      const roles = rolesOf(me), can = r => roles.includes('admin') || roles.includes(r), ro = !!ctx.viewAs || !me;
      const sheet = name => R.list('rows', R.F.where('s', '==', name)).catch(() => []);
      // صور المنتجات: مرة واحدة، ومن غير ما توقّف باقي المكتبة
      let pimgs = null, pErr = '', redraw = () => {};
      store.call('libraryProducts', { brandId: ctx.brand.id }).then(r => { pimgs = r.products || []; }).catch(e => { pimgs = []; pErr = e.message || 'مش متاحة دلوقتي'; }).then(() => redraw());
      const toast = m => { const t = h('div', { class: 'ff-toast' }, m); document.body.append(t); setTimeout(() => t.remove(), 4000); };
      let prods = [];
      if (ctx.brand?.modules?.products?.enabled) store.mdocs(ctx.brand.id, 'products', 'items').then(l => { prods = [...new Set(l.filter(i => !i.deleted).map(i => i.name).filter(Boolean))].slice(0, 800); }).catch(() => {});
      const f = { q: '', sec: '', group: '', open: null, prod: null };
      const P_SECS = { pimgs: ['📸', 'صور المنتجات', 'باقي المنتجات بأقسام المتجر'], pnew: ['✨', String(ctx.brand.modules?.content?.freshLabel || 'منتجات 2027'), 'المنتجات اللي صورها اتجددت'] }; // pnew: اللي صورها جديدة بس، وأي منتج صوره تتعدل بيدخلها لوحده
      const bid = ctx.brand.id, infOn = !!ctx.brand.modules?.influencers?.enabled, infSee = infOn && !!roleIn(ctx.member, bid, 'influencers');
      const inf = c => infSee ? store.mdocs(bid, 'influencers', c).catch(() => []) : Promise.resolve([]);
      const field = (l, el) => h('label', { class: 'f' }, h('span', {}, l), el);
      let shown = 60;
      // لينك عميق (من الشات مثلًا): sessionStorage.mahal_lib = {sec, open, prod} بيفتح المكتبة على القسم/الفولدر/المنتج ده مرة واحدة
      try { const j = JSON.parse(sessionStorage.getItem('mahal_lib') || 'null'); sessionStorage.removeItem('mahal_lib');
        const sec = j && (P_SECS[j.sec] ? { group: '' } : L.SECTIONS.find(x => x.id === j.sec));
        if (sec) Object.assign(f, { sec: String(j.sec), group: sec.group, open: j.open == null ? null : String(j.open), prod: P_SECS[j.sec] && j.prod ? String(j.prod) : null }); } catch {}

      const draw = async () => {
        const [ideaDocs, libDocs, own, campDocs, infMedia, people] = await Promise.all([sheet('الأفكار'), sheet('مكتبة الميديا'), store.mdocs(bid, 'content', 'media').catch(() => []), sheet('الكامبينات'), inf('media'), inf('people')]);
        const ideas = piecesFrom(ideaDocs), camps = M.sortCamps(M.sheetRows(campDocs).filter(c => c.id)), campName = Object.fromEntries(camps.map(c => [c.id, c.name]));
        const items = L.libraryItems(M.mediaItems([...own.map(d => ({ ...d, own: true })), ...M.sheetRows(libDocs)], ideas), ideas, infMedia, people);
        const planMonths = [...new Set([...ideas.map(i => L.planKey(i.plan)), ...own.map(i => L.planKey(i.plan)), new Date(Date.now() + 3 * 36e5).toISOString().slice(0, 7)].filter(Boolean))].sort().reverse();
        const crumb = h('div', { class: 'md-crumb' }), body = h('div', { class: 'md-body' });
        const mark = (it, btn) => { btn.disabled = true; store.setMdoc(ctx.brand.id, 'content', 'media', it.id, { status: it.status === 'published' ? '' : 'published' }).then(() => { toast('اتحفظ ✓'); draw(); }).catch(e => { btn.disabled = false; toast('⚠️ ' + e.message); }); };
        // تبع إيه: المنتج وخطة الشهر والكامبين (للملفات العامة؛ ملفات القطع بتاخدهم من القطعة)
        const tags = (it = {}) => { const prod = h('input', { list: 'mdProds', placeholder: 'المنتج (اختياري)', value: it.product || '' });
          const plan = h('select', {}, h('option', { value: '' }, '—'), planMonths.map(m => h('option', { value: m, selected: it.plan === m }, M.monthName(m))));
          const camp = h('select', {}, h('option', { value: '' }, '—'), camps.map(c => h('option', { value: c.id, selected: it.campaign === String(c.id) }, c.name)));
          return { els: [field('المنتج', prod), field('تبع خطة شهر (اختياري)', plan), field('تبع كامبين (اختياري)', camp)], val: () => ({ product: prod.value.trim(), plan: plan.value, campaign: camp.value }) }; };
        const classify = it => { const t = tags(it), site = h('select', {}, h('option', { value: '' }, '—'), Object.entries(SLOTS).map(([k, s]) => h('option', { value: k, selected: it.section === 'site' && it.slot === k }, `${s.icon} ${s.name}`))), sub = h('select', {}, [['final', 'نهائي'], ['raw', 'خام']].map(([v, l]) => h('option', { value: v, selected: it.sub === v }, l)));
          const d = h('dialog', { class: 'sw-dlg' }), close = () => { d.close(); d.remove(); }, msg = h('p', { class: 'small', style: 'color:#b3261e' }), go = h('button', { class: 'btn primary', style: 'width:100%;margin-top:10px' }, 'احفظ');
          go.onclick = () => { go.disabled = true; store.setMdoc(bid, 'content', 'media', it.id, { ...t.val(), sub: sub.value, ...(site.value ? { section: 'site', slot: site.value, banner: it.banner || it.id, bannerName: it.bannerName || it.name } : it.section === 'site' && it.slot ? { section: '' } : {}) }).then(() => { close(); toast('اتحفظ ✓'); draw(); }).catch(e => { go.disabled = false; msg.textContent = '⚠️ ' + e.message; }); };
          d.append(h('div', { style: 'text-align:end' }, h('button', { class: 'btn small', onclick: close }, 'إغلاق ✕')), h('b', {}, `🗂️ مكان «${String(it.name).slice(0, 60)}»`), ...t.els, field('بنر في واجهة الموقع (المقاس)', site), field('خام ولا نهائي', sub), go, msg); document.body.append(d); d.showModal(); };
        const card = it => { const thumb = filePic(it, bid), tap = e => openFile(it, e.currentTarget);
          const st = it.idea_id ? (STAGES[it.stage]?.[0] || OFF_STAGES[it.stage] || '') : it.status === 'published' ? 'اتنشر ✓' : '';
          const mine = !it.idea_id && it.own && !ro && (String(it.by_email).toLowerCase() === em || can('publisher') || can('approver'));
          return h('div', { class: 'md-card' }, h('div', { role: 'button', tabindex: 0, class: 'md-thumb wk-plain', title: 'افتح الملف', 'aria-label': 'افتح الملف', onclick: tap, onkeydown: e => { if (e.target === e.currentTarget && e.key === 'Enter') tap(e); } }, thumb),
            h('b', { class: 'small' }, String(it.title || it.name).slice(0, 70)),
            h('div', { class: 'chips' }, h('span', { class: 'chip' }, it.sub === 'raw' ? 'خام' : 'نهائي'), it.section === 'site' ? h('span', { class: 'chip' }, SLOTS[it.slot] ? `${SLOTS[it.slot].icon} ${SLOTS[it.slot].name}` : '🏠 واجهة الموقع') : null, it.section === 'site' && it.w ? h('span', { class: 'chip', dir: 'ltr' }, `${it.w}×${it.h}`) : null, it.blogger ? h('span', { class: 'chip' }, '🤳 ' + it.person) : null, it.campaign ? h('span', { class: 'chip' }, '📣 ' + (campName[it.campaign] || it.campaign).slice(0, 30)) : null, st ? h('span', { class: 'chip', style: /✓/.test(st) || it.stage === 'published' ? 'color:#1b7a3d' : '' }, st) : null),
            h('div', { class: 'small muted' }, [it.idea_id, it.product, M.fmtSize(it.size), it.by, M.day(it.at)].filter(Boolean).join(' · ')),
            it.note ? h('div', { class: 'small' }, String(it.note)) : null,
            h('div', { class: 'ff-files' }, /^https:\/\//.test(String(it.url)) ? h('button', { class: 'btn small', onclick: () => openFile(it) }, '👁️ افتح') : null,
              mine ? h('button', { class: 'btn small', onclick: e => mark(it, e.target) }, it.status === 'published' ? '↩️ مش منشور' : '✓ اتنشر') : null,
              mine ? h('button', { class: 'btn small', onclick: () => classify(it) }, '🗂️ صنّف') : null)); };
        const img = (it, alt) => it ? filePic(it, bid) : h('span', {}, alt);
        const nav = (sec, open = null) => { const s = L.SECTIONS.find(x => x.id === sec); Object.assign(f, { sec: sec || '', group: sec === f.sec && open != null ? f.group : s?.group || '', open, prod: null }); shown = 60; fill(); };
        const folder = x => h('button', { class: 'md-card md-folder', onclick: () => nav(f.sec, x.key) },
          h('div', { class: 'md-thumb' }, img(x.items.find(i => (i.file_id || i.thumb || i.section) && i.kind !== 'file'), '📁')),
          h('b', {}, String(x.label).slice(0, 70)), h('span', { class: 'small muted' }, [f.sec === 'site' && f.group === 'banner' ? ['desktop', 'mobile'].map(k => (x.items.some(i => i.slot === k) ? '✓ ' : '✕ ') + SLOTS[k].name).join(' · ') : '', `${x.items.length} ملف`, x.pieces.length ? `${x.pieces.length} قطعة` : ''].filter(Boolean).join(' · ')));
        const pieceRow = p => h('div', { class: 'small md-piece' }, h('b', {}, String(p.final_idea || p.summary || p.id).slice(0, 90)), h('div', { class: 'muted' }, [p.id, p.content_type, p.product, M.day(p.publish_date), STAGES[p.stage]?.[0] || OFF_STAGES[p.stage]].filter(Boolean).join(' · ')));
        const match = i => [i.name, i.title, i.product, i.idea_id, i.note, i.by, i.person, campName[i.campaign]].join(' ').toLowerCase().includes(f.q.toLowerCase());
        const total = l => `${l.length} ملف` + (l.length ? ' · ' + M.fmtSize(l.reduce((a, i) => a + i.size, 0)) : '');
        // ملفات مترتبة بالنوع: فيديوهات نهائية، خام، صور، ملفات
        const files = (list, why) => !list.length ? [empty(why)] : L.byType(list, f.sec === 'site' && f.open != null ? L.SIZES : undefined).flatMap(g => [h('h4', { class: 'md-h' }, g.label, h('span', { class: 'small muted' }, ` ${g.items.length}`)), h('div', { class: 'md-grid' }, g.items.slice(0, shown).map(card)),
          g.items.length > shown ? h('div', { style: 'text-align:center;margin-top:10px' }, h('button', { class: 'btn', onclick: () => { shown += 60; fill(); } }, `اعرض كمان (${g.items.length - shown})`)) : null].filter(Boolean));
        const tile = s => { const l = items.filter(s.test), locked = s.id === 'bloggers' && !infSee, n = L.folders(l, s.group, s.id === 'plans' || s.id === 'camps' ? { ideas, camps } : {}).filter(x => x.key).length;
          return h('button', { class: 'md-tile', onclick: () => nav(s.id) }, h('span', { class: 'md-ico' }, s.icon), h('b', {}, s.name), h('span', { class: 'small muted' }, s.hint),
            h('span', { class: 'small' }, locked ? '🔒 للي ليه دور في البلوجرز' : `${n} فولدر · ${l.length} ملف`)); };
        // ───── صور المنتجات: قسم المتجر ← المنتج ← صوره ─────
        const pic = u => h('a', { class: 'md-card md-pic', href: u, target: '_blank', rel: 'noopener', onclick: e => { if (e.ctrlKey || e.metaKey) return; e.preventDefault(); openFile({ url: u, name: 'صورة المنتج', kind: 'image' }); } }, h('div', { class: 'md-thumb' }, h('img', { src: u, loading: 'lazy', alt: '', onerror: e => e.target.replaceWith(h('span', {}, '🖼️')) })), h('span', { class: 'small' }, '👁️ افتح الصورة'));
        const pFolder = (label, sub, cover, go) => h('button', { class: 'md-card md-folder', onclick: go }, h('div', { class: 'md-thumb' }, cover ? h('img', { src: cover, loading: 'lazy', alt: '', onerror: e => e.target.replaceWith(h('span', {}, '📁')) }) : h('span', {}, '📁')), h('b', {}, String(label).slice(0, 70)), h('span', { class: 'small muted' }, sub));
        const pCard = p => pFolder(p.name || p.sku, [p.sku, `${p.images.length} صورة${p.own ? ' جديدة' : ''}`, p.soon ? 'لسه مانزلش المتجر' : p.hidden ? 'مخفي' : ''].filter(Boolean).join(' · '), p.images[0], () => { f.sec = p.fresh ? 'pnew' : 'pimgs'; f.open = p.category; f.prod = p.id; fill(); });
        const pOf = sec => (pimgs || []).filter(p => (sec === 'pnew') === !!p.fresh); // المتجدد بيخرج من «صور المنتجات» ويبقى في فولدره بس
        const pTile = sec => h('button', { class: 'md-tile', onclick: () => { Object.assign(f, { sec, open: null, prod: null }); fill(); } }, h('span', { class: 'md-ico' }, P_SECS[sec][0]), h('b', {}, P_SECS[sec][1]), h('span', { class: 'small muted' }, P_SECS[sec][2]),
          h('span', { class: 'small' }, pimgs == null ? 'بيحمّل…' : pErr ? '⚠️ مش متاحة دلوقتي' : `${PM.productCats(pOf(sec)).length} قسم · ${pOf(sec).length} منتج`));
        const fillP = () => { const pp = f.prod && (pimgs || []).find(p => p.id === f.prod); if (pp) f.sec = pp.fresh ? 'pnew' : 'pimgs';
          const [ico, title] = P_SECS[f.sec], list = pOf(f.sec).filter(p => PM.matchProduct(p, f.q)), cats = PM.productCats(list), cat = f.open != null ? cats.find(c => c.key === f.open) : null, prod = f.prod ? (pimgs || []).find(p => p.id === f.prod) : null;
          const sep = () => h('span', { class: 'muted' }, '‹'), to = (open, pr = null) => () => { f.open = open; f.prod = pr; fill(); };
          crumb.replaceChildren(h('button', { class: 'btn small', onclick: () => nav('') }, '📚 المكتبة'), sep(), f.open != null ? h('button', { class: 'btn small', onclick: to(null) }, `${ico} ${title}`) : h('b', {}, `${ico} ${title}`),
            ...(f.open != null ? [sep(), prod ? h('button', { class: 'btn small', onclick: to(f.open) }, `📁 ${f.open}`) : h('b', {}, '📁 ', f.open)] : []), ...(prod ? [sep(), h('b', {}, prod.name || prod.sku)] : []),
            h('span', { class: 'small muted md-sum' }, prod ? `${prod.images.length} صورة${prod.own ? ' جديدة' : ''}` : `${(cat ? cat.products : list).length} منتج`));
          if (pimgs == null) return body.replaceChildren(h('div', { class: 'loading' }, 'بيحمّل صور المنتجات…'));
          if (pErr) return body.replaceChildren(empty('صور المنتجات مش متاحة دلوقتي: ' + pErr));
          if (prod) return body.replaceChildren(h('div', { class: 'small muted', style: 'margin-bottom:10px' }, [prod.sku, prod.category, prod.soon ? 'لسه مانزلش المتجر' : ''].filter(Boolean).join(' · '), prod.folder ? [' · ', h('a', { href: prod.folder, target: '_blank', rel: 'noopener' }, '📁 فولدره على الدرايف')] : null), h('div', { class: 'md-grid' }, prod.images.map(pic)),
            prod.old?.length ? h('details', { class: 'card', style: 'margin-top:14px' }, h('summary', {}, h('strong', {}, `🗄️ صور المتجر القديمة (${prod.old.length})`)), h('div', { class: 'small muted', style: 'margin:6px 0 10px' }, 'الصور اللي فوق هي الجديدة من رحلة المنتج. دي اللي لسه على المتجر من قبلها.'), h('div', { class: 'md-grid' }, prod.old.map(pic))) : '');
          if (!list.length) return body.replaceChildren(empty(f.q ? 'مفيش منتج بالاسم ده.' : f.sec === 'pnew' ? 'لسه مفيش منتجات صورها اتجددت. أي منتج صوره تتعدل هيظهر هنا لوحده.' : 'لسه مفيش منتجات بصور.'));
          if (cat || f.q) return body.replaceChildren(h('div', { class: 'md-grid' }, (cat ? cat.products : list).slice(0, shown).map(pCard)), (cat ? cat.products : list).length > shown ? h('div', { style: 'text-align:center;margin-top:10px' }, h('button', { class: 'btn', onclick: () => { shown += 60; fill(); } }, 'اعرض كمان')) : '');
          body.replaceChildren(h('div', { class: 'md-grid' }, cats.map(c => pFolder(c.label, `${c.products.length} منتج`, c.products[0]?.images[0], to(c.key))))); };
        redraw = () => { if (P_SECS[f.sec] || !f.sec) fill(); };
        const fill = () => { if (P_SECS[f.sec]) return fillP(); const s = L.SECTIONS.find(x => x.id === f.sec), inSec = s ? items.filter(s.test) : items;
          const all = s ? L.folders(inSec, f.group, { ideas, camps }) : null, cur = all && f.open != null ? all.find(x => x.key === f.open) || { key: f.open, label: '', items: [], pieces: [] } : null;
          const scope = cur ? cur.items : inSec, sep = () => h('span', { class: 'muted' }, '‹');
          crumb.replaceChildren(s ? h('button', { class: 'btn small', onclick: () => nav('') }, '📚 المكتبة') : h('b', {}, '📚 المكتبة'),
            ...(s ? [sep(), cur ? h('button', { class: 'btn small', onclick: () => nav(s.id) }, `${s.icon} ${s.name}`) : h('b', {}, `${s.icon} ${s.name}`)] : []), ...(cur ? [sep(), h('b', {}, '📁 ', cur.label)] : []),
            h('span', { class: 'small muted md-sum' }, total(f.q ? scope.filter(match) : scope)),
            ...(s && !cur && !f.q && L.groupsFor(s).length > 1 ? [h('span', { class: 'md-seg' }, L.groupsFor(s).map(g => h('button', { class: g === f.group ? 'on' : '', onclick: () => { f.group = g; fill(); } }, L.GROUPS[g])))] : []));
          const hits = f.q && !s ? (pimgs || []).filter(p => PM.matchProduct(p, f.q)).slice(0, 24) : [];
          if (f.q) return body.replaceChildren(...(hits.length ? [h('h4', { class: 'md-h' }, '📸 صور المنتجات', h('span', { class: 'small muted' }, ` ${hits.length}`)), h('div', { class: 'md-grid' }, hits.map(pCard))] : []), ...(hits.length && !scope.some(match) ? [] : files(scope.filter(match), 'مفيش ملفات بالاسم ده هنا.')));
          if (!s) return body.replaceChildren(h('div', { class: 'md-tiles' }, L.SECTIONS.filter(x => (x.id !== 'files' || items.some(x.test)) && (x.id !== 'bloggers' || infOn)).map(tile), pTile('pnew'), pTile('pimgs')));
          if (!cur) return body.replaceChildren(all.length ? h('div', { class: 'md-grid' }, all.map(folder)) : empty(s.id === 'bloggers' ? (infSee ? 'لسه مفيش ملفات بلوجرز. بتترفع من قسم «البلوجرز» وبتظهر هنا لوحدها.' : 'ملفات البلوجرز بتظهر للي ليه دور في قسم البلوجرز بس.') : 'لسه مفيش ملفات في القسم ده.'));
          const miss = L.missing(cur);
          body.replaceChildren(...(miss.length ? [h('details', { class: 'card', open: !scope.length }, h('summary', {}, h('strong', {}, `📝 قطع لسه من غير ملفات (${miss.length})`)), miss.map(pieceRow))] : []), ...(scope.length || !miss.length ? files(scope, 'الفولدر ده لسه فاضي.') : [])); };

        // رفع عام (مش تبع قطعة): بيفتح على مكان الفولدر اللي انت فيه
        const upload = () => { const here = f.open ? { [f.group === 'plan' ? 'plan' : f.group]: f.group === 'product' ? items.find(i => L.keyOf(i, 'product') === f.open)?.product : f.open } : {};
          const file = h('input', { type: 'file', multiple: true }), tg = tags(here), sub = h('select', {}, [['final', 'نهائي'], ['raw', 'خام']].map(([v, l]) => h('option', { value: v, selected: (f.sec === 'raw') === (v === 'raw') }, l)));
          const inSite = f.sec === 'site', bn = h('input', { maxlength: 140, placeholder: 'اسم البنر', value: inSite && f.open && f.group === 'banner' ? items.find(i => i.banner === f.open)?.bannerName || '' : '' }), bk = bn.value ? f.open : 'b' + Date.now().toString(36), was = bn.value;
          const size = h('select', {}, h('option', { value: '' }, 'حسب شكل الصورة'), Object.entries(SLOTS).map(([k, s]) => h('option', { value: k }, `${s.icon} ${s.name}`)));
          const note = h('input', { placeholder: 'ملاحظة (اختياري)' }), log = h('div', {}), up = h('button', { class: 'btn primary', style: 'width:100%;margin-top:10px' }, '⬆️ ارفع على الدرايف');
          const d = h('dialog', { class: 'sw-dlg' }); let ok = 0; const close = () => { d.close(); d.remove(); if (ok) draw(); };
          up.onclick = async () => { const list = [...file.files]; if (!list.length) { toast('اختار ملف الأول'); return; } if (inSite && !bn.value.trim()) { toast('اكتب اسم البنر'); return; }
            const px = inSite ? await Promise.all(list.map(x => createImageBitmap(x).then(b => ({ w: b.width, h: b.height })).catch(() => ({})))) : [];
            up.disabled = true;
            for (const [n, x] of list.entries()) { const bar = h('i', { style: 'width:0' }), line = h('div', { class: 'small' }, `⏳ ${x.name} (${M.fmtSize(x.size)})`, h('div', { class: 'camp-bar' }, bar)); log.append(line);
              try { const meta = { sub: sub.value, ...tg.val(), note: note.value.trim(), ...(inSite ? { section: 'site', banner: bn.value.trim() === was || !was ? bk : 'b' + Date.now().toString(36), bannerName: bn.value.trim(), slot: size.value || slotOf(px[n], px), ...px[n] } : {}) }; const fl = await send(api, x, { sub: meta.sub, product: meta.product, note: meta.note }, p => { bar.style.width = Math.round(p * 100) + '%'; });
                await store.setMdoc(bid, 'content', 'media', 'L' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), { ...fl, ...meta, idea_id: '', month: new Date(Date.now() + 3 * 36e5).toISOString().slice(0, 7), status: '', by_email: em, byName: String(me.v?.[1] || '') });
                line.firstChild.textContent = `✅ ${x.name}`; ok++; }
              catch (e) { line.firstChild.textContent = `❌ ${x.name}: ${e.message}`; } }
            up.disabled = false; file.value = ''; if (ok) toast(`اترفع ${ok} ملف ✓`); };
          d.append(h('div', { style: 'text-align:end' }, h('button', { class: 'btn small', onclick: close }, 'إغلاق ✕')), h('b', {}, '⬆️ ارفع ملف للمكتبة'), h('div', { class: 'small muted' }, 'للملفات العامة اللي مش تبع قطعة (أي حجم لحد 5 جيجا). ملفات القطع بتترفع من «مطلوب مني» وبتظهر هنا لوحدها.'),
            field('الملفات', file), ...(inSite ? [field('البنر', bn), field('المقاس', size)] : []), ...tg.els, field('خام ولا نهائي', sub), field('ملاحظة', note), up, log); document.body.append(d); d.showModal(); };

        root.replaceChildren(h('datalist', { id: 'mdProds' }, prods.map(n => h('option', { value: n }))),
          h('div', { class: 'md-top' }, h('input', { placeholder: '🔍 دوّر بالاسم أو المنتج أو رقم القطعة', value: f.q, class: 'md-q', oninput: e => { f.q = e.target.value.trim(); shown = 60; fill(); } }),
            ro ? null : h('button', { class: 'btn primary', onclick: upload }, '⬆️ ارفع ملف')),
          crumb, body);
        fill();
      };
      await draw();
    } catch (e) { root.replaceChildren(h('p', { class: 'err' }, '⚠️ مقدرتش أقرا داتا الاستوديو: ', e.message)); }
  })();
  return root;
}
