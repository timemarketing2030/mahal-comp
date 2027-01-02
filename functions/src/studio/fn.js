// دالة «studio»: سيرفر استوديو المحتوى جوه المنصة (بدل سيرفر الاستوديو القديم وقاعدته).
// الصفوف في brands/<b>/m/studio/rows بنفس شكل القديم { s, o, v, u } عشان النقل يبقى نسخ، والكتابة من هنا بس (القواعد قافلاها).
// كل إجراء = قراية كل الصفوف + تشغيل المنطق + كتابة التغييرات جوه transaction واحدة (بديل القفل والـ version القديم).
import { HttpsError } from 'firebase-functions/v2/https';
import { run, READ, WRITE, COLS, stageMoves, stageAfter } from './engine.js';
import { teamPlan, merge } from './team.js';
import { planSheetState, syncPlanSheet } from './sheet.js';
import { syncPlanTasks, PLAN_ACTIONS, rowsAfter } from './tasks.js';
import { rulesFor } from './times.js';
import { openRoom, pieceMoves, afterMoves, pieceAsk, pieceWrap, pieceChatId, tickEdit, readDir, readPiece } from './piece-room.js';
import { wrapLine } from '../work-chat.js';
import { modRole } from '../roles.js';
import { driveCall } from '../gdrive.js';
import { APP_ORIGINS } from '../origins.js';

const IMPORT_COLS = ['rows', 'chat', 'chatMeta', 'reads', 'results', 'settings'];
// رفع الملفات على درايف البراند بالوسيط (نفس طريقة مكتبة البلوجرز): «<فولدر المحتوى>/الاستوديو/<القطعة أو عام>/<خام|نهائي>»
async function fileAction(db, WS, brandId, action, p) {
  if (action === 'libUploadStart') {
    if (!p.name || !(p.size > 0)) throw new HttpsError('invalid-argument', 'ناقص اسم الملف أو حجمه.');
    if (p.size > 5 * 1024 ** 3) throw new HttpsError('invalid-argument', 'أكبر حجم 5 جيجا.');
    const brand = (await db.doc(`${WS}/brands/${brandId}`).get()).data() || {};
    const root = brand.storage?.content?.id || brand.storage?.folder?.id;
    if (!root) throw new HttpsError('failed-precondition', 'فولدر الدرايف للبراند ده لسه مااتعملش (الإدارة ← البراند ← الملفات والباك أب).');
    const clean = x => String(x || '').replace(/[\\/]/g, ' ').trim().slice(0, 80);
    const name = (p.id ? clean(p.id) + ' - ' : '') + clean(String(p.name).replace(/\.[A-Za-z0-9]{2,5}$/, '')) + (String(p.name).match(/\.[A-Za-z0-9]{2,5}$/) || [''])[0];
    let r;
    try { r = await driveCall(brandId, { action: 'uploadStart', folderId: root, path: ['الاستوديو', clean(p.id) || 'عام', p.sub === 'raw' ? 'خام' : 'نهائي'], name, mime: p.mime || 'application/octet-stream', size: p.size, origin: APP_ORIGINS.includes(p.origin) ? p.origin : null }); }
    catch (e) { throw new HttpsError('unavailable', 'الدرايف ماردّش: ' + e.message); }
    if (!r?.ok) throw new HttpsError('failed-precondition', r?.error || 'مقدرتش أبدأ الرفع.');
    return { data: { url: r.url, name, folder: r.folder } };
  }
  if (!/^https:\/\/www\.googleapis\.com\/upload\/drive\//.test(String(p.url || ''))) throw new HttpsError('invalid-argument', 'لينك رفع غلط.');
  const r = await driveCall(brandId, { action: 'uploadChunk', url: p.url, offset: p.offset || 0, total: p.total, data: p.data, query: !!p.query }, { timeoutMs: 240000 }).catch(e => ({ ok: false, error: e.message }));
  if (!r?.ok) throw new HttpsError('unavailable', r?.error || 'الجزء ماترفعش.');
  return { data: r };
}
// معاينة خفيفة جاية من المتصفح وقت الرفع (JPEG) بتتحفظ على المنصة، واللينك بيتحط هنا بس (مابناخدوش من الطلب). فشلها مابيوقفش تسجيل الملف
export async function storePreview(p, save, brandId, email) {
  const v = p.preview || {}; delete p.preview; delete p.thumb; delete p.view;
  if (!save) return;
  for (const k of ['thumb', 'view']) {
    if (typeof v[k] !== 'string' || !v[k] || v[k].length > 3e6) continue;
    const buf = Buffer.from(v[k], 'base64'); if (buf[0] !== 0xff || buf[1] !== 0xd8) continue;
    try { p[k] = await save(brandId, buf, email); } catch (e) { console.warn('studio preview', e.message); }
  }
}
export const STORY = ['stories', 'storyArt', 'storyDraw', 'storySet', 'storySkip', 'storyRetry', 'storyCfg', 'storyBg'];
export async function storyAction(S, brandId, action, p, { email, role, save }) {
  const can = ['approver', 'manager'].includes(role), id = String(p.id || ''), list = async () => ({ ...await S.list(brandId), canEdit: can });
  if (action === 'stories') return list();
  if (role === 'viewer') throw new HttpsError('permission-denied', 'دورك قراية بس.');
  if (action === 'storyArt') return S.art(brandId, (Array.isArray(p.ids) ? p.ids : []).map(String).slice(0, 4));
  if (!can) throw new HttpsError('permission-denied', 'ستوري الخطة للمعتمد أو مدير الاستوديو.');
  if (action === 'storyDraw') { const r = await S.preview(brandId, id, p.ov); return r.missing ? r : { img: 'data:image/jpeg;base64,' + r.buf.toString('base64'), noPic: r.noPic }; }
  if (action === 'storySet') await S.set(brandId, id, p.ov || {}, email);
  if (action === 'storySkip') await S.skip(brandId, id, p.on === true, email);
  if (action === 'storyRetry') await S.retry(brandId, id);
  if (action === 'storyCfg') await S.config(brandId, { on: p.on, hour: p.hour, nets: p.nets, logo: p.logo }, email);
  if (action === 'storyBg') {
    const bgs = (await S.list(brandId)).cfg.bgs;
    if (p.remove) await S.config(brandId, { bgs: bgs.filter(u => u !== p.remove) }, email);
    else { const buf = Buffer.from(String(p.data || '').slice(0, 6e6), 'base64'); if (buf[0] !== 0xff || buf[1] !== 0xd8) throw new Error('الخلفية لازم تبقى صورة.'); if (bgs.length >= 6) throw new Error('أكتر عدد 6 خلفيات. امسح واحدة الأول.');
      await S.config(brandId, { bgs: [...bgs, await save(brandId, buf, email)] }, email); }
  }
  // التعديل بيوصل للمتجدول على طول. ولو النشر نفسه فيه مشكلة بتظهر على الستوري في القايمة
  const busy = await S.sync(brandId).then(r => !r, e => { console.warn('story sync', e.message); return false; });
  return { ...await list(), busy };
}
const okId = id => typeof id === 'string' && id.length > 0 && id.length <= 400 && !id.includes('/') && !/^\.+$/.test(id);

// autoIdeas: مقترحات المنصة (ideas.js)، للمعتمد ومدير القسم من زرار «اقترح دلوقتي»
export function studioHandler(db, WS, notifyUsers, autoIdeas = null, clearNotices = async () => 0, results = null, savePreview = null, drive = driveCall, stories = null) {
  return async req => {
    const email = req.auth?.token?.email?.toLowerCase();
    if (!email || !req.auth.token.email_verified) throw new HttpsError('unauthenticated', 'لازم تسجّل دخول.');
    const { brandId, action, payload } = req.data || {};
    if (!brandId || typeof action !== 'string') throw new HttpsError('invalid-argument', 'ناقص البراند أو الإجراء.');
    const m = (await db.doc(`${WS}/members/${email}`).get()).data();
    const role = modRole(m, brandId, 'content');
    if (!role) throw new HttpsError('permission-denied', 'مالكش صلاحية على استوديو المحتوى في البراند ده.');
    const base = `${WS}/brands/${brandId}/m/studio`;

    // نقل الداتا من الاستوديو القديم (مدير النظام بس): دفعات مستندات بنفس المعرّف، من غير مسح أي حاجة
    if (action === 'import') {
      if (!(m.isAdmin || m.isOwner)) throw new HttpsError('permission-denied', 'النقل لمدير النظام بس.');
      const col = payload?.col, docs = Array.isArray(payload?.docs) ? payload.docs : [];
      if (!IMPORT_COLS.includes(col) || docs.length > 400 || docs.some(d => !okId(d?.id))) throw new HttpsError('invalid-argument', 'دفعة نقل مش مظبوطة.');
      const batch = db.batch();
      for (const { id, ...data } of docs) batch.set(db.doc(`${base}/${col}/${id}`), data);
      await batch.commit();
      await db.doc(`${base}/meta/import`).set({ [col]: { at: new Date().toISOString(), by: email } }, { merge: true });
      return { ok: true, written: docs.length };
    }

    if (action === 'libUploadStart' || action === 'libUploadChunk') {
      if (role === 'viewer') throw new HttpsError('permission-denied', 'دورك قراية بس.');
      return fileAction(db, WS, brandId, action, payload || {});
    }
    if (action === 'autoIdeas') {
      if (!autoIdeas || !['approver', 'manager'].includes(role)) throw new HttpsError('permission-denied', 'الاقتراح للمعتمد أو مدير القسم.');
      try { return { data: await autoIdeas(brandId, email) }; } catch (e) { throw new HttpsError('failed-precondition', String(e.message || e).slice(0, 300)); }
    }
    // نتائج المنشورات (results.js): سحب الأرقام دلوقتي، وربط منشور بقطعة باليد
    if (action === 'resultsSync' || action === 'resultsLink') {
      if (!results || role === 'viewer') throw new HttpsError('permission-denied', 'دورك قراية بس.');
      const key = String(payload?.key || ''), piece = payload?.piece == null ? null : String(payload.piece);
      if (action === 'resultsLink' && (!/^[a-z]+:[\w.-]{1,150}$/.test(key) || (piece !== null && !/^[\w-]{1,60}$/.test(piece)))) throw new HttpsError('invalid-argument', 'المنشور أو القطعة مش محددين.');
      try { return { data: action === 'resultsSync' ? await results.sync(brandId) : await results.link(brandId, key, piece, email) }; } catch (e) { throw new HttpsError('failed-precondition', String(e.message || e).slice(0, 300)); }
    }
    // ستوري الخطة (stories.js): الشاشة بتاخد القايمة والصور، والتعديل والتشغيل للمعتمد ومدير القسم
    if (STORY.includes(action)) {
      if (!stories) throw new HttpsError('unimplemented', 'مش متاح.');
      try { return { data: await storyAction(stories, brandId, action, payload || {}, { email, role, save: savePreview }) }; } catch (e) { if (e instanceof HttpsError) throw e; throw new HttpsError('failed-precondition', String(e.message || e).slice(0, 300)); }
    }
    const people = async () => (await db.collection(`${WS}/members`).get()).docs.map(d => ({ ...d.data(), email: d.id }));
    const putTeam = (tx, plan) => { const t = new Date().toISOString(); for (const { id, ...r } of plan) tx.set(db.doc(`${base}/rows/${id}`), { ...r, t }); };
    // فريق الاستوديو من أدوار المنصة (team.js): الإدارة بتناديها بعد أي تغيير دور، والشاشة أول ما حد ليه دور ومالوش صف يفتحها
    if (action === 'teamSync') {
      const members = await people();
      const n = await db.runTransaction(async tx => {
        const rows = (await tx.get(db.collection(`${base}/rows`))).docs.map(d => ({ id: d.id, ...d.data() }));
        const plan = teamPlan(rows, members, brandId, COLS); putTeam(tx, plan); return plan.length;
      });
      return { data: { changed: n } };
    }
    // شات القطعة جوه كارتها
    if (action === 'room') {
      if (role === 'viewer') throw new HttpsError('permission-denied', 'دورك قراية بس.');
      try { return { data: await openRoom({ db, WS, drive }, brandId, String(payload?.id || ''), email) }; } catch (e) { throw new HttpsError('failed-precondition', String(e.message || e).slice(0, 300)); }
    }
    if (action === 'editTick') {
      if (role === 'viewer') throw new HttpsError('permission-denied', 'دورك قراية بس.');
      try { return { data: await tickEdit({ db, WS }, brandId, payload || {}, { email, name: m.name || email }) }; } catch (e) { throw new HttpsError('failed-precondition', String(e.message || e).slice(0, 300)); }
    }
    if (!READ.includes(action) && !WRITE.includes(action)) throw new HttpsError('invalid-argument', 'إجراء غير معروف');
    if (WRITE.includes(action) && role === 'viewer') throw new HttpsError('permission-denied', 'دورك قراية بس.');
    if (action === 'libAdd' && payload) await storePreview(payload, savePreview, brandId, email);
    const brand = (await db.doc(`${WS}/brands/${brandId}`).get()).data() || {};
    const general = PLAN_ACTIONS.includes(action) ? (await db.doc(WS).get()).data()?.planRules || {} : {};
    const opts = { friday: !!brand.modules?.content?.planFriday, content: rulesFor(general, brand.modules?.content) };
    // شغل متسلّم بفولدر درايف: ملفاته بتتجاب قبل الطلب عشان العلامات تتربط بصورها
    const asked = ['sendBack', 'pieceEdit'].includes(action) && okId(payload?.id) ? await readPiece({ db, WS }, brandId, payload.id) : null, dir = asked ? await readDir({ db, WS, drive }, brandId, asked, email) : [];
    const out = await db.runTransaction(async tx => {
      const snap = await tx.get(db.collection(`${base}/rows`));
      let docs = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      // أول إجراء في براند جديد أو من عضو لسه مضاف: الفريق والشيتات الأساسية بيتعملوا هنا
      const plan = docs.some(d => d.id === 'team__' + email) && docs.some(d => d.id === 'ideas__#head') ? [] : teamPlan(docs, await people(), brandId, COLS);
      docs = merge(docs, plan);
      // التعديل = بنود، والعلامات على الصور معاهم. والاعتماد بياخد ملخصها في السجل. الاتنين بيتحسبوا هنا مش من المتصفح
      const ask = ['sendBack', 'pieceEdit'].includes(action) && payload?.id ? pieceAsk(docs, payload, dir) : null;
      const room = action === 'advance' && payload?.id ? (await tx.get(db.doc(`${WS}/chats/${pieceChatId(brandId, payload.id)}`))).data() : null, wrap = room ? pieceWrap(room, docs, payload.id) : null;
      const r = run(docs, action, ask ? { ...payload, note: ask.note } : action === 'advance' ? { ...payload, wrap: wrap ? wrapLine(wrap) : '' } : payload, email, opts);
      if (!r.ok) return r;
      r.ask = ask; r.wrap = wrap;
      putTeam(tx, plan.filter(p => !r.changes.some(c => c.id === p.id)));
      const t = new Date().toISOString();
      for (const c of r.changes) {
        const ref = db.doc(`${base}/rows/${c.id}`);
        if (c.op === 'del') tx.delete(ref); else tx.set(ref, { s: c.s, o: c.o, v: c.v, u: (c.u || 0) + 1, t });
      }
      if (r.changes.length) tx.set(db.collection(`${base}/audit`).doc(), { at: t, by: email, action, ids: r.changes.map(c => c.id).slice(0, 20) });
      r.moves = stageMoves(docs, r.changes, email);
      r.stageAfter = stageAfter(r.changes);
      r.pieces = pieceMoves(docs, r.changes); r.crew = docs.filter(d => d.s === 'الفريق');
      if (r.changes.length && PLAN_ACTIONS.includes(action)) r.after = rowsAfter(docs, r.changes);
      return r;
    });
    if (!out.ok) throw new HttpsError(out.error === 'NEED_SERVER' ? 'unimplemented' : 'failed-precondition', out.error === 'NEED_SERVER' ? 'الإجراء ده لسه بيتنقل للمنصة.' : out.error);
    // القطعة اتحركت (اعتمدها أي حد أو رجّعها): إشعار «مستنياك» القديم بيتشال من عند كل اللي كان عليهم الدور، قبل إشعار المرحلة الجديدة
    if (clearNotices && out.pieces?.length) try { await Promise.all(staleNotices(brandId, out.pieces, out.crew).map(k => clearNotices(k))); } catch (e) { console.warn('studio clear', e.message); }
    // شات القطعة بيتقفل مع الاعتماد، والتعديل بينزل مهمة عند الموظف وبتتقفل لما يسلّم
    if (notifyUsers && out.pieces?.length) try { if ((await afterMoves({ db, WS, notifyUsers, clearNotices, drive }, { brandId, action, payload: out.ask ? { ...payload, note: out.ask.note } : payload, moves: out.pieces, rows: out.crew, email, ask: out.ask, wrap: out.wrap })).told) out.moves = []; } catch (e) { console.warn('piece edits', e.message); }
    // إشعار «جالك شغل» للي عليه الدور في المرحلة الجديدة (جرس المنصة والموبايل). لو أكتر من 5 قطع في إجراء واحد (زي رفع خطة) يتجمعوا في إشعار واحد.
    if (notifyUsers && out.moves?.length) {
      const link = { brandId, link: `#/${brandId}/content` };
      try {
        if (out.moves.length > 5) {
          const by = {}; for (const mv of out.moves) for (const e of mv.to) (by[e] ||= []).push(mv);
          for (const [e, l] of Object.entries(by)) await notifyUsers([e], { type: 'content', title: `🎬 ${l.length} قطعة مستنياك في الاستوديو`, body: l[0].label, ...link, key: `studio:bulk:${brandId}:${e}` }, email);
        } else for (const mv of out.moves) await notifyUsers(mv.to, { type: 'content', title: `🎬 ${mv.label}: ${mv.id}`, body: mv.title, ...link, key: `studio:${brandId}:${mv.id}` }, email);
      } catch (e) { console.warn('studio notify', e.message); }
    }
    // مهام الخطة في تودو كل واحد (بميعادها) بتتحدّث مع كل تسليم أو إرجاع أو توزيع
    if (notifyUsers && out.after) await syncPlanTasks({ db, WS, notifyUsers, clearNotices }, brandId, brand, out.after, new Date(Date.now() + 3 * 36e5).toISOString().slice(0, 10), general).catch(e => console.warn('plan tasks', e.message));
    // شيت الخطة على جوجل شيت: الحالة والقفل بعد الاعتماد
    if (action === 'planUpload' || action === 'planDecide') {
      try { const r = await syncPlanSheet(db, WS, brandId, payload?.month, planSheetState(action, payload, out.stageAfter)); if (r && !r.ok) console.warn('plan sheet state', r.error); }
      catch (e) { console.warn('plan sheet state', e.message); }
    }
    return { data: out.data ?? null, changed: out.changes.length, folders: out.folders };
  };
}
