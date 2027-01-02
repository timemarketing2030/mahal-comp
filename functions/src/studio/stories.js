// نشر ستوري الخطة لوحده: كل ستوري معتمد وجاهز وله تاريخ بيتعمل له صورة من قالب البراند (story-art.js) وبيتجدول على حسابات البراند في ميعاده،
// وبعد ما ينزل القطعة بتتنقل «منشور» لوحدها. بيشتغل كل نص ساعة (storyTick) ومع أي تعديل من كارت «ستوري الخطة» في تاب «النشر».
// مستند كل ستوري: m/studio/stories/<القطعة> { ov: تعديل الفريق, skip, img, artSig, sig, rev, post: رقم المنشور المباشر, up: رقمه على OneUp, live, status, when, error }.
// القاعدة: عمرنا ما ننزّل الستوري مرتين. المنشور المباشر رقمه ثابت، وOneUp بنكتب «sending» قبل النداء ولو الرد ضاع بنقف ونسأل حد يبص.
import { COLS, fsPrefix, fsKey } from './engine.js';
import { pieceRefs, kindOf } from './light.js';
import { storySpec, storyMissing, isPlanStory, lookFor, storyCfg, storyTime, sigOf, cleanOv, NETS } from './story-model.js';

const SHEET = 'الأفكار', BY = 'النشر التلقائي', MIN = 60e3, ART = 1, AHEAD = 1, TRIES = 5;
const ix = k => COLS.indexOf(k), day = s => String(s || '').slice(0, 10), riyadh = t => new Date(t + 3 * 36e5).toISOString();
const netOf = t => String(t || '').toLowerCase().replace(/[^a-z]/g, '');
const addDays = (d, n) => new Date(Date.parse(d + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const same = s => String(s || '').normalize('NFKC').replace(/[\s\u200e\u200f]+/g, ' ').trim();
const lost = m => /مش قادر أوصل|رد مش مفهوم/.test(m);

// الحسابات اللي الستوري هينزل عليها: المباشر الأول، وبعده OneUp، والنشر باليد للي مالوش غيره (نفس ترتيب تاب «النشر»)
export function routes(nets, direct, up) {
  const auto = direct.filter(a => !a.hand && nets.includes(a.net)), has = n => auto.some(a => a.net === n), o = up.filter(a => nets.includes(netOf(a.type)) && !has(netOf(a.type)));
  return { direct: [...auto, ...direct.filter(a => a.hand && nets.includes(a.net) && !has(a.net) && !o.some(x => netOf(x.type) === a.net))], up: o };
}
// حالة الستوري من منشوراته: لسه فيه اللي مانزلش = متجدول، واتنشر على واحدة على الأقل = منشور
export function stateOf(post, up) {
  const l = [...Object.values(post?.targets || {}).map(t => t.status), ...Object.values(up?.status || {}).map(s => String(s).toLowerCase())];
  if (!l.length) return null;
  if (l.every(s => s === 'cancelled')) return 'cancelled';
  if (l.some(s => ['scheduled', 'working', 'sending', 'processing', 'waiting', 'draft'].includes(s))) return 'scheduled';
  return l.includes('published') ? 'published' : 'failed';
}

// deps.pub: المحرك المباشر { accounts, schedule, cancel, get } · deps.up: { accounts, schedule, cancel, refresh, get } · draw(spec, art) ← Buffer · fetchImg(url) ← Buffer · save(brandId, buf, by) ← لينك
export function storyRunner({ db, WS, pub, up, draw, fetchImg, save, notifyUsers, clearNotices = async () => {}, now = () => Date.now(), sleep = ms => new Promise(r => setTimeout(r, ms)) }) {
  const B = id => `${WS}/brands/${id}`, docRef = (b, id) => db.doc(`${B(b)}/m/studio/stories/${fsKey(id)}`);
  const imgs = new Map(); // الصور المشتركة (لوجو ومنتجات) بتتجاب مرة في التشغيلة
  const pic = url => { if (!url) return Promise.resolve(null); if (/^data:image\//.test(url)) return Promise.resolve(Buffer.from(url.split(',')[1] || '', 'base64'));
    if (!imgs.has(url)) { if (imgs.size > 40) imgs.clear(); imgs.set(url, fetchImg(url).catch(e => { console.warn('story image', e.message); setTimeout(() => imgs.delete(url), 0).unref?.(); return null; })); } return imgs.get(url); };

  async function load(brandId) {
    const [brand, rows, docs] = await Promise.all([db.doc(B(brandId)).get(), db.collection(`${B(brandId)}/m/studio/rows`).where('s', '==', SHEET).get(), db.collection(`${B(brandId)}/m/studio/stories`).get()]);
    const b = { ...(brand.data() || {}), id: brandId }, cfg = storyCfg(b.modules?.content), pieces = rows.docs.map(d => d.data()).filter(d => d.v?.[0] && d.v[0] !== 'id').map(d => Object.fromEntries(COLS.map((k, i) => [k, String(d.v[i] ?? '').replace(/^'/, '')])));
    return { b, cfg, pieces, plan: pieces.filter(isPlanStory), docs: new Map(docs.docs.map(d => [d.id, d.data()])) };
  }
  // صور المنتجات من نسخة منتجات المتجر، بالاسم زي ما هو مكتوب في الخطة
  async function productPics(brandId, names) {
    const out = new Map(), col = c => db.collection(`${B(brandId)}/m/products/${c}`);
    await Promise.all([...new Set(names.map(same).filter(Boolean))].map(async n => { for (const c of ['remote', 'items']) { const r = await col(c).where('name', '==', n).limit(3).get().catch(() => ({ docs: [] }));
      const u = r.docs.map(d => d.data()).filter(d => !d.deleted).map(d => (d.images || []).map(x => x?.url || x).find(x => /^https:\/\//.test(x))).find(Boolean); if (u) { out.set(n, u); return; } } }));
    return out;
  }
  // ملف رفعه الفريق على القطعة بيكسب القالب: النسخة اللي على المنصة بتنزل زي ما هي
  async function ownFile(brandId, p) {
    const refs = pieceRefs(p), raw = (() => { try { return JSON.parse(p.assets || '[]'); } catch { return []; } })(), l = refs.files.filter(f => kindOf(f.mime, f.name) !== 'file'), f = l.filter(x => raw.find(a => a.id === x.id)?.sub !== 'raw').pop() || l.pop();
    if (!f) return refs.link ? { wait: true } : null;
    const d = (await db.doc(`${B(brandId)}/m/studio/media/${f.id}`).get()).data(), video = kindOf(f.mime, f.name) === 'video', url = video ? d?.full || d?.play : d?.view;
    return url ? { url, kind: video ? 'video' : 'image', thumb: d.view || d.thumb || null } : { wait: true };
  }
  function view(w, p, pics, ov) {
    const d = w.docs.get(fsKey(p.id)) || {}, o = ov || d.ov || {}, url = pics.get(same(p.product)) || null, k = Math.max(0, w.order.indexOf(p.id)), spec = storySpec(p, o, { look: lookFor(w.plan, p.id), hasPic: !!url });
    const bg = w.cfg.bgs.length && !o.look ? w.cfg.bgs[k % w.cfg.bgs.length] : '', I = w.b.identity || {}, logo = I.logoUrl || w.cfg.logo || '';
    const art = { name: w.b.name || '', primary: I.primary, accent: I.accent, logo, pic: url, bg };
    return { d, spec, art, artSig: sigOf([ART, spec, art]), missing: storyMissing(spec) };
  }
  const sorted = w => { w.order = [...w.plan].sort((a, b) => day(a.publish_date).localeCompare(day(b.publish_date)) || a.id.localeCompare(b.id)).map(p => p.id); return w; };
  const render = async v => { const a = v.art, [logo, pc, bg] = await Promise.all([pic(a.logo), pic(a.pic), pic(a.bg)]); return { buf: await draw(v.spec, { ...a, logo, pic: pc, bg }), noPic: !!a.pic && !pc }; };
  // الصورة بتتعمل مرة وتتحفظ: اللي الفريق شافه في الكارت هو نفسه اللي بينزل
  async function image(brandId, p, v) {
    if (v.d.img && v.d.artSig === v.artSig && !v.d.noPic) return v.d.img;
    const r = await render(v); if (v.d.img && v.d.artSig === v.artSig && r.noPic) return v.d.img;
    const img = await save(brandId, r.buf, v.d.by || BY), x = { img, artSig: v.artSig, noPic: r.noPic };
    await docRef(brandId, p.id).set(x, { merge: true }); Object.assign(v.d, x); return img;
  }

  // واحد بس شغال على البراند في نفس الوقت (التشغيلة الدورية، أو اتنين بيعدّلوا مع بعض)
  async function locked(brandId, fn) {
    const ref = db.doc(`${B(brandId)}/m/studio/meta/stories`), take = () => db.runTransaction(async tx => { if ((await tx.get(ref)).data()?.busy > now()) return false; tx.set(ref, { busy: now() + 8 * MIN }, { merge: true }); return true; });
    let ok = await take(); for (let i = 0; !ok && i < 8; i++) { await sleep(2500); ok = await take(); }
    if (!ok) return null;
    try { return await fn(); } finally { await ref.set({ busy: 0, at: new Date(now()).toISOString() }, { merge: true }); }
  }
  // القطعة ← «منشور»، بشرط إنها لسه «جاهز للنشر»
  async function markPublished(brandId, p, link) {
    const ref = db.doc(`${B(brandId)}/m/studio/rows/${fsPrefix(SHEET)}__${fsKey(p.id)}`), at = new Date(now()).toISOString();
    const done = await db.runTransaction(async tx => { const r = (await tx.get(ref)).data(); if (!r || r.v?.[ix('stage')] !== 'ready') return false;
      const v = COLS.map((_, i) => r.v[i] ?? ''); let log = []; try { log = JSON.parse(v[ix('log')] || '[]'); } catch { /* سجل مكسور */ }
      Object.entries({ stage: 'published', stage_since: at, updated_at: at, ...(link && !v[ix('post_link')] ? { post_link: link } : {}), log: JSON.stringify([...log, { at, by: BY, text: 'جاهز للنشر ← منشور (الستوري نزل لوحده)' }]) }).forEach(([k, x]) => { v[ix(k)] = x; });
      tx.set(ref, { s: r.s, o: r.o, v, u: (r.u || 0) + 1, t: at }); tx.set(db.collection(`${B(brandId)}/m/studio/audit`).doc(), { at, by: BY, action: 'storyPublished', ids: [ref.id] }); return true; });
    if (done) await clearNotices(`studio:${brandId}:${p.id}`).catch(() => {});
  }

  async function sync(brandId) {
    return locked(brandId, async () => {
      const w = sorted(await load(brandId)), t = now(), today = day(riyadh(t)), last = addDays(today, AHEAD), out = { scheduled: 0, cancelled: 0, published: 0, missing: 0, failed: 0 };
      const live = [...w.docs].filter(([, d]) => d.live || ((d.post || d.up) && (d.skipBy === 'list' || d.status === 'failed'))).map(([id]) => id), ready = w.cfg.on ? w.plan.filter(p => p.stage === 'ready' && day(p.publish_date) >= today && day(p.publish_date) <= last) : [];
      if (!live.length && !ready.length) return out;
      if (live.some(id => w.docs.get(id).up)) await up.refresh(brandId).catch(e => console.warn('story oneup', e.message));
      const set = async (id, d, x) => { Object.assign(d, x); await docRef(brandId, id).set(x, { merge: true }); };
      const posts = async d => Promise.all([d.post ? pub.get(d.post) : null, d.up ? up.get(d.up) : null]);
      // إلغاء من عندنا: الرقم القديم مابيتستخدمش تاني (rev). اللي بدأ ينزل خلاص بيفضل زي ما هو
      const drop = async (id, d, x = {}) => { const [a, b] = await posts(d), errs = [], open = s => /^(scheduled|draft|waiting)$/i.test(String(s || '')), gone = s => /^cancelled$/i.test(String(s || ''));
        if ((a && !open(a.status) && !gone(a.status)) || Object.values(b?.status || {}).some(s => !open(s) && !gone(s))) return false;
        if (a && open(a.status)) await pub.cancel(d.post, brandId).catch(e => errs.push(e.message)); if (b && Object.values(b.status || {}).some(open)) await up.cancel(d.up, brandId).catch(e => errs.push(e.message));
        if (errs.length) { await set(id, d, { error: errs.join(' | ').slice(0, 300) }); return false; }
        await set(id, d, { post: null, up: null, upState: null, live: false, sig: null, rev: (d.rev || 0) + 1, status: 'off', error: null, tries: 0, ...x }); out.cancelled++; return true; };

      const byKey = new Map(w.pieces.map(p => [fsKey(p.id), p])), want = new Set(ready.map(p => fsKey(p.id)));
      for (const id of live) {
        const d = w.docs.get(id), p = byKey.get(id), [a, b] = await posts(d), st = stateOf(a, b);
        // اتلغى أو فشل، وحد رجّعه أو عاد نشره من القايمة: يرجع تحت المتابعة
        if (!d.live) { if (!['scheduled', 'published'].includes(st)) continue; await set(id, d, { live: true, skip: false, skipBy: null, status: 'scheduled', error: null }); }
        if (st === 'published') { const link = Object.values(a?.targets || {}).map(x => x.url).find(Boolean) || ''; if (p) await markPublished(brandId, p, link); await set(id, d, { live: false, status: 'published', error: null }); out.published++; continue; }
        if (st === 'failed') { await set(id, d, { live: false, status: 'failed', error: [...Object.values(a?.targets || {}).map(x => x.error), ...(b?.errors || [])].filter(Boolean).join(' | ').slice(0, 300) || 'المنشور مانزلش.' }); out.failed++;
          if (b && !a && w.cfg.by) await notifyUsers([w.cfg.by], { type: 'content', key: `story:${brandId}:${id}`, brandId, link: `#/${brandId}/content`, title: '⚠️ ستوري الخطة مانزلش', body: d.error }).catch(e => console.warn('story notify', e.message)); continue; }
        // حد لغاه من قايمة «اللي اتجدول»: قراره يتحترم ومايتعملش تاني لوحده
        if (st === 'cancelled') { await set(id, d, { live: false, status: 'off', skip: true, skipBy: 'list' }); continue; }
        if (!st) { await set(id, d, { live: false, status: 'failed', error: 'المنشور اتمسح من السجل.' }); continue; }
        if (!want.has(id) || d.skip) { const started = Date.parse(d.at || 0) <= t && p?.stage === 'ready' && !d.skip && w.cfg.on; if (!started) await drop(id, d); }
      }

      if (!ready.length) return out;
      const pics = await productPics(brandId, ready.map(p => p.product)), [direct, oneup] = await Promise.all([pub.accounts(brandId), up.accounts(brandId)]), R = routes(w.cfg.nets, direct, oneup), names = [...R.direct.map(a => a.key), ...R.up.map(a => a.id)];
      const who = { email: w.cfg.by || 'system', name: BY };
      let late = 0;
      for (const p of ready) {
        const id = fsKey(p.id), d = w.docs.get(id) || {}; w.docs.set(id, d);
        if (d.skip || ['published', 'failed', 'check'].includes(d.status)) continue;
        try {
          const own = await ownFile(brandId, p), v = view(w, p, pics), date = day(p.publish_date), mates = w.plan.filter(x => day(x.publish_date) === date && ['ready', 'published'].includes(x.stage)).map(x => x.id).sort();
          const problem = own?.wait ? 'الملف المرفوع على القطعة لسه ماتجهّزش. افتح القطعة مرة، أو شيل الملف عشان ينزل بالقالب.' : own ? '' : v.missing;
          if (problem || !names.length) { if (d.live && !await drop(id, d)) continue; const error = problem || 'مفيش حساب متربوط يقبل ستوري على المنصات المختارة.';
            if (d.told !== error && w.cfg.by) await notifyUsers([w.cfg.by], { type: 'content', key: `story:${brandId}:${id}`, brandId, link: `#/${brandId}/content`, title: '⚠️ ستوري مش هينزل لوحده', body: `${date}: ${error}` }).catch(e => console.warn('story notify', e.message));
            await set(id, d, { status: 'missing', error, told: error }); out.missing++; continue; }
          const at = storyTime(date, w.cfg.hour, mates.indexOf(p.id)), sig = sigOf([own ? own.url : v.artSig, at, names]);
          if (d.live) { if (d.sig === sig) { if (d.error) await set(id, d, { error: null }); } else { if (Date.parse(d.at) - t < 5 * MIN || !await drop(id, d)) continue; } }
          if (d.live && !(d.sig === sig && ((R.direct.length && !d.post) || (R.up.length && !d.up && !d.upState)))) continue;
          if ((d.tries || 0) >= TRIES && d.sigTried === sig) continue;
          // أول مرة والميعاد عدّى النهارده: كمان شوية، وكل واحد بعد التاني بعشر دقايق
          const due = Date.parse(at + ':00+03:00'), when = riyadh(Math.max(due, t + (5 + 10 * (due < t + 5 * MIN ? late++ : 0)) * MIN)).slice(0, 16), url = own ? own.url : await image(brandId, p, v);
          const q = v.spec.question || String(p.final_idea || p.summary || 'ستوري').split('\n')[0], input = { brandId, kind: own?.kind || 'image', story: true, media: [url], title: `ستوري: ${q.split('\n')[0]}`.slice(0, 100), text: [q, ...v.spec.options.map((o, i) => `${i + 1}. ${o}`)].join('\n').slice(0, 1000), when, piece: p.id, snap: 'story' };
          await set(id, d, { sigTried: sig, tries: d.sigTried === sig ? (d.tries || 0) + 1 : 1 });
          const errs = [], base = () => ({ live: true, sig, status: 'scheduled', when: when.replace('T', ' '), at: new Date(Date.parse(when + ':00+03:00')).toISOString(), nets: [...R.direct.map(a => a.net), ...R.up.map(a => netOf(a.type))] });
          if (R.direct.length && !d.post) try { const r = await pub.schedule({ ...input, keys: R.direct.map(a => a.key) }, who, 'st' + sigOf([brandId, p.id, sig, d.rev || 0]).slice(0, 22)); await set(id, d, { ...base(), post: r.id }); } catch (e) { errs.push(e.message); }
          if (R.up.length && !d.up && !d.upState) {
            await set(id, d, { upState: 'sending' });
            try { const r = await up.schedule({ ...input, accountIds: R.up.map(a => a.id) }, who); await set(id, d, { ...base(), up: r.id, upState: null }); errs.push(...(r.errors || [])); }
            catch (e) { if (lost(e.message)) await set(id, d, { status: 'check', upState: 'check' }); else await set(id, d, { upState: null }); errs.push(e.message); }
          }
          await set(id, d, { error: errs.join(' | ').slice(0, 300) || null, ...(errs.length ? {} : { told: null }) });
          if (d.live) { out.scheduled++; await clearNotices(`story:${brandId}:${id}`).catch(() => {}); }
          if (errs.length) throw new Error(errs.join(' | '));
        } catch (e) {
          out.failed++; const error = String(e.message || e).slice(0, 300); await set(id, d, { error, ...(d.live || d.status === 'check' ? {} : { status: 'error' }) });
          if (d.told !== error && w.cfg.by) { await set(id, d, { told: error }); await notifyUsers([w.cfg.by], { type: 'content', key: `story:${brandId}:${id}`, brandId, link: `#/${brandId}/content`, title: '⚠️ ستوري الخطة ماتجدولش', body: `${day(p.publish_date)}: ${error}` }).catch(x => console.warn('story notify', x.message)); }
        }
      }
      return out;
    });
  }

  const find = (w, id) => { const p = w.plan.find(x => x.id === String(id || '')); if (!p) throw new Error('الستوري مش موجود في الخطة.'); return p; };
  const need = async (brandId, id, ov) => { const w = sorted(await load(brandId)), p = find(w, id), v = view(w, p, await productPics(brandId, [p.product]), ov); return { w, p, v }; };
  const fixed = d => { if (d?.status === 'published') throw new Error('الستوري ده نزل خلاص.'); if (d?.live && Date.parse(d.at) - now() < 5 * MIN) throw new Error('الستوري ده بينزل دلوقتي، فمش هينفع يتغيّر.'); };
  return {
    sync,
    // الكارت: ستوري الخطة من النهارده وطالع، وشكل كل واحد وحالته
    async list(brandId) {
      const w = sorted(await load(brandId)), today = day(riyadh(now())), l = w.order.map(id => w.plan.find(p => p.id === id)).filter(p => day(p.publish_date) >= today && ['ready', 'published'].includes(p.stage)).slice(0, 62);
      const [pics, direct, oneup] = await Promise.all([productPics(brandId, l.map(p => p.product)), pub.accounts(brandId), up.accounts(brandId)]), R = routes(w.cfg.nets, direct, oneup), all = routes(NETS, direct, oneup);
      const items = await Promise.all(l.map(async p => { const v = view(w, p, pics), d = v.d, own = await ownFile(brandId, p), date = day(p.publish_date), nth = l.filter(x => day(x.publish_date) === date).map(x => x.id).sort().indexOf(p.id);
        return { id: p.id, date, when: d.live ? d.when : storyTime(date, w.cfg.hour, nth).replace('T', ' '), ...v.spec, ov: d.ov || {}, hasPic: !!v.art.pic, noPic: !!d.noPic && d.artSig === v.artSig, skip: !!d.skip, status: p.stage === 'published' ? 'published' : d.skip ? 'off' : d.status || 'wait',
          error: d.error || null, missing: own ? '' : v.missing, img: own ? own.thumb || null : d.artSig === v.artSig ? d.img : null, own: !!own }; }));
      const { logo, ...cfg } = w.cfg; return { cfg, items, nets: R.direct.map(a => ({ net: a.net, name: a.name, hand: !!a.hand })).concat(R.up.map(a => ({ net: netOf(a.type), name: a.name, via: 'OneUp' }))), can: [...new Set([...all.direct.map(a => a.net), ...all.up.map(a => netOf(a.type))])] };
    },
    async art(brandId, ids) {
      const w = sorted(await load(brandId)), l = w.plan.filter(p => ids.includes(p.id)).slice(0, 4), pics = await productPics(brandId, l.map(p => p.product)), out = {};
      for (const p of l) { const v = view(w, p, pics); if (!v.missing) out[p.id] = await image(brandId, p, v); } return out;
    },
    async preview(brandId, id, ov) { const { v } = await need(brandId, id, cleanOv(ov)); if (v.missing) return { missing: v.missing }; const r = await render(v); return { buf: r.buf, noPic: r.noPic }; },
    async set(brandId, id, ov, by) { const { v, p } = await need(brandId, id), again = ['missing', 'error'].includes(v.d.status) ? { status: 'wait', error: null, told: null } : {}, x = { ov: cleanOv(ov), by, tries: 0, ...again }; fixed(v.d);
      await docRef(brandId, p.id).set(x, { mergeFields: Object.keys(x) }); },
    async skip(brandId, id, on, by) { const { v: { d }, p } = await need(brandId, id), ref = docRef(brandId, p.id); fixed(d);
      if (on) return void await ref.set({ skip: true, skipBy: by }, { merge: true });
      const st = d.live ? null : stateOf(d.post ? await pub.get(d.post) : null, d.up ? await up.get(d.up) : null);
      await ref.set({ skip: false, skipBy: null, tries: 0, error: null, ...(d.live ? {} : st === 'scheduled' ? { live: true, status: 'scheduled' } : { status: 'wait', post: null, up: null, sig: null, rev: (d.rev || 0) + 1 }) }, { merge: true }); },
    // الفاشل أو اللي مش متأكدين منه: حد بص على الحساب وقال «انشره تاني»
    async retry(brandId, id) { const { v: { d }, p } = await need(brandId, id), ref = docRef(brandId, p.id); if (!['failed', 'check', 'error'].includes(d.status)) throw new Error('مفيش حاجة واقفة في الستوري ده.');
      if (d.status === 'failed' && d.post) { await pub.retry(d.post, brandId); return void await ref.set({ live: true, status: 'scheduled', error: null }, { merge: true }); }
      if (day(p.publish_date) < day(riyadh(now()))) throw new Error('ميعاد الستوري ده عدّى. غيّر تاريخه في الخطة الأول.');
      // المباشر المتجدول بيفضل زي ما هو، واللي مش متأكدين منه بس هو اللي بيتعاد
      await ref.set({ up: null, upState: null, tries: 0, error: null, told: null, ...(d.live && d.post ? { status: 'scheduled' } : { status: 'wait', live: false, post: null, sig: null, rev: (d.rev || 0) + 1 }) }, { merge: true }); },
    async config(brandId, x, by) {
      const cur = storyCfg((await db.doc(B(brandId)).get()).data()?.modules?.content), n = {};
      if (x.on !== undefined) { n.on = x.on === true; if (n.on) n.by = by; }
      if (x.hour !== undefined) { const h = Number(x.hour); if (!Number.isInteger(h) || h < 0 || h > 23) throw new Error('الساعة مش مظبوطة.'); n.hour = h; }
      if (x.nets !== undefined) { n.nets = NETS.filter(k => (x.nets || []).includes(k)); if (!n.nets.length) throw new Error('اختار منصة واحدة على الأقل.'); }
      if (x.logo && /^https:\/\/[^\s"'<>]{5,400}$/.test(x.logo)) n.logo = x.logo;
      if (x.bgs) n.bgs = x.bgs.slice(0, 6);
      if (Object.keys(n).length) await db.doc(B(brandId)).update(Object.fromEntries(Object.entries(n).map(([k, v]) => [`modules.content.stories.${k}`, v])));
      return { ...cur, ...n };
    },
  };
}
