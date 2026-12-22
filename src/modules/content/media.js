// «مكتبة الميديا» في استوديو المحتوى: كل الملفات اللي اترفعت (خام ونهائي) من القطع ومن الرفع العام، بفلترة ولينك الدرايف،
// متقسمة أقسام (بلانات الشهور، فيديوهات، كامبينات، بلوجرز، فيديوهات خام، صور) وكل قسم فولدرات، وأي قسم بيتقسم حسب المنتج (library-model.js).
// ملفات البلوجرز بتتقري من قسم البلوجرز (m/influencers/media) لمن له دور فيه بس، ورفعها من هناك.
// ورفع ملف عام على الدرايف بأي حجم (أجزاء ٨ ميجا) بسيرفر الاستوديو (libUploadStart / libUploadChunk).
// سجل الملفات العامة على المنصة نفسها: brands/<b>/m/content/media/<id> (سيرفر الاستوديو القديم مافيهوش libAdd).
import { h, empty } from '../../core/ui.js';
import { remoteDb } from '../../core/remote.js';
import { STAGES, OFF_STAGES, piecesFrom, rolesOf, studioApi } from './mine.js';
import * as M from './plan-model.js';
import * as L from './library-model.js';
import { roleIn } from '../../core/permissions.js';

const CH = 8 * 1048576, ICON = { video: '🎬', image: '🖼️', file: '📄' };
const b64 = blob => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1] || ''); r.onerror = rej; r.readAsDataURL(blob); });
// رفع ملف واحد: جلسة رفع على الدرايف، وأجزاء مباشرة من المتصفح، ولو اتمنع بيكمّل عن طريق السيرفر
async function send(api, file, meta, onp) {
  const s = await api('libUploadStart', { ...meta, name: file.name, mime: file.type || 'application/octet-stream', size: file.size });
  let off = 0, direct = true, res = null, tries = 0;
  const viaServer = async () => { direct = false; const q = await api('libUploadChunk', { url: s.url, total: file.size, query: true }); if (q.done) res = q.file; else off = q.next || 0; };
  while (!res) {
    const end = Math.min(off + CH, file.size), blob = file.slice(off, end);
    if (direct) {
      let r;
      try { r = await fetch(s.url, { method: 'PUT', headers: { 'Content-Range': `bytes ${off}-${end - 1}/${file.size}` }, body: blob }); } catch { await viaServer(); continue; }
      if (r.status === 200 || r.status === 201) { res = await r.json(); break; }
      if (r.status === 308) { const rg = r.headers.get('Range'); off = rg ? +rg.split('-').pop() + 1 : end; onp(off / file.size); tries = 0; continue; }
      if (++tries > 3) throw new Error(`الرفع وقف (${r.status})`);
      await viaServer(); continue;
    }
    const q = await api('libUploadChunk', { url: s.url, offset: off, total: file.size, data: await b64(blob) });
    if (q.done) { res = q.file; break; }
    off = q.next || end; onp(off / file.size);
  }
  onp(1);
  return { file_id: res.id, name: res.name || s.name, mime: res.mimeType || file.type, size: +res.size || file.size, url: res.webViewLink || `https://drive.google.com/file/d/${res.id}/view` };
}

export async function render(ctx) {
  const { store } = ctx;
  const root = h('div', {}, h('div', { class: 'loading' }, 'بيحمّل من الاستوديو…'));
  (async () => {
    try {
      const R = await remoteDb(store, 'studio'), api = studioApi(ctx, R);
      const em = String(ctx.viewAs?.email || R.email || '').toLowerCase();
      const me = await R.one('rows', 'team__' + em);
      if (!me) return root.replaceChildren(empty('إيميلك مش في فريق الاستوديو.'));
      const roles = rolesOf(me), can = r => roles.includes('admin') || roles.includes(r), ro = !!ctx.viewAs;
      const sheet = name => R.list('rows', R.F.where('s', '==', name)).catch(() => []);
      const toast = m => { const t = h('div', { class: 'ff-toast' }, m); document.body.append(t); setTimeout(() => t.remove(), 4000); };
      let prods = [];
      if (ctx.brand?.modules?.products?.enabled) store.mdocs(ctx.brand.id, 'products', 'items').then(l => { prods = [...new Set(l.filter(i => !i.deleted).map(i => i.name).filter(Boolean))].slice(0, 800); }).catch(() => {});
      const f = { q: '', kind: '', sub: '', month: '', prod: '', sec: 'all', group: '', open: null };
      const bid = ctx.brand.id, infOn = !!ctx.brand.modules?.influencers?.enabled, infSee = infOn && !!roleIn(ctx.member, bid, 'influencers');
      const inf = c => infSee ? store.mdocs(bid, 'influencers', c).catch(() => []) : Promise.resolve([]);
      const field = (l, el) => h('label', { class: 'f' }, h('span', {}, l), el);
      let shown = 60;

      const draw = async () => {
        const [ideaDocs, libDocs, own, campDocs, infMedia, people] = await Promise.all([sheet('الأفكار'), sheet('مكتبة الميديا'), store.mdocs(bid, 'content', 'media').catch(() => []), sheet('الكامبينات'), inf('media'), inf('people')]);
        const ideas = piecesFrom(ideaDocs), camps = M.sortCamps(M.sheetRows(campDocs).filter(c => c.id)), campName = Object.fromEntries(camps.map(c => [c.id, c.name]));
        const items = L.libraryItems(M.mediaItems([...own.map(d => ({ ...d, own: true })), ...M.sheetRows(libDocs)], ideas), ideas, infMedia, people);
        const months = [...new Set(items.map(i => i.month).filter(Boolean))].sort().reverse(), prodsIn = L.folders(items.filter(i => i.product), 'product').sort((a, b) => a.label.localeCompare(b.label, 'ar'));
        const planMonths = [...new Set([...ideas.map(i => L.planKey(i.plan)), ...own.map(i => L.planKey(i.plan)), new Date(Date.now() + 3 * 36e5).toISOString().slice(0, 7)].filter(Boolean))].sort().reverse();
        const secBar = h('div', { class: 'md-secs' }), groupBar = h('div', { class: 'md-groups' }), filt = h('div', { class: 'filters' }), head = h('div', {}), extra = h('div', {}), grid = h('div', { class: 'md-grid' }), sum = h('span', { class: 'small muted' }), more = h('div', { style: 'text-align:center;margin-top:10px' });
        const mark = (it, btn) => { btn.disabled = true; store.setMdoc(ctx.brand.id, 'content', 'media', it.id, { status: it.status === 'published' ? '' : 'published' }).then(() => { toast('اتحفظ ✓'); draw(); }).catch(e => { btn.disabled = false; toast('⚠️ ' + e.message); }); };
        // تبع إيه: المنتج وخطة الشهر والكامبين (للملفات العامة؛ ملفات القطع بتاخدهم من القطعة)
        const tags = (it = {}) => { const prod = h('input', { list: 'mdProds', placeholder: 'المنتج (اختياري)', value: it.product || '' });
          const plan = h('select', {}, h('option', { value: '' }, '—'), planMonths.map(m => h('option', { value: m, selected: it.plan === m }, M.monthName(m))));
          const camp = h('select', {}, h('option', { value: '' }, '—'), camps.map(c => h('option', { value: c.id, selected: it.campaign === String(c.id) }, c.name)));
          return { els: [field('المنتج', prod), field('تبع خطة شهر (اختياري)', plan), field('تبع كامبين (اختياري)', camp)], val: () => ({ product: prod.value.trim(), plan: plan.value, campaign: camp.value }) }; };
        const classify = it => { const t = tags(it), sub = h('select', {}, [['final', 'نهائي'], ['raw', 'خام']].map(([v, l]) => h('option', { value: v, selected: it.sub === v }, l)));
          const d = h('dialog', { class: 'sw-dlg' }), close = () => { d.close(); d.remove(); }, msg = h('p', { class: 'small', style: 'color:#b3261e' }), go = h('button', { class: 'btn primary', style: 'width:100%;margin-top:10px' }, 'احفظ');
          go.onclick = () => { go.disabled = true; store.setMdoc(bid, 'content', 'media', it.id, { ...t.val(), sub: sub.value }).then(() => { close(); toast('اتحفظ ✓'); draw(); }).catch(e => { go.disabled = false; msg.textContent = '⚠️ ' + e.message; }); };
          d.append(h('div', { style: 'text-align:end' }, h('button', { class: 'btn small', onclick: close }, 'إغلاق ✕')), h('b', {}, `🗂️ مكان «${String(it.name).slice(0, 60)}»`), ...t.els, field('خام ولا نهائي', sub), go, msg); document.body.append(d); d.showModal(); };
        const card = it => { const thumb = it.file_id && it.kind !== 'file' ? h('img', { src: `https://drive.google.com/thumbnail?id=${encodeURIComponent(it.file_id)}&sz=w400`, loading: 'lazy', alt: '', onerror: e => e.target.replaceWith(h('span', {}, ICON[it.kind])) }) : h('span', {}, ICON[it.kind]);
          const st = it.idea_id ? (STAGES[it.stage]?.[0] || OFF_STAGES[it.stage] || '') : it.status === 'published' ? 'اتنشر ✓' : '';
          const mine = !it.idea_id && it.own && !ro && (String(it.by_email).toLowerCase() === em || can('publisher') || can('approver'));
          return h('div', { class: 'md-card' }, h('div', { class: 'md-thumb' }, thumb),
            h('b', { class: 'small' }, String(it.title || it.name).slice(0, 70)),
            h('div', { class: 'chips' }, h('span', { class: 'chip' }, it.sub === 'raw' ? 'خام' : 'نهائي'), it.blogger ? h('span', { class: 'chip' }, '🤳 ' + it.person) : null, it.campaign ? h('span', { class: 'chip' }, '📣 ' + (campName[it.campaign] || it.campaign).slice(0, 30)) : null, st ? h('span', { class: 'chip', style: /✓/.test(st) || it.stage === 'published' ? 'color:#1b7a3d' : '' }, st) : null),
            h('div', { class: 'small muted' }, [it.idea_id, it.product, M.fmtSize(it.size), it.by, M.day(it.at)].filter(Boolean).join(' · ')),
            it.note ? h('div', { class: 'small' }, String(it.note)) : null,
            h('div', { class: 'ff-files' }, /^https:\/\//.test(String(it.url)) ? h('a', { class: 'btn small', href: String(it.url), target: '_blank', rel: 'noopener' }, '↗ افتح') : null,
              mine ? h('button', { class: 'btn small', onclick: e => mark(it, e.target) }, it.status === 'published' ? '↩️ مش منشور' : '✓ اتنشر') : null,
              mine ? h('button', { class: 'btn small', onclick: () => classify(it) }, '🗂️ صنّف') : null)); };
        const folder = x => { const cov = x.items.find(i => i.file_id && i.kind !== 'file');
          return h('button', { class: 'md-card md-folder', onclick: () => { f.open = x.key; shown = 60; fill(); } },
            h('div', { class: 'md-thumb' }, cov ? h('img', { src: `https://drive.google.com/thumbnail?id=${encodeURIComponent(cov.file_id)}&sz=w400`, loading: 'lazy', alt: '', onerror: e => e.target.replaceWith(h('span', {}, '📁')) }) : h('span', {}, '📁')),
            h('b', {}, String(x.label).slice(0, 70)), h('span', { class: 'small muted' }, [`${x.items.length} ملف`, x.pieces.length ? `${x.pieces.length} قطعة` : ''].filter(Boolean).join(' · '))); };
        const pieceRow = p => h('div', { class: 'small md-piece' }, h('b', {}, String(p.final_idea || p.summary || p.id).slice(0, 90)), h('div', { class: 'muted' }, [p.id, p.content_type, p.product, M.day(p.publish_date), STAGES[p.stage]?.[0] || OFF_STAGES[p.stage]].filter(Boolean).join(' · ')));
        const pass = i => (!f.kind || i.kind === f.kind) && (!f.sub || i.sub === f.sub) && (!f.month || i.month === f.month) && (!f.prod || L.keyOf(i, 'product') === f.prod)
          && (!f.q || [i.name, i.title, i.product, i.idea_id, i.note, i.by, i.person, campName[i.campaign]].join(' ').toLowerCase().includes(f.q.toLowerCase()));
        const go = id => { const s = L.SECTIONS.find(x => x.id === id); Object.assign(f, { sec: id, group: s.group, open: null, kind: '', sub: '' }); shown = 60; fill(); };
        const fill = () => { const s = L.SECTIONS.find(x => x.id === f.sec) || L.SECTIONS[0], base = items.filter(pass), inSec = base.filter(s.test), filtered = !!(f.q || f.kind || f.sub || f.month || f.prod);
          secBar.replaceChildren(...L.SECTIONS.filter(x => (x.id !== 'files' || items.some(x.test)) && (x.id !== 'bloggers' || infOn)).map(x => h('button', { class: x === s ? 'on' : '', onclick: () => go(x.id) }, `${x.icon} ${x.name} `, h('span', {}, x.id === 'bloggers' && !infSee ? '🔒' : base.filter(x.test).length))));
          const gs = L.groupsFor(s); groupBar.replaceChildren(h('span', { class: 'small muted' }, 'التقسيم:'), ...gs.map(g => h('button', { class: 'fchip' + (g === f.group ? ' on' : ''), onclick: () => { f.group = g; f.open = null; shown = 60; fill(); } }, L.GROUPS[g])));
          filt.querySelectorAll('[data-in]').forEach(e => { e.hidden = !e.dataset.in.split(' ').includes(s.id); });
          // الخطط والكامبينات الفاضية بتظهر كفولدر طول ما مفيش فلتر
          const all = f.group ? L.folders(inSec, f.group, { ideas: filtered && f.open == null ? [] : ideas, camps: filtered && f.open == null ? [] : camps }) : null;
          const cur = all && f.open != null ? all.find(x => x.key === f.open) || { key: f.open, label: '', items: [], pieces: [] } : null, list = cur ? cur.items : inSec;
          head.replaceChildren(...(cur ? [h('div', { class: 'md-crumb' }, h('button', { class: 'btn small', onclick: () => { f.open = null; shown = 60; fill(); } }, `→ ${s.name}`), h('b', {}, '📁 ', cur.label))] : []));
          const miss = cur && !filtered ? L.missing(cur) : [];
          extra.replaceChildren(...(miss.length ? [h('details', { class: 'card', open: !list.length }, h('summary', {}, h('strong', {}, `📝 قطع لسه من غير ملفات (${miss.length})`)), miss.map(pieceRow))] : []));
          const why = s.id === 'bloggers' && !infSee ? 'ملفات البلوجرز بتظهر للي ليه دور في قسم البلوجرز بس.' : filtered ? 'مفيش ملفات بالفلتر ده.' : s.id === 'bloggers' ? 'لسه مفيش ملفات بلوجرز. بتترفع من قسم «البلوجرز» وبتظهر هنا لوحدها.' : items.length ? 'لسه مفيش ملفات في المكان ده.' : 'المكتبة لسه فاضية. أي ملف يترفع على قطعة أو من هنا هيظهر.';
          const show = all && !cur ? all.map(folder) : list.slice(0, shown).map(card);
          grid.replaceChildren(...(show.length ? show : [empty(why)]));
          sum.textContent = `${list.length} ملف · ${M.fmtSize(list.reduce((a, i) => a + i.size, 0))}`;
          more.replaceChildren(...(!(all && !cur) && list.length > shown ? [h('button', { class: 'btn', onclick: () => { shown += 60; fill(); } }, `اعرض كمان (${list.length - shown})`)] : [])); };
        const sel = (k, first, opts, only) => h('select', { 'data-in': only || null, 'aria-label': first, onchange: e => { f[k] = e.target.value; shown = 60; fill(); } }, h('option', { value: '' }, first), opts.map(([v, l]) => h('option', { value: v, selected: f[k] === v }, l)));

        // رفع عام (مش تبع قطعة)
        const file = h('input', { type: 'file', multiple: true }), tg = tags(), sub = h('select', {}, h('option', { value: 'final' }, 'نهائي'), h('option', { value: 'raw' }, 'خام'));
        const note = h('input', { placeholder: 'ملاحظة (اختياري)' }), log = h('div', {}), up = h('button', { class: 'btn primary' }, '⬆️ ارفع على الدرايف');
        up.onclick = async () => { const files = [...file.files]; if (!files.length) { toast('اختار ملف الأول'); return; }
          up.disabled = true; let ok = 0;
          for (const x of files) { const bar = h('i', { style: 'width:0' }), line = h('div', { class: 'small' }, `⏳ ${x.name} (${M.fmtSize(x.size)})`, h('div', { class: 'camp-bar' }, bar)); log.append(line);
            try { const meta = { sub: sub.value, ...tg.val(), note: note.value.trim() }; const fl = await send(api, x, { sub: meta.sub, product: meta.product, note: meta.note }, p => { bar.style.width = Math.round(p * 100) + '%'; });
              await store.setMdoc(ctx.brand.id, 'content', 'media', 'L' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), { ...fl, ...meta, idea_id: '', month: new Date(Date.now() + 3 * 36e5).toISOString().slice(0, 7), status: '', by_email: em, byName: String(me.v?.[1] || '') });
              line.firstChild.textContent = `✅ ${x.name}`; ok++; }
            catch (e) { line.firstChild.textContent = `❌ ${x.name}: ${e.message}`; } }
          up.disabled = false; file.value = ''; if (ok) { toast(`اترفع ${ok} ملف ✓`); await draw(); } };

        filt.append(h('input', { placeholder: '🔍 دوّر بالاسم أو المنتج أو رقم القطعة', value: f.q, class: 'md-q', oninput: e => { f.q = e.target.value.trim(); shown = 60; fill(); } }),
          sel('prod', 'كل المنتجات', prodsIn.map(p => [p.key, p.label.slice(0, 40)])), sel('month', 'كل الشهور', months.map(m => [m, M.monthName(m)])),
          sel('kind', 'كل الأنواع', [['video', '🎬 فيديو'], ['image', '🖼️ صور'], ['file', '📄 ملفات']], 'all plans camps bloggers'), sel('sub', 'خام ونهائي', [['final', 'نهائي'], ['raw', 'خام']], 'all plans camps bloggers images'), sum);
        root.replaceChildren(h('datalist', { id: 'mdProds' }, prods.map(n => h('option', { value: n }))),
          ...(ro ? [] : [h('details', { class: 'card st-form' }, h('summary', {}, h('strong', {}, '⬆️ ارفع ملف للمكتبة')), h('div', { class: 'small muted' }, 'للملفات العامة اللي مش تبع قطعة (أي حجم لحد 5 جيجا). ملفات القطع بتترفع من «مطلوب مني» وبتظهر هنا لوحدها.'),
            h('label', { class: 'f' }, h('span', {}, 'الملفات'), file), ...tg.els, h('label', { class: 'f' }, h('span', {}, 'النوع'), sub), h('label', { class: 'f' }, h('span', {}, 'ملاحظة'), note), up, log)]),
          secBar, groupBar, filt, head, extra,
          grid, more);
        fill();
      };
      await draw();
    } catch (e) { root.replaceChildren(h('p', { class: 'err' }, '⚠️ مقدرتش أقرا داتا الاستوديو: ', e.message)); }
  })();
  return root;
}
