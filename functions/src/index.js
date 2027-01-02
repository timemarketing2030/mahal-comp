// السيرفر (Cloud Functions). بيتنشر لما مشروع Firebase على Blaze يبقى جاهز.
// كل موصّل بيستقبل تنبيهات منصته على /hooks/<connector>/<brandId> ويكتب الطلب الموحّد.
import { memberLang } from './lang.js';
import { salesSyncData } from './sales-sync.js';
import { wooSales, wooTool, wooClient, wooSecret } from './sales-woo.js';
import { cleanReport, formatReport, dueKinds } from './sales-reports.js';
import { runSync, libraryItems, updateTplRank } from './sales-write.js';
import { salesReader, salesFs, nativeFs, salesOn, salesNative, salesSource, syncMode, readError, attrRows, adminRows, recordAttr, readNumbers, extNotice } from './sales-db.js';
import { salesMoveHandler } from './sales-move.js';
import { libFiles, folderIdOf } from './reviews-lib.js';
import { onRequest, onCall, HttpsError } from 'firebase-functions/v2/https';
import { initializeApp } from 'firebase-admin/app';
import { getStorage } from 'firebase-admin/storage';
import { getFirestore, FieldValue, FieldPath } from 'firebase-admin/firestore';
import { createHmac, timingSafeEqual, randomBytes, randomUUID, createHash } from 'node:crypto';
import { lookup as dnsLookup } from 'node:dns';
import * as nodeHttp from 'node:http';
import * as nodeHttps from 'node:https';
import * as cs from './csbot.js';
import * as mcp from './csbot-mcp.js';
import * as rafd from './csbot-rafd.js';
import { normalizeWooOrder } from './normalize/woocommerce.js';
import { normalizeSallaOrder, pickupChecks } from './normalize/salla.js';
import { transactionsFor, hashPhone } from './normalize/order.js';
import { TESTERS } from './connectors/index.js';
import { siteHook, siteUrl, SITE } from './custom-site.js';
import { hungerHook, hungerAppAct, APP_DOC as HUNGER_APP } from './hungerstation.js';
import { syncChannel, syncAll, blockedByHost, canSync, readShared, resolveSecret, sallaQuick } from './sync.js';
import * as acc from './accounting.js';
import { DAILY_APPS } from './daily-model.js';
import { orderOrigin } from './order-origin.js';
import { ttsAuthUrl, ttsExchange, ttsShops } from './tiktok-shop.js';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { relayCall, sallaGet } from './salla-http.js';
import { brandCall, driveCall } from './gdrive.js';
import { brandDrive } from './brand-drive.js';
import { APP_ORIGINS } from './origins.js';
import { SSO_APPS, mintFor, verifyFor } from './sso.js';
import { boardConfig, boardCall, allowed, saveSnapshot } from './fulfillment.js';
import { addPickups, sweepPickups, actPickup, getPickup } from './pickups.js';
import { listPickups, pickupView } from './pickup-view.js';
import { channelRules, noteKey, CARRIERS } from './channel-issue-model.js';
import { slimItems } from './item-options.js';
import { factoryHandlers } from './factory.js';
import { attach, openJobs } from './factory-model.js';
import { packingHandlers, sendToPack, outsideOrders, packersOf, rowOf, repack } from './packing.js';
import { sallaLines, orderReceipt, addToBundle, bundledRefs, listBundles, closeBundle, bundleLabels, setLabel, bundleInvoices, collectIssued, bundleGifts, amazonPrep, channelPrep, CHANNEL_PREP, PREP_OPEN, channelBoard, addChannelOrders, setPayOk, channelShip, channelPlan, prepOrderUrl, setInvoice, orderInvoice, amazonConfirm, bundleOriginalInvoices, originalInvoices } from './bundles.js';
import { DECISIONS, HANDOFFS, ADDRESS_KINDS, kindOf, handoffMap, handoffView, handoffTasks, sameOrder, CHANNEL_TODO, handoffPeople, addressProblem } from './handoff.js';
import { sallaOrderByRef, pendingOnSalla, issueOnSalla, lowBalanceRefs, relay as sallaRelay, salla as sallaCall } from './salla-issue.js';
import { sallaTool } from './salla-tools.js';
import { sallaEvent, sallaVerified, fetchSallaOrder, saveSallaOrder, forwardHook, healthRef } from './salla-live.js';
import { mirrorToken } from './salla-token.js';
import { legacyOn, notesCol, forwardRef, linkStatus, saveLink, setLegacy, sallaGuard } from './salla-admin.js';
import { purgePlatformPii } from './platform-pii.js';
import { makeNotifier, makeClearer, recipients, pushErrorText, pushNudgeTargets, PUSH_TASK, PUSH_STEPS } from './notify.js';
import * as ai from './assistant.js';
import { teamWork } from './team-work-fn.js';
import { stripHtml as prodStrip } from './products.js';
import * as P from './products.js';
import { registerWooHooks, isWooPing } from './connectors/woo-hooks.js';
import { modRole, anyRole, canConnect } from './roles.js';
import { traitsSetup } from './brand-traits.js';
import { BRAND_ID, brandSetupHandler, claim, visibleTo, pickable, hasBrandOwner, seoTaken } from './brand-setup.js';
import { invoiceSetup } from './invoice-store.js';
import { passkeyHandlers } from './passkey.js';
import * as chat from './chat.js';
import { applyShare, shareable, shareNotice } from './shared-todo.js';
import { applySupport, checkSupportFile, isSupport, supportPreview } from './support.js';
import { gotPatch, stageTimes, selfClosed, needsOk, taskFlow, roasView } from './task-stage.js';
import { canStart, canHoldKids, withKid, linkBlock, MAX_KIDS } from './task-link.js';
import { isTaskId, logView, diffLog, nextLog, autoTask, editBlock, editPatch, assignPatch, cancelPatch, restorePatch, restoreBlock } from './task-edit.js';
import { judgeStep, followFor, followBlock, execBlock, crewPeople, crewReset, execFollow, talkBlock, talkTo, onTeam, teamLeft, teamDone, teamBlock, teamPeople, teamPatch, partPatch, roomPeople, doesTask } from './task-crew.js';
import { PART, MAX_TASK_FILES, MAX_THUMB, partsOf, attachBlock, fileBlock, cleanUrl, urlBlock, driveRef, pullBlock, addPulled, addFile, submitFiles, reworkFiles, reviewersOf, filesView } from './task-files.js';
import * as calls from './calls.js';
import { passwordHandlers } from './password.js';
import { phoneHandlers } from './phone.js';
import { brandTeamHandlers } from './brand-team.js';
import { accountHandlers } from './account.js';
import { isPhoneMember } from './phone-model.js';
import { getAuth } from 'firebase-admin/auth';
import { loadRules, isFridayRiyadh, canIssue as canIssueRule, ISSUE_COMMANDS } from './rules.js';
import { pullChannel, pushChannel, fetchDriveImages, uploadDriveImage, SUPPORTED as PRODUCT_CHANNELS } from './products-sync.js';
import { syncBrandCosts, serverEmail } from './costs-sync.js';
import { canImages, loadCfg as journeyCfg } from './journey-fn.js';
import * as J from './journey.js';
import { channelMeta } from './channel-meta.js';
import { prepImages } from './prep-media.js';
import { loadAiConfig } from './ai-config.js';
import { setItemName, setOurNames } from './item-names.js';
import { CH_NAME } from './channel-issue-model.js';
import * as adsApi from './ads-oauth.js';
import * as oneupApi from './oneup.js';
import * as social from './social.js';
import * as pub from './social-publish.js';
import { studioHandler } from './studio/fn.js';
import { storyRunner } from './studio/stories.js';
import { drawStory } from './studio/story-art.js';
import { lightMaker, pieceRefs } from './studio/light.js';
import { piecePing, pieceHref } from './piece-chat.js';
import { COLS, STAGES, fsKey } from './studio/engine.js';
import { askOf, editsLeft, editsOf, lightFile, verText, verWork, wrapLine, wrapOf } from './work-chat.js';
import { workRoom } from './work-room.js';
import { resultsRunner } from './studio/results.js';
import { ideasRunner, ideaCfg, ideasDue } from './studio/ideas.js';
import { storeReports as makeStoreReports, aggregateStore } from './store-reports.js';
import { studioDaily } from './studio/tasks.js';
import { lander } from './task-land-fn.js';
import { landView, SLOTS, isSite, slotName } from './task-land.js';
import { linkFiles, pullBytes } from './drive-pull.js';
import { workRows, workWindow, withDoc, studioRow } from './task-work.js';
import { dueRules, defaultDue, fillDue, askDue, moveDue, reworkDue, canSetDue, fixedDue, dueView } from './task-due.js';
import { planSheetHandler } from './studio/sheet.js';
import { siteOf, seoReport, errorText as seoError, GSC_SCOPE, GA_SCOPE, gaPropertyOf, gaReport, gaRun, gaErrorText, gscQuery } from './seo.js';
import * as SI from './seo-insights.js';
import { wpAuthReturn } from './seo-posts-fn.js';
import { rulesOf as seoRulesOf } from './checks.js';
import { adsAggregate, salesAggregate, applyOverrides, attribute, utmKey, totals as adsTotals } from './ads-dash.js';
import dns from 'node:dns';
// سلة بتقفل التطبيق على عناوين جوجل، وعنوان IPv6 بتاع السيرفر مش بيتعرف. نخرج بـ IPv4.
dns.setDefaultResultOrder('ipv4first');

initializeApp();
const db = getFirestore('mahal'); // قاعدة Firestore المنفصلة للمنصة
db.settings({ ignoreUndefinedProperties: true }); // حقول ناقصة من المنصات ماتوقفش الكتابة
const WS = 'workspaces/mahal';

// الأسرار (مفاتيح كل براند) في workspaces/mahal/secrets/<brandId>_<connector> — القواعد مانعة أي قراءة من المتصفح
const secret = async (brandId, connector) => (await db.doc(`${WS}/secrets/${brandId}_${connector}`).get()).data() || {};

const NORMALIZERS = {
  woocommerce: { normalize: normalizeWooOrder, verify: (req, s) => sig(req.rawBody, s.webhookSecret, req.get('x-wc-webhook-signature'), 'base64') },
  salla: { normalize: normalizeSallaOrder, verify: (req, s) => sallaVerified(k => req.get(k), s, given => sig(req.rawBody, s.webhookSecret, given, 'hex')), unwrap: b => b.data },
};

function sig(body, key, given, enc) {
  if (!key || !given) return false;
  const want = createHmac('sha256', key).update(body).digest(enc);
  return want.length === given.length && timingSafeEqual(Buffer.from(want), Buffer.from(given));
}

export const hooks = onRequest({ region: 'europe-west1', timeoutSeconds: 180 }, async (req, res) => {
  // بيشتغل من لينك الدالة (/salla/ajdad) أو من الاستضافة (/hooks/salla/ajdad)
  const parts = req.path.split('/').filter(Boolean);
  if (parts[0] === 'hooks') parts.shift();
  // ووكومرس «اربط بضغطة»: بعد ما المدير يوافق في ووردبريس، ووكومرس بيبعت المفاتيح هنا لوحده
  // منصات الإعلانات بترجع هنا بعد موافقة المدير (OAuth)، بكود بنبدّله بتوكن
  if (parts[0] === 'oauth') {
    let back = '', soc = false, drv = false;
    try {
      const st = await oauthState(String(req.query.state || ''));
      back = st.scope ? `#/${st.scope}/brandadmin` : `#/${st.brandId || ''}/admin`; soc = st.platform.startsWith('social:'); drv = st.platform === 'drive';
      if (req.query.error || !req.query.code) throw new Error(String(req.query.error_description || req.query.error || 'مفيش موافقة'));
      if (st.platform.startsWith('social:')) { const n = await socialFinish(st, String(req.query.code)); res.redirect(`${APP_URL}?soc=ok&n=${n}${back}`); return; }
      if (drv) { const n = await bdrive.finish(st, String(req.query.code)); res.redirect(`${APP_URL}?drive=ok${n.moving ? '&moving=1' : ''}${back}`); return; }
      const r = await adConnect(st.platform, String(req.query.code), st.by, st.scope || null);
      res.redirect(`${APP_URL}?ads=ok&p=${st.platform}&n=${r.accounts}${back}`);
    } catch (e) { console.error('oauth', e.message); res.redirect(`${APP_URL}?${drv ? 'drive' : soc ? 'soc' : 'ads'}=err&m=${encodeURIComponent(String(e.message).slice(0, 150))}${back}`); }
    return;
  }
  // رجوع موافقة ووردبريس على تعديل المقالات من المنصة
  if (parts[0] === 'wp-auth') { res.set('Referrer-Policy', 'no-referrer'); res.redirect(await wpAuthReturn(req.query, APP_URL)); return; }
  // ملفات النشر المباشر: المنصات بتسحبها من هنا وقت النشر
  if (parts[0] === 'media') {
    try { await pub.serveMedia(parts.slice(1), req, res, { bucket: getStorage().bucket(CHAT_BUCKET), getPost: async id => (await db.doc(`${WS}/socialPosts/${id}`).get()).data(), getCfg: async () => (await socCfg.get()).data() }); }
    catch (e) { console.error('media', e.message); if (!res.headersSent) res.status(500).end(); else res.destroy(); }
    return;
  }
  // جسر مساعد خدمة العملاء: /hooks/csbot/<brandId>/<pull|push|ack> بمفتاح البراند في x-mahal-key
  // رجوع ربط مساعد الشات (OAuth) بعد موافقة المدير
  if (parts[0] === 'csbot-oauth') {
    let back = '';
    try {
      const st = await csOauthState(String(req.query.state || ''));
      back = `#/${st.brandId}/${CS}`;
      if (req.query.error || !req.query.code) throw new Error(String(req.query.error_description || req.query.error || 'مفيش موافقة'));
      await csOauthFinish(st, String(req.query.code));
      res.redirect(`${APP_URL}?csbot=ok${back}`);
    } catch (e) { console.error('csbot-oauth', e.message); res.redirect(`${APP_URL}?csbot=err&m=${encodeURIComponent(String(e.message).slice(0, 150))}${back}`); }
    return;
  }
  // رجوع ربط تقارير المتجر (زيارات وخطوات الشراء في قسم الإعلانات)
  if (parts[0] === 'store-reports') {
    let back = '';
    try {
      const st = await reports.takeState(String(req.query.state || '')); back = `&b=${st.brandId}#/${st.brandId}/admin`;
      if (req.query.error || !req.query.code) throw new Error(String(req.query.error_description || req.query.error || 'مفيش موافقة'));
      await reports.finish(st, String(req.query.code)); res.redirect(`${APP_URL}?reports=ok${back}`);
    } catch (e) { console.error('store-reports', e.message); res.redirect(`${APP_URL}?reports=err&m=${encodeURIComponent(String(e.message).slice(0, 150))}${back}`); }
    return;
  }
  if (parts[0] === 'csbot') {
    try { await csbotBridge(parts[1], parts[2], req, res); }
    catch (e) { console.error('csbot', e); if (!res.headersSent) res.status(500).json({ error: String(e.message || e).slice(0, 200) }); }
    return;
  }
  // تيك توك شوب بيرجع هنا بعد موافقة صاحب المتجر (code + state)
  if (parts[0] === 'tts-auth') {
    let back = '';
    try {
      const pref = db.doc(`${WS}/secrets/_ttsauth_${String(req.query.state || '').replace(/[^0-9a-f]/g, '').slice(0, 40)}`);
      const p = (await pref.get()).data();
      await pref.delete().catch(() => {});
      if (!p || p.exp < Date.now()) throw new Error('الموافقة اتأخرت. دوس «اربط بضغطة» تاني.');
      back = `&b=${p.brandId}#/${p.brandId}/admin`;
      if (!req.query.code) throw new Error(String(req.query.error || 'مفيش موافقة'));
      const r = await ttsConnect(p, String(req.query.code));
      res.redirect(`${APP_URL}?ch=ok&n=${encodeURIComponent(r.account)}${back}`);
    } catch (e) { console.error('tts-auth', e.message); res.redirect(`${APP_URL}?ch=err&m=${encodeURIComponent(String(e.message).slice(0, 150))}${back}`); }
    return;
  }
  if (parts[0] === 'wc-auth') {
    try { await wooAuthorize(req.body || {}); res.send('ok'); }
    catch (e) { console.error('wc-auth', e.message); res.status(400).send('rejected'); }
    return;
  }
  // هنقرستيشن: عنوان واحد لكل البراندات، والبراند من رقم الفرع جوه اللينك
  if (parts[0] === 'hungerstation') {
    try { const r = await hungerHook({ db, WS, parts: parts.slice(1).map(x => decodeURIComponent(x)), method: req.method, body: req.body, authorization: req.get('authorization') }); res.status(r.status).json(r.body); }
    catch (e) { console.error('hungerstation', e.message); res.status(500).json({ message: 'retry' }); } // بيعيدوا الإرسال
    return;
  }
  // موقع برمجة خاصة: الموقع نفسه بيبعت الطلب موقّع بمفتاح البراند
  if (parts[0] === SITE) {
    try { const r = await siteHook({ db, WS, brandId: parts[1], idx: Math.max(0, Math.min(40, parseInt(req.query.i, 10) || 0)), method: req.method, raw: req.rawBody, body: req.body, signature: req.get('x-mahal-signature') }); res.status(r.status).json(r.body); }
    catch (e) { console.error(SITE, parts[1], e.message); res.status(500).json({ ok: false, error: 'retry' }); }
    return;
  }
  const [connector, brandId] = parts;
  const n = NORMALIZERS[connector];
  if (!n || !brandId) return res.status(404).send('unknown');
  // سلة (Easy Mode): لما التطبيق يتثبت على المتجر، سلة بتبعت التوكن هنا لوحدها، فمحدش بيكتب مفاتيح.
  if (connector === 'salla' && req.body?.event === 'app.store.authorize') {
    try { await sallaAuthorize(brandId, req.body); res.send('ok'); }
    catch (e) { console.error(e); res.status(400).send('rejected'); }
    return;
  }
  if (connector === 'woocommerce' && isWooPing(req)) return res.send('ok');
  // قناة تانية من نفس النوع في البراند: ?i=<رقمها> (السر بتاعها <brand>_<connector>_<i>)
  const idx = Math.max(0, Math.min(20, parseInt(req.query.i, 10) || 0));
  const s = (await db.doc(`${WS}/secrets/${brandId}_${connector}${idx ? '_' + idx : ''}`).get()).data() || {};
  if (!n.verify(req, s)) {
    if (connector === 'salla' && (await db.doc(`${WS}/brands/${brandId}`).get()).exists) { // يبان في «الإدارة» وقت التحويل (كتابة كل 5 دقايق بالكتير)
      const h = healthRef(db, WS, brandId), last = (await h.get()).data()?.hookRejectedAt;
      if (!last || Date.now() - Date.parse(last) > 5 * 60e3) await h.set({ hookRejectedAt: new Date().toISOString() }, { merge: true });
    }
    return res.status(401).send('bad signature');
  }
  if (connector === 'salla') {
    try { await sallaHook(brandId, idx, req); res.send('ok'); }
    catch (e) { console.error('salla hook', brandId, req.body?.event, e.message); res.status(500).send('retry'); } // سلة بتعيد التنبيه
    return;
  }

  const brand = (await db.doc(`${WS}/brands/${brandId}`).get()).data();
  const ch = brand?.channels?.[idx]?.type === connector ? brand.channels[idx] : brand?.channels?.find(c => c.type === connector);
  const order = await n.normalize(n.unwrap ? n.unwrap(req.body) : req.body, { brandId, metaMap: ch?.metaMap || {} });

  const batch = db.batch();
  batch.set(db.doc(`${WS}/brands/${brandId}/orders/${order.id}`), order, { merge: true });
  for (const t of transactionsFor(order)) batch.set(db.doc(`${WS}/brands/${brandId}/transactions/${t.id}`), t, { merge: true });
  batch.set(db.collection(`${WS}/events`).doc(), { type: 'order.upserted', brandId, connector, orderId: order.id, status: order.status, at: new Date() });
  await batch.commit();
  res.send('ok');
});

// تنبيه سلة (متأكد من توقيعه): نسخة للوحة القديمة لو لسه شغالة، والطلب نفسه بيتقري من سلة ويتحفظ. أي حدث مالوش طلب بيتساب.
async function sallaHook(brandId, idx, req) {
  const [brand, fwd] = await Promise.all([db.doc(`${WS}/brands/${brandId}`).get().then(d => d.data()), forwardRef(db, WS, brandId).get().then(d => d.data())]);
  const ch = brand?.channels?.[idx]?.type === 'salla' ? brand.channels[idx] : brand?.channels?.find(c => c.type === 'salla');
  const save = async () => {
    const ev = sallaEvent(req.body);
    if (ev.kind !== 'order' || !ch?.secretKey) return;
    const s = await resolveSecret((await db.doc(`${WS}/secrets/${ch.secretKey}`).get()).data());
    if (!s?.accessToken) throw new Error('no token');
    const det = await fetchSallaOrder(url => sallaGet(url, s.accessToken), ev.orderId);
    if (!det) return;
    const batch = db.batch(); await saveSallaOrder(db, WS, brandId, ch, det, batch); await batch.commit();
  };
  const [f, r] = await Promise.all([forwardHook(fwd?.url, req.rawBody, { 'x-salla-signature': req.get('x-salla-signature') || '' }), save().then(() => null, e => e)]);
  const at = new Date().toISOString();
  await healthRef(db, WS, brandId).set({ hookAt: at, ...(f ? f.ok ? { forwardAt: at, forwardError: null } : { forwardError: f.error } : {}) }, { merge: true }).catch(e => console.warn('salla health', e.message));
  if (r) throw r;
}

// ─────────── ربط منصة لبراند ───────────
// المتصفح بيبعت المفاتيح مرة واحدة هنا. السيرفر بيجرّبها، يحفظها في secrets (محدش يقراها من المتصفح)،
// ويكتب في البراند الحالة ونتيجة التجربة بس.
async function requireAdmin(auth) {
  const email = auth?.token?.email?.toLowerCase();
  if (!email || !auth.token.email_verified) throw new HttpsError('unauthenticated', 'لازم تسجّل دخول.');
  const m = (await db.doc(`${WS}/members/${email}`).get()).data();
  if (!m?.isAdmin) throw new HttpsError('permission-denied', 'الربط لمدير النظام بس.');
  return email;
}

// الربط من جوه براند: مدير النظام، أو مالك البراند ده في براندُه بس (brand-setup.js). admin = مدير نظام
async function requireConnector(auth, brandId) {
  const email = auth?.token?.email?.toLowerCase();
  if (!email || !auth.token.email_verified) throw new HttpsError('unauthenticated', 'لازم تسجّل دخول.');
  if (!BRAND_ID.test(String(brandId || ''))) throw new HttpsError('invalid-argument', 'البراند مش معروف.');
  const m = (await db.doc(`${WS}/members/${email}`).get()).data();
  if (!canConnect(m, String(brandId))) throw new HttpsError('permission-denied', 'الربط لمالك البراند أو مدير النظام بس.');
  return { email, name: m.name || email, admin: m.isAdmin === true };
}

export const connectChannel = onCall({ region: 'europe-west1', timeoutSeconds: 300 }, async req => {
  const { email, admin } = await requireConnector(req.auth, req.data?.brandId);
  const { brandId, index, fields } = req.data || {};
  const ref = db.doc(`${WS}/brands/${brandId}`);
  const brand = (await ref.get()).data();
  const ch = brand?.channels?.[index];
  if (!ch) throw new HttpsError('not-found', 'القناة مش موجودة.');
  const test = TESTERS[ch.type];
  if (!test) throw new HttpsError('unimplemented', 'الربط بالـ API للمنصة دي لسه بيتبني.');

  // «استخدم المفتاح المحفوظ»: نقرا مفتاح المنصة اللي نظام قديم في نفس المشروع بيحفظه ويجدده
  let input = fields || {}, sharedDoc = null, sharedKeys = null;
  const key = `${brandId}_${ch.type}${index ? '_' + index : ''}`, prev = (await db.doc(`${WS}/secrets/${key}`).get()).data() || {};
  if (input.shared) {
    if (!admin) throw new HttpsError('permission-denied', 'المفتاح المحفوظ لمدير النظام بس. اربط بمفتاح متجرك.');
    if (prev.mirrorDoc) throw new HttpsError('failed-precondition', 'المنصة بقت هي اللي بتستلم مفتاح المتجر وبتجدده، فمفيش داعي للمفتاح المشترك.');
    const sh = await readShared(ch.type);
    if (!sh?.token) throw new HttpsError('failed-precondition', sh?.keys ? `المفتاح المحفوظ مش لاقيه (الحقول: ${sh.keys.join(', ')}).` : 'مفيش مفتاح محفوظ للمنصة دي.');
    input = { accessToken: sh.token }; sharedDoc = sh.path; sharedKeys = sh.keys.join(', ');
  }
  let result;
  try { result = await test(input, { brand: { ...brand, id: brandId }, siteUrl: siteUrl(HOOKS_URL, brandId, index), hungerReady: ch.type === 'hungerstation' && !!(await db.doc(`${WS}/secrets/${HUNGER_APP}`).get()).data()?.secret }); }
  catch (e) {
    const msg = (e.userMessage || 'حصل خطأ وقت التجربة.') + (input !== fields && sharedKeys ? ` [المفتاح المحفوظ فيه: ${sharedKeys}]` : '');
    brand.channels[index] = { ...ch, status: ch.status === 'live' ? 'live' : 'error', lastCheck: new Date().toISOString(), lastError: msg };
    await ref.update({ channels: brand.channels });
    throw new HttpsError('failed-precondition', msg);
  }
  // فرع كان شغال واتكتب تاني: يفضل متوصل
  if (result.info.waiting && ch.status === 'live' && !ch.info?.waiting && result.info.vendors?.every(v => ch.info?.vendors?.includes(v))) delete result.info.waiting;
  await db.doc(`${WS}/secrets/${key}`).set({ ...(sharedDoc ? { sharedDoc } : result.secret), ...(ch.type === 'salla' && prev.webhookSecret ? { webhookSecret: prev.webhookSecret } : {}), connector: ch.type, brandId, by: email, at: new Date() });
  brand.channels[index] = { ...ch, status: result.info.waiting ? 'waiting' : 'live', secretKey: key, label: ch.label || result.info.account,
    info: result.info, lastCheck: new Date().toISOString(), lastError: null, connectedBy: email };
  await ref.update({ channels: brand.channels });
  await db.collection(`${WS}/events`).add({ type: 'brand', text: `${brand.name}: ربط ${ch.type} (${result.info.account})`, brandId, by: email, at: new Date() });
  if (ch.type === 'woocommerce') await ensureWooHooks(brandId, index, true).catch(e => console.warn('wooHooks', e.message));
  // مفتاح المنصة عملته بنفسها (موقع برمجة خاصة): بيظهر لصاحبه مرة واحدة بس عشان يتحط في الموقع
  if (result.reveal) return { ok: true, info: result.info, reveal: result.reveal };
  // أول سحب على طول (آخر 90 يوم)
  const sync = canSync(ch.type) ? await syncChannel(db, WS, brandId, index, 60e3) : null;
  return { ok: true, info: result.info, sync };
});

// تسجيل المنصة عند هنقرستيشن (مرة واحدة لكل البراندات). مالك البراند بيعرف بس لو جاهز
export const hungerApp = onCall({ region: 'europe-west1', timeoutSeconds: 60 }, async req => {
  const who = req.data?.brandId ? await requireConnector(req.auth, req.data.brandId) : { email: await requireAdmin(req.auth), admin: true };
  try { return await hungerAppAct({ ref: db.doc(`${WS}/secrets/${HUNGER_APP}`), data: req.data, admin: who.admin, url: `${HOOKS_URL}/hungerstation`,
    log: text => db.collection(`${WS}/events`).add({ type: 'brand', text, by: who.email, at: new Date() }) }); }
  catch (e) { throw new HttpsError('failed-precondition', e.message); }
});

export const disconnectChannel = onCall({ region: 'europe-west1' }, async req => {
  const { email } = await requireConnector(req.auth, req.data?.brandId);
  const { brandId, index } = req.data || {};
  const ref = db.doc(`${WS}/brands/${brandId}`);
  const brand = (await ref.get()).data();
  const ch = brand?.channels?.[index];
  if (!ch) throw new HttpsError('not-found', 'القناة مش موجودة.');
  if (ch.secretKey) await db.doc(`${WS}/secrets/${ch.secretKey}`).delete();
  const { secretKey, info, connectedBy, ...rest } = ch;
  brand.channels[index] = { ...rest, status: 'pending', lastCheck: new Date().toISOString(), lastError: null };
  await ref.update({ channels: brand.channels });
  await db.collection(`${WS}/events`).add({ type: 'brand', text: `${brand.name}: فصل ${ch.type}`, brandId, by: email, at: new Date() });
  return { ok: true };
});

// ─────────── سحب الطلبات ───────────
// كل ربع ساعة لكل القنوات المتوصلة
export const syncOrders = onSchedule({ region: 'europe-west1', schedule: 'every 15 minutes', timeoutSeconds: 540 }, async () => {
  // قنوات ووكومرس اللي اتربطت بضغطة ولسه تنبيهاتها الفورية ماتسجّلتش (بنجرّب مرة كل 12 ساعة)
  for (const d of (await db.collection(`${WS}/brands`).get()).docs)
    for (const [i, c] of (d.data().channels || []).entries())
      if (c.type === 'woocommerce' && c.status === 'live' && !c.webhooks?.ok) await ensureWooHooks(d.id, i).catch(e => console.warn('wooHooks', d.id, e.message));
  // مفتاح سلة قبل ما يخلص، والسحب لو واقف
  const g = await sallaGuard(db, WS, { notify: notifyUsers, clear: clearNotices }).catch(e => [{ error: e.message }]);
  if (g.some(x => x.error || x.token !== 'none' || x.stalled)) console.log('sallaGuard', JSON.stringify(g));
  const r = await syncAll(db, WS);
  console.log(JSON.stringify(r));
  // آخر سطر في اللفة: كل حاجة اتحفظت خلاص. جوجل بتسجّل اللفة دي «فشلت» في الـ scheduler ومابتعيدهاش
  const blocked = blockedByHost(r);
  if (blocked.length) { console.warn('syncOrders: المتجر حاجب عنوان السيرفر، اللفة الجاية من نسخة جديدة', blocked.join()); await new Promise(z => setTimeout(z, 500)); process.exit(1); }
});

// طلبات سلة الجديدة وتغيّر حالتها كل دقيقتين (من غير تنبيهات سلة)
export const sallaFast = onSchedule({ region: 'europe-west1', schedule: 'every 2 minutes', timeoutSeconds: 110 }, async () => {
  const r = await sallaQuick(db, WS);
  if (r.some(x => x.n || x.error)) console.log(JSON.stringify(r));
  for (const d of (await db.collection(`${WS}/brands`).get()).docs) await autoPickups(d.id, d.data()).catch(e => console.warn('pickups', d.id, e.message));
});
// الاستلام من الفرع بيظهر في «تجهيز المحل» لوحده (شوف pickups.js)، والمجهز بيوصله إشعار
async function autoPickups(brandId, brand, rules = null) {
  if (brand?.archived || !(brand?.channels || []).some(c => c.type === 'salla' && c.status === 'live') || !brand.modules?.fulfillment?.enabled) return [];
  const added = await sweepPickups(db, WS, brandId, { clear: ref => clearNotices(`pickup:${brandId}:${ref}`).catch(() => {}), rules: rules || await loadRules(db, WS, brandId), handoffs: async () => handoffMap(await brandHandoffs(brandId)),
    log: text => db.collection(`${WS}/events`).add({ type: 'fulfillment', brandId, by: 'auto', at: new Date(), text }) });
  await tellPickups(brandId, brand, added);
  return added;
}
async function tellPickups(brandId, brand, rows) {
  if (!rows?.length || brand?.modules?.packing?.enabled !== true) return;
  const to = packersOf(await allMembers(), brandId).map(p => p.email);
  if (to.length) for (const p of rows) await notifyUsers(to, { type: 'order', key: `pickup:${brandId}:${p.ref}`, title: `🏬 استلام من الفرع: طلب ${p.ref}`, body: [p.customer, p.paid ? 'مدفوع' : `غير مدفوع، حصّل ${p.due}`].filter(Boolean).join(' · ') + '. جهّزه، ولما العميل ييجي أكّد الاستلام.', link: `#/${brandId}/packing`, brandId }, { email: 'system', name: 'تجهيز الطلبات' }).catch(e => console.warn('pickup notify', e.message));
}
// ضغطة على طلب استلام من أي شاشة من الاتنين، وسطر في السجل. «ما استلمش» بتوصل لمدير التجهيز في البراند
async function pickupPress(brandId, data, who) {
  const act = String(data.act || ''), ref = String(data.ref || ''), r = await actPickup(db, WS, brandId, act, ref, who, { collected: data.collected === true });
  if (r.already) return r;
  const TEXT = { done: 'أكّد إن العميل استلم', missed: 'علّم إن العميل ما استلمش', back: 'رجّع لانتظار العميل', drop: 'شال من تجهيز المحل' };
  await db.collection(`${WS}/events`).add({ type: 'fulfillment', brandId, by: who.email, at: new Date(), text: `${TEXT[act]}: الطلب ${ref} (استلام من الفرع)${act === 'done' && data.collected === true ? '، وحصّل المبلغ' : ''}` });
  if (act !== 'back') await clearNotices(`pickup:${brandId}:${ref}`).catch(() => {});
  if (act === 'missed') {
    const all = await allMembers(), own = all.filter(m => m.brands?.[brandId]?.modules?.fulfillment === 'manager'), to = (own.length ? own : all.filter(m => m.isAdmin)).map(m => m.email).filter(e => e !== who.email);
    if (to.length) await notifyUsers(to, { type: 'order', key: `pickupMissed:${brandId}:${ref}`, title: `🏬 العميل ما استلمش الطلب ${ref}`, body: `علّمها ${who.name || who.email}. الطلب لسه مستني في المحل وحالته في سلة زي ما هي.`, link: `#/${brandId}/fulfillment`, brandId }, { email: who.email, name: who.name || '' }).catch(e => console.warn('pickup missed', e.message));
  } else await clearNotices(`pickupMissed:${brandId}:${ref}`).catch(() => {});
  return r;
}

// «اسحب دلوقتي» من المنصة: لمدير النظام أو مدير قسم الطلبات في البراند
export const syncNow = onCall({ region: 'europe-west1', timeoutSeconds: 300 }, async req => {
  const email = req.auth?.token?.email?.toLowerCase();
  if (!email || !req.auth.token.email_verified) throw new HttpsError('unauthenticated', 'لازم تسجّل دخول.');
  const { brandId, index } = req.data || {};
  const m = (await db.doc(`${WS}/members/${email}`).get()).data();
  if (!m?.isAdmin && modRole(m, brandId, 'orders') !== 'manager') throw new HttpsError('permission-denied', 'السحب لمدير النظام أو مدير الطلبات.');
  return syncChannel(db, WS, brandId, index);
});

// تسجيل تنبيهات ووكومرس الفورية للقناة وحفظ السر في secrets، والنتيجة في channels[i].webhooks
async function ensureWooHooks(brandId, index, force = false) {
  const ref = db.doc(`${WS}/brands/${brandId}`);
  const brand = (await ref.get()).data();
  const ch = brand?.channels?.[index];
  if (ch?.type !== 'woocommerce' || !ch.secretKey) return null;
  if (!force && ch.webhooks?.at && Date.now() - Date.parse(ch.webhooks.at) < 12 * 36e5) return ch.webhooks;
  const sref = db.doc(`${WS}/secrets/${ch.secretKey}`), sec = (await sref.get()).data();
  if (!sec?.consumerKey) return null;
  const url = `${HOOKS_URL}/woocommerce/${brandId}${index ? '?i=' + index : ''}`;
  const r = await registerWooHooks(sec, url);
  if (r.ok) await sref.update({ webhookSecret: r.secret, webhookIds: r.ids });
  const webhooks = { ok: !!r.ok, error: r.error || null, at: new Date().toISOString() };
  brand.channels[index] = { ...ch, webhooks };
  await ref.update({ channels: brand.channels });
  return webhooks;
}

// ─────────── ربط ووكومرس بضغطة (WooCommerce /wc-auth/v1/authorize) ───────────
const HOOKS_URL = 'https://europe-west1-ajdad-products.cloudfunctions.net/hooks';
const APP_URL = 'https://timemarketing2030.github.io/mahal-comp/';
export const wooAuthStart = onCall({ region: 'europe-west1' }, async req => {
  const { email } = await requireConnector(req.auth, req.data?.brandId);
  const { brandId, index, url } = req.data || {};
  const brand = (await db.doc(`${WS}/brands/${brandId}`).get()).data();
  const ch = brand?.channels?.[index];
  if (!ch || ch.type !== 'woocommerce') throw new HttpsError('not-found', 'قناة ووكومرس مش موجودة في البراند ده.');
  let base = String(url || '').trim().replace(/\/+$/, '');
  if (!/^https?:\/\//.test(base)) base = 'https://' + base;
  let u; try { u = new URL(base); } catch { throw new HttpsError('invalid-argument', 'لينك المتجر مش مظبوط.'); }
  if (u.protocol !== 'https:') throw new HttpsError('invalid-argument', 'المتجر لازم يكون https.');
  base = u.origin + u.pathname.replace(/\/+$/, '');
  const nonce = Array.from(crypto.getRandomValues(new Uint8Array(18)), b => b.toString(16).padStart(2, '0')).join('');
  await db.doc(`${WS}/secrets/_wcauth_${nonce}`).set({ brandId, index, url: base, by: email, exp: Date.now() + 30 * 60e3 });
  const q = new URLSearchParams({ app_name: 'Mahal Comp', scope: 'read_write', user_id: nonce,
    return_url: `${APP_URL}#/${brandId}/admin`, callback_url: `${HOOKS_URL}/wc-auth` });
  return { url: `${base}/wc-auth/v1/authorize?${q}` };
});
async function wooAuthorize(body) {
  const b = typeof body === 'string' ? JSON.parse(body) : body;
  const nonce = String(b.user_id || '');
  if (!/^[0-9a-f]{36}$/.test(nonce) || !b.consumer_key || !b.consumer_secret) throw new Error('bad payload');
  const pref = db.doc(`${WS}/secrets/_wcauth_${nonce}`);
  const p = (await pref.get()).data();
  await pref.delete();
  if (!p || p.exp < Date.now()) throw new Error('expired');
  const r = await TESTERS.woocommerce({ url: p.url, consumerKey: b.consumer_key, consumerSecret: b.consumer_secret });
  const ref = db.doc(`${WS}/brands/${p.brandId}`);
  const brand = (await ref.get()).data();
  const ch = brand?.channels?.[p.index];
  if (!ch || ch.type !== 'woocommerce') throw new Error('channel gone');
  const key = `${p.brandId}_woocommerce${p.index ? '_' + p.index : ''}`;
  await db.doc(`${WS}/secrets/${key}`).set({ ...r.secret, connector: 'woocommerce', brandId: p.brandId, by: p.by, via: 'wc-auth', at: new Date() });
  brand.channels[p.index] = { ...ch, status: 'live', secretKey: key, label: ch.label || r.info.account, info: r.info,
    lastCheck: new Date().toISOString(), lastError: null, connectedBy: p.by };
  await ref.update({ channels: brand.channels });
  await db.collection(`${WS}/events`).add({ type: 'brand', text: `${brand.name}: ووكومرس اتربط بضغطة (${r.info.account})`, brandId: p.brandId, by: p.by, at: new Date() });
  // مانستناش أول سحب هنا: ووكومرس بيستنى رد سريع، ولو اتأخر بيعتبر الربط فشل وبيمسح المفتاح.
  // السحب الدوري هياخد القناة في أول دورة.
}

// ─────────── تيك توك شوب بضغطة (OAuth) ───────────
// تطبيق المطوّر واحد للمنصة (App key/secret + Service ID) بيتلزق مرة واحدة، وبعدين أي براند بيوافق من حسابه.
// Redirect URL في التطبيق على Partner Center لازم يبقى: HOOKS_URL/tts-auth
const TTS_APP = () => db.doc(`${WS}/secrets/_app_tiktok_shop`);
export const ttsAuthStart = onCall({ region: 'europe-west1' }, async req => {
  const { email, admin } = await requireConnector(req.auth, req.data?.brandId);
  const { brandId, index, appKey, appSecret, serviceId } = req.data || {};
  const brand = (await db.doc(`${WS}/brands/${brandId}`).get()).data();
  if (brand?.channels?.[index]?.type !== 'tiktok_shop') throw new HttpsError('not-found', 'قناة تيك توك شوب مش موجودة في البراند ده.');
  const clean = v => String(v || '').trim();
  if (clean(appKey) || clean(appSecret) || clean(serviceId)) {
    if (!admin) throw new HttpsError('permission-denied', 'بيانات تطبيق المنصة بيحطها مدير النظام بس.');
    if (!/^[\w-]{6,64}$/.test(clean(appKey)) || !/^[\w-]{10,128}$/.test(clean(appSecret)) || !/^\d{6,30}$/.test(clean(serviceId)))
      throw new HttpsError('invalid-argument', 'App key و App secret و Service ID شكلهم مش مظبوط (الـ Service ID أرقام بس).');
    await TTS_APP().set({ appKey: clean(appKey), appSecret: clean(appSecret), serviceId: clean(serviceId), by: email, at: new Date() });
    await db.collection(`${WS}/events`).add({ type: 'brand', text: 'تيك توك شوب: اتحفظ تطبيق المطوّر', by: email, at: new Date() });
  }
  const app = (await TTS_APP().get()).data();
  if (!app?.appKey) throw new HttpsError('failed-precondition', 'الزق App key و App secret و Service ID بتوع تطبيق المنصة على TikTok Shop Partner Center أول مرة.');
  const nonce = randomBytes(18).toString('hex');
  await db.doc(`${WS}/secrets/_ttsauth_${nonce}`).set({ brandId, index, by: email, exp: Date.now() + 20 * 60e3 });
  return { url: ttsAuthUrl(app, nonce), redirect: `${HOOKS_URL}/tts-auth` };
});
export const ttsAppStatus = onCall({ region: 'europe-west1' }, async req => {
  if (req.data?.brandId) await requireConnector(req.auth, req.data.brandId); else await requireAdmin(req.auth);
  const app = (await TTS_APP().get()).data();
  return { ready: !!app?.appKey, redirect: `${HOOKS_URL}/tts-auth` };
});
async function ttsConnect(p, code) {
  const app = (await TTS_APP().get()).data();
  if (!app?.appKey) throw new Error('تطبيق تيك توك شوب مش متسجّل');
  const tok = await ttsExchange(app, code);
  const shops = await ttsShops(tok, app);
  if (!shops.length) throw new Error('الحساب ده مالوش متاجر على تيك توك شوب');
  const ref = db.doc(`${WS}/brands/${p.brandId}`);
  const brand = (await ref.get()).data();
  const ch = brand?.channels?.[p.index];
  if (!ch || ch.type !== 'tiktok_shop') throw new Error('القناة اتشالت');
  // المتجر الأول، أو نفس المتجر اللي كان متربط قبل كده
  const shop = shops.find(x => x.id === ch.info?.shopId) || shops[0];
  const key = `${p.brandId}_tiktok_shop${p.index ? '_' + p.index : ''}`;
  await db.doc(`${WS}/secrets/${key}`).set({ ...tok, shopCipher: shop.cipher, shopId: shop.id, connector: 'tiktok_shop', brandId: p.brandId, by: p.by, via: 'oauth', at: new Date() });
  const account = `${shop.name || tok.seller || 'تيك توك شوب'} · ${shop.region || ''}`.trim();
  brand.channels[p.index] = { ...ch, status: 'live', secretKey: key, label: ch.label || shop.name || account,
    info: { account, shopId: shop.id, region: shop.region, shops: shops.length }, lastCheck: new Date().toISOString(), lastError: null, connectedBy: p.by };
  await ref.update({ channels: brand.channels });
  await db.collection(`${WS}/events`).add({ type: 'brand', text: `${brand.name}: تيك توك شوب اتربط بضغطة (${account})`, brandId: p.brandId, by: p.by, at: new Date() });
  return { account };
}

async function sallaAuthorize(brandId, body) {
  const token = body.data?.access_token;
  if (!token) throw new Error('no token');
  // نتأكد إن التوكن حقيقي وبنعرف المتجر منه
  const r = await TESTERS.salla({ accessToken: token });
  const ref = db.doc(`${WS}/brands/${brandId}`);
  const brand = (await ref.get()).data();
  const index = (brand?.channels || []).findIndex(c => c.type === 'salla');
  if (index < 0) throw new Error('brand has no salla channel');
  const ch = brand.channels[index];
  // بعد أول ربط المتجر بيتقفل: توكن من متجر تاني مايتقبلش
  if (ch.info?.storeId && String(ch.info.storeId) !== String(r.info.storeId)) throw new Error('different store');
  const key = `${brandId}_salla${index ? '_' + index : ''}`;
  // المنصة بقت صاحبة المفتاح: سر التنبيهات يفضل زي ما هو، والأنظمة القديمة اللي بتقرا المفتاح المشترك بتاخد نسخة منه
  const sref = db.doc(`${WS}/secrets/${key}`), prev = (await sref.get()).data() || {};
  const next = { accessToken: token, refreshToken: body.data.refresh_token || null, expires: body.data.expires || null, merchant: body.merchant || null, connector: 'salla', brandId, by: 'salla', at: new Date(),
    ...(prev.webhookSecret ? { webhookSecret: prev.webhookSecret } : {}), ...(prev.mirrorDoc || prev.sharedDoc ? { mirrorDoc: prev.mirrorDoc || prev.sharedDoc } : {}) };
  await sref.set(next);
  await mirrorToken(next, body.data.scope).catch(e => console.warn('token mirror', e.message));
  brand.channels[index] = { ...ch, status: 'live', secretKey: key, label: ch.label || r.info.account, info: r.info,
    lastCheck: new Date().toISOString(), lastError: null, connectedBy: 'salla-app' };
  await ref.update({ channels: brand.channels });
  await db.collection(`${WS}/events`).add({ type: 'brand', text: `${brand.name}: سلة اتربطت من تثبيت التطبيق (${r.info.account})`, brandId, by: 'salla', at: new Date() });
  await syncChannel(db, WS, brandId, index, 20e3); // الباقي في اللفة الجاية، عشان سلة تاخد الرد بسرعة
}

// ─────────── الإعلانات: تسجيل صرف اليوم ───────────
// المنصة هي الأساس (brands/<b>/m/ads/daily/<YYYY-MM-DD>)، وملف الشهر على الشيت نسخة احتياطية بتتكتب مع كل حفظ
// (عشان الداشبورد اللي بيقرا من الشيت يفضل شغال). الأيام اللي فات عليها أكتر من يومين تعديلها محتاج سبب.
const ADS_PLATS = ['google', 'fbnew', 'fbre', 'snap', 'tiktok', 'meta'];
const ADS_F = ['spend', 'impr', 'clicks', 'conv', 'value', 'conf'];
const ADS_LOCK_DAYS = 2;
async function adsRole(auth, brandId) {
  const email = auth?.token?.email?.toLowerCase();
  if (!email || !auth.token.email_verified) throw new HttpsError('unauthenticated', 'لازم تسجّل دخول.');
  const m = (await db.doc(`${WS}/members/${email}`).get()).data();
  const role = modRole(m, brandId, 'ads');
  if (!role) throw new HttpsError('permission-denied', 'مالكش صلاحية على الإعلانات.');
  return { email, name: m?.name || email, role };
}
const riyadhToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Riyadh' }).format(new Date());
const daysAgo = d => Math.round((Date.parse(riyadhToday()) - Date.parse(d)) / 864e5);

export const getAdsDay = onCall({ region: 'europe-west1', timeoutSeconds: 60 }, async req => {
  const { brandId, date } = req.data || {};
  await adsRole(req.auth, brandId);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '')) throw new HttpsError('invalid-argument', 'التاريخ غلط.');
  const snap = await db.doc(`${WS}/brands/${brandId}/m/ads/daily/${date}`).get();
  const brand = (await db.doc(`${WS}/brands/${brandId}`).get()).data();
  let sheet = null;
  if (brand?.modules?.ads?.sheetBackup) { try { sheet = await relayCall({ action: 'adsDayGet', date }); } catch (e) { sheet = { ok: false, error: e.message }; } }
  return { saved: snap.exists ? snap.data() : null, sheet, locked: daysAgo(date) > ADS_LOCK_DAYS, ...(await (async () => { const a = await brandApi(brand, brandId, date); return { apiSlots: a.apiSlots, api: { slots: a.slots, spend: a.spend } }; })()) };
});
// المنصات اللي صرفها بييجي من الربط المباشر (حساب إعلاني للبراند اتسحب فعلًا) + صرفها في اليوم ده.
// slots: زي ما الربط بيسميها (meta بتغطي خانتين فيسبوك)، apiSlots: الخانات اليدوية اللي بتتغطى.
async function brandApi(brand, brandId, date) {
  const all = (await db.collection(`${WS}/adAccounts`).get()).docs.map(d => ({ key: d.id, ...d.data() }));
  const byKey = Object.fromEntries(all.map(a => [a.key, a]));
  let sources = (brand?.modules?.ads?.sources || []).filter(x => x?.platform && x?.accountId);
  if (!sources.length) sources = all.filter(a => a.brandId === brandId && !a.off).map(a => ({ platform: a.platform, accountId: a.accountId }));
  sources = sources.filter(src => byKey[`${src.platform}_${src.accountId}`]?.lastSync);
  const slots = [...new Set(sources.map(acc.sourceSlot))];
  const apiSlots = [...new Set(slots.flatMap(x => acc.AD_SLOT_PARTS[x] || [x]))];
  const days = {};
  await Promise.all(sources.map(async src => {
    const k = `${src.platform}_${src.accountId}`;
    const d = await db.doc(`${WS}/adAccounts/${k}/days/${date}`).get();
    days[k] = d.exists ? { [date]: d.data() } : {};
  }));
  const spend = acc.adsFromAccounts(sources, days, byKey, brand?.currency || 'SAR').byDay[date] || {};
  for (const x of slots) spend[x] = Math.round((spend[x] || 0) * 100) / 100;
  return { slots, apiSlots, spend };
}

export const saveAdsDay = onCall({ region: 'europe-west1', timeoutSeconds: 90 }, async req => {
  const { brandId, date, plat = {}, notes = '', reason = '' } = req.data || {};
  const who = await adsRole(req.auth, brandId);
  if (who.role === 'viewer') throw new HttpsError('permission-denied', 'التسجيل لمسؤول الإعلانات أو المدير.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '') || daysAgo(date) < 0) throw new HttpsError('invalid-argument', 'التاريخ غلط.');
  const clean = {};
  for (const p of ADS_PLATS) {
    if (!plat[p]) continue;
    const o = {}; let any = false;
    for (const f of ADS_F) { const v = plat[p][f]; o[f] = v === '' || v == null ? null : Number(v); if (o[f] != null) { any = true; if (!isFinite(o[f]) || o[f] < 0) throw new HttpsError('invalid-argument', 'فيه رقم غلط.'); } }
    // تعديل يدوي فوق الربط المباشر: الرقم ده بيكسب على السحب، ومعاه الرقم اللي كان جاي من الربط وقت التعديل
    if (any && plat[p].override) { o.override = true; o.apiSpend = isFinite(+plat[p].apiSpend) ? +plat[p].apiSpend : null; o.by = who.email; o.byName = who.name; o.at = new Date().toISOString(); }
    if (any) clean[p] = o;
  }
  const ref = db.doc(`${WS}/brands/${brandId}/m/ads/daily/${date}`);
  const old = (await ref.get()).data();
  const locked = daysAgo(date) > ADS_LOCK_DAYS;
  if (locked && old && !String(reason).trim()) throw new HttpsError('failed-precondition', 'اليوم ده قديم: اكتب سبب التعديل.');
  const history = (old?.history || []).slice(-30);
  if (old) history.push({ at: new Date().toISOString(), by: who.email, reason: String(reason).slice(0, 300) || null, before: { plat: old.plat || {}, notes: old.notes || '' } });
  const doc = { date, plat: clean, notes: String(notes).slice(0, 1000), by: who.email, byName: who.name, at: new Date().toISOString(), history };
  const brand = (await db.doc(`${WS}/brands/${brandId}`).get()).data();
  let backup = null;
  if (brand?.modules?.ads?.sheetBackup) {
    // بنكتب كل المنصات (حتى الفاضية) عشان لو حد مسح رقم يتمسح من الشيت كمان
    const full = Object.fromEntries(ADS_PLATS.map(p => [p, clean[p] || Object.fromEntries(ADS_F.map(f => [f, null]))]));
    try { backup = await relayCall({ action: 'adsDaySet', date, plat: full, notes: doc.notes }); } catch (e) { backup = { ok: false, error: e.message }; }
  }
  doc.backup = backup ? { ok: !!backup.ok, error: backup.error || null, row: backup.row || null, at: new Date().toISOString() } : null;
  await ref.set(doc);
  await db.collection(`${WS}/events`).add({ type: 'ads', text: `${brand?.name || brandId}: سجّل صرف إعلانات ${date}${old ? ' (تعديل' + (reason ? ': ' + String(reason).slice(0, 80) : '') + ')' : ''}`, brandId, by: who.email, byName: who.name, at: new Date() });
  return { ok: true, backup: doc.backup };
});

// ─────────── تجهيز مساحة البراند على الدرايف ───────────
// كل براند: فولدر لوحده جوه «Mahal Comp» فيه صور المنتجات، المحتوى، باك أب (وشيت الباك أب).
// البيانات نفسها على Firebase، والدرايف للملفات والباك أب بس.
export const provisionBrand = onCall({ region: 'europe-west1', timeoutSeconds: 120 }, async req => {
  const email = await requireAdmin(req.auth);
  const { brandId } = req.data || {};
  const ref = db.doc(`${WS}/brands/${brandId}`);
  const brand = (await ref.get()).data();
  if (!brand) throw new HttpsError('not-found', 'البراند مش موجود.');
  let r;
  try { r = await relayCall({ action: 'provisionBrand', brandId, name: brand.name }); }
  catch (e) { throw new HttpsError('unavailable', 'الدرايف ماردّش: ' + e.message); }
  if (!r?.ok) throw new HttpsError('failed-precondition', r?.error || 'مقدرتش أعمل الفولدرات.');
  // درايف البراند مربوط: فولدرات المنصة بتفضل القديمة وشيت الباك أب، والشغل على فولدرات درايفه
  const st = brand.storage || {}, mine = { folder: r.folder, products: r.products, content: r.content, backup: r.backup };
  const storage = st.drive ? { ...st, central: { ...st.central, ...mine }, sheet: r.sheet } : { folder: r.folder, products: r.products, content: r.content, backup: r.backup, sheet: r.sheet, at: new Date().toISOString(), autoShare: brand.storage?.autoShare === true };
  await ref.update({ storage });
  await db.collection(`${WS}/events`).add({ type: 'brand', text: `${brand.name}: اتعمل فولدر الدرايف وشيت الباك أب`, brandId, by: email, at: new Date() });
  try { await syncBrandShares(brandId, storage); } catch (e) { console.warn('shares', e.message); }
  return storage;
});

// مشاركة فولدرات البراند لإيميلات الفريق حسب أدوارهم (محدش بيدخل بحساب المالك).
// صور المنتجات ← قسم المنتجات، المحتوى ← استوديو المحتوى، الباك أب ← المالك ومدير النظام قراءة بس.
const SHARE_MAP = { products: 'products', content: 'content' };
async function syncBrandShares(brandId, storage) {
  if (!storage?.products?.id || storage.autoShare !== true) return { ok: true, skipped: 'autoShare off' };
  // اللي داخل برقم الموبايل مالوش إيميل حقيقي يتشارك معاه الدرايف
  const members = (await db.collection(`${WS}/members`).get()).docs.map(d => ({ email: d.id.toLowerCase(), ...d.data() })).filter(m => !isPhoneMember(m.email));
  const folders = {};
  for (const [key, mod] of Object.entries(SHARE_MAP)) {
    const editors = [], viewers = [];
    for (const m of members) {
      if (m.isOwner || m.isAdmin) { editors.push(m.email); continue; }
      const role = modRole(m, brandId, mod);
      if (!role) continue;
      (role === 'viewer' ? viewers : editors).push(m.email);
    }
    folders[key] = { id: storage[key].id, editors, viewers };
  }
  folders.backup = { id: storage.backup.id, editors: [], viewers: members.filter(m => m.isOwner || m.isAdmin).map(m => m.email) };
  const r = await driveCall(brandId, { action: 'syncShares', folders, known: members.map(m => m.email) });
  if (!r?.ok) throw new Error(r?.error || 'sync failed');
  await db.doc(`${WS}/brands/${brandId}`).update({ 'storage.sharedAt': new Date().toISOString() });
  return r;
}

export const syncShares = onCall({ region: 'europe-west1', timeoutSeconds: 300 }, async req => {
  const email = await requireAdmin(req.auth);
  const only = req.data?.brandId;
  if (only && typeof req.data.enable === 'boolean') await db.doc(`${WS}/brands/${only}`).update({ 'storage.autoShare': req.data.enable });
  const brands = (await db.collection(`${WS}/brands`).get()).docs.filter(d => d.data().storage && (!only || d.id === only));
  const out = {};
  for (const d of brands) {
    try { out[d.id] = await syncBrandShares(d.id, d.data().storage); } catch (e) { out[d.id] = { ok: false, error: e.message }; }
  }
  await db.collection(`${WS}/events`).add({ type: 'team', text: 'اتحدثت مشاركة فولدرات الدرايف حسب أدوار الفريق', by: email, at: new Date() });
  return out;
});

// ===== تجهيز الطلبات =====
async function fulfillmentRole(auth, brandId) {
  const email = auth?.token?.email?.toLowerCase();
  if (!email || !auth.token.email_verified) throw new HttpsError('unauthenticated', 'لازم تسجّل دخول.');
  const m = (await db.doc(`${WS}/members/${email}`).get()).data();
  const role = modRole(m, brandId, 'fulfillment');
  if (!role) throw new HttpsError('permission-denied', 'مالكش صلاحية على تجهيز الطلبات.');
  return { email, name: m?.name || email, role, isAdmin: !!(m?.isAdmin || m?.isOwner), sysAdmin: !!m?.isAdmin };
}

export const fulfillment = onCall({ region: 'europe-west1', timeoutSeconds: 120, memory: '512MiB' }, async req => {
  const { brandId, action, args = [] } = req.data || {};
  const who = await fulfillmentRole(req.auth, brandId);
  if (!allowed(who.role, action)) throw new HttpsError('permission-denied', 'الحركة دي لمدير التجهيز بس.');
  if (action === 'sendCommand' && ISSUE_COMMANDS.includes(String(args[0] || '').trim()) && !canIssueRule(await loadRules(db, WS, brandId), who))
    throw new HttpsError('permission-denied', 'الإصدار مش من صلاحيتك (قواعد البراند).');
  if (!legacyOn((await db.doc(`${WS}/brands/${brandId}`).get()).data())) throw new HttpsError('failed-precondition', 'اللوحة القديمة اتقفلت للبراند ده، والتجهيز كله من المنصة.');
  const cfg = await boardConfig(db, WS, brandId);
  if (!cfg?.url) throw new HttpsError('failed-precondition', 'لوحة التجهيز مش مربوطة بالبراند ده لسه.');
  let out;
  try { out = await boardCall(cfg, who, action, args); } catch (e) { throw new HttpsError('unavailable', e.message); }
  if (action === 'getData' && who.role === 'manager') { try { await saveSnapshot(db, WS, brandId, out); } catch (e) { console.warn('snapshot', e.message); } }
  if (action !== 'getData' && action !== 'getFile') {
    const what = { sendCommand: `بعت أمر للتجهيز: ${args[0]}${args[1] ? ' — ' + args[1] : ''}`, cancelCommand: `لغى أمر تجهيز ${args[0]}`, markBundleSent: `علّم التجميعة ${args[0]} ${args[1] ? 'اتبعتت' : 'رجعت مفتوحة'}` }[action];
    await db.collection(`${WS}/events`).add({ type: 'fulfillment', text: what, brandId, by: who.email, at: new Date() });
  }
  return out;
});

// وصلة التجهيز في «الإدارة» (مدير النظام): الحالة، الأسرار (كتابة بس)، وتشغيل/قفل اللوحة القديمة.
// ومن غير action: ربط لوحة قديمة ببراند، بيحفظ لينك /exec ويعمل المفتاح
export const fulfillmentConnect = onCall({ region: 'europe-west1', timeoutSeconds: 120 }, async req => {
  const { brandId, url, action = 'connect' } = req.data || {};
  // مالك البراند: يشوف الحالة ويسجّل أسرار متجره. اللوحة القديمة ونسخة التنبيهات لمدير النظام
  const own = action === 'status' || (action === 'save' && !req.data?.fields?.forwardUrl);
  const email = own ? (await requireConnector(req.auth, brandId)).email : await requireAdmin(req.auth);
  if (action !== 'connect') {
    if (!brandId || !(await db.doc(`${WS}/brands/${brandId}`).get()).exists) throw new HttpsError('not-found', 'البراند مش موجود.');
    const log = text => db.collection(`${WS}/events`).add({ type: 'fulfillment', brandId, by: email, at: new Date(), text });
    try {
      let extra = {};
      if (action === 'save') await log('اتسجّل ' + await saveLink(db, WS, brandId, req.data?.fields, email));
      else if (action === 'forwardOff') { await forwardRef(db, WS, brandId).delete(); await log('وقف نسخة تنبيهات سلة للوحة القديمة'); }
      else if (action === 'legacy') { const on = req.data?.on === true; extra = await setLegacy(db, WS, brandId, on, email); await log(on ? 'رجّع اللوحة القديمة في تجهيز الطلبات' : 'قفل اللوحة القديمة في تجهيز الطلبات'); }
      else if (action !== 'status') throw new Error('أمر مش معروف');
      return { ...await linkStatus(db, WS, brandId, HOOKS_URL), ...extra };
    } catch (e) { throw new HttpsError('failed-precondition', String(e.message || e)); }
  }
  if (!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(url || '')) throw new HttpsError('invalid-argument', 'لينك اللوحة لازم يكون لينك سكريبت جوجل /exec.');
  await db.doc(`${WS}/secrets/_fulfillment_${brandId}`).set({ url }, { merge: true });
  const cfg = await boardConfig(db, WS, brandId, true);
  try { const d = await boardCall(cfg, { role: 'manager', name: 'المنصة' }, 'getData'); const n = await saveSnapshot(db, WS, brandId, d); return { ok: true, saved: n }; }
  catch (e) { return { ok: false, error: e.message }; }
});

// نسخة Firebase بتتحدث كل 10 دقايق لكل براند مربوط
export const fulfillmentSync = onSchedule({ region: 'europe-west1', schedule: 'every 10 minutes', timeoutSeconds: 300, memory: '512MiB' }, async () => {
  const secrets = await db.collection(`${WS}/secrets`).get();
  for (const d of secrets.docs) {
    if (!d.id.startsWith('_fulfillment_')) continue;
    const brandId = d.id.slice('_fulfillment_'.length);
    if (!d.data().url || !legacyOn((await db.doc(`${WS}/brands/${brandId}`).get()).data())) continue;
    try { const data = await boardCall(d.data(), { role: 'manager', name: 'المنصة' }, 'getData'); await saveSnapshot(db, WS, brandId, data); }
    catch (e) { console.warn('fulfillmentSync', brandId, e.message); }
  }
});

// ===== دخول واحد للأنظمة اللي على مشاريع Firebase تانية =====
export const ssoToken = onCall({ region: 'europe-west1', timeoutSeconds: 30 }, async req => {
  const email = req.auth?.token?.email?.toLowerCase();
  if (!email || !req.auth.token.email_verified) throw new HttpsError('unauthenticated', 'لازم تسجّل دخول.');
  const app = req.data?.app;
  const cfg = SSO_APPS[app];
  if (!cfg) throw new HttpsError('invalid-argument', 'نظام مش معروف.');
  const m = (await db.doc(`${WS}/members/${email}`).get()).data();
  const ok = anyRole(m, cfg.module);
  if (!ok) throw new HttpsError('permission-denied', 'مالكش صلاحية على القسم ده.');
  try { return { token: await mintFor(app, email, m.name) }; }
  catch (e) { console.error('sso', app, e); throw new HttpsError('internal', 'مقدرتش أدخّلك النظام: ' + (e.message || e)); }
});

// الطلبات اللي باعها موظف (علّم العميل «اشترى» برقم الطلب، أو كوبونه عليها): نفس قاعدة الحسابات (acc.salesRep). بيقرا صفوف الطلبات دي بس.
async function markReps(brandId, orders) {
  const ids = [...new Set(orders.flatMap(o => ['o_' + o.ref, ...(o.coupons || []).map(c => 'c_' + String(c).toUpperCase())]))].filter(id => !id.includes('/')).slice(0, 400);
  if (!ids.length) return;
  try {
    const col = db.collection(`${WS}/brands/${brandId}/m/accounting/attrib`);
    const att = acc.attribIndex((await db.getAll(...ids.map(id => col.doc(id)))).filter(d => d.exists).map(d => ({ id: d.id, ...d.data() })));
    for (const o of orders) o.rep = acc.salesRep({ number: o.ref, createdAt: o.at, coupons: o.coupons, customer: { phoneHash: o.phoneHash } }, att);
  } catch (e) { console.warn('order reps', e.message); }
}

// ===== إصدار بوليصات سلة من المنصة (صلاحية الطلبات + الوسيط) =====
export const sallaIssue = onCall({ region: 'europe-west1', timeoutSeconds: 300 }, async req => {
  const { brandId, refs = null, dryRun = true, bankConfirmed = [], fraudAccepted = [], fresh = false } = req.data || {};
  const who = await fulfillmentRole(req.auth, brandId);
  // قبول تنبيه الاحتيال قرار مدير النظام نفسه، وللطلبات المتحددة بالاسم بس
  const fraudOk = (Array.isArray(fraudAccepted) ? fraudAccepted : []).map(String).filter(x => (refs || []).map(String).includes(x));
  if (fraudOk.length && !who.sysAdmin) throw new HttpsError('permission-denied', 'قبول تنبيه الاحتيال لمدير النظام بس.');
  const rules = await loadRules(db, WS, brandId);
  // المعاينة (قايمة المستني الإصدار) لأي حد في القسم؛ الإصدار نفسه بقواعد البراند
  if (dryRun === false && !canIssueRule(rules, who)) throw new HttpsError('permission-denied', rules.issueWho === 'admin' ? 'الإصدار لمدير النظام بس (قواعد البراند).' : rules.issueWho === 'prep' ? 'الإصدار لموظف التجهيز ومدير النظام بس (قواعد البراند).' : 'الإصدار لمدير القسم بس (قواعد البراند).');
  if (dryRun === false && rules.issueDays === 'sat-thu' && isFridayRiyadh()) throw new HttpsError('failed-precondition', 'قواعد البراند: مفيش إصدار يوم الجمعة، بيتأجل للسبت.');
  const brand = (await db.doc(`${WS}/brands/${brandId}`).get()).data();
  // الطلبات من المنصة نفسها (سلة متوصلة وبتتسحب كل ربع ساعة)، مش من لوحة الطلبات القديمة. «حدّث» بيسحب الجديد الأول.
  if (fresh) {
    const ch = (brand?.channels || []).findIndex(c => c.type === 'salla' && c.status === 'live');
    if (ch >= 0) await syncChannel(db, WS, brandId, ch, 60e3).catch(e => console.warn('fresh sync', e.message));
  }
  // قراية المستني من سلة واللوحة القديمة بتبدأ بدري مع باقي الشغل، مش بعده
  const known = new Map(), liveP = pendingOnSalla(db, WS, brandId, 30, known).catch(e => { console.warn('salla pending', e.message); return null; });
  const boardP = boardConfig(db, WS, brandId).then(async cfg => ({ cfg, data: cfg?.url && legacyOn(brand) ? await boardCall(cfg, who, 'getData', [], 20000).catch(error => ({ error })) : null })).catch(error => ({ error }));
  if (dryRun !== false && !refs) await autoPickups(brandId, brand, rules).catch(e => console.warn('pickups', e.message));
  const cut = new Date(Date.now() - 30 * 864e5).toISOString();
  const snap = await db.collection(`${WS}/brands/${brandId}/orders`).where('channel', '==', 'salla').where('rawStatus', 'in', ['under_review', 'in_progress']).get();
  const flagsOf = c => [c?.fraud && 'تنبيه احتيال', c?.gift && 'إهداء', pickupChecks(c) && 'استلام من الفرع', c?.cod && 'دفع عند الاستلام', c?.international && 'شحن دولي', c?.addressIncomplete && 'عنوان ناقص'].filter(Boolean).join(' ');
  const mine = snap.docs.map(d => d.data()).filter(o => (o.createdAt || '') >= cut && !o.shipping?.tracking)
    .sort((x, y) => String(x.createdAt).localeCompare(String(y.createdAt)))
    .map(o => ({ ref: o.number, id: o.externalId || null, customer: o.customer?.name || '', city: o.customer?.city || '', courier: o.shipping?.provider || o.checks?.courier || '', tracking: '', flags: flagsOf(o.checks), total: o.total, at: o.createdAt,
      attribution: o.attribution || null, coupons: o.coupons || [], phoneHash: o.customer?.phoneHash || null,
      items: slimItems(o.items) }));
  // سلة نفسها هي المرجع: أي طلب مستني فيها ولسه ماتسحبش للمنصة بيتضاف (ومن غير كده طلب جديد كان بيستنى السحب الجاي)
  const pending = await liveP;
  if (pending) { const have = new Set(mine.map(o => String(o.ref))); for (const o of pending) if (!have.has(o.ref)) mine.push({ ...o, courier: '', tracking: '' }); }
  if (dryRun !== false) await markReps(brandId, mine);
  // شركة الشحن والعنوان من شحنة الطلب في سلة نفسها (issueOnSalla). اللوحة القديمة، طول ما هي مفتوحة للبراند، بنقرا منها ملاحظات الفريق بس،
  // ولو ماردّتش القايمة بتكمّل من غيرها.
  const board = { linked: false, on: legacyOn(brand) };
  try {
    const { cfg, data, error } = await boardP;
    board.linked = !!cfg?.url;
    if (error || data?.error instanceof Error) throw error || data.error;
    if (data) {
      const B = new Map((data.orders || []).map(o => [String(o['رقم الطلب']), o]));
      for (const o of mine) { const b = B.get(String(o.ref)); if (b) { o.courier = o.courier || String(b['شركة الشحن'] || ''); o.phone = String(b['الجوال'] || ''); o.tracking = String(b['رقم البوليصة'] || '').trim(); o.flags = [o.flags, b['ملاحظات'], b['الفرز']].filter(Boolean).join(' '); } }
    }
  } catch (e) { board.error = e.message; console.warn('board notes', e.message); }
  let orders = mine;
  if (Array.isArray(refs) && refs.length) {
    const want = new Set(refs.map(String));
    orders = mine.filter(o => want.has(String(o.ref)));
    const missing = [...want].filter(r => !orders.some(o => String(o.ref) === r));
    // طلب مش في المستني (اتصدر أو أقدم من 30 يوم): بنجيبه بالرقم وسلة بتقول حالته
    for (const r of missing) orders.push({ ref: r, courier: '', tracking: '', flags: '' });
  }
  const [hand, notes, health, bundled] = await Promise.all([brandHandoffs(brandId), notesCol(db, WS, brandId).get().then(s => new Map(s.docs.map(d => [d.id, d.data()]))), healthRef(db, WS, brandId).get().then(d => d.data() || {}), bundledRefs(db, WS, brandId)]);
  const out = await issueOnSalla(db, WS, brandId, orders, { dryRun: dryRun !== false, origins: true, known, rules, notes, bundled, handoffs: handoffMap(hand), fraudOk, bankOk: Array.isArray(bankConfirmed) ? bankConfirmed.map(String).filter(x => (refs || []).map(String).includes(x)) : [] });
  // حالة سلة الحقيقية بترجع للمنصة، عشان الطلب اللي اتصدر/اتلغى مايفضلش في «المستني»
  const mineRefs = new Set(mine.map(o => String(o.ref)));
  const live = (out.plan || []).filter(p => p.id && p.status && mineRefs.has(String(p.ref)) && !['under_review', 'in_progress'].includes(p.status));
  if (live.length) { const w = db.batch(); const ST = { completed: 'shipped', delivering: 'shipped', shipped: 'shipped', delivered: 'delivered', canceled: 'cancelled', cancelled: 'cancelled', refunded: 'refunded', restored: 'refunded', payment_pending: 'pending_payment', deleted: 'cancelled' };
    live.forEach(p => w.set(db.doc(`${WS}/brands/${brandId}/orders/salla_${p.id}`), { rawStatus: p.status, ...(ST[p.status] ? { status: ST[p.status] } : {}) }, { merge: true })); await w.commit().catch(e => console.warn('live status', e.message)); }
  // طلب اتصدر أو اتلغى وهو لسه عند خدمة العملاء: المهمة بتتقفل لوحدها
  const gone = new Set((out.plan || []).filter(p => p.handoff?.status === 'open' && (p.ok && ['issue', 'pickup'].includes(p.step) || p.status && !['under_review', 'in_progress'].includes(p.status))).map(p => String(p.ref)));
  if (gone.size) await closeHandoffs(hand.filter(t => !t.done && !t.ref.channel && gone.has(String(t.ref.order))), 'الطلب خرج من قايمة الإصدار (اتصدر أو اتلغى)', who).catch(e => console.warn('handoff close', e.message));
  if (!out.dryRun) { // رصيد محفظة الشحن مش كفاية: إشعار فوري لمدير النظام
    const low = lowBalanceRefs(out);
    if (low.length) {
      const admins = (await db.collection(`${WS}/members`).get()).docs.filter(d => d.data().isAdmin).map(d => d.id);
      const why = (out.plan.find(p => low.includes(String(p.ref)))?.msg || '').slice(0, 200);
      await notifyUsers(admins, { type: 'order', title: '💳 رصيد محفظة الشحن في سلة مش كفاية', body: `الإصدار اترفض لـ ${low.length} طلب (${low.slice(0, 10).join('، ')}). اشحن المحفظة من لوحة سلة وبعدين أصدر تاني.${why ? '\nرد سلة: ' + why : ''}`, link: `#/${brandId}/fulfillment`, brandId }, { email: who.email, name: 'إصدار سلة' }).catch(e => console.warn('lowBalance notify', e.message));
    }
  }
  if (!out.dryRun) { // كل اللي اتبعت للإصدار بيدخل تجميعة سلة المفتوحة
    const sent = out.plan.filter(p => p.ok && ['issue', 'pickup'].includes(p.step)).map(p => ({ ...p, courier: p.convert ? (p.convertTo || p.courier) : p.courier, gift: /إهداء/.test(p.flags || '') }));
    out.bundle = await addToBundle(db, WS, brandId, 'salla', sent.filter(p => !p.pickup), who.email).catch(e => { console.warn('bundle', e.message); return null; });
    const pick = sent.filter(p => p.pickup);
    if (pick.length) try { await tellPickups(brandId, brand, await addPickups(db, WS, brandId, pick, who.email)); }
    catch (e) { console.warn('pickups', e.message); for (const p of out.plan) if (p.step === 'pickup') { p.ok = false; p.msg = 'ماوصلش لتجهيز المحل، جرّب تاني'; } }
  }
  if (!out.dryRun) await db.collection(`${WS}/events`).add({ type: 'salla_issue', brandId, by: who.email, at: new Date(), refs: out.plan.map(p => p.ref), bankConfirmed: Array.isArray(bankConfirmed) ? bankConfirmed.map(String) : [], fraudAccepted: fraudOk, result: out.plan.map(p => ({ ref: p.ref, ok: !!p.ok, msg: p.msg || '' })) });
  return { ...out, board, health: { okAt: health.okAt || null, hookAt: health.hookAt || null, failSince: health.failSince || null, error: health.error || null, expires: health.expires || null } };
});

// مهام «عند خدمة العملاء» لطلبات البراند
const brandHandoffs = brandId => handoffTasks(db, WS, brandId);
// قفل مهام اتحلت من برّه خدمة العملاء (الطلب اتصدر أو اتلغى أو التجهيز سحبه)، وصاحب المهمة بيعرف
async function closeHandoffs(tasks, note, who) {
  for (const t of tasks) {
    await db.doc(`${WS}/tasks/${t.id}`).update({ done: true, cancelled: true, doneAt: new Date(), note });
    await clearNotices('task:' + t.id);
    if (t.assignee !== who.email) await notifyUsers([t.assignee], { type: 'task', title: `مش محتاجة متابعة: ${t.title.replace('🔴 عاجل: ', '')}`, body: note, link: '#/all/mytasks', brandId: t.brandId }, { email: who.email, name: who.name || '' });
  }
  return tasks.length;
}

// ===== التجميعات: قايمة، ملف البوليصات، بيانات الفواتير، «اتبعتت» =====
export const bundles = onCall({ region: 'europe-west1', timeoutSeconds: 300, memory: '512MiB' }, async req => {
  const { brandId, action = 'list', id } = req.data || {};
  const who = await fulfillmentRole(req.auth, brandId);
  try {
    if (action === 'list') {
      const [list, members, brand, picks, jobs] = await Promise.all([listBundles(db, WS, brandId), allMembers(), db.doc(`${WS}/brands/${brandId}`).get(), listPickups(db, WS, brandId), openJobs(db, WS, brandId)]);
      return { bundles: list.map(b => ({ ...b, orders: attach(b.orders, jobs, b.id) })), pickups: attach(picks, jobs).map(p => ({ ...pickupView(p), id: p.id, admin: p.admin, ...(p.factory ? { factory: p.factory } : {}) })), packers: brand.data()?.modules?.packing?.enabled === true ? packersOf(members, brandId).map(p => p.name) : [] };
    }
    if (action === 'outside') return { orders: (await outsideOrders(db, WS, brandId)).map(o => ({ ref: String(o.number), customer: o.customer?.name || '', city: o.customer?.city || '', at: o.createdAt, origin: orderOrigin({ attribution: o.attribution, coupons: o.coupons }) })) };
    if (action === 'addOutside') { // اتصدروا من لوحة المتجر نفسها: بيدخلوا تجميعة المتجر المفتوحة باختيار اللي بيبعت
      if (who.role === 'viewer') throw new HttpsError('permission-denied', 'للمشاهدة بس.');
      const want = new Set((Array.isArray(req.data?.refs) ? req.data.refs : []).map(String));
      const rows = (await outsideOrders(db, WS, brandId)).filter(o => want.has(String(o.number))).map(rowOf);
      if (!rows.length) throw new HttpsError('invalid-argument', 'اختار الطلبات الأول');
      return { added: rows.length, id: await addToBundle(db, WS, brandId, 'salla', rows, who.email) };
    }
    if (action === 'toPack') { // للمجهز في المحل على شاشته، وبتقفل التجميعة
      if (who.role === 'viewer') throw new HttpsError('permission-denied', 'للمشاهدة بس.');
      const r = await sendToPack(db, WS, brandId, String(id), who, { members: await allMembers(), notify: notifyUsers, note: String(req.data?.note || '') });
      await db.collection(`${WS}/events`).add({ type: 'bundle_sent', brandId, by: who.email, at: new Date(), text: `بعت التجميعة ${id} للمجهز (${r.to.join('، ')})` });
      return r;
    }
    if (action === 'repack') { // طلب اتجهز ورجع للمجهز تاني، من أي منصة (on = تراجع)
      if (who.role === 'viewer') throw new HttpsError('permission-denied', 'للمشاهدة بس.');
      const ref = String(req.data?.ref || ''), on = req.data?.on === true;
      if (!id || /\//.test(String(id)) || !ref) throw new HttpsError('invalid-argument', 'رقم الطلب ناقص');
      const r = await repack(db, WS, brandId, String(id), ref, on, who, { notify: notifyUsers, clear: clearNotices });
      if (!r.already) await db.collection(`${WS}/events`).add({ type: 'fulfillment', brandId, by: who.email, at: new Date(), text: on ? `رجع في ترجيع الطلب ${ref}، وبقى «جهز» تاني` : `رجّع الطلب ${ref} للتجهيز (${id})` });
      return r;
    }
    if (action === 'labels') return await bundleLabels(db, WS, brandId, String(id), await loadRules(db, WS, brandId));
    if (action === 'setLabel') {
      if (who.role === 'viewer') throw new HttpsError('permission-denied', 'للمشاهدة بس.');
      const r = await setLabel(db, WS, brandId, String(id), String(req.data?.ref || ''), req.data?.url);
      await db.collection(`${WS}/events`).add({ type: 'fulfillment', brandId, by: who.email, at: new Date(), text: `حط رابط بوليصة الطلب ${req.data?.ref} في التجميعة ${id}` });
      return r;
    }
    if (action === 'setInvoice') { // فاتورة المنصة (أمازون) بتترفع PDF على الطلب، وبتنزل مع التجميعة عند المجهز
      if (who.role === 'viewer') throw new HttpsError('permission-denied', 'للمشاهدة بس.');
      const r = await setInvoice(db, WS, brandId, String(id), String(req.data?.ref || ''), req.data?.pdf, { made: req.data?.made === true, pages: req.data?.pages || null });
      await db.collection(`${WS}/events`).add({ type: 'fulfillment', brandId, by: who.email, at: new Date(), text: `${req.data?.made === true ? 'المنصة عملت' : 'رفع'} فاتورة الطلب ${req.data?.ref} في التجميعة ${id}` });
      return r;
    }
    if (action === 'invoices') { // بيحجز أرقام فواتير، فمش للمشاهدة
      if (who.role === 'viewer') throw new HttpsError('permission-denied', 'للمشاهدة بس.');
      return await bundleInvoices(db, WS, brandId, String(id), who.email);
    }
    if (action === 'orderInvoice') return await orderInvoice(db, WS, brandId, String(req.data?.channel || ''), String(req.data?.ref || ''));
    if (action === 'originalInvoices') return await bundleOriginalInvoices(db, WS, brandId, String(id));
    if (action === 'invoiceOne') { // فاتورة طلب استلام من الفرع: مالوش بوليصة ولا تجميعة
      const oid = String(req.data?.id || ''), ref = String(req.data?.ref || '');
      if (!/^\d+$/.test(oid)) throw new HttpsError('invalid-argument', 'رقم الطلب ناقص');
      return await originalInvoices(db, WS, brandId, [{ id: oid, ref }], `فاتورة ${ref || oid}.pdf`);
    }
    if (action === 'lines') return { lines: await sallaLines(db, WS, brandId, req.data?.ids) }; // منتجات الطلبات بالصور والأسعار (قراية بس)
    if (action === 'channelBoard') { // صور وملاحظات طلبات منصة، واللي عند خدمة العملاء منها
      const ch = String(req.data?.channel || ''), { open, ...board } = await channelBoard(db, WS, brandId, ch), tasks = (await brandHandoffs(brandId)).filter(t => t.ref.channel === ch);
      // الطلب اتشحن أو اتلغى: مهمته مابقاش ليها لازمة. (القايمة لحد 80 طلب، فلو مليانة مانحكمش منها)
      const gone = open.length < 80 ? tasks.filter(t => !t.done && !open.includes(String(t.ref.order))) : [];
      if (gone.length) await closeHandoffs(gone, 'الطلب خرج من قايمة التجهيز (اتشحن أو اتلغى)', who).catch(e => console.warn('handoff close', e.message));
      const map = handoffMap(tasks.filter(t => !gone.includes(t)));
      return { ...board, handoffs: Object.fromEntries([...map].map(([k, v]) => [k.slice(ch.length + 1), handoffView(v)]).filter(([, v]) => v)) };
    }
    if (action === 'itemName') { // تصحيح الاسم العربي لمنتج جاي من منصة باسم إنجليزي (على المنصة دي بس، مابيغيّرش الإعلان نفسه)
      if (who.role === 'viewer') throw new HttpsError('permission-denied', 'للمشاهدة بس.');
      const ch = String(req.data?.channel || '');
      if (!CHANNEL_PREP[ch]) throw new HttpsError('invalid-argument', 'منصة مش معروفة');
      const r = await setItemName(db, WS, brandId, ch, req.data || {}, PREP_OPEN).catch(e => { throw new HttpsError('failed-precondition', String(e.message || e)); });
      await db.collection(`${WS}/events`).add({ type: 'fulfillment', brandId, by: who.email, at: new Date(), text: `عدّل اسم منتج في طلبات ${CH_NAME[ch] || ch}: ${r.name}`.slice(0, 300) });
      return r;
    }
    if (action === 'ourName') { // اسم المنتج عندنا، بيظهر جنب اسمه على المنصة في الطلب وعند المجهز
      if (who.role === 'viewer') throw new HttpsError('permission-denied', 'للمشاهدة بس.');
      const ch = String(req.data?.channel || '');
      if (!CHANNEL_PREP[ch]) throw new HttpsError('invalid-argument', 'منصة مش معروفة');
      const r = await setOurNames(db, WS, brandId, ch, req.data?.rows, PREP_OPEN).catch(e => { throw new HttpsError('failed-precondition', String(e.message || e)); });
      await db.collection(`${WS}/events`).add({ type: 'fulfillment', brandId, by: who.email, at: new Date(), text: `حدّد اسم ${r.count === 1 ? 'منتج' : r.count + ' منتج'} عندنا في طلبات ${CH_NAME[ch] || ch}` });
      return r;
    }
    if (action === 'receipt') { // إيصال التحويل البنكي من طلب سلة، لرسالة المالك
      if (who.role === 'viewer') throw new HttpsError('permission-denied', 'للمشاهدة بس.');
      if (!/^\d+$/.test(String(id || ''))) throw new HttpsError('invalid-argument', 'رقم الطلب ناقص');
      return await orderReceipt(db, WS, brandId, String(id));
    }
    if (action === 'note') { // ملاحظة على الطلب، وممكن توقفه عن الإصدار لحد ما حد يفكّها
      if (who.role === 'viewer') throw new HttpsError('permission-denied', 'للمشاهدة بس.');
      const ref = String(req.data?.ref || ''), text = String(req.data?.text || '').trim().slice(0, 500), hold = req.data?.hold === true;
      const ch = String(req.data?.channel || 'salla');
      if (!(ch === 'salla' ? /^\d{1,20}$/ : /^[\w-]{1,60}$/).test(ref) || (ch !== 'salla' && !CHANNEL_PREP[ch])) throw new HttpsError('invalid-argument', 'رقم الطلب ناقص');
      if (hold && !text) throw new HttpsError('invalid-argument', 'اكتب سبب الوقف');
      const nref = notesCol(db, WS, brandId).doc(noteKey(ch, ref));
      if (text) await nref.set({ text, hold, by: who.email, byName: who.name || who.email, at: new Date().toISOString() }); else await nref.delete();
      await db.collection(`${WS}/events`).add({ type: 'fulfillment', brandId, by: who.email, at: new Date(), text: !text ? `شال ملاحظة الطلب ${ref}` : `${hold ? 'وقّف' : 'كتب ملاحظة على'} الطلب ${ref}: ${text}` });
      return { ok: true };
    }
    if (action === 'payOk') { // «الفلوس وصلت» على طلب منصة: نفس اللي يقدر يصدر (قاعدة issueWho)، وok: false بيرجّعه للانتظار
      const ch = String(req.data?.channel || ''), ref = String(req.data?.ref || ''), ok = req.data?.ok !== false, rules = channelRules(await loadRules(db, WS, brandId), ch);
      if (who.role === 'viewer' || !canIssueRule(rules, who)) throw new HttpsError('permission-denied', 'التأكيد للي يقدر يصدر بس (قواعد البراند).');
      const r = await setPayOk(db, WS, brandId, ch, ref, ok, rules, who);
      await db.collection(`${WS}/events`).add({ type: 'fulfillment', brandId, by: who.email, at: new Date(), text: `${ok ? (r.kind === 'bank' ? 'أكّد وصول تحويل' : 'راجع الدفع عند الاستلام في') : 'رجّع لانتظار التأكيد'} الطلب ${ref}` });
      return r;
    }
    if (action === 'pickup') { // استلام من الفرع: استلم / ما استلمش / رجّعه / شيله
      if (who.role === 'viewer') throw new HttpsError('permission-denied', 'للمشاهدة بس.');
      return await pickupPress(brandId, req.data || {}, who);
    }
    if (action === 'gifts') return await bundleGifts(db, WS, brandId, String(id));
    if (action === 'amazonPrep') return await amazonPrep(db, WS, brandId);
    if (action === 'prep') return await channelPrep(db, WS, brandId, String(req.data?.channel || 'amazon'));
    if (['channelShip', 'aramexShip', 'channelPlan'].includes(action)) { // إصدار طلبات منصة بحساب البراند عند شركة الشحن (aramexShip = الاسم القديم): نفس قاعدة «مين يقدر يصدر» (المعاينة فيها بيانات العملاء)
      const rules = channelRules(await loadRules(db, WS, brandId), String(req.data?.channel || ''));
      if (!canIssueRule(rules, who)) throw new HttpsError('permission-denied', 'الإصدار على المنصة دي مش من صلاحياتك (قواعد إصدارها).');
      if (action !== 'channelPlan' && rules.issueDays === 'sat-thu' && isFridayRiyadh()) throw new HttpsError('failed-precondition', 'قواعد المنصة: مفيش إصدار يوم الجمعة، بيتأجل للسبت.');
      if (action === 'channelPlan') return await channelPlan(db, WS, brandId, String(req.data?.channel || ''), rules);
      const r = await channelShip(db, WS, brandId, req.data || {}, rules, who.email);
      await db.collection(`${WS}/events`).add({ type: 'aramex_ship', brandId, by: who.email, at: new Date(), text: `بوليصة ${CARRIERS[r.carrier].name} ${r.awb} لطلب ${req.data?.channel} ${req.data?.number}` });
      return r;
    }
    if (action === 'amazonConfirm') { // إعادة تأكيد الشحن على أمازون برقم تتبع البوليصة (لو فشل وقت الإصدار)
      if (who.role === 'viewer') throw new HttpsError('permission-denied', 'للمشاهدة بس.');
      return await amazonConfirm(db, WS, brandId, String(req.data?.number || ''), who.email);
    }
    if (action === 'addChannel') {
      if (who.role === 'viewer') throw new HttpsError('permission-denied', 'للمشاهدة بس.');
      const ach = String(req.data?.channel || '');
      return await addChannelOrders(db, WS, brandId, ach, req.data?.numbers, who.email, channelRules(await loadRules(db, WS, brandId), ach));
    }
    if (action === 'collect') {
      if (who.role === 'viewer') throw new HttpsError('permission-denied', 'للمشاهدة بس.');
      return await collectIssued(db, WS, brandId, who.email);
    }
    if (action === 'handoff') { // رسالة دعم ← مهمة عاجلة لخدمة العملاء في «مهامي» + تنبيه (بالأدوار، لأي براند)
      if (who.role === 'viewer') throw new HttpsError('permission-denied', 'للمشاهدة بس.');
      const { ref, text = '' } = req.data || {}, ch = String(req.data?.channel || 'salla'), shop = ch === 'salla', kind = shop ? kindOf(req.data?.kind) : 'support';
      if (!ref || !String(text).trim()) throw new HttpsError('invalid-argument', 'ناقص رقم الطلب أو الرسالة');
      // طلب منصة: لازم يكون مفتوح عندنا، ومن غير اسم العميل ولا رقمه (سياسة بيانات المنصات)
      const po = shop ? null : CHANNEL_PREP[ch] && (await db.collection(`${WS}/brands/${brandId}/orders`).where('channel', '==', ch).where('number', '==', String(ref)).limit(1).get()).docs[0]?.data();
      if (!shop && (!po || !PREP_OPEN.includes(po.status))) throw new HttpsError('failed-precondition', 'الطلب ده مابقاش مفتوح (اتشحن أو اتلغى).');
      const customer = shop ? req.data?.customer || '' : '';
      const open = (await db.collection(`${WS}/tasks`).where('done', '==', false).where('brandId', '==', brandId).get()).docs.map(d => d.data());
      const dup = open.find(t => t.ref?.kind === 'handoff' && sameOrder(t, ch, ref) && t.ref.what === kind);
      if (dup) return { already: true, assigneeName: dup.assigneeName };
      const members = await allMembers();
      const { agents, watchers } = handoffPeople(members, await loadRules(db, WS, brandId), cs.agentsFor(members, brandId, {}, 'service'));
      const load = {}; open.forEach(t => { load[t.assignee] = (load[t.assignee] || 0) + 1; });
      // طلب عمله الفريق: اللي عمله أولى واحد يأكده، لو اسمه معروف في فريق البراند
      const w1 = s => String(s || '').trim().split(/\s+/)[0], by = kind === 'teamTransfer' && w1(req.data?.teamBy);
      const maker = by ? members.filter(m => w1(m.name) === by && (m.isAdmin || m.brands?.[brandId])) : [];
      const agent = maker.length === 1 ? maker[0] : cs.pickAgent(agents, load);
      if (!agent) throw new HttpsError('failed-precondition', 'مفيش حد بدور خدمة العملاء في البراند ده');
      const { label, todo } = HANDOFFS[kind];
      const so = !shop ? null : await sallaOrderByRef(db, WS, brandId, String(ref)).catch(e => { console.warn('handoff link', e.message); return null; });
      const cu = so?.order?.customer || {}, phone = !shop ? '' : req.data?.phone || String((cu.mobile_code || '') + (cu.mobile || '')).replace(/\D/g, '');
      const t = { assignee: agent.email.toLowerCase(), assigneeName: agent.name || agent.email, brandId, module: 'sales',
        title: `🔴 عاجل: ${label} — طلب ${shop ? '' : (CH_NAME[ch] || ch) + ' '}#${ref}${customer ? ' (' + customer + ')' : ''}`,
        details: !shop ? [String(text), '', CHANNEL_TODO].join('\n') : [...(kind === 'teamTransfer' ? [] : [`ابعت للعميل${phone ? ' على ' + phone : ''}:`]), text, '', todo].join('\n'),
        due: new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Riyadh' }).format(new Date()), priority: 'high', watchers,
        ref: { kind: 'handoff', order: String(ref), what: kind, label: `طلب #${ref}`, ...(shop ? {} : { channel: ch }) }, handoff: { reason: label, text: String(text), phone: String(phone), salla: so?.admin || null, ...(shop ? {} : { link: prepOrderUrl(po), site: CH_NAME[ch] || ch }) },
        by: who.email, byName: who.name || who.email, done: false, at: new Date() };
      const tref = await db.collection(`${WS}/tasks`).add(t);
      await notifyUsers([t.assignee], { type: 'task', key: 'task:' + tref.id, title: t.title, body: text, long: true, link: '#/all/mytasks', brandId }, { email: who.email, name: who.name || '' });
      const fyi = watchers.filter(e => e !== t.assignee && e !== who.email);
      if (fyi.length) await notifyUsers(fyi, { type: 'task', title: `👀 للعلم: ${label} — طلب #${ref} عند ${t.assigneeName}`, body: 'للمتابعة بس، مش مطلوب منك حاجة. هيوصلك لما يخلص.', link: '#/all/mytasks', brandId }, { email: who.email, name: who.name || '' });
      await db.collection(`${WS}/events`).add({ type: 'task', brandId, by: who.email, at: new Date(), text: `حوّل ${label} للطلب ${ref} لـ ${t.assigneeName}` });
      return { ok: true, assigneeName: t.assigneeName };
    }
    if (action === 'handoffBack') { // التجهيز بيسحب الطلب من خدمة العملاء (اتحل من غيرهم)، والطلب بيتفحص تاني عادي
      if (who.role === 'viewer') throw new HttpsError('permission-denied', 'للمشاهدة بس.');
      const n = await closeHandoffs((await brandHandoffs(brandId)).filter(t => !t.done && sameOrder(t, String(req.data?.channel || 'salla'), req.data?.ref)), `رجّعه للإصدار ${who.name || who.email}`, who);
      if (n) await db.collection(`${WS}/events`).add({ type: 'task', brandId, by: who.email, at: new Date(), text: `رجّع الطلب ${req.data?.ref} من خدمة العملاء لقايمة الإصدار` });
      return { ok: true, n };
    }
    if (action === 'close') {
      if (who.role === 'viewer') throw new HttpsError('permission-denied', 'للمشاهدة بس.');
      const r = await closeBundle(db, WS, brandId, String(id), who.email);
      await db.collection(`${WS}/events`).add({ type: 'bundle_sent', brandId, by: who.email, at: new Date(), text: `التجميعة ${id} اتبعتت` });
      return r;
    }
  } catch (e) { if (e instanceof HttpsError) throw e; throw new HttpsError('failed-precondition', String(e.message || e)); }
  throw new HttpsError('invalid-argument', 'أمر مش معروف');
});

// ===== «تجهيز المحل»: التجميعات اللي اتبعتت للمجهز =====
const packingRun = packingHandlers({ db, WS, HttpsError, notify: (...a) => notifyUsers(...a), clear: k => clearNotices(k), files: {
  labels: async (b, id) => bundleLabels(db, WS, b, id, await loadRules(db, WS, b)),
  invoices: (b, id) => bundleOriginalInvoices(db, WS, b, id),
  gifts: (b, id) => bundleGifts(db, WS, b, id),
  lines: (b, ids) => sallaLines(db, WS, b, ids),
  pickupInvoice: async (b, ref) => { const p = await getPickup(db, WS, b, ref); if (!p?.id) throw new Error('الطلب ده مابقاش في استلامات الفرع.'); return originalInvoices(db, WS, b, [{ id: p.id, ref: p.ref }], `فاتورة ${p.ref}.pdf`); },
}, pickup: pickupPress, members: () => allMembers() });
export const packing = onCall({ region: 'europe-west1', timeoutSeconds: 300, memory: '512MiB' }, req => packingRun(req.auth, req.data || {}));
// «طلبات المصنع»: اللي المجهز بعته يتصنّع، وداشبورد مستلم الطلبات في المصنع
const factoryRun = factoryHandlers({ db, WS, HttpsError, notify: (...a) => notifyUsers(...a), clear: k => clearNotices(k), members: () => allMembers(), desk: id => deskOf(db, WS, id) });
export const factory = onCall({ region: 'europe-west1', timeoutSeconds: 120, memory: '512MiB' }, req => factoryRun(req.auth, req.data || {}));

// ===== أدوات سلة: حالة الطلب (تجهيز الطلبات) والسلات المتروكة وملف العميل والكوبونات (خدمة العملاء) =====
// الكوبون لأي دور في المبيعات غير المشاهد (زي تطبيق المبيعات بالظبط)، وقواعد البراند بتقفله على المدير لو حابب
const TOOL_NEEDS = { statuses: ['fulfillment', 'sales'], setStatus: ['fulfillment:manager'], orderStates: ['fulfillment'], order: ['sales', 'fulfillment', 'orders', 'inbox'], carts: ['sales'], customer: ['sales', 'fulfillment'], coupon: ['sales'] };
export const sallaTools = onCall({ region: 'europe-west1', timeoutSeconds: 120 }, async req => {
  const { brandId, action, args = {} } = req.data || {};
  const email = req.auth?.token?.email?.toLowerCase();
  if (!email || !req.auth.token.email_verified) throw new HttpsError('unauthenticated', 'لازم تسجّل دخول.');
  const m = (await db.doc(`${WS}/members/${email}`).get()).data();
  const admin = !!(m?.isAdmin || m?.isOwner), roleOf = mod => modRole(m, brandId, mod);
  if (action === 'probe') { // تشخيص لمدير النظام بس: قراءة GET لمسارات سلة محددة (مثلًا: هل فيه رصيد محفظة الشحن؟)
    if (!m?.isAdmin) throw new HttpsError('permission-denied', 'لمدير النظام بس.');
    const PROBE = ['store/info', 'settings?entity=store', 'settings?entity=orders', 'transactions?per_page=1', 'wallet', 'store/wallet', 'merchant/wallet', 'shipping/wallet', 'shipments/wallet', 'payments/balance', 'settlements', 'apps/subscriptions'];
    const sec = await resolveSecret((await db.doc(`${WS}/secrets/${brandId}_salla`).get()).data());
    if (!sec?.accessToken) throw new HttpsError('failed-precondition', 'سلة مش متوصلة');
    const r = await sallaRelay();
    const out = [];
    for (const p of PROBE) { try { const x = await sallaCall(r, sec.accessToken, 'get', p); out.push({ path: p, status: x.status, body: JSON.stringify(x.body ?? '').slice(0, 600) }); } catch (e) { out.push({ path: p, error: String(e.message || e).slice(0, 200) }); } }
    return { scope: sec.scope || null, results: out };
  }
  if (action === 'probeProduct') { // تشخيص لمدير النظام بس: تجربة حقول على منتج تجربة (اسمه بيبدأ بـ 🧪) وقراية اللي اتقبل منها. مابيلمسش أي منتج تاني.
    if (!m?.isAdmin) throw new HttpsError('permission-denied', 'لمدير النظام بس.');
    const ref = String(req.data?.ref || ''); const body = req.data?.body;
    if (!/^\d+$/.test(ref)) throw new HttpsError('invalid-argument', 'رقم المنتج.');
    const sec = await resolveSecret((await db.doc(`${WS}/secrets/${brandId}_salla`).get()).data());
    if (!sec?.accessToken) throw new HttpsError('failed-precondition', 'سلة مش متوصلة');
    const r = await sallaRelay();
    const pick = d => ({ name: d?.name, status: d?.status, show_in_mahly_app: d?.show_in_mahly_app, mahly_category_id: d?.mahly_category_id, google_taxonomy: d?.google_taxonomy ?? null, salla_taxonomy: d?.salla_taxonomy ?? null, manufacture_country: d?.manufacture_country ?? null, channels: d?.channels, mpn: d?.mpn, gtin: d?.gtin });
    const before = await sallaCall(r, sec.accessToken, 'get', `products/${ref}`);
    const cur = before.body?.data;
    if (!String(cur?.name || '').startsWith('🧪')) throw new HttpsError('failed-precondition', 'ده مش منتج تجربة (اسمه لازم يبدأ بـ 🧪).');
    if (!body || typeof body !== 'object') return { before: pick(cur) };
    const put = await sallaCall(r, sec.accessToken, 'put', `products/${ref}`, { name: cur.name, price: cur.price?.amount, ...body });
    const after = await sallaCall(r, sec.accessToken, 'get', `products/${ref}`);
    return { status: put.status, error: put.status >= 300 ? JSON.stringify(put.body?.error || put.body || '').slice(0, 600) : null, before: pick(cur), after: pick(after.body?.data) };
  }
  const need = TOOL_NEEDS[action]; if (!need) throw new HttpsError('invalid-argument', 'أمر مش معروف');
  const ok = admin || need.some(n => { const [mod, role] = n.split(':'); const r = roleOf(mod); return r && r !== 'viewer' && (!role || r === role); });
  if (!ok) throw new HttpsError('permission-denied', 'مالكش صلاحية على الحركة دي.');
  let rules = null, counter = null;
  if (action === 'coupon') { // قواعد البراند: مين يعمل كوبون، أقصى نسبة، وحد اليوم لكل موظف
    rules = await loadRules(db, WS, brandId);
    if (rules.couponWho === 'off') throw new HttpsError('permission-denied', 'الكوبونات مقفولة في قواعد البراند.');
    if (rules.couponWho === 'manager' && !admin && roleOf('sales') !== 'manager') throw new HttpsError('permission-denied', 'الكوبون لمدير القسم بس (قواعد البراند).');
    const perDay = Number((rules.couponPerDayBy || {})[email] ?? rules.couponPerDay) || 0;
    if (perDay > 0 && !admin) {
      counter = db.doc(`${WS}/counters/coupon_${brandId}_${email}_${new Date(Date.now() + 3 * 36e5).toISOString().slice(0, 10)}`);
      const used = (await counter.get()).data()?.n || 0;
      if (used >= perDay) throw new HttpsError('resource-exhausted', `خلصت حد الكوبونات النهارده (${perDay}).`);
    }
  }
  try {
    const out = await sallaTool(db, WS, brandId, action, args, rules);
    // رقم العميل لنفس اللي بيشوفوا ملفه (المبيعات والتجهيز) بس
    if (action === 'order' && out && !admin && !TOOL_NEEDS.customer.some(k => { const r = roleOf(k); return r && r !== 'viewer'; })) delete out.phone;
    if (counter) await counter.set({ n: FieldValue.increment(1), at: new Date() }, { merge: true });
    if (['setStatus', 'coupon'].includes(action)) await db.collection(`${WS}/events`).add({ type: 'salla_' + action, brandId, by: email, at: new Date(), text: action === 'setStatus' ? `غيّر حالة ${(args.refs || []).join('، ')} في سلة` : `عمل كوبون ${out.code}` });
    return out;
  } catch (e) { throw new HttpsError('failed-precondition', e.message); }
});

// ===== تطبيق المبيعات وخدمة العملاء: بيانات سلة للموظف (ملف العميل وطلباته وتتبعها، والتأكد من رقم طلب) =====
// تطبيق المبيعات بتاع أنهي براند: brandId لو التطبيق بعته، وإلا البراند اللي لينك تطبيقه (modules.sales.legacyUrl)
// هو اللي الطلب جاي منه، وإلا البراند الوحيد اللي قسم المبيعات مفعّل فيه. (من غير اسم براند ثابت في الكود)
let salesBrands = null;
async function salesAppBrand(req) {
  const asked = String(req.body?.brandId || '');
  if (/^[\w-]{1,40}$/.test(asked)) return asked;
  if (!salesBrands || salesBrands.at < Date.now() - 10 * 60e3) {
    const list = (await db.collection(`${WS}/brands`).get()).docs.map(d => ({ id: d.id, ...d.data() })).filter(b => !b.archived && b.modules?.sales?.enabled);
    salesBrands = { at: Date.now(), list };
  }
  const { list } = salesBrands;
  const withApp = list.filter(b => b.modules.sales.legacyUrl);
  const ref = String(req.get('referer') || '');
  const byRef = withApp.find(b => ref && ref.startsWith(String(b.modules.sales.legacyUrl).replace(/[?#].*$/, '')));
  return (byRef || (withApp.length === 1 ? withApp[0] : null) || (list.length === 1 ? list[0] : null) || withApp[0] || null)?.id || null;
}
// تقرير فريق المبيعات (من تطبيق المبيعات أو من السيرفر نفسه) لمدير النظام، مرة واحدة في اليوم لكل نوع: أول واحد يوصل بيقفل الباب
const reportLock = (brandId, kind, date) => db.doc(`${WS}/counters/salesreport_${brandId}_${kind}_${date}`);
async function sendSalesReport(brandId, kind, report, by) {
  const rep = cleanReport(kind, report), lock = reportLock(brandId, rep.kind, rep.date);
  try { await lock.create({ at: new Date(), by: by.email }); } catch (e) { if (e.code === 6 || /already exists/i.test(e.message)) return { dup: true }; throw e; }
  const brand = (await db.doc(`${WS}/brands/${brandId}`).get()).data() || {};
  const f = formatReport(rep, brand.name || '', brand.currency || 'SAR');
  if (!f) { await lock.set({ skipped: 'all-started', brandId, kind: rep.kind, date: rep.date, rep }, { merge: true }); return { sent: 0, skipped: true }; }
  const mem = await db.collection(`${WS}/members`).get();
  const to = mem.docs.filter(d => d.data().isAdmin).map(d => d.id);
  const out = await notifyUsers(to, { type: 'report', title: f.title, body: f.body, long: true, link: `#/${brandId}/sales`, brandId }, by);
  await lock.set({ sent: out.sent, pushed: out.pushed, title: f.title, body: f.body, brandId, kind: rep.kind, date: rep.date, rep }, { merge: true });
  return out;
}
// رأي عميل واحد لفولدر المكتبة على الدرايف، ومرة واحدة لكل رأي
async function uploadReview(brandId, id, it, by) {
  const own = (await db.doc(`${WS}/brands/${brandId}`).get()).data()?.storage, folderId = own?.drive ? own.content.id : folderIdOf((await loadRules(db, WS, brandId)).reviewsFolder); // درايف البراند: «المحتوى/آراء العملاء»
  if (!folderId) throw Object.assign(new Error('فولدر مكتبة الآراء مش متحدد في قواعد البراند.'), { status: 412 });
  const lock = db.doc(`${WS}/counters/lib_${brandId}_${id}`), prev = (await lock.get()).data();
  if (prev?.link) return { link: prev.link, dup: true };
  const links = [];
  for (const f of libFiles(it)) {
    const r = await driveCall(brandId, { action: 'libUpload', folderId, fileName: f.fileName, mime: f.mime, data: f.b64 });
    if (!r?.ok) throw new Error(r?.error || 'الوسيط مارفعش الملف (محتاج نسخة الوسيط الجديدة؟)');
    links.push(r.url);
  }
  await lock.set({ link: links[0], files: links.length, at: new Date(), by });
  return { link: links[0], files: links.length };
}
export const salesSalla = onRequest({ region: 'europe-west1', timeoutSeconds: 540, memory: '512MiB' }, async (req, res) => {
  const origin = req.get('origin') || '';
  if (APP_ORIGINS.includes(origin)) { res.set('Access-Control-Allow-Origin', origin); res.set('Vary', 'Origin'); }
  res.set('Access-Control-Allow-Headers', 'Authorization, Content-Type'); res.set('Access-Control-Allow-Methods', 'POST');
  if (req.method === 'OPTIONS') return res.status(204).send('');
  try {
    // الدخول بمفتاح المنصة، أو بمفتاح التطبيق القديم لحد ما يتقفل
    const jwt = String(req.get('authorization') || '').replace(/^Bearer /, '');
    const tok = await getAuth().verifyIdToken(jwt).catch(() => verifyFor('sales', jwt));
    if (!tok.email_verified) return res.status(401).json({ error: 'لازم تسجّل دخول.' });
    const email = String(tok.email || '').toLowerCase();
    const m = email && (await db.doc(`${WS}/members/${email}`).get()).data();
    const brandId = await salesAppBrand(req);
    if (!brandId) return res.status(400).json({ error: 'مش لاقي البراند اللي تطبيق المبيعات ده بتاعه (لينك التطبيق في إعدادات قسم المبيعات).' });
    const role = modRole(m, brandId, 'sales');
    if (!role) return res.status(403).json({ error: 'إيميلك مش متضاف في المنصة لقسم المبيعات. كلّم الإدارة.' });
    const { action, args = {} } = req.body || {};
    const brandDoc = (await db.doc(`${WS}/brands/${brandId}`).get()).data();
    const storeTool = async (act, a, rules) => salesSource(brandDoc) === 'woocommerce' ? wooTool(wooClient((await wooSecret(db, WS, brandDoc)).sec), act, a, rules) : sallaTool(db, WS, brandId, act, a, rules);
    if (action === 'customer') {
      const out = await storeTool('customer', { q: String(args.phone || '').replace(/\D/g, '') });
      // التتبع من طلبات المنصة، ولو البيانات لسه في التطبيق القديم فمن لوحة تجهيز الطلبات
      if (salesNative(brandDoc?.modules?.sales)) try {
        const refs = out.orders.map(o => String(o.ref)).slice(0, 30);
        const mine = refs.length ? (await db.collection(`${WS}/brands/${brandId}/orders`).where('number', 'in', refs).get()).docs.map(d => d.data()) : [];
        for (const m of mine) { const o = out.orders.find(x => String(x.ref) === String(m.number)); if (o && m.shipping) { o.tracking = m.shipping.tracking || o.tracking || ''; o.courier = m.shipping.provider || o.courier || ''; } }
      } catch (e) { out.boardError = e.message; }
      else try {
        const cfg = await boardConfig(db, WS, brandId);
        const board = await boardCall(cfg, { role: 'manager', name: 'المبيعات' }, 'getData', []) // قراءة بس;
        const by = new Map((board.orders || []).map(o => [String(o['رقم الطلب']), o]));
        for (const o of out.orders) { const b = by.get(String(o.ref)); if (b) { o.tracking = String(b['رقم البوليصة'] || ''); o.courier = b['شركة الشحن'] || ''; o.stage = b['المرحلة'] || ''; } }
      } catch (e) { out.boardError = e.message; }
      return res.json(out);
    }
    if (action === 'syncData') {
      if (role !== 'manager') return res.status(403).json({ error: 'المزامنة للإدارة بس' });
      if (salesSource(brandDoc) === 'woocommerce') return res.status(400).json({ error: 'السحب بتاع المتجر ده بيشتغل من السيرفر لوحده.' });
      return res.json(await salesSyncData(db, WS, brandId, { mode: args.mode === 'full' ? 'full' : 'carts', openCarts: Array.isArray(args.openCarts) ? args.openCarts.slice(0, 500) : [] }));
    }
    if (action === 'coupon') { // كوبون للعميل من تطبيق المبيعات، بنفس قواعد البراند (مين، أقصى نسبة، حد اليوم)
      const rules = await loadRules(db, WS, brandId), boss = !!(m.isAdmin || m.isOwner);
      if (rules.couponWho === 'off') return res.status(403).json({ error: 'الكوبونات مقفولة في قواعد البراند.' });
      if (rules.couponWho === 'manager' && role !== 'manager') return res.status(403).json({ error: 'الكوبون لمدير القسم بس (قواعد البراند).' });
      if (role === 'viewer') return res.status(403).json({ error: 'مالكش صلاحية تعمل كوبون.' });
      let counter = null;
      const perDay = Number((rules.couponPerDayBy || {})[email] ?? rules.couponPerDay) || 0;
      if (perDay > 0 && !boss) {
        counter = db.doc(`${WS}/counters/coupon_${brandId}_${email}_${new Date(Date.now() + 3 * 36e5).toISOString().slice(0, 10)}`);
        if (((await counter.get()).data()?.n || 0) >= perDay) return res.status(429).json({ error: `خلصت حد الكوبونات النهارده (${perDay}).` });
      }
      const out = await storeTool('coupon', { amount: +args.amount, days: Math.min(+args.days || 3, 7), customerId: args.customerId || undefined }, rules);
      if (counter) await counter.set({ n: FieldValue.increment(1), at: new Date() }, { merge: true });
      if (out?.code) await db.doc(`${WS}/brands/${brandId}/m/accounting/attrib/c_${String(out.code).toUpperCase().replace(/[^\w-]/g, '').slice(0, 60)}`)
        .set({ by: email, name: m.name || email, via: 'coupon', at: new Date() }, { merge: true }).catch(() => {});
      await db.collection(`${WS}/events`).add({ type: 'salla_coupon', brandId, by: email, at: new Date(), text: `عمل كوبون ${out.code} (${+args.amount}%) من تطبيق المبيعات${args.phone ? ' لعميل ' + String(args.phone).slice(-4) : ''}` });
      return res.json(out);
    }
    if (action === 'lowRating') { // تقييم ضعيف من عميل: إشعار فوري للمدير ومدير المبيعات
      if (role === 'viewer') return res.status(403).json({ error: 'مالكش صلاحية.' });
      const r = +args.rating || 0;
      if (!(r >= 1 && r <= 3)) return res.json({ sent: 0 });
      const mem = await db.collection(`${WS}/members`).get();
      const to = mem.docs.filter(d => { const x = d.data(); return modRole(x, brandId, 'sales') === 'manager'; }).map(d => d.id).filter(e => e !== email);
      const out = await notifyUsers(to, { type: 'low_rating', title: `⚠️ تقييم ${r} من 5 من عميل`, body: `${String(args.name || 'عميل').slice(0, 40)}${args.ref ? ' · طلب ' + String(args.ref).slice(0, 15) : ''}${args.note ? ' · ' + String(args.note).slice(0, 120) : ''}`, link: `#/${brandId}/sales`, brandId }, { email, name: m.name || '' });
      return res.json({ sent: to.length, out: !!out });
    }
    if (action === 'extAsk' || action === 'extDone') { // «طلب شراء خارجي»: الموظف طلب (إشعار للمديرين)، أو المدير رد (إشعار للموظف)
      const id = String(args.id || ''), q = /^req_\w{1,190}$/.test(id) && salesNative(brandDoc?.modules?.sales) ? (await nativeFs(db, WS, brandId).collection('leads').doc(id).get()).data() : null;
      const n = extNotice(action, q, { email, role });
      if (!n) return res.status(403).json({ error: 'الطلب ده مش موجود أو مش من صلاحياتك.' });
      const key = `extorder:${brandId}:${id}`;
      if (action === 'extDone') await clearNotices(key);
      const to = n.to ? [n.to] : (await db.collection(`${WS}/members`).get()).docs.filter(d => { const x = d.data(); return modRole(x, brandId, 'sales') === 'manager' && !(x.isOwner && !x.isAdmin); }).map(d => d.id);
      await notifyUsers(to.filter(e => e !== email), { type: 'info', title: n.title, body: n.body, link: `#/${brandId}/sales`, brandId, ...(action === 'extAsk' ? { key } : {}) }, { email, name: m.name || '' });
      return res.json({ sent: to.length });
    }
    if (action === 'report') { // تقارير فريق المبيعات (بدل مهام Claude المجدولة): التطبيق بيبعت الأرقام، وهنا بتتصاغ وتتبعت لمدير النظام مرة واحدة في اليوم لكل نوع
      if (role !== 'manager') return res.status(403).json({ error: 'التقارير للإدارة بس' });
      return res.json(await sendSalesReport(brandId, String(args.kind || ''), args.report || {}, { email, name: 'تطبيق المبيعات' }));
    }
    if (action === 'libUpload') { // مكتبة آراء العملاء على الدرايف (بدل مهمة Claude المجدولة): رأي واحد في كل طلب، ومرة واحدة لكل رأي
      if (role !== 'manager') return res.status(403).json({ error: 'رفع المكتبة للإدارة بس' });
      const it = args.item || {}, id = String(it.id || '').replace(/[^\w-]/g, '').slice(0, 60);
      if (!id) return res.status(400).json({ error: 'ناقص رقم الرأي' });
      try { return res.json(await uploadReview(brandId, id, it, email)); }
      catch (e) { return res.status(e.status || 502).json({ error: e.message }); }
    }
    if (action === 'order') {
      const out = await storeTool('customer', { q: salesSource(brandDoc) === 'woocommerce' ? String(args.ref || '') : String(args.ref || '').replace(/\D/g, ''), kind: 'order' });
      const o = out.orders.find(x => String(x.ref) === String(out.ref ?? args.ref)) || null;
      const want = String(args.phone || '').replace(/\D/g, '').slice(-9);
      return res.json({ found: !!o, order: o, sameCustomer: !!(o && want && out.customer?.phone.slice(-9) === want), customerName: o ? out.customer?.name : '' });
    }
    return res.status(400).json({ error: 'أمر مش معروف' });
  } catch (e) { return res.status(e.code?.startsWith?.('auth/') ? 401 : 500).json({ error: e.message }); }
});

// ===== الإشعارات =====
// notifyUsers لأي دالة هنا. ملف قسم تاني: import { makeNotifier } from './notify.js' ثم makeNotifier(db, WS)(emails, { type, title, body, link, brandId })
const notifyUsers = makeNotifier(db, WS);
// إشعار حاجة اتحلت يتشال من الجرس: clearNotices('task:' + id) وهكذا (شوف key في notify.js)
const clearNotices = makeClearer(db, WS);
const memberOf = async email => { const s = await db.doc(`${WS}/members/${email}`).get(); return s.exists ? { email, ...s.data() } : null; };

// إشعار من المنصة: المالك/مدير النظام لأي حد، ومدير القسم لفريق قسمه في البراند بس.
export const sendNotice = onCall({ region: 'europe-west1', timeoutSeconds: 60 }, async req => {
  const email = req.auth?.token?.email?.toLowerCase();
  if (!email || !req.auth.token.email_verified) throw new HttpsError('unauthenticated', 'لازم تسجّل دخول.');
  const me = await memberOf(email);
  if (!me) throw new HttpsError('permission-denied', 'مش في الفريق.');
  const { title, body, link, brandId } = req.data || {};
  // target = { to | all | admins | brandId, module }؛ وكمان مقبول to في أول مستوى (زي قسم الموظف المثالي)
  const target = req.data?.target || (req.data?.to ? { to: [].concat(req.data.to) } : {});
  const type = ['notice', 'star', 'task', 'info'].includes(req.data?.type) ? req.data.type : 'notice';
  if (!String(title || '').trim()) throw new HttpsError('invalid-argument', 'اكتب عنوان الإشعار.');
  const members = (await db.collection(`${WS}/members`).get()).docs.map(d => ({ email: d.id, ...d.data() }));
  // المدير لأي حد، مدير البراند لفريق براندُه، ومدير القسم لفريق قسمه
  if (!ai.canNotify(me, target, members)) throw new HttpsError('permission-denied', 'الإرسال للمديرين، أو مدير البراند/القسم لفريقه بس.');
  const to = recipients(members, target).filter(e => e !== email || target.to);
  if (!to.length) throw new HttpsError('failed-precondition', 'مفيش حد بالاختيار ده.');
  const r = await notifyUsers(to, { type, title, body, link, brandId: target.brandId || brandId || null }, { email, name: me.name || '' });
  await db.collection(`${WS}/events`).add({ type: 'notice', text: `بعت إشعار «${String(title).slice(0, 60)}» لـ ${to.length} شخص`, brandId: target.brandId || null, by: email, at: new Date() });
  return r;
});

// ===== الدخول بالبصمة =====
// تجربة الإشعارات: يبعت لصاحب الطلب إشعار ويرجّع اتبعت لكام جهاز، وسبب الفشل بكلام مفهوم.
export const pushTest = onCall({ region: 'europe-west1', timeoutSeconds: 60 }, async req => {
  const email = req.auth?.token?.email?.toLowerCase();
  if (!email || !req.auth.token.email_verified) throw new HttpsError('unauthenticated', 'لازم تسجّل دخول.');
  const me = await memberOf(email);
  if (!me) throw new HttpsError('permission-denied', 'مش في الفريق.');
  const r = await notifyUsers([email], { type: 'info', title: '✅ تجربة الإشعارات', body: 'لو شايف الرسالة دي على شاشة الموبايل أو الكمبيوتر، الإشعارات شغالة.', link: '#/all/me', tag: 'push-test', always: true }, { email, name: 'Mahal Comp' });
  return { devices: r.devices, pushed: r.pushed, errors: r.errors.map(pushErrorText) };
});

// تنضيف الجرس: الإشعارات اللي عدّى عليها 60 يوم بتتمسح كل يوم (الجرس بيعرض آخر 150 بس)
export const cleanupNotifications = onSchedule({ region: 'europe-west1', schedule: 'every day 03:30', timeZone: 'Asia/Riyadh', timeoutSeconds: 300 }, async () => {
  const cutoff = new Date(Date.now() - 60 * 864e5);
  let n = 0;
  for (let i = 0; i < 50; i++) {
    const s = await db.collection(`${WS}/notifications`).where('at', '<', cutoff).limit(400).get();
    if (s.empty) break;
    const batch = db.batch(); s.docs.forEach(d => batch.delete(d.ref)); await batch.commit(); n += s.size;
  }
  console.log('cleanupNotifications', n);
  console.log('platformPii', await purgePlatformPii(db, WS));
});

// مين مفعّل الإشعارات على أنهي أجهزة (للمالك ومدير النظام): عشان يتابع مع اللي لسه مافعّلش.
export const pushStatus = onCall({ region: 'europe-west1', timeoutSeconds: 60 }, async req => {
  const email = req.auth?.token?.email?.toLowerCase();
  if (!email || !req.auth.token.email_verified) throw new HttpsError('unauthenticated', 'لازم تسجّل دخول.');
  const me = await memberOf(email);
  if (!me?.isOwner && !me?.isAdmin) throw new HttpsError('permission-denied', 'للمديرين بس.');
  const [members, tokens] = await Promise.all([db.collection(`${WS}/members`).get(), db.collection(`${WS}/pushTokens`).get()]);
  const by = {};
  tokens.docs.forEach(d => { const t = d.data(); (by[t.email] ||= []).push({ device: t.device || '', at: t.at?.toDate?.().toISOString() || '' }); });
  return { people: members.docs.map(d => ({ email: d.id, name: d.data().name || '', devices: by[d.id] || [] })) };
});

// تفعيل الإشعارات. {action:'me'}: عندي كام جهاز متسجل؟ ولو فيه، مهمة «فعّل الإشعارات» بتاعتي تتقفل لوحدها.
// {action:'send'} (المالك ومدير النظام): مهمة بالخطوات لكل واحد مالوش ولا جهاز.
export const pushNudge = onCall({ region: 'europe-west1', timeoutSeconds: 60 }, async req => {
  const email = req.auth?.token?.email?.toLowerCase();
  if (!email || !req.auth.token.email_verified) throw new HttpsError('unauthenticated', 'لازم تسجّل دخول.');
  const me = await memberOf(email);
  if (!me) throw new HttpsError('permission-denied', 'مش في الفريق.');
  const tasksOf = q => q.where('done', '==', false).get().then(s => s.docs.filter(d => d.data().ref?.kind === PUSH_TASK));
  if (req.data?.action === 'send') {
    if (!me.isOwner && !me.isAdmin) throw new HttpsError('permission-denied', 'للمديرين بس.');
    const [members, tokens, open] = await Promise.all([db.collection(`${WS}/members`).get(), db.collection(`${WS}/pushTokens`).get(), tasksOf(db.collection(`${WS}/tasks`))]);
    const devices = {}; tokens.docs.forEach(d => { const e = d.data().email; devices[e] = (devices[e] || 0) + 1; });
    const targets = pushNudgeTargets(members.docs.map(d => ({ email: d.id, ...d.data() })), devices, open.map(d => d.data()));
    const due = riyadhDay(), from = { email, name: me.name || '' };
    for (const m of targets) {
      const t = { assignee: m.email, assigneeName: m.name || m.email, title: '🔔 فعّل الإشعارات على موبايلك', details: PUSH_STEPS, due, priority: 'high', ref: { kind: PUSH_TASK }, by: email, byName: me.name || email, done: false, at: new Date() };
      const ref = await db.collection(`${WS}/tasks`).add(t);
      await notifyUsers([m.email], { type: 'task', key: 'task:' + ref.id, title: t.title, body: PUSH_STEPS, long: true, link: '#/all/me' }, from);
    }
    if (targets.length) await db.collection(`${WS}/events`).add({ type: 'task', text: `نزّل مهمة «فعّل الإشعارات» لـ ${targets.map(m => m.name || m.email).join('، ')}`, by: email, at: new Date() });
    return { sent: targets.length, names: targets.map(m => m.name || m.email) };
  }
  const n = (await db.collection(`${WS}/pushTokens`).where('email', '==', email).limit(5).get()).size;
  if (n) for (const d of await tasksOf(db.collection(`${WS}/tasks`).where('assignee', '==', email))) {
    await d.ref.update({ done: true, doneAt: new Date(), note: 'اتقفلت لوحدها: الجهاز اتسجل' });
    await clearNotices('task:' + d.id);
  }
  return { devices: n };
});

// ── الشات الداخلي ── (شوف functions/src/chat.js). القراية من المتصفح على طول، والكتابة من هنا عشان الـ push.
const chatMember = async req => {
  const email = req.auth?.token?.email?.toLowerCase();
  if (!email || !req.auth.token.email_verified) throw new HttpsError('unauthenticated', 'لازم تسجّل دخول.');
  const me = await memberOf(email);
  if (!me) throw new HttpsError('permission-denied', 'مش في الفريق.');
  return me;
};
// رسالة من المنصة في «🤖 تذكيراتي» بتاعة الشخص (كارت مهمة)، وpush لو push=true
async function postReminder(email, t, text, { push = true, from = null } = {}) {
  const id = chat.meChat(email), ref = db.doc(`${WS}/chats/${id}`), now = new Date();
  const fromE = from?.email || 'system', name = from ? `${from.name || from.email}` : '🤖 المنصة';
  await ref.collection('messages').add({ from: fromE, name, text, task: chat.taskCard(t), at: now });
  await ref.set({ kind: 'me', members: [email], lastAt: now, lastText: `${text.slice(0, 60)} · ${String(t.title || '').slice(0, 60)}`, lastFrom: fromE, lastName: name }, { merge: true });
  if (push) await notifyUsers([email], { type: 'chat', pushOnly: true, tag: 'chat-' + id.slice(0, 50), title: text.slice(0, 80), body: String(t.title || ''), link: '#/all/chat/' + encodeURIComponent(id) }, from || { email: 'system', name: 'المنصة' }).catch(e => console.warn('reminder push', e.message));
}
// كارت مهمة في الخاص بين اتنين (خلصت/اتعتمدت/محتاج تعديل): بيظهر للاتنين بأزرار حسب حالتها
// كارت «تودو» في الشات بيتحدّث لما مهمة فيه تتغيّر حالتها (من أي مكان). فشله مايوقفش الحفظ نفسه
// old: الكارت اللي المهمة كانت فيه قبل ما تتوجّه لحد تاني
async function syncTodoCard(taskId, old = null) {
  try {
    const talk = old || (await db.doc(`${WS}/tasks/${taskId}`).get()).data()?.talk;
    if (!talk?.chat || !talk?.msg) return;
    const mref = db.doc(`${WS}/chats/${talk.chat}/messages/${talk.msg}`);
    await db.runTransaction(async tx => {
      const m = (await tx.get(mref)).data();
      if (!m?.tasks?.length || m.deleted) return;
      const docs = await tx.getAll(...m.tasks.map(t => db.doc(`${WS}/tasks/${t.id}`)));
      tx.update(mref, { tasks: docs.map((d, i) => !d.exists || m.tasks[i].moved ? m.tasks[i] : d.data().assignee !== m.tasks[i].assignee ? { ...m.tasks[i], moved: d.data().assigneeName || d.data().assignee } : chat.todoLine({ id: d.id, ...d.data() })) });
    });
  } catch (e) { console.warn('todo card', e.message); }
}
async function postTaskTalk(from, toEmail, t, text, { push = true } = {}) {
  if (!toEmail || toEmail === 'system' || toEmail === from.email) return;
  const id = chat.dmId(from.email, toEmail), ref = db.doc(`${WS}/chats/${id}`), now = new Date(), name = from.name || from.email;
  await ref.collection('messages').add({ from: from.email, name, text, task: chat.taskCard(t), at: now });
  await ref.set({ kind: 'dm', members: chat.parseChatId(id).members, lastAt: now, lastText: `${text.split('\n')[0].slice(0, 60)} · ${String(t.title || '').slice(0, 60)}`, lastFrom: from.email, lastName: name }, { merge: true });
  if (push) await notifyUsers([toEmail], { type: 'chat', pushOnly: true, tag: 'chat-' + id.slice(0, 50), title: `💬 ${name}: ${text.split('\n')[0].slice(0, 60)}`, body: String(t.title || ''), link: '#/all/chat/' + encodeURIComponent(id) }, { email: from.email, name }).catch(e => console.warn('task talk push', e.message));
}
export const chatSend = onCall({ region: 'europe-west1', timeoutSeconds: 60 }, async req => {
  const me = await chatMember(req);
  const id = String(req.data?.chatId || '');
  // ↪️ تحويل: المحتوى بييجي من الرسالة الأصلية، ولازم تكون تقدر تشوف المحادثة اللي جاية منها
  let fwd = null;
  const fq = req.data?.fwd;
  if (fq && typeof fq === 'object') {
    const fc = String(fq.chat || ''), fm = String(fq.id || '');
    if (!chat.parseChatId(fc) || !/^[\w-]{1,40}$/.test(fm)) throw new HttpsError('invalid-argument', 'الرسالة اللي بتحوّلها مش معروفة.');
    const fdoc = (await db.doc(`${WS}/chats/${fc}`).get()).data() || null;
    if (!chat.canChat(me, fc, fdoc)) throw new HttpsError('permission-denied', 'مش من حقك تحوّل من المحادثة دي.');
    fwd = chat.forwardOf((await db.doc(`${WS}/chats/${fc}/messages/${fm}`).get()).data(), fc, CHAT_BUCKET);
    if (!fwd) throw new HttpsError('not-found', 'الرسالة اللي بتحوّلها اتمسحت.');
  }
  const sticker = fwd ? (fwd.sticker || '') : chat.cleanSticker(req.data?.sticker);
  const file = fwd ? (fwd.file || null) : sticker ? null : chat.cleanFile(req.data?.file, id, CHAT_BUCKET);
  const text = fwd ? fwd.text : sticker ? '' : chat.cleanText(req.data?.text);
  // 📊 استطلاع (في الجروبات والغرف، مش في الخاص ولا مع مرفق)
  const poll = fwd ? (fwd.poll ? { ...fwd.poll, votes: {} } : null) : sticker || file ? null : chat.cleanPoll(req.data?.poll);
  if (poll && /^(dm|me)~/.test(id)) throw new HttpsError('invalid-argument', 'الاستطلاع في الجروبات والغرف بس.');
  if (!text && !sticker && !file && !poll) throw new HttpsError('invalid-argument', 'اكتب رسالة.');
  const preview = poll ? '📊 ' + poll.q : sticker ? '🎭 ستيكر' : file && !text ? (/^image\//.test(file.type) ? '📷 صورة' : /^audio\//.test(file.type) ? '🎤 رسالة صوتية' : '📎 ' + file.name) : (file ? '📎 ' : '') + text;
  const info = chat.parseChatId(id);
  if (!info) throw new HttpsError('invalid-argument', 'محادثة مش معروفة.');
  const ref = db.doc(`${WS}/chats/${id}`);
  const doc = (await ref.get()).data() || null;
  if (!chat.canChat(me, id, doc)) throw new HttpsError('permission-denied', 'مش من حقك تكتب هنا.');
  if (!chat.canPost(me, id, doc)) throw new HttpsError('permission-denied', doc?.closed || 'الأخبار للقراية بس. اكتب في شات البراند.');
  // غرفة مهمة: التنبيه للي شغالين عليها بس، والضغط عليه بيفتح كارت المهمة
  const roomTask = doc?.task ? (await db.doc(`${WS}/tasks/${doc.task}`).get()).data() : null, roomLink = doc?.task ? '#/all/mytasks/task-' + encodeURIComponent(doc.task) : doc?.piece ? pieceHref(doc.brandId, doc.piece) : '';
  // شات قطعة استوديو: «تعديل» = دالة studio بعتت للموظف إشعاره ومهمته، فالرسالة نفسها من غير إشعار تاني
  const pieceEdit = !!doc?.piece && req.data?.edit === true && !req.data?.sticker, ping = roomTask ? talkTo(roomTask, me.email) : doc?.piece ? piecePing(doc, me.email) : null;
  const members = (await db.collection(`${WS}/members`).get()).docs.map(d => ({ email: d.id, ...d.data() }));
  if (info.kind === 'dm' && !info.members.every(e => members.some(m => m.email === e))) throw new HttpsError('failed-precondition', 'الشخص ده مش في الفريق.');
  const now = new Date();
  // المنشن: @اسم → إشعار في الجرس وعلى الموبايل حتى لو كاتم المحادثة (للي يقدر يشوفها بس)
  const mentions = [...new Set([].concat(req.data?.mentions || []).map(e => String(e).toLowerCase()))]
    .filter(e => e !== me.email && members.some(m => m.email === e && chat.canChat(m, id, doc))).slice(0, 30);
  // رد على رسالة: بناخد نسخة صغيرة منها من السيرفر (مش من المتصفح)
  const rid = String(req.data?.replyTo || '');
  let reply = /^[\w-]{1,40}$/.test(rid) ? chat.replyOf(rid, (await ref.collection('messages').doc(rid).get()).data()) : null;
  // «رد خاص» على رسالة في جروب/قناة: الاقتباس بييجي من المحادثة الأصلية (لازم تكون تقدر تشوفها)
  const rf = req.data?.replyFrom;
  if (!reply && rf && typeof rf === 'object') {
    const rc = String(rf.chat || ''), rm = String(rf.id || '');
    if (chat.parseChatId(rc) && rc !== id && /^[\w-]{1,40}$/.test(rm)) {
      const rdoc = (await db.doc(`${WS}/chats/${rc}`).get()).data() || null;
      if (chat.canChat(me, rc, rdoc)) { const q = chat.replyOf(rm, (await db.doc(`${WS}/chats/${rc}/messages/${rm}`).get()).data()); if (q) reply = { ...q, chat: rc, where: chat.cleanText(rf.where).slice(0, 60) }; }
    }
  }
  // رسالة عن مهمة (من «💬» في المهمة): بنربطها بكارت المهمة لو ليه علاقة بيها
  const tid = String(req.data?.taskId || '');
  let task = null;
  if (!sticker && isTaskId(tid)) {
    const t = (await db.doc(`${WS}/tasks/${tid}`).get()).data();
    if (t && chat.canTalkTask(me.email, t, ai.seesTask(me, t, members))) task = chat.taskCard({ id: tid, ...t });
  }
  const link = fwd ? (fwd.link || null) : sticker ? null : chat.cleanLink(req.data?.link);
  // أكتر من مكان/مهمة في رسالة واحدة (اختيار متعدد في المنشن)
  const links = fwd ? (fwd.links || []) : sticker || !Array.isArray(req.data?.links) ? [] : req.data.links.slice(0, 10).map(chat.cleanLink).filter(Boolean);
  // «📝 تودو» من الشات: كذا مهمة لنفس الشخص في كارت واحد بيتحدّث لوحده
  const tids = sticker || fwd ? [] : chat.todoIds(req.data?.taskIds);
  const tasks = tids.length ? chat.todoLines((await db.getAll(...tids.map(x => db.doc(`${WS}/tasks/${x}`)))).map(d => d.exists ? { id: d.id, ...d.data() } : null), me.email, a => members.some(m => m.email === a && chat.canChat(m, id, doc))) : null;
  const msg = { from: me.email, name: me.name || me.email, text, ...(tasks ? { tasks } : {}), ...(sticker ? { sticker } : {}), ...(file ? { file } : {}), ...(mentions.length ? { mentions } : {}), ...(reply ? { reply } : {}), ...(task ? { task } : {}), ...(link ? { link } : {}), ...(links.length ? { links } : {}), ...(fwd ? { fwd: true } : {}), ...(poll ? { poll } : {}), ...(pieceEdit ? { edit: true } : {}), at: now };
  // خيط: الرد بيتحفظ مربوط بأول رسالة في الموضوع، ومابيظهرش في الشات الرئيسي إلا لو echo
  const tReq = String(req.data?.thread || '');
  let root = null, rootId = null;
  if (tReq && !sticker) {
    const rs = /^[\w-]{1,40}$/.test(tReq) ? await ref.collection('messages').doc(tReq).get() : null;
    rootId = chat.threadRoot(tReq, rs?.data());
    if (!rootId) throw new HttpsError('not-found', 'الرسالة اللي بترد عليها اتمسحت.');
    root = rootId === tReq ? rs.data() : (await ref.collection('messages').doc(rootId).get()).data();
    if (!root || root.deleted) throw new HttpsError('not-found', 'الرسالة اللي بترد عليها اتمسحت.');
    msg.thread = rootId; if (req.data?.echo === true) msg.echo = true;
  }
  const mref = await ref.collection('messages').add(msg);
  if (tasks) { const w = db.batch(); for (const t of tasks) w.update(db.doc(`${WS}/tasks/${t.id}`), { talk: { chat: id, msg: mref.id } }); await w.commit().catch(e => console.warn('todo talk', e.message)); }
  if (rootId) {
    await ref.collection('messages').doc(rootId).update({ threadN: FieldValue.increment(1), threadAt: now, threadPeople: FieldValue.arrayUnion(me.email), threadLast: { name: me.name || me.email, text: preview.slice(0, 120) } });
    if (!msg.echo) { // رد في الموضوع بس: الإشعار لأصحاب الموضوع، والشات الرئيسي مايتحركش
      const to = chat.threadRecipients(root, members, id, doc, me.email).filter(e => !mentions.includes(e));
      const where = info.kind === 'dm' ? '' : ` · ${doc?.name || String(req.data?.title || '').slice(0, 60) || 'الشات'}`;
      const tl = { type: 'chat', tag: 'thread-' + rootId, link: roomLink || '#/all/chat/' + encodeURIComponent(id) + '/' + rootId };
      if (to.length) notifyUsers(to, { ...tl, pushOnly: true, title: `🧵 ${me.name || me.email} ردّ في موضوع${where}`, body: preview.slice(0, 300) }, { email: me.email, name: me.name || '' }).catch(e => console.warn('thread push', e.message));
      if (mentions.length) await notifyUsers(mentions, { ...tl, strong: true, tag: 'mention-' + id.slice(0, 50), title: `📣 ${me.name || me.email} عملك منشن في موضوع${where}`, body: preview.slice(0, 300) }, { email: me.email, name: me.name || '' }).catch(e => console.warn('mention push', e.message));
      if (mentions.length) await ref.set({ mentionAt: Object.fromEntries(mentions.map(e => [e, now])) }, { merge: true });
      return { id: mref.id };
    }
  }
  await ref.set({ kind: info.kind, ...(info.kind === 'dm' ? { members: info.members } : {}), ...(info.brandId ? { brandId: info.brandId } : {}), ...(info.module ? { module: info.module } : {}),
    lastAt: now, lastText: preview.slice(0, 140), lastFrom: me.email, lastName: me.name || me.email, ...(ping ? { ping } : {}), ...(doc?.piece ? { talkers: FieldValue.arrayUnion(me.email) } : {}), ...(mentions.length ? { mentionAt: Object.fromEntries(mentions.map(e => [e, now])) } : {}) }, { merge: true });
  if (roomTask) await db.doc(`${WS}/tasks/${doc.task}`).update({ talkN: FieldValue.increment(1), talkAt: now, talkers: FieldValue.arrayUnion(me.email) }).catch(e => console.warn('room task', e.message));
  // push لكل اللي يقدر يشوف الشات، ماعدا الباعت واللي كاتمه
  const prefs = await db.collection(`${WS}/chatPrefs`).get();
  const muted = new Set(prefs.docs.filter(d => (d.data().muted || []).includes(id)).map(d => d.id));
  const to = chat.chatRecipients(members, id, doc, me.email, muted).filter(e => !mentions.includes(e) && !pieceEdit && (!ping || ping.includes(e)));
  const where = info.kind === 'dm' ? '' : ` · ${doc?.name || String(req.data?.title || '').slice(0, 60) || 'الشات'}`;
  notifyUsers(to, { type: 'chat', pushOnly: true, tag: 'chat-' + id.slice(0, 50), title: `💬 ${me.name || me.email}${where}`, body: preview.slice(0, 300), link: roomLink || '#/all/chat/' + encodeURIComponent(id) }, { email: me.email, name: me.name || '' })
    .catch(e => console.warn('chat push', e.message));
  if (mentions.length) await notifyUsers(mentions, { type: 'chat', strong: true, tag: 'mention-' + id.slice(0, 50), title: `📣 ${me.name || me.email} عملك منشن${where}`, body: preview.slice(0, 300), link: roomLink || '#/all/chat/' + encodeURIComponent(id) }, { email: me.email, name: me.name || '' })
    .catch(e => console.warn('mention push', e.message));
  // 🔗 معاينة أول لينك: الرسالة بتوصل على طول، والمعاينة بتتضاف عليها بعد ثواني
  const pu = !file && !sticker && !fwd ? chat.firstUrl(text) : '';
  if (pu) { const pv = await linkPreview(pu); if (pv) await mref.update({ preview: pv }).catch(() => {}); }
  return { id: mref.id };
});
// بيجيب الصفحة (لحد 3 تحويلات و4 ثواني و400 ك.ب) من غير ما يوصل لأي عنوان جوه الشبكة
const safeLookup = (host, opts, cb) => dnsLookup(host, { all: true }, (err, list) => {
  if (err) return cb(err);
  const ok = (list || []).filter(a => !chat.privateIp(a.address));
  if (!ok.length || ok.length !== list.length) return cb(new Error('blocked host'));
  return opts?.all ? cb(null, ok) : cb(null, ok[0].address, ok[0].family);
});
function fetchPage(url, hops = 0) {
  return new Promise(resolve => {
    let u; try { u = new URL(url); } catch { return resolve(null); }
    if (!/^https?:$/.test(u.protocol) || (u.port && !['80', '443'].includes(u.port)) || u.username) return resolve(null);
    const mod = u.protocol === 'https:' ? nodeHttps : nodeHttp;
    const rq = mod.get(u, { lookup: safeLookup, timeout: 4000, headers: { 'user-agent': 'Mozilla/5.0 (compatible; MahalComp-LinkPreview)', accept: 'text/html', 'accept-language': 'ar,en' } }, res => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && hops < 3) { res.resume(); return resolve(fetchPage(new URL(res.headers.location, u).href, hops + 1)); }
      if (res.statusCode !== 200 || !/text\/html/i.test(res.headers['content-type'] || '')) { res.resume(); return resolve(null); }
      let buf = ''; res.setEncoding('utf8');
      res.on('data', c => { buf += c; if (buf.length > 400000) { res.destroy(); resolve({ url: u.href, html: buf }); } });
      res.on('end', () => resolve({ url: u.href, html: buf })); res.on('error', () => resolve(null));
    });
    rq.on('timeout', () => rq.destroy()); rq.on('error', () => resolve(null));
  });
}
async function linkPreview(url) {
  try { const r = await Promise.race([fetchPage(url), new Promise(r => setTimeout(() => r(null), 6000))]); return r ? chat.parsePreview(r.html, url) : null; }
  catch (e) { console.warn('preview', e.message); return null; }
}
// رفع مرفق (صورة/ملف) للشات: بيرجّع {url, name, type, size}، والمتصفح يبعته مع chatSend
const CHAT_BUCKET = 'ajdad-products.firebasestorage.app';
export const chatUpload = onCall({ region: 'europe-west1', timeoutSeconds: 120, memory: '512MiB' }, async req => {
  const me = await chatMember(req);
  const id = String(req.data?.chatId || '');
  if (!chat.parseChatId(id)) throw new HttpsError('invalid-argument', 'محادثة مش معروفة.');
  if (!chat.canPost(me, id, (await db.doc(`${WS}/chats/${id}`).get()).data() || null)) throw new HttpsError('permission-denied', 'مش من حقك.');
  const buf = Buffer.from(String(req.data?.data || ''), 'base64');
  const name = chat.cleanFileName(req.data?.name), type = String(req.data?.type || 'application/octet-stream').slice(0, 80);
  const bad = chat.checkUpload({ name, type, size: buf.length });
  if (bad) throw new HttpsError('invalid-argument', bad);
  const path = `chat/${id}/${Date.now()}-${randomBytes(4).toString('hex')}-${name}`, token = randomUUID();
  await getStorage().bucket(CHAT_BUCKET).file(path).save(buf, { resumable: false, contentType: type,
    metadata: { contentDisposition: `inline; filename*=UTF-8''${encodeURIComponent(name)}`, metadata: { firebaseStorageDownloadTokens: token, by: me.email } } });
  return { url: `https://firebasestorage.googleapis.com/v0/b/${CHAT_BUCKET}/o/${encodeURIComponent(path)}?alt=media&token=${token}`, name, type, size: buf.length };
});
// ملاحظات الدعم الفني (support.js): list | upload | send | reply | status. القراية من هنا كمان: مدير النظام الكل، وأي حد بتاعته بس
const supportUrl = path => `https://firebasestorage.googleapis.com/v0/b/${CHAT_BUCKET}/o/${encodeURIComponent(path)}`;
export const support = onCall({ region: 'europe-west1', timeoutSeconds: 120, memory: '512MiB' }, async req => {
  const me = await chatMember(req), d = req.data || {}, col = db.collection(`${WS}/supportNotes`);
  if (d.action === 'list') {
    const as = isSupport(me) ? String(d.as || '').toLowerCase() : me.email; // as: «شوف بعينه»
    const docs = (await (as ? col.where('by', '==', as) : col.orderBy('at', 'desc').limit(300)).get()).docs;
    return { notes: docs.map(x => ({ ...x.data(), id: x.id })).sort((a, b) => b.at.localeCompare(a.at)) };
  }
  if (d.action === 'upload') {
    const buf = Buffer.from(String(d.data || ''), 'base64'), name = chat.cleanFileName(d.name), type = String(d.type || '').slice(0, 80);
    const bad = checkSupportFile({ type, size: buf.length });
    if (bad) throw new HttpsError('invalid-argument', bad);
    const path = `support/${Date.now()}-${randomBytes(4).toString('hex')}-${name}`, token = randomUUID();
    await getStorage().bucket(CHAT_BUCKET).file(path).save(buf, { resumable: false, contentType: type,
      metadata: { contentDisposition: `inline; filename*=UTF-8''${encodeURIComponent(name)}`, metadata: { firebaseStorageDownloadTokens: token, by: me.email } } });
    return { url: `${supportUrl(path)}?alt=media&token=${token}`, name, type, size: buf.length };
  }
  const isNew = d.action === 'send';
  if (!isNew && !/^[\w-]{1,40}$/.test(String(d.id || ''))) throw new HttpsError('invalid-argument', 'ملاحظة مش معروفة.');
  const ref = isNew ? col.doc() : col.doc(d.id);
  const r = await db.runTransaction(async tx => {
    const cur = isNew ? null : (await tx.get(ref)).data() || null;
    let out; try { out = applySupport(cur, me, d, { prefix: supportUrl('support/') }); } catch (e) { throw new HttpsError('failed-precondition', e.message); }
    tx.set(ref, out.doc); return out;
  });
  const key = 'support:' + ref.id, link = '#/all/support', from = { email: me.email, name: me.name || '' };
  // الملاحظة خلاص اتحفظت: لو الإشعار وقع مانقولش للشخص إنها فشلت
  try {
    if (r.tell === 'support') {
      const to = (await allMembers()).filter(m => isSupport(m) && !m.disabled && m.email !== me.email).map(m => m.email);
      await notifyUsers(to, { type: 'support', key, title: `🛠️ ${isNew ? 'ملاحظة' : 'رد على ملاحظة'} من ${me.name || me.email}`, body: supportPreview(isNew ? r.doc : r.doc.replies.at(-1)), link }, from);
    } else if (r.tell === 'owner') {
      await notifyUsers([r.doc.by], { type: 'support', key, title: d.action === 'reply' ? '🛠️ الدعم الفني رد على ملاحظتك' : '✅ ملاحظتك اتصلّحت', body: supportPreview(d.action === 'reply' ? r.doc.replies.at(-1) : r.doc), link }, from);
    }
    if (d.action === 'status' && r.doc.status === 'done') await clearNotices(key, { to: (await allMembers()).filter(isSupport).map(m => m.email).filter(e => e !== r.doc.by) });
    if (d.action === 'status' && r.doc.status !== 'done') await clearNotices(key, { to: [r.doc.by] }); // اتراجع عن «خلصت»
  } catch (e) { console.warn('support notice', e.message); }
  return { id: ref.id };
});
// تفاعل/تعديل/مسح رسالة: react (أي حد في الشات) · edit (صاحبها خلال يوم) · delete (صاحبها أو المدير)
export const chatAct = onCall({ region: 'europe-west1', timeoutSeconds: 30 }, async req => {
  const me = await chatMember(req);
  const id = String(req.data?.chatId || ''), mid = String(req.data?.msgId || ''), act = req.data?.act;
  if (!chat.parseChatId(id) || !/^[\w-]{1,40}$/.test(mid)) throw new HttpsError('invalid-argument', 'رسالة مش معروفة.');
  const ref = db.doc(`${WS}/chats/${id}`);
  if (!chat.canChat(me, id, (await ref.get()).data() || null)) throw new HttpsError('permission-denied', 'مش من حقك.');
  const mref = ref.collection('messages').doc(mid);
  if (act === 'pin' || act === 'unpin') {
    if (!chat.canPin(me, id)) throw new HttpsError('permission-denied', 'التثبيت في القنوات للمديرين بس.');
    if (act === 'unpin') { await ref.set({ pinned: FieldValue.delete() }, { merge: true }); return { ok: true }; }
    const m = (await mref.get()).data();
    if (!m || m.deleted) throw new HttpsError('not-found', 'الرسالة مش موجودة.');
    await ref.set({ pinned: { ...chat.replyOf(mid, m), text: m.file && !m.text ? '📎 ' + m.file.name : chat.replyOf(mid, m).text, by: me.email, byName: me.name || me.email, at: new Date() } }, { merge: true });
    return { ok: true };
  }
  // ⏰ فكّرني بيها: بيتحفظ، وchatRemind بتبعتها في «🤖 تذكيراتي» في ميعادها
  if (act === 'remind') {
    const at = chat.remindTime(req.data?.at);
    if (!at) throw new HttpsError('invalid-argument', 'اختار ميعاد جاي (لحد شهرين).');
    const m = (await mref.get()).data();
    if (!m || m.deleted) throw new HttpsError('not-found', 'الرسالة مش موجودة.');
    const q = chat.replyOf(mid, m);
    await db.collection(`${WS}/chatReminders`).add({ to: me.email, chat: id, msg: mid, at, done: false, name: q.name, text: q.text || (m.poll ? '📊 ' + m.poll.q : m.file ? '📎 ' + m.file.name : ''), where: chat.cleanText(req.data?.where).slice(0, 60), created: new Date() });
    return { ok: true, at: at.toISOString() };
  }
  return db.runTransaction(async tx => {
    const m = (await tx.get(mref)).data();
    if (!m) throw new HttpsError('not-found', 'الرسالة مش موجودة.');
    if (act === 'vote') {
      if (m.deleted || !m.poll) throw new HttpsError('failed-precondition', 'الاستطلاع مش موجود.');
      tx.update(mref, { poll: chat.votePoll(m.poll, req.data?.picks, me.email) });
    } else if (act === 'react') {
      if (m.deleted) throw new HttpsError('failed-precondition', 'الرسالة اتمسحت.');
      const reactions = chat.toggleReaction(m.reactions, String(req.data?.emoji || ''), me.email);
      if (!reactions) throw new HttpsError('invalid-argument', 'التفاعل ده مش متاح.');
      tx.update(mref, { reactions });
    } else if (act === 'edit') {
      if (!chat.canEditMsg(me, { ...m, at: m.at?.toDate?.() || m.at })) throw new HttpsError('permission-denied', 'تقدر تعدّل رسايلك بس، وخلال أسبوع من بعتها.');
      const text = chat.cleanText(req.data?.text);
      if (!text) throw new HttpsError('invalid-argument', 'اكتب الرسالة.');
      tx.update(mref, { text, edited: new Date() });
    } else if (act === 'delete') {
      if (!chat.canDeleteMsg(me, m)) throw new HttpsError('permission-denied', 'تقدر تمسح رسايلك بس.');
      tx.update(mref, { deleted: true, text: '', sticker: FieldValue.delete(), file: FieldValue.delete(), mentions: FieldValue.delete(), reactions: FieldValue.delete(), poll: FieldValue.delete(), preview: FieldValue.delete(), deletedBy: me.email });
    } else throw new HttpsError('invalid-argument', 'طلب مش معروف.');
    return { ok: true };
  });
});
// جروب: القائد يعمله أو يعدّل اسمه وأعضاؤه (اللي عمله أو المدير)
export const chatGroup = onCall({ region: 'europe-west1', timeoutSeconds: 60 }, async req => {
  const me = await chatMember(req);
  let name = String(req.data?.name || '').trim().slice(0, 60);
  if (!name) throw new HttpsError('invalid-argument', 'اكتب اسم الجروب.');
  const all = (await db.collection(`${WS}/members`).get()).docs.map(d => ({ email: d.id, ...d.data() }));
  const team = new Set(all.map(m => m.email));
  let list = [...new Set([me.email, ...[].concat(req.data?.members || []).map(e => String(e).toLowerCase())])].filter(e => team.has(e));
  let id = req.data?.id;
  // اجتماع مكالمة: أي عضو يعمله من محادثة هو فيها، بأعضائها بس
  let meeting = null, brandId = id ? null : chat.groupBrand(me, { brandId: req.data?.brandId });
  if (!id && req.data?.meeting === true) {
    const from = String(req.data?.from || '');
    const fdoc = chat.parseChatId(from)?.kind === 'group' ? (await db.doc(`${WS}/chats/${from}`).get()).data() || null : null;
    meeting = chat.meetingOf(me, { name, members: list, from }, fdoc, all);
    brandId = chat.groupBrand(me, { from }, fdoc);
    if (meeting) ({ name, members: list } = meeting);
    if (meeting && req.data?.at) { meeting.at = chat.meetTime(req.data.at); if (!meeting.at) throw new HttpsError('invalid-argument', 'ميعاد الاجتماع لازم يكون جاي وفي خلال شهرين.'); }
  }
  if (list.length < 2) throw new HttpsError('invalid-argument', 'اختار حد واحد على الأقل.');
  if (id) {
    const d = (await db.doc(`${WS}/chats/${id}`).get()).data();
    if (!d || d.kind !== 'group' || (d.createdBy !== me.email && !me.isOwner && !me.isAdmin)) throw new HttpsError('permission-denied', 'اللي عمل الجروب أو المدير بس يعدّله.');
    if (d.piece) throw new HttpsError('failed-precondition', 'الناس في شات القطعة بيتحددوا من أدوار الاستوديو.');
    if (d.task) throw new HttpsError('failed-precondition', 'الناس في شات المهمة بيتضافوا ويتشالوا من كارت المهمة نفسه.');
    await db.doc(`${WS}/chats/${id}`).update({ name, members: list });
  } else {
    if (!meeting && !chat.canMakeGroup(me)) throw new HttpsError('permission-denied', 'الجروبات بيعملها المديرين بس.');
    id = 'g~' + randomBytes(8).toString('hex');
    await db.doc(`${WS}/chats/${id}`).set({ kind: 'group', name, members: list, createdBy: me.email, ...(brandId ? { brandId } : {}), ...(meeting ? { meeting: true, ...(meeting.at ? { meetAt: meeting.at } : {}) } : {}), lastAt: new Date(), lastText: meeting ? `${me.name || me.email} بدأ الاجتماع` : `${me.name || me.email} عمل الجروب`, lastFrom: me.email, lastName: me.name || '' });
  }
  return { id };
});
// تذكير الاجتماعات اللي بميعاد: إشعار لكل الأعضاء قبلها بـ10 دقايق، ولينكه بيدخّلهم المكالمة
export const meetingRemind = onSchedule({ region: 'europe-west1', schedule: 'every 5 minutes', timeoutSeconds: 120 }, async () => {
  const now = Date.now();
  const snap = await db.collection(`${WS}/chats`).where('meetAt', '>=', new Date(now - 5 * 60e3)).where('meetAt', '<=', new Date(now + chat.REMIND_BEFORE)).get();
  for (const m of chat.dueMeetings(snap.docs.map(d => ({ id: d.id, ...d.data() })), now)) {
    await db.doc(`${WS}/chats/${m.id}`).update({ meetReminded: true });
    await notifyUsers(m.members, { type: 'chat', key: 'meet:' + m.id, title: `📅 اجتماع «${m.name}» ${m.mins > 1 ? `بعد ${m.mins} دقيقة` : 'دلوقتي'}`, body: 'دوس هنا عشان تدخل المكالمة.', link: '#/all/chat/join~' + encodeURIComponent(m.id) }, { email: 'system', name: 'المنصة' });
  }
});
// أسماء الفريق (للرسايل الخاصة والجروبات): الاسم والإيميل بس
export const chatPeople = onCall({ region: 'europe-west1', timeoutSeconds: 30 }, async req => {
  const me = await chatMember(req);
  const all = (await db.collection(`${WS}/members`).get()).docs.map(d => ({ email: d.id, ...d.data() }));
  // chat = id المحادثة: نرجّع بس اللي يقدروا يشوفوها (قايمة @ في جروب/غرفة مايبقاش فيها كل الفريق)
  const id = String(req.data?.chat || '');
  let list = chat.peopleFor(me, all);
  if (id && chat.parseChatId(id)) {
    const doc = (await db.doc(`${WS}/chats/${id}`).get()).data() || null;
    if (!chat.canChat(me, id, doc)) throw new HttpsError('permission-denied', 'مش من حقك.');
    list = all.filter(m => chat.canChat(m, id, doc));
  }
  // مين فاتح وآخر ظهور: من جلسات آخر 3 أيام بس (اللي أقدم من كده مابيظهرلوش آخر ظهور)
  let pres = {};
  try {
    const since = new Date(Date.now() - 3 * 864e5);
    const ss = await db.collection(`${WS}/sessions`).where('lastSeen', '>=', since).select('email', 'lastSeen', 'end').get();
    pres = chat.presenceOf(ss.docs.map(d => { const x = d.data(); return { email: x.email, lastSeen: x.lastSeen?.toDate?.() || x.lastSeen, end: x.end || null }; }));
    // 🙈 المدير اللي خفى آخر ظهوره (chatPrefs.hideSeen) مابيظهرش فاتح ولا آخر ظهور لحد غيره
    const hid = await db.collection(`${WS}/chatPrefs`).where('hideSeen', '==', true).get();
    for (const d of hid.docs) { const m = all.find(x => x.email === d.id); if (m && ai.canUseAssistant(m) && d.id !== me.email) delete pres[d.id]; }
  } catch (e) { console.warn('chatPeople presence', e.message); }
  return list.map(m => ({ email: m.email, name: m.name || m.email, ...(m.photo ? { photo: m.photo } : {}), ...(pres[m.email.toLowerCase()] || {}) }));
});

// ⏰ «فكّرني بيها»: كل 5 دقايق، اللي ميعاده جه بيوصل في «🤖 تذكيراتي» بتاعته مع اقتباس الرسالة (الضغطة بتفتحها)
export const chatRemind = onSchedule({ region: 'europe-west1', schedule: 'every 5 minutes', timeoutSeconds: 120 }, async () => {
  const due = await db.collection(`${WS}/chatReminders`).where('at', '<=', new Date()).limit(60).get();
  for (const d of due.docs) {
    const r = d.data();
    if (r.done) { await d.ref.delete().catch(() => {}); continue; }
    try {
      const me = await memberOf(r.to), doc = (await db.doc(`${WS}/chats/${r.chat}`).get()).data() || null;
      if (me && chat.canChat(me, r.chat, doc)) {
        const id = chat.meChat(r.to), ref = db.doc(`${WS}/chats/${id}`), now = new Date();
        const text = '⏰ فكّرتك بالرسالة دي';
        await ref.collection('messages').add({ from: 'system', name: '🤖 المنصة', text, reply: { id: r.msg, name: r.name || '', text: r.text || '', chat: r.chat, where: r.where || doc?.name || '' }, at: now });
        await ref.set({ kind: 'me', members: [r.to], lastAt: now, lastText: `${text} · ${String(r.text || '').slice(0, 60)}`, lastFrom: 'system', lastName: '🤖 المنصة' }, { merge: true });
        await notifyUsers([r.to], { type: 'chat', pushOnly: true, tag: 'remind-' + d.id, title: '⏰ ' + (r.name ? r.name + ': ' : '') + String(r.text || 'رسالة').slice(0, 60), body: 'فكّرتك بالرسالة دي', link: '#/all/chat/' + encodeURIComponent(r.chat) }, { email: 'system', name: 'المنصة' }).catch(e => console.warn('remind push', e.message));
      }
      await d.ref.delete();
    } catch (e) { console.warn('chatRemind', d.id, e.message); }
  }
});

const passkeys = passkeyHandlers({ db, WS, HttpsError, memberOf, mint: (email, name) => mintFor('products', email, name), notifyUsers });
export const passkeyOptions = onCall({ region: 'europe-west1', timeoutSeconds: 30 }, req => passkeys.options(req));
export const passkeyRegister = onCall({ region: 'europe-west1', timeoutSeconds: 30 }, req => passkeys.register(req));
export const passkeyLogin = onCall({ region: 'europe-west1', timeoutSeconds: 30 }, async req => {
  try { return await passkeys.login(req); }
  catch (e) {
    if (e instanceof HttpsError) throw e;
    console.error('passkeyLogin', e);
    throw new HttpsError('internal', 'مقدرتش أدخّلك بالبصمة: ' + (e.message || e) + ' — ادخل بجوجل.');
  }
});

// ===== الدخول بالإيميل والباسورد (أول مرة / نسيت كلمة المرور) =====
// من غير دخول: بيجهّز حساب الباسورد لأعضاء الفريق بس، والمتصفح بعدها بيبعت لينك تعيين الباسورد.
const passwords = passwordHandlers({ db, WS, auth: getAuth(), HttpsError });
export const passwordPrepare = onCall({ region: 'europe-west1', timeoutSeconds: 30 }, async req => {
  try { return await passwords.prepare(req); }
  catch (e) { if (e instanceof HttpsError) throw e; console.error('passwordPrepare', e); throw new HttpsError('internal', 'حصلت مشكلة. جرّب تاني بعد شوية.'); }
});

// الدخول برقم الموبايل: phoneStart قبل إرسال الكود (من غير دخول)، وmemberPhone لمدير النظام يسجّل رقم العضو
const phones = phoneHandlers({ db, WS, auth: getAuth(), HttpsError, requireAdmin,
  log: (text, by, target) => db.collection(`${WS}/events`).add({ type: 'team', text, by, target, at: new Date() }) });
const phoneCall = (name, fn) => onCall({ region: 'europe-west1', timeoutSeconds: 30 }, async req => {
  try { return await fn(req); }
  catch (e) { if (e instanceof HttpsError) throw e; console.error(name, e); throw new HttpsError('internal', 'حصلت مشكلة. جرّب تاني بعد شوية.'); }
});
export const phoneStart = phoneCall('phoneStart', phones.start);
export const memberPhone = phoneCall('memberPhone', phones.manage);
// فريق البراند بإيد مدير البراند: إضافة أعضاء لبراندُه وتوزيع أدوار أقسامه (التفاصيل والحدود في brand-team.js)
const brandTeams = brandTeamHandlers({ db, WS, HttpsError, addPhoneMember: phones.addPhoneMember,
  log: (text, by, target) => db.collection(`${WS}/events`).add({ type: 'team', text, by: by.email, byName: by.name, target, at: new Date() }) });
export const brandTeam = phoneCall('brandTeam', brandTeams.handle);
// «حسابي»: كل عضو على بياناته هو بس (account.js). الصورة بتتصغّر وتتعمل من جديد هنا، فمفيش بيانات مكان ولا ملف مش صورة
const accountRun = accountHandlers({ db, WS, auth: getAuth(), HttpsError, phones, mint: (email, name) => mintFor('products', email, name),
  photos: {
    make: async buf => (await import('sharp')).default(buf, { limitInputPixels: 5e7 }).rotate().resize(256, 256, { fit: 'cover' }).flatten({ background: '#ffffff' }).webp({ quality: 82 }).toBuffer(),
    save: async buf => {
      const path = `avatars/${randomUUID()}.webp`, token = randomUUID();
      await getStorage().bucket(CHAT_BUCKET).file(path).save(buf, { resumable: false, contentType: 'image/webp', metadata: { cacheControl: 'private, max-age=31536000', metadata: { firebaseStorageDownloadTokens: token } } });
      return `${supportUrl(path)}?alt=media&token=${token}`;
    },
    drop: async url => { const p = decodeURIComponent(/\/o\/([^?]+)/.exec(url)?.[1] || ''); if (/^avatars\/[\w-]+\.webp$/.test(p)) await getStorage().bucket(CHAT_BUCKET).file(p).delete(); },
  },
  log: (text, by, target) => db.collection(`${WS}/events`).add({ type: 'team', text, by: by.email, byName: by.name, target, at: new Date() }) });
export const myAccount = onCall({ region: 'europe-west1', timeoutSeconds: 60, memory: '512MiB' }, async req => {
  try { return await accountRun(req); }
  catch (e) { if (e instanceof HttpsError) throw e; console.error('myAccount', e); throw new HttpsError('internal', 'حصلت مشكلة. جرّب تاني بعد شوية.'); }
});

// قنوات البراند من شاشة «إدارة البراند» (مالك البراند أو مدير النظام): التفاصيل والحدود في brand-setup.js
const brandLog = (text, brandId, by) => db.collection(`${WS}/events`).add({ type: 'brand', text, brandId, by: by.email, byName: by.name, at: new Date() });
// ربط البراند بدرايفه الخاص ونسخ ملفاته ليه (brand-drive.js)
const bdrive = brandDrive({ db, WS, HttpsError, log: brandLog, notifyUsers: (...a) => notifyUsers(...a), afterLink: (b, st) => syncBrandShares(b, st) });
export const brandDriveTick = onSchedule({ region: 'europe-west1', schedule: 'every 5 minutes', timeoutSeconds: 540, memory: '512MiB', maxInstances: 1 }, () => bdrive.tick());
export const brandSetup = onCall({ region: 'europe-west1', timeoutSeconds: 120 }, brandSetupHandler({ db, WS, HttpsError, types: [...Object.keys(TESTERS), 'tiktok_shop', ...DAILY_APPS], log: brandLog,
  extra: { ...bdrive.actions, adsOff: (...a) => adBrandOff(...a), ...invoiceSetup({ db, WS, HttpsError, log: brandLog }),
    ...traitsSetup({ db, WS, HttpsError, log: brandLog, seesAccounting: (m, b) => modRole(m, b, 'accounting') === 'manager' }) } }));

// ─────────── الحسابات: صافي ربح كل براند ───────────
// الحساب نفسه في accounting.js. هنا بنجمع البيانات: الطلبات، تكلفة المنتجات، صرف الإعلانات، والمصاريف.
const ACC_EDIT = ['accountant', 'manager'];
async function accRole(auth, brandId) {
  const email = auth?.token?.email?.toLowerCase();
  if (!email || !auth.token.email_verified) throw new HttpsError('unauthenticated', 'لازم تسجّل دخول.');
  const m = (await db.doc(`${WS}/members/${email}`).get()).data();
  const role = modRole(m, brandId, 'accounting');
  if (!role) throw new HttpsError('permission-denied', 'مالكش صلاحية على حسابات البراند ده.');
  return { email, name: m?.name || email, role, boss: !!(m.isAdmin || m.isOwner) };
}

async function brandSummary(brandId, from, to, light = false) {
  const brand = (await db.doc(`${WS}/brands/${brandId}`).get()).data();
  if (!brand) throw new HttpsError('not-found', 'البراند مش موجود.');
  const start = new Date(Date.parse(from + 'T00:00:00+03:00')).toISOString();
  const end = new Date(Date.parse(to + 'T00:00:00+03:00') + 864e5).toISOString();
  const B = `${WS}/brands/${brandId}`;
  const [orders, costs, ads, expenses, fees, actuals, payroll, paySet, attrib, collabs, prior, members, daily] = await Promise.all([
    db.collection(`${B}/orders`).where('createdAt', '>=', start).where('createdAt', '<', end)
      .select('channel', 'status', 'createdAt', 'total', 'tax', 'refunded', 'shippingCharged', 'items', 'payment', 'shipping', 'checks', 'number', 'externalId', 'coupons', 'attribution', 'customer.phoneHash').get(),
    db.collection(`${B}/m/accounting/costs`).get(),
    db.collection(`${B}/m/ads/daily`).where(FieldPath.documentId(), '>=', from).where(FieldPath.documentId(), '<=', to).get(),
    db.collection(`${B}/m/accounting/expenses`).get(),
    db.doc(`${B}/m/accounting/config/fees`).get(),
    // الأرقام الفعلية من ميسر/OTO/تيك توك (العملية ممكن تتسجل قبل الطلب بشوية والشحنة بعده بأيام)
    db.collection(`${B}/m/accounting/actuals`).where('at', '>=', new Date(Date.parse(start) - 3 * 864e5).toISOString())
      .where('at', '<', new Date(Date.parse(end) + 30 * 864e5).toISOString()).get().catch(() => ({ docs: [] })),
    // الرواتب على مستوى المنصة، وكل براند بياخد نصيبه (الأرقام لكل موظف مابترجعش هنا، المجموع بس)
    db.collection(`${WS}/payroll`).get().catch(() => ({ docs: [] })),
    db.doc(`${WS}/payrollMeta/settings`).get().catch(() => null),
    // مبيعات السيلز: الطلبات اللي موظف علّمها «اشترى» والكوبونات اللي عملها (salesAttr و salesSalla coupon)
    db.collection(`${B}/m/accounting/attrib`).get().catch(() => ({ docs: [] })),
    // أرباح الأقسام: كوبونات البلوجرز، والعملاء اللي اشتروا قبل الفترة (عشان «أول مرة» في السيو)، ومسؤولين الأقسام
    db.collection(`${B}/m/influencers/collabs`).get().catch(() => ({ docs: [] })),
    light ? null : db.collection(`${B}/orders`).where('createdAt', '<', start).select('customer.phoneHash').get().catch(() => ({ docs: [] })),
    light ? null : db.collection(`${WS}/members`).get().catch(() => ({ docs: [] })),
    // يومية المبيعات المكتوبة بالإيد (الفرع وتطبيقات التوصيل)
    db.collection(`${B}/m/daysales/days`).where('date', '>=', from).where('date', '<=', to).get(),
  ]);
  const orderList = orders.docs.map(d => ({ ...d.data(), _id: d.id }));
  // light: للشاشات اللي محتاجة طرق الدفع وشركات الشحن بس، من غير تكميل المنتجات والإعلانات (أسرع بكتير)
  if (!light) await backfillSallaItems(brand, brandId, orderList, from, to);
  const adsDays = Object.fromEntries(ads.docs.map(d => [d.id, d.data()]));
  if (!light) await adsFromSheet(brand, brandId, adsDays, from, to);
  const api = await adsFromAccountDays(brand, from, to);
  const s = acc.summarize({
    orders: orderList, costs: costs.docs.map(d => ({ id: d.id, ...d.data() })),
    adsDays: api ? acc.mergeAds(adsDays, api.byDay, api.platforms, api.pulled) : adsDays, expenses: [...expenses.docs.map(d => d.data()), ...acc.payrollExpenses(payroll.docs.map(d => d.data()), brandId, { currency: brand.currency || 'SAR', perSar: paySet?.data()?.perSar || {} })],
    settings: brand.modules?.accounting || {}, fees: fees.data() || {}, from, to,
    actuals: actuals.docs.map(d => d.data()),
    attrib: attrib.docs.map(d => ({ id: d.id, ...d.data() })),
    daily: daily.docs.map(d => d.data()), taxPct: brand.modules?.daysales?.taxPct,
    infCoupons: collabs.docs.map(d => d.data()).filter(c => c.couponCode && !c.deleted).map(c => ({ code: String(c.couponCode).trim(), personId: c.personId || null, name: c.personName || c.couponCode })),
    priorCustomers: prior ? [...new Set(prior.docs.map(d => d.get('customer.phoneHash')).filter(Boolean))] : [],
  });
  // مسؤول كل قسم (مدير القسم في البراند، من غير المالك ومدير النظام)
  s.owners = {};
  if (members) for (const d of members.docs) {
    const m = d.data();
    if (m.isOwner || m.isAdmin || m.disabled || m.removed) continue;
    for (const mod of ['sales', 'influencers', 'ads', 'seo']) if (m.brands?.[brandId]?.modules?.[mod] === 'manager') (s.owners[mod] ||= []).push(m.name || d.id);
  }
  return { brandId, name: brand.name, currency: brand.currency || 'SAR', costCount: costs.size, ...s,
    adCampaigns: api?.campaigns.slice(0, 40) || [], adCurrencies: api?.currencies || [], adGaps: api?.gaps || [] };
}

// الحسابات الإعلانية المشتركة: workspaces/mahal/adAccounts/<platform>_<accountId>/days/<date> {campaigns:[…], currency}
// البراند بيختار حملاته في modules.ads.sources (شوف acc.campaignCounts). لو مفيش sources بيفضل على m/ads/daily.
async function adsFromAccountDays(brand, from, to) {
  const sources = (brand.modules?.ads?.sources || []).filter(x => x?.platform && x?.accountId);
  if (!sources.length) return null;
  const keys = [...new Set(sources.map(x => `${x.platform}_${x.accountId}`))];
  const days = {}, accounts = {};
  await Promise.all(keys.map(async k => {
    const A = db.doc(`${WS}/adAccounts/${k}`);
    const [a, ds] = await Promise.all([A.get(), A.collection('days').where(FieldPath.documentId(), '>=', from).where(FieldPath.documentId(), '<=', to).get()]);
    accounts[k] = a.data() || {};
    days[k] = Object.fromEntries(ds.docs.map(d => [d.id, d.data()]));
  }));
  // المنصة بتتحسب من الحملات بس لو حسابها اتسحب فعلًا، وإلا يفضل الإدخال اليدوي
  const synced = sources.filter(x => accounts[`${x.platform}_${x.accountId}`]?.lastSync);
  const platforms = [...new Set(synced.map(acc.sourceSlot))];
  return { ...acc.adsFromAccounts(sources, days, accounts, brand.currency || 'SAR'), platforms, ...acc.adsCoverage(synced, days, from, to, riyadhToday()) };
}

// البراند ليه مالك (ممكن يكون من بره الشركة) واللي بيختار مش مدير نظام: حسابات الشركة اللي من غير براند مابتبانش
const strictPick = async (who, brandId) => !who.boss && hasBrandOwner(await allMembers(), brandId);

// الحملات اللي ظهرت في حساب إعلاني آخر 60 يوم (لشاشة اختيار الحملات)، والحسابات المتاحة
export const adCampaigns = onCall({ region: 'europe-west1', timeoutSeconds: 60 }, async req => {
  const { brandId, account } = req.data || {};
  const strict = await strictPick(await accRole(req.auth, brandId), brandId);
  // البراند بيشوف حساباته + اللي لسه ماتحددلهاش براند، ومن غير اللي اتعلّم «مش محتاجه»
  const list = (await db.collection(`${WS}/adAccounts`).get()).docs.map(d => ({ key: d.id, ...d.data() }))
    .filter(a => pickable(a, brandId, strict));
  if (!account) return { accounts: list.map(a => ({ key: a.key, platform: a.platform, accountId: a.accountId, name: a.name || a.accountId, currency: a.currency || null, lastSync: a.lastSync || null })) };
  if (!list.some(a => a.key === account)) throw new HttpsError('not-found', 'الحساب ده مش متسحب.');
  const from = new Date(Date.now() - 60 * 864e5).toISOString().slice(0, 10);
  const ds = await db.collection(`${WS}/adAccounts/${account}/days`).where(FieldPath.documentId(), '>=', from).get();
  const m = new Map();
  for (const d of ds.docs) for (const c of d.data().campaigns || []) {
    const x = m.get(String(c.campaignId)) || { campaignId: String(c.campaignId), name: c.name || '', spend: 0, last: '' };
    x.spend += +c.spend || 0; if (d.id > x.last) { x.last = d.id; x.name = c.name || x.name; }
    m.set(x.campaignId, x);
  }
  return { campaigns: [...m.values()].sort((a, b) => b.spend - a.spend) };
});


// طلبات سلة القديمة اتسحبت من غير منتجات (تفاصيل الطلب في سلة مافيهاش items). بنكمّلها من قايمة الطلبات
// (فيها اسم المنتج والكمية) ونكتبها في الطلب، مرة واحدة لكل طلب.
async function backfillSallaItems(brand, brandId, orders, from, to) {
  const need = orders.filter(o => o.channel === 'salla' && !o.items?.length && !o.itemsChecked);
  if (!need.length) return;
  const ch = (brand.channels || []).find(c => c.type === 'salla' && c.status === 'live' && c.secretKey);
  if (!ch) return;
  const byExt = new Map(need.map(o => [String(o._id).replace(/^salla_/, ''), o]));
  const deadline = Date.now() + 60e3;
  try {
    const s = await resolveSecret((await db.doc(`${WS}/secrets/${ch.secretKey}`).get()).data());
    for (let page = 1; page <= 30 && byExt.size && Date.now() < deadline; page++) {
      const q = new URLSearchParams({ per_page: '50', page: String(page), from_date: from, to_date: to });
      const r = await sallaGet(`https://api.salla.dev/admin/v2/orders?${q}`, s.accessToken);
      if (r.status !== 200) break;
      const batch = db.batch(); let n = 0;
      for (const o of r.body?.data || []) {
        const mine = byExt.get(String(o.id));
        if (!mine) continue;
        const items = (o.items || []).map(i => ({ sku: i.sku || null, name: i.name || '', qty: +i.quantity || 1, price: null, total: null, productRef: i.product_id ? String(i.product_id) : null }));
        mine.items = items; byExt.delete(String(o.id));
        batch.set(db.doc(`${WS}/brands/${brandId}/orders/${mine._id}`), { items, itemsChecked: true }, { merge: true }); n++;
      }
      if (n) await batch.commit();
      if (page >= (r.body?.pagination?.totalPages || 1)) break;
    }
  } catch (e) { console.error('backfillSallaItems', e.message); }
}

// صرف الإعلانات: اللي متسجّل في المنصة هو الأساس، والأيام اللي مش متسجّلة فيها بناخدها من ملف الشهر (لو البراند شغّال
// باك أب الشيت) ونحفظ الأيام القديمة في m/accounting/adsSheet عشان مانسألش الشيت تاني.
async function adsFromSheet(brand, brandId, adsDays, from, to) {
  if (!brand.modules?.ads?.sheetBackup) return;
  const today = riyadhToday();
  const missing = acc.daysBetween(from, to).filter(d => !adsDays[d] && d <= today);
  if (!missing.length) return;
  const C = `${WS}/brands/${brandId}/m/accounting/adsSheet`;
  const cached = await db.collection(C).where(FieldPath.documentId(), '>=', from).where(FieldPath.documentId(), '<=', to).get();
  for (const d of cached.docs) if (!adsDays[d.id]) adsDays[d.id] = d.data();
  const ask = missing.filter(d => !adsDays[d]);
  const deadline = Date.now() + 50e3;
  for (let i = 0; i < ask.length && Date.now() < deadline; i += 5) {
    await Promise.all(ask.slice(i, i + 5).map(async date => {
      try {
        const r = await relayCall({ action: 'adsDayGet', date });
        if (!r?.ok || !r.day) return;
        adsDays[date] = { plat: r.day.plat || {}, fromSheet: true };
        if (daysAgo(date) > ADS_LOCK_DAYS) await db.doc(`${C}/${date}`).set({ plat: r.day.plat || {}, at: new Date().toISOString() });
      } catch (e) { console.error('adsFromSheet', date, e.message); }
    }));
  }
}

export const accountingSummary = onCall({ region: 'europe-west1', timeoutSeconds: 120, memory: '512MiB' }, async req => {
  const { brandIds = [], from, to, light = false } = req.data || {};
  const re = /^\d{4}-\d{2}-\d{2}$/;
  if (!re.test(from || '') || !re.test(to || '') || to < from) throw new HttpsError('invalid-argument', 'الفترة غلط.');
  if ((Date.parse(to) - Date.parse(from)) / 864e5 > 92) throw new HttpsError('invalid-argument', 'أقصى فترة 3 شهور.');
  const ids = [...new Set(brandIds)].slice(0, 20);
  if (!ids.length) throw new HttpsError('invalid-argument', 'اختار براند.');
  for (const b of ids) await accRole(req.auth, b);
  const brands = await Promise.all(ids.map(b => brandSummary(b, from, to, !!light)));
  const currencies = [...new Set(brands.map(b => b.currency))];
  return { from, to, brands, combined: brands.length > 1 ? { currencies, ...acc.combine(brands) } : null };
});

// تكلفة المنتجات في جدول مركزي (m/accounting/costs). المصادر بالترتيب:
// 1) تعديل المحاسب في المنصة (manual) 2) نظام المنتجات (productsCollection) 3) شيت التسعير 4) سعر التكلفة في سلة/ووكومرس.
export const syncCosts = onCall({ region: 'europe-west1', timeoutSeconds: 300, memory: '512MiB' }, async req => {
  const { brandId } = req.data || {};
  const who = await accRole(req.auth, brandId);
  if (!ACC_EDIT.includes(who.role)) throw new HttpsError('permission-denied', 'تحديث التكلفة للمحاسب أو المدير.');
  const { brand, writes, ...out } = await syncBrandCosts(db, WS, brandId);
  await db.collection(`${WS}/events`).add({ type: 'accounting', text: `${brand?.name || brandId}: حدّث تكلفة المنتجات (${writes} منتج)`, brandId, by: who.email, byName: who.name, at: new Date() });
  return out;
});

// ─────────── السيو: بيانات «بحث جوجل» من سيرش كونسول ───────────
// الدالة دي بتشتغل بحساب أدمن Firebase بتاع المشروع (سيرش كونسول مابيقبلش حساب السيرفر الافتراضي *-compute@developer)،
// والإيميل ده بيتضاف «محدود» على خاصية البراند. الخاصية نفسها إعداد في البراند: modules.seo.gscSite
const PROJECT = process.env.GCLOUD_PROJECT || (() => { try { return JSON.parse(process.env.FIREBASE_CONFIG || '{}').projectId; } catch { return ''; } })();
const SEO_SA = PROJECT ? `firebase-adminsdk-fbsvc@${PROJECT}.iam.gserviceaccount.com` : undefined;
const seoCache = new Map();
async function seoMember(auth, brandId) {
  const email = auth?.token?.email?.toLowerCase();
  if (!email || !auth.token.email_verified) throw new HttpsError('unauthenticated', 'لازم تسجّل دخول.');
  const m = (await db.doc(`${WS}/members/${email}`).get()).data();
  const role = brandId ? modRole(m, brandId, 'seo') : null;
  if (!role) throw new HttpsError('permission-denied', 'مالكش صلاحية على سيو البراند ده.');
  return { email, name: m?.name || email, role, boss: !!(m.isAdmin || m.isOwner) };
}
async function seoToken() {
  const t = await fetch('http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token?scopes=' + GSC_SCOPE + ',' + GA_SCOPE,
    { headers: { 'Metadata-Flavor': 'Google' }, signal: AbortSignal.timeout(10000) }).then(r => r.json()).catch(() => ({}));
  if (!t.access_token) throw new HttpsError('unavailable', 'مقدرتش آخد صلاحية قراية جوجل.');
  return t.access_token;
}

// أجزاء داش السيو (seoSearch بـ part): opps الفرص · products المنتجات في جوجل · track أرقام بنود الشغل · inspect فحص الفهرسة · ai زيارات الذكاء الاصطناعي
const seoRows = new Map(); // صفوف سيرش كونسول الخام، مشتركة بين الفرص والمنتجات والمتابعة
async function seoRaw({ brandId, site, days, today, fresh }) {
  const key = `${brandId}|${site}|${days}|${today}`, hit = seoRows.get(key);
  if (hit && !fresh && Date.now() - hit.at < 30 * 6e4) return hit.data;
  const data = await SI.searchRows({ site, days, token: await seoToken(), today });
  seoRows.set(key, { at: Date.now(), data });
  if (seoRows.size > 6) seoRows.delete(seoRows.keys().next().value);
  return data;
}
async function seoPart({ part, brandId, brand, site, property, days, fresh, today, me, who, refs }) {
  const B = `${WS}/brands/${brandId}`, base = { part, linked: true };
  if (part === 'ai') {
    if (!property) return { ...base, noGa: true };
    try { return { ...base, ...(await SI.aiReport({ property, days, token: await seoToken(), today })) }; }
    catch (e) { if (e instanceof HttpsError) throw e; throw new HttpsError('failed-precondition', gaErrorText(e, property, me)); }
  }
  if (!site) return { ...base, noGsc: true };
  const store = (brand.channels || []).map(c => c.type).find(t => ['salla', 'woocommerce'].includes(t)); // المتجر الأساسي: اللي موقعه بيظهر في جوجل
  try {
    if (part === 'opps') {
      const d = await seoRaw({ brandId, site, days, today, fresh }), terms = SI.brandTerms(brand, site);
      const maps = await SI.sitemaps(await seoToken(), site).catch(() => null);
      return { ...base, site, days: d.days, from: d.from, to: d.to, terms, sitemaps: maps, ...SI.opportunities(d, terms) };
    }
    if (part === 'track') {
      const items = (await db.collection(`${B}/m/seo/work`).get()).docs.map(x => ({ id: x.id, ...x.data() })).filter(x => x.track?.key && !x.removed);
      if (!items.length) return { ...base, now: {} };
      const d = await seoRaw({ brandId, site, days: 28, today, fresh });
      return { ...base, from: d.from, to: d.to, now: SI.trackNow(d, items) };
    }
    if (part === 'products') {
      if (!store) return { ...base, noStore: true };
      const [rem, cfg, pull, idx, d] = await Promise.all([
        db.collection(`${B}/m/products/remote`).where('channel', '==', store).get(), db.doc(`${B}/m/products/config/journey`).get(),
        db.doc(`${B}/m/products/config/pull_${store}`).get(), db.collection(`${B}/m/seo/index`).get(), seoRaw({ brandId, site, days, today, fresh })]);
      const index = Object.fromEntries(idx.docs.map(x => [x.id, x.data()]));
      return { ...base, from: d.from, to: d.to, store, pulledAt: pull.data()?.at || null, ...SI.productReport(d, rem.docs.map(x => x.data()), { rules: seoRulesOf(cfg.data()), index }) };
    }
    if (part === 'inspect') {
      if (who.role === 'viewer') throw new HttpsError('permission-denied', 'فحص الفهرسة لشغل السيو أو مدير القسم.');
      const list = [...new Set((Array.isArray(refs) ? refs : []).map(String))].filter(x => /^[\w-]{1,40}$/.test(x)).slice(0, 10);
      if (!list.length || !store) throw new HttpsError('invalid-argument', 'اختار منتج واحد على الأقل.');
      const token = await seoToken(), out = {};
      await Promise.all(list.map(async ref => {
        const p = (await db.doc(`${B}/m/products/remote/${store}_${ref}`).get()).data();
        if (!p?.url) { out[ref] = { error: 'مالوش لينك' }; return; }
        try {
          const x = { ...(await SI.inspectUrl(token, site, p.url)), at: new Date().toISOString() };
          await db.doc(`${B}/m/seo/index/${ref}`).set(x); out[ref] = x;
        } catch (e) { out[ref] = { error: seoError(e, site, me) }; }
      }));
      return { ...base, results: out };
    }
  } catch (e) { if (e instanceof HttpsError) throw e; console.error('seoPart', part, e); throw new HttpsError('failed-precondition', seoError(e, site, me)); }
  throw new HttpsError('invalid-argument', 'جزء مش معروف.');
}

// أرقام السيو: سيرش كونسول (بحث جوجل) + أناليتكس (الزيارات) لو متربطين. كل واحد خطأه لوحده عشان التاني يفضل يظهر.
export const seoSearch = onCall({ region: 'europe-west1', timeoutSeconds: 60, ...(SEO_SA ? { serviceAccount: SEO_SA } : {}) }, async req => {
  const { brandId, days, fresh, part } = req.data || {};
  const who = await seoMember(req.auth, brandId);
  const brand = (await db.doc(`${WS}/brands/${brandId}`).get()).data();
  if (!brand) throw new HttpsError('not-found', 'البراند مش موجود.');
  const site = siteOf(brand.modules?.seo?.gscSite), property = gaPropertyOf(brand.modules?.seo?.gaProperty);
  const me = await serverEmail();
  if (!site && !property) return { linked: false, serverEmail: me };
  const today = riyadhToday();
  if (part) return seoPart({ part, brandId, brand, site, property, days, fresh, today, me, who, refs: req.data.refs });
  const key = `${brandId}|${site}|${property}|${days}|${today}`, hit = seoCache.get(key);
  if (hit && !fresh && Date.now() - hit.at < 30 * 6e4) return hit.data;
  const token = await seoToken();
  const [g, a] = await Promise.all([
    site ? seoReport({ site, days, token, today }).catch(e => ({ error: seoError(e, site, me) })) : null,
    property ? gaReport({ property, days, token, today }).catch(e => ({ error: gaErrorText(e, property, me) })) : null,
  ]);
  if (g?.error && (!property || a?.error)) throw new HttpsError('failed-precondition', [g.error, a?.error].filter(Boolean).join('\n'));
  if (!site && a?.error) throw new HttpsError('failed-precondition', a.error);
  const data = { linked: true, serverEmail: me, ...(g && !g.error ? g : { site, gscError: g?.error || null }), ga: a && !a.error ? a : null, gaError: a?.error || null };
  seoCache.set(key, { at: Date.now(), data });
  if (seoCache.size > 50) seoCache.delete(seoCache.keys().next().value);
  return data;
});

// شاشة الربط: {action:'info'|'test'|'save', brandId, gscSite, gaProperty}. الحفظ لمدير القسم بس، وبعد ما الاختبار ينجح.
export const seoConnect = onCall({ region: 'europe-west1', timeoutSeconds: 60, ...(SEO_SA ? { serviceAccount: SEO_SA } : {}) }, async req => {
  const { action, brandId } = req.data || {};
  const who = await seoMember(req.auth, brandId);
  const bref = db.doc(`${WS}/brands/${brandId}`), brand = (await bref.get()).data();
  if (!brand) throw new HttpsError('not-found', 'البراند مش موجود.');
  const me = await serverEmail();
  const cur = { gscSite: brand.modules?.seo?.gscSite || '', gaProperty: brand.modules?.seo?.gaProperty || '' };
  if (action === 'info') return { serverEmail: me, ...cur, canSave: who.role === 'manager' };
  const raw = { gscSite: String(req.data?.gscSite ?? cur.gscSite).trim(), gaProperty: String(req.data?.gaProperty ?? cur.gaProperty).trim() };
  const site = siteOf(raw.gscSite), property = gaPropertyOf(raw.gaProperty);
  const res = { serverEmail: me, gsc: null, ga: null };
  if (!who.boss && (site || property) && seoTaken(await allBrands(true), brandId, { site, property })) throw new HttpsError('permission-denied', 'الموقع أو الخاصية دي متسجلة لبراند تاني.');
  if (raw.gscSite && !site) res.gsc = { ok: false, error: 'اكتب الخاصية زي sc-domain:example.com أو https://example.com/ أو الدومين بس.' };
  if (raw.gaProperty && !property) res.ga = { ok: false, error: 'رقم خاصية أناليتكس أرقام بس (زي 123456789).' };
  if (site || property) {
    const token = await seoToken(), d = riyadhToday(), from = new Date(Date.parse(d) - 7 * 864e5).toISOString().slice(0, 10);
    if (site) res.gsc = await gscQuery(token, site, { startDate: from, endDate: d }).then(r => ({ ok: true, site, clicks: +r.rows?.[0]?.clicks || 0 })).catch(e => ({ ok: false, site, error: seoError(e, site, me) }));
    if (property) res.ga = await gaRun(token, property, { dateRanges: [{ startDate: '7daysAgo', endDate: 'yesterday' }], metrics: [{ name: 'sessions' }] })
      .then(r => ({ ok: true, property, sessions: +r.rows?.[0]?.metricValues?.[0]?.value || 0 })).catch(e => ({ ok: false, property, error: gaErrorText(e, property, me) }));
  }
  if (action !== 'save') return res;
  if (who.role !== 'manager') throw new HttpsError('permission-denied', 'حفظ الربط لمدير القسم بس.');
  if (res.gsc?.ok === false || res.ga?.ok === false) throw new HttpsError('failed-precondition', [res.gsc?.error, res.ga?.error].filter(Boolean).join('\n'));
  await bref.set({ modules: { seo: { gscSite: site || '', gaProperty: property ? property.split('/')[1] : '' } } }, { merge: true });
  await db.collection(`${WS}/events`).add({ type: 'brand', brandId, text: `ربط السيو: ${site || 'من غير سيرش كونسول'} · ${property || 'من غير أناليتكس'}`, by: who.email, byName: who.name, at: new Date() });
  for (const k of [...seoCache.keys()]) if (k.startsWith(brandId + '|')) seoCache.delete(k);
  return { ...res, saved: true };
});

export const accountingInfo = onCall({ region: 'europe-west1', timeoutSeconds: 30 }, async req => {
  await accRole(req.auth, req.data?.brandId);
  return { serverEmail: await serverEmail() };
});

// ─────────── قسم المنتجات: الكتالوج ↔ المنصات ───────────
const PROD_ORDER = ['viewer', 'writer', 'approver', 'manager'];
async function prodRole(auth, brandId, min) {
  const email = auth?.token?.email?.toLowerCase();
  if (!email || !auth.token.email_verified) throw new HttpsError('unauthenticated', 'لازم تسجّل دخول.');
  const m = (await db.doc(`${WS}/members/${email}`).get()).data();
  const role = modRole(m, brandId, 'products');
  if (!role || PROD_ORDER.indexOf(role) < PROD_ORDER.indexOf(min)) throw new HttpsError('permission-denied', min === 'manager' ? 'الرفع على المنصة لمدير قسم المنتجات.' : 'مالكش صلاحية على منتجات البراند ده.');
  return { email, name: m?.name || email, role };
}
const prodChannel = c => { if (!PRODUCT_CHANNELS.includes(c)) throw new HttpsError('invalid-argument', 'المنصة دي لسه مش مدعومة في المنتجات.'); return c; };

// «اسحب من المنصة»: نسخة من منتجات المنصة جوه m/products/remote للمقارنة والاستيراد
export const productsPull = onCall({ region: 'europe-west1', timeoutSeconds: 300, memory: '512MiB' }, async req => {
  const { brandId, channel } = req.data || {};
  const who = await prodRole(req.auth, brandId, 'writer');
  try {
    const r = await pullChannel(db, WS, brandId, prodChannel(channel));
    await db.collection(`${WS}/events`).add({ type: 'products', text: `سحب منتجات ${channel} (${r.count})`, brandId, by: who.email, byName: who.name, at: new Date() });
    return { channel: r.channel, count: r.count, removed: r.removed };
  } catch (e) { if (e instanceof HttpsError) throw e; throw new HttpsError('failed-precondition', e.message); }
});

// «ربع الرحلة»: صياغة مختلفة لوصف المنتج على منصة غير المتجر الأساسي (عشان جوجل مايعتبرهاش محتوى مكرر)
async function rewriteFor(brandId, id, channel) {
  const B = `${WS}/brands/${brandId}`;
  const [brand, it, set] = await Promise.all([db.doc(B).get(), db.doc(`${B}/m/products/items/${String(id || '').replace(/\//g, '')}`).get(), db.doc(`${B}/m/products/config/settings`).get()]);
  if (!it.exists) throw new HttpsError('not-found', 'المنتج مش موجود.');
  const d = it.data(), opts = set.data()?.channels?.[channel] || {};
  const src = d.description || '';
  if (!prodStrip(src)) throw new HttpsError('failed-precondition', 'المنتج مالوش وصف في الكتالوج عشان يتعاد صياغته.');
  const cfg = await aiConfig();
  const system = 'إنت كاتب محتوى منتجات للمتاجر الإلكترونية. بتعيد صياغة وصف المنتج لمنصة بيع تانية بنفس المعلومات والمعنى بالظبط (من غير ما تخترع مواصفات أو ادعاءات)، بلغة الوصف الأصلي، وبكلام وترتيب مختلفين كفاية إن جوجل مايعتبرهوش محتوى مكرر. رجّع الوصف الجديد بس بـ HTML بسيط (p و ul و li و strong) من غير أي كلام قبله أو بعده.';
  const prompt = [`المنصة: ${channel}`, `البراند: ${brand.data()?.name || ''}`, `اسم المنتج: ${d.name || ''}`, opts.contentRule ? `قواعد المنصة دي: ${opts.contentRule}` : '', `الوصف الأصلي:\n${src.slice(0, 8000)}`].filter(Boolean).join('\n\n');
  try { return (await ai.aiOnce({ cfg, system, prompt })).replace(/^```(?:html)?\s*|\s*```$/g, '').trim(); }
  catch (e) { throw new HttpsError('unavailable', 'الصياغة ماخلصتش: ' + String(e.message || e).slice(0, 200)); }
}
export const productsRewrite = onCall({ region: 'europe-west1', timeoutSeconds: 180 }, async req => {
  const { brandId, id, channel } = req.data || {};
  await prodRole(req.auth, brandId, 'writer');
  return { text: await rewriteFor(brandId, id, prodChannel(channel)) };
});

// «🪄 جهّز الصور والوصف»: صور على مقاس المنصة (وشيل الخلفية بالذكاء لو مطلوب) + صياغة جديدة للوصف لو مطلوبة.
// بيحفظ في perChannel.<منصة> ومابيعلّمش «جاهز»: المراجع بيشوف ويوافق من «🧩 جهّزه».
export const productsPrepMedia = onCall({ region: 'europe-west1', timeoutSeconds: 540, memory: '1GiB' }, async req => {
  const { brandId, id, channel, images = true, ai: aiMode = null, rewrite = false } = req.data || {};
  const who = await prodRole(req.auth, brandId, 'writer');
  prodChannel(channel);
  const key = String(id || '').replace(/\//g, '');
  const out = {};
  if (images) {
    const cfg = await aiConfig();
    try { out.images = await prepImages(db, WS, brandId, key, channel, { ai: aiMode, gemini: { apiKey: cfg.gemini.apiKey, model: cfg.gemini.imageModel } }); }
    catch (e) { throw new HttpsError('failed-precondition', e.message); }
  }
  if (rewrite) {
    try {
      out.text = await rewriteFor(brandId, key, channel);
      await db.doc(`${WS}/brands/${brandId}/m/products/items/${key}`).set({ perChannel: { [channel]: { description: out.text } } }, { merge: true });
    } catch (e) { out.textError = e.message; }
  }
  await db.collection(`${WS}/events`).add({ type: 'products', brandId, text: `جهّز ${images ? 'صور' : ''}${images && rewrite ? ' و' : ''}${rewrite ? 'وصف' : ''} ${key} لـ ${channel}`, by: who.email, byName: who.name, at: new Date() });
  return out;
});

// تصنيفات/ماركات/خصائص المنصة لتجهيز المنتج (قراية من المنصة بس)
export const productsChannelMeta = onCall({ region: 'europe-west1', timeoutSeconds: 120, memory: '512MiB' }, async req => {
  const { brandId, channel, op, q, id } = req.data || {};
  await prodRole(req.auth, brandId, 'writer');
  try { return { list: await channelMeta(db, WS, brandId, prodChannel(channel), String(op || ''), q, id) }; }
  catch (e) { if (e instanceof HttpsError) throw e; throw new HttpsError('failed-precondition', e.userMessage || e.message); }
});

// ربط بالجملة: المساعد بيقترح منتج الكتالوج لكل منتج على المنصة مش مربوط (مفيش حاجة بتتحفظ هنا)
export const productsMatch = onCall({ region: 'europe-west1', timeoutSeconds: 300, memory: '512MiB' }, async req => {
  const { brandId, channel } = req.data || {};
  await prodRole(req.auth, brandId, 'writer');
  prodChannel(channel);
  const B = `${WS}/brands/${brandId}`;
  const [itemsSnap, remSnap] = await Promise.all([db.collection(`${B}/m/products/items`).get(), db.collection(`${B}/m/products/remote`).where('channel', '==', channel).get()]);
  const items = itemsSnap.docs.map(d => ({ id: d.id, ...d.data() })).filter(i => !i.deleted);
  const remotes = remSnap.docs.map(d => d.data());
  const { onlyRemote } = P.match(items, remotes, channel);
  const free = items.filter(i => !i.links?.[channel]);
  if (!onlyRemote.length) return { list: [] };
  if (!free.length) throw new HttpsError('failed-precondition', 'كل منتجات الكتالوج مربوطة بالمنصة دي.');
  const cfg = await aiConfig();
  const out = [];
  try {
    for (let i = 0; i < onlyRemote.length; i += 50) {
      const part = onlyRemote.slice(i, i + 50);
      const text = await ai.aiOnce({ cfg, system: P.MATCH_SYSTEM, prompt: P.matchPrompt(part, free) });
      out.push(...P.parseMatches(text, part, free).map(m => ({ ...m, name: part.find(r => String(r.ref) === m.ref)?.name || '', remoteSku: part.find(r => String(r.ref) === m.ref)?.sku || '' })));
    }
  } catch (e) { throw new HttpsError('unavailable', 'المطابقة ماخلصتش: ' + String(e.message || e).slice(0, 200)); }
  return { list: out };
});

// «ارفع»: dryRun = معاينة (إنشاء / تحديث الحقول اللي اتغيرت / زي ما هو / ناقص)، وبعدها التنفيذ
export const productsPush = onCall({ region: 'europe-west1', timeoutSeconds: 540, memory: '512MiB' }, async req => {
  const { brandId, channel, ids, dryRun = true, only } = req.data || {};
  if (!Array.isArray(ids) || !ids.length) throw new HttpsError('invalid-argument', 'اختار منتجات.');
  if (ids.length > 200) throw new HttpsError('invalid-argument', 'أقصى 200 منتج في المرة.');
  const who = await prodRole(req.auth, brandId, 'manager');
  try {
    const r = await pushChannel(db, WS, brandId, prodChannel(channel), ids.map(String), { dryRun: dryRun !== false, by: who.email, only: only === 'status' ? ['status'] : null }); // status: إخفاء المنتج على المنصة بس
    if (!r.dryRun) {
      const done = r.plan.filter(p => p.ok);
      await db.collection(`${WS}/events`).add({ type: 'products', text: `رفع على ${channel}: ${done.filter(p => p.action === 'create').length} جديد، ${done.filter(p => p.action === 'update').length} اتحدّث`, brandId, by: who.email, byName: who.name, at: new Date(),
        result: r.plan.map(p => ({ sku: p.sku, action: p.action, ok: !!p.ok, error: p.error || '' })).slice(0, 200) });
    }
    return r;
  } catch (e) { if (e instanceof HttpsError) throw e; throw new HttpsError('failed-precondition', e.message); }
});
export { seoPosts } from './seo-posts-fn.js'; // مقالات الموقع من داش السيو
export { seoEdit } from './seo-edit-fn.js'; // تعديل عنوان ووصف السيو على المتجر من داش السيو
export { journeyAct, journeyLegacy, journeyLegacySync, journeyRemind } from './journey-fn.js'; // رحلة المنتج (طلب ← … ← جاهز للرفع) + النقل من النظام القديم
export { sallaStatus } from './salla-status-fn.js'; // حالة منتجات سلة لتطبيق المنتجات القديم (بدل salla.json)
export { pullSallaProducts } from './salla-status-sched.js';
export { syncCostsAuto } from './costs-sync.js'; // تكلفة المنتجات من المتاجر لوحدها كل 6 ساعات
export { shipWatch } from './ship-watch.js'; // تنبيه قبل ميعاد شحن طلبات المنصات، وتصعيد اللي قرب يفوت
export { productsQueue } from './channel-queue.js'; // تنبيه مسؤول المنصة باللي مستني الرفع وتصعيد المتأخر
import { deskOf } from './stock-desk.js';
export { stockDesk } from './stock-desk.js'; // شاشة المخزون: «نفدت الكمية» والزيادة والتقليل على كل المنصات
export { marketMessages } from './market-messages.js'; // رسايل عملاء أمازون من إيميل الوسيط كل 5 دقايق
export { stockSync } from './stock.js'; // مخزون واحد لكل المنصات: البيع على أي منصة بيخصم من الكتالوج ويتبعت للباقي // سحب منتجات سلة كل 6 ساعات
export { platformBackup, backupNow } from './backup.js'; // الباك أب الموحّد: كل الأقسام وكل البراندات في شيتات الباك أب كل يوم
export { chatBackup } from './chat-backup.js'; // نسخة زيادة من مرفقات قنوات الشات على فولدر الباك أب في الدرايف كل ساعة
export { influencersRefresh, influencersDaily, influencersCatalog, influencerVideos, influencerProfiles, influencerUploadStart, influencerUploadChunk, influencerScripts } from './influencers.js'; // البلوجرز (تاب في المحتوى): أكواد الخصم + الحسابات + الباك أب
export { libraryProducts } from './library.js'; // صور المنتجات جوه مكتبة الاستوديو (قراية بس)

// «📂 هات الصور من الدرايف»: صور كل منتج من فولدره (للكاتب فأعلى)
export const productImages = onCall({ region: 'europe-west1', timeoutSeconds: 300 }, async req => {
  const { brandId, ids } = req.data || {};
  if (!Array.isArray(ids) || !ids.length || ids.length > 100) throw new HttpsError('invalid-argument', 'اختار من 1 لـ 100 منتج.');
  await canImages(req.auth, brandId);
  try { return { results: await fetchDriveImages(db, WS, brandId, ids.map(String)) }; }
  catch (e) { throw new HttpsError('failed-precondition', e.message); }
});
// رفع صورة من المنصة لفولدر المنتج على الدرايف (أقصى ~7 ميجا)
export const productImageUpload = onCall({ region: 'europe-west1', timeoutSeconds: 120, memory: '512MiB' }, async req => {
  const { brandId, id, fileName, data } = req.data || {};
  if (!id || typeof data !== 'string' || !data.length) throw new HttpsError('invalid-argument', 'مفيش صورة.');
  if (data.length > 9.5e6) throw new HttpsError('invalid-argument', 'الصورة أكبر من 7 ميجا.');
  if (!/\.(jpe?g|png|webp)$/i.test(String(fileName || ''))) throw new HttpsError('invalid-argument', 'الصورة لازم تبقى jpg أو png أو webp.');
  const who = await canImages(req.auth, brandId);
  try {
    const r = await uploadDriveImage(db, WS, brandId, String(id), String(fileName).slice(0, 120), data);
    await db.collection(`${WS}/events`).add({ type: 'products', text: `رفع صورة لمنتج ${id}`, brandId, by: who.email, byName: who.name, at: new Date() });
    return r;
  } catch (e) { throw new HttpsError('failed-precondition', e.message); }
});

// حفظ اختيار الحملات للبراند (المحاسب أو المدير، من غير ما يحتاج صلاحية تعديل البراند كله)
export const saveAdSources = onCall({ region: 'europe-west1', timeoutSeconds: 30 }, async req => {
  const { brandId, sources } = req.data || {};
  const who = await accRole(req.auth, brandId);
  if (!ACC_EDIT.includes(who.role)) throw new HttpsError('permission-denied', 'اختيار الحملات للمحاسب أو المدير.');
  if (!Array.isArray(sources) || sources.length > 30) throw new HttpsError('invalid-argument', 'القايمة غلط.');
  const str = (v, n = 120) => String(v ?? '').trim().slice(0, n);
  const clean = sources.map(x => ({
    platform: str(x.platform, 30), accountId: str(x.accountId, 60), segment: str(x.segment, 40) || null, as: str(x.as, 30) || null,
    match: str(x.match, 300) || null,
    include: (Array.isArray(x.include) ? x.include : []).slice(0, 300).map(v => str(v, 60)).filter(Boolean),
    exclude: (Array.isArray(x.exclude) ? x.exclude : []).slice(0, 300).map(v => str(v, 60)).filter(Boolean),
  })).filter(x => x.platform && x.accountId);
  // حساب مش باين للبراند ده مايتضافش (اللي متسجل من قبل بيفضل زي ما هو)
  if (!who.boss) {
    const key = x => `${x.platform}_${x.accountId}`, strict = await strictPick(who, brandId);
    const was = new Set(((await db.doc(`${WS}/brands/${brandId}`).get()).data()?.modules?.ads?.sources || []).map(key));
    for (const k of new Set(clean.map(key).filter(k => !was.has(k)))) {
      const a = k.includes('/') ? null : (await db.doc(`${WS}/adAccounts/${k}`).get()).data();
      if (!a || !pickable(a, brandId, strict)) throw new HttpsError('permission-denied', 'فيه حساب إعلانات مش بتاع البراند ده.');
    }
  }
  await db.doc(`${WS}/brands/${brandId}`).update({ 'modules.ads.sources': clean });
  await db.collection(`${WS}/events`).add({ type: 'brand', text: `حدّد حملات الإعلانات اللي تتحسب على البراند (${clean.length} حساب)`, brandId, by: who.email, at: new Date() });
  return { ok: true, count: clean.length };
});

// ─────────── مبيعات السيلز في الحسابات ───────────
// الأساس salesPull تحت (السيرفر لوحده). الدالة دي احتياطي: مدير المبيعات لما يفتح المنصة المتصفح بيبعت نفس الطلبات.
export const salesAttr = onCall({ region: 'europe-west1', timeoutSeconds: 60 }, async req => {
  const email = req.auth?.token?.email?.toLowerCase();
  if (!email || !req.auth.token.email_verified) throw new HttpsError('unauthenticated', 'لازم تسجّل دخول.');
  const { brandId, rows = [] } = req.data || {};
  if (!/^[\w-]{1,40}$/.test(brandId || '')) throw new HttpsError('invalid-argument', 'البراند غلط.');
  const m = (await db.doc(`${WS}/members/${email}`).get()).data();
  if (modRole(m, brandId, 'sales') !== 'manager') throw new HttpsError('permission-denied', 'لمدير المبيعات بس.');
  return { ok: true, ...await recordAttr(db, WS, brandId, (Array.isArray(rows) ? rows : []).slice(0, 3000)) };
});

// نقل بيانات المبيعات من التطبيق القديم لقاعدة المنصة (مدير النظام بس، شاشة «نقل البيانات»)
export const salesMove = onCall({ region: 'europe-west1', timeoutSeconds: 300, memory: '1GiB' }, salesMoveHandler(db, WS));

// سحب سلة لقاعدة المبيعات ومكتبة الآراء من السيرفر (كانوا شغالين من التطبيق القديم وهو مفتوح).
// modules.sales.serverSync: true = شغال، false = مقفول، ولسه مااتحددش = تجربة من غير أي كتابة (الأعداد في m/sales/status/server).
async function salesServerSync(brandId, source, on, ref, prev, fs, R, now) {
  if (on === false) return;
  const at = new Date(now).toISOString(), dry = on !== true;
  if (dry && now - Date.parse(prev.sync?.at || 0) < 55 * 60e3) return; // التجربة مابتغيّرش مواعيد السحب، فمرة في الساعة كفاية
  try {
    const r = await runSync(fs, a => (source === 'woocommerce' ? wooSales : salesSyncData)(db, WS, brandId, a), { dry, now });
    if (r) { await ref.set({ sync: { at, dry, mode: r.mode, carts: r.carts, orders: r.orders, prospects: r.prospects ?? null, writes: r.writes, error: null } }, { merge: true }); console.log('salesSync', brandId, JSON.stringify(r)); }
  } catch (e) { console.warn('salesSync', brandId, e.message); await ref.set({ sync: { at, dry, error: readError(e) } }, { merge: true }).catch(() => {}); }
  const day = new Date(now + 3 * 36e5).toISOString().slice(0, 10);
  if (dry) return;
  if (prev.rankDay !== day) try {
    const rank = await updateTplRank(fs, R, day);
    await ref.set({ rankDay: day }, { merge: true }); console.log('salesRank', brandId, JSON.stringify(rank));
  } catch (e) { console.warn('salesRank', brandId, e.message); }
  if (prev.libDay === day) return;
  try {
    const items = await libraryItems(R, 10); let done = 0;
    for (const it of items) { const x = await uploadReview(brandId, it.id, it, 'system'); await fs.collection('contacts').doc(it.id).update({ driveAt: new Date().toISOString(), driveLink: x.link || '' }); done++; }
    await ref.set({ lib: { at, done, error: null }, ...(items.length < 10 ? { libDay: day } : {}) }, { merge: true });
  } catch (e) { console.warn('salesLib', brandId, e.message); await ref.set({ libDay: day, lib: { at, error: String(e.message).slice(0, 200) } }, { merge: true }).catch(() => {}); }
}

// السيرفر بيشغّل المبيعات لوحده (sales-db.js): سحب سلة، نسب البيع كل ساعة، والتقارير في مواعيدها.
// لأي براند بياناته في المنصة (native) أو لسه في تطبيق مبيعات قديم مربوط بيه (legacyUrl). حالة آخر قراية في m/sales/status/server وبتظهر في قسم المبيعات.
export const salesPull = onSchedule({ region: 'europe-west1', schedule: 'every 15 minutes', timeoutSeconds: 540, memory: '512MiB' }, async () => {
  const now = Date.now();
  for (const b of (await db.collection(`${WS}/brands`).get()).docs) {
    const brand = b.data(), S = brand.modules?.sales;
    if (brand.archived || !salesOn(S)) continue;
    const native = salesNative(S), fs = native ? nativeFs(db, WS, b.id) : salesFs(), R = salesReader(fs);
    // براند جديد لسه ماتحددش فريق مبيعاته: مفيش حاجة تتوزع ولا تقرير يتبعت
    if (native && !Object.keys((await R.one('config', 'team').catch(() => null))?.reps || {}).length) continue;
    const ref = db.doc(`${WS}/brands/${b.id}/m/sales/status/server`), prev = (await ref.get()).data() || {};
    if (native && !prev.native) await ref.set({ native: true, nativeAt: new Date(now).toISOString() }, { merge: true });
    await salesServerSync(b.id, salesSource(brand), syncMode(brand), ref, prev, fs, R, now);
    try {
      if (!prev.ok || !(now - Date.parse(prev.attrAt || 0) < 55 * 60e3)) {
        const r = await recordAttr(db, WS, b.id, [...attrRows(await R.list('followups', ['src', '==', 'rep'])), ...adminRows(await R.list('leads', ['src', '==', 'admin']))]);
        await ref.set({ ok: true, error: null, attrAt: new Date(now).toISOString(), orders: r.orders }, { merge: true });
        console.log('salesPull', b.id, JSON.stringify(r));
      }
      const today = new Date(now + 3 * 36e5).toISOString().slice(0, 10);
      for (const kind of dueKinds(now)) {
        if ((await reportLock(b.id, kind, today).get()).exists) continue;
        const out = await sendSalesReport(b.id, kind, await readNumbers(R, kind, now), { email: 'system', name: 'المنصة' });
        console.log('salesReport', b.id, kind, JSON.stringify(out));
      }
    } catch (e) {
      console.warn('salesPull', b.id, e.message);
      await ref.set({ ok: false, error: readError(e), errorAt: new Date(now).toISOString() }, { merge: true }).catch(() => {});
    }
  }
});

// ─────────── الرواتب ───────────
// قاعدة اسلام: بتظهر للمالك ومدير النظام والمحاسب (دور accountant في الحسابات) بس. مدير الحسابات ومشاهدها لأ.
// المحاسب بيشوف الموظفين اللي على براند من براندات صلاحيته، ويعدّل اللي كل براندته من صلاحيته.
// البيانات workspaces/<ws>/payroll (القواعد قافلاها؛ السيرفر بس).
async function payrollAccess(auth) {
  const email = auth?.token?.email?.toLowerCase();
  if (!email || !auth.token.email_verified) throw new HttpsError('unauthenticated', 'لازم تسجّل دخول.');
  const m = (await db.doc(`${WS}/members/${email}`).get()).data();
  const boss = !!(m?.isAdmin || m?.isOwner);
  const brands = boss ? [] : Object.entries(m?.brands || {}).filter(([, b]) => b?.modules?.accounting === 'accountant').map(([id]) => id);
  if (!boss && !brands.length) throw new HttpsError('permission-denied', 'الرواتب للمالك ومدير النظام والمحاسب بس.');
  return { email, name: m?.name || email, boss, brands };
}
export const payroll = onCall({ region: 'europe-west1', timeoutSeconds: 30 }, async req => {
  const who = await payrollAccess(req.auth);
  const { action, id, row } = req.data || {};
  const col = db.collection(`${WS}/payroll`);
  const setRef = db.doc(`${WS}/payrollMeta/settings`);
  const CURS = ['SAR', 'EGP'];
  const sees = p => who.boss || Object.keys(p.split || {}).some(b => who.brands.includes(b));
  const owns = p => who.boss || (Object.keys(p.split || {}).length > 0 && Object.keys(p.split || {}).every(b => who.brands.includes(b)));
  if (action === 'list') {
    const rows = (await col.get()).docs.map(d => ({ id: d.id, ...d.data() })).filter(p => !p.deleted && sees(p));
    const set = (await setRef.get()).data() || {};
    const hidden = (set.hidden || []).map(e => String(e).toLowerCase());
    // فريق المنصة: كل عضو بالبراندات اللي ليه فيها دور، عشان يظهر جاهز ويتكتب راتبه بس
    const team = (await db.collection(`${WS}/members`).get()).docs.map(d => ({ email: d.id, ...d.data() }))
      .filter(m => !m.disabled && !m.removed && !m.isOwner) // المالك مش موظف
      .map(m => ({ email: m.email, name: m.name || m.email, boss: !!(m.isOwner || m.isAdmin),
        brands: Object.entries(m.brands || {}).filter(([, b]) => b && (b.manager || Object.keys(b.modules || {}).length)).map(([id]) => id) }))
      .filter(m => who.boss || m.brands.some(b => who.brands.includes(b)));
    return { rows: rows.map(p => ({ ...p, editable: owns(p) })), brands: who.boss ? null : who.brands,
      team: team.filter(m => !hidden.includes(m.email.toLowerCase())), hiddenTeam: team.filter(m => hidden.includes(m.email.toLowerCase())),
      perSar: set.perSar || {}, currencies: CURS };
  }
  // سعر الجنيه بالريال (كام جنيه = ريال)، وإخفاء عضو من «الفريق من غير راتب» لو مالوش راتب
  if (action === 'settings') {
    const egp = Math.round((+req.data?.perSar?.EGP || 0) * 10000) / 10000;
    if (!(egp > 0 && egp < 1000)) throw new HttpsError('invalid-argument', 'سعر الجنيه غلط.');
    await setRef.set({ perSar: { EGP: egp }, by: who.email, at: new Date() }, { merge: true });
    await db.collection(`${WS}/events`).add({ type: 'accounting', text: `حدّث سعر الجنيه في الرواتب (${egp} جنيه = 1 ريال)`, by: who.email, at: new Date() });
    return { ok: true };
  }
  if (action === 'hide' || action === 'unhide') {
    const email = String(req.data?.email || '').trim().toLowerCase();
    if (!email) throw new HttpsError('invalid-argument', 'مين؟');
    await setRef.set({ hidden: action === 'hide' ? FieldValue.arrayUnion(email) : FieldValue.arrayRemove(email), by: who.email, at: new Date() }, { merge: true });
    return { ok: true };
  }
  const ym = v => /^\d{4}-(0[1-9]|1[0-2])$/.test(v || '');
  const cleanId = v => String(v || '').replace(/[^\w-]/g, '').slice(0, 40);
  if (action === 'save') {
    const r = row || {};
    const name = String(r.name || '').trim().slice(0, 80);
    const amount = Math.round((+r.amount || 0) * 100) / 100;
    if (!name) throw new HttpsError('invalid-argument', 'اكتب اسم الموظف.');
    if (!(amount > 0 && amount < 1e6)) throw new HttpsError('invalid-argument', 'الراتب غلط.');
    if (!ym(r.from)) throw new HttpsError('invalid-argument', 'شهر البداية غلط.');
    if (r.until && (!ym(r.until) || r.until < r.from)) throw new HttpsError('invalid-argument', 'شهر النهاية غلط.');
    const known = new Set((await db.collection(`${WS}/brands`).get()).docs.map(d => d.id));
    const split = Object.fromEntries(Object.entries(r.split || {}).map(([b, v]) => [b, Math.round(Math.min(100, Math.max(0, +v || 0)) * 100) / 100]).filter(([b, v]) => known.has(b) && v > 0));
    if (!Object.keys(split).length) throw new HttpsError('invalid-argument', 'اختار براند واحد على الأقل.');
    const doc = { name, email: String(r.email || '').trim().toLowerCase().slice(0, 120) || null, amount, from: r.from, until: r.until || null,
      split, note: String(r.note || '').trim().slice(0, 200), currency: CURS.includes(r.currency) ? r.currency : 'SAR', deleted: false, by: who.email, at: new Date() };
    if (!owns(doc)) throw new HttpsError('permission-denied', 'فيه براند مش من صلاحيتك.');
    const ref = id ? col.doc(cleanId(id)) : col.doc();
    if (id) { const old = (await ref.get()).data(); if (!old || !owns(old)) throw new HttpsError('permission-denied', 'مش من صلاحيتك.'); }
    await ref.set(doc, { merge: true });
    // السجل من غير المبلغ
    await db.collection(`${WS}/events`).add({ type: 'accounting', text: `${id ? 'عدّل' : 'سجّل'} راتب ${name}`, by: who.email, at: new Date() });
    return { ok: true, id: ref.id };
  }
  if (action === 'stop' || action === 'delete') {
    const ref = col.doc(cleanId(id)), old = (await ref.get()).data();
    if (!old || !owns(old)) throw new HttpsError('permission-denied', 'مش من صلاحيتك.');
    if (action === 'stop') {
      if (!ym(row?.until) || row.until < old.from) throw new HttpsError('invalid-argument', 'الشهر غلط.');
      await ref.update({ until: row.until, by: who.email, at: new Date() });
    } else await ref.update({ deleted: true, by: who.email, at: new Date() });
    await db.collection(`${WS}/events`).add({ type: 'accounting', text: `${action === 'stop' ? 'وقّف' : 'مسح'} راتب ${old.name}`, by: who.email, at: new Date() });
    return { ok: true };
  }
  throw new HttpsError('invalid-argument', 'حركة مش معروفة.');
});

// ─────────── داشبورد الإعلانات (من الـ API، بدل ملف الشهر) ───────────
// المصادر: حملات البراند المتختارة في «حملات الإعلانات» (modules.ads.sources)، ولو مفيش: كل حساب إعلاني متربط بالبراند.
export const adsDashboard = onCall({ region: 'europe-west1', timeoutSeconds: 120 }, async req => {
  const { brandId, from, to } = req.data || {};
  await adsRole(req.auth, brandId);
  return adsReport(brandId, from, to);
});
// الحساب نفسه (بيستخدمه المساعد كمان بعد ما يتأكد من الصلاحية)
async function adsReport(brandId, from, to) {
  const okD = d => /^\d{4}-\d{2}-\d{2}$/.test(d || '');
  if (!okD(from) || !okD(to) || from > to) throw new HttpsError('invalid-argument', 'الفترة غلط.');
  const span = Math.round((Date.parse(to) - Date.parse(from)) / 864e5) + 1;
  if (span > 186) throw new HttpsError('invalid-argument', 'أقصى فترة 6 شهور.');
  const pFrom = new Date(Date.parse(from) - span * 864e5).toISOString().slice(0, 10), pTo = new Date(Date.parse(from) - 864e5).toISOString().slice(0, 10);
  const brand = (await db.doc(`${WS}/brands/${brandId}`).get()).data();
  if (!brand) throw new HttpsError('not-found', 'البراند مش موجود.');
  const currency = brand.currency || 'SAR';
  let sources = (brand.modules?.ads?.sources || []).filter(x => x?.platform && x?.accountId), picked = true;
  const all = (await db.collection(`${WS}/adAccounts`).get()).docs.map(d => ({ key: d.id, ...d.data() }));
  if (!sources.length) { picked = false; sources = all.filter(a => a.brandId === brandId && !a.off).map(a => ({ platform: a.platform, accountId: a.accountId })); }
  const keys = [...new Set(sources.map(x => `${x.platform}_${x.accountId}`))];
  const accounts = Object.fromEntries(all.map(a => [a.key, a]));
  const days = {};
  await Promise.all(keys.map(async k => {
    const ds = await db.collection(`${WS}/adAccounts/${k}/days`).where(FieldPath.documentId(), '>=', pFrom).where(FieldPath.documentId(), '<=', to).get();
    days[k] = Object.fromEntries(ds.docs.map(d => [d.id, d.data()]));
  }));
  // الطلبات: يوم زيادة من الناحيتين عشان فرق التوقيت (الرياض)
  const start = new Date(Date.parse(pFrom) - 864e5).toISOString(), end = new Date(Date.parse(to) + 2 * 864e5).toISOString();
  const orders = (await db.collection(`${WS}/brands/${brandId}/orders`).where('createdAt', '>=', start).where('createdAt', '<', end)
    .select('createdAt', 'status', 'total', 'channel', 'items', 'attribution', 'number', 'externalId', 'coupons', 'customer.phoneHash').get()).docs.map(d => d.data());
  const skip = acc.skipSet(brand.modules?.accounting);
  // مبيعات خدمة العملاء/السيلز بتتخصم من مبيعات الإعلانات (نفس قاعدة التأكيد في الحسابات: acc.salesRep)
  const att = acc.attribIndex((await db.collection(`${WS}/brands/${brandId}/m/accounting/attrib`).get().catch(() => ({ docs: [] }))).docs.map(d => ({ id: d.id, ...d.data() })));
  const isCS = o => !!acc.salesRep(o, att);
  const manual = Object.fromEntries((await db.collection(`${WS}/brands/${brandId}/m/ads/daily`).where(FieldPath.documentId(), '>=', pFrom).where(FieldPath.documentId(), '<=', to).get()).docs.map(d => [d.id, d.data()]));
  const ads = applyOverrides(adsAggregate({ sources, days, accounts, currency, from, to }), manual, from, to), sales = salesAggregate(orders, from, to, skip, isCS);
  const pAds = applyOverrides(adsAggregate({ sources, days, accounts, currency, from: pFrom, to: pTo }), manual, pFrom, pTo), pSales = salesAggregate(orders, pFrom, pTo, skip, isCS);
  const lastSync = keys.map(k => accounts[k]?.lastSync).filter(Boolean).sort().pop() || null;
  const errors = keys.map(k => accounts[k]?.lastError ? `${accounts[k].name || k}: ${accounts[k].lastError}` : null).filter(Boolean);
  // الطلبات بتتحسب للحملات من أول يوم فيه داتا صرف متسحبة بس، عشان العائد مايطلعش أكبر من الحقيقة
  const firstAd = Object.values(days).flatMap(d => Object.keys(d)).sort()[0] || from;
  const attr = attribute(ads.campaigns, orders.filter(o => !isCS(o)), firstAd > from ? firstAd : from, to, skip, (await db.doc(`${WS}/brands/${brandId}/m/ads`).get()).data()?.utmMap || {});
  const sd = await reports.read(brandId, pFrom, to, FieldPath.documentId()).catch(e => { console.warn('store days', e.message); return {}; });
  return { currency, from, to, picked, store: aggregateStore(sd, from, to), prevStore: aggregateStore(sd, pFrom, pTo), attribution: { ...attr, from: firstAd > from ? firstAd : from }, accounts: keys.map(k => ({ key: k, platform: accounts[k]?.platform, name: accounts[k]?.name || k, lastSync: accounts[k]?.lastSync || null })),
    totals: adsTotals(ads, sales), prev: adsTotals(pAds, pSales), byDay: ads.byDay, salesByDay: sales.byDay, platforms: ads.platforms,
    campaigns: ads.campaigns.slice(0, 60), channels: sales.channels, currencies: ads.currencies, edits: ads.edits || [], lastSync, errors: errors.slice(0, 5),
    // ملاحظات اليوم (من «تسجيل الصرف») عشان تظهر على الرسم والجدول
    notes: Object.fromEntries(Object.entries(manual).filter(([d, x]) => d >= from && d <= to && String(x?.notes || '').trim()).map(([d, x]) => [d, String(x.notes).slice(0, 300)])) };
}

// ─────────── تقارير المتجر جوه الإعلانات (store-reports.js): الزيارات وخطوات الشراء والمصادر ───────────
const reports = makeStoreReports({ db, WS, redirect: `${HOOKS_URL}/store-reports`, today: riyadhToday,
  ga: async brand => { const p = gaPropertyOf(brand?.modules?.seo?.gaProperty); if (!p) return null; const token = await seoToken(), me = await serverEmail(); return body => gaRun(token, p, body).catch(e => { throw new Error(gaErrorText(e, p, me)); }); },
  notifyAdmins: async msg => notifyUsers((await allMembers()).filter(m => m.isAdmin).map(m => m.email), msg) });
export const storeReports = onCall({ region: 'europe-west1', timeoutSeconds: 540, ...(SEO_SA ? { serviceAccount: SEO_SA } : {}) }, async req => {
  const { brandId, action } = req.data || {};
  if (!/^[\w-]{1,40}$/.test(brandId || '')) throw new HttpsError('invalid-argument', 'ناقص البراند.');
  if (action === 'connect' || action === 'off') {
    const { email } = await requireConnector(req.auth, brandId);
    try { return action === 'connect' ? { url: await reports.start(brandId, email) } : await reports.off(brandId); } catch (e) { throw new HttpsError('failed-precondition', e.message); }
  }
  const who = await adsRole(req.auth, brandId);
  if (action === 'sync') { if (who.role === 'viewer') throw new HttpsError('permission-denied', 'دورك قراية بس.'); const r = await reports.sync(brandId); return { ...r, ...(await reports.status(brandId)) }; }
  return reports.status(brandId);
});
export const storeReportsSync = onSchedule({ region: 'europe-west1', schedule: 'every 6 hours', timeoutSeconds: 540, ...(SEO_SA ? { serviceAccount: SEO_SA } : {}) }, async () => {
  const list = (await allBrands()).filter(b => b.modules?.ads?.enabled);
  console.log('storeReports', JSON.stringify(await Promise.all(list.map(async b => [b.id, await reports.sync(b.id).catch(e => ({ error: e.message }))]))));
});

// ربط اسم حملة في الـ UTM (من طلبات المتجر) بحملة إعلانية، لما الاسمين مختلفين. campaignId فاضي = شيل الربط.
export const adsUtmMap = onCall({ region: 'europe-west1' }, async req => {
  const { brandId, utm, campaignId } = req.data || {};
  const who = await adsRole(req.auth, brandId);
  if (who.role === 'viewer') throw new HttpsError('permission-denied', 'الربط لمسؤول الإعلانات أو المدير.');
  const k = utmKey(utm);
  if (!k || k.length > 80) throw new HttpsError('invalid-argument', 'اسم الحملة في الـ UTM مش مظبوط.');
  // في دوك منفصل (مش في البراند) عشان حفظ إعدادات البراند من الإدارة مايمسحهوش
  const ref = db.doc(`${WS}/brands/${brandId}/m/ads`);
  const cur = (await ref.get()).data() || {};
  const map = { ...(cur.utmMap || {}) };
  if (campaignId) map[k] = String(campaignId).slice(0, 60); else delete map[k];
  await ref.set({ ...cur, utmMap: map, utmMapBy: who.email, utmMapAt: new Date().toISOString() });
  return { ok: true, map };
});

// ─────────── منصات الإعلانات: ربط بضغطة وسحب صرف الحملات ───────────
// الربط العام (مدير النظام) توكن واحد لكل منصة. ربط مالك براند من شاشته = توكن لوحده لبراندُه (scope)، مابيلمسش العام
const adScoped = (p, scope) => scope ? `${p}~${scope}` : p;
const adTokRef = (p, scope = null) => db.doc(`${WS}/secrets/_adtoken_${adScoped(p, scope)}`);
const adAppRef = p => db.doc(`${WS}/secrets/_oauthapp_${p}`);
const adStatRef = (p, scope = null) => db.doc(`${WS}/adPlatforms/${adScoped(p, scope)}`);
const adPlatform = p => { if (!adsApi.AD_PLATFORMS[p]?.ready) throw new HttpsError('invalid-argument', 'المنصة دي لسه ماتجهزتش.'); return p; };
async function oauthState(nonce) {
  if (!/^[0-9a-f]{36}$/.test(nonce)) throw new Error('رابط الرجوع ناقص');
  const ref = db.doc(`${WS}/secrets/_oauth_${nonce}`);
  const st = (await ref.get()).data();
  await ref.delete();
  if (!st || st.exp < Date.now()) throw new Error('الرابط خلص، دوس «اربط بضغطة» تاني');
  return st;
}
async function adSecret(p) {
  const s = (await adAppRef(p).get()).data()?.clientSecret;
  if (!s) throw new Error('سيكرت التطبيق مش متحفوظ. لزقه الأول من الإدارة.');
  return s;
}
async function adConnect(p, code, by, scope = null) {
  const tok = await adsApi.exchange(p, code, await adSecret(p));
  if (!tok.accessToken) throw new Error('المنصة مارجعتش توكن');
  await adTokRef(p, scope).set({ ...tok, by, at: new Date() });
  const r = await adPull(p, 14, scope);
  if (scope && !r.accounts) {
    await adBrandOff(scope, { platform: p }, null);
    throw new Error(r.taken ? 'الحسابات اللي على الدخول ده متربطة ببراند تاني. كلّم مدير النظام.' : 'الدخول ده مالوش حسابات إعلانية.');
  }
  await db.collection(`${WS}/events`).add({ type: 'brand', text: `${adsApi.AD_PLATFORMS[p].name}: الإعلانات اتربطت بضغطة (${r.accounts} حساب)`, ...(scope ? { brandId: scope } : {}), by, at: new Date() });
  return r;
}
// يسحب آخر <days> يوم لكل الحسابات اللي التوكن واصل لها
async function adPull(p, days = 3, scope = null) {
  const stat = adStatRef(p, scope), T = adTokRef(p, scope);
  try {
    let tok = (await T.get()).data();
    if (!tok?.accessToken) return { accounts: 0, skipped: true };
    const app = p === 'meta' ? {} : (await adAppRef(p).get()).data() || {};
    const fresh = await adsApi.freshToken(p, tok, app.clientSecret || null);
    if (fresh.refreshed) { delete fresh.refreshed; await T.set(fresh, { merge: true }); }
    let accounts = await adsApi.listAccounts(p, fresh.accessToken, app), found = accounts.length, taken = 0;
    const to = riyadhToday(), from = new Date(Date.parse(to) - (days - 1) * 864e5).toISOString().slice(0, 10);
    const errors = [];
    // الحسابات اللي المدير علّم عليها «مش محتاجه» مابتتسحبش (بس اسمها بيتحدّث)
    const known = new Map((await db.collection(`${WS}/adAccounts`).where('platform', '==', p).get()).docs.map(d => [d.id, d.data()]));
    if (scope) {
      // ربط براند: حساب بتاع براند تاني مابيتلمسش، والجديد بيتعلّم إنه جه من هنا. لو حساب واحد بس بيتنسب للبراند لوحده، وغير كده المالك يختار
      const can = accounts.filter(a => claim(known.get(`${p}_${a.accountId}`), scope) !== 'taken');
      taken = accounts.length - can.length; found = can.length;
      const first = ![...known.values()].some(x => x.brandId === scope) && can.length === 1;
      for (const a of can) {
        const id = `${p}_${a.accountId}`, was = known.get(id);
        const x = { platform: p, accountId: a.accountId, name: a.name, currency: a.currency || null, timezone: a.timezone || null, ...(was?.via || was?.brandId ? {} : { via: scope }), ...(was?.brandId === scope ? {} : first ? { brandId: scope, off: false } : was ? {} : { brandId: null, off: false }) };
        await db.doc(`${WS}/adAccounts/${id}`).set(x, { merge: true }); known.set(id, { ...was, ...x });
      }
      accounts = can.filter(a => known.get(`${p}_${a.accountId}`).brandId === scope);
    }
    const off = new Set([...known].filter(([, x]) => x.off).map(([id]) => id));
    for (const a of accounts) {
      const A = db.doc(`${WS}/adAccounts/${p}_${a.accountId}`);
      if (off.has(A.id)) { await A.set({ name: a.name, currency: a.currency }, { merge: true }); continue; }
      try {
        const got = await adsApi.fetchDays(p, fresh.accessToken, a, from, to, app);
        const batch = db.batch();
        for (const d of acc.daysBetween(from, to)) batch.set(A.collection('days').doc(d), { campaigns: got[d] || [], currency: a.currency || null, at: new Date() });
        batch.set(A, { platform: p, accountId: a.accountId, name: a.name, currency: a.currency, timezone: a.timezone, loginCustomerId: a.loginCustomerId || null, lastSync: new Date().toISOString(), lastError: null }, { merge: true });
        await batch.commit();
      } catch (e) { errors.push(`${a.name}: ${e.message}`); await A.set({ platform: p, accountId: a.accountId, name: a.name, currency: a.currency, lastError: e.message }, { merge: true }); }
    }
    await stat.set({ status: 'live', accounts: found, lastSync: new Date().toISOString(), lastError: errors.join(' | ') || null }, { merge: true });
    return { accounts: found, errors, taken };
  } catch (e) {
    await stat.set({ status: 'error', lastError: e.message, lastTry: new Date().toISOString() }, { merge: true });
    throw e;
  }
}

// المدير بيلزق سيكرت التطبيق مرة واحدة (مابيرجعش للمتصفح تاني)
export const adOAuthSecret = onCall({ region: 'europe-west1' }, async req => {
  const email = await requireAdmin(req.auth);
  const p = adPlatform(req.data?.platform);
  const ok = v => v.length >= 10 && v.length <= 300 && !/\s/.test(v);
  const secretVal = String(req.data?.clientSecret || '').trim(), dev = String(req.data?.developerToken || '').trim();
  if (!secretVal && !dev) throw new HttpsError('invalid-argument', 'مفيش حاجة تتحفظ.');
  if ((secretVal && !ok(secretVal)) || (dev && !ok(dev))) throw new HttpsError('invalid-argument', 'المفتاح شكله مش مظبوط.');
  await adAppRef(p).set({ ...(secretVal ? { clientSecret: secretVal } : {}), ...(dev ? { developerToken: dev } : {}), by: email, at: new Date() }, { merge: true });
  await adStatRef(p).set({ ...(secretVal ? { hasSecret: true } : {}), ...(dev ? { hasDevToken: true } : {}) }, { merge: true });
  await db.collection(`${WS}/events`).add({ type: 'brand', text: `${adsApi.AD_PLATFORMS[p].name}: اتحفظ سيكرت التطبيق`, by: email, at: new Date() });
  return { ok: true };
});
export const adOAuthStart = onCall({ region: 'europe-west1' }, async req => {
  // scope = براند: ربط لوحده للبراند ده، من مالكه أو مدير النظام
  const scope = req.data?.scope ? String(req.data.scope) : null;
  const email = scope ? (await requireConnector(req.auth, scope)).email : await requireAdmin(req.auth);
  const p = adPlatform(req.data?.platform);
  if (!(await adAppRef(p).get()).exists) throw new HttpsError('failed-precondition', scope ? 'تطبيق المنصة دي لسه مش متجهّز. كلّم مدير النظام.' : 'لزق سيكرت التطبيق الأول.');
  const nonce = Array.from(crypto.getRandomValues(new Uint8Array(18)), b => b.toString(16).padStart(2, '0')).join('');
  await db.doc(`${WS}/secrets/_oauth_${nonce}`).set({ platform: p, brandId: scope || String(req.data?.brandId || '').slice(0, 40), scope, by: email, exp: Date.now() + 15 * 60e3 });
  return { url: adsApi.authUrl(p, nonce) };
});
// فصل ربط الإعلانات بتاع البراند: التوكن بيتمسح، والحسابات والأرقام اللي اتسحبت بتفضل
async function adBrandOff(brandId, d, by) {
  const p = adPlatform(d.platform);
  await adTokRef(p, brandId).delete(); await adStatRef(p, brandId).delete();
  if (by) await db.collection(`${WS}/events`).add({ type: 'brand', brandId, text: `${adsApi.AD_PLATFORMS[p].name}: اتفصل ربط الإعلانات`, by: by.email, at: new Date() });
  return { ok: true };
}
// شاشة مالك البراند: ربطه هو وحسابات براندُه بس، من غير أي حاجة عن مفاتيح التطبيقات أو حسابات غيره
async function adBrandPlatforms(brandId) {
  const all = (await db.collection(`${WS}/adAccounts`).get()).docs.map(d => ({ key: d.id, ...d.data() })).filter(a => visibleTo(a, brandId));
  return { platforms: await Promise.all(Object.entries(adsApi.AD_PLATFORMS).map(async ([id, x]) => {
    const [app, s] = await Promise.all([adStatRef(id).get(), adStatRef(id, brandId).get()].map(q => q.then(r => r.data() || {})));
    return { id, name: x.name, ready: !!x.ready && !!app.hasSecret && (!x.needsDevToken || !!app.hasDevToken), status: s.status || 'pending', lastSync: s.lastSync || null, lastError: s.lastError || null,
      accounts: all.filter(a => a.platform === id).map(a => ({ key: a.key, name: a.name || a.accountId, currency: a.currency || null, lastSync: a.lastSync || null, lastError: a.lastError || null, on: a.brandId === brandId && !a.off, own: a.via === brandId })) };
  })) };
}
export const adPlatforms = onCall({ region: 'europe-west1' }, async req => {
  if (req.data?.scope) { await requireConnector(req.auth, req.data.scope); return adBrandPlatforms(String(req.data.scope)); }
  await requireAdmin(req.auth);
  const out = [];
  for (const [id, x] of Object.entries(adsApi.AD_PLATFORMS)) {
    const s = (await adStatRef(id).get()).data() || {};
    const accounts = x.ready ? (await db.collection(`${WS}/adAccounts`).where('platform', '==', id).get()).docs
      .map(d => ({ key: d.id, name: d.data().name, currency: d.data().currency, lastSync: d.data().lastSync || null, lastError: d.data().lastError || null, brandId: d.data().brandId || null, off: !!d.data().off })) : [];
    out.push({ id, name: x.name, ready: x.ready, hasSecret: !!s.hasSecret, needsDevToken: !!x.needsDevToken, hasDevToken: !!s.hasDevToken, status: s.status || 'pending', lastSync: s.lastSync || null, lastError: s.lastError || null, accounts });
  }
  return { platforms: out };
});
// كل حساب إعلاني يتربط ببراند، أو يتعلّم «مش محتاجه» فيتشال من السحب ومن قسم الحسابات
export const adAccountSet = onCall({ region: 'europe-west1', timeoutSeconds: 180 }, async req => {
  const scope = req.data?.scope ? String(req.data.scope) : null;
  const email = scope ? (await requireConnector(req.auth, scope)).email : await requireAdmin(req.auth);
  const key = String(req.data?.key || '');
  if (!/^[a-z]+_[\w-]{1,60}$/.test(key)) throw new HttpsError('invalid-argument', 'الحساب مش مظبوط.');
  const A = db.doc(`${WS}/adAccounts/${key}`);
  const cur = await A.get();
  if (!cur.exists) throw new HttpsError('not-found', 'الحساب ده مش متسحب.');
  // مالك البراند: حساب جه من ربطه هو بس، يحسبه على براندُه أو يشيله منه
  if (scope && !(cur.data().via === scope && visibleTo(cur.data(), scope))) throw new HttpsError('permission-denied', 'الحساب ده مش من ربط البراند. كلّم مدير النظام.');
  const off = !scope && !!req.data?.off, brandId = scope ? (req.data?.on === true ? scope : null) : off ? null : (String(req.data?.brandId || '').slice(0, 40) || null);
  if (brandId && !(await db.doc(`${WS}/brands/${brandId}`).get()).exists) throw new HttpsError('not-found', 'البراند مش موجود.');
  await A.set({ off, brandId }, { merge: true });
  await db.collection(`${WS}/events`).add({ type: 'brand', text: `حساب إعلانات ${cur.data().name || key}: ${off ? 'اتشال (مش محتاجه)' : brandId ? 'اتربط ببراند ' + brandId : 'من غير براند'}`, ...(scope ? { brandId: scope } : {}), by: email, at: new Date() });
  if (scope && brandId) await adPull(cur.data().platform, 14, scope).catch(e => console.warn('adPull scope', scope, e.message));
  return { ok: true };
});
export const adPullNow = onCall({ region: 'europe-west1', timeoutSeconds: 300 }, async req => {
  const scope = req.data?.scope ? String(req.data.scope) : null;
  if (scope) await requireConnector(req.auth, scope); else await requireAdmin(req.auth);
  const p = adPlatform(req.data?.platform);
  try { return await adPull(p, Math.min(Math.max(+req.data?.days || 7, 1), 60), scope); }
  catch (e) { throw new HttpsError('failed-precondition', e.message); }
});
// كل 3 ساعات: آخر 3 أيام (الأرقام بتتعدّل يومين بعد الصرف)
export const adPullAll = onSchedule({ region: 'europe-west1', schedule: 'every 3 hours', timeoutSeconds: 540 }, async () => {
  for (const [p, x] of Object.entries(adsApi.AD_PLATFORMS)) if (x.ready) {
    try { await adPull(p, 3); } catch (e) { console.error('adPull', p, e.message); }
    // ربط كل براند لوحده (مالك البراند)
    const own = await db.collection(`${WS}/secrets`).where(FieldPath.documentId(), '>=', `_adtoken_${p}~`).where(FieldPath.documentId(), '<', `_adtoken_${p}~\uf8ff`).select().get();
    for (const d of own.docs) { const b = d.id.split('~')[1]; try { await adPull(p, 3, b); } catch (e) { console.error('adPull', p, b, e.message); } }
  }
});

// ─────────── المساعد الذكي (Claude) ───────────
// المنطق والصلاحيات في assistant.js. هنا: البيانات، المحادثات، والتأكيد.
// المفتاح: secrets/_anthropic {apiKey, model?} — مدير النظام بيلزقه من الإدارة (assistantKey).
// المحادثات: aiChats/{id} {by, title, raw (JSON للرسايل زي ما هي)، view [{role,text,actions}]}
// المقترحات: aiActions/{id} {by, chatId, kind, payload, summary, status: pending|done|cancelled|failed}
// المهام: tasks/{id} {assignee, assigneeName, title, details, brandId, module, due, priority, done, by, byName, at}
const AI_MODULES = 'orders (الطلبات)، sales (المبيعات وخدمة العملاء)، fulfillment (تجهيز الطلبات)، products (المنتجات)، content (استوديو المحتوى)، influencers (البلوجرز)، ads (الإعلانات)، accounting (الحسابات)، star (الموظف المثالي)، csbot (أصيل: خدمة العملاء على المتجر)';
const riyadhDay = (t = Date.now()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Riyadh' }).format(new Date(t));
const allMembers = async () => (await db.collection(`${WS}/members`).get()).docs.map(d => ({ email: d.id, ...d.data() }));
// الفريق بأدواره، للمتابع بس (بنعرف منه صاحب المهمة فوقه ولا لأ)
const followTeam = async me => ai.needsMembers(me) ? allMembers() : [];
const allBrands = async (archived = false) => (await db.collection(`${WS}/brands`).get()).docs.map(d => ({ id: d.id, ...d.data() })).filter(b => archived || !b.archived);

async function aiCaller(auth) {
  const email = auth?.token?.email?.toLowerCase();
  if (!email || !auth.token.email_verified) throw new HttpsError('unauthenticated', 'لازم تسجّل دخول.');
  const me = await memberOf(email);
  if (!me) throw new HttpsError('permission-denied', 'مش في الفريق.');
  return me;
}

function aiTools(me, members, brands) {
  const mine = brands.filter(b => ai.isBoss(me) || me.brands?.[b.id]);
  const brandOf = id => { const b = mine.find(x => x.id === id); if (!b) throw new Error(`البراند ${id} مش موجود أو مش من صلاحيتك. البراندات: ${mine.map(x => x.id).join(', ')}`); return b; };
  const need = (b, mods) => { if (!mods.some(m => ai.canRead(me, b, m))) throw new Error('مالكش صلاحية على البيانات دي في البراند ده.'); };
  const range = (f, t, n) => { try { ai.checkRange(f, t, n); } catch (e) { throw new Error(e.message); } };
  const mod = (b, id) => b.modules?.[id]?.enabled === true;
  return {
    list_brands: async () => mine.map(b => ({ id: b.id, name: b.name, currency: b.currency || 'SAR',
      modules: Object.keys(b.modules || {}).filter(id => mod(b, id) && ai.canRead(me, b.id, id)),
      channels: (b.channels || []).filter(c => c.status !== 'off').map(c => c.label ? `${c.type} (${c.label})` : c.type) })),
    team: async ({ brandId }) => ai.visibleTeam(me, members).filter(t => !brandId || ai.isBoss(t) || t.brands?.[brandId]).map(t => ({
      email: t.email, name: t.name || '', role: t.isOwner ? 'المالك' : t.isAdmin ? 'مدير النظام' : undefined,
      brands: ai.isBoss(t) ? undefined : Object.fromEntries(Object.entries(t.brands || {}).filter(([b]) => mine.some(x => x.id === b)).map(([b, x]) => [b, { ...(x.manager ? { manager: true } : {}), modules: x.modules || {} }])),
    })),
    orders_summary: async ({ brandId, from, to }) => {
      const b = brandOf(brandId); need(b.id, ['orders', 'accounting', 'fulfillment']); range(from, to, 186);
      const s = new Date(Date.parse(from + 'T00:00:00+03:00')).toISOString(), e = new Date(Date.parse(to + 'T00:00:00+03:00') + 864e5).toISOString();
      const os = (await db.collection(`${WS}/brands/${b.id}/orders`).where('createdAt', '>=', s).where('createdAt', '<', e)
        .select('status', 'total', 'channel', 'createdAt', 'items', 'customer.city', 'coupons').get()).docs.map(d => d.data());
      return { brand: b.name, currency: b.currency || 'SAR', from, to, note: 'المبيعات من غير الملغي والمرتجع والمش مدفوع', ...ai.ordersDigest(os) };
    },
    recent_orders: async ({ brandId, status, limit }) => {
      const b = brandOf(brandId); need(b.id, ['orders', 'fulfillment']);
      let q = db.collection(`${WS}/brands/${b.id}/orders`);
      if (status) q = q.where('status', '==', String(status));
      const os = (await q.orderBy('createdAt', 'desc').limit(Math.min(+limit || 20, 50)).get()).docs.map(d => d.data());
      return os.map(o => ({ number: o.number, status: o.status, total: o.total, currency: o.currency, channel: o.channel, at: o.createdAt,
        city: o.customer?.city, items: (o.items || []).map(i => `${i.name} ×${i.qty}`).join('، ').slice(0, 200),
        payment: o.payment?.method || o.payment?.provider, shipping: o.shipping?.provider, shipStatus: o.shipping?.status }));
    },
    accounting_summary: async ({ brandId, from, to }) => {
      const b = brandOf(brandId); need(b.id, ['accounting']); range(from, to, 92);
      const r = await brandSummary(b.id, from, to);
      const { days, adCampaigns, ...rest } = r;
      return { ...rest, days: (days || []).length > 35 ? undefined : days, adCampaigns: (adCampaigns || []).slice(0, 10) };
    },
    ads_summary: async ({ brandId, from, to }) => {
      const b = brandOf(brandId); need(b.id, ['ads']); range(from, to, 186);
      const r = await adsReport(b.id, from, to);
      return { currency: r.currency, from, to, totals: r.totals, previousPeriod: r.prev, platforms: r.platforms, channels: r.channels,
        campaigns: (r.campaigns || []).slice(0, 20), attribution: Array.isArray(r.attribution) ? r.attribution.slice(0, 20) : r.attribution, lastSync: r.lastSync, errors: r.errors };
    },
    tasks_list: async ({ brandId, assignee, includeDone }) => {
      let q = db.collection(`${WS}/tasks`);
      if (!includeDone) q = q.where('done', '==', false);
      const ts = (await q.limit(400).get()).docs.map(d => ({ id: d.id, ...d.data() }));
      return ts.filter(t => (!brandId || t.brandId === brandId) && (!assignee || t.assignee === String(assignee).toLowerCase()))
        .filter(t => t.by === me.email || t.assignee === me.email || ai.isBoss(me) || ai.headsTeam(me, t.brandId, t.module) || (t.module && me.brands?.[t.brandId]?.modules?.[t.module] === 'manager'))
        .slice(0, 80).map(t => ({ id: t.id, title: t.title, assignee: t.assigneeName || t.assignee, brandId: t.brandId, module: t.module, due: t.due, priority: t.priority, done: !!t.done, cancelled: !!t.cancelled, by: t.byName || t.by }));
    },
    products_status: async ({ brandId }) => {
      const b = brandOf(brandId); need(b.id, ['products']);
      const base = `${WS}/brands/${b.id}/m/products`;
      const [cfg, its, rqs] = await Promise.all([journeyCfg(b.id),
        db.collection(`${base}/items`).select('name', 'sku', 'status', 'journey', 'deleted', 'qty', 'createdAt').get(),
        db.collection(`${base}/requests`).select('name', 'code', 'closed', 'steps', 'lines', 'createdAt').get()]);
      const names = Object.fromEntries(members.map(m => [m.email, m.name || m.email]));
      return ai.productsDigest(cfg, its.docs.map(d => ({ id: d.id, ...d.data() })), rqs.docs.map(d => ({ id: d.id, ...d.data() })), { where: (c, d) => J.whereIs(c, d, names), since: J.since });
    },
    csbot_status: async ({ brandId }) => {
      const b = brandOf(brandId); need(b.id, ['csbot', 'sales']);
      const base = csBase(b.id);
      const [es, qs, rep] = await Promise.all([
        db.collection(`${base}/escalations`).where('status', 'in', ['open', 'assigned']).limit(60).get(),
        db.collection(`${base}/questions`).where('status', '==', 'open').limit(200).get(),
        db.collection(`${base}/reports`).orderBy('at', 'desc').limit(1).get()]);
      return ai.csbotDigest(es.docs.map(d => ({ id: d.id, ...d.data(), reasonLabel: cs.reasonLabel(d.data().reason) })), qs.docs.map(d => ({ id: d.id, ...d.data() })), rep.docs[0]?.data() || null);
    },
    sales_status: async ({ brandId }) => {
      const b = brandOf(brandId); need(b.id, ['sales']);
      const pre = `salesreport_${b.id}_`;
      const docs = (await db.collection(`${WS}/counters`).where(FieldPath.documentId(), '>=', pre).where(FieldPath.documentId(), '<', pre + '\uf8ff').get()).docs
        .map(d => d.data()).filter(x => x.rep).sort((x, y) => String(y.date).localeCompare(String(x.date)));
      const last = k => docs.find(x => x.kind === k)?.rep || null;
      return { note: 'أرقام فريق المبيعات من تقارير تطبيق المبيعات (بتتبعت لما مدير يفتح التطبيق). مفيش تفاصيل عملاء.', lastDay: last('day'), lastWeek: last('week'), lastStart: last('start') };
    },
    team_activity: async ({ date }) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '')) throw new Error('التاريخ لازم YYYY-MM-DD.');
      const team = ai.visibleTeam(me, members);
      const s = new Date(Date.parse(date + 'T00:00:00+03:00')), e = new Date(s.getTime() + 864e5);
      const ses = (await db.collection(`${WS}/sessions`).where('start', '>=', s).where('start', '<', e).get()).docs.map(d => d.data());
      const min = {};
      ses.forEach(x => { const k = String(x.email || '').toLowerCase(); min[k] = (min[k] || 0) + (+x.activeSec || 0) / 60; });
      return team.map(t => ({ name: t.name || t.email, email: t.email, minutes: min[t.email] != null ? Math.round(min[t.email]) : null }));
    },
  };
}

// وصف المقترح بالعربي (بيظهر للشخص في كارت التأكيد)
function describeAction(kind, p) {
  if (kind === 'assign_tasks') return p.tasks.map(t => `• ${t.assigneeName}: ${t.title}${t.due ? ` (لحد ${t.due})` : ''}`).join('\n');
  if (kind === 'send_notification') {
    const t = p.target, who = t.all ? 'كل الفريق' : t.admins ? 'المديرين' : t.to ? t.to.join('، ') : `فريق ${t.brandName || t.brandId}${t.module ? ' ← ' + t.module : ''}`;
    return `تنبيه لـ ${who}: «${p.title}»${p.body ? '\n' + p.body : ''}`;
  }
  if (kind === 'update_task') return `مهمة «${p.title}»: ${[p.done && 'تتقفل', p.cancel && 'تتلغي', p.due && 'ميعاد ' + p.due, p.assignee && 'تتحوّل لـ ' + p.assignee].filter(Boolean).join('، ')}`;
  return kind;
}

// القاعدة العامة لمواعيد المهام (task-due.js)، واللي البراند مخالف فيه في brand.taskRules
const taskRules = async () => (await db.doc(WS).get()).data()?.taskRules || null;
const taskRulesOf = async brandId => dueRules(await taskRules(), brandId ? (await db.doc(`${WS}/brands/${brandId}`).get()).data()?.taskRules : null);

// تحقق + تجهيز (وقت الاقتراح ووقت التنفيذ الاتنين)
async function prepareAction(me, kind, input, members, brands) {
  if (kind === 'assign_tasks') return { tasks: ai.prepareTasks(me, members, brands, input, { general: await taskRules(), today: riyadhDay() }), notify: input.notify !== false };
  if (kind === 'send_notification') {
    const target = ai.notifyTarget(input);
    if (!String(input.title || '').trim()) throw new Error('التنبيه محتاج عنوان.');
    if (!ai.canNotify(me, target, members)) throw new Error('مالكش صلاحية تبعت للناس دي.');
    if (!recipients(members, target).filter(e => e !== me.email).length) throw new Error('مفيش حد بالاختيار ده.');
    if (target.brandId) target.brandName = brands.find(b => b.id === target.brandId)?.name;
    return { target, title: String(input.title).slice(0, 120), body: String(input.body || '').slice(0, 1500) };
  }
  if (kind === 'update_task') {
    const ref = db.doc(`${WS}/tasks/${String(input.taskId || '').replace(/\//g, '')}`), t = (await ref.get()).data();
    if (!t) throw new Error('المهمة مش موجودة.');
    const owner = t.by === me.email || ai.isBoss(me) || ai.headsTeam(me, t.brandId, t.module, 'assign') || (t.module && me.brands?.[t.brandId]?.modules?.[t.module] === 'manager');
    if (!owner) throw new Error('المهمة دي مش من صلاحيتك.');
    const p = { taskId: ref.id, title: t.title, done: !!input.done, cancel: !!input.cancel, due: input.due || null, assignee: null };
    if (p.due && !/^\d{4}-\d{2}-\d{2}$/.test(p.due)) throw new Error('الميعاد لازم YYYY-MM-DD.');
    if (input.assignee) {
      const who = members.find(m => m.email === String(input.assignee).toLowerCase());
      if (!who || !ai.canDirect(me, who, t.brandId, t.module)) throw new Error('مقدرش أحوّلها للشخص ده.');
      p.assignee = who.email; p.assigneeName = who.name || who.email;
    }
    if (!p.done && !p.cancel && !p.due && !p.assignee) throw new Error('مفيش تعديل.');
    return p;
  }
  throw new Error('حاجة مش معروفة.');
}

async function executeAction(me, kind, p) {
  const from = { email: me.email, name: me.name || '' };
  if (kind === 'assign_tasks') {
    const batch = db.batch(), ids = [];
    for (const t of p.tasks) { const ref = db.collection(`${WS}/tasks`).doc(); ids.push(ref.id); batch.set(ref, { ...t, done: false, by: me.email, byName: me.name || me.email, at: new Date() }); }
    await batch.commit();
    if (p.notify) for (const n of ai.newTaskNotices(p.tasks, ids, me.name || me.email)) await notifyUsers([n.to], { type: 'task', key: n.key, title: n.title, body: n.body, long: true, link: n.link || '#/all/mytasks', brandId: n.brandId }, from);
    for (const [i, t] of p.tasks.entries()) if (!t.ref && t.assignee !== me.email) await postReminder(t.assignee, { ...t, id: ids[i], by: me.email, byName: me.name || me.email }, `📋 مهمة جديدة من ${me.name || me.email}`, { push: false, from }).catch(e => console.warn('task card', e.message));
    await tellFollow(me, p.tasks.map((t, i) => ({ ...t, id: ids[i] })));
    await db.collection(`${WS}/events`).add({ type: 'task', text: `نزّل ${p.tasks.length} مهمة: ${p.tasks.map(t => t.assigneeName).join('، ')}`, by: me.email, at: new Date() });
    return { done: `اتنزّلت ${p.tasks.length} مهمة${p.notify ? ' ووصل لكل واحد تنبيه' : ''}.`, ids };
  }
  if (kind === 'send_notification') {
    const members = await allMembers();
    const to = recipients(members, p.target).filter(e => e !== me.email || p.target.to);
    const r = await notifyUsers(to, { type: 'notice', title: p.title, body: p.body, long: true, brandId: p.target.brandId || null }, from);
    await db.collection(`${WS}/events`).add({ type: 'notice', text: `بعت تنبيه «${p.title.slice(0, 60)}» لـ ${to.length} شخص (من المساعد)`, brandId: p.target.brandId || null, by: me.email, at: new Date() });
    return { done: `التنبيه وصل لـ ${r.sent} شخص${r.pushed ? ` (${r.pushed} على الموبايل)` : ''}.` };
  }
  if (kind === 'update_task') return withTaskLog(me, p.taskId, async () => {
    const ref = db.doc(`${WS}/tasks/${p.taskId}`), t = (await ref.get()).data();
    const up = {};
    if (p.done) Object.assign(up, { done: true, doneAt: new Date() });
    if (p.cancel) Object.assign(up, { done: true, cancelled: true, doneAt: new Date() });
    if (p.due) Object.assign(up, moveDue(t, p.due, riyadhDay()));
    if (p.assignee && p.assignee !== t.assignee) Object.assign(up, assignPatch(t, { email: p.assignee, name: p.assigneeName }, { by: me, today: riyadhDay() }), crewReset(t, p.assignee));
    await ref.update(up); await syncParent(p.taskId); await syncRoom(p.taskId); await syncTodoCard(p.taskId, up.talk === null ? t.talk : null);
    if (p.done || p.cancel) await handMark(t, p.cancel ? 'cancelled' : 'published');
    if (p.done || p.cancel || p.assignee) await Promise.all(['task:', 'taskdue:', 'taskoverdue:'].map(k => clearNotices(k + p.taskId)));
    if (p.assignee) await notifyUsers([p.assignee], { type: 'task', key: 'task:' + p.taskId, title: `مهمة جديدة: ${t.title}`, body: t.details || '', long: true, link: '#/all/mytasks/task-' + p.taskId, brandId: t.brandId }, from);
    else if (p.due && !p.done && !p.cancel) await notifyUsers([t.assignee], { type: 'task', key: 'task:' + p.taskId, title: `ميعاد مهمة اتغيّر: ${t.title}`, body: `الميعاد الجديد ${p.due}`, link: '#/all/mytasks/task-' + p.taskId, brandId: t.brandId }, from);
    return { done: 'المهمة اتعدّلت.' };
  });
}

const aiConfig = () => loadAiConfig(db, WS); // المفاتيح والموديلات (ai-config.js)
const engineError = ai.engineErrorText;

// رسالة للمساعد. {chatId?, text, heavy?} → {chatId, reply, actions:[{id, kind, summary}], engine}
export const assistantChat = onCall({ region: 'europe-west1', timeoutSeconds: 540, memory: '512MiB' }, async req => {
  const me = await aiCaller(req.auth);
  if (!ai.canUseAssistant(me)) throw new HttpsError('permission-denied', 'المساعد للمديرين بس.');
  const text = String(req.data?.text || '').trim().slice(0, 4000);
  if (!text) throw new HttpsError('invalid-argument', 'اكتب رسالتك.');
  const cfg = await aiConfig();
  let engine = ai.pickEngine({ text, heavy: !!req.data?.heavy, keys: { claude: cfg.claude.apiKey, gemini: cfg.gemini.apiKey, backup: cfg.backup.apiKey }, defaultEngine: cfg.defaultEngine });
  if (!engine) throw new HttpsError('failed-precondition', 'المساعد لسه مش متفعّل: مدير النظام يحط مفتاح Gemini أو Claude من الإدارة.');
  const [members, brands] = await Promise.all([allMembers(), allBrands()]);
  let ref = req.data?.chatId ? db.doc(`${WS}/aiChats/${String(req.data.chatId).replace(/\//g, '')}`) : null;
  let chat = ref ? (await ref.get()).data() : null;
  if (ref && (!chat || chat.by !== me.email)) throw new HttpsError('not-found', 'المحادثة مش موجودة.');
  if (!ref) { ref = db.collection(`${WS}/aiChats`).doc(); chat = { by: me.email, title: text.slice(0, 60), raw: '[]', graw: '[]', view: [], at: new Date() }; }
  const view0 = chat.view || [];
  // محادثات قبل Gemini: كل اللي في view موجود في سجل Claude
  const synced = { claude: chat.synced?.claude ?? (chat.raw && chat.raw !== '[]' ? view0.length : 0), gemini: chat.synced?.gemini ?? 0 };
  // اللي اتأكد/اتلغى من المقترحات من آخر رسالة بيتقال للمساعد في أول الرسالة الجديدة
  const pend = (await db.collection(`${WS}/aiActions`).where('chatId', '==', ref.id).where('told', '==', false).get()).docs;
  const notes = pend.filter(d => d.data().status !== 'pending').map(d => `[من النظام: المقترح ${d.id} ${({ done: 'اتنفّذ', cancelled: 'الشخص لغاه', failed: 'فشل: ' + (d.data().error || '') })[d.data().status]}]`);
  const userText = [...notes, text].join('\n');
  const tools = aiTools(me, members, brands);
  const proposed = [];
  const deps = {
    runTool: async (name, input) => { if (!tools[name]) throw new Error('أداة مش معروفة.'); return tools[name](input); },
    propose: async (kind, input) => {
      const payload = await prepareAction(me, kind, input, members, brands);
      const a = db.collection(`${WS}/aiActions`).doc();
      const summary = describeAction(kind, payload);
      await a.set({ by: me.email, chatId: ref.id, kind, payload, summary, status: 'pending', told: false, at: new Date() });
      proposed.push({ id: a.id, kind, summary, status: 'pending' });
      return { id: a.id, summary };
    },
  };
  const system = ai.systemPrompt({ me, brands: brands.filter(b => ai.isBoss(me) || me.brands?.[b.id]), today: riyadhDay(), modules: AI_MODULES, rules: cfg.rules });
  const logs = { claude: JSON.parse(chat.raw || '[]'), gemini: JSON.parse(chat.graw || '[]') };
  const run = async eng => {
    if (eng === 'claude') {
      const messages = ai.pushText(ai.bridgeClaude(logs.claude, view0, synced.claude), 'user', userText);
      return ai.runTurn({ apiKey: cfg.claude.apiKey, model: cfg.claude.model, system, messages, deps });
    }
    if (eng === 'backup') return ai.runTurnOpenAI({ provider: cfg.backup.provider, apiKey: cfg.backup.apiKey, model: cfg.backup.model, system, view: view0, userText, deps, dialect: memberLang(me, brands) });
    const contents = ai.bridgeGemini(logs.gemini, [...view0.slice(synced.gemini), { role: 'user', text: userText }], 0);
    return ai.runTurnGemini({ apiKey: cfg.gemini.apiKey, model: cfg.gemini.model, system, contents, deps });
  };
  let r, fellBack = false;
  // الترتيب لما محرك يقع ولسه ماجهّزش حاجة: اللي اتختار، وبعده Groq ← Gemini ← Claude
  const chain = [engine, ...['backup', 'gemini', 'claude'].filter(k => k !== engine)].filter(k => cfg[k].apiKey);
  let firstErr;
  for (const eng of chain) {
    try { r = await run(eng); fellBack = eng !== engine; engine = eng; break; }
    catch (e) {
      console.error(firstErr ? 'assistant fallback' : 'assistant', eng, e.status, e.message);
      firstErr ||= { eng, e };
      if (eng === 'gemini' || eng === 'claude') logs[eng] = JSON.parse((eng === 'claude' ? chat.raw : chat.graw) || '[]');
      if (proposed.length || (e.status === 400 && !ai.isBillingError(e))) break;
    }
  }
  if (!r) throw new HttpsError('unavailable', engineError(firstErr.eng, firstErr.e));
  const raw = JSON.stringify(logs.claude), graw = JSON.stringify(logs.gemini);
  if (raw.length + graw.length > 900000) throw new HttpsError('resource-exhausted', 'المحادثة طولت أوي. ابدأ محادثة جديدة.');
  const view = [...view0, { role: 'user', text, at: new Date() }, { role: 'assistant', text: r.text, actions: proposed, engine, at: new Date() }];
  await ref.set({ ...chat, raw, graw, view, synced: { ...synced, [engine]: view.length }, updated: new Date(), model: cfg[engine].model });
  await Promise.all(pend.filter(d => d.data().status !== 'pending').map(d => d.ref.update({ told: true })));
  const pre = engine === 'claude' ? '' : engine === 'backup' ? 'b_' : 'g_';
  await db.doc(`${WS}/aiUsage/${riyadhDay().slice(0, 7)}`).set({ [pre + 'input']: FieldValue.increment(r.usage.input), [pre + 'output']: FieldValue.increment(r.usage.output),
    ...(r.usage.cacheRead ? { cacheRead: FieldValue.increment(r.usage.cacheRead) } : {}), [pre + 'turns']: FieldValue.increment(1), turnsAll: FieldValue.increment(1),
    [`by.${me.email.replace(/\./g, '_')}`]: FieldValue.increment(1) }, { merge: true });
  return { chatId: ref.id, reply: r.text, actions: proposed, engine, fellBack };
});

// تأكيد/إلغاء مقترح المساعد. {id, ok}
export const assistantAct = onCall({ region: 'europe-west1', timeoutSeconds: 120 }, async req => {
  const me = await aiCaller(req.auth);
  const ref = db.doc(`${WS}/aiActions/${String(req.data?.id || '').replace(/\//g, '')}`);
  const a = (await ref.get()).data();
  if (!a || a.by !== me.email) throw new HttpsError('not-found', 'المقترح مش موجود.');
  if (a.status !== 'pending') throw new HttpsError('failed-precondition', 'المقترح ده اتقرر قبل كده.');
  const mark = async (status, extra = {}) => {
    await ref.update({ status, decidedAt: new Date(), ...extra });
    // تحديث الكارت في المحادثة
    const c = db.doc(`${WS}/aiChats/${a.chatId}`), chat = (await c.get()).data();
    if (chat?.view) await c.update({ view: chat.view.map(v => v.actions?.some(x => x.id === ref.id) ? { ...v, actions: v.actions.map(x => x.id === ref.id ? { ...x, status, result: extra.result || extra.error || null } : x) } : v) });
  };
  if (!req.data?.ok) { await mark('cancelled'); return { status: 'cancelled' }; }
  try {
    // الصلاحيات بتتراجع تاني وقت التنفيذ (ممكن تكون اتغيرت)
    const [members, brands] = await Promise.all([allMembers(), allBrands()]);
    const fresh = members.find(m => m.email === me.email) || me;
    const inputBack = a.kind === 'assign_tasks' ? { tasks: a.payload.tasks, notify: a.payload.notify } : a.kind === 'send_notification' ? { ...a.payload.target, title: a.payload.title, body: a.payload.body } : a.payload;
    const p = await prepareAction(fresh, a.kind, inputBack, members, brands);
    const r = await executeAction(fresh, a.kind, p);
    await mark('done', { result: r.done });
    return { status: 'done', result: r.done };
  } catch (e) {
    await mark('failed', { error: String(e.message || e).slice(0, 300) });
    throw new HttpsError('failed-precondition', String(e.message || e));
  }
});

// مهام مباشرة من غير المساعد. {action: 'create', tasks, notify} | {action: 'step', id, step, done | drop | add} | {action: 'done' | 'reopen' | 'approve' | 'unapprove' | 'rework', id} | {action: 'mine'} (اللي نزّلتها)
const TODO_SYNC = ['done', 'seen', 'start', 'step', 'reopen', 'approve', 'unapprove', 'rework', 'edit', 'cancel'];
// حالة المهمة الموزّعة بتتكتب على الأصلية المربوطة بيها، واللي فوقها كمان لو مربوطة
async function syncParent(id, depth = 0) {
  try {
    const kid = db.doc(`${WS}/tasks/${id}`), up = await db.runTransaction(async tx => {
      const k = (await tx.get(kid)).data(); if (!k?.parentId) return null;
      const pref = db.doc(`${WS}/tasks/${k.parentId}`), p = (await tx.get(pref)).data();
      if (!p?.kids?.some(x => x.id === id)) return null;
      const kids = withKid(p.kids, { id, ...k });
      if (JSON.stringify(kids) !== JSON.stringify(p.kids)) tx.update(pref, { kids });
      return k.parentId;
    });
    if (up && depth < 5) await syncParent(up, depth + 1);
  } catch (e) { console.warn('task parent', id, e.message); }
}
// ربط مهمة موزّعة بالأصلية أو فكّها (off). بيرجّع kids الجديدة
async function linkKid(me, parentId, kidId, off = false) {
  const col = db.collection(`${WS}/tasks`), pref = col.doc(parentId), kref = col.doc(kidId);
  const kids = await db.runTransaction(async tx => {
    const [pd, kd] = await tx.getAll(pref, kref), p = pd.exists && { id: parentId, ...pd.data() }, k = kd.exists && { id: kidId, ...kd.data() };
    if (off) {
      if (!p || p.assignee !== me.email) throw new HttpsError('not-found', 'المهمة مش موجودة.');
      const left = (p.kids || []).filter(x => x.id !== kidId);
      tx.update(pref, { kids: left }); if (k?.parentId === parentId) tx.update(kref, { parentId: null });
      return left;
    }
    const above = [];
    for (let up = p?.parentId; up && above.length < 10 && !above.includes(up);) { above.push(up); up = (await tx.get(col.doc(up))).data()?.parentId; }
    const no = linkBlock(p || null, k || null, me.email, above);
    if (no) throw new HttpsError('failed-precondition', no);
    const l = withKid(p.kids, k);
    tx.update(pref, { ...gotPatch(p, new Date()), kids: l }); tx.update(kref, { parentId });
    return l;
  });
  await syncParent(parentId); await syncTodoCard(parentId);
  return kids;
}
// سجل المهمة (task-edit.js): بيقارن شكلها قبل الحركة وبعدها ويكتب اللي اتغيّر بإيد مين. لو وقع، الحركة نفسها ماتقعش
async function withTaskLog(me, id, run) {
  const ref = db.doc(`${WS}/tasks/${id}`), before = (await ref.get()).data(), r = await run();
  try {
    if (before) await db.runTransaction(async tx => {
      const t = (await tx.get(ref)).data(), fresh = t && diffLog(before, t, me);
      if (fresh?.length) tx.update(ref, { log: nextLog(t.log, before, fresh) });
    });
  } catch (e) { console.warn('task log', id, e.message); }
  return r;
}
// مين يعدّل المهمة: قائد فريقها (نفس شرط الميعاد)، أو مدير النظام
const taskLead = (me, t) => ({ boss: ai.isBoss(me), leads: t?.follow === me.email || ai.headsTeam(me, t?.brandId, t?.module, 'assign') || me.brands?.[t?.brandId]?.modules?.[t?.module] === 'manager' });
// اللي ينفع توجّهلهم المهمة: ليهم دور في قسمها، ومدير البراند زي «مهمة مباشرة» (من المالك ومدير النظام والأمين العام بس، أو ملاحظة على شغل)
const assignable = (me, members, t) => members.filter(m => m.email !== t.assignee && ai.canDirect(me, m, t.brandId, t.module) && (!ai.isBrandManager(m) || t.ref || ai.isBoss(me) || ai.secretaryCan(me, t.brandId, 'managers')));
const LOGGED = ['done', 'seen', 'start', 'step', 'reopen', 'approve', 'unapprove', 'rework', 'remind', 'askDue', 'setDue', 'refuseDue', 'edit', 'assign', 'cancel', 'exec', 'follow', 'team', 'part'];
// بنود التعديل ورسايل النسخ والملخص جوه شات المهمة (work-chat.js). فشلها مايوقفش الاعتماد أو التسليم نفسه
const works = workRoom({ db, WS }), soft = (what, p) => p.catch(e => console.warn(what, e.message));
const ROOM_SYNC = ['done', 'reopen', 'approve', 'unapprove', 'rework', 'edit', 'assign', 'cancel', 'exec', 'follow', 'team'];
export const teamTask = onCall({ region: 'europe-west1', timeoutSeconds: 60 }, async req => {
  const id = String(req.data?.id || '').replace(/\//g, ''), log = id && !req.data?.view && LOGGED.includes(req.data?.action);
  const r = log ? await withTaskLog(await aiCaller(req.auth), id, () => teamTaskRun(req)) : await teamTaskRun(req);
  if (id && TODO_SYNC.includes(req.data?.action)) await syncTodoCard(id);
  if (id && [...TODO_SYNC, 'setDue', 'assign', 'exec'].includes(req.data?.action)) await syncParent(id);
  if (id && ROOM_SYNC.includes(req.data?.action)) await syncRoom(id);
  return r;
});
// صورة قديمة اتبدّلت: n = كانت قبل أنهي تعديل
const pastFile = (f, t) => ({ ...lightFile(f), n: t.reworks || 0 });
// مسح ملفات من Storage (اللي اتبدّل أو اتشال). parts: وحتت أي رفع ماكملش
// keepThumb: الأصل بس بيتمسح والمصغّرة بتفضل (قبل وبعد في شات المهمة)
async function dropTaskFiles(id, files, parts = false, keepThumb = false) {
  const b = getStorage().bucket(CHAT_BUCKET), rm = p => b.file(p).delete({ ignoreNotFound: true });
  await Promise.all([...files.filter(f => f.type !== 'link').flatMap(f => [rm(`task/${id}/${f.id}`), ...(f.thumb && !keepThumb ? [rm(`task/${id}/${f.id}.thumb`)] : [])]), ...(parts ? [b.deleteFiles({ prefix: `task/${id}/parts/`, force: true })] : [])]
    .map(p => p.catch(e => console.warn('task files', id, e.message))));
}
// شغل المهمة على الكارت (task-files.js). {action: 'part', id, up, i, n, name, type, size, data(base64)} حتة حتة، والأخيرة معاها thumb/w/h وبتلزقهم
// | {action: 'link', id, url, name?} لينك الدرايف بيرجّع { pull: ملفاته } والشاشة بتسحبهم واحد واحد: {action: 'pull', id, url أو from (لينك على المهمة), file, last?} | {action: 'drop', id, file} | {action: 'get', id}. بيرجّع { files }
// {action: 'work', id} = اللي صاحبها عمله في المنصة من ساعة ما استلمها (task-work.js)
// get = الكارت الكامل: الخصائص والسجل، وcan = اللي يقدر يعمله فيها (task-edit.js)
// الشغل المعتمد بينزل في مكانه (task-land-fn.js)
const landing = lander({ db, WS, isBoss: m => ai.isBoss(m), readFile: async (id, f, part) => (await getStorage().bucket(CHAT_BUCKET).file(`task/${id}/${f.id}`).download(part || {}))[0], fileSize: async (id, f) => Number((await getStorage().bucket(CHAT_BUCKET).file(`task/${id}/${f.id}`).getMetadata())[0].size) || 0 });
export const taskFile = onCall({ region: 'europe-west1', timeoutSeconds: 300, memory: '512MiB' }, async req => {
  const me = await aiCaller(req.auth), d = req.data || {}, id = String(d.id || '');
  if (!isTaskId(id)) throw new HttpsError('invalid-argument', 'المهمة مش معروفة.');
  const last = (d.action === 'land' && !d.list && !d.look) || d.action === 'link' || d.action === 'pull' || d.action === 'drop' || (d.action === 'part' && Number(d.i) === Number(d.n) - 1);
  return last ? withTaskLog(me, id, () => taskFileRun(me, d, id)) : taskFileRun(me, d, id);
});
async function taskFileRun(me, d, id) {
  const ref = db.doc(`${WS}/tasks/${id}`), t = (await ref.get()).data();
  if (['get', 'work', 'talk', 'room'].includes(d.action)) {
    if (!t || (t.assignee !== me.email && t.by !== me.email && !ai.canJudgeTask(me, t.brandId, t.module) && !ai.seesTask(me, t, await followTeam(me)))) throw new HttpsError('not-found', 'المهمة مش موجودة.');
    if (d.action === 'work') return { rows: await taskWork(me, t) };
    if (d.action === 'talk') return taskTalk(ref, t);
    if (d.action === 'room') return taskRoom(me, ref, t);
    return { id, title: t.title, brandId: t.brandId || null, module: t.module || null, assignee: t.assignee, assigneeName: t.assigneeName || '', by: t.by, byName: t.byName || '', done: !!t.done, cancelled: !!t.cancelled, note: t.note || null, ...stageTimes(t), ...filesView(t), ...dueView(t), ...landView(t), ...await taskFull(me, id, t) };
  }
  if (d.action === 'land') return landing.run(me, ref, t, d); // {id, look | list: النوع | place}
  const from = ['link', 'pull'].includes(d.action) && d.from ? String(d.from) : ''; // سحب ملفات لينك متسلّم خلاص: المعتمد يقدر كمان
  const guard = x => { const no = from ? pullBlock(x, me.email, ai.isBoss(me)) : attachBlock(x, me.email); if (no) throw new HttpsError('failed-precondition', no); };
  guard(t);
  // التسجيل على المهمة جوه transaction: الحالة ممكن تتغير والرفع شغال
  const put = change => db.runTransaction(async tx => {
    const x = (await tx.get(ref)).data(); guard(x);
    let files; try { files = change(x.files || []); } catch (e) { throw new HttpsError('failed-precondition', e.message); }
    tx.update(ref, { ...(x.assignee === me.email && !x.done ? { ...gotPatch(x, new Date()), ...(x.startedAt ? {} : { startedAt: new Date() }) } : {}), files }); // أوقات المهمة بتاعة صاحبها هو
    return files;
  });
  const fid = randomUUID(), at = new Date().toISOString(), mine = { by: me.email, byName: me.name || me.email };
  const bad = m => { throw new HttpsError('failed-precondition', m); };
  if (d.action === 'link' || d.action === 'pull') {
    const old = from ? (t.files || []).find(f => f.id === from) || bad('اللينك ده اتشال من المهمة. حدّث الصفحة.') : null, url = cleanUrl(old ? old.url : d.url), no = urlBlock(url); if (no) bad(no);
    if (driveRef(url)) {
      const { rows, skip } = await linkFiles(url, old?.by || me.email, t.files || [], brandCall(t.brandId)).catch(e => bad(e.message));
      if (d.action === 'link') return { pull: rows.map(({ id: file, name, size }) => ({ file, name, size })), skip };
      const r = rows.find(x => x.id === d.file) || bad('الملف ده مابقاش في اللينك.');
      return pullOne(id, r, { brandId: t.brandId, from, last: d.last === true, put, slot: isSite(t) ? slotName(`${r.path}/${r.name}`) : '', who: old ? { by: old.by, byName: old.byName } : mine });
    }
    if (d.action === 'pull' || old) bad('اللينك ده مش لينك درايف.');
    return { files: await put(l => addFile(l, { id: fid, type: 'link', url, name: String(d.name || '').trim().slice(0, 80) || new URL(url).hostname.replace(/^www\./, ''), ...mine, at })) };
  }
  if (d.action === 'drop') {
    let gone = null;
    const files = await put(l => { gone = l.find(f => f.id === d.file) || null; if (gone && t.assignee !== me.email && gone.by !== me.email) throw new Error('تقدر تمسح اللي إنت رفعته بس.'); return l.filter(f => f !== gone); });
    const kept = gone?.redo && /^image\//.test(gone.type); // صورة اتطلب تعديلها: صاحبها مسحها قبل ما يبعت الجديد، بتفضل لـ«قبل وبعد» لحد الاعتماد
    if (kept) await ref.update({ past: FieldValue.arrayUnion(pastFile(gone, t)) });
    else if (gone) await dropTaskFiles(id, [gone]);
    return { files };
  }
  if (d.action !== 'part') throw new HttpsError('invalid-argument', 'طلب مش معروف.');
  const name = chat.cleanFileName(d.name), type = String(d.type || 'application/octet-stream').slice(0, 80), size = Number(d.size) || 0, i = Number(d.i), n = Number(d.n), up = String(d.up || '');
  const no = fileBlock({ name, type, size }) || ((t.files || []).length >= MAX_TASK_FILES ? `أقصى حاجة ${MAX_TASK_FILES} ملف على المهمة.` : null);
  if (no) throw new HttpsError('invalid-argument', no);
  const buf = Buffer.from(String(d.data || ''), 'base64');
  if (!/^[\w-]{8,40}$/.test(up) || n !== partsOf(size) || !Number.isInteger(i) || i < 0 || i >= n || buf.length !== (i < n - 1 ? PART : size - PART * (n - 1))) throw new HttpsError('invalid-argument', 'الرفع ماكملش صح. جرّب ترفع الملف تاني.');
  const part = k => getStorage().bucket(CHAT_BUCKET).file(`task/${id}/parts/${up}/${k}`);
  if (n > 1) await part(i).save(buf, { resumable: false });
  if (i < n - 1) return { ok: true };
  const { url, thumb } = await keepFile(id, fid, { name, type, n, up, buf, by: me.email, thumb: Buffer.from(String(d.thumb || ''), 'base64') });
  const px = v => Math.round(Math.min(Number(v) || 0, 30000));
  const f = { id: fid, name, type, size, url, ...(thumb ? { thumb } : {}), ...(px(d.w) > 0 && px(d.h) > 0 ? { w: px(d.w), h: px(d.h) } : {}), ...(SLOTS[d.slot] ? { slot: d.slot } : {}), ...mine, at };
  try { return { files: await put(l => addFile(l, f)) }; } catch (e) { await dropTaskFiles(id, [f]); throw e; }
}
// الملف كامل على Storage: buf لو حتة واحدة، وإلا الحتت بتتلزق. بيرجّع لينكه ولينك مصغّرته
async function keepFile(id, fid, { name, type, n, up, buf, by, thumb }) {
  const b = getStorage().bucket(CHAT_BUCKET), token = randomUUID(), main = b.file(`task/${id}/${fid}`), meta = nm => ({ contentDisposition: `inline; filename*=UTF-8''${encodeURIComponent(nm)}`, metadata: { firebaseStorageDownloadTokens: token, by } });
  const url = p => `https://firebasestorage.googleapis.com/v0/b/${CHAT_BUCKET}/o/${encodeURIComponent(p)}?alt=media&token=${token}`;
  if (n === 1) await main.save(buf, { resumable: false, contentType: type, metadata: meta(name) });
  else {
    const parts = Array.from({ length: n }, (_, k) => b.file(`task/${id}/parts/${up}/${k}`));
    main.metadata.contentType = type; // combine بياخد النوع من هنا
    try { await b.combine(parts, main); } catch (e) { console.warn('task combine', id, e.message); throw new HttpsError('failed-precondition', 'الرفع ماكملش صح. جرّب ترفع الملف تاني.'); }
    await main.setMetadata({ contentType: type, ...meta(name) });
    await Promise.all(parts.map(p => p.delete({ ignoreNotFound: true }).catch(() => {})));
  }
  const has = thumb?.length > 0 && thumb.length <= MAX_THUMB;
  if (has) await b.file(`task/${id}/${fid}.thumb`).save(thumb, { resumable: false, contentType: thumb[0] === 0x89 ? 'image/png' : 'image/jpeg', metadata: meta('thumb.jpg') });
  return { url: url(`task/${id}/${fid}`), thumb: has ? url(`task/${id}/${fid}.thumb`) : '' };
}
// ملف واحد من لينك الدرايف على المهمة (drive-pull.js). الأكبر من حد المنصة بيفضل على الدرايف وبيتعرض منه
async function pullOne(id, r, { brandId, from, last, put, slot, who }) {
  const fid = randomUUID(), name = chat.cleanFileName(r.name), n = partsOf(r.size), up = randomUUID(), at = new Date().toISOString();
  const base = { id: fid, name, src: r.id, ...(r.w ? { w: r.w, h: r.h } : {}), ...(slot ? { slot } : {}), ...who, at };
  if (r.big) return { files: await put(l => addPulled(l, { ...base, type: 'link', url: `https://drive.google.com/file/d/${r.id}/view` }, from, last)) };
  let one = null, kept;
  try {
    const thumb = await pullBytes(r, async (i, buf) => { if (n === 1) one = buf; else await getStorage().bucket(CHAT_BUCKET).file(`task/${id}/parts/${up}/${i}`).save(buf, { resumable: false }); }, brandCall(brandId));
    kept = await keepFile(id, fid, { name, type: r.type, n, up, buf: one, by: who.by, thumb });
  } catch (e) {
    await getStorage().bucket(CHAT_BUCKET).deleteFiles({ prefix: `task/${id}/parts/${up}/`, force: true }).catch(() => {});
    throw e instanceof HttpsError ? e : new HttpsError('failed-precondition', e.message);
  }
  const f = { ...base, type: r.type, size: r.size, url: kept.url, ...(kept.thumb ? { thumb: kept.thumb } : {}) };
  try { const files = await put(l => addPulled(l, f, from, last)); if (!files.some(x => x.id === fid)) await dropTaskFiles(id, [f]); return { files }; } catch (e) { await dropTaskFiles(id, [f]); throw e; }
}
const STUDIO_ACT = { addIdea: 'ضافها', decide: 'قرّر فيها', save: 'عدّل فيها', advance: 'سلّم مرحلتها', sendBack: 'رجّعها للتعديل', reschedule: 'غيّر ميعادها', planEdit: 'عدّلها في الخطة', planDecide: 'راجعها في الخطة', campAdd: 'ضافها للكامبين', campNote: 'كتب عليها ملاحظة', ideaNote: 'كتب عليها ملاحظة' };
// شغل صاحب المهمة في المنصة. كل واحد بيشوف منه الأقسام اللي ليه دور فيها بس، وصاحبه بيشوف شغله
async function taskWork(me, t) {
  const by = String(t.assignee || ''), { from } = workWindow(t); if (!by.includes('@') || !from) return [];
  const sees = (b, m) => by === me.email || ai.isBoss(me) || !!(b && modRole(me, b, m)), studio = t.brandId && sees(t.brandId, 'content') ? `${WS}/brands/${t.brandId}/m/studio` : null;
  const [ev, au] = await Promise.all([db.collection(`${WS}/events`).where('by', '==', by).select('type', 'brandId', 'text', 'at').get(), studio ? db.collection(`${studio}/audit`).where('by', '==', by).get() : { docs: [] }]);
  const pieces = au.docs.map(x => x.data()).filter(x => x.at >= from).flatMap(x => (x.ids || []).filter(i => i.startsWith('ideas__')).map(i => ({ type: 'content', brandId: t.brandId, id: i, at: x.at, text: STUDIO_ACT[x.action] || 'اشتغل عليها' })));
  const rows = workRows(t, [...ev.docs.map(x => x.data()), ...pieces], sees), cfgs = {};
  return Promise.all(rows.map(async r => {
    if (!r.code || !r.brandId) return r;
    try {
      if (r.module === 'content') { const v = (await db.doc(`${studio}/rows/${r.code}`).get()).data()?.v; return v ? studioRow({ ...r, code: '' }, v, COLS, STAGES) : { ...r, code: '', name: 'قطعة اتشالت من الاستوديو' }; }
      const P = `${WS}/brands/${r.brandId}/m/products`, cfg = await (cfgs[r.brandId] ||= journeyCfg(r.brandId));
      const doc = (await db.doc(`${P}/requests/${r.code}`).get()).data() || (await db.collection(`${P}/items`).where('sku', '==', r.code).limit(1).get()).docs[0]?.data();
      return withDoc(r, doc, { email: by, where: doc && (doc.journey || !doc.sku) ? J.whereIs(cfg, doc).label : '' });
    } catch (e) { console.warn('task work', r.code, e.message); return r; }
  }));
}
// الإلغاء للي نزّلها وقائد القسم ومدير النظام. المتابع اللي مالوش دور قيادي هنا بيوجّه ويعدّل بس
const canDrop = (me, t) => t.by === me.email || taskLead(me, { ...t, follow: null }).leads || ai.isBoss(me);
// شات المهمة = محادثة عادية (جروب) بكل خصائصها: منشن، رد، صور وملفات وصوت. بتتعمل أول ما حد يفتح الكارت.
// المستند: chats/g~t-<بصمة رقم المهمة> { task, members, viewers, closed, brandId }. الأعضاء = roomPeople، والمدير اللي فتحها من بره بيتضاف viewers (بيقرا ويكتب ومابيتنبّهش)
const roomId = id => 'g~t-' + createHash('sha1').update(id).digest('hex').slice(0, 24);
async function taskRoom(me, ref, t) {
  const cid = roomId(ref.id), cref = db.doc(`${WS}/chats/${cid}`), closed = talkBlock(t);
  let people = [];
  const old = t.talkN && !t.room ? (await ref.collection('talk').orderBy('at').limitToLast(100).get()).docs : []; // الكلام اللي اتكتب قبل كده
  await db.runTransaction(async tx => {
    const c = (await tx.get(cref)).data(), base = roomPeople(t), viewers = [...new Set([...(c?.viewers || []), ...(base.includes(me.email) ? [] : [me.email])])].filter(e => !base.includes(e)), members = people = roomPeople(t, viewers);
    if (c && c.closed === closed && c.name === t.title && same2(c.members, members) && same2(c.viewers || [], viewers)) return;
    const l = old.at(-1)?.data();
    tx.set(cref, { kind: 'group', task: ref.id, name: t.title, members, viewers, closed, ...(t.brandId ? { brandId: t.brandId } : {}), ...(c ? {} : { createdBy: 'system', at: new Date(), ...(l ? { lastAt: l.at, lastText: l.text.slice(0, 140), lastFrom: l.by, lastName: l.name } : {}) }) }, { merge: true });
    if (!c) { for (const x of old) { const d = x.data(); tx.set(cref.collection('messages').doc(x.id), { from: d.by, name: d.name, text: d.text, at: d.at }); } tx.update(ref, { room: cid }); }
  });
  return { chat: cid, closed, members: people };
}
const same2 = (a = [], b = []) => a.length === b.length && a.every(x => b.includes(x));
// الناس أو الحالة أو الاسم اتغيّروا: الغرفة بتتظبط (لو اتعملت). اللي اتشال من المهمة بيخرج منها إلا لو لسه يحقله يفتحها كمدير
async function syncRoom(id) {
  try {
    const t = (await db.doc(`${WS}/tasks/${id}`).get()).data(); if (!t?.room) return;
    const cref = db.doc(`${WS}/chats/${t.room}`), all = await allMembers(), team = all, base = roomPeople(t);
    await db.runTransaction(async tx => {
      const c = (await tx.get(cref)).data(); if (!c) return;
      const viewers = [...new Set([...(c.viewers || []), ...(c.members || [])])].filter(e => { const m = all.find(x => x.email === e); return m && !base.includes(e) && (ai.canJudgeTask(m, t.brandId, t.module) || ai.seesTask(m, t, team)); });
      tx.update(cref, { name: t.title, members: roomPeople(t, viewers), viewers, closed: talkBlock(t) });
    });
  } catch (e) { console.warn('task room', id, e.message); }
}
// القراية بس («شوف بعينه»: الحساب الحقيقي مش عضو في الغرفة)
async function taskTalk(ref, t) {
  const closed = talkBlock(t); if (!t.talkN) return { list: [], closed };
  const s = t.room ? await db.collection(`${WS}/chats/${t.room}/messages`).orderBy('at').limitToLast(100).get() : await ref.collection('talk').orderBy('at').limitToLast(100).get();
  return { list: s.docs.map(x => { const d = x.data(); return { id: x.id, by: d.by || d.from, name: d.name, text: d.deleted ? '🚫 رسالة اتمسحت' : d.text || (d.sticker ? '🎭 ستيكر' : d.poll ? '📊 ' + d.poll.q : d.file ? '📎 ' + d.file.name : ''), at: d.at.toDate().toISOString() }; }), closed };
}
// باقي الكارت: كلام المهمة وسجلها، والناس والأقسام اللي ينفع تتوجّه لها
async function taskFull(me, id, t) {
  const lead = taskLead(me, t), edit = !editBlock(t, me.email, lead), own = [t.assignee, t.by, t.follow].includes(me.email) || onTeam(t, me.email) || lead.boss, crew = !execBlock(t, me.email), tm = !teamBlock(t, me, lead), fol = !followBlock(t, me.email, lead.boss);
  const [members, brand] = edit || crew || fol || tm ? await Promise.all([allMembers(), t.brandId ? db.doc(`${WS}/brands/${t.brandId}`).get().then(d => d.data()) : null]) : [[], null];
  const who = members.find(m => m.email === t.assignee), on = m => brand?.modules?.[m]?.enabled;
  const room = await works.read(t.room);
  return { due: t.due || null, priority: t.priority || 'normal', steps: t.steps || [], ...(editsOf(room).length ? { edits: editsOf(room) } : {}), ...(t.wrap ? { wrap: t.wrap } : {}), ...(t.kids?.length ? { kids: t.kids } : {}), ...(t.assignNote ? { assignNote: t.assignNote } : {}), ...(t.reopens ? { reopens: t.reopens } : {}), ...(t.approvedAt ? { approvedBy: t.approvedBy || '', approvedByName: t.approvedByName || '' } : {}),
    // الطلب المحوّل والتصعيد تفاصيلهم فيها تواصل العميل: لصاحب المهمة واللي نزّلها ومدير النظام بس
    details: !own && ['handoff', 'escalation'].includes(t.ref?.kind) ? '' : t.details || '', ...(t.ref ? { ref: { kind: t.ref.kind || null, label: t.ref.label || '' } } : {}), log: logView(t),
    can: { edit, team: tm ? teamPeople(me, members, t) : [], cancel: edit && canDrop(me, t), exec: crew ? crewPeople(me, members, t).map(m => ({ email: m.email, name: m.name || m.email })) : [], follow: fol && !t.follow ? followFor(members, t)?.name || '' : '', unfollow: fol && !!t.follow, restore: !restoreBlock(t, me.email, lead), auto: autoTask(t), people: edit ? assignable(me, members, t).map(m => ({ email: m.email, name: m.name || m.email })) : [],
      mods: edit && !t.ref && brand && who ? ['', ...Object.keys(brand.modules || {}).filter(on)].filter(m => m === (t.module || '') || ai.canDirect(me, who, t.brandId, m || null)) : [] } };
}
// المتابع بيعرف إن المهمة بقت تحت متابعته
async function tellFollow(me, tasks) {
  for (const t of tasks) if (t.follow && t.follow !== me.email) await notifyUsers([t.follow], { type: 'task', key: 'taskfollow:' + t.id, title: `👁️ مهمة تتابعها لحد ما تخلص: ${t.title}`, body: [`المنفّذ ${t.assigneeName || t.assignee}، والشغل بيعدّي عليك الأول.`, t.due && `آخر ميعاد: ${t.due}`].filter(Boolean).join('\n'), link: '#/all/mytasks/task-' + t.id, brandId: t.brandId }, { email: me.email, name: me.name || '' }).catch(e => console.warn('task follow', e.message));
}
// بنود تعديل جديدة في شات المهمة: بتتسجل على الغرفة وبتنزل رسالة واحدة فيها. back = المهمة رجعت بيها (دورة جديدة)
async function askEdits(me, ref, t, list, back) {
  const { chat: cid } = await taskRoom(me, ref, t), { fresh } = await works.ask(cid, list, me, { back });
  await works.say(cid, me, '✏️ مطلوب تعديل:\n' + fresh.map(x => '• ' + x.text).join('\n'), { k: 'edits', ids: fresh.map(x => x.id) }, { edit: true, ping: talkTo(t, me.email) });
}
async function teamTaskRun(req) {
  const me = await aiCaller(req.auth);
  const { action } = req.data || {};
  // التودو المشترك (shared-todo.js): {op: 'create' | 'add' | 'tick' | 'due' | 'drop' | 'step' | 'people' | 'leave' | 'delete', id?, …}، و sharePeople = اللي ينفع تشارك معاهم
  if (action === 'sharePeople') return shareable(me, await allMembers()).map(m => ({ email: m.email, name: m.name || m.email }));
  if (action === 'share') {
    const op = req.data.op, id = String(req.data.id || '').replace(/\//g, ''), col = db.collection(`${WS}/sharedTodos`);
    if (op !== 'create' && !id) throw new HttpsError('invalid-argument', 'القايمة مش معروفة.');
    const ref = op === 'create' ? col.doc() : col.doc(id), people = ['create', 'people'].includes(op) ? shareable(me, await allMembers()) : [];
    const { doc, tell } = await db.runTransaction(async tx => {
      const old = (await tx.get(ref)).data() || null;
      let r; try { r = applyShare(old, me, req.data, people); } catch (e) { throw new HttpsError('failed-precondition', e.message); }
      r.doc ? tx.set(ref, r.doc) : tx.delete(ref);
      return r;
    });
    if (!doc) await clearNotices('share:' + ref.id).catch(() => {});
    if (tell?.to.length) await notifyUsers(tell.to, { type: 'task', key: 'share:' + ref.id, link: '#/all/todo', ...shareNotice(doc, tell, me) }).catch(e => console.warn('share notice', e.message));
    return { ok: true, id: ref.id, doc };
  }
  // «يتابعها مدير القسم»: مين هيتابع لو المهمة نزلت كده {to, brandId, module}
  if (action === 'followWho') return { name: ai.canUseAssistant(me) ? followFor(await allMembers(), { by: me.email, assignee: String(req.data?.to || '').toLowerCase(), brandId: String(req.data?.brandId || ''), module: String(req.data?.module || '') })?.name || '' : '' };
  // المهام اللي بيتابعها أو شغال فيها مع صاحبها وهي لسه ماخلصتش (لأي حد متابع، حتى لو مش قائد)
  if (action === 'following') return [...new Map((await Promise.all([db.collection(`${WS}/tasks`).where('follow', '==', me.email).limit(1000).get(), db.collection(`${WS}/tasks`).where('teamIds', 'array-contains', me.email).limit(1000).get()])).flatMap(s => s.docs).map(x => [x.id, { id: x.id, ...x.data() }])).values()].filter(t => !t.approvedAt && !t.cancelled)
    .map(t => ({ id: t.id, title: t.title, due: t.due || null, brandId: t.brandId || null, module: t.module || null, assignee: t.assignee, assigneeName: t.assigneeName || '', by: t.by, byName: t.byName || '', ...dueView(t), ...stageTimes(t), ...(t.done ? { done: true, note: t.note || null } : {}), ...filesView(t), ...(t.steps ? { steps: t.steps } : {}) }));
  // «👥 ضيف منفّذ» {id, to, note?, due?}: صاحبها بيبقى المتابع والمهمة بتبدأ عند المنفّذ. والمتابع يغيّره، أو {off: true} يرجّعها عليه
  if (action === 'exec') {
    const ref = db.doc(`${WS}/tasks/${String(req.data?.id || '').replace(/\//g, '')}`), members = await allMembers(), off = req.data?.off === true, from = { email: me.email, name: me.name || '' }, name = me.name || me.email;
    const { t, up, who } = await db.runTransaction(async tx => {
      const t = (await tx.get(ref)).data(), no = execBlock(t, me.email) || (off && t.assignee === me.email ? 'المهمة عليك أصلًا.' : null);
      if (no) throw new HttpsError('failed-precondition', no);
      const who = off ? from : crewPeople(me, members, t).find(m => m.email === String(req.data?.to || '').toLowerCase());
      if (!who) throw new HttpsError('permission-denied', 'مش هينفع تضيف الشخص ده: لازم يكون له دور في نفس القسم، وإنت بتقود شغل في البراند.');
      if (t.parentId && !off && (await tx.get(db.doc(`${WS}/tasks/${t.parentId}`))).data()?.assignee === who.email) throw new HttpsError('failed-precondition', `المهمة دي متوزّعة من مهمة على ${who.name || who.email} نفسه. فك الربط الأول.`);
      let up; try { up = { ...assignPatch(t, who, { note: req.data?.note, due: req.data?.due, today: riyadhDay(), by: me }), ...(off ? { assignNote: null } : {}), ...crewReset(t, who.email), ...(off ? {} : execFollow(t, me)) }; } catch (e) { throw new HttpsError('failed-precondition', e.message); }
      tx.update(ref, up); return { t, up, who };
    });
    const now = { id: ref.id, ...t, ...up };
    try {
      await Promise.all(['task:', 'taskdue:', 'taskoverdue:', 'taskask:'].map(k => clearNotices(k + ref.id).catch(() => {})));
      await syncTodoCard(ref.id, t.talk);
      if (!off) {
        await notifyUsers([who.email], { type: 'task', key: 'task:' + ref.id, title: `👥 ${name} ضافك تنفّذ مهمة: ${t.title}`, body: [now.assignNote.text, t.details, now.due && `آخر ميعاد: ${now.due}`, now.follow ? `${now.followName} بيتابعها معاك وبيعتمد الأول.` : ''].filter(Boolean).join('\n'), long: true, link: '#/all/mytasks/task-' + ref.id, brandId: t.brandId }, from);
        await postReminder(who.email, now, `👥 مهمة جديدة عليك من ${name}${now.assignNote.text ? '\n💬 ' + now.assignNote.text : ''}`, { push: false, from });
      }
      if (t.assignee !== me.email) await notifyUsers([t.assignee], { type: 'task', key: 'taskmoved:' + ref.id, title: `↪️ المهمة دي بقت مع ${now.assigneeName}: ${t.title}`, body: 'مش مطلوب منك حاجة فيها تاني.', link: '#/all/mytasks', brandId: t.brandId }, from);
    } catch (e) { console.warn('task exec notice', e.message); }
    return { ok: true };
  }
  // أكتر من شخص على المهمة: {id, to: [القايمة كلها بعد التعديل], note?}. كل واحد يرفع ويتكلم في الشات، وصاحبها اللي بيبعت للاعتماد
  if (action === 'team') {
    const ref = db.doc(`${WS}/tasks/${String(req.data?.id || '').replace(/\//g, '')}`), members = await allMembers(), from = { email: me.email, name: me.name || '' }, note = String(req.data?.note || '').trim().slice(0, 500);
    const r = await db.runTransaction(async tx => {
      const t = (await tx.get(ref)).data(), no = teamBlock(t, me, t ? taskLead(me, t) : {});
      if (no) throw new HttpsError('failed-precondition', no);
      let p; try { p = teamPatch(t, req.data?.to, teamPeople(me, members, t)); } catch (e) { throw new HttpsError('failed-precondition', e.message); }
      tx.update(ref, { ...p.up, teamNote: p.added.length && note ? note : null }); return { t, ...p };
    });
    const { t, added, gone } = r, link = '#/all/mytasks/task-' + encodeURIComponent(ref.id);
    try {
      if (added.length) await notifyUsers(added.map(p => p.email), { type: 'task', key: 'taskteam:' + ref.id, title: `👥 ${me.name || me.email} ضافك على مهمة: ${t.title}`, body: [note, `مع ${t.assigneeName || t.assignee}.`, t.details, t.due && `آخر ميعاد: ${t.due}`].filter(Boolean).join('\n'), long: true, link, brandId: t.brandId }, from);
      for (const p of added) await postReminder(p.email, { id: ref.id, ...t }, `👥 اتضفت على مهمة مع ${t.assigneeName || t.assignee}${note ? '\n💬 ' + note : ''}`, { push: false, from }).catch(e => console.warn('team card', e.message));
      if (gone.length) { await clearNotices('taskteam:' + ref.id, { to: gone.map(p => p.email) }).catch(() => {}); await notifyUsers(gone.map(p => p.email), { type: 'task', key: 'taskmoved:' + ref.id, title: `مش مطلوب منك حاجة تاني في: ${t.title}`, body: `${me.name || me.email} شالك من المهمة.`, link: '#/all/mytasks', brandId: t.brandId }, from); }
      if (added.length && t.assignee !== me.email) await notifyUsers([t.assignee], { type: 'task', key: 'tasktalk:' + ref.id, title: `👥 معاك في المهمة ${added.map(p => p.name).join('، ')}: ${t.title}`, body: 'كل واحد يرفع شغله ويعلّم إنه خلص، وإنت اللي تبعت للاعتماد.', link, brandId: t.brandId }, from);
    } catch (e) { console.warn('task team notice', e.message); }
    return { ok: true, team: r.up.team };
  }
  // «خلصت الجزء بتاعي» {id, on}. لما الكل يخلص صاحبها بيعرف إن الدور عليه يبعت
  if (action === 'part') {
    const ref = db.doc(`${WS}/tasks/${String(req.data?.id || '').replace(/\//g, '')}`), on = req.data?.on !== false;
    const t = await db.runTransaction(async tx => { const t = (await tx.get(ref)).data() || {}; let up; try { up = partPatch(t, me.email, on); } catch (e) { throw new HttpsError('failed-precondition', e.message); } tx.update(ref, up); return { ...t, ...up }; });
    const left = teamLeft(t).length;
    if (on) await notifyUsers([t.assignee], { type: 'task', key: 'taskpart:' + ref.id, title: left ? `✓ ${me.name || me.email} خلّص الجزء بتاعه: ${t.title}` : `✅ كل اللي معاك خلصوا، راجع وابعت: ${t.title}`, body: '', link: '#/all/mytasks/task-' + encodeURIComponent(ref.id), brandId: t.brandId }, { email: me.email, name: me.name || '' }).catch(e => console.warn('task part', e.message));
    else await clearNotices('taskpart:' + ref.id).catch(() => {});
    return { ok: true, left };
  }
  // المتابعة بعد ما نزلت {id, on}
  if (action === 'follow') {
    const ref = db.doc(`${WS}/tasks/${String(req.data?.id || '').replace(/\//g, '')}`), members = await allMembers();
    const { t, who } = await db.runTransaction(async tx => {
      const t = (await tx.get(ref)).data(), no = followBlock(t, me.email, ai.isBoss(me)), who = !no && req.data?.on !== false ? followFor(members, t) : null;
      if (no || (req.data?.on !== false && !who)) throw new HttpsError('failed-precondition', no || 'مفيش مدير غيرك يتابعها في القسم ده.');
      tx.update(ref, { follow: who?.email || null, followName: who?.name || null, followOkAt: null, followOkBy: null, followOkName: null });
      return { t, who };
    });
    await tellFollow(me, [{ ...t, id: ref.id, follow: who?.email }]);
    if (!who && t.follow) await clearNotices('taskfollow:' + ref.id).catch(() => {});
    return { ok: true };
  }
  if (action === 'create') {
    const [members, brands] = await Promise.all([allMembers(), allBrands()]), parentId = String(req.data?.parentId || '').replace(/\//g, '');
    let p; try { p = await prepareAction(me, 'assign_tasks', req.data, members, brands); } catch (e) { throw new HttpsError('permission-denied', e.message); }
    if (!parentId) return executeAction(me, 'assign_tasks', p);
    // موزّعة من مهمة عليه: بنتأكد إن الربط ينفع قبل ما تنزل
    const top = (await db.doc(`${WS}/tasks/${parentId}`).get()).data();
    if (!canHoldKids(top, me.email)) throw new HttpsError('failed-precondition', 'المهمة الأصلية مش عليك أو اتقفلت. شيل الربط ونزّلها عادي.');
    if (p.tasks.some(t => t.assignee === me.email)) throw new HttpsError('failed-precondition', 'المربوطة لازم تبقى على حد تاني.');
    if ((top.kids || []).length + p.tasks.length > MAX_KIDS) throw new HttpsError('failed-precondition', `أقصى حاجة ${MAX_KIDS} مهمة مربوطة.`);
    const r = await executeAction(me, 'assign_tasks', p);
    try { for (const id of r.ids) await linkKid(me, parentId, id); } catch (e) { console.warn('link new', e.message); return { ...r, done: `${r.done} بس الربط بالأصلية ماكملش، اربطها من المهمة نفسها.` }; }
    return { ...r, done: `${r.done} ومربوطة بمهمتك.` };
  }
  // ربط مهمة وزّعتها بمهمة عليك، أو فكّها: {id: الأصلية، kid، off?}
  if (action === 'link') {
    const id = String(req.data?.id || '').replace(/\//g, ''), kid = String(req.data?.kid || '').replace(/\//g, '');
    if (!id || !kid) throw new HttpsError('invalid-argument', 'اختار المهمة.');
    return { ok: true, kids: await linkKid(me, id, kid, req.data?.off === true) };
  }
  // «▶️ شغال عليها» أو وقّفها (on: false)
  if (action === 'start') {
    const ref = db.doc(`${WS}/tasks/${String(req.data?.id || '').replace(/\//g, '')}`), t = (await ref.get()).data();
    if (!canStart(t, me.email)) throw new HttpsError('failed-precondition', 'المهمة مش عليك أو اتقفلت.');
    await ref.update(req.data?.on === false ? { startedAt: null } : { ...gotPatch(t, new Date()), startedAt: new Date() });
    return { ok: true };
  }
  if (action === 'done') {
    const ref = db.doc(`${WS}/tasks/${String(req.data?.id || '').replace(/\//g, '')}`), t = (await ref.get()).data();
    if (!t || t.assignee !== me.email) throw new HttpsError('not-found', 'المهمة مش موجودة.');
    if (t.done) return { ok: true };
    const hand = t.ref?.kind === 'handoff';
    if (hand && ADDRESS_KINDS.includes(t.ref.what)) { // «تم» على العنوان: نتأكد من سلة الأول عشان الطلب مايرجعش للإصدار بنفس المشكلة
      const so = await sallaOrderByRef(db, WS, t.brandId, t.ref.order).catch(e => { console.warn('handoff check', e.message); return null; });
      const bad = so?.issuable ? addressProblem(so.order, so.shipments) : null;
      if (bad) throw new HttpsError('failed-precondition', bad + '، وبعدين دوس «تم» تاني.');
    }
    // طلب عمله الفريق بتحويل بنكي: لازم يختار، عشان «خلصت» من شاشة تانية ماتتحسبش تأكيد إن الفلوس وصلت
    const decision = hand && t.ref.what === 'teamTransfer' ? String(req.data?.decision || '') : null;
    if (decision !== null && !DECISIONS.includes(decision)) throw new HttpsError('failed-precondition', 'افتح المهمة من «مهامي» واختار: متأكد من التحويل، أو محتاج تأكيد المالك. لو الاختيارين مش ظاهرين حدّث الصفحة.');
    // فيه شغل مرفوع على الكارت: بيروح للاعتماد، والقديم اللي اتطلب بداله بيتمسح
    const sent = t.files?.length ? submitFiles(t.files) : null, reviewers = t.follow ? [t.follow] : sent ? reviewersOf(await allMembers(), t) : [], first = t.follow || t.by; // فيه متابع: الشغل بيروحله هو الأول
    await ref.update({ ...gotPatch(t, new Date()), done: true, doneAt: new Date(), dueAsk: null, note: String(req.data?.note || '').slice(0, 500) || null, ...(sent ? { files: sent.files } : {}), ...(sent || t.follow ? { reviewers, followOkAt: null, followOkBy: null, followOkName: null } : {}), ...(decision ? { 'handoff.decision': decision } : {}) });
    // القديم: الصور أصلها بيفضل لحد الاعتماد عشان «قبل وبعد»، والباقي بيتمسح وبتفضل مصغّرته
    const past = sent ? sent.gone.filter(f => /^image\//.test(f.type)) : [], was = sent ? [...(t.past || []).filter(f => f.n === (t.reworks || 0)), ...sent.gone] : [];
    if (past.length) await ref.update({ past: FieldValue.arrayUnion(...past.map(f => pastFile(f, t))) });
    if (sent) { await dropTaskFiles(ref.id, sent.gone.filter(f => !past.includes(f)), false, true); await dropTaskFiles(ref.id, [], true); }
    if (sent && (t.reworks || t.room)) await soft('task version', (async () => {
      const { chat: cid } = await taskRoom(me, ref, { ...t, done: true }), n = (t.reworks || 0) + 1, fresh = sent.files.filter(f => f.fresh), left = editsLeft(editsOf(await works.read(cid)));
      await works.say(cid, me, verText(n), { ...verWork(n, fresh.length ? fresh : sent.files, was), ...(left ? { left } : {}) }, { ping: talkTo({ ...t, done: true }, me.email) });
    })());
    await handMark(t, 'published');
    await Promise.all(['taskdue:', 'taskoverdue:', 'taskask:'].map(k => clearNotices(k + ref.id).catch(() => {})));
    await clearNotices('task:' + ref.id);
    // كارت «✅ خلّصت» في الخاص مع اللي نزّلها: يشوف الصور/الملاحظة ويعتمد أو يرجّعها للتعديل من الشات
    // (المهمة اللي في كارت «تودو»: الكارت نفسه بيتعلّم، فمفيش رسالة لكل بند)
    if (!hand && !t.talk && first && first !== 'system') await postTaskTalk(me, first, { id: ref.id, ...t, ...(sent ? { files: sent.files } : {}), done: true, approvedAt: null }, chat.taskTalkText('done', { note: req.data?.note, files: sent?.files.length || 0 }), { push: false }).catch(e => console.warn('done talk', e.message));
    const tell = [...new Set([first, ...reviewers, ...(hand ? t.watchers || [] : [])])].filter(e => e && e !== me.email);
    if (tell.length) await notifyUsers(tell, { type: 'task', key: 'taskdone:' + ref.id, title: decision === 'owner' ? `🏦 محتاج تأكيد المالك على التحويل: ${t.ref.label} (${me.name || me.email})` : decision === 'sure' ? `✓ التحويل متأكد منه: ${t.ref.label} (${me.name || me.email})` : hand ? `✓ رجع لقايمة الإصدار: ${t.ref.label || 'طلب #' + t.ref.order} (${me.name || me.email})` : sent ? `📤 ${me.name || me.email} بعت شغل للاعتماد: ${t.title}` : `✓ ${me.name || me.email} خلّص: ${t.title}`, body: String(req.data?.note || ''), link: hand ? `#/${t.brandId}/fulfillment` : '#/all/mytasks', brandId: t.brandId }, { email: me.email, name: me.name || '' });
    return { ok: true };
  }
  // تعديل خصائصها: {id, title?, details?, priority?, due?, module?} | توجيهها لحد تاني: {id, to, note?, due?} | إلغاؤها {id} وترجيعها {id, off: true}
  if (['edit', 'assign', 'cancel'].includes(action)) {
    const ref = db.doc(`${WS}/tasks/${String(req.data?.id || '').replace(/\//g, '')}`), first = (await ref.get()).data(), lead = taskLead(me, first), off = action === 'cancel' && req.data?.off === true;
    const members = action === 'cancel' ? [] : await allMembers(), from = { email: me.email, name: me.name || '' }, name = me.name || me.email;
    const who = action === 'assign' ? assignable(me, members, first || {}).find(m => m.email === String(req.data?.to || '').toLowerCase()) : null, owner = members.find(m => m.email === first?.assignee);
    const mods = action === 'edit' && req.data?.module != null && owner && (!req.data.module || (await db.doc(`${WS}/brands/${first.brandId}`).get()).data()?.modules?.[req.data.module]?.enabled) && ai.canDirect(me, owner, first.brandId, req.data.module || null) ? [String(req.data.module)] : [];
    const { t, up } = await db.runTransaction(async tx => {
      const t = (await tx.get(ref)).data(), no = off ? restoreBlock(t, me.email, lead) : editBlock(t, me.email, lead);
      if (!no && action === 'cancel' && !canDrop(me, t)) throw new HttpsError('permission-denied', 'الإلغاء للي نزّل المهمة أو مدير القسم.');
      if (no || t.assignee !== first.assignee) throw new HttpsError('failed-precondition', no || 'المهمة لسه متوجّهة لحد تاني. افتحها من جديد.');
      if (action === 'assign' && !who) throw new HttpsError('permission-denied', 'مش هينفع توجّهها للشخص ده: لازم يكون له دور في نفس القسم، ومن صلاحيتك توجّهه.');
      if (who && t.parentId && (await tx.get(db.doc(`${WS}/tasks/${t.parentId}`))).data()?.assignee === who.email) throw new HttpsError('failed-precondition', `المهمة دي متوزّعة من مهمة على ${who.name || who.email} نفسه. فك الربط الأول.`);
      let up; try { up = action === 'edit' ? editPatch(t, req.data, { mods, today: riyadhDay() }) : action === 'assign' ? { ...assignPatch(t, who, { note: req.data?.note, due: req.data?.due, today: riyadhDay(), by: me }), ...crewReset(t, who.email) } : off ? restorePatch() : cancelPatch(); } catch (e) { throw new HttpsError('failed-precondition', e.message); }
      tx.update(ref, up); return { t, up };
    });
    const now = { id: ref.id, ...t, ...up }, tell = (to, title, body = '', key = 'task:') => { const l = [...new Set(to)].filter(e => String(e || '').includes('@') && e !== me.email); return l.length ? notifyUsers(l, { type: 'task', key: key + ref.id, title, body, long: true, link: l.includes(now.assignee) ? '#/all/mytasks' : '#/all/tasks', brandId: t.brandId }, from) : null; };
    const wipe = l => Promise.all(l.map(k => clearNotices(k + ref.id).catch(() => {})));
    try {
      if (action === 'edit') {
        if (up.due) await wipe(['taskask:', 'taskdue:', 'taskoverdue:']);
        if (up.due && t.follow === me.email && t.by !== me.email) await tell([t.by], `📅 ${name} غيّر ميعاد مهمة نزّلتها لـ ${up.due}: ${t.title}`, '', 'taskmoved:');
        await tell([t.assignee, ...(t.team || []).map(p => p.email)], `✏️ ${name} عدّل المهمة: ${now.title}`, [up.title && `كان اسمها: ${t.title}`, up.details != null && (up.details || 'التفاصيل اتشالت.'), up.due && `الميعاد الجديد ${up.due}`, up.priority && (up.priority === 'high' ? 'بقت 🔥 مهمة' : up.priority === 'low' ? 'بقت على مهلها' : 'بقت عادية')].filter(Boolean).join('\n'));
      } else {
        await wipe(['task:', 'taskdue:', 'taskoverdue:', 'taskask:']);
        if (action === 'assign') {
          await syncTodoCard(ref.id, t.talk);
          await tell([who.email], `↪️ ${name} وجّهلك مهمة: ${t.title}`, [now.assignNote.text, t.details, now.due && `آخر ميعاد: ${now.due}`].filter(Boolean).join('\n'));
          await tell([t.assignee], `↪️ المهمة دي اتوجّهت لـ ${now.assigneeName}: ${t.title}`, 'مش مطلوب منك حاجة فيها تاني.', 'taskmoved:');
          if (t.by !== t.assignee && t.by !== who.email) await tell([t.by], `↪️ ${name} وجّه مهمة نزّلتها لـ ${now.assigneeName}: ${t.title}`, now.assignNote.text, 'taskmoved:');
          if (who.email !== me.email) await postReminder(who.email, now, `↪️ مهمة اتوجّهتلك من ${name}${now.assignNote.text ? '\n💬 ' + now.assignNote.text : ''}`, { push: false, from });
        } else await tell([t.assignee, t.by, t.follow, ...(t.team || []).map(p => p.email)], off ? `↩️ المهمة رجعت تاني: ${t.title}` : `🚫 المهمة اتلغت: ${t.title}`, off ? '' : 'مش مطلوب منك حاجة فيها.', off ? 'task:' : 'taskmoved:');
      }
    } catch (e) { console.warn('task edit notice', e.message); }
    return { ok: true };
  }
  // المهام الفرعية: تعليم (صاحبها بس)، وإضافة add وشيل drop (صاحبها أو اللي نزّلها أو اللي يحقله يعدّلها)
  if (action === 'step') {
    const ref = db.doc(`${WS}/tasks/${String(req.data?.id || '').replace(/\//g, '')}`);
    return db.runTransaction(async tx => {
      const t = (await tx.get(ref)).data();
      let steps; try { steps = req.data?.add != null ? ai.addStep(ai.asBy(t, me.email, !editBlock(t, me.email, taskLead(me, t))), me.email, req.data.add) : req.data?.drop === true ? ai.dropStep(ai.asBy(t, me.email, !editBlock(t, me.email, taskLead(me, t))), me.email, String(req.data?.step || '')) : ai.markStep(t, me.email, String(req.data?.step || ''), req.data?.done === true); } catch (e) { throw new HttpsError('failed-precondition', e.message); }
      tx.update(ref, { steps, ...(t.assignee === me.email ? { ...gotPatch(t, new Date()), ...(req.data?.done === true ? { stepAt: new Date() } : {}) } : {}) });
      return { ok: true, steps };
    });
  }
  // «↩️ رجّعها مفتوحة»: علّمها «خلصت» بالغلط. بترجع في مهامه، واللي نزّلها بيتبلّغ
  if (action === 'reopen') {
    const ref = db.doc(`${WS}/tasks/${String(req.data?.id || '').replace(/\//g, '')}`), t = (await ref.get()).data();
    const no = chat.reopenBlock(t, me.email);
    if (no) throw new HttpsError('failed-precondition', no);
    const hand = t.ref?.kind === 'handoff';
    if (hand) { // الطلب ممكن يكون اتصدر أو اتحوّل تاني بعد «تم»
      if ((await brandHandoffs(t.brandId)).some(x => !x.done && sameOrder(x, t.ref.channel, t.ref.order))) throw new HttpsError('failed-precondition', 'الطلب ده اتحوّل لخدمة العملاء تاني في مهمة جديدة.');
      const so = t.ref.channel ? null : await sallaOrderByRef(db, WS, t.brandId, t.ref.order).catch(e => { console.warn('reopen check', e.message); return null; });
      if (so && !so.issuable) throw new HttpsError('failed-precondition', 'الطلب خرج من قايمة الإصدار (اتصدر أو اتلغى)، فالمهمة مش محتاجة تتفتح.');
    }
    if (t.ref?.kind === 'escalation') { // لو القفل اتبعت للمساعد خلاص، المحادثة نفسها اتقفلت
      const e = (await db.doc(`${csBase(t.brandId)}/escalations/${String(t.ref.id || '').replace(/\//g, '')}`).get()).data();
      if (e && (e.resolveQueued || e.status === 'resolved')) throw new HttpsError('failed-precondition', 'التصعيد ده اتقفل خلاص. لو العميل لسه محتاج حاجة كلّمه على طول.');
    }
    await ref.update({ done: false, doneAt: null, approvedAt: null, note: null, followOkAt: null, followOkBy: null, followOkName: null, reopenedAt: new Date(), reopens: (t.reopens || 0) + 1, ...(t.handoff?.decision ? { 'handoff.decision': null } : {}) });
    await handMark(t, 'open');
    await clearNotices('taskdone:' + ref.id);
    const first = t.follow || t.by;
    if (!hand && !t.talk && first && first !== 'system') await postTaskTalk(me, first, { id: ref.id, ...t, done: false, approvedAt: null }, chat.taskTalkText('reopen'), { push: false }).catch(e => console.warn('reopen talk', e.message));
    const tell = [...new Set([first, ...(t.followOkAt ? [t.by] : []), ...(hand ? t.watchers || [] : [])])].filter(e => e && e !== 'system' && e !== me.email);
    if (tell.length) await notifyUsers(tell, { type: 'task', key: 'taskdone:' + ref.id, title: hand ? `↩️ رجع لخدمة العملاء: ${t.ref.label || 'طلب #' + t.ref.order} (${me.name || me.email})` : `↩️ ${me.name || me.email} رجّعها مفتوحة: ${t.title}`, body: 'كانت اتعلّمت «خلصت» بالغلط، ولسه شغال عليها.', link: hand ? `#/${t.brandId}/fulfillment` : '#/all/tasks', brandId: t.brandId }, { email: me.email, name: me.name || '' });
    return { ok: true, state: 'open' };
  }
  // «↩️ رجّعها للاعتماد»: الشغل بيرجع مستني مراجعة، والشات بيتفتح تاني (ROOM_SYNC)
  if (action === 'unapprove') {
    const ref = db.doc(`${WS}/tasks/${String(req.data?.id || '').replace(/\//g, '')}`), t = (await ref.get()).data();
    const no = chat.unapproveBlock(t, me.email, ai.isBoss(me));
    if (no) throw new HttpsError('failed-precondition', no);
    if (!t.approvedAt) { // المتابع بيتراجع قبل ما اللي نزّلها يعتمد
      await ref.update({ followOkAt: null, followOkBy: null, followOkName: null, reviewers: [t.follow] });
      await clearNotices('taskdone:' + ref.id).catch(() => {});
      await postTaskTalk(me, t.by, { id: ref.id, ...t }, '↩️ رجعت في اعتمادي، ولسه براجع الشغل ده.', { push: false }).catch(e => console.warn('unfollow talk', e.message));
      return { ok: true, state: 'done' };
    }
    await landing.undo(ref, t); // الأول: لو ماترجعش من مكانه الاعتماد بيفضل
    await ref.update({ approvedAt: null, approvedBy: null, approvedByName: null, wrap: null });
    if (!t.talk) await postTaskTalk(me, t.assignee, { id: ref.id, ...t, approvedAt: null }, chat.taskTalkText('unapprove'));
    const tell = [...new Set([t.approvedBy, t.follow, t.by])].filter(e => String(e || '').includes('@') && e !== me.email && e !== t.assignee);
    if (tell.length) await notifyUsers(tell, { type: 'task', key: 'taskdone:' + ref.id, title: `↩️ ${me.name || me.email} رجّعها للاعتماد: ${t.title}`, body: '', link: '#/all/mytasks/task-' + ref.id, brandId: t.brandId }, { email: me.email, name: me.name || '' }).catch(e => console.warn('unapprove note', e.message));
    return { ok: true, state: 'done' };
  }
  // «استلمت»: صاحب الملاحظة بيأكّد إنه شافها، واللي كتبها بيشوف ده عنده
  // view + ids: المهام ظهرت على شاشته («شافها»)، من غير ما يدوس حاجة
  if (action === 'seen' && req.data?.view === true) {
    const ids = [...new Set((Array.isArray(req.data.ids) ? req.data.ids : []).map(String))].filter(isTaskId).slice(0, 50);
    if (!ids.length) return { ok: true };
    const docs = (await db.getAll(...ids.map(i => db.doc(`${WS}/tasks/${i}`)))).filter(d => d.exists && d.data().assignee === me.email && !d.data().done && !d.data().viewedAt);
    if (docs.length) { const b = db.batch(); docs.forEach(d => b.update(d.ref, gotPatch(d.data(), new Date(), true))); await b.commit(); }
    const cards = new Map(docs.filter(d => d.data().talk?.msg).map(d => [d.data().talk.msg, d.id])); // كذا بند في نفس الكارت = تحديث واحد
    await Promise.all([...[...cards.values()].map(syncTodoCard), ...docs.filter(d => d.data().parentId).map(d => syncParent(d.id))]);
    return { ok: true };
  }
  if (action === 'seen') {
    const ref = db.doc(`${WS}/tasks/${String(req.data?.id || '').replace(/\//g, '')}`), t = (await ref.get()).data();
    if (!t || t.assignee !== me.email) throw new HttpsError('not-found', 'المهمة مش موجودة.');
    const up = gotPatch(t, new Date()); if (up) await ref.update(up);
    return { ok: true };
  }
  // ملاحظات شغل معيّن في قسم (منتج، قطعة محتوى…)
  if (action === 'ref') {
    const r = ai.taskRef({ id: req.data?.id }, String(req.data?.brandId || ''), String(req.data?.module || ''));
    if (!r) throw new HttpsError('invalid-argument', 'الشغل مش معروف.');
    const s = await db.collection(`${WS}/tasks`).where('ref.key', '==', r.key).limit(100).get();
    const iso = v => v?.toDate?.().toISOString() || null;
    return ai.notesFor(me, req.data.brandId, req.data.module, s.docs.map(d => ({ id: d.id, ...d.data() })))
      .map(t => ({ id: t.id, title: t.title, details: t.details || '', assignee: t.assignee, assigneeName: t.assigneeName || '', by: t.by, byName: t.byName || '', done: !!t.done, note: t.note || null, approved: !!t.approvedAt, cancelled: !!t.cancelled, at: iso(t.at), seenAt: iso(t.seenAt), viewedAt: iso(t.viewedAt), doneAt: iso(t.doneAt) }))
      .sort((a, b) => String(b.at).localeCompare(String(a.at)));
  }
  if (action === 'people') {
    if (!ai.canUseAssistant(me)) return [];
    return ai.visibleTeam(me, await allMembers()).map(t => ({ email: t.email, name: t.name || '', isOwner: !!t.isOwner, isAdmin: !!t.isAdmin, brands: ai.isBoss(me) ? (t.brands || {}) : Object.fromEntries(Object.entries(t.brands || {}).filter(([b]) => me.brands?.[b])) }));
  }
  // «⏰ فكّره»: اللي نزّل المهمة (أو المدير/مدير البراند/مدير القسم) يفكّر صاحبها في شاته، مرة كل ساعة بالكتير
  if (action === 'remind') {
    const ref = db.doc(`${WS}/tasks/${String(req.data?.id || '').replace(/\//g, '')}`), t = (await ref.get()).data();
    if (!t || t.done || t.cancelled) throw new HttpsError('not-found', 'المهمة مش موجودة أو خلصت.');
    if (t.by !== me.email && !ai.seesTask(me, t, await followTeam(me))) throw new HttpsError('permission-denied', 'تقدر تفكّر بالمهام اللي نزّلتها أو اللي في فريقك بس.');
    const last = t.nudgedAt?.toMillis?.() || 0;
    if (Date.now() - last < 3600000) throw new HttpsError('resource-exhausted', 'لسه مفكّره من أقل من ساعة.');
    await postReminder(t.assignee, { id: ref.id, ...t }, chat.reminderText('nudge', t, { from: me.name || me.email }), { from: { email: me.email, name: me.name || me.email } });
    await ref.update({ nudgedAt: new Date(), nudgedBy: me.email });
    return { ok: true };
  }
  // «📅 محتاج وقت»: صاحب المهمة بيطلب ميعاد جديد بسبب، واللي نزّلها (أو قائد فريقها) يوافق أو يرفض. الميعاد مابيتغيّرش غير بموافقة
  if (action === 'askDue') {
    const ref = db.doc(`${WS}/tasks/${String(req.data?.id || '').replace(/\//g, '')}`), t = (await ref.get()).data();
    let up; try { up = askDue(t, me.email, req.data, riyadhDay()); } catch (e) { throw new HttpsError('failed-precondition', e.message); }
    await ref.update({ ...gotPatch(t, new Date()), ...up });
    const to = t.follow || String(t.by || '').includes('@') ? [...new Set([t.follow, t.by])].filter(e => String(e || '').includes('@') && e !== me.email) : chat.escalationTargets(await allMembers(), t);
    await notifyUsers(to, { type: 'task', key: 'taskask:' + ref.id, title: `📅 ${me.name || me.email} محتاج وقت لحد ${up.dueAsk.due}: ${t.title}`, body: `${up.dueAsk.why}${t.due ? `\nالميعاد الحالي ${t.due}.` : ''}`, long: true, link: '#/all/tasks', brandId: t.brandId }, { email: me.email, name: me.name || '' });
    return { ok: true, dueAsk: up.dueAsk };
  }
  // تغيير الميعاد أو الرد على طلب الوقت: setDue {due} (نفس الميعاد المطلوب = موافقة) | refuseDue {note?}
  if (action === 'setDue' || action === 'refuseDue') {
    const ref = db.doc(`${WS}/tasks/${String(req.data?.id || '').replace(/\//g, '')}`), t = (await ref.get()).data();
    if (!canSetDue(t, me.email, taskLead(me, t))) throw new HttpsError('permission-denied', 'الميعاد بيغيّره اللي نزّل المهمة أو مدير فريقها، والمهام اللي ميعادها ثابت مابيتغيّرش من هنا.');
    const set = action === 'setDue', note = String(req.data?.note || '').trim().slice(0, 300);
    if (!set && !t.dueAsk) throw new HttpsError('failed-precondition', 'مفيش طلب وقت مفتوح على المهمة دي.');
    let up; try { up = set ? moveDue(t, req.data?.due, riyadhDay()) : { dueAsk: null }; } catch (e) { throw new HttpsError('failed-precondition', e.message); }
    await ref.update(up);
    await Promise.all(['taskask:', ...(set ? ['taskdue:', 'taskoverdue:'] : [])].map(k => clearNotices(k + ref.id).catch(() => {})));
    if (t.assignee !== me.email) await notifyUsers([t.assignee], { type: 'task', key: 'task:' + ref.id, title: set ? `📅 ميعاد جديد لحد ${up.due}: ${t.title}` : `📅 الميعاد زي ما هو (${t.due}): ${t.title}`, body: note || (set ? `من ${me.name || me.email}.` : `${me.name || me.email} شاف طلبك وثبّت الميعاد.`), link: '#/all/mytasks/task-' + ref.id, brandId: t.brandId }, { email: me.email, name: me.name || '' });
    if (set && t.follow === me.email && t.by !== me.email && String(t.by || '').includes('@')) await notifyUsers([t.by], { type: 'task', key: 'taskmoved:' + ref.id, title: `📅 ${me.name || me.email} غيّر ميعاد مهمة نزّلتها لـ ${up.due}: ${t.title}`, body: note, link: '#/all/tasks', brandId: t.brandId }, { email: me.email, name: me.name || '' });
    return { ok: true, ...up };
  }
  // «👍 اعتمد» أو «↩️ محتاج تعديل» على مهمة خلصت: اللي نزّلها أو قائد فريقها. التعديل بيرجّعها مفتوحة لصاحبها
  if (action === 'approve' || action === 'rework') {
    const ref = db.doc(`${WS}/tasks/${String(req.data?.id || '').replace(/\//g, '')}`), t = (await ref.get()).data();
    if (!t || t.cancelled) throw new HttpsError('not-found', 'المهمة مش موجودة.');
    const judge = ai.canJudgeTask(me, t.brandId, t.module), ways = { judge, boss: ai.isBoss(me) };
    if (t.by !== me.email && t.follow !== me.email && !judge) throw new HttpsError('permission-denied', 'تقدر تعتمد المهام اللي نزّلتها أو اللي في فريقك بس.');
    if (!t.done) throw new HttpsError('failed-precondition', 'المهمة لسه ماخلصتش (أو رجعت للتعديل).');
    const step = judgeStep(t, me.email, ways); // مرحلة المتابع ولا الاعتماد النهائي
    if (!t.approvedAt && !step) throw new HttpsError('permission-denied', t.assignee === me.email ? 'إنت اللي منفّذها، فاعتمادها على غيرك.' : `الاعتماد النهائي دلوقتي عند ${t.byName || 'اللي نزّلها'}.`);
    // التعديل: الكلام المكتوب والعلامات اللي على الصور، كل واحد بند
    const ask = action === 'rework' ? askOf({ note: req.data?.note, pins: req.data?.pins }, t.files) : null, pinned = ask ? ask.list.flatMap(x => (x.file ? [x.file] : [])) : [];
    const note = ask ? ask.note.slice(0, 1500) : String(req.data?.note || '').trim().slice(0, 500);
    if (action === 'approve') {
      if (t.approvedAt) throw new HttpsError('failed-precondition', 'اتعتمدت قبل كده.');
      if (step === 'follow') {
        const sees = String(t.by || '').includes('@') ? t.by : null;
        await ref.update({ followOkAt: new Date(), followOkBy: me.email, followOkName: me.name || me.email, reviewers: [sees] });
        await clearNotices('taskdone:' + ref.id).catch(() => {});
        await postTaskTalk(me, sees, { id: ref.id, ...t }, chat.taskTalkText('follow', { note }), { push: false }).catch(e => console.warn('follow talk', e.message));
        await notifyUsers([sees], { type: 'task', key: 'taskdone:' + ref.id, title: `👁️ ${me.name || me.email} اعتمد شغل ${t.assigneeName || t.assignee} ومستني اعتمادك: ${t.title}`, body: note, link: '#/all/mytasks/task-' + ref.id, brandId: t.brandId }, { email: me.email, name: me.name || '' });
        return { ok: true, state: 'done', step };
      }
      const wrap = wrapOf(await works.read(t.room).catch(() => null), t.reworks || 0);
      await ref.update({ approvedAt: new Date(), approvedBy: me.email, approvedByName: me.name || me.email, landed: landing.start(t), wrap, ...(t.past?.length ? { past: null } : {}) });
      if (t.past?.length) await dropTaskFiles(ref.id, t.past, false, true);
      if (t.room) await soft('task wrap', works.say(t.room, me, '👍 ' + wrapLine(wrap), { k: 'ok', ...wrap }));
      await clearNotices('taskdone:' + ref.id).catch(() => {});
      if (!t.talk) await postTaskTalk(me, t.assignee, { id: ref.id, ...t, approvedAt: true }, chat.taskTalkText('approve', { note }));
      if (t.follow && t.follow !== me.email) await notifyUsers([t.follow], { type: 'task', key: 'taskfollow:' + ref.id, title: `👍 ${me.name || me.email} اعتمد نهائي: ${t.title}`, body: note, link: '#/all/mytasks/task-' + ref.id, brandId: t.brandId }, { email: me.email, name: me.name || '' }).catch(e => console.warn('follow ok', e.message));
      return { ok: true, state: 'approved', land: !!landing.start(t) };
    }
    if (!note) throw new HttpsError('invalid-argument', 'اكتب المطلوب يتعدّل إيه، أو علّم على الصورة.');
    const later = reworkDue(t, await taskRulesOf(t.brandId), riyadhDay());
    if (t.approvedAt) await landing.undo(ref, t);
    await ref.update({ ...later, done: false, doneAt: null, approvedAt: null, followOkAt: null, followOkBy: null, followOkName: null, reworkNote: note, viewedAt: null, seenAt: null, startedAt: null, reworkAt: new Date(), reworkBy: me.email, reworks: (t.reworks || 0) + 1, ...teamDone(t), ...(t.files?.length ? { files: reworkFiles(t.files, [].concat(req.data?.files || [], pinned)) } : {}) });
    await clearNotices('taskdone:' + ref.id).catch(() => {});
    await postTaskTalk(me, t.assignee, { id: ref.id, ...t, ...later, done: false, approvedAt: null }, chat.taskTalkText('rework', { note }));
    await soft('task edits', askEdits(me, ref, { ...t, done: false, approvedAt: null }, ask.list, true));
    await notifyUsers([t.assignee, ...(t.team || []).map(p => p.email)].filter(e => e !== me.email), { type: 'task', key: 'task:' + ref.id, title: `↩️ محتاج تعديل: ${t.title}`, body: note, long: true, link: '#/all/mytasks/task-' + ref.id, brandId: t.brandId }, { email: me.email, name: me.name || '' });
    if (t.follow && t.follow !== me.email) await notifyUsers([t.follow], { type: 'task', key: 'taskfollow:' + ref.id, title: `↩️ ${me.name || me.email} رجّع شغل ${t.assigneeName || t.assignee} للتعديل: ${t.title}`, body: note, long: true, link: '#/all/mytasks/task-' + ref.id, brandId: t.brandId }, { email: me.email, name: me.name || '' });
    return { ok: true, state: 'open' };
  }
  // «✓ اتعمل» على بند تعديل {id, item, on}: للي شغال على المهمة وهي عنده
  if (action === 'editTick') {
    const t = (await db.doc(`${WS}/tasks/${String(req.data?.id || '').replace(/\//g, '')}`).get()).data();
    if (!t || !doesTask(t, me.email)) throw new HttpsError('permission-denied', 'التعديلات بيعلّم عليها اللي شغال على المهمة.');
    if (t.done || t.cancelled || !t.room) throw new HttpsError('failed-precondition', t.done ? 'الشغل اتبعت للاعتماد. رجّعها مفتوحة الأول.' : 'المهمة مش مفتوحة.');
    try { return { ok: true, edits: await works.tick(t.room, String(req.data?.item || ''), req.data?.on !== false, me) }; } catch (e) { throw new HttpsError('failed-precondition', e.message); }
  }
  // تعديل زيادة والمهمة لسه عند صاحبها بعد ما رجعت {id, note, pins}: للي بيعتمدها
  if (action === 'editAdd') {
    const ref = db.doc(`${WS}/tasks/${String(req.data?.id || '').replace(/\//g, '')}`), t = (await ref.get()).data();
    if (!t || t.cancelled || !(t.by === me.email || t.follow === me.email || ai.canJudgeTask(me, t.brandId, t.module)) || doesTask(t, me.email)) throw new HttpsError('permission-denied', 'التعديل بينزل من اللي بيعتمد المهمة.');
    if (t.done || !t.reworks) throw new HttpsError('failed-precondition', t.done ? 'الشغل اتبعت للاعتماد، فاطلب التعديل من «عدّل».' : 'المهمة لسه ماترجعتش للتعديل.');
    const ask = askOf({ note: req.data?.note, pins: req.data?.pins }, t.files); if (!ask.list.length) throw new HttpsError('invalid-argument', 'اكتب المطلوب يتعدّل إيه.');
    await askEdits(me, ref, t, ask.list, false);
    await ref.update({ reworkNote: [t.reworkNote, ask.note].filter(Boolean).join('\n').slice(-1500) });
    await notifyUsers([t.assignee, ...(t.team || []).map(p => p.email)].filter(e => e !== me.email), { type: 'task', key: 'task:' + ref.id, title: `✏️ تعديل زيادة: ${t.title}`, body: ask.note, long: true, link: '#/all/mytasks/task-' + ref.id, brandId: t.brandId }, { email: me.email, name: me.name || '' });
    return { ok: true };
  }
  // مهام شخص مفتوحة (للمنشن في الشات): اللي نزّلتها أنا أو اللي في فريقي
  // كل المهام المفتوحة اللي تخصّني (نزّلتها، أو عليّ، أو في فريقي) عشان منشن المهمة في الشات
  if (action === 'open') {
    // brandId: براند واحد بس. review: ومعاهم اللي خلص آخر أسبوعين ولسه مااتعتمدش. approved: المعتمد آخر شهر بس
    const T = db.collection(`${WS}/tasks`), only = String(req.data?.brandId || '');
    const okd = req.data?.approved === true;
    const [s, fin] = await Promise.all([okd ? T.where('approvedAt', '>=', new Date(Date.now() - 30 * 864e5)).limit(500).get() : T.where('done', '==', false).limit(1000).get(), !okd && req.data?.review === true ? T.where('doneAt', '>=', new Date(Date.now() - 14 * 864e5)).limit(500).get() : { docs: [] }]);
    const team = await followTeam(me), seen = new Set(), docs = [...s.docs, ...fin.docs.filter(d => d.data().done && !d.data().approvedAt)].filter(d => !seen.has(d.id) && seen.add(d.id));
    return docs.map(d => ({ id: d.id, ...d.data() })).filter(t => !t.cancelled && (!only || t.brandId === only) && (t.by === me.email || t.assignee === me.email || ai.seesTask(me, t, team)))
      .map(t => ({ id: t.id, title: t.title, due: t.due || null, brandId: t.brandId || null, module: t.module || null, assignee: t.assignee, assigneeName: t.assigneeName || '', by: t.by, byName: t.byName || '', ...dueView(t), ...stageTimes(t), ...(t.kids?.length ? { kids: t.kids } : {}), ...(t.done ? { done: true, note: t.note || null, ...(selfClosed(t) ? { selfClose: true } : {}) } : {}), ...(t.approvedAt ? { approvedBy: t.approvedBy || '', approvedByName: t.approvedByName || '' } : {}), ...filesView(t), ...(t.steps ? { steps: t.steps } : {}) }))
      .sort((a, b) => String(a.due || '9').localeCompare(String(b.due || '9'))).slice(0, 200);
  }
  // «الرواس» للأمين العام: نسبة المبيعات للإعلانات بس (الشهر والنهارده)، من غير أي مبلغ ولا ربح. لبراندات هو أمينها العام (أو مدير النظام)
  if (action === 'roas') {
    const ids = [...new Set([].concat(req.data?.brandIds || []).map(String))].filter(b => ai.isBoss(me) || ai.secretaryOf(me, b)).slice(0, 20);
    const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Riyadh' }).format(new Date());
    const sums = await Promise.all(ids.map(b => brandSummary(b, day.slice(0, 7) + '-01', day, true)));
    const same = new Set(sums.map(s => s.currency)).size <= 1, sum = k => sums.reduce((n, s) => n + (s.totals[k] || 0), 0);
    return { brands: sums.map((s, i) => ({ brandId: ids[i], ...roasView(s.days, day) })), all: same && sums.length ? roasView([{ date: day, revenue: sum('revenue'), ads: sum('ads') }], day).month : null };
  }
  // شغل كل واحد بالأرقام في لوحة المالك: أرقام بس، من كل البراندات
  if (action === 'teamWork') {
    if (!ai.isBoss(me)) throw new HttpsError('permission-denied', 'الملخص ده للمالك ومدير النظام بس.');
    const { from, to } = req.data, re = /^\d{4}-\d{2}-\d{2}$/, ids = [...new Set([].concat(req.data.brandIds || []).map(String))].filter(b => /^[\w-]{1,80}$/.test(b)).slice(0, 20);
    if (!re.test(from || '') || !re.test(to || '') || to < from || (Date.parse(to) - Date.parse(from)) / 864e5 > 92 || !ids.length) throw new HttpsError('invalid-argument', 'الفترة غلط.');
    return teamWork({ db, WS, brandIds: ids, from, to });
  }
  // «الإنجاز»: [{ date, opened, closed }] لآخر days يوم، من المهام اللي يحقله يتابعها بس (من غير مهامه هو)
  if (action === 'flow') {
    const n = Math.min(31, Math.max(7, Number(req.data?.days) || 14)), since = new Date(Date.now() - n * 864e5), T = db.collection(`${WS}/tasks`);
    const [a, d] = await Promise.all([T.where('at', '>=', since).limit(2000).get(), T.where('doneAt', '>=', since).limit(2000).get()]);
    const team = await followTeam(me), seen = new Set(), l = [...a.docs, ...d.docs].filter(x => !seen.has(x.id) && seen.add(x.id)).map(x => x.data());
    return taskFlow(l.filter(t => t.assignee !== me.email && ai.seesTask(me, t, team)), n);
  }
  if (action === 'of') {
    const email = String(req.data?.email || '').toLowerCase();
    if (!/^[^@\s]+@[^@\s]+$/.test(email)) throw new HttpsError('invalid-argument', 'الشخص مش معروف.');
    const s = await db.collection(`${WS}/tasks`).where('assignee', '==', email).where('done', '==', false).limit(100).get();
    const team = await followTeam(me);
    return s.docs.map(d => ({ id: d.id, ...d.data() })).filter(t => !t.cancelled && (t.by === me.email || ai.seesTask(me, t, team)))
      .map(t => ({ id: t.id, title: t.title, due: t.due || null, brandId: t.brandId || null, module: t.module || null, assignee: t.assignee, assigneeName: t.assigneeName || '', by: t.by, byName: t.byName || '', at: t.at?.toDate?.().toISOString() || null }))
      .sort((a, b) => String(a.due || '9').localeCompare(String(b.due || '9'))).slice(0, 30);
  }
  if (action === 'mine') {
    // المفتوح بقراية لوحده عشان مايضيعش وسط القديم، واللي مستني اعتماد كله. الحد على اللي خلص بس (آخر 100)
    const mineQ = db.collection(`${WS}/tasks`).where('by', '==', me.email), got = await Promise.all([mineQ.where('done', '==', false).limit(1000).get(), mineQ.limit(1000).get()]);
    const every = [...new Map(got.flatMap(s => s.docs).map(d => [d.id, { id: d.id, ...d.data() }])).values()].map(({ log, ...t }) => ({ ...t, ...stageTimes(t) })).sort((a, b) => String(b.at).localeCompare(String(a.at)));
    const live = t => !t.done || needsOk(t), l = [...every.filter(live), ...every.filter(t => !live(t)).slice(0, 100)];
    // المربوطة بمهمة عليه: عنوان الأصلية ليه هو بس
    const ups = [...new Set(l.map(t => t.parentId).filter(Boolean))], tops = new Map((ups.length ? await db.getAll(...ups.map(i => db.doc(`${WS}/tasks/${i}`))) : []).filter(d => d.data()?.assignee === me.email).map(d => [d.id, d.data().title]));
    return l.map(t => tops.has(t.parentId) ? { ...t, parentTitle: tops.get(t.parentId) } : t);
  }
  throw new HttpsError('invalid-argument', 'طلب مش معروف.');
}

// مدير النظام: مفتاح Claude والموديل. {apiKey?, model?} — المفتاح مابيرجعش للمتصفح تاني.
export const assistantKey = onCall({ region: 'europe-west1' }, async req => {
  const email = await requireAdmin(req.auth);
  const d = req.data || {};
  const ck = String(d.claudeKey ?? d.apiKey ?? '').trim(), cm = String(d.claudeModel ?? d.model ?? '').trim();
  const gk = String(d.geminiKey || '').trim(), gm = String(d.geminiModel || '').trim();
  if (ck && !/^sk-ant-[\w-]{20,300}$/.test(ck)) throw new HttpsError('invalid-argument', 'مفتاح Claude شكله مش مظبوط (بيبدأ بـ sk-ant-).');
  if (cm && !/^claude-[\w.-]{3,60}$/.test(cm)) throw new HttpsError('invalid-argument', 'اسم موديل Claude مش مظبوط.');
  if (gk && !ai.geminiKeyShape(gk)) throw new HttpsError('invalid-argument', 'مفتاح Gemini شكله مش مظبوط (من aistudio.google.com، بيبدأ بـ AIza أو AQ.).');
  if (gk) { // نجرّبه عند جوجل قبل ما نحفظه، عشان المفتاح المرفوض مايتحفظش ساكت
    const t = await ai.testGeminiKey(gk).catch(e => ({ ok: true, skipped: e.message }));
    if (!t.ok) throw new HttpsError('invalid-argument', `جوجل رفضت مفتاح Gemini: ${t.error}`);
  }
  if (gm && !/^gemini-[\w.-]{3,60}$/.test(gm)) throw new HttpsError('invalid-argument', 'اسم موديل Gemini مش مظبوط.');
  const bp = String(d.backupProvider || '').trim(), bkey = String(d.backupKey || '').trim(), bm = String(d.backupModel || '').trim();
  if (bp && !ai.BACKUP_PROVIDERS[bp] && bp !== 'none') throw new HttpsError('invalid-argument', 'المزوّد ده مش موجود.');
  if (bkey && !ai.BACKUP_PROVIDERS[bp]?.keyRe.test(bkey)) throw new HttpsError('invalid-argument', `مفتاح ${ai.BACKUP_PROVIDERS[bp]?.label || 'المزوّد'} شكله مش مظبوط.`);
  if (bm && !/^[\w./:-]{2,80}$/.test(bm)) throw new HttpsError('invalid-argument', 'اسم الموديل مش مظبوط.');
  const wk = String(d.searchKey || '').trim();
  if (wk && !/^tvly-[\w-]{16,200}$/.test(wk)) throw new HttpsError('invalid-argument', 'مفتاح بحث الويب شكله مش مظبوط (بيبدأ بـ tvly-).');
  const S = k => db.doc(`${WS}/secrets/${k}`), log = text => db.collection(`${WS}/events`).add({ type: 'brand', text, by: email, at: new Date() });
  if (ck || cm) { await S('_anthropic').set({ ...(ck ? { apiKey: ck } : {}), ...(cm ? { model: cm } : {}), by: email, at: new Date() }, { merge: true }); await log(ck ? 'اتحفظ مفتاح Claude للمساعد' : `موديل Claude بقى ${cm}`); }
  if (gk || gm) { await S('_gemini').set({ ...(gk ? { apiKey: gk } : {}), ...(gm ? { model: gm } : {}), by: email, at: new Date() }, { merge: true }); await log(gk ? 'اتحفظ مفتاح Gemini للمساعد' : `موديل Gemini بقى ${gm}`); }
  if (wk) { await S('_websearch').set({ apiKey: wk, by: email, at: new Date() }); await log('اتحفظ مفتاح بحث الويب'); }
  if (bp === 'none') { await S('_aibackup').set({ provider: '', apiKey: '', model: '', by: email, at: new Date() }); await log('شال المزوّد الاحتياطي للمساعد'); }
  else if (bp) {
    await S('_aibackup').set({ provider: bp, ...(bkey ? { apiKey: bkey } : {}), ...(bm ? { model: bm } : {}), by: email, at: new Date() }, { merge: true });
    if (bkey) await log(`اتحفظ مفتاح ${ai.BACKUP_PROVIDERS[bp].label} كمزوّد احتياطي للمساعد`);
  }
  if (d.defaultEngine || typeof d.rules === 'string') {
    await S('_aiconfig').set({ ...(['claude', 'gemini'].includes(d.defaultEngine) ? { defaultEngine: d.defaultEngine } : {}),
      ...(typeof d.rules === 'string' ? { rules: d.rules.slice(0, 6000) } : {}), by: email, at: new Date() }, { merge: true });
    if (typeof d.rules === 'string') await log('عدّل تعليمات المساعد الذكي');
  }
  const cfg = await aiConfig();
  const u = (await db.doc(`${WS}/aiUsage/${riyadhDay().slice(0, 7)}`).get()).data() || {};
  return { claude: { hasKey: !!cfg.claude.apiKey, model: cfg.claude.model }, gemini: { hasKey: !!cfg.gemini.apiKey, model: cfg.gemini.model },
    backup: { provider: cfg.backup.provider, hasKey: !!cfg.backup.apiKey, model: cfg.backup.model }, providers: Object.fromEntries(Object.entries(ai.BACKUP_PROVIDERS).map(([k, v]) => [k, { label: v.label, model: v.model }])),
    defaultEngine: cfg.defaultEngine, rules: cfg.rules, search: { hasKey: !!(await S('_websearch').get()).data()?.apiKey },
    usage: { input: u.input || 0, output: u.output || 0, turns: u.turns || 0, gInput: u.g_input || 0, gOutput: u.g_output || 0, gTurns: u.g_turns || 0, bTurns: u.b_turns || 0 } };
});

// ─────────── مساعد خدمة العملاء (شات المتجر) ───────────
// الجسر (مهمة مجدولة بتقرا لوحة المساعد) بيكلم /hooks/csbot/<brandId>/<op>:
//   pull: الحاجات اللي مدير وافق عليها (طابور actions) + حالة الجسر (المؤشر، التقرير مستحق ولا لأ)
//   push: التصعيدات والأسئلة والكوبونات والمهتمين والتقرير ← مهام وتنبيهات وقوايم في القسم
//   ack : نتيجة تنفيذ كل حاجة من الطابور
const CS = 'csbot';
const csBase = b => `${WS}/brands/${b}/m/${CS}`;
const csDocs = async (b, coll, ids) => {
  if (!ids.length) return new Map();
  const out = new Map();
  for (let i = 0; i < ids.length; i += 100) {
    const snaps = await db.getAll(...ids.slice(i, i + 100).map(id => db.doc(`${csBase(b)}/${coll}/${id}`)));
    snaps.forEach(s => s.exists && out.set(s.id, s.data()));
  }
  return out;
};
const csLink = b => `#/${b}/${CS}`;

async function csbotBridge(brandId, op, req, res) {
  if (!/^[\w-]{1,40}$/.test(String(brandId || '')) || !['pull', 'push', 'ack'].includes(op)) return res.status(404).json({ error: 'unknown' });
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  const s = await secret(brandId, CS);
  if (!cs.sameKey(req.get('x-mahal-key'), s.key, timingSafeEqual)) return res.status(401).json({ error: 'bad key' });
  const ctx = await csContext(brandId);
  if (!ctx) return res.status(404).json({ error: 'قسم مساعد خدمة العملاء مش متفعّل في البراند ده.' });
  const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
  if (op === 'pull') return res.json({ bot: ctx.bot, ...(await csPending(ctx)) });
  if (op === 'ack') return res.json({ ok: true, ...(await csAck(ctx, body.results)) });
  return res.json({ ok: true, ...(await csIngest(ctx, body)) });
}

async function csContext(brandId) {
  const brand = (await db.doc(`${WS}/brands/${brandId}`).get()).data();
  const cfg = brand?.modules?.[CS];
  if (!cfg?.enabled) return null;
  const stateRef = db.doc(`${csBase(brandId)}/state/bridge`);
  return { brandId, brand, cfg, bot: cfg.botName || 'مساعد المتجر', stateRef, state: (await stateRef.get()).data() || {} };
}

// الحاجات اللي مستنية تتنفذ عند المساعد + اللي محتاجه عشان مايجيبش القديم تاني
async function csPending({ brandId, stateRef, state }) {
  const now = new Date();
  const actions = (await db.collection(`${csBase(brandId)}/actions`).where('status', '==', 'pending').limit(25).get()).docs
    .map(d => ({ id: d.id, kind: d.data().kind, payload: d.data().payload, by: d.data().byName || d.data().by, byEmail: d.data().by }));
  const week = cs.weekId(now);
  const knownOpenEscalations = (await db.collection(`${csBase(brandId)}/escalations`).where('status', 'in', ['open', 'assigned']).limit(200).get()).docs.map(d => d.id);
  const leadsSince = new Date(Date.now() - 14 * 864e5).toISOString();
  const knownLeads = (await db.collection(`${csBase(brandId)}/leads`).where('firstSeen', '>=', leadsSince).limit(300).get()).docs.map(d => d.id);
  await stateRef.set({ lastPull: now }, { merge: true });
  return { actions, cursor: state.cursor || null, knownOpenEscalations, knownLeads,
    reportDue: state.lastReport === week ? null : { week, from: riyadhDay(Date.now() - 7 * 864e5), to: riyadhDay(Date.now() - 864e5) } };
}

async function csAck({ brandId, bot, stateRef }, list) {
  const now = new Date();
  const results = (Array.isArray(list) ? list : []).slice(0, 50);
  let done = 0, failed = 0;
  for (const r of results) {
    const id = String(r?.id || '').replace(/\//g, '');
    if (!id) continue;
    const ref = db.doc(`${csBase(brandId)}/actions/${id}`), a = (await ref.get()).data();
    if (!a || a.status !== 'pending') continue;
    const ok = r.ok === true;
    ok ? done++ : failed++;
    await ref.update({ status: ok ? 'done' : 'failed', doneAt: now, error: ok ? null : String(r.error || 'فشل').slice(0, 300), result: r.result ? String(r.result).slice(0, 300) : null });
    const upd = cs.applyResult(a, ok);
    if (upd) await db.doc(`${csBase(brandId)}/${upd.coll}/${upd.id}`).set({ ...upd.data, updatedAt: now }, { merge: true });
    if (!ok && a.by) await notifyUsers([a.by], { type: 'info', title: `⚠️ ${bot}: ماتنفذتش «${a.kind === 'knowledge' ? 'حفظ الرد' : a.kind === 'coupon' ? 'قرار الكوبون' : 'قفل التصعيد'}»`, body: String(r.error || ''), link: csLink(brandId), brandId });
  }
  await stateRef.set({ lastAck: now }, { merge: true });
  return { done, failed };
}

// الأسئلة المفتوحة (لسه ماحدش رد عليها ولا اتجاهلت) ← إشعار واحد بعددها للمديرين.
// notifyTo: مين يتبلّغ لو فيه جديد (null = مفيش جديد، بس لو العدد بقى صفر الإشعار يتشال).
async function csQuestionsNotice(brandId, bot, notifyTo = null) {
  const key = `csq:${brandId}`;
  const open = (await db.collection(`${csBase(brandId)}/questions`).where('status', '==', 'open').count().get()).data().count;
  if (!open) return clearNotices(key, { legacy: { brandId, fromEmail: `bot:${CS}`, prefix: '❓' } });
  if (notifyTo?.length) await notifyUsers(notifyTo, { type: 'info', key, title: `❓ ${bot}: ${open} سؤال ماعرفش يرد عليه`, body: 'اكتب الرد مرة واحدة ويتحفظ في معلوماته.', link: csLink(brandId), brandId }, { email: `bot:${CS}`, name: bot });
}
// تصعيد اتقفل ← مهمته وإشعار التأخير بتاعه يتشالوا من الجرس
async function csClearEscalation(brandId, id, taskId) {
  await clearNotices(`cso:${brandId}:${id}`);
  if (taskId) await clearNotices('task:' + taskId);
}

async function csIngest({ brandId, brand, cfg, bot, stateRef, state }, body) {
  const now = new Date();
  const p = cs.cleanPush(body);
  const members = await allMembers();
  // المستلم المحدد في قواعد البراند (handoffTo) بيستلم التصعيدات كمان، والمتابع ياخد علم بس. إعداد القسم نفسه (assignees) بيغلب.
  const own = !!String(cfg.assignees || '').trim(), service = cs.agentsFor(members, brandId, cfg, 'service');
  const people = handoffPeople(members, await loadRules(db, WS, brandId), service);
  const agents = own ? service : people.agents, watchers = people.watchers, fixed = own || agents !== service;
  const sellers = cs.agentsFor(members, brandId, cfg, 'sales'), managers = cs.managersFor(members, brandId);
  const from = { email: `bot:${CS}`, name: bot };
  const counts = { newEscalations: 0, newQuestions: 0, newCoupons: 0, newLeads: 0, report: false };

  // التصعيدات ← مهام
  const oldE = await csDocs(brandId, 'escalations', p.escalations.map(e => e.id));
  const openTasks = (await db.collection(`${WS}/tasks`).where('module', '==', CS).where('done', '==', false).get()).docs.map(d => ({ id: d.id, ...d.data() }));
  const load = {}; openTasks.forEach(t => { load[t.assignee] = (load[t.assignee] || 0) + 1; });
  for (const e of p.escalations) {
    const old = oldE.get(e.id), ref = db.doc(`${csBase(brandId)}/escalations/${e.id}`);
    if (!old) {
      const doc = { ...e, firstSeen: now.toISOString() };
      if (e.status !== 'resolved') {
        const agent = cs.pickAgent(agents, load);
        if (agent) {
          const t = cs.escalationTask(e, { brandId, bot, agent, brandName: brand.name, watchers });
          t.due ||= defaultDue(await taskRulesOf(brandId), 'high', riyadhDay());
          const tref = db.collection(`${WS}/tasks`).doc();
          await tref.set({ ...t, done: false, at: now });
          load[t.assignee] = (load[t.assignee] || 0) + 1;
          Object.assign(doc, { taskId: tref.id, assignee: t.assignee, assigneeName: t.assigneeName });
          await notifyUsers([t.assignee], { type: 'task', key: 'task:' + tref.id, title: t.title, body: t.details, long: true, link: '#/all/mytasks', brandId }, from);
          const fyi = watchers.filter(x => x !== t.assignee);
          if (fyi.length) await notifyUsers(fyi, { type: 'info', title: `👀 للعلم: عميل محتاج رد، عند ${t.assigneeName}`, body: 'للمتابعة بس، مش مطلوب منك حاجة.', link: csLink(brandId), brandId }, from);
        }
        counts.newEscalations++;
      }
      await ref.set(doc);
      continue;
    }
    const patch = { ...e, summary: e.summary || old.summary || null, customerName: e.customerName || old.customerName || null, customerPhone: e.customerPhone || old.customerPhone || null };
    const cur = { ...old, ...patch };
    if (e.status !== 'resolved' && old.taskId) {
      const tref = db.doc(`${WS}/tasks/${old.taskId}`), t0 = (await tref.get()).data();
      const agent = t0 && !t0.done && cs.misplaced(cur, agents, fixed) ? cs.pickAgent(agents, load) : null;
      const fresh = cur.customerPhone !== (old.customerPhone || null) || cur.customerName !== (old.customerName || null);
      if (t0 && !t0.done && (agent || fresh)) {
        const t = cs.escalationTask(cur, { brandId, bot, agent: agent || { email: t0.assignee, name: t0.assigneeName }, brandName: brand.name, watchers });
        await tref.update({ title: t.title, details: t.details, contact: t.contact, ref: t.ref, watchers, assignee: t.assignee, assigneeName: t.assigneeName });
        if (agent) {
          load[t.assignee] = (load[t.assignee] || 0) + 1;
          Object.assign(patch, { assignee: t.assignee, assigneeName: t.assigneeName });
          await clearNotices('task:' + old.taskId);
          await notifyUsers([t.assignee], { type: 'task', key: 'task:' + old.taskId, title: t.title, body: t.details, long: true, link: '#/all/mytasks', brandId }, from);
        }
      }
    }
    if (e.status === 'resolved' && old.taskId) await db.doc(`${WS}/tasks/${old.taskId}`).set({ done: true, doneAt: now, note: `اتقفلت في لوحة ${bot}` }, { merge: true });
    if (e.status === 'resolved' && old.status !== 'resolved') await csClearEscalation(brandId, e.id, old.taskId);
    // الموظف علّم المهمة «خلصت» والتصعيد لسه مفتوح هناك ← نطلب من الجسر يقفله
    if (e.status !== 'resolved' && old.taskId && !old.resolveQueued) {
      const t = (await db.doc(`${WS}/tasks/${old.taskId}`).get()).data();
      if (t?.done) {
        const a = cs.actionFor('resolve', { id: e.id, note: t.note ? `${t.assigneeName}: ${t.note}` : `اتحلت من المنصة (${t.assigneeName})` });
        await db.collection(`${csBase(brandId)}/actions`).add({ ...a, status: 'pending', by: t.assignee, byName: t.assigneeName, at: now });
        patch.resolveQueued = true;
      }
    }
    // متأخر ← مدير المبيعات/خدمة العملاء/البراند يتبلّغ (مش اللي ماسكه بس). المالك مشاهد فمش بيتبلّغ.
    if (cs.overdueAlert(e, old, now)) {
      const to = managers.filter(m => m.isAdmin || !m.isOwner).map(m => String(m.email).toLowerCase()).filter(x => x !== (patch.assignee || old.assignee));
      if (to.length) await notifyUsers(to, { type: 'task', key: `cso:${brandId}:${e.id}`, title: `⏰ عميل مستني رد من ${patch.assigneeName || old.assigneeName || 'الفريق'} وعدّى ميعاده`, body: [e.customerName || old.customerName, e.summary || old.summary].filter(Boolean).join(': ') || 'تصعيد متأخر في المساعد', link: csLink(brandId), brandId }, from);
      patch.overdueNotified = now.toISOString();
    }
    await ref.set(patch, { merge: true });
  }

  // الأسئلة اللي ماتجاوبتش
  const oldQ = await csDocs(brandId, 'questions', p.questions.map(q => q.id));
  for (const q of p.questions) {
    if (!oldQ.has(q.id)) counts.newQuestions++;
    await db.doc(`${csBase(brandId)}/questions/${q.id}`).set(cs.mergeQuestion(oldQ.get(q.id), q), { merge: true });
  }
  // سؤال اتجاوب من لوحة البوت نفسها (مش من المنصة) بيختفي من قايمته ← يتقفل هنا كمان بدل ما يفضل «مستني رد»
  if (p.questionsFull) {
    const still = new Set(p.questions.map(q => q.id));
    const stale = (await db.collection(`${csBase(brandId)}/questions`).where('status', '==', 'open').get()).docs.filter(d => !still.has(d.id));
    for (const d of stale) await d.ref.set({ status: 'answered', answeredBy: `من لوحة ${bot}`, answeredAt: now }, { merge: true });
  }
  // إشعار واحد بعدد الأسئلة المفتوحة كلها، وبيتشال لوحده أول ما مايفضلش ولا سؤال (csQuestionsNotice)
  await csQuestionsNotice(brandId, bot, counts.newQuestions ? managers.map(m => m.email) : null);

  // اقتراحات الكوبونات
  const oldC = await csDocs(brandId, 'coupons', p.coupons.map(c => c.id));
  for (const c of p.coupons) {
    const old = oldC.get(c.id), waiting = c.status === 'awaiting_confirmation';
    const doc = { ...c, ...(old?.pending && waiting ? { status: old.status } : {}) };
    if (waiting && !old?.notified && managers.length) {
      counts.newCoupons++;
      doc.notified = true;
      const pr = c.proposal;
      await notifyUsers(managers.map(m => m.email), { type: 'task', key: `csc:${brandId}:${c.id}`, title: `🎟️ ${bot} بيقترح كوبون ${pr.amount}${pr.type === 'percentage' ? '%' : ''} لعميل`, body: `${pr.reason || ''}\nوافق أو ارفض من قسم المساعد.`, link: csLink(brandId), brandId }, from);
    }
    if (!waiting && old?.notified) await clearNotices(`csc:${brandId}:${c.id}`);
    await db.doc(`${csBase(brandId)}/coupons/${c.id}`).set(doc, { merge: true });
  }

  // العملاء المهتمين اللي مااشتروش
  const oldL = await csDocs(brandId, 'leads', p.leads.map(l => l.id));
  for (const l of p.leads) {
    const old = oldL.get(l.id);
    // اشترى لوحده بعد المحادثة ← يتقفل
    const closed = l.ordered && old?.status !== 'done' ? { status: 'done', outcome: 'bought_self', doneAt: now } : {};
    if (!old && !l.ordered) counts.newLeads++;
    await db.doc(`${csBase(brandId)}/leads/${l.id}`).set(old ? { ...l, ...closed } : { ...l, status: l.ordered ? 'done' : 'new', ...(l.ordered ? { outcome: 'bought_self' } : {}), firstSeen: now.toISOString() }, { merge: true });
  }
  if (counts.newLeads && sellers.length) await notifyUsers(sellers.map(a => a.email), { type: 'task', key: `csl:${brandId}`, title: `🛍️ ${counts.newLeads} عميل سأل ${bot} عن منتجات ومااشتراش`, body: 'خد واحد وتابعه من قسم المساعد.', link: csLink(brandId), brandId }, from);

  // التقرير الأسبوعي
  if (p.report) {
    await db.doc(`${csBase(brandId)}/reports/${p.report.id}`).set({ ...p.report, at: now });
    counts.report = true;
    if (state.lastReport !== p.report.week) {
      const top = p.report.topQuestions.slice(0, 3).map(x => x.text).join('، ');
      await notifyUsers(managers.map(m => m.email), { type: 'info', title: `📈 تقرير ${bot} الأسبوعي جاهز`, body: top ? `أكتر حاجة اتسألت: ${top}` : '', link: csLink(brandId), brandId }, from);
    }
  }

  await stateRef.set({ lastPush: now, cursor: p.cursor || state.cursor || null, ...(p.report ? { lastReport: p.report.week } : {}), lastCounts: counts }, { merge: true });
  return counts;
}

// قرارات الفريق من جوه القسم. {brandId, action: answer|ignore|coupon|resolve|claim|leadDone|key, ...}
export const csbotAct = onCall({ region: 'europe-west1', timeoutSeconds: 60 }, async req => {
  const me = await aiCaller(req.auth);
  const { brandId, action } = req.data || {};
  const brand = (await db.doc(`${WS}/brands/${String(brandId || '').replace(/\//g, '')}`).get()).data();
  if (!brand) throw new HttpsError('not-found', 'البراند مش موجود.');
  const base = csBase(brandId), now = new Date(), who = { by: me.email, byName: me.name || me.email };
  const bot = brand.modules?.[CS]?.botName || 'المساعد';
  const queue = async a => db.collection(`${base}/actions`).add({ ...a, status: 'pending', ...who, at: now });
  const need = ok => { if (!ok) throw new HttpsError('permission-denied', 'الخطوة دي لمدير القسم أو مدير المبيعات.'); };
  const id = String(req.data?.id || '').replace(/\//g, '');
  let a;
  try {
    if (action === 'key') {
      await requireConnector(req.auth, brandId);
      const key = randomBytes(24).toString('hex');
      await db.doc(`${WS}/secrets/${brandId}_${CS}`).set({ key, connector: CS, brandId, by: me.email, at: now });
      await db.collection(`${WS}/events`).add({ type: 'brand', text: `${brand.name}: مفتاح جديد لجسر ${bot}`, brandId, by: me.email, at: now });
      return { key, url: `${HOOKS_URL}/csbot/${brandId}` };
    }
    if (action === 'connect') {
      await requireConnector(req.auth, brandId);
      return { url: await csOauthStart(brandId, brand, me.email) };
    }
    if (action === 'apiKey') {
      // مفتاح من لوحة الموصّل: بيتجرب الأول، وبيتحفظ في secrets بس (مابيرجعش للمتصفح تاني)
      await requireConnector(req.auth, brandId);
      const k = String(req.data?.key || '').trim(), url = brand.modules?.[CS]?.mcpUrl;
      if (!url) throw new HttpsError('failed-precondition', 'اكتب لينك الموصّل في إعدادات القسم الأول.');
      if (k.length < 16 || /\s/.test(k)) throw new HttpsError('invalid-argument', 'المفتاح شكله مش مظبوط.');
      let tools;
      try { tools = await new mcp.McpClient(url, k, fetch, { apiKey: true }).tools(); }
      catch (e) { console.error('csbot apiKey', e.message, e.cause); throw new HttpsError('failed-precondition', (e.network ? '' : 'الموصّل رفض المفتاح: ') + e.message); }
      await db.doc(`${WS}/secrets/${brandId}_csbot_oauth`).set({ apiKey: true, access_token: k, url, by: me.email, at: now, exp: null, refresh_token: null, clientId: null });
      await db.doc(`${csBase(brandId)}/state/bridge`).set({ connected: true, connectedBy: me.email, connectedAt: now, lastError: null, authAlerted: false, via: 'key' }, { merge: true });
      await db.collection(`${WS}/events`).add({ type: 'brand', text: `${brand.name}: ربط ${bot} بمفتاح`, brandId, by: me.email, at: now });
      const first = await csSyncBrand(brandId).catch(e => ({ error: e.message }));
      return { ok: true, tools: tools.length, first };
    }
    if (action === 'syncNow') {
      need(cs.canManage(me, brandId));
      return csSyncBrand(brandId);
    }
    if (action === 'answer') {
      need(cs.canManage(me, brandId));
      a = cs.actionFor('answer', req.data);
      await queue(a);
      await db.doc(`${base}/questions/${id}`).set({ status: 'answering', answer: a.payload.answer_ar, category: a.payload.category, answeredBy: me.name || me.email, answeredAt: now }, { merge: true });
      await csQuestionsNotice(brandId, bot);
      return { ok: true, msg: `اتسجّل، والرد هيتحفظ في معلومات ${bot} في السحبة الجاية (خلال ساعة).` };
    }
    if (action === 'ignore') {
      need(cs.canManage(me, brandId));
      await db.doc(`${base}/questions/${id}`).set({ status: 'ignored', ignoredBy: me.name || me.email }, { merge: true });
      await csQuestionsNotice(brandId, bot);
      return { ok: true };
    }
    if (action === 'coupon') {
      need(cs.canManage(me, brandId));
      const c = (await db.doc(`${base}/coupons/${id}`).get()).data();
      if (!c || c.status !== 'awaiting_confirmation') throw new Error('الكوبون ده مش مستني قرار.');
      a = cs.actionFor('coupon', req.data);
      await queue(a);
      await clearNotices(`csc:${brandId}:${id}`);
      await db.doc(`${base}/coupons/${id}`).set({ pending: a.payload.decision, decidedBy: me.name || me.email, decidedAt: now, rejectReason: a.payload.reason || null }, { merge: true });
      await db.collection(`${WS}/events`).add({ type: 'csbot', text: `${a.payload.decision === 'approve' ? 'وافق على' : 'رفض'} كوبون ${bot} (${c.proposal?.amount}${c.proposal?.type === 'percentage' ? '%' : ''})`, brandId, by: me.email, at: now });
      return { ok: true, msg: 'اتسجّل، والقرار هيتنفذ في السحبة الجاية (خلال ساعة).' };
    }
    if (action === 'resolve') {
      need(cs.canWork(me, brandId));
      const e = (await db.doc(`${base}/escalations/${id}`).get()).data();
      if (!e) throw new Error('التصعيد مش موجود.');
      if (e.resolveQueued || e.status === 'resolved') return { ok: true };
      await queue(cs.actionFor('resolve', { id, note: req.data?.note ? `${me.name || me.email}: ${req.data.note}` : `اتحلت من المنصة (${me.name || me.email})` }));
      await db.doc(`${base}/escalations/${id}`).set({ resolveQueued: true }, { merge: true });
      if (e.taskId) await db.doc(`${WS}/tasks/${e.taskId}`).set({ done: true, doneAt: now }, { merge: true });
      await csClearEscalation(brandId, id, e.taskId);
      return { ok: true };
    }
    if (action === 'follow') { // فتح واتساب العميل أو كتب ملاحظة متابعة
      const ref = db.doc(`${base}/escalations/${id}`);
      await db.runTransaction(async tx => {
        const e = (await tx.get(ref)).data();
        if (!e) throw new Error('التصعيد مش موجود.');
        if (!cs.canFollow(me, brandId, e)) throw new HttpsError('permission-denied', 'العميل ده مع حد تاني.');
        tx.update(ref, { follow: cs.addFollow(e.follow, { by: me.email, byName: me.name || me.email, note: req.data?.note, via: req.data?.via }, now) });
      });
      return { ok: true };
    }
    if (action === 'claim' || action === 'leadDone') {
      need(cs.canWork(me, brandId));
      const ref = db.doc(`${base}/leads/${id}`), l = (await ref.get()).data();
      if (!l) throw new Error('العميل مش موجود.');
      if (action === 'claim') {
        if (l.claimedBy && l.claimedBy !== me.email) throw new Error(`${l.claimedByName || l.claimedBy} واخده بالفعل.`);
        await ref.set({ status: 'claimed', claimedBy: me.email, claimedByName: me.name || me.email, claimedAt: now }, { merge: true });
      } else {
        const outcome = ['bought', 'no', 'later'].includes(req.data?.outcome) ? req.data.outcome : 'no';
        await ref.set({ status: outcome === 'later' ? 'claimed' : 'done', outcome, note: String(req.data?.note || '').slice(0, 300) || null, doneBy: me.email, doneAt: now }, { merge: true });
      }
      // مفيش عميل جديد مستني حد ياخده ← إشعار «عميل سأل ومااشتراش» يتشال
      if (!(await db.collection(`${base}/leads`).where('status', '==', 'new').limit(1).get()).size) await clearNotices(`csl:${brandId}`);
      return { ok: true };
    }
  } catch (e) {
    if (e instanceof HttpsError) throw e;
    throw new HttpsError('invalid-argument', e.message);
  }
  throw new HttpsError('invalid-argument', 'طلب مش معروف.');
});

// ─────────── ربط مباشر بموصّل المساعد (MCP + OAuth) ───────────
// المدير بيدوس «اربط» ← صفحة موافقة المساعد ← hooks/csbot-oauth ← السيرفر بيحفظ التوكن في secrets/<brand>_csbot_oauth.
// csbotSync كل 10 دقايق: بينفذ قرارات الفريق، وبيسحب الجديد، ويدخّله بنفس csIngest. من غير Claude.
const CS_REDIRECT = `${HOOKS_URL}/csbot-oauth`;
const csProviders = { rafd };
const csMcpUrl = cfg => String(cfg?.mcpUrl || '').trim();

async function csOauthStart(brandId, brand, by) {
  const cfg = brand.modules?.[CS] || {};
  const url = csMcpUrl(cfg);
  if (!/^https:\/\//.test(url)) throw new Error('اكتب لينك موصّل المساعد (MCP) في إعدادات القسم الأول.');
  const meta = await mcp.discover(url);
  const host = new URL(url).host;
  const regRef = db.doc(`${WS}/secrets/_csbot_client_${host.replace(/[^\w.-]/g, '_')}`);
  let clientId = (await regRef.get()).data()?.clientId;
  if (!clientId) { clientId = await mcp.register(meta, CS_REDIRECT); await regRef.set({ clientId, redirect: CS_REDIRECT, at: new Date() }); }
  const { verifier, challenge } = mcp.pkce();
  const state = randomBytes(18).toString('hex');
  await db.doc(`${WS}/secrets/_csbotstate_${state}`).set({ brandId, verifier, clientId, url, by, exp: Date.now() + 15 * 60e3 });
  return mcp.authorizeUrl(meta, { clientId, redirectUri: CS_REDIRECT, state, challenge });
}
async function csOauthState(state) {
  if (!/^[a-f0-9]{36}$/.test(state)) throw new Error('الطلب مش معروف.');
  const ref = db.doc(`${WS}/secrets/_csbotstate_${state}`), st = (await ref.get()).data();
  await ref.delete().catch(() => {});
  if (!st || st.exp < Date.now()) throw new Error('الطلب انتهى، دوس «اربط» تاني.');
  return st;
}
async function csOauthFinish(st, code) {
  const meta = await mcp.discover(st.url);
  const t = await mcp.exchange(meta, { clientId: st.clientId, code, verifier: st.verifier, redirectUri: CS_REDIRECT });
  await db.doc(`${WS}/secrets/${st.brandId}_csbot_oauth`).set({ ...t, clientId: st.clientId, url: st.url, by: st.by, at: new Date() });
  await db.doc(`${csBase(st.brandId)}/state/bridge`).set({ connected: true, connectedBy: st.by, connectedAt: new Date(), lastError: null }, { merge: true });
  await db.collection(`${WS}/events`).add({ type: 'brand', text: `ربط مساعد خدمة العملاء (${new URL(st.url).host})`, brandId: st.brandId, by: st.by, at: new Date() });
  csSyncBrand(st.brandId).catch(e => console.error('csbot first sync', e.message));
}

async function csClient(brandId) {
  const ref = db.doc(`${WS}/secrets/${brandId}_csbot_oauth`), s = (await ref.get()).data();
  if (!s?.access_token) return null;
  if (s.apiKey) return new mcp.McpClient(s.url, s.access_token, fetch, { apiKey: true });
  let tok = s;
  if (s.exp < Date.now()) {
    if (!s.refresh_token) throw new Error('الربط انتهى، ادوس «اربط» تاني.');
    const meta = await mcp.discover(s.url);
    tok = await mcp.refresh(meta, { clientId: s.clientId, refreshToken: s.refresh_token });
    await ref.set(tok, { merge: true });
  }
  return new mcp.McpClient(s.url, tok.access_token);
}

async function csSyncBrand(brandId) {
  const ctx = await csContext(brandId);
  if (!ctx) return { skipped: 'off' };
  const provider = csProviders[ctx.cfg.provider || 'rafd'];
  try {
    const client = await csClient(brandId);
    if (!client) return { skipped: 'not connected' };
    const call = (n, a) => client.call(n, a);
    const pend = await csPending(ctx);
    const results = [];
    for (const a of pend.actions) {
      try { results.push({ id: a.id, ok: true, result: await provider.runAction(call, a, a.by) }); }
      catch (e) { results.push({ id: a.id, ok: false, error: String(e.message || e).slice(0, 300) }); }
    }
    const ack = results.length ? await csAck(ctx, results) : { done: 0, failed: 0 };
    const lastWeek = cs.weekId(new Date(Date.now() - 7 * 864e5));
    const pc = pend.reportDue ? (await db.doc(`${csBase(brandId)}/state/products_${lastWeek}`).get()).data() || {} : {};
    const got = await provider.collect(call, { cursor: pend.cursor, knownOpen: pend.knownOpenEscalations, reportDue: pend.reportDue, productCounts: pc.counts || {} });
    const counts = await csIngest({ ...ctx, state: (await ctx.stateRef.get()).data() || {} }, got);
    const inc = Object.fromEntries(Object.entries(got.mentions || {}).slice(0, 200).map(([k, v]) => [k.replace(/[.\/]/g, ' ').slice(0, 80), FieldValue.increment(v)]));
    if (Object.keys(inc).length) await db.doc(`${csBase(brandId)}/state/products_${cs.weekId()}`).set({ counts: inc }, { merge: true });
    await ctx.stateRef.set({ lastSync: new Date(), lastError: null, connected: true, authAlerted: false }, { merge: true });
    return { ok: true, actions: ack, ...counts };
  } catch (e) {
    console.error('csbot sync', brandId, e.message);
    await ctx.stateRef.set({ lastError: String(e.message || e).slice(0, 300), lastErrorAt: new Date(), ...(e.status === 401 ? { connected: false } : {}) }, { merge: true });
    if (e.status === 401 && !ctx.state.authAlerted) {
      const admins = cs.managersFor(await allMembers(), brandId).filter(m => m.isAdmin || m.isOwner).map(m => m.email);
      await notifyUsers(admins, { type: 'info', title: `⚠️ ربط ${ctx.bot} وقف`, body: 'ادخل قسم المساعد ← «الربط» ودوس «اربط» تاني.', link: csLink(brandId), brandId });
      await ctx.stateRef.set({ authAlerted: true }, { merge: true });
    }
    return { ok: false, error: e.message };
  }
}

export const csbotSync = onSchedule({ region: 'europe-west1', schedule: 'every 10 minutes', timeoutSeconds: 300 }, async () => {
  for (const b of await allBrands()) if (b.modules?.[CS]?.enabled) console.log('csbot', b.id, JSON.stringify(await csSyncBrand(b.id)));
});

// ─────────── OneUp: النشر والجدولة على السوشيال ───────────
// مفتاح واحد للشركة (secrets/_oneup). كل حساب في oneupAccounts/<id> متعلّم عليه البراند بتاعه (أو «مش محتاجه»)،
// والمجموعة في oneupCats/<id> (البراند الافتراضي لأي حساب جديد يتضاف لها). الجدولة بتتسجل في oneupPosts.
const oneupKeyRef = db.doc(`${WS}/secrets/_oneup`);
const oneupStatRef = db.doc(`${WS}/adPlatforms/_oneup`);
async function oneupKey() {
  const k = (await oneupKeyRef.get()).data()?.apiKey;
  if (!k) throw new HttpsError('failed-precondition', 'مفتاح OneUp مش متحفوظ. مدير النظام يلزقه من الإدارة ← حسابات السوشيال.');
  return k;
}
async function oneupRefresh(apiKey) {
  const cats = await oneupApi.listAll(apiKey);
  const catSnap = await db.collection(`${WS}/oneupCats`).get();
  const catPrev = Object.fromEntries(catSnap.docs.map(d => [d.id, d.data()]));
  const accSnap = await db.collection(`${WS}/oneupAccounts`).get();
  const accPrev = Object.fromEntries(accSnap.docs.map(d => [d.id, d.data()]));
  const batch = db.batch(), seen = new Set();
  for (const c of cats) {
    batch.set(db.doc(`${WS}/oneupCats/${c.id}`), { name: c.name, paused: c.paused, gone: false }, { merge: true });
    for (const a of c.accounts) {
      seen.add(a.id);
      const prev = accPrev[a.id];
      // حساب جديد بياخد براند المجموعة لو متحدد
      const extra = prev ? {} : { brandId: catPrev[c.id]?.brandId || null, off: !!catPrev[c.id]?.off };
      batch.set(db.doc(`${WS}/oneupAccounts/${a.id}`), { name: a.name, type: a.type, categoryId: c.id, categoryName: c.name, gone: false, ...extra }, { merge: true });
    }
  }
  for (const id of Object.keys(accPrev)) if (!seen.has(id)) batch.set(db.doc(`${WS}/oneupAccounts/${id}`), { gone: true }, { merge: true });
  for (const id of Object.keys(catPrev)) if (!cats.some(c => c.id === id)) batch.set(db.doc(`${WS}/oneupCats/${id}`), { gone: true }, { merge: true });
  batch.set(oneupStatRef, { status: 'live', lastSync: new Date().toISOString(), lastError: null, accounts: seen.size }, { merge: true });
  await batch.commit();
  return { categories: cats.length, accounts: seen.size };
}
async function oneupOwned(brandId) {
  return (await db.collection(`${WS}/oneupAccounts`).where('brandId', '==', brandId).get()).docs
    .map(d => ({ id: d.id, ...d.data() })).filter(a => !a.off && !a.gone)
    .map(a => ({ id: a.id, name: a.name, type: a.type, network: oneupApi.netName(a.type), categoryId: a.categoryId }));
}
async function contentRole(auth, brandId) {
  const email = auth?.token?.email?.toLowerCase();
  if (!email || !auth.token.email_verified) throw new HttpsError('unauthenticated', 'لازم تسجّل دخول.');
  if (!/^[a-z0-9][a-z0-9-]{0,40}$/.test(String(brandId || ''))) throw new HttpsError('invalid-argument', 'البراند مش مظبوط.');
  const m = (await db.doc(`${WS}/members/${email}`).get()).data();
  const role = modRole(m, brandId, 'content');
  if (!role) throw new HttpsError('permission-denied', 'مالكش صلاحية على استوديو المحتوى في البراند ده.');
  return { email, name: m?.name || email, role };
}

// ===== استوديو المحتوى جوه المنصة (بدل سيرفر الاستوديو القديم): شوف src/studio/fn.js =====
// صورة بتتحفظ على المنصة ولينكها فيه توكن (معاينة ملف الاستوديو، وصورة الستوري)
const savePic = async (brandId, buf, by) => {
  const token = randomUUID(), path = `studio/${brandId}/${randomUUID()}.jpg`;
  await getStorage().bucket(CHAT_BUCKET).file(path).save(buf, { resumable: false, contentType: 'image/jpeg', metadata: { cacheControl: 'private, max-age=31536000', metadata: { firebaseStorageDownloadTokens: token, by } } });
  return `https://firebasestorage.googleapis.com/v0/b/${CHAT_BUCKET}/o/${encodeURIComponent(path)}?alt=media&token=${token}`;
};
// ستوري الخطة: القالب والجدولة والمتابعة (studio/stories.js)
const fetchPic = async url => {
  const r = await pub.openUrl(pub.sourceUrl(url)), bufs = []; let n = 0;
  const all = (async () => { for await (const c of r.body) { n += c.length; if (n > 15e6) throw new Error('الصورة كبيرة.'); bufs.push(c); } return Buffer.concat(bufs); })();
  return Promise.race([all, new Promise((_, no) => { setTimeout(() => no(new Error('الصورة اتأخرت.')), 25000).unref(); })]);
};
const stories = storyRunner({ db, WS, draw: drawStory, save: savePic, fetchImg: fetchPic, notifyUsers: (...a) => notifyUsers(...a), clearNotices: k => clearNotices(k),
  pub: { accounts: b => pubEngine().accounts(b), schedule: (...a) => pubEngine().schedule(...a), cancel: (...a) => pubEngine().cancel(...a), retry: (...a) => pubEngine().retry(...a), get: async id => (await db.doc(`${WS}/socialPosts/${id}`).get()).data() || null },
  up: { accounts: b => oneupOwned(b), schedule: (...a) => oneupSchedule(...a), cancel: (id, brandId) => oneupCancel({ id, brandId }, { email: 'system' }), refresh: b => oneupRows(b), get: async id => (await db.doc(`${WS}/oneupPosts/${id}`).get()).data() || null } });
export const storyTick = onSchedule({ region: 'europe-west1', schedule: 'every 30 minutes', timeoutSeconds: 540, memory: '1GiB' }, async () => {
  for (const b of await allBrands()) if (b.modules?.content?.stories) await stories.sync(b.id).then(r => { if (r && Object.values(r).some(Boolean)) console.log('stories', b.id, JSON.stringify(r)); }, e => console.error('stories', b.id, e.message));
});
export const studio = onCall({ region: 'europe-west1', timeoutSeconds: 300, memory: '1GiB' }, studioHandler(db, WS, (...a) => notifyUsers(...a), (...a) => autoIdeas(...a), k => clearNotices(k), { sync: (...a) => postResults.sync(...a), link: (...a) => postResults.link(...a) }, savePic, undefined, stories));
// النسخ الخفيفة لملفات الاستوديو (studio/light.js): {brandId, piece أو file (رقم ملف في المكتبة), video}. الملف لازم يكون تبع البراند
export const studioMedia = onCall({ region: 'europe-west1', timeoutSeconds: 900, memory: '4GiB', cpu: 4, concurrency: 1, maxInstances: 4 }, async req => {
  const email = req.auth?.token?.email?.toLowerCase(), { brandId, piece, file, video } = req.data || {};
  if (!email || !req.auth.token.email_verified) throw new HttpsError('unauthenticated', 'لازم تسجّل دخول.');
  const okId = x => typeof x === 'string' && /^[^/]{1,200}$/.test(x) && !/^\.+$/.test(x);
  if (!okId(brandId) || !(okId(piece) || okId(file))) throw new HttpsError('invalid-argument', 'ناقص القطعة أو الملف.');
  const m = (await db.doc(`${WS}/members/${email}`).get()).data();
  if (!modRole(m, brandId, 'content')) throw new HttpsError('permission-denied', 'مالكش صلاحية على استوديو المحتوى في البراند ده.');
  const base = `${WS}/brands/${brandId}/m/studio`; let refs = { files: [], link: '' };
  if (piece) { const v = (await db.doc(`${base}/rows/ideas__${fsKey(piece)}`).get()).data()?.v; if (v) refs = pieceRefs(Object.fromEntries(COLS.map((k, i) => [k, v[i]]))); }
  else { const l = (await db.collection(`${base}/rows`).where('s', '==', 'مكتبة الميديا').get()).docs.map(d => d.data()).sort((a, b) => a.o - b.o), head = l[0]?.v || [], at = k => head.indexOf(k), r = l.slice(1).find(x => String(x.v?.[at('file_id')]) === file)?.v;
    if (r) refs.files = [{ id: file, name: String(r[at('name')] || ''), mime: String(r[at('mime')] || ''), size: Number(r[at('size')]) || 0 }]; }
  const ref = id => db.doc(`${base}/media/${id}`), b = getStorage().bucket(CHAT_BUCKET);
  const io = { relay: brandCall(brandId), sharp: (await import('sharp')).default,
    get: async id => (await ref(id).get()).data() || null, set: (id, d) => ref(id).set(d),
    lock: id => db.runTransaction(async tx => { const d = (await tx.get(ref(id))).data(); if (d?.busy && Date.now() - Date.parse(d.busy) < 15 * 6e4) return false; tx.set(ref(id), { id, busy: new Date().toISOString() }, { merge: true }); return true; }),
    save: async (path, src, type) => { const token = randomUUID(), meta = { contentType: type, metadata: { cacheControl: 'private, max-age=31536000', metadata: { firebaseStorageDownloadTokens: token, by: email } } };
      if (typeof src === 'string') await b.upload(src, { destination: path, resumable: false, ...meta }); else await b.file(path).save(src, { resumable: false, ...meta });
      return `https://firebasestorage.googleapis.com/v0/b/${CHAT_BUCKET}/o/${encodeURIComponent(path)}?alt=media&token=${token}`; } };
  return { docs: await lightMaker(io, brandId)(refs, { who: email, video: video === 'full' ? 'full' : video === true }) };
});
// نتائج المنشورات (studio/results.js): كل يوم الصبح أرقام منشورات كل براند بتتسحب من حساباته المتربطة وتتربط بقطع الاستوديو
const postResults = resultsRunner({ db, WS, fetchPosts: async brandId => {
  const accs = (await db.collection(`${WS}/socialAccounts`).where('brandId', '==', brandId).get()).docs.map(x => ({ key: x.id, ...x.data(), id: x.data().accountId })).filter(a => !a.off && a.net !== 'snapchat');
  const got = await Promise.allSettled(accs.map(a => socRun(a, t => social.accountStats(a, t, 90))));
  return { accounts: accs.length, posts: got.flatMap((r, i) => (r.value?.posts || []).map(p => ({ ...p, acc: accs[i].key }))), errors: got.map((r, i) => r.reason ? `${social.NET_AR[accs[i].net]}: ${r.reason.message}` : null).filter(Boolean) };
} });
export const studioResults = onSchedule({ region: 'europe-west1', schedule: 'every day 06:20', timeZone: 'Asia/Riyadh', timeoutSeconds: 540, memory: '512MiB' }, async () => {
  for (const b of await allBrands()) if (b.modules?.content?.enabled) try { console.log('studioResults', b.id, JSON.stringify(await postResults.sync(b.id, { force: true }))); } catch (e) { console.error('studioResults', b.id, e.message); }
});
// مقترحات المنصة للاستوديو (studio/ideas.js): كل يوم 7:43 الصبح بنشوف مين ميعاده جه (modules.content.ideaEvery، الافتراضي يوم ويوم)
const autoIdeas = ideasRunner({ db, WS, webKey: async () => (await db.doc(`${WS}/secrets/_websearch`).get()).data()?.apiKey || '', notifyUsers: (...a) => notifyUsers(...a),
  ask: async x => { try { return await ai.aiOnce({ cfg: await aiConfig(), ...x }); } catch (e) { console.error('autoIdeas ai', e.message); throw new Error(e?.status ? engineError(e, 'gemini') : e.message); } },
  // البحث عام، فلو البراند مالوش قناة متربطة بنبحث بأي قناة متربطة بالمنصة
  withYoutube: async (brandId, fn) => {
    const all = (await db.collection(`${WS}/socialAccounts`).where('net', '==', 'youtube').get()).docs.map(d => ({ key: d.id, ...d.data() })).filter(a => !a.off);
    const a = all.find(x => x.brandId === brandId) || all[0]; if (!a) throw new Error('مفيش قناة يوتيوب متربطة نبحث بيها (الإدارة ← حسابات السوشيال).');
    return socRun(a, tok => fn(tok.accessToken));
  } });
export const studioIdeas = onSchedule({ region: 'europe-west1', schedule: 'every day 07:43', timeZone: 'Asia/Riyadh', timeoutSeconds: 540, memory: '512MiB' }, async () => {
  for (const b of await allBrands()) {
    const cfg = ideaCfg(b); if (!b.modules?.content?.enabled || !cfg.on) continue;
    const last = (await db.doc(`${WS}/brands/${b.id}/m/studio/meta/autoIdeas`).get()).data()?.at;
    if (ideasDue(last, cfg.every)) try { console.log('studioIdeas', b.id, JSON.stringify(await autoIdeas(b.id))); } catch (e) { console.error('studioIdeas', b.id, e.message); }
  }
});
// خطة الشهر على جوجل شيت (توليد وسحب): شوف src/studio/sheet.js
export const planSheet = onCall({ region: 'europe-west1', timeoutSeconds: 300 }, planSheetHandler(db, WS));

// جدولة منشور على حسابات البراند في OneUp وتسجيله (من تاب «النشر» ومن ستوري الخطة)
async function oneupSchedule(d, who) {
  const owned = await oneupOwned(d.brandId);
  let jobs;
  try { jobs = oneupApi.buildSchedule(d, owned); } catch (e) { throw new HttpsError('invalid-argument', e.message); }
  const key = await oneupKey(), postIds = [], errors = [];
  for (const j of jobs) {
    try { postIds.push(...((await oneupApi.call(j.path, { apiKey: key, ...j.params }, { method: 'POST' })).post_ids || []).map(String)); }
    catch (e) { errors.push(e.message); }
  }
  const names = owned.filter(a => (d.accountIds || []).map(String).includes(a.id)).map(a => `${a.network} ${a.name}`);
  const rec = { brandId: d.brandId, by: who.email, byName: who.name, at: new Date().toISOString(), when: jobs[0].params.scheduled_date_time,
    draft: !!d.draft, kind: d.kind || 'text', title: String(d.title || '').slice(0, 100), text: String(d.text || '').slice(0, 500),
    accounts: names, postIds, status: Object.fromEntries(postIds.map(p => [p, d.draft ? 'Draft' : 'Scheduled'])), errors, ref: String(d.ref || '').slice(0, 120) || null };
  const saved = postIds.length && await db.collection(`${WS}/oneupPosts`).add(rec);
  await db.collection(`${WS}/events`).add({ type: 'brand', brandId: d.brandId, by: who.email, at: new Date(),
    text: `OneUp: ${d.draft ? 'مسودة' : 'جدولة'} ${rec.when} على ${names.join('، ')}${errors.length ? ' (فيه أخطاء)' : ''}` });
  if (!postIds.length) throw new HttpsError('failed-precondition', errors.join(' | ') || 'OneUp مارجّعش أرقام منشورات.');
  return { postIds, errors, id: saved?.id || null };
}
async function oneupCancel(d, who) {
  const id = String(d.id || ''), ref = /^[A-Za-z0-9]{10,40}$/.test(id) ? db.doc(`${WS}/oneupPosts/${id}`) : null, p = ref && (await ref.get()).data();
  if (!p || p.brandId !== d.brandId) throw new HttpsError('not-found', 'المنشور مش موجود.');
  if (!Object.values(p.status || {}).some(oneupApi.canCancel)) throw new HttpsError('failed-precondition', 'المنشور ده نزل أو اتلغى خلاص.');
  const r = await oneupApi.cancelPosts(await oneupKey(), p.status);
  await ref.update({ status: r.status });
  if (r.errors.length) throw new HttpsError('failed-precondition', r.errors.join(' | '));
  await db.collection(`${WS}/events`).add({ type: 'brand', brandId: d.brandId, by: who.email, at: new Date(), text: `OneUp: إلغاء منشور ${p.when} على ${(p.accounts || []).join('، ')}` });
  return { ok: true };
}
// آخر منشورات البراند على OneUp، بعد تحديث حالة اللي لسه متجدول
async function oneupRows(brandId) {
  const snap = await db.collection(`${WS}/oneupPosts`).where('brandId', '==', brandId).get();
  const rows = snap.docs.map(x => ({ id: x.id, ref: x.ref, ...x.data() })).sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, 40);
  // تحديث حالة اللي لسه متجدول (طلب واحد لكل الأرقام)
  const open = rows.filter(r => Object.values(r.status || {}).some(s => /^scheduled$/i.test(s))).flatMap(r => r.postIds || []);
  if (open.length) {
    try {
      const st = oneupApi.statusMap((await oneupApi.call('getscheduledpostsbyid', { apiKey: await oneupKey(), 'post_ids[]': open.slice(0, 100) })).data);
      for (const r of rows) {
        const next = { ...(r.status || {}) };
        let changed = false;
        for (const p of r.postIds || []) if (st[p] && st[p] !== next[p]) { next[p] = st[p]; changed = true; }
        if (changed) { r.status = next; await r.ref.update({ status: next }); }
      }
      const failed = rows.filter(r => !r.errors?.length).flatMap(r => Object.entries(r.status || {}).filter(([, s]) => /^failed$/i.test(s)).map(([p]) => p));
      if (failed.length) { const why = await oneupApi.failReasons(await oneupKey(), failed);
        for (const r of rows) { const l = [...new Set((r.postIds || []).map(p => why[p]).filter(Boolean))]; if (l.length && !r.errors?.length) { r.errors = l; await r.ref.update({ errors: l }); } } }
    } catch (e) { console.warn('oneup status', e.message); }
  }
  return rows;
}
export const oneup = onCall({ region: 'europe-west1', timeoutSeconds: 120 }, async req => {
  const d = req.data || {}, act = String(d.action || '');
  try {
    // ─── الإدارة (مدير النظام) ───
    if (['status', 'saveKey', 'refresh', 'assign'].includes(act)) {
      const email = await requireAdmin(req.auth);
      if (act === 'saveKey') {
        const k = String(d.apiKey || '').trim();
        if (k.length < 10 || k.length > 200 || /\s/.test(k)) throw new HttpsError('invalid-argument', 'المفتاح شكله مش مظبوط.');
        const r = await oneupRefresh(k); // بيجرّبه الأول، ولو غلط مابيتحفظش
        await oneupKeyRef.set({ apiKey: k, by: email, at: new Date() });
        await oneupStatRef.set({ hasKey: true }, { merge: true });
        await db.collection(`${WS}/events`).add({ type: 'brand', text: `OneUp: اتربط (${r.accounts} حساب في ${r.categories} مجموعة)`, by: email, at: new Date() });
        return r;
      }
      if (act === 'refresh') return await oneupRefresh(await oneupKey());
      if (act === 'assign') {
        const off = !!d.off, brandId = off ? null : (String(d.brandId || '').slice(0, 40) || null);
        if (brandId && !(await db.doc(`${WS}/brands/${brandId}`).get()).exists) throw new HttpsError('not-found', 'البراند مش موجود.');
        const batch = db.batch();
        let label;
        if (d.categoryId) {
          const cid = String(d.categoryId).replace(/[^\w-]/g, '').slice(0, 40);
          const c = await db.doc(`${WS}/oneupCats/${cid}`).get();
          if (!c.exists) throw new HttpsError('not-found', 'المجموعة مش موجودة.');
          batch.set(c.ref, { brandId, off }, { merge: true });
          for (const a of (await db.collection(`${WS}/oneupAccounts`).where('categoryId', '==', cid).get()).docs) batch.set(a.ref, { brandId, off }, { merge: true });
          label = 'مجموعة ' + c.data().name;
        } else {
          const aid = String(d.accountId || '').replace(/[^\w.-]/g, '').slice(0, 80);
          const a = aid && await db.doc(`${WS}/oneupAccounts/${aid}`).get();
          if (!a?.exists) throw new HttpsError('not-found', 'الحساب مش موجود.');
          batch.set(a.ref, { brandId, off }, { merge: true });
          label = `${oneupApi.netName(a.data().type)} ${a.data().name}`;
        }
        await batch.commit();
        await db.collection(`${WS}/events`).add({ type: 'brand', text: `OneUp ${label}: ${off ? 'مش محتاجه' : brandId ? 'اتربط ببراند ' + brandId : 'من غير براند'}`, by: email, at: new Date() });
        return { ok: true };
      }
      // status
      const s = (await oneupStatRef.get()).data() || {};
      const cats = (await db.collection(`${WS}/oneupCats`).get()).docs.map(x => ({ id: x.id, ...x.data() })).filter(c => !c.gone);
      const accts = (await db.collection(`${WS}/oneupAccounts`).get()).docs.map(x => ({ id: x.id, ...x.data(), network: oneupApi.netName(x.data().type) })).filter(a => !a.gone);
      return { hasKey: !!s.hasKey, lastSync: s.lastSync || null, lastError: s.lastError || null,
        categories: cats.map(c => ({ id: c.id, name: c.name, paused: !!c.paused, brandId: c.brandId || null, off: !!c.off, accounts: accts.filter(a => a.categoryId === c.id) })) };
    }

    // ─── الاستوديو (لكل براند لوحده) ───
    const who = await contentRole(req.auth, d.brandId);
    if (act === 'accounts') return { accounts: await oneupOwned(d.brandId), canSchedule: ['approver', 'manager'].includes(who.role) };
    if (act === 'schedule') {
      if (!['approver', 'manager'].includes(who.role)) throw new HttpsError('permission-denied', 'الجدولة للمعتمد أو مدير الاستوديو.');
      return await oneupSchedule(d, who);
    }
    if (act === 'cancel') {
      if (!['approver', 'manager'].includes(who.role)) throw new HttpsError('permission-denied', 'الإلغاء للمعتمد أو مدير الاستوديو.');
      return await oneupCancel(d, who);
    }
    if (act === 'posts') {
      const rows = await oneupRows(d.brandId);
      return { canSchedule: ['approver', 'manager'].includes(who.role), posts: rows.map(({ ref, ...r }) => ({ ...r, canCancel: Object.values(r.status || {}).some(oneupApi.canCancel), statusAr: Object.values(r.status || {}).map(oneupApi.statusAr) })) };
    }
    throw new HttpsError('invalid-argument', 'طلب مش معروف.');
  } catch (e) {
    if (e instanceof HttpsError) throw e;
    if (['saveKey', 'refresh'].includes(act)) await oneupStatRef.set({ status: 'error', lastError: e.message, lastTry: new Date().toISOString() }, { merge: true }).catch(() => {});
    throw new HttpsError('failed-precondition', e.message);
  }
});

// ─────────── السوشيال (قسم inbox): ربط مباشر لكل منصة، وأرقام ومنشورات وتعليقات ورسائل حسابات البراند ───────────
// كل حساب (صفحة/قناة) في socialAccounts/<منصة>_<رقم> متعلّم عليه البراند بتاعه، وتوكنه في secrets/_social_<منصة>_<رقم>.
// الأرقام بتتحفظ 3 ساعات في brands/<b>/socialCache/<أيام> (السيرفر بس). التعليقات والرسائل مابتتخزنش عندنا، بتتقري وقت الفتح.
const SOCIAL_FRESH = 3 * 36e5;
const socKey = (net, id) => `${net}_${String(id).replace(/[^\w.-]/g, '')}`;
const socTok = key => db.doc(`${WS}/secrets/_social_${key}`);
const socCfg = db.doc(`${WS}/adPlatforms/_social`);
async function socialFinish(st, code) {
  const conn = st.platform.slice(7);
  let list = await social.connect(conn, code, await adSecret(social.CONNECT[conn].app));
  const scope = st.scope || null, all = scope ? (await db.collection(`${WS}/socialAccounts`).get()).docs.map(d => ({ key: d.id, ...d.data() })) : [];
  if (scope) {
    // ربط مالك براند: حساب بتاع براند تاني مابيتلمسش ولا توكنه بيتغيّر
    const n = list.length; list = list.filter(a => claim(all.find(x => x.key === socKey(a.net, a.id)), scope) !== 'taken');
    if (!list.length) throw new Error(n ? 'الحسابات اللي على الدخول ده متربطة ببراند تاني. كلّم مدير النظام.' : 'الدخول ده مالوش حسابات.');
  }
  for (const a of list) {
    const key = socKey(a.net, a.id), ref = db.doc(`${WS}/socialAccounts/${key}`), prev = (await ref.get()).data();
    if (scope) {
      // حساب واحد من المنصة دي ومفيش غيره للبراند = بيتنسب له على طول، وغير كده المالك يختار
      const only = prev?.brandId === scope || (list.filter(x => x.net === a.net).length === 1 && !all.some(x => x.net === a.net && x.brandId === scope));
      await socTok(key).set({ ...a.token, by: st.by, at: new Date() });
      await ref.set({ net: a.net, accountId: a.id, name: a.name, lastError: null, connectedAt: new Date().toISOString(), by: st.by, conn, canPublish: a.canPublish ?? null, ...(prev?.brandId ? {} : { via: scope }),
        ...(only ? { brandId: scope, off: false } : prev ? {} : { brandId: null, off: false }), ...(only && prev?.direct === undefined && pub.canPublish({ net: a.net, canPublish: a.canPublish ?? null }) ? { direct: true } : {}) }, { merge: true });
      continue;
    }
    await socTok(key).set({ ...a.token, by: st.by, at: new Date() });
    await ref.set({ net: a.net, accountId: a.id, name: a.name, lastError: null, connectedAt: new Date().toISOString(), by: st.by, conn, canPublish: a.canPublish ?? null, ...(prev ? {} : { brandId: null, off: false }) }, { merge: true });
  }
  await db.collection(`${WS}/events`).add({ type: 'brand', ...(scope ? { brandId: scope } : {}), text: `السوشيال: اتربط ${list.map(a => `${social.NET_AR[a.net]} ${a.name}`).join('، ')}`, by: st.by, at: new Date() });
  return list.length;
}
// ينفّذ بتوكن الحساب (بيتجدد لوحده)، ولو الربط وقع السبب بيظهر لمدير النظام في الإدارة
async function socRun(a, fn) {
  const ref = db.doc(`${WS}/socialAccounts/${a.key}`);
  try {
    const saved = (await socTok(a.key).get()).data(); if (!saved?.accessToken) throw new social.SocialError('الحساب محتاج يتربط تاني.', 'auth');
    const { refreshed, ...tok } = await social.freshToken(a.net, saved, saved.refreshToken ? await adSecret(social.CONNECT[social.connFor(a)].app) : null);
    if (refreshed) await socTok(a.key).set(tok, { merge: true });
    const out = await fn(tok); if (a.lastError) await ref.set({ lastError: null }, { merge: true }); return out;
  } catch (e) { if (e.kind === 'auth') await ref.set({ lastError: e.message }, { merge: true }).catch(() => {}); throw e; }
}
export const socialConnect = onCall({ region: 'europe-west1' }, async req => {
  const d = req.data || {}, act = String(d.action || 'status'), scope = d.scope ? String(d.scope) : null;
  const email = scope ? (await requireConnector(req.auth, scope)).email : await requireAdmin(req.auth);
  // من شاشة البراند: حسابات البراند ده بس، وإعدادات تطبيقات المنصة لمدير النظام
  if (scope && !['status', 'start', 'assign', 'direct', 'remove'].includes(act)) throw new HttpsError('permission-denied', 'الإعداد ده لمدير النظام بس.');
  const connId = () => { const c = String(d.conn || ''); if (!Object.hasOwn(social.CONNECT, c)) throw new HttpsError('invalid-argument', 'المنصة مش معروفة.'); return c; };
  const accRef = async () => { const k = String(d.key || ''); if (!/^[a-z]+_[\w.-]{1,100}$/.test(k)) throw new HttpsError('invalid-argument', 'الحساب مش مظبوط.'); const ref = db.doc(`${WS}/socialAccounts/${k}`), s = await ref.get(); if (!s.exists || (scope && !visibleTo(s.data(), scope))) throw new HttpsError('not-found', 'الحساب مش موجود.');
    if (scope && act !== 'direct' && s.data().via !== scope) throw new HttpsError('permission-denied', 'الحساب ده رابطه مدير النظام. كلّمه لو محتاج تغيّره.'); return { ref, x: s.data(), k }; };
  if (act === 'config') {
    const v = String(d.configId || '').trim(); if (!/^\d{6,30}$/.test(v)) throw new HttpsError('invalid-argument', 'رقم التكوين أرقام بس.');
    const f = social.CONNECT[d.conn ? connId() : 'meta'].needsConfig; if (!f) throw new HttpsError('invalid-argument', 'المنصة دي مالهاش رقم تكوين.');
    await socCfg.set({ [f]: v }, { merge: true }); return { ok: true };
  }
  // «المنصة وافقت»: تيك توك على صلاحية النشر، وسناب على التطبيق
  if (act === 'flag') {
    const f = String(d.flag || ''); if (!['ttPublish', 'snapReady'].includes(f)) throw new HttpsError('invalid-argument', 'طلب مش معروف.');
    await socCfg.set({ [f]: !!d.on }, { merge: true }); return { ok: true };
  }
  if (act === 'verifyMedia') {
    try { await pub.verifyTiktokUrl(adsApi.AD_PLATFORMS.tiktok.clientId, await adSecret('tiktok'), x => socCfg.set(x, { merge: true })); } catch (e) { throw new HttpsError('failed-precondition', e.message); }
    await socCfg.set({ ttVerified: true }, { merge: true }); return { ok: true };
  }
  // الحساب ده بينشر من المنصة مباشرة ولا من OneUp
  if (act === 'direct') {
    const { ref, x } = await accRef(), on = !!d.on;
    if (on && !pub.canPublish(x)) throw new HttpsError('failed-precondition', 'الربط الحالي مافيهوش صلاحية النشر. جدّد الربط الأول.');
    await ref.set({ direct: on }, { merge: true });
    await db.collection(`${WS}/events`).add({ type: 'brand', brandId: x.brandId || null, text: `السوشيال ${social.NET_AR[x.net]} ${x.name}: النشر بقى ${on ? 'من المنصة مباشرة' : 'عن طريق OneUp'}`, by: email, at: new Date() });
    return { ok: true };
  }
  if (act === 'start') {
    const c = connId(), cfg = (await socCfg.get()).data() || {}, flag = social.CONNECT[c].needsFlag;
    if (flag && !cfg[flag]) throw new HttpsError('failed-precondition', 'المنصة لسه ماوافقتش على التطبيق.');
    if (!(await adAppRef(social.CONNECT[c].app).get()).data()?.clientSecret) throw new HttpsError('failed-precondition', scope ? 'تطبيق المنصة دي لسه مش متجهّز. كلّم مدير النظام.' : 'سيكرت التطبيق مش متحفوظ. لزقه الأول من «حسابات الإعلانات».');
    const nonce = randomBytes(18).toString('hex');
    let url; try { url = social.authUrl(c, nonce, { configId: cfg[social.CONNECT[c].needsConfig], ttPublish: !!cfg.ttPublish }); } catch (e) { throw new HttpsError('failed-precondition', e.message); }
    await db.doc(`${WS}/secrets/_oauth_${nonce}`).set({ platform: 'social:' + c, brandId: 'all', scope, by: email, exp: Date.now() + 15 * 60e3 });
    return { url };
  }
  if (act === 'assign') {
    const { ref, x } = await accRef(), off = !scope && !!d.off, brandId = scope ? (d.on === true ? scope : null) : off ? null : (String(d.brandId || '').slice(0, 40) || null);
    if (brandId && !(await db.doc(`${WS}/brands/${brandId}`).get()).exists) throw new HttpsError('not-found', 'البراند مش موجود.');
    await ref.set({ off, brandId, ...(scope && brandId && x.direct === undefined && pub.canPublish(x) ? { direct: true } : {}) }, { merge: true });
    await db.collection(`${WS}/events`).add({ type: 'brand', text: `السوشيال ${social.NET_AR[x.net]} ${x.name}: ${off ? 'مش محتاجه' : brandId ? 'اتربط ببراند ' + brandId : 'من غير براند'}`, by: email, at: new Date() });
    return { ok: true };
  }
  if (act === 'remove') {
    const { ref, x, k } = await accRef(); await socTok(k).delete(); await ref.delete();
    await db.collection(`${WS}/events`).add({ type: 'brand', ...(scope ? { brandId: scope } : {}), text: `السوشيال: اتفصل ${social.NET_AR[x.net]} ${x.name}`, by: email, at: new Date() });
    return { ok: true };
  }
  const accts = (await db.collection(`${WS}/socialAccounts`).get()).docs.map(x => ({ key: x.id, ...x.data() })), cfg = (await socCfg.get()).data() || {};
  // المنصة اللي لسه ماوافقتش على تطبيقنا: حسابات البراند عليها ماشية عن طريق OneUp لحد ما توافق
  const viaOneup = scope ? await oneupOwned(scope) : [];
  if (scope) return { conns: await Promise.all(Object.entries(social.CONNECT).map(async ([id, c]) => ({ id, name: c.name,
    oneup: c.needsFlag && !cfg[c.needsFlag] ? viaOneup.filter(a => c.nets.includes(oneupApi.netKey(a.type))).map(a => a.name) : [],
    ready: !!(await adAppRef(c.app).get()).data()?.clientSecret && (!c.needsConfig || !!cfg[c.needsConfig]) && (!c.needsFlag || !!cfg[c.needsFlag]),
    accounts: accts.filter(a => social.connFor(a) === id && visibleTo(a, scope)).map(a => ({ key: a.key, net: a.net, name: a.name, on: a.brandId === scope && !a.off, own: a.via === scope, connectedAt: a.connectedAt || null, lastError: a.lastError || null, direct: !!a.direct, canPublish: pub.canPublish(a) })) }))) };
  return { metaConfigId: cfg.metaConfigId || null, metaPerms: social.META_PERMS, ttPublish: !!cfg.ttPublish, ttVerified: !!cfg.ttVerified, snapReady: !!cfg.snapReady, conns: await Promise.all(Object.entries(social.CONNECT).map(async ([id, c]) => ({ id, name: c.name, needsConfig: !!c.needsConfig, configId: cfg[c.needsConfig] || null, perms: social.PERMS[id] || null, needsFlag: c.needsFlag || null,
    hasSecret: !!(await adAppRef(c.app).get()).data()?.clientSecret,
    accounts: accts.filter(a => social.connFor(a) === id).map(a => ({ key: a.key, net: a.net, name: a.name, brandId: a.brandId || null, off: !!a.off, connectedAt: a.connectedAt || null, lastError: a.lastError || null, direct: !!a.direct, canPublish: pub.canPublish(a) })) }))) };
});

// ─────────── النشر المباشر على السوشيال (بديل OneUp لكل حساب متفعّل عليه): شوف social-publish.js ───────────
// مهمة النشر باليد اتقفلت أو رجعت مفتوحة ← حالة المنشور نفسه في «النشر»
const handMark = async (t, to) => { if (t.ref?.kind === 'socialHand') await pubEngine().handMark(t, to).catch(e => console.error('handMark', e.message)); };
const pubEngine = () => pub.publisher({ db, WS, bucket: () => getStorage().bucket(CHAT_BUCKET), token: a => socRun(a, async t => t), notify: (...a) => notifyUsers(...a), clear: k => clearNotices(k),
  log: (brandId, by, text) => db.collection(`${WS}/events`).add({ type: 'brand', brandId, by, at: new Date(), text }).catch(e => console.warn('publish log', e.message)) });
export const socialPublish = onCall({ region: 'europe-west1', timeoutSeconds: 540, memory: '1GiB' }, async req => {
  const d = req.data || {}, act = String(d.action || ''), who = await contentRole(req.auth, d.brandId), canSchedule = ['approver', 'manager'].includes(who.role), E = pubEngine();
  if (act === 'accounts') return { canSchedule, accounts: (await E.accounts(d.brandId)).map(a => ({ key: a.key, net: a.net, network: social.NET_AR[a.net], name: a.name, hand: !!a.hand })) };
  if (act === 'posts') return { canSchedule, posts: await E.list(d.brandId) };
  if (!canSchedule) throw new HttpsError('permission-denied', 'الجدولة للمعتمد أو مدير الاستوديو.');
  const id = String(d.id || '');
  if (act !== 'schedule' && !/^[A-Za-z0-9]{10,40}$/.test(id)) throw new HttpsError('invalid-argument', 'المنشور مش محدد.');
  try {
    if (act === 'schedule') return await E.schedule(d, who);
    if (act === 'cancel') await E.cancel(id, d.brandId);
    else if (act === 'resume') await E.resume(id, d.brandId, d.when);
    else if (act === 'retry') await E.retry(id, d.brandId);
    else throw new Error('طلب مش معروف.');
    return { ok: true };
  } catch (e) { throw new HttpsError('failed-precondition', e.message); }
});
export const socialPublishTick = onSchedule({ region: 'europe-west1', schedule: 'every 2 minutes', timeoutSeconds: 540, memory: '1GiB' }, async () => { await pubEngine().tick(); });

export const socialDash = onCall({ region: 'europe-west1', timeoutSeconds: 180 }, async req => {
  const d = req.data || {}, act = String(d.action || ''), brandId = String(d.brandId || '');
  const email = req.auth?.token?.email?.toLowerCase();
  if (!email || !req.auth.token.email_verified) throw new HttpsError('unauthenticated', 'لازم تسجّل دخول.');
  if (!/^[a-z0-9][a-z0-9-]{0,40}$/.test(brandId)) throw new HttpsError('invalid-argument', 'البراند مش مظبوط.');
  const m = (await db.doc(`${WS}/members/${email}`).get()).data(), role = modRole(m, brandId, 'inbox');
  if (!role) throw new HttpsError('permission-denied', 'مالكش صلاحية على قسم السوشيال في البراند ده.');
  const canReply = ['agent', 'manager'].includes(role) && !(m.isOwner && !m.isAdmin);
  const owned = (await db.collection(`${WS}/socialAccounts`).where('brandId', '==', brandId).get()).docs.map(x => ({ key: x.id, ...x.data(), id: x.data().accountId })).filter(a => !a.off && a.net !== 'snapchat'); // سناب مربوط للنشر بس، وأرقامه من البروفايل العام أو OneUp
  const accounts = owned.map(a => ({ key: a.key, net: a.net, name: a.name }));
  const run = socRun;
  const pick = nets => { const a = owned.find(x => x.key === String(d.key || '')); if (!a || !nets.includes(a.net)) throw new HttpsError('invalid-argument', 'الحساب مش تبع البراند ده.'); return a; };
  const textOf = max => { if (!canReply) throw new HttpsError('permission-denied', 'الرد لخدمة العملاء ومدير القسم.'); const t = String(d.text || '').trim(); if (!t) throw new HttpsError('invalid-argument', 'اكتب الرد.'); if (t.length > max) throw new HttpsError('invalid-argument', `الرد أطول من ${max} حرف.`); return t; };
  const log = text => db.collection(`${WS}/events`).add({ type: 'brand', brandId, by: email, at: new Date(), text }).catch(e => console.warn('social log', e.message)); // الرد اتبعت خلاص؛ السجل مايوقعهوش
  try {
    if (act === 'stats') {
      const days = social.DAYS.includes(+d.days) ? +d.days : 30, ref = db.doc(`${WS}/brands/${brandId}/socialCache/d${days}`);
      const cfg = (await db.doc(`${WS}/brands/${brandId}`).get()).data()?.modules?.inbox || {};
      const up = await oneupOwned(brandId), upKey = up.length ? (await oneupKeyRef.get()).data()?.apiKey : null;
      const snap = upKey && !owned.some(a => a.net === 'snapchat') ? up.filter(a => oneupApi.netKey(a.type) === 'snapchat') : [];
      const pub = [['snapchat', cfg.snapUser], ['tiktok', cfg.tiktokUser], ['instagram', cfg.instagramUser]].filter(([n, u]) => u && !owned.some(a => a.net === n) && !(n === 'snapchat' && snap.length));
      const ids = [...owned.map(a => a.key + (a.connectedAt || '')), ...pub.flat(), ...snap.map(a => 'oneup' + a.id + (cfg.snapUser || ''))].sort().join(), saved = (await ref.get()).data(), age = saved ? Date.now() - Date.parse(saved.at) : Infinity;
      // «حدّث» بيسأل المنصات تاني لو عدّى 10 دقايق على الأقل
      if (saved && saved.ids === ids && age < (d.fresh ? 6e5 : SOCIAL_FRESH)) return { days, at: saved.at, accounts: JSON.parse(saved.json) };
      const list = await Promise.all([
        ...owned.map(a => run(a, t => social.accountStats(a, t, days)).then(r => ({ key: a.key, net: a.net, name: a.name, ...r })).catch(e => ({ key: a.key, net: a.net, name: a.name, followers: null, metrics: {}, posts: [], error: e.message }))),
        ...pub.map(([n, u]) => social.publicStats(n, u)),
        ...snap.map(a => social.snapOneup(a, { apiKey: upKey, user: snap.length === 1 ? cfg.snapUser : null, others: up.filter(x => x.id !== a.id).map(x => x.name) }, days)) ]);
      const got = list.filter(Boolean), at = new Date().toISOString();
      if (got.length && !got.some(a => a.error && !a.public)) await ref.set({ at, ids, json: JSON.stringify(got) }).catch(e => console.warn('socialCache', e.message));
      return { days, at, accounts: got };
    }
    if (act === 'comments') {
      const list = owned.filter(a => social.COMMENT_NETS.includes(a.net)), got = await Promise.allSettled(list.map(a => run(a, t => social.accountComments(a, t))));
      return { canReply, accounts, posts: got.flatMap((r, i) => (r.value || []).map(p => ({ ...p, net: list[i].net, key: list[i].key }))), errors: got.map((r, i) => r.reason ? `${social.NET_AR[list[i].net]}: ${r.reason.message}` : null).filter(Boolean) };
    }
    if (act === 'replyComment') {
      const a = pick(social.COMMENT_NETS), text = textOf(1000);
      await run(a, t => social.replyComment(a, t, { postId: d.postId, commentId: d.commentId, text }));
      await log(`السوشيال: رد على تعليق في ${social.NET_AR[a.net]}`); return { ok: true };
    }
    if (act === 'conversations') {
      const a = pick(social.MSG_NETS), after = String(d.after || '').slice(0, 500);
      return { canReply, ...(await run(a, t => social.conversations(a, t, { after }))) };
    }
    if (act === 'messages') { const a = pick(social.MSG_NETS); return { items: await run(a, t => social.messages(a, t, String(d.id || ''))) }; }
    if (act === 'sendMessage') {
      const a = pick(social.MSG_NETS), text = textOf(1000);
      await run(a, t => social.sendMessage(a, t, String(d.id || ''), text));
      await log(`السوشيال: رد على رسالة في ${social.NET_AR[a.net]}`); return { ok: true };
    }
    throw new HttpsError('invalid-argument', 'طلب مش معروف.');
  } catch (e) {
    if (e instanceof HttpsError) throw e;
    throw new HttpsError('failed-precondition', e.message, { kind: e.kind || null });
  }
});

// ─────────── متابعة المهام وملخص الصبح (من غير AI) ───────────
export const taskFollowup = onSchedule({ region: 'europe-west1', schedule: 'every day 09:00', timeZone: 'Asia/Riyadh', timeoutSeconds: 300 }, async () => {
  const today = riyadhDay();
  // مهام خطة المحتوى بمواعيدها (كتابة/مراجعة/اعتماد/تصوير/تصميم) بتتظبط على وضع الاستوديو الأول، وبعدها التذكيرات زي أي مهمة
  await studioDaily({ db, WS, notifyUsers, clearNotices }, today).catch(e => console.warn('studioDaily', e.message));
  const ts = (await db.collection(`${WS}/tasks`).where('done', '==', false).get()).docs.map(d => ({ id: d.id, ...d.data() }));
  // مفيش مهمة مفتوحة من غير ميعاد: اللي نزلت من غيره (من أي مكان) بتاخد ميعادها من القواعد، وصاحبها بيوصله تنبيه واحد
  const [general, rb] = await Promise.all([taskRules(), allBrands()]), rulesOf = t => dueRules(general, rb.find(b => b.id === t.brandId)?.taskRules);
  const filled = new Map();
  for (const f of fillDue(ts, rulesOf, today)) {
    try { await db.doc(`${WS}/tasks/${f.id}`).update({ due: f.due, dueAuto: true }); } catch (e) { console.warn('fillDue', f.id, e.message); continue; }
    ts.find(t => t.id === f.id).due = f.due; filled.set(f.assignee, [...(filled.get(f.assignee) || []), f]);
  }
  for (const [e, l] of filled) await notifyUsers([e], { type: 'task', key: 'taskdates:' + today, title: l.length === 1 ? `📅 اتحدد ميعاد: ${l[0].title}` : `📅 اتحدد ميعاد لـ ${l.length} مهام عندك`, body: l.slice(0, 12).map(f => `• ${f.title} (لحد ${f.due})`).join('\n') + (l.length > 12 ? `\nو${l.length - 12} كمان في صفحتي.` : ''), long: true, link: '#/all/mytasks' }, { email: 'system', name: 'المنصة' }).catch(x => console.warn('fillDue notice', x.message));
  const { notes, mark } = ai.taskFollowups(ts, today, t => fixedDue(t) || filled.get(t.assignee)?.some(f => f.id === t.id) ? 0 : rulesOf(t).remind);
  for (const n of notes) await notifyUsers(n.to, { type: 'task', key: n.key, title: n.title, body: n.body, link: n.boss ? '#/all/tasks' : '#/all/mytasks' }, { email: 'system', name: 'المنصة' }).catch(e => console.warn('taskFollowup', e.message));
  for (const id of mark) await db.doc(`${WS}/tasks/${id}`).set({ overdueNotified: true }, { merge: true });
  // نفس التذكير في «🤖 تذكيراتي» ككارت مهمة (من غير push تاني)، والمتأخر 3 أيام يتصعّد لمدير البراند
  const members = (await db.collection(`${WS}/members`).get()).docs.map(d => ({ email: d.id, ...d.data() }));
  for (const t of ts) {
    if (t.done || t.cancelled || !t.assignee || !/^\d{4}-\d{2}-\d{2}$/.test(t.due || '') || t.due > today) continue;
    const late = chat.lateDays(t.due, today);
    try {
      await postReminder(t.assignee, t, chat.reminderText(late ? 'late' : 'due', t, { late }), { push: false });
      if (late && mark.includes(t.id) && t.by && t.by !== t.assignee && t.by !== 'system') await postReminder(t.by, t, chat.reminderText('lateBoss', t, { late }), { push: false });
      if (late >= chat.ESCALATE_AFTER && !t.escalatedAt) {
        const to = chat.escalationTargets(members, t);
        for (const e of to) await postReminder(e, t, chat.reminderText('escalate', t, { late }));
        await db.doc(`${WS}/tasks/${t.id}`).set({ escalatedAt: new Date(), escalatedTo: to }, { merge: true });
      }
    } catch (e) { console.warn('taskFollowup chat', t.id, e.message); }
  }
  console.log('taskFollowup', today, notes.length);
});

// شغل اتعتمد وماكملش نزول في مكانه أو نسخة على الدرايف (الصفحة اتقفلت، أو الدرايف ماردّش): بيكمّل لوحده
export const taskDrive = onSchedule({ region: 'europe-west1', schedule: 'every 10 minutes', timeoutSeconds: 540, memory: '512MiB' }, async () => {
  const tell = (t, title, body) => notifyUsers([t.approvedBy], { type: 'task', key: 'taskland:' + t.id, title: `${title}: ${t.title}`, body, link: '#/all/mytasks/task-' + t.id, brandId: t.brandId }, { email: 'system', name: 'المنصة' });
  await landing.sweep({ ask: t => tell(t, '📍 حدد مكان الشغل المعتمد', 'افتح المهمة واختار ينزل فين.'), stuck: t => tell(t, '☁️ الشغل نزل ونسخته ماوصلتش الدرايف', t.error) });
});

export const morningBrief = onSchedule({ region: 'europe-west1', schedule: 'every day 08:00', timeZone: 'Asia/Riyadh', timeoutSeconds: 540, memory: '512MiB' }, async () => {
  const today = riyadhDay(), yday = riyadhDay(Date.now() - 864e5);
  const [members, brands] = await Promise.all([allMembers(), allBrands()]);
  const leaders = members.filter(m => ai.canUseAssistant(m) && !m.disabled);
  if (!leaders.length) return;
  const stats = {};
  for (const b of brands) {
    const s = stats[b.id] = { name: b.name || b.id, currency: b.currency || 'SAR' };
    const on = id => b.modules?.[id]?.enabled === true;
    try {
      const st = new Date(Date.parse(yday + 'T00:00:00+03:00')).toISOString(), en = new Date(Date.parse(today + 'T00:00:00+03:00')).toISOString();
      const os = (await db.collection(`${WS}/brands/${b.id}/orders`).where('createdAt', '>=', st).where('createdAt', '<', en).select('status', 'total').get()).docs.map(d => d.data());
      const d = ai.ordersDigest(os); s.orders = d.orders; s.sales = d.sales;
    } catch (e) { console.warn('brief orders', b.id, e.message); }
    if (on('csbot')) try {
      const es = (await db.collection(`${csBase(b.id)}/escalations`).where('status', 'in', ['open', 'assigned']).limit(200).get()).docs.map(d => d.data());
      s.escalations = es.length; s.overdueEscalations = es.filter(e => Date.parse(e.dueAt) < Date.now()).length;
    } catch (e) { console.warn('brief csbot', b.id, e.message); }
    if (on('products')) try {
      const base = `${WS}/brands/${b.id}/m/products`;
      const [cfg, its] = await Promise.all([journeyCfg(b.id), db.collection(`${base}/items`).select('name', 'sku', 'status', 'journey', 'deleted', 'qty', 'createdAt').get()]);
      s.stuck = ai.productsDigest(cfg, its.docs.map(d => ({ id: d.id, ...d.data() })), [], { where: (c, x) => J.whereIs(c, x, {}), since: J.since }).stuckCount;
    } catch (e) { console.warn('brief products', b.id, e.message); }
  }
  const tasks = (await db.collection(`${WS}/tasks`).where('done', '==', false).get()).docs.map(d => ({ id: d.id, ...d.data() }));
  let sent = 0;
  for (const m of leaders) {
    const br = ai.morningBrief(m, brands, stats, tasks, today);
    if (!br) continue;
    await notifyUsers([m.email], { type: 'report', key: `brief:${m.email}:${today}`, title: br.title, body: br.body, long: true, link: '#/all/mytasks' }, { email: 'system', name: 'المنصة' }).catch(e => console.warn('brief', m.email, e.message));
    sent++;
  }
  console.log('morningBrief', today, sent);
});
// ─────────── المكالمات (LiveKit) ─────────── (شوف functions/src/calls.js)
const LK = () => db.doc(`${WS}/secrets/_livekit`);
// الإدارة ← «📞 المكالمات»: الحالة ونتايج التجربة (المالك ومدير النظام)، والحفظ والفصل لمدير النظام بس. السر مابيرجعش للمتصفح أبدًا.
export const callConnect = onCall({ region: 'europe-west1', timeoutSeconds: 60 }, async req => {
  const me = await chatMember(req), action = req.data?.action || 'status';
  if (!me.isAdmin && !(me.isOwner && action === 'status')) throw new HttpsError('permission-denied', 'ربط المكالمات لمدير النظام بس.');
  if (action === 'save') {
    const keys = calls.cleanKeys(req.data);
    if (keys.error) throw new HttpsError('invalid-argument', keys.error);
    const t = await calls.testKeys(keys);
    if (!t.ok) throw new HttpsError('failed-precondition', t.error);
    await LK().set({ ...keys, by: me.email, at: new Date() });
  } else if (action === 'off') await LK().delete();
  else if (action !== 'status') throw new HttpsError('invalid-argument', 'طلب مش معروف.');
  const k = (await LK().get()).data();
  const trials = (await db.collection(`${WS}/callTrials`).get()).docs.map(d => ({ ...d.data(), at: d.data().at?.toDate?.().toISOString() || null })).sort((a, b) => String(b.at).localeCompare(String(a.at)));
  return { connected: !!k, url: k?.url || '', keyEnd: k ? k.key.slice(-4) : '', at: k?.at?.toDate?.().toISOString() || null, canSave: !!me.isAdmin, trials };
});
// إذن دخول مكالمة محادثة: لأعضاء المحادثة بس (نفس قاعدة الشات). ومعاه تسجيل نتيجة تجربة الاتصال (report).
export const callToken = onCall({ region: 'europe-west1', timeoutSeconds: 30 }, async req => {
  const me = await chatMember(req);
  if (req.data?.report) {
    await db.doc(`${WS}/callTrials/${me.email}`).set({ ...calls.cleanTrial(req.data.report), name: me.name || me.email, at: new Date() });
    return { ok: true };
  }
  const id = String(req.data?.chatId || ''), c = chat.parseChatId(id);
  if (!c || c.kind === 'me') throw new HttpsError('invalid-argument', 'المحادثة مش معروفة.');
  const ref = db.doc(`${WS}/chats/${id}`), doc = (await ref.get()).data() || null;
  const inChat = chat.canChat(me, id, doc), name = me.name || me.email.split('@')[0];
  // المضيف = اللي عمل الاجتماع أو أي قائد (مدير نظام/براند/قسم) من أعضاء المحادثة: يكتم مايك حد أو يطلّعه
  const host = inChat && c.kind !== 'dm' && (doc?.createdBy === me.email || chat.canMakeGroup(me));
  if (req.data?.host) {
    if (!host) throw new HttpsError('permission-denied', 'التحكم ده للمضيف بس.');
    const acts = calls.hostActions(req.data.host);
    if (!acts.length) throw new HttpsError('invalid-argument', 'الطلب مش مظبوط.');
    const k = (await LK().get()).data();
    if (!k) throw new HttpsError('failed-precondition', 'المكالمات لسه مش متربطة.');
    return calls.hostRun(k, id, acts);
  }
  // عضو في المكالمة بيضيف ناس من الفريق: إذن دخول جاهز (من غير طلب)، ولو المحادثة اجتماع بيتضافوا لأعضائه فيشوفوا شاته
  if (req.data?.invite) {
    if (!inChat || c.kind === 'dm') throw new HttpsError('permission-denied', 'الإضافة لأعضاء المكالمة بس.');
    const list = calls.inviteList(req.data.invite, me.email);
    if (!list.length) throw new HttpsError('invalid-argument', 'اختار حد تضيفه.');
    const ppl = (await db.getAll(...list.map(e => db.doc(`${WS}/members/${e}`)))).filter(d => d.exists).map(d => ({ email: d.id, name: String(d.data().name || '') }));
    if (!ppl.length) throw new HttpsError('not-found', 'اللي اخترتهم مش في فريق المنصة.');
    await ref.set({ callKnocks: Object.fromEntries(ppl.map(p => [calls.knockKey(p.email), { email: p.email, name: p.name, at: new Date(), by: me.email, ok: true }])),
      ...(c.kind === 'group' && doc?.meeting ? { members: FieldValue.arrayUnion(...ppl.map(p => p.email)) } : {}) }, { merge: true });
    return { invited: ppl.map(p => p.email) };
  }
  // عضو بيرد على طلب دخول: سماح (ولو المحادثة اجتماع بيتضاف لأعضائه فيشوف شاته) أو رفض
  if (req.data?.admit) {
    if (!inChat) throw new HttpsError('permission-denied', 'السماح لأعضاء المحادثة بس.');
    const key = String(req.data.admit), k = doc?.callKnocks?.[key];
    if (!/^k[0-9a-f]{16}$/.test(key) || !k?.email) throw new HttpsError('not-found', 'الطلب ده مابقاش موجود.');
    const yes = req.data.ok === true;
    await ref.update({ [`callKnocks.${key}`]: { email: k.email, name: k.name || '', at: new Date(), by: me.email, ...(yes ? { ok: true } : { no: true }) },
      ...(yes && c.kind === 'group' && doc.meeting ? { members: FieldValue.arrayUnion(k.email) } : {}) });
    return { ok: true };
  }
  let guest = false;
  if (!inChat) {
    if (c.kind === 'dm') throw new HttpsError('permission-denied', 'ده اتصال شخصي بين اتنين بس.');
    const st = calls.knockState(doc, me.email);
    if (st === 'no') return { denied: true };
    if (st !== 'ok') {
      if (!req.data?.knock) return { ask: true };
      if (st !== 'wait') await ref.set({ callKnocks: { [calls.knockKey(me.email)]: { email: me.email, name, at: new Date() } } }, { merge: true });
      return { wait: true };
    }
    guest = true;
  }
  const keys = (await LK().get()).data();
  if (!keys) throw new HttpsError('failed-precondition', 'المكالمات لسه مش متربطة. مدير النظام بيربطها من الإدارة ← المكالمات.');
  return { url: keys.url, token: calls.joinToken(keys, { chatId: id, email: me.email, name, device: req.data?.device }), ...(guest ? { guest: true } : {}), ...(host ? { host: true } : {}), ...(c.kind === 'group' && doc?.name ? { title: String(doc.name).replace(/^📞\s*/, '') } : {}) };
});
export { site } from './site.js'; // العنوان التاني للمنصة (ajdad-products.web.app) للي شبكته قافلة GitHub Pages
