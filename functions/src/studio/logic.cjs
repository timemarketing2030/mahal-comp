// منطق استوديو المحتوى منقول زي ما هو من النظام القديم (logic.js الإصدار 50): المراحل، الصلاحيات، الخطة، الكامبينات، المكتبة.
// بيشتغل فوق FSBook (fsheet.cjs) والسيرفر بيحمّل الصفوف من قاعدة المنصة ويكتب التغييرات. التعديل الوحيد: G.friday (الجمعة في الخطة) و G.site.
/* eslint-disable */
// مولَّد تلقائيًا من Code.gs — منطق الاستوديو بيشتغل في المتصفح فوق فايربيز
module.exports = function (G) {
  var SpreadsheetApp = G.SpreadsheetApp, PropertiesService = G.PropertiesService, CacheService = G.CacheService, LockService = G.LockService,
      Utilities = G.Utilities, DriveApp = G.DriveApp, MailApp = G.MailApp, UrlFetchApp = G.UrlFetchApp, HtmlService = G.HtmlService,
      ContentService = G.ContentService, Logger = G.Logger, ScriptApp = G.ScriptApp, Session = G.Session;
  var __FSUSER = null, fsDoPost = null;
  function SS() { return G.book(); }
/**
 * استوديو المحتوى — الباك إند (Google Apps Script)
 * الدخول: إيميل + كلمة سر (وكود على الإيميل لأول مرة/النسيان) + بصمة/وجه اختياري.
 * أول مرة: شغّل الدالة setup() مرة واحدة من المحرر.
 */

// ======= الإعدادات =======
const SESSION_DAYS = 30;
const DEFAULT_TEMP_PW = ''; // كلمة السر الافتراضية لأول دخول (لازم تتغير)
const SHEET_ID = '';
const SH_IDEAS = 'الأفكار';
const SH_TEAM = 'الفريق';

const COLS = [
  'id', 'created_at', 'created_by_email', 'created_by_name', 'kind', 'source_platform',
  'link', 'summary', 'how_to_apply', 'stage', 'stage_since', 'decision', 'decision_note',
  'final_idea', 'merged_from', 'merged_into', 'content_type', 'needs_shoot', 'brief',
  'script', 'review_note', 'files_link', 'publish_date', 'post_link', 'updated_at', 'log', 'product', 'deadlines', 'folder', 'plan', 'request', 'snooze_until', 'caption', 'hashtags', 'assets', 'campaign'
];

// المراحل: المفتاح ← الدور المسؤول
const STAGES = {
  new:       { label: 'فكرة جديدة',        role: 'approver' },
  brief:     { label: 'البريف والسيناريو', role: 'writer' },
  review:    { label: 'مراجعة واعتماد السيناريو', role: 'reviewer' },
  script_ok: { label: 'اعتماد السيناريو',  role: 'approver' },
  shoot:     { label: 'التصوير',           role: 'shooter' },
  raw_ok:    { label: 'اعتماد التصوير الخام', role: 'approver' },
  edit:      { label: 'التصميم والمونتاج', role: 'designer' },
  final_ok:  { label: 'اعتماد التنفيذ',    role: 'approver' },
  ready:     { label: 'جاهز للنشر',        role: 'publisher' },
  plan_draft: { label: 'الخطة رجعت للكتابة', role: 'writer' },
  plan_review: { label: 'مراجعة الخطة',   role: 'reviewer' },
  plan_ok:   { label: 'اعتماد الخطة',      role: 'approver' },
  camp_ok:   { label: 'اعتماد قطعة الكامبين', role: 'ads' },
  camp_ready: { label: 'جاهزة للإعلانات',  role: 'ads' },
  camp_done: { label: 'اترفعت على الإعلانات', role: null },
  camp_hold: { label: 'موقوفة (ملاحظات)', role: null },
  archived:  { label: 'مؤرشفة',            role: null },
  published: { label: 'منشور',             role: null },
  rejected:  { label: 'مرفوضة',            role: null },
  merged:    { label: 'مدموجة',            role: null }
};

// الستوري مابيروحش للمصمم: بعد الاعتماد (أو بعد تصويره لو محتاج) بيبقى جاهز للنشر على طول. ستوري الكامبين إعلان، فبيتصمم عادي
const noDesign = o => String(o.content_type) === 'ستوري' && !o.campaign;
const afterOk = o => String(o.needs_shoot) !== 'لا' ? 'shoot' : noDesign(o) ? 'ready' : 'edit';
const backTo = o => noDesign(o) && o.stage === 'ready' ? (String(o.needs_shoot) === 'لا' ? 'brief' : 'shoot') : BACK[o.stage];
const BACK = { review: 'brief', script_ok: 'brief', shoot: 'review', raw_ok: 'shoot', final_ok: 'edit', ready: 'edit', camp_ok: 'edit' };

// الحقول اللي كل مرحلة تقدر تعدّلها
const EDITABLE = {
  brief: ['brief', 'script', 'caption', 'content_type', 'needs_shoot'],
  review: ['script', 'caption', 'review_note', 'needs_shoot'],
  script_ok: ['decision_note', 'needs_shoot', 'product'],
  shoot: ['files_link'],
  raw_ok: ['decision_note'],
  edit: ['files_link'],
  final_ok: ['decision_note', 'publish_date', 'product', 'caption'],
  ready: ['publish_date', 'post_link', 'caption'],
  camp_ok: ['decision_note', 'caption'],
  camp_ready: ['post_link', 'decision_note']
};

// ======= تجهيز الشيت =======
function setup() {
  MailApp.getRemainingDailyQuota(); // auth
  const ss = SS();
  ss.rename('استوديو المحتوى');
  ss.addEditor(''); // عشان مقترحات المنصة اليومية
  let sh =ss.getSheetByName(SH_IDEAS) || ss.insertSheet(SH_IDEAS);
  sh.getRange(1, 1, 1, COLS.length).setValues([COLS]).setFontWeight('bold').setBackground('#efe6d6');
  sh.setFrozenRows(1);
  sh.setRightToLeft(true);

  let team = ss.getSheetByName(SH_TEAM);
  if (!team) {
    team = ss.insertSheet(SH_TEAM);
    team.getRange(1, 1, 1, 4).setValues([['email', 'الاسم', 'الأدوار', 'نشط']]).setFontWeight('bold').setBackground('#efe6d6');
    // الناس بتيجي من أدوار المنصة (team.js)، مفيش أسماء في الكود
    team.setFrozenRows(1);
    team.setRightToLeft(true);
  }
  const def = ss.getSheetByName('Sheet1') || ss.getSheetByName('ورقة1') || ss.getSheetByName('الورقة1');
  if (def && ss.getSheets().length > 2) ss.deleteSheet(def);
}

// ======= نقطة الدخول =======
function doGet() {
  return HtmlService.createHtmlOutputFromFile('index')
    .setTitle('استوديو المحتوى')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

function doPost(e) {
  try {
    const req = JSON.parse(e.postData.contents || '{}');
    const p = req.payload || {};
    if (req.idToken && typeof fsDoPost === 'function' && !__FSUSER) return fsDoPost(req);
    if (typeof fsMode === 'function' && !__FSUSER && req.action !== 'app' && fsMode()) return json({ ok: false, error: 'السيستم اتنقل لنسخة أسرع — اقفل الصفحة وافتح اللينك من جديد' });
    if (req.action === 'app') return ContentService.createTextOutput(HtmlService.createTemplateFromFile(typeof fsMode === 'function' && fsMode() ? 'index2' : 'index').getRawContent());
    if (req.action === 'app2') return ContentService.createTextOutput(HtmlService.createTemplateFromFile('index2').getRawContent());
    const pre = {
      login: () => login(p.email, p.password),
      requestCode: () => requestCode(p.email),
      resetPassword: () => resetPassword(p.email, p.code, p.password),
      passkeyLoginOptions: () => passkeyLoginOptions(),
      passkeyLogin: () => passkeyLogin(p),
      googleConfig: () => googleConfig(),
      googleLogin: () => googleLogin(p.credential),
      selftest: () => selfTest(),
      logout: () => { if (req.token) props().deleteProperty('s_' + req.token); return {}; }
    };
    if (pre[req.action]) return json({ ok: true, data: pre[req.action]() });
    const user = authUser(req.token);
    let data;
    switch (req.action) {
      case 'me':      data = { user: Object.assign({}, user, { mustChange: mustChange(user.email) }), team: teamPublic(), stages: STAGES }; break;
      case 'list':    data = { ideas: readIdeas(), requests: reqList(), campaigns: campList(), team: teamPublic(), depts: deptPublic(), user: { name: user.name, roles: user.roles, dept: user.dept, title: user.title } }; break;
      case 'boot':    data = { user: Object.assign({}, user, { mustChange: mustChange(user.email) }), team: teamPublic(), ideas: readIdeas(), requests: reqList(), campaigns: campList(), depts: deptPublic() }; break;
      case 'campCreate': data = withLock(() => campCreate(user, p)); break;
      case 'campEdit': data = withLock(() => campEdit(user, p)); break;
      case 'campAdd': data = withLock(() => campAdd(user, p)); break;
      case 'campNote': data = withLock(() => campNote(user, p)); break;
      case 'ideaNote': data = withLock(() => ideaNote(user, p)); break;
      case 'campHold': data = withLock(() => campHold(user, p)); break;
      case 'campLink': data = withLock(() => campLink(user, p)); break;
      case 'campClose': data = withLock(() => campClose(user, p)); break;
      case 'addIdea': data = withLock(() => addIdea(user, p)); break;
      case 'decide':  data = withLock(() => decide(user, p)); break;
      case 'merge':   data = withLock(() => merge(user, p)); break;
      case 'save':    data = withLock(() => saveFields(user, p, false)); break;
      case 'advance': data = withLock(() => saveFields(user, p, true)); break;
      case 'sendBack':data = withLock(() => sendBack(user, p)); break;
      case 'pieceEdit':data = withLock(() => pieceEdit(user, p)); break;
      case 'editUndo':data = withLock(() => editUndo(user, p)); break;
      case 'reschedule': data = withLock(() => reschedule(user, p)); break;
      case 'snooze': data = withLock(() => snoozeIdea(user, p)); break;
      case 'archiveIdea': data = withLock(() => archiveIdea(user, p)); break;
      case 'unarchiveIdea': data = withLock(() => unarchiveIdea(user, p)); break;
      case 'reqCreate': data = withLock(() => reqCreate(user, p)); break;
      case 'planUpload': data = withLock(() => planUpload(user, p)); break;
      case 'planFromSheet': data = planFromSheet(user, p); break;
      case 'addTags': data = withLock(() => addTags(user, p)); break;
      case 'uploadAsset': data = uploadAsset(user, p); break;
      case 'folderFiles': data = folderFiles(user, p); break;
      case 'planEdit': data = withLock(() => planEdit(user, p)); break;
      case 'planDraftSave': data = withLock(() => planDraftSave(user, p)); break;
      case 'campSheetSend': data = withLock(() => campSheetSend(user, p)); break;
      case 'libAdd': data = withLock(() => libAdd(user, p)); break;
      case 'seasonAdd': data = withLock(() => seasonAdd(user, p)); break;
      case 'prodRename': data = withLock(() => prodRename(user, p)); break;
      case 'seasonOff': data = withLock(() => seasonOff(user, p)); break;
      case 'libMark': data = withLock(() => libMark(user, p)); break;
      case 'planRetime': data = withLock(() => planRetime(user, p)); break;
      case 'planDecide': data = withLock(() => planDecide(user, p)); break;
      case 'passkeyRegOptions': data = passkeyRegOptions(user, req.token); break;
      case 'passkeyRegister': data = passkeyRegister(user, req.token, p); break;
      case 'passkeyRemove': data = passkeyRemoveMine(user); break;
      case 'passkeyCount': data = passkeyCount(user); break;
      case 'changePassword': data = changePassword(user, p); break;
      case 'adminTeam': data = adminTeam(user); break;
      case 'orgSaveDept': data = withLock(() => orgSaveDept(user, p)); break;
      case 'orgDelDept': data = withLock(() => orgDelDept(user, p)); break;
      case 'orgSaveMember': data = withLock(() => orgSaveMember(user, p)); break;
      case 'setGoogleClientId': data = setGoogleClientId(user, p); break;
      case 'adminSetTemp': data = adminSetTemp(user, p); break;
      case 'brand': data = brandList(); break;
      case 'brandAdd': data = withLock(() => brandAdd(user, p)); break;
      case 'brandDel': data = withLock(() => brandDel(user, p)); break;
      case 'myTasksSheet': data = myTasksSheet(user); break;
      default: throw new Error('إجراء غير معروف');
    }
    return json({ ok: true, data: data });
  } catch (err) {
    return json({ ok: false, error: String(err.message || err) });
  }
}

function json(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

function withLock(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try { return fn(); } finally { lock.releaseLock(); }
}

// ======= الدخول: إيميل + كلمة سر، وكود على الإيميل لأول مرة/النسيان، وبصمة/وجه (Passkeys) =======
const ALLOWED_ORIGIN = 'https://timemarketing2030.github.io';
const RP_ID = 'timemarketing2030.github.io';

function props() { return PropertiesService.getScriptProperties(); }

function memberByEmail(email) {
  email = String(email || '').trim().toLowerCase();
  const m = teamAll().find(x => x.email === email && x.active);
  if (!m) throw new Error('الإيميل ده مش مضاف في الفريق');
  return m;
}

function newSession(email) {
  const token = Utilities.getUuid() + Utilities.getUuid().replace(/-/g, '');
  props().setProperty('s_' + token, JSON.stringify({ email: email, exp: Date.now() + SESSION_DAYS * 864e5 }));
  return { token: token };
}

function b64(bytes) { return Utilities.base64Encode(bytes); }

function hashPassword(password, salt) {
  let h = Utilities.computeHmacSha256Signature(String(password), salt);
  for (let i = 0; i < 300; i++) h = Utilities.computeHmacSha256Signature(h, Utilities.newBlob(salt).getBytes());
  return b64(h);
}

function setPassword(email, password, temp) {
  if (String(password || '').length < 6) throw new Error('كلمة السر لازم تبقى 6 حروف أو أرقام على الأقل');
  const salt = Utilities.getUuid();
  props().setProperty('pw_' + email, JSON.stringify({ salt: salt, hash: hashPassword(password, salt), temp: !!temp }));
}


// ======= الدخول بجوجل =======
// الـ Client ID بيتحط مرة واحدة من «الهيكل التنظيمي» (للأدمن)
function googleConfig() { return { clientId: props().getProperty('google_client_id') || '' }; }
function setGoogleClientId(user, p) {
  if (user.roles.indexOf('admin') < 0) throw new Error('للأدمن بس');
  const id = String(p.clientId || '').trim();
  if (id && !/^[0-9]+-[a-z0-9]+\.apps\.googleusercontent\.com$/.test(id)) throw new Error('ده مش Client ID بتاع جوجل');
  if (id) props().setProperty('google_client_id', id); else props().deleteProperty('google_client_id');
  return googleConfig();
}
function googleLogin(credential) {
  const cid = props().getProperty('google_client_id');
  if (!cid) throw new Error('الدخول بجوجل لسه مش متفعّل');
  if (!credential) throw new Error('مفيش بيانات من جوجل');
  const r = UrlFetchApp.fetch('https://oauth2.googleapis.com/tokeninfo', { method: 'post', payload: { id_token: String(credential) }, muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) throw new Error('جوجل مقبلش الدخول، جرّب تاني');
  const t = JSON.parse(r.getContentText());
  if (t.aud !== cid) throw new Error('الدخول ده مش جاي من السيستم بتاعنا');
  if (['accounts.google.com', 'https://accounts.google.com'].indexOf(t.iss) < 0) throw new Error('الدخول ده مش من جوجل');
  if (String(t.email_verified) !== 'true') throw new Error('إيميل جوجل ده مش متأكَّد');
  if (Number(t.exp) * 1000 < Date.now()) throw new Error('الدخول انتهى، جرّب تاني');
  const email = String(t.email || '').trim().toLowerCase();
  const m = teamAll().filter(x => x.email === email && x.active)[0];
  if (!m) throw new Error('الإيميل ' + email + ' مش مضاف في الفريق — كلّم الأدمن');
  const ses = newSession(m.email);
  ses.mustChange = false;
  return ses;
}

function login(email, password) {
  const m = memberByEmail(email);
  const cache = CacheService.getScriptCache();
  const fails = +(cache.get('lf_' + m.email) || 0);
  if (fails >= 8) throw new Error('محاولات كتير غلط، استنى ربع ساعة أو استخدم "نسيت كلمة السر"');
  const raw = props().getProperty('pw_' + m.email);
  if (!raw) {
    if (String(password) === DEFAULT_TEMP_PW) { setPassword(m.email, password, true); const s0 = newSession(m.email); s0.mustChange = true; return s0; }
    cache.put('lf_' + m.email, String(fails + 1), 900);
    throw new Error('كلمة السر غلط');
  }
  const p = JSON.parse(raw);
  if (hashPassword(password, p.salt) !== p.hash) {
    cache.put('lf_' + m.email, String(fails + 1), 900);
    throw new Error('كلمة السر غلط');
  }
  cache.remove('lf_' + m.email);
  const ses = newSession(m.email);
  ses.mustChange = !!p.temp;
  return ses;
}

function requestCode(email) {
  const m = memberByEmail(email);
  const cache = CacheService.getScriptCache();
  if (cache.get('wait_' + m.email)) throw new Error('استنى دقيقة قبل ما تطلب كود تاني');
  const code = String(Math.floor(100000 + Math.random() * 900000));
  cache.put('code_' + m.email, code, 600);
  cache.put('try_' + m.email, '0', 600);
  cache.put('wait_' + m.email, '1', 60);
  MailApp.sendEmail({
    to: m.email,
    subject: 'كود تعيين كلمة السر لاستوديو المحتوى: ' + code,
    htmlBody: '<div dir="rtl" style="font-family:Tahoma">أهلًا ' + m.name + '،<br><br>الكود ده عشان تعمل كلمة سر جديدة لاستوديو المحتوى:<br><b style="font-size:26px;letter-spacing:4px">' + code + '</b><br><br>الكود شغال 10 دقايق. لو مش إنت اللي طلبته تجاهل الرسالة.</div>',
    name: 'استوديو المحتوى'
  });
  return { sent: true };
}

function resetPassword(email, code, password) {
  const m = memberByEmail(email);
  const cache = CacheService.getScriptCache();
  const tries = +(cache.get('try_' + m.email) || 0);
  if (tries >= 5) throw new Error('محاولات كتير، اطلب كود جديد');
  const real = cache.get('code_' + m.email);
  if (!real || real !== String(code).trim()) {
    cache.put('try_' + m.email, String(tries + 1), 600);
    throw new Error('الكود غلط أو انتهى');
  }
  setPassword(m.email, password);
  cache.remove('code_' + m.email);
  return newSession(m.email);
}

function authUser(token) {
  if (typeof __FSUSER !== 'undefined' && __FSUSER) return __FSUSER;
  if (!token) throw new Error('سجّل الدخول الأول');
  const raw = props().getProperty('s_' + token);
  if (!raw) throw new Error('انتهت الجلسة، سجّل الدخول تاني');
  const s = JSON.parse(raw);
  if (s.exp < Date.now()) { props().deleteProperty('s_' + token); throw new Error('انتهت الجلسة، سجّل الدخول تاني'); }
  const member = teamAll().find(m => m.email === s.email && m.active);
  if (!member) throw new Error('الإيميل ' + s.email + ' مش مضاف في تاب الفريق');
  return member;
}

// ---------- Passkeys (بصمة / وجه) ----------
function b64uToBytes(s) {
  s = String(s).replace(/-/g, '+').replace(/_/g, '/');
  while (s.length % 4) s += '=';
  return Utilities.base64Decode(s);
}
function u8(bytes) { return bytes.map(b => b & 255); }
function bytesToBig(a) { let n = BigInt(0); for (const b of a) n = (n << BigInt(8)) | BigInt(b & 255); return n; }
function sha256(bytes) { return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, bytes); }

function newChallenge(key) {
  const ch = Utilities.base64EncodeWebSafe(sha256(Utilities.newBlob(Utilities.getUuid() + Date.now()).getBytes())).replace(/=+$/, '');
  CacheService.getScriptCache().put(key, ch, 300);
  return ch;
}

function checkClientData(clientDataB64u, type, cacheKey) {
  const cd = JSON.parse(Utilities.newBlob(b64uToBytes(clientDataB64u)).getDataAsString());
  const cache = CacheService.getScriptCache();
  const expected = cache.get(cacheKey);
  if (!expected || cd.challenge !== expected) throw new Error('انتهت مهلة البصمة، جرّب تاني');
  cache.remove(cacheKey);
  if (cd.type !== type) throw new Error('نوع طلب غلط');
  if (cd.origin !== ALLOWED_ORIGIN) throw new Error('الموقع مش مسموح');
}

function passkeyRegOptions(user, token) {
  return {
    challenge: newChallenge('rc_' + token),
    rpId: RP_ID,
    userId: Utilities.base64EncodeWebSafe(sha256(Utilities.newBlob(user.email).getBytes())).replace(/=+$/, ''),
    userName: user.email,
    displayName: user.name
  };
}

function passkeyRegister(user, token, p) {
  checkClientData(p.clientDataJSON, 'webauthn.create', 'rc_' + token);
  if (+p.alg !== -7) throw new Error('الجهاز ده بيستخدم نوع مفتاح مش مدعوم');
  const spki = u8(b64uToBytes(p.publicKey));
  if (spki.length < 65 || spki[spki.length - 65] !== 4) throw new Error('مفتاح غير صالح');
  const pt = spki.slice(spki.length - 64);
  const key = { email: user.email, x: bytesToBig(pt.slice(0, 32)).toString(16), y: bytesToBig(pt.slice(32)).toString(16), device: String(p.device || '').slice(0, 60), at: new Date().toISOString() };
  props().setProperty('pk_' + p.id, JSON.stringify(key));
  return { ok: true };
}

function passkeyLoginOptions() {
  const id = Utilities.getUuid();
  return { challengeId: id, challenge: newChallenge('lc_' + id), rpId: RP_ID };
}

function passkeyLogin(p) {
  const raw = props().getProperty('pk_' + p.id);
  if (!raw) throw new Error('البصمة دي مش متسجلة — ادخل بكلمة السر وفعّلها تاني');
  const key = JSON.parse(raw);
  checkClientData(p.clientDataJSON, 'webauthn.get', 'lc_' + p.challengeId);
  const authData = u8(b64uToBytes(p.authenticatorData));
  const rpHash = u8(sha256(Utilities.newBlob(RP_ID).getBytes()));
  for (let i = 0; i < 32; i++) if (authData[i] !== rpHash[i]) throw new Error('الموقع مش مطابق');
  if (!(authData[32] & 1)) throw new Error('لازم تأكيد من صاحب الجهاز');
  const msg = authData.concat(u8(sha256(b64uToBytes(p.clientDataJSON))));
  const e = bytesToBig(u8(sha256(msg.map(b => b > 127 ? b - 256 : b))));
  const sig = parseDerSig(u8(b64uToBytes(p.signature)));
  if (!p256Verify(e, sig.r, sig.s, BigInt('0x' + key.x), BigInt('0x' + key.y))) throw new Error('البصمة متطابقتش');
  memberByEmail(key.email);
  return newSession(key.email);
}

function passkeyRemoveMine(user) {
  const all = props().getProperties();
  let n = 0;
  Object.keys(all).forEach(k => { if (k.indexOf('pk_') === 0 && JSON.parse(all[k]).email === user.email) { props().deleteProperty(k); n++; } });
  return { removed: n };
}

function passkeyCount(user) {
  const all = props().getProperties();
  return { count: Object.keys(all).filter(k => k.indexOf('pk_') === 0 && JSON.parse(all[k]).email === user.email).length };
}

function parseDerSig(d) {
  if (d[0] !== 0x30) throw new Error('توقيع غير صالح');
  let i = 2;
  if (d[i] !== 2) throw new Error('توقيع غير صالح');
  const rl = d[i + 1]; const r = bytesToBig(d.slice(i + 2, i + 2 + rl)); i = i + 2 + rl;
  if (d[i] !== 2) throw new Error('توقيع غير صالح');
  const sl = d[i + 1]; const s = bytesToBig(d.slice(i + 2, i + 2 + sl));
  return { r: r, s: s };
}

// تحقق ECDSA على منحنى P-256
const P256 = {
  p: BigInt('0xffffffff00000001000000000000000000000000ffffffffffffffffffffffff'),
  n: BigInt('0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551'),
  a: BigInt('0xffffffff00000001000000000000000000000000fffffffffffffffffffffffc'),
  b: BigInt('0x5ac635d8aa3a93e7b3ebbd55769886bc651d06b0cc53b0f63bce3c3e27d2604b'),
  gx: BigInt('0x6b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c296'),
  gy: BigInt('0x4fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5')
};
function mod(a, m) { const r = a % m; return r >= BigInt(0) ? r : r + m; }
function inv(a, m) {
  let lm = BigInt(1), hm = BigInt(0), low = mod(a, m), high = m;
  while (low > BigInt(1)) { const r = high / low; [lm, hm] = [hm - lm * r, lm]; [low, high] = [high - low * r, low]; }
  return mod(lm, m);
}
function jDouble(P) {
  const p = P256.p; const [X, Y, Z] = P;
  if (Y === BigInt(0) || Z === BigInt(0)) return [BigInt(0), BigInt(1), BigInt(0)];
  const YY = mod(Y * Y, p), S = mod(BigInt(4) * X * YY, p), ZZ = mod(Z * Z, p);
  const M = mod(BigInt(3) * X * X + P256.a * ZZ * ZZ, p);
  const X3 = mod(M * M - BigInt(2) * S, p);
  return [X3, mod(M * (S - X3) - BigInt(8) * YY * YY, p), mod(BigInt(2) * Y * Z, p)];
}
function jAdd(P, Q) {
  const p = P256.p;
  if (P[2] === BigInt(0)) return Q; if (Q[2] === BigInt(0)) return P;
  const Z1Z1 = mod(P[2] * P[2], p), Z2Z2 = mod(Q[2] * Q[2], p);
  const U1 = mod(P[0] * Z2Z2, p), U2 = mod(Q[0] * Z1Z1, p);
  const S1 = mod(P[1] * Q[2] * Z2Z2, p), S2 = mod(Q[1] * P[2] * Z1Z1, p);
  if (U1 === U2) return S1 === S2 ? jDouble(P) : [BigInt(0), BigInt(1), BigInt(0)];
  const H = mod(U2 - U1, p), R = mod(S2 - S1, p), HH = mod(H * H, p), HHH = mod(H * HH, p), V = mod(U1 * HH, p);
  const X3 = mod(R * R - HHH - BigInt(2) * V, p);
  return [X3, mod(R * (V - X3) - S1 * HHH, p), mod(H * P[2] * Q[2], p)];
}
function jMul(P, k) {
  let R = [BigInt(0), BigInt(1), BigInt(0)], A = P;
  while (k > BigInt(0)) { if (k & BigInt(1)) R = jAdd(R, A); A = jDouble(A); k >>= BigInt(1); }
  return R;
}
function p256Verify(e, r, s, qx, qy) {
  const n = P256.n, p = P256.p;
  if (r <= BigInt(0) || r >= n || s <= BigInt(0) || s >= n) return false;
  if (mod(qy * qy - (qx * qx * qx + P256.a * qx + P256.b), p) !== BigInt(0)) return false;
  const w = inv(s, n);
  const R = jAdd(jMul([P256.gx, P256.gy, BigInt(1)], mod(e * w, n)), jMul([qx, qy, BigInt(1)], mod(r * w, n)));
  if (R[2] === BigInt(0)) return false;
  const zi = inv(R[2], p);
  return mod(mod(R[0] * zi * zi, p), n) === r;
}

function teamAll() {
  const sh = SS().getSheetByName(SH_TEAM);
  const v = sh.getDataRange().getValues().slice(1);
  return v.filter(r => r[0]).map(r => ({
    email: String(r[0]).trim().toLowerCase(),
    name: String(r[1]).trim(),
    roles: String(r[2]).split(',').map(s => s.trim()).filter(Boolean),
    active: String(r[3]).trim() !== 'لا',
    dept: String(r[4] || '').trim(),
    title: String(r[5] || '').trim()
  }));
}

function teamPublic() {
  return teamAll().filter(m => m.active).map(m => ({ name: m.name, roles: m.roles, dept: m.dept, title: m.title }));
}

function can(user, role) {
  return user.roles.indexOf('admin') >= 0 || user.roles.indexOf(role) >= 0;
}

// ======= قراءة وكتابة =======
function ideasSheet() { return SS().getSheetByName(SH_IDEAS); }

function readIdeas() {
  const v = ideasSheet().getDataRange().getValues();
  const head = v[0];
  return v.slice(1).filter(r => r[0]).map(r => rowToObj(head, r));
}

function rowToObj(head, r) {
  const o = {};
  head.forEach((h, i) => {
    let x = r[i];
    if (x instanceof Date) x = x.toISOString();
    o[h] = x === undefined ? '' : x;
  });
  try { o.log = o.log ? JSON.parse(o.log) : []; } catch (e) { o.log = []; }
  try { o.deadlines = o.deadlines ? (typeof o.deadlines === 'string' ? JSON.parse(o.deadlines) : o.deadlines) : {}; } catch (e) { o.deadlines = {}; }
  return o;
}

function findRow(id) {
  const sh = ideasSheet();
  const ids = sh.getRange(2, 1, Math.max(sh.getLastRow() - 1, 1), 1).getValues();
  for (let i = 0; i < ids.length; i++) if (String(ids[i][0]) === String(id)) return i + 2;
  throw new Error('الفكرة مش موجودة');
}

function getIdea(id) {
  const sh = ideasSheet();
  const row = findRow(id);
  return { row: row, obj: rowToObj(COLS, sh.getRange(row, 1, 1, COLS.length).getValues()[0]) };
}

function writeIdea(row, obj) {
  obj.updated_at = new Date().toISOString();
  const vals = rowVals(obj);
  ideasSheet().getRange(row, 1, 1, COLS.length).setValues([vals]);
  return obj;
}

function appendIdea(obj) {
  obj.updated_at = new Date().toISOString();
  const vals = rowVals(obj);
  ideasSheet().appendRow(vals);
  return obj;
}

function rowVals(obj) {
  return COLS.map(c => c === 'log' ? JSON.stringify(obj.log || []) : (c === 'deadlines' ? JSON.stringify(obj.deadlines || {}) : ((c === 'publish_date' || c === 'snooze_until' || c === 'plan') && obj[c] ? "'" + String(obj[c]).slice(0, 10) : (obj[c] === undefined ? '' : obj[c]))));
}

function nextId() {
  const ideas = readIdeas();
  let max = 0;
  // مقترحات المنصة بتاخد أكواد بتبدأ بـ P، فبنعدّ أكواد F بس
  ideas.forEach(i => { const m = /^F(\d+)$/.exec(String(i.id)); if (m && +m[1] > max) max = +m[1]; });
  return 'F' + String(max + 1).padStart(3, '0');
}

function logEntry(user, text) {
  return { at: new Date().toISOString(), by: user.name, text: text };
}

function setStage(obj, stage) {
  obj.stage = stage;
  obj.stage_since = new Date().toISOString();
}

// ======= الإجراءات =======
function addIdea(user, p) {
  if (!p.summary) throw new Error('اكتب شرح الفكرة');
  const kinds = ['ثابت', 'ترند', 'حملة'];
  const obj = {
    id: nextId(),
    created_at: new Date().toISOString(),
    created_by_email: user.email,
    created_by_name: user.name,
    kind: kinds.indexOf(p.kind) >= 0 ? p.kind : 'ترند',
    source_platform: p.source_platform || '',
    link: p.link || '',
    summary: p.summary,
    how_to_apply: p.how_to_apply || '',
    request: p.request || '',
    product: p.request ? reqProduct(p.request) : '',
    log: [logEntry(user, 'أضاف الفكرة')]
  };
  setStage(obj, 'new');
  return appendIdea(obj);
}

// احتياطي الفلترة: الفكرة اللي عدّى عليها 48 ساعة عند الفلترة من غير قرار، المتابعة (مش المالك) تقدر تقرر فيها
const BACKUP_HRS = 48;
function isBackupUser(user) { const r = user.roles || []; return r.indexOf('manager') >= 0 && r.indexOf('owner') < 0 && r.indexOf('approver') < 0; }
function overdueNew(o) {
  if (!o || o.stage !== 'new') return false;
  if (o.snooze_until && String(o.snooze_until).slice(0, 10) > new Date().toISOString().slice(0, 10)) return false;
  return (Date.now() - new Date(o.stage_since || o.created_at).getTime()) / 36e5 >= BACKUP_HRS;
}
function canFilterIdea(user, o) { return can(user, 'approver') || (isBackupUser(user) && overdueNew(o)); }
const backupTag = user => can(user, 'approver') ? '' : ' (بدل ' + whoS('approver') + ' — عدّى عليها ' + BACKUP_HRS + ' ساعة)';

function decide(user, p) {
  const g = getIdea(p.id);
  const o = g.obj;
  if (!canFilterIdea(user, o)) throw new Error('الفلترة لـ' + whoS('approver') + ' بس');
  if (o.stage !== 'new') throw new Error('الفكرة دي اتفلترت قبل كده');
  const map = { approve: 'معتمدة زي ما هي', modify: 'معدّلة على شغلنا', reject: 'مرفوضة' };
  if (!map[p.decision]) throw new Error('قرار غير معروف');
  if (p.decision === 'modify' && !p.final_idea) throw new Error('اكتب الفكرة بعد التعديل');
  if (p.decision !== 'reject' && !p.product) throw new Error('حدد المنتج');
  if (p.decision !== 'reject' && !p.publish_date) throw new Error('حدد ميعاد النشر');
  if (p.product) o.product = p.product;
  if (p.ref_note && o.link) { const L = String(o.link).split('\n'); L[0] = L[0].replace(/\s+—.*$/, '') + ' — ' + String(p.ref_note); o.link = L.join('\n'); }
  if (p.decision !== 'reject') { o.publish_date = String(p.publish_date).slice(0, 10); o.deadlines = planDeadlines(o.publish_date, o.kind); }
  o.decision = map[p.decision];
  o.decision_note = p.note || '';
  o.final_idea = p.decision === 'modify' ? p.final_idea : (p.decision === 'approve' ? o.summary : '');
  if (p.content_type) o.content_type = p.content_type;
  setStage(o, p.decision === 'reject' ? 'rejected' : 'brief');
  if (p.decision !== 'reject') ensureFolder(o);
  o.log.push(logEntry(user, o.decision + (p.note ? ' — ' + p.note : '') + backupTag(user)));
  return writeIdea(g.row, o);
}

function merge(user, p) {
  if (!can(user, 'approver')) throw new Error('الدمج لـ' + whoS('approver') + ' بس');
  const ids = p.ids || [];
  if (ids.length < 2) throw new Error('اختار فكرتين على الأقل');
  if (!p.final_idea) throw new Error('اكتب الفكرة بعد الدمج');
  if (!p.product) throw new Error('حدد المنتج');
  if (!p.publish_date) throw new Error('حدد ميعاد النشر');
  const parts = ids.map(id => getIdea(id));
  parts.forEach(g => { if (g.obj.stage !== 'new') throw new Error('الفكرة ' + g.obj.id + ' اتفلترت قبل كده'); });
  const names = [];
  parts.forEach(g => { if (names.indexOf(g.obj.created_by_name) < 0) names.push(g.obj.created_by_name); });
  const kinds = parts.map(g => g.obj.kind);
  const obj = {
    id: nextId(),
    created_at: new Date().toISOString(),
    created_by_email: parts.map(g => g.obj.created_by_email).join(','),
    created_by_name: names.join(' + '),
    kind: kinds.indexOf('ترند') >= 0 ? 'ترند' : kinds[0],
    source_platform: parts.map(g => g.obj.source_platform).filter(Boolean).join(' / '),
    link: (p.refs && p.refs.length) ? p.refs.map(r => String(r.url) + (r.note ? ' — ' + String(r.note) : '')).join('\n') : parts.map(g => g.obj.link).filter(Boolean).join('\n'),
    summary: parts.map(g => g.obj.id + ': ' + g.obj.summary).join('\n'),
    how_to_apply: parts.map(g => g.obj.how_to_apply).filter(Boolean).join('\n'),
    decision: 'دمج',
    decision_note: p.note || '',
    final_idea: p.final_idea,
    merged_from: ids.join(','),
    content_type: p.content_type || '',
    product: p.product,
    publish_date: String(p.publish_date).slice(0, 10),
    deadlines: planDeadlines(String(p.publish_date).slice(0, 10), kinds.indexOf('ترند') >= 0 ? 'ترند' : kinds[0]),
    log: [logEntry(user, 'دمج ' + ids.join(' + '))]
  };
  setStage(obj, 'brief');
  ensureFolder(obj);
  appendIdea(obj);
  parts.forEach(g => {
    g.obj.merged_into = obj.id;
    g.obj.decision = 'اتدمجت في ' + obj.id;
    setStage(g.obj, 'merged');
    g.obj.log.push(logEntry(user, 'اتدمجت في ' + obj.id));
    writeIdea(g.row, g.obj);
  });
  return obj;
}

function saveFields(user, p, advance) {
  const g = getIdea(p.id);
  const o = g.obj;
  const st = STAGES[o.stage];
  if (!st || !st.role) throw new Error('الفكرة دي مقفولة');
  if (!can(user, st.role)) throw new Error('المرحلة دي مش عندك');
  const f = p.fields || {};
  const oldPub = String(o.publish_date || '').slice(0, 10);
  (EDITABLE[o.stage] || []).forEach(k => { if (f[k] !== undefined) o[k] = f[k]; });
  if (o.publish_date && String(o.publish_date).slice(0, 10) !== oldPub) o.deadlines = planDeadlines(String(o.publish_date).slice(0, 10), o.kind);

  if (!advance) {
    o.log.push(logEntry(user, 'حفظ تعديلات في ' + st.label));
    return writeIdea(g.row, o);
  }

  const from = o.stage;
  let to;
  switch (from) {
    case 'brief':
      if (!o.brief || !o.script) throw new Error('البريف والسيناريو لازم يتكتبوا');
      to = 'review'; break;
    case 'review': to = afterOk(o); break;
    case 'script_ok': to = afterOk(o); break;
    case 'shoot':
      if (!o.files_link && !folderHasFiles(o, SUB_RAW)) throw new Error('ارفع ملفات التصوير من زرار «ارفع للفولدر»، أو حط لينك الدرايف، وبعدين سلّم');
      if (!o.files_link) o.files_link = assetLink(o, 'raw') || o.folder;
      // حط لينك بدل الرفع: بيتسجل تصوير خام، فمايتحسبش بعد كده إنه الملف النهائي
      if (o.files_link !== o.folder && !isAssetLink(o, 'raw', o.files_link)) { let a = []; try { a = JSON.parse(o.assets || '[]'); } catch (e) {} a.push({ name: 'التصوير الخام', id: '', url: String(o.files_link).trim(), mime: '', size: 0, sub: 'raw', by: user.name, at: new Date().toISOString() }); o.assets = JSON.stringify(a); o.files_link = String(o.files_link).trim(); }
      // قطعة مواعيدها اتوزعت قبل المرحلة دي: يوم للاعتماد، ومايعدّيش ميعاد المونتاج
      if (o.deadlines && o.deadlines.edit && !o.deadlines.raw_ok) o.deadlines.raw_ok = rawOkDue(o.deadlines);
      to = 'raw_ok'; break;
    case 'raw_ok': to = noDesign(o) ? 'ready' : 'edit'; break;
    case 'edit':
      // لينك التصوير الخام (اللي اتحط لوحده في مرحلة التصوير) مايتحسبش تسليم للنهائي
      if (!folderHasFiles(o, SUB_FINAL) && !(o.files_link && o.files_link !== o.folder && !isAssetLink(o, 'raw', o.files_link))) throw new Error('ارفع التصميم/الفيديو النهائي من زرار «ارفع للفولدر»، أو حط لينكه، وبعدين سلّم');
      if (assetLink(o, 'final') && (!o.files_link || o.files_link === o.folder || isAssetLink(o, 'raw', o.files_link))) o.files_link = assetLink(o, 'final');
      to = o.campaign ? 'camp_ok' : 'final_ok'; break;
    case 'final_ok': to = 'ready'; break;
    case 'camp_ok': to = 'camp_ready'; break;
    case 'camp_ready': to = 'camp_done'; break;
    case 'ready':
      if (!o.post_link) throw new Error('حط لينك المنشور');
      to = 'published'; break;
    default: throw new Error('مفيش مرحلة بعد دي');
  }
  setStage(o, to);
  o.log.push(logEntry(user, STAGES[from].label + ' ← ' + STAGES[to].label));
  if (p.wrap && ['final_ok', 'camp_ok'].indexOf(from) >= 0) o.log.push(logEntry(user, '📌 ' + p.wrap)); // ملخص التعديلات مع الاعتماد النهائي
  return writeIdea(g.row, o);
}

function sendBack(user, p) {
  const g = getIdea(p.id);
  const o = g.obj;
  const st = STAGES[o.stage];
  if (!BACK[o.stage]) throw new Error('مينفعش ترجّع من المرحلة دي');
  if (!can(user, st.role)) throw new Error('المرحلة دي مش عندك');
  if (!p.note) throw new Error('اكتب سبب الإرجاع');
  const to = backTo(o), st0 = o.stage;
  o.review_note = p.note;
  setStage(o, to);
  o.log.push(logEntry(user, 'رجّعها لـ ' + STAGES[to].label + ' — ' + p.note));
  o.deadlines = Object.assign({}, o.deadlines, { back: [st0, user.email, o.stage_since].join('|') });
  return writeIdea(g.row, o);
}
// كلام المعتمد في شات القطعة: وهي مستنية اعتماده = بترجع للموظف بالكلام. وهي عند الموظف خلاص = بيتزاد على المطلوب منه
const PLAN_ASK = ['plan_review', 'plan_ok'], planAsked = o => PLAN_ASK.indexOf(o.stage) >= 0 && String((o.deadlines || {}).back || '').split('|')[0] === o.stage;
const planAskDone = o => { o.review_note = ''; o.deadlines = Object.assign({}, o.deadlines); delete o.deadlines.back; };
const EDIT_FROM = ['review', 'script_ok', 'raw_ok', 'final_ok', 'camp_ok'];
function pieceEdit(user, p) {
  if (!p.note) throw new Error('اكتب التعديل المطلوب');
  const note = String(p.note).slice(0, 1500), g = getIdea(p.id), o = g.obj;
  // قطعة في الخطة: بتفضل مكانها مع باقي الشهر، والطلب بيتفتح عليها لحد ما الكاتب يعدّل
  if (PLAN_ASK.indexOf(o.stage) >= 0) {
    if (!can(user, STAGES[o.stage].role)) throw new Error('التعديل بينزل من اللي الخطة عنده دلوقتي');
    const open = planAsked(o);
    if (open && ('\n' + String(o.review_note || '')).endsWith('\n' + note)) return o;
    o.review_note = (open ? [o.review_note, note] : [note]).filter(Boolean).join('\n').slice(-3000);
    if (!open) o.deadlines = Object.assign({}, o.deadlines, { back: [o.stage, user.email, new Date().toISOString()].join('|') });
    o.log.push(logEntry(user, '✏️ طلب تعديل: ' + note));
    return writeIdea(g.row, o);
  }
  if (EDIT_FROM.indexOf(o.stage) >= 0) return sendBack(user, { id: p.id, note: note });
  if (!EDIT_FROM.some(k => BACK[k] === o.stage && can(user, STAGES[k].role))) throw new Error('التعديل بينزل من اللي بيعتمد القطعة، وهي شغالة');
  if (('\n' + String(o.review_note || '')).endsWith('\n' + note)) return o; // نفس التعديل اتبعت مرتين ورا بعض
  o.review_note = [o.review_note, note].filter(Boolean).join('\n').slice(-3000);
  o.log.push(logEntry(user, '✏️ تعديل زيادة: ' + note));
  return writeIdea(g.row, o);
}
// تراجع عن آخر إرجاع: اللي رجّعها بس، والموظف لسه ماسلّمش
function editUndo(user, p) {
  const g = getIdea(p.id), o = g.obj, b = String((o.deadlines || {}).back || '').split('|');
  if (planAsked(o)) {
    if (b[1] !== user.email) throw new Error('اللي طلب التعديل هو اللي يلغيه');
    planAskDone(o); o.log.push(logEntry(user, 'اتراجع عن التعديل'));
    return writeIdea(g.row, o);
  }
  if (!STAGES[b[0]] || b[1] !== user.email || b[2] !== String(o.stage_since) || backTo(Object.assign({}, o, { stage: b[0] })) !== o.stage) throw new Error('القطعة اتحركت بعد ما رجّعتها، فالتراجع مابقاش ينفع');
  setStage(o, b[0]);
  o.review_note = '';
  o.deadlines = Object.assign({}, o.deadlines); delete o.deadlines.back;
  o.log.push(logEntry(user, 'اتراجع عن التعديل، ورجعت لـ ' + STAGES[b[0]].label));
  return writeIdea(g.row, o);
}

// ======= مواعيد التسليم =======
const DUE_OFFSET = { brief: 6, review: 5, shoot: 4, raw_ok: 3, edit: 2, final_ok: 1, ready: 0, camp_ok: 1, camp_ready: 0 };
const TREND_OFFSET = { brief: 2, review: 2, shoot: 1, raw_ok: 1, edit: 1, final_ok: 0, ready: 0, camp_ok: 0, camp_ready: 0 };
function ymd(d) { return Utilities.formatDate(d, 'Asia/Riyadh', 'yyyy-MM-dd'); }
function rawOkDue(dl) { const next = ymd(new Date(Date.now() + 864e5)), today = ymd(new Date()), edit = String(dl.edit).slice(0, 10); return edit < today ? today : (edit < next ? edit : next); }
function planDeadlines(pub, kind) {
  const OFF = kind === 'ترند' ? TREND_OFFSET : DUE_OFFSET;
  const today = ymd(new Date());
  const base = new Date(pub + 'T12:00:00Z').getTime();
  const out = {};
  Object.keys(OFF).forEach(k => {
    let d = ymd(new Date(base - OFF[k] * 864e5));
    if (d < today) d = today;
    out[k] = d;
  });
  return out;
}
function reschedule(user, p) {
  if (!can(user, 'approver') && !can(user, 'manager')) throw new Error('تغيير الميعاد لـ' + whoS('approver') + ' أو المتابعة بس');
  if (!p.publish_date) throw new Error('حدد الميعاد');
  const g = getIdea(p.id);
  const o = g.obj;
  if (!STAGES[o.stage] || !STAGES[o.stage].role) throw new Error('الفكرة دي مقفولة');
  o.publish_date = String(p.publish_date).slice(0, 10);
  o.deadlines = planDeadlines(o.publish_date, o.kind);
  o.log.push(logEntry(user, 'غيّر ميعاد النشر لـ ' + o.publish_date));
  return writeIdea(g.row, o);
}

// ======= فولدرات الدرايف لكل فكرة =======
const ROOT_FOLDER_NAME = 'استوديو المحتوى - ملفات الإنتاج';
const SUB_RAW = '1- تصوير خام';
const SUB_FINAL = '2- التصميم النهائي';
function rootFolder() {
  const id = props().getProperty('root_folder');
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) {} }
  const f = DriveApp.createFolder(ROOT_FOLDER_NAME);
  props().setProperty('root_folder', f.getId());
  return f;
}
function ensureFolder(o) {
  if (o.folder) return;
  try {
    const title = String(o.final_idea || o.summary || '').replace(/[\\/:*?"<>|\n]/g, ' ').slice(0, 50);
    const f = rootFolder().createFolder(o.id + ' - ' + title);
    f.createFolder(SUB_RAW); f.createFolder(SUB_FINAL);
    o.folder = f.getUrl();
  } catch (e) { /* لو صلاحية الدرايف مش متفعلة، نكمل من غير فولدر */ }
}
// الملفات المسجّلة على القطعة نفسها (رفع المنصة): خام أو نهائي، ولينك فولدرها (أو آخر ملف لو الفولدر مش معروف)
function assetsOf(o, sub) { let a = []; try { a = JSON.parse(o.assets || '[]'); } catch (e) {} return a.filter(x => x && x.sub === sub); }
function assetLink(o, sub) { const a = assetsOf(o, sub), x = a[a.length - 1]; return x ? x.folder || x.url || '' : ''; }
function isAssetLink(o, sub, link) { return assetsOf(o, sub).some(x => link === x.folder || link === x.url); }
function folderHasFiles(o, sub) {
  const m = /folders\/([\w-]+)/.exec(String(o.folder || ''));
  if (!m) return false;
  try {
    const it = DriveApp.getFolderById(m[1]).getFoldersByName(sub);
    if (!it.hasNext()) return false;
    return it.next().getFiles().hasNext();
  } catch (e) { return false; }
}

// ======= الملخص اليومي بالإيميل (مرة واحدة الصبح، لصاحب المهام بس) =======
function dailyDigest() {
  const ideas = readIdeas();
  const today = ymd(new Date());
  const team = teamAll().filter(m => m.active);
  const flowRoles = ['writer', 'reviewer', 'shooter', 'designer', 'publisher', 'approver', 'ads'];
  const camps = campList(), cName = id => ((camps.filter(c => c.id === id)[0]) || {}).name || id;
  const site = (G.site || '');
  const weekly = new Date(Date.now() + 3 * 3600e3).getUTCDay() === 4 ? weeklyHtml(ideas, team, camps, today) : '';
  let sent = 0;
  team.forEach(m => {
    if (MailApp.getRemainingDailyQuota() < 5) return;
    const roles = m.roles.filter(r => flowRoles.indexOf(r) >= 0);
    const isBoss = m.roles.indexOf('manager') >= 0 || m.roles.indexOf('admin') >= 0;
    const mine = ideas.filter(i => STAGES[i.stage] && STAGES[i.stage].role && i.stage !== 'new' && String(i.stage).indexOf('plan_') !== 0 && (roles.indexOf(STAGES[i.stage].role) >= 0 || (i.stage === 'camp_ok' && m.roles.indexOf('adsok') >= 0)));
    const newCount = m.roles.indexOf('approver') >= 0 ? ideas.filter(i => i.stage === 'new').length : 0;
    const late = isBoss ? ideas.filter(i => { const d = (i.deadlines || {})[i.stage]; return STAGES[i.stage] && STAGES[i.stage].role && d && d < today; }) : [];
    let extra = extraDigest(m, ideas);
    if (typeof fsChatLine === 'function') { const cl = fsChatLine(m.email); if (cl) extra = (extra || '') + cl; }
    const watcher = isBoss || ['approver', 'owner', 'ads', 'adsok'].some(r => m.roles.indexOf(r) >= 0);
    const actC = camps.filter(c => c.status === 'active');
    if (watcher && actC.length) extra = (extra || '') + '<br><b>📣 الكامبينات الشغالة:</b><ul>' + actC.map(c => { const ps = ideas.filter(i => i.campaign === c.id); const n = s => ps.filter(i => s.indexOf(i.stage) >= 0).length; const hd = n(['camp_hold']); return '<li>' + c.name + ' — ميعادها ' + String(c.due).slice(0, 10) + ' — ' + ps.length + ' قطعة: خلص ' + n(['camp_ready', 'camp_done']) + '، مستني اعتماد ' + n(['camp_ok']) + (hd ? ' — <b style="color:#b3261e">موقوف ' + hd + '</b>' : '') + '</li>'; }).join('') + '</ul>';
    const getsWeekly = weekly && (m.roles.indexOf('owner') >= 0 || m.roles.indexOf('admin') >= 0);
    if (getsWeekly) extra = (extra || '') + weekly;
    if (!mine.length && !newCount && !late.length && !extra) return;
    const line = i => { const d = (i.deadlines || {})[i.stage] || ''; const tag = d && d < today ? ' <b style="color:#b3261e">(متأخرة)</b>' : (d === today ? ' <b style="color:#b26a00">(النهارده)</b>' : ''); return '<li>' + i.id + (i.campaign ? ' 📣 [' + cName(i.campaign) + ']' : '') + ' — ' + String(i.final_idea || i.summary).slice(0, 70) + ' — <i>' + STAGES[i.stage].label + '</i>' + (d ? ' — آخر ميعاد ' + d : '') + tag + '</li>'; };
    let html = '<div dir="rtl" style="font-family:Tahoma;line-height:1.8">صباح الخير ' + m.name + ' 👋<br>';
    if (mine.length) html += '<br><b>عليك النهارده ' + mine.length + ' مهمة:</b><ul>' + mine.map(line).join('') + '</ul>';
    if (extra) html += extra;
    if (newCount) html += '<br><b>' + newCount + ' فكرة جديدة مستنية الفلترة.</b><br>';
    if (late.length) html += '<br><b>متأخر في الفريق (' + late.length + '):</b><ul>' + late.map(i => line(i).replace('</li>', ' — عند ' + (STAGES[i.stage].label) + '</li>')).join('') + '</ul>';
    html += '<br><a href="' + site + '">افتح استوديو المحتوى</a></div>';
    MailApp.sendEmail({ to: m.email, subject: (getsWeekly ? '📊 تقرير الأسبوع + ' : '') + 'مهامك النهارده - استوديو المحتوى' + (mine.length ? ' (' + mine.length + ')' : ''), htmlBody: html, name: 'استوديو المحتوى' });
    sent++;
  });
  return sent;
}

// تقرير الأسبوع (آخر 7 أيام) — بيتبعت الخميس مع إيميل الصبح
function weeklyHtml(ideas, team, camps, today) {
  const wk = new Date(Date.now() - 7 * 864e5).toISOString();
  const inWk = s => String(s || '') >= wk;
  const live = ideas.filter(i => STAGES[i.stage] && STAGES[i.stage].role && i.stage !== 'new' && String(i.stage).indexOf('plan_') !== 0);
  const done = ideas.filter(i => ['published', 'camp_done'].indexOf(i.stage) >= 0 && inWk(i.stage_since));
  const late = live.filter(i => { const d = (i.deadlines || {})[i.stage]; return d && d < today; });
  const who = r => team.filter(t => t.roles.indexOf(r) >= 0).map(t => t.name).join(' / ') || r;
  const byWho = {};
  late.forEach(i => { const k = who(STAGES[i.stage].role); byWho[k] = (byWho[k] || 0) + 1; });
  const actC = camps.filter(c => c.status === 'active');
  let h = '<br><div style="background:#f7f3ec;border-radius:12px;padding:12px"><b>📊 تقرير الأسبوع (آخر 7 أيام)</b><ul>' +
    '<li>أفكار جديدة اتضافت: <b>' + ideas.filter(i => inWk(i.created_at)).length + '</b></li>' +
    '<li>اتنشر أو اترفع على الإعلانات: <b>' + done.length + '</b></li>' +
    '<li>شغال دلوقتي في الإنتاج: <b>' + live.length + '</b></li>' +
    '<li>متأخر: <b>' + late.length + '</b>' + (late.length ? ' — ' + Object.keys(byWho).map(k => k + ' (' + byWho[k] + ')').join('، ') : '') + '</li>' +
    (actC.length ? '<li>كامبينات شغالة: <b>' + actC.length + '</b></li>' : '') + '</ul>';
  if (done.length) h += '<b>اللي خلص الأسبوع ده:</b><ul>' + done.slice(0, 12).map(i => '<li>' + i.id + ' — ' + String(i.final_idea || i.summary).slice(0, 70) + (i.post_link ? ' — <a href="' + i.post_link + '">اللينك</a>' : '') + '</li>').join('') + '</ul>';
  if (typeof fsChatWeekly === 'function') { try { h += fsChatWeekly(team); } catch (e) {} }
  return h + '</div>';
}

// مرة واحدة من المحرر: فولدر الإنتاج + مشاركته مع الفريق + الملخص اليومي 8 الصبح بتوقيت السعودية
function installExtras() {
  const root = rootFolder();
  const shared = (props().getProperty('root_shared') || '').split(',');
  teamAll().filter(m => m.active).forEach(m => {
    if (shared.indexOf(m.email) >= 0) return;
    try { root.addEditor(m.email); shared.push(m.email); } catch (e) {}
  });
  props().setProperty('root_shared', shared.filter(Boolean).join(','));
  ScriptApp.getProjectTriggers().forEach(t => { if (t.getHandlerFunction() === 'dailyDigest') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('dailyDigest').timeBased().everyDays(1).atHour(8).inTimezone('Asia/Riyadh').create();
  // فولدرات للأفكار المعتمدة اللي لسه مالهاش
  const sh = ideasSheet();
  readIdeas().forEach(i => {
    if (i.folder || !STAGES[i.stage] || !STAGES[i.stage].role || i.stage === 'new') return;
    const g = getIdea(i.id); ensureFolder(g.obj); if (g.obj.folder) writeIdea(g.row, g.obj);
  });
  Logger.log('root: ' + root.getUrl());
  return root.getUrl();
}

// ======= التأجيل والأرشفة =======
function snoozeIdea(user, p) {
  const g = getIdea(p.id), o = g.obj;
  if (!canFilterIdea(user, o)) throw new Error('التأجيل لـ' + whoS('approver'));
  if (o.stage !== 'new') throw new Error('الفكرة دي اتفلترت قبل كده');
  o.snooze_until = p.until ? String(p.until).slice(0, 10) : '';
  o.log.push(logEntry(user, p.until ? 'أجّلها لـ ' + o.snooze_until : 'رجّعها من التأجيل'));
  return writeIdea(g.row, o);
}
function archiveIdea(user, p) {
  const g = getIdea(p.id), o = g.obj;
  if (!(can(user, 'approver') || (isBackupUser(user) && overdueNew(o)))) throw new Error('الأرشفة لـ' + whoS('approver'));
  if (['new', 'rejected'].indexOf(o.stage) < 0) throw new Error('مينفعش تتأرشف وهي شغالة');
  setStage(o, 'archived');
  o.decision = 'مؤرشفة';
  o.log.push(logEntry(user, 'أرشفها' + backupTag(user)));
  return writeIdea(g.row, o);
}
// ترجيع فكرة من الأرشيف للفلترة (لو اتأرشفت بالغلط أو لوحدها)
function unarchiveIdea(user, p) {
  if (!can(user, 'approver') && !isBackupUser(user)) throw new Error('الترجيع لـ' + whoS('approver'));
  const g = getIdea(p.id), o = g.obj;
  if (o.stage !== 'archived') throw new Error('الفكرة دي مش في الأرشيف');
  setStage(o, 'new');
  o.decision = ''; o.snooze_until = '';
  o.log.push(logEntry(user, 'رجّعها من الأرشيف للفلترة'));
  return writeIdea(g.row, o);
}


// ======= الهيكل التنظيمي =======
const SH_DEPT = 'الأقسام';
const DEPT_HEAD = ['id', 'name', 'icon', 'head_email', 'mission', 'roles', 'order'];
const ALL_ROLES = ['admin', 'owner', 'approver', 'manager', 'writer', 'reviewer', 'shooter', 'designer', 'publisher', 'ads', 'adsok', 'tags', 'member'];
const DEPT_SEED = [
  ['mgmt', 'الإدارة العامة', '🏛', '', 'الرؤية والقرارات الكبيرة\nمتابعة الأداء وتقرير الأسبوع\nمتابعة الكامبينات وإيقافها لو لزم', 'manager,owner', 1],
  ['mkt', 'التسويق والإعلانات', '📣', '', 'خطة التسويق وفتح الكامبينات\nاعتماد قطع الكامبين\nرفع الإعلانات ومتابعتها\nإدارة السيستم', 'member,ads', 2],
  ['content', 'المحتوى', '✍️', '', 'فلترة الأفكار واعتمادها\nالبريف والسيناريو\nالمراجعة والتصوير\nالخطة الشهرية والاعتماد النهائي', 'writer', 3],
  ['design', 'التصميم والإنتاج', '🎨', '', 'التصميم والمونتاج\nتسليم النسخ النهائية على الدرايف', 'designer', 4],
  ['social', 'النشر والسوشيال ميديا', '📱', '', 'النشر على المنصات\nالكابشن والهاشتاجات\nالسيو', 'publisher', 5],
  ['sales', 'المبيعات ومتابعة الفريق', '📈', '', 'متابعة الشغل والتأخير\nأفكار من واقع العملاء\nفتح كامبينات', 'manager,member', 6]
];
const TEAM_SEED = {
  '': ['mgmt', 'المالك'], '': ['mkt', 'مدير التسويق'], 
  '': ['mkt', 'مسؤول الإعلانات'], '': ['content', 'مدير المحتوى'], '': ['content', 'كاتبة محتوى'],
  '': ['content', 'مراجعة المحتوى والتصوير'], '': ['design', 'مصمم ومونتير'],
  '': ['social', 'مسؤولة النشر'], '': ['social', 'السيو والهاشتاجات'], '': ['sales', 'متابعة الفريق والمبيعات']
};
function deptSheet() {
  const ss = SS();
  let sh = ss.getSheetByName(SH_DEPT);
  if (!sh) {
    sh = ss.insertSheet(SH_DEPT);
    sh.getRange(1, 1, 1, DEPT_HEAD.length).setValues([DEPT_HEAD]).setFontWeight('bold').setBackground('#efe6d6');
    sh.getRange(2, 1, DEPT_SEED.length, DEPT_HEAD.length).setValues(DEPT_SEED);
    sh.setFrozenRows(1); sh.setRightToLeft(true);
    const t = ss.getSheetByName(SH_TEAM);
    t.getRange(1, 5, 1, 2).setValues([['القسم', 'المسمى']]).setFontWeight('bold').setBackground('#efe6d6');
    const v = t.getDataRange().getValues();
    for (let i = 1; i < v.length; i++) { const s = TEAM_SEED[String(v[i][0]).trim().toLowerCase()]; if (s && !v[i][4]) t.getRange(i + 1, 5, 1, 2).setValues([s]); }
  }
  return sh;
}
function deptList() {
  const v = deptSheet().getDataRange().getValues();
  return v.slice(1).filter(r => r[0]).map(r => ({ id: String(r[0]), name: String(r[1]), icon: String(r[2] || ''), head_email: String(r[3] || '').trim().toLowerCase(), mission: String(r[4] || ''), roles: String(r[5] || '').split(',').map(s => s.trim()).filter(Boolean), order: Number(r[6]) || 99 })).sort((a, b) => a.order - b.order);
}
// للكل: من غير إيميلات
function deptPublic() {
  const t = teamAll();
  return deptList().map(d => ({ id: d.id, name: d.name, icon: d.icon, mission: d.mission, roles: d.roles, order: d.order, head: ((t.filter(m => m.email === d.head_email && m.active)[0]) || {}).name || '' }));
}
// أسماء اللي ماسكين دور معيّن — عشان مفيش اسم مكتوب بالإيد
function whoS(role) {
  const n = teamAll().filter(m => m.active && m.roles.indexOf(role) >= 0).map(m => m.name);
  return n.length ? n.join(' أو ') : ({ approver: 'الاعتماد', writer: 'الكتابة', reviewer: 'المراجعة', owner: 'المالك' }[role] || role);
}
function orgAdminOnly(user) { if (user.roles.indexOf('admin') < 0) throw new Error('إدارة الهيكل والأشخاص للأدمن بس'); }
function orgSaveDept(user, p) {
  orgAdminOnly(user);
  const name = String(p.name || '').trim(); if (!name) throw new Error('اكتب اسم القسم');
  const roles = (p.roles || []).map(String).filter(r => ALL_ROLES.indexOf(r) >= 0 && r !== 'admin');
  const sh = deptSheet(), v = sh.getDataRange().getValues();
  const id = p.id || ('d' + Utilities.formatDate(new Date(), 'Asia/Riyadh', 'yyMMddHHmmss'));
  const row = [id, name, String(p.icon || '🏢'), String(p.head_email || '').trim().toLowerCase(), String(p.mission || ''), roles.join(','), Number(p.order) || v.length];
  for (let i = 1; i < v.length; i++) if (String(v[i][0]) === id) { sh.getRange(i + 1, 1, 1, row.length).setValues([row]); return { depts: deptList() }; }
  if (p.id) throw new Error('القسم مش موجود');
  sh.appendRow(row);
  return { depts: deptList() };
}
function orgDelDept(user, p) {
  orgAdminOnly(user);
  if (teamAll().some(m => m.active && m.dept === p.id)) throw new Error('انقل الأشخاص اللي في القسم ده الأول');
  const sh = deptSheet(), v = sh.getDataRange().getValues();
  for (let i = 1; i < v.length; i++) if (String(v[i][0]) === String(p.id)) { sh.deleteRow(i + 1); return { depts: deptList() }; }
  throw new Error('القسم مش موجود');
}
// إضافة أو تعديل شخص — صلاحياته، قسمه، ومشاركة الدرايف
function orgSaveMember(user, p) {
  orgAdminOnly(user);
  const email = String(p.email || '').trim().toLowerCase();
  if (!/^[^\s@,]+@[^\s@,]+\.[^\s@,]+$/.test(email)) throw new Error('الإيميل مش مظبوط');
  const name = String(p.name || '').trim(); if (!name) throw new Error('اكتب الاسم');
  const roles = (p.roles || []).map(String).filter((r, i, a) => ALL_ROLES.indexOf(r) >= 0 && a.indexOf(r) === i);
  if (!roles.length) roles.push('member');
  const active = p.active === false ? 'لا' : 'نعم';
  deptSheet();
  if (p.dept && !deptList().some(d => d.id === p.dept)) throw new Error('القسم مش موجود');
  const sh = SS().getSheetByName(SH_TEAM), v = sh.getDataRange().getValues();
  let row = -1;
  for (let i = 1; i < v.length; i++) if (String(v[i][0]).trim().toLowerCase() === email) { row = i + 1; break; }
  if (p.isNew && row > 0) throw new Error('الإيميل ده موجود في الفريق');
  if (!p.isNew && row < 0) throw new Error('الشخص ده مش موجود');
  if (email === user.email && (active === 'لا' || roles.indexOf('admin') < 0)) throw new Error('مينفعش تشيل صلاحية الأدمن من نفسك أو توقف حسابك');
  const others = teamAll().filter(m => m.active && m.email !== email && m.roles.indexOf('admin') >= 0);
  if (!others.length && (active === 'لا' || roles.indexOf('admin') < 0)) throw new Error('لازم يفضل أدمن واحد على الأقل');
  const vals = [email, name, roles.join(','), active, String(p.dept || ''), String(p.title || '')];
  if (row > 0) sh.getRange(row, 1, 1, 6).setValues([vals]); else sh.appendRow(vals);
  let drive = '';
  try {
    const shared = (props().getProperty('root_shared') || '').split(',').filter(Boolean);
    if (active === 'نعم' && shared.indexOf(email) < 0) { rootFolder().addEditor(email); shared.push(email); drive = 'واتشارك معاه فولدر الدرايف'; }
    if (active === 'لا' && shared.indexOf(email) >= 0) { rootFolder().removeEditor(email); shared.splice(shared.indexOf(email), 1); drive = 'واتشال من فولدر الدرايف'; }
    props().setProperty('root_shared', shared.join(','));
  } catch (e) { drive = '— مقدرتش أعدّل مشاركة الدرايف: ' + e.message; }
  if (active === 'لا') {
    const all = props().getProperties();
    Object.keys(all).forEach(k => { if (k.indexOf('s_') === 0) { try { if (JSON.parse(all[k]).email === email) props().deleteProperty(k); } catch (e) {} } });
  }
  return { drive: drive, team: adminTeam(user).team };
}

// ======= الكامبينات =======
const SH_CAMP = 'الكامبينات';
const CAMP_HEAD = ['id', 'name', 'product', 'due', 'note', 'by_email', 'by_name', 'created_at', 'status', 'target', 'ads'];
function campSheet() {
  const ss = SS();
  let sh = ss.getSheetByName(SH_CAMP);
  if (!sh) {
    sh = ss.insertSheet(SH_CAMP);
    sh.getRange(1, 1, 1, CAMP_HEAD.length).setValues([CAMP_HEAD]).setFontWeight('bold').setBackground('#efe6d6');
    sh.setFrozenRows(1); sh.setRightToLeft(true);
  }
  ['target', 'ads'].forEach(k => { const c = CAMP_HEAD.indexOf(k) + 1; if (String(sh.getRange(1, c).getValue()) !== k) sh.getRange(1, c).setValue(k); });
  const ih = ideasSheet();
  if (String(ih.getRange(1, COLS.length).getValue()) !== 'campaign') ih.getRange(1, COLS.length).setValue('campaign').setFontWeight('bold').setBackground('#efe6d6');
  return sh;
}
function campList() {
  const sh = SS().getSheetByName(SH_CAMP);
  if (!sh) return [];
  const v = sh.getDataRange().getValues();
  return v.slice(1).filter(r => r[0]).map(r => { const o = {}; CAMP_HEAD.forEach((h, i) => { let x = r[i]; if (x instanceof Date) x = Utilities.formatDate(x, 'Asia/Riyadh', 'yyyy-MM-dd'); o[h] = x === undefined ? '' : String(x); }); return o; });
}
// يفتح كامبين: المعتمد والمتابعة والإعلانات والمالك
function canCamp(user) { return can(user, 'approver') || can(user, 'manager') || can(user, 'ads') || can(user, 'owner'); }
function campCreate(user, p) {
  if (!canCamp(user)) throw new Error('فتح الكامبين للإدارة والتسويق والمحتوى والمتابعة بس');
  if (!p.name) throw new Error('اكتب اسم الكامبين');
  if (!p.due) throw new Error('حدد ميعاد الكامبين');
  const sh = campSheet(), now = new Date();
  let id = 'C' + Utilities.formatDate(now, 'Asia/Riyadh', 'yyMMdd-HHmmss');
  if (campList().some(x => x.id === id)) id += '-' + Math.floor(Math.random() * 90 + 10);
  sh.appendRow([id, String(p.name), String(p.product || ''), "'" + String(p.due).slice(0, 10), String(p.note || ''), user.email, user.name, now.toISOString(), 'active', String(p.target || '')]);
  const pieces = (p.pieces || []).filter(x => x && x.summary);
  pieces.forEach(x => campAdd(user, Object.assign({}, x, { campaign: id })));
  return { campaigns: campList(), id: id };
}
// تعديل الكامبين (الاسم والميعاد والشروط والمنصات). لو الميعاد اتغير: القطع الشغالة اللي كانت على ميعاد الكامبين بتمشي معاه بمواعيد مراحلها
function campEdit(user, p) {
  if (!canCamp(user)) throw new Error('تعديل الكامبين للإدارة والتسويق والمحتوى والمتابعة بس');
  const c = campList().filter(x => x.id === p.id)[0];
  if (!c) throw new Error('الكامبين مش موجودة');
  if (c.status !== 'active') throw new Error('الكامبين دي اتقفلت');
  const name = String(p.name === undefined ? c.name : p.name).trim().slice(0, 200), due = String(p.due || c.due).slice(0, 10), was = String(c.due).slice(0, 10);
  if (!name) throw new Error('اكتب اسم الكامبين');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(due)) throw new Error('حدد ميعاد الكامبين');
  const sh = campSheet(), v = sh.getDataRange().getValues();
  const row = v.findIndex((r, i) => i && String(r[0]) === String(c.id)) + 1; if (row < 2) throw new Error('الكامبين مش موجودة');
  const set = (k, x) => sh.getRange(row, CAMP_HEAD.indexOf(k) + 1).setValue(x);
  if (name !== c.name) set('name', name);
  if (due !== was) set('due', "'" + due);
  if (p.note !== undefined) set('note', String(p.note).slice(0, 4000));
  if (due !== was) readIdeas().filter(o => o.campaign === c.id && STAGES[o.stage] && STAGES[o.stage].role && String(o.publish_date).slice(0, 10) === was).forEach(x => {
    const g = getIdea(x.id), o = g.obj, keep = (o.deadlines || {}).back;
    o.publish_date = due; o.deadlines = Object.assign(planDeadlines(due, o.kind), keep ? { back: keep } : {});
    o.log.push(logEntry(user, 'ميعاد الكامبين اتغير لـ ' + due));
    writeIdea(g.row, o);
  });
  return { campaigns: campList() };
}
// ملف متختار من المكتبة للكامبين: بيانات العرض بس، ولينكه درايف أو مرفوع على المنصة
function campPick(f, sub, user) {
  const id = /^[\w-]{6,120}$/.test(String(f.file_id || '')) ? String(f.file_id) : '', url = String(f.url || (id ? 'https://drive.google.com/file/d/' + id + '/view' : ''));
  if (!/^https:\/\//.test(url)) throw new Error('الملف ده مالوش لينك يتفتح');
  const ratio = /^[\d.]{1,4}:\d{1,2}$/.test(String(f.ratio || '')) ? String(f.ratio) : '', pic = k => /^https:\/\//.test(String(f[k] || '')) ? { [k]: String(f[k]).slice(0, 1500) } : {};
  return Object.assign({ name: String(f.name || 'ملف من المكتبة').slice(0, 200), id: id, url: url, mime: String(f.mime || '').slice(0, 80), size: Number(f.size) || 0, sub: sub, lib: true, by: user.name, at: new Date().toISOString() }, ratio ? { ratio: ratio } : {}, pic('thumb'), pic('view'));
}
// أي حد من الفريق يضيف قطعة/فكرة جوه الكامبين — بتبدأ عند الكتابة على طول
function campAdd(user, p) {
  const c = campList().filter(x => x.id === p.campaign)[0];
  if (!c) throw new Error('الكامبين مش موجودة');
  if (c.status !== 'active') throw new Error('الكامبين دي اتقفلت');
  if (!p.summary) throw new Error('اكتب فكرة القطعة');
  const due = String(p.due || c.due).slice(0, 10);
  const obj = {
    id: nextId(),
    created_at: new Date().toISOString(),
    created_by_email: user.email,
    created_by_name: user.name,
    kind: 'حملة',
    source_platform: p.source_platform || '',
    link: p.link || '',
    summary: p.summary,
    how_to_apply: p.how_to_apply || '',
    content_type: p.content_type || '',
    needs_shoot: p.needs_shoot === 'لا' ? 'لا' : (p.needs_shoot === 'نعم' ? 'نعم' : ''),
    product: String(c.product || '').slice(0, 140),
    publish_date: due,
    deadlines: planDeadlines(due, 'حملة'),
    decision: 'قطعة كامبين',
    final_idea: p.summary,
    campaign: c.id,
    log: [logEntry(user, 'أضاف قطعة لكامبين «' + c.name + '»')]
  };
  // من المكتبة: use = زي ما هو (لاعتماد الإعلانات على طول)، edit = تعديل عليه (للمصمم على طول)، like = حاجة شبهه (بريف جديد والفيديو مرجع)
  const pick = p.pick && ['use', 'edit', 'like'].indexOf(p.mode) >= 0 ? campPick(p.pick, p.mode === 'use' ? 'final' : 'raw', user) : null;
  if (pick && p.mode === 'edit' && !String(p.how_to_apply || '').trim()) throw new Error('اكتب التعديل المطلوب');
  if (pick && p.mode === 'like') obj.link = pick.url;
  if (pick && p.mode !== 'like') { obj.assets = JSON.stringify([pick]); obj.needs_shoot = 'لا'; }
  if (pick && p.mode === 'use') obj.files_link = pick.url;
  if (pick) obj.log.push(logEntry(user, { use: 'استخدم من المكتبة', edit: 'طلب تعديل على ملف من المكتبة', like: 'طلب حاجة شبه ملف من المكتبة' }[p.mode] + ': ' + pick.name));
  setStage(obj, !pick || p.mode === 'like' ? 'brief' : p.mode === 'edit' ? 'edit' : 'camp_ok');
  ensureFolder(obj);
  appendIdea(obj);
  return obj;
}
// v40: شيت محتوى الكامبين (نفس شيت الخطة) — كل سطر بيبقى قطعة في الكامبين وتبدأ عند المراجعة لأن الكلام اتكتب خلاص
function campSheetSend(user, p) {
  if (!can(user, 'writer')) throw new Error('كتابة شيت الكامبين لـ' + whoS('writer'));
  const c = campList().filter(x => x.id === p.id)[0];
  if (!c) throw new Error('الكامبين مش موجودة');
  if (c.status !== 'active') throw new Error('الكامبين دي اتقفلت');
  const rows = (p.rows || []).slice(0, 100);
  if (!rows.length) throw new Error('مفيش سطور');
  rows.forEach(r => { if (!r.idea) throw new Error('سطر ' + r.n + ': مفيش فكرة ولا كلام'); });
  const draft = plRows(SH_PDRAFT, c.id);
  rows.forEach(r => { const d = draft.filter(x => Number(x.n) === Number(r.n))[0]; if (d && d.idea_id) throw new Error('سطر ' + r.n + ' اتبعت قبل كده'); });
  const ids = [];
  rows.forEach(r => {
    const due = /^\d{4}-\d{2}-\d{2}$/.test(String(r.date)) ? String(r.date) : String(c.due).slice(0, 10);
    const obj = {
      id: nextId(), created_at: new Date().toISOString(), created_by_email: user.email, created_by_name: user.name,
      kind: 'حملة', source_platform: 'شيت الكامبين', link: r.ref || '', summary: r.idea, how_to_apply: r.notes || '',
      content_type: ['بوست', 'ريل', 'ستوري', 'كاروسيل'].indexOf(r.type) >= 0 ? r.type : 'بوست', needs_shoot: r.shoot === 'تصوير' ? 'نعم' : 'لا',
      brief: r.caption || '', caption: r.caption || '', script: r.script || '',
      product: String(r.product || c.product || '').slice(0, 140), publish_date: due, deadlines: planDeadlines(due, 'حملة'),
      decision: 'قطعة كامبين', final_idea: r.idea, campaign: c.id,
      log: [logEntry(user, 'كتبت القطعة في شيت كامبين «' + c.name + '» وبعتتها للمراجعة')]
    };
    setStage(obj, 'review');
    ensureFolder(obj);
    appendIdea(obj);
    ids.push(obj.id);
    const d = draft.filter(x => Number(x.n) === Number(r.n))[0]; if (d) d.idea_id = obj.id;
  });
  if (draft.length) plWrite(SH_PDRAFT, c.id, draft, user);
  return { ids: ids };
}
// ======= v41: مكتبة الميديا — كل ملف بيترفع من البرنامج بيتسجل هنا (الملف نفسه على الدرايف) =======
const LIB_SH = 'مكتبة الميديا';
const LIB_HEAD = ['id', 'file_id', 'name', 'mime', 'size', 'url', 'kind', 'sub', 'idea_id', 'product', 'campaign', 'month', 'status', 'note', 'by', 'by_email', 'at'];
const LIB_STAGE_ROLE = { shoot: 'shooter', raw_ok: 'approver', edit: 'designer', final_ok: 'approver', ready: 'publisher', camp_ok: 'ads', camp_ready: 'ads' };
function libSheet() {
  const ss = SS(); let sh = ss.getSheetByName(LIB_SH);
  if (!sh) { sh = ss.insertSheet(LIB_SH); sh.appendRow(LIB_HEAD); }
  return sh;
}
// المصمم يقدر يبدّل شغله وهو لسه مستني الاعتماد، والمصوّر كمان وتصويره مستني
function libCanIdea(user, o) { const need = LIB_STAGE_ROLE[o.stage]; return !!(need && can(user, need)) || ((o.stage === 'final_ok' || o.stage === 'camp_ok') && can(user, 'designer')) || (o.stage === 'raw_ok' && can(user, 'shooter')); }
function libAdd(user, p) {
  if (!p.file_id) throw new Error('الملف ما اترفعش');
  const mime = String(p.mime || ''), kind = /^video\//.test(mime) ? 'video' : (/^image\//.test(mime) ? 'image' : 'file');
  const sub = p.sub === 'raw' ? 'raw' : 'final', now = new Date().toISOString();
  let product = String(p.product || '').slice(0, 140), campaign = String(p.campaign || ''), month = /^\d{4}-\d{2}$/.test(String(p.month || '')) ? String(p.month) : now.slice(0, 7);
  const url = String(p.url || ('https://drive.google.com/file/d/' + p.file_id + '/view'));
  if (p.id) {
    const g = getIdea(p.id), o = g.obj;
    if (!libCanIdea(user, o)) throw new Error('رفع الملفات مش متاح ليك في المرحلة دي');
    product = product || String(o.product || '').slice(0, 140); campaign = o.campaign || campaign; month = o.plan || String(o.publish_date || '').slice(0, 7) || month;
    let a = []; try { a = JSON.parse(o.assets || '[]'); } catch (e) {}
    // swap = بدل اللي موجود (القديم بيفضل على الدرايف ومابيظهرش)، add = زيادة عليه
    // ratio = مقاس الملف. في قطع الكامبين التبديل بيبقى للمقاس نفسه بس، وباقي المقاسات بتفضل
    const ratio = /^[\d.]{1,4}:\d{1,2}$/.test(String(p.ratio || '')) ? String(p.ratio) : '';
    const swapped = p.swap ? a.filter(x => x && x.sub === sub && !x.old && (!(p.same && ratio) || !x.ratio || x.ratio === ratio)) : []; swapped.forEach(x => { x.old = now; });
    a.push({ name: p.name, id: p.file_id, url: url, mime: mime, size: Number(p.size) || 0, sub: sub, folder: /^https:\/\/drive\.google\.com\//.test(String(p.folder || '')) ? String(p.folder) : '', by: user.name, at: now, ...(p.thumb ? { thumb: String(p.thumb) } : {}), ...(p.view ? { view: String(p.view) } : {}), ...(p.add ? { add: true } : {}), ...(ratio ? { ratio: ratio } : {}) });
    o.assets = JSON.stringify(a);
    o.log.push(logEntry(user, (swapped.length ? 'بدّل الملف ' : 'رفع ملف ') + (sub === 'raw' ? 'خام' : 'نهائي') + ': ' + String(p.orig || p.name)));
    writeIdea(g.row, o);
  }
  const id = 'L' + Utilities.formatDate(new Date(), 'Asia/Riyadh', 'yyMMdd-HHmmss') + '-' + Math.floor(Math.random() * 900 + 100);
  libSheet().appendRow([id, String(p.file_id), String(p.name || ''), mime, Number(p.size) || 0, url, kind, sub, String(p.id || ''), product, campaign, month, '', String(p.note || '').slice(0, 300), user.name, user.email, now]);
  return { id: id };
}
// «اتنشر» للملفات العامة (اللي مش تبع قطعة) — اللي رفعه أو النشر أو الإدارة
function libMark(user, p) {
  const sh = libSheet(), v = sh.getDataRange().getValues(), H = v[0], iId = H.indexOf('id'), iSt = H.indexOf('status'), iBy = H.indexOf('by_email'), iIdea = H.indexOf('idea_id');
  for (let r = 1; r < v.length; r++) if (String(v[r][iId]) === String(p.id)) {
    if (String(v[r][iIdea])) throw new Error('الملف ده تبع قطعة — حالته من مرحلة القطعة');
    if (!(String(v[r][iBy]) === user.email || can(user, 'publisher') || can(user, 'approver'))) throw new Error('مش مسموحلك');
    sh.getRange(r + 1, iSt + 1).setValue(p.status === 'published' ? 'published' : '');
    return { ok: true };
  }
  throw new Error('الملف مش موجود');
}
// ======= v42: مواسم مخصصة (فوق مواسم المملكة الثابتة) =======
const SA_SH = 'مواسم مخصصة', SA_HEAD = ['id', 'name', 'start', 'end', 'kind', 'lead', 'tip', 'status', 'by', 'at'];
function saSheet() { const ss = SS(); let sh = ss.getSheetByName(SA_SH); if (!sh) { sh = ss.insertSheet(SA_SH); sh.appendRow(SA_HEAD); } return sh; }
function saCanEdit(user) { return ['approver', 'manager', 'owner', 'writer', 'ads'].some(r => can(user, r)); }
function seasonAdd(user, p) {
  if (!saCanEdit(user)) throw new Error('إضافة المواسم للإدارة والمحتوى والإعلانات');
  const name = String(p.name || '').trim().slice(0, 80), st = String(p.start || ''), en = String(p.end || p.start || '');
  if (!name) throw new Error('اكتب اسم الموسم');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(st) || !/^\d{4}-\d{2}-\d{2}$/.test(en) || en < st) throw new Error('التاريخ غلط');
  const id = 'S' + Utilities.formatDate(new Date(), 'Asia/Riyadh', 'yyMMdd-HHmmss');
  saSheet().appendRow([id, name, st, en, 'custom', Math.max(0, Math.min(90, parseInt(p.lead, 10) || 14)), String(p.tip || '').slice(0, 300), 'on', user.name, new Date().toISOString()]);
  return { id: id };
}
function seasonOff(user, p) {
  if (!saCanEdit(user)) throw new Error('مش مسموحلك');
  const sh = saSheet(), v = sh.getDataRange().getValues();
  for (let r = 1; r < v.length; r++) if (String(v[r][0]) === String(p.id)) { sh.getRange(r + 1, SA_HEAD.indexOf('status') + 1).setValue('off'); return { ok: true }; }
  throw new Error('الموسم مش موجود');
}
// v43: تظبيط اسم المنتج في كل الأفكار (من أسماء قديمة مكتوبة باليد لأسماء المتجر)
function prodRename(user, p) {
  if (!['approver', 'admin', 'manager', 'owner'].some(r => can(user, r))) throw new Error('تظبيط المنتجات للإدارة');
  const from = String(p.from || ''), to = String(p.to || '').trim().slice(0, 300);
  if (!from || !to) throw new Error('ناقص');
  const sh = ideasSheet(), n = sh.getLastRow() - 1; if (n < 1) return { n: 0 };
  const vals = sh.getRange(2, 1, n, COLS.length).getValues(), pi = COLS.indexOf('product'), li = COLS.indexOf('log');
  let k = 0;
  vals.forEach((r, i) => { if (String(r[pi]) === from) { r[pi] = to; let lg = []; try { lg = JSON.parse(r[li] || '[]'); } catch (e) {} lg.push(logEntry(user, 'ظبط اسم المنتج: ' + from.slice(0, 60) + ' ← ' + to.slice(0, 60))); r[li] = JSON.stringify(lg); sh.getRange(i + 2, 1, 1, COLS.length).setValues([r]); k++; } });
  return { n: k };
}
// ملاحظة على قطعة (أي حد) — بتوصل للي القطعة عنده، ومش بتوقف الشغل
function campNote(user, p) {
  if (!p.note) throw new Error('اكتب الملاحظة');
  const g = getIdea(p.id), o = g.obj;
  if (!o.campaign) throw new Error('دي مش قطعة كامبين');
  o.log.push(logEntry(user, '💬 ملاحظة: ' + String(p.note)));
  return writeIdea(g.row, o);
}
// ملاحظة على أي شغل (ممكن بالثانية في الفيديو) — بتوصل للي الشغل عنده
function ideaNote(user, p) {
  if (!p.note) throw new Error('اكتب الملاحظة');
  const g = getIdea(p.id), o = g.obj;
  o.log.push(logEntry(user, '💬 ملاحظة: ' + String(p.note).slice(0, 500)));
  return writeIdea(g.row, o);
}
// إيقاف/تشغيل قطعة: المعتمد والمالك (والأدمن)
function campHold(user, p) {
  if (!can(user, 'approver') && !can(user, 'owner')) throw new Error('الإيقاف لـ' + whoS('approver') + ' و' + whoS('owner'));
  const g = getIdea(p.id), o = g.obj;
  if (!o.campaign) throw new Error('دي مش قطعة كامبين');
  const d = o.deadlines || {};
  if (p.hold) {
    if (!p.note) throw new Error('اكتب سبب الإيقاف');
    if (!STAGES[o.stage] || !STAGES[o.stage].role) throw new Error('القطعة دي مش شغالة');
    d.held_from = o.stage; o.deadlines = d;
    setStage(o, 'camp_hold');
    o.log.push(logEntry(user, '⏸ وقّفها — ' + String(p.note)));
  } else {
    if (o.stage !== 'camp_hold') throw new Error('القطعة مش موقوفة');
    const back = d.held_from && STAGES[d.held_from] ? d.held_from : 'brief';
    delete d.held_from; o.deadlines = d;
    setStage(o, back);
    o.log.push(logEntry(user, '▶ شغّلها تاني' + (p.note ? ' — ' + String(p.note) : '')));
  }
  return writeIdea(g.row, o);
}
// ربط الكامبين بحملاتها على منصات الإعلان (من داشبورد الإعلانات): «منصة:رقم» بفاصلة، و'-' = مش مربوطة بحاجة، وفاضي = بالاسم لوحده
function campLink(user, p) {
  if (!canCamp(user)) throw new Error('ربط الكامبين للإدارة والتسويق والمحتوى والمتابعة بس');
  const ids = p.ads === '-' ? '-' : (Array.isArray(p.ads) ? p.ads : []).map(String).filter(x => /^[a-z]{2,12}:[\w.-]{1,60}$/.test(x)).slice(0, 30).join(',');
  const sh = campSheet(), v = sh.getDataRange().getValues();
  for (let i = 1; i < v.length; i++) if (String(v[i][0]) === String(p.id)) { sh.getRange(i + 1, CAMP_HEAD.indexOf('ads') + 1).setValue(ids); return { campaigns: campList() }; }
  throw new Error('الكامبين مش موجودة');
}
// قفل الكامبين لما تخلص
function campClose(user, p) {
  if (!canCamp(user)) throw new Error('مش عندك');
  const sh = campSheet(), v = sh.getDataRange().getValues();
  for (let i = 1; i < v.length; i++) if (String(v[i][0]) === String(p.id)) { sh.getRange(i + 1, CAMP_HEAD.indexOf('status') + 1).setValue(p.reopen ? 'active' : 'done'); return { campaigns: campList() }; }
  throw new Error('الكامبين مش موجودة');
}

// ======= طلب أفكار لمنتج (كل واحد فكرة على الأقل خلال 24 ساعة) =======
const SH_REQ = 'طلبات الأفكار';
function reqSheet() {
  const ss = SS();
  let sh = ss.getSheetByName(SH_REQ);
  if (!sh) {
    sh = ss.insertSheet(SH_REQ);
    sh.getRange(1, 1, 1, 7).setValues([['id', 'product', 'note', 'by_email', 'by_name', 'created_at', 'due_at']]).setFontWeight('bold').setBackground('#efe6d6');
    sh.setFrozenRows(1); sh.setRightToLeft(true);
  }
  return sh;
}
function reqList() {
  const sh = SS().getSheetByName(SH_REQ);
  if (!sh) return [];
  const v = sh.getDataRange().getValues(), head = v[0], lim = Date.now() - 30 * 864e5;
  return v.slice(1).filter(r => r[0]).map(r => { const o = {}; head.forEach((h, i) => { let x = r[i]; if (x instanceof Date) x = x.toISOString(); o[h] = x; }); return o; })
    .filter(o => new Date(o.created_at).getTime() > lim);
}
function reqCreate(user, p) {
  if (!can(user, 'approver')) throw new Error('طلب الأفكار لـ' + whoS('approver'));
  if (!p.product) throw new Error('اكتب المنتج');
  const now = new Date();
  reqSheet().appendRow(['R' + Utilities.formatDate(now, 'Asia/Riyadh', 'yyMMdd-HHmm'), String(p.product), String(p.note || ''), user.email, user.name, now.toISOString(), new Date(now.getTime() + 864e5).toISOString()]);
  return { requests: reqList() };
}
function reqProduct(id) { const r = reqList().filter(x => x.id === id)[0]; return r ? r.product : ''; }

// ======= الخطة الشهرية =======
function planLoad(month) {
  const sh = ideasSheet(), n = sh.getLastRow() - 1;
  const vals = n > 0 ? sh.getRange(2, 1, n, COLS.length).getValues() : [];
  const pi = COLS.indexOf('plan'), idx = [];
  vals.forEach((r, k) => { if (String(r[pi]) === month) idx.push(k); });
  // pend = القطع اللي لسه بتعدّي على المراجعة والاعتماد. خطة معتمدة ممكن يتضاف عليها جزء جديد، فالمعتمد مابيتلمسش
  const si = COLS.indexOf('stage'), pend = idx.filter(r => ['plan_draft', 'plan_review', 'plan_ok'].indexOf(String(vals[r][si])) >= 0);
  return { sh: sh, vals: vals, idx: idx, pend: pend, save: list => list.forEach(r => sh.getRange(r + 2, 1, 1, COLS.length).setValues([vals[r]])) };
}
function planUpload(user, p) {
  if (!can(user, 'writer')) throw new Error('رفع الخطة لـ' + whoS('writer'));
  const month = String(p.month || '');
  if (!/^\d{4}-\d{2}$/.test(month)) throw new Error('الشهر غلط');
  const rows = p.rows || [];
  if (!rows.length) throw new Error('الشيت فاضي');
  const P = planLoad(month), stI = COLS.indexOf('stage');
  if (P.pend.length < P.idx.length && !p.add) throw new Error('خطة الشهر ده اتعتمدت واتوزعت خلاص. اللي عايز يتزوّد يتبعت من «كمّل الخطة المعتمدة»');
  if (p.add && P.pend.some(r => String(P.vals[r][stI]) === 'plan_ok')) throw new Error('الإضافة اللي فاتت مستنية الاعتماد. استنى لما تتعتمد أو ترجع');
  // أرقام الإضافة بتكمّل بعد آخر رقم في المعتمد
  const from = Math.max.apply(null, [0].concat(P.idx.filter(r => P.pend.indexOf(r) < 0).map(r => parseInt(String(P.vals[r][0]).split('-').pop(), 10) || 0)));
  rows.forEach((r, k) => {
    if (!(r.type === 'ستوري' && !r.date)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(String(r.date)) || String(r.date).slice(0, 7) !== month) throw new Error('سطر ' + (k + 1) + ': التاريخ مش في الشهر');
      if (!G.friday && new Date(r.date + 'T12:00:00Z').getUTCDay() === 5) throw new Error('سطر ' + (k + 1) + ': يوم جمعة');
    }
    if (!r.idea) throw new Error('سطر ' + (k + 1) + ': مفيش فكرة ولا كابشن');
  });
  P.pend.slice().reverse().forEach(r => P.sh.deleteRow(r + 2));
  const now = new Date().toISOString(), yymm = month.slice(2, 4) + month.slice(5, 7);
  const out = rows.map((r, k) => rowVals({
    id: 'M' + yymm + '-' + String(from + k + 1).padStart(2, '0'), created_at: now, created_by_email: user.email, created_by_name: user.name,
    kind: 'خطة', source_platform: 'الخطة الشهرية', link: r.ref || '', summary: r.idea, how_to_apply: r.notes || '', final_idea: r.idea,
    content_type: ['بوست', 'ريل', 'ستوري', 'كاروسيل'].indexOf(r.type) >= 0 ? r.type : 'بوست', needs_shoot: r.shoot === 'تصوير' ? 'نعم' : 'لا', brief: r.caption || '', caption: r.caption || '', script: r.script || '',
    product: r.product || '', publish_date: r.date || '', plan: month, deadlines: planStageDl(month, 'plan_review'), stage: 'plan_review', stage_since: now, updated_at: now,
    log: [logEntry(user, from ? 'رفع إضافة على الخطة الشهرية' : 'رفع الخطة الشهرية')]
  }));
  const sh = ideasSheet();
  sh.getRange(sh.getLastRow() + 1, 1, out.length, COLS.length).setValues(out);
  return { count: out.length };
}
function planFromSheet(user, p) {
  if (!can(user, 'writer')) throw new Error('رفع الخطة لـ' + whoS('writer'));
  let ss;
  try { ss = SpreadsheetApp.openByUrl(String(p.url || '').trim()); }
  catch (e) { throw new Error('مقدرتش أفتح الشيت — شاركيه مع حساب المنصة (صلاحية عرض تكفي)'); }
  const sh = ss.getSheets()[0];
  return { title: ss.getName(), values: sh.getDataRange().getDisplayValues() };
}
function planEdit(user, p) {
  const P = planLoad(String(p.month)), ch = {}, done = {}, changed = [];
  (p.changes || []).forEach(c => { ch[c.id] = c.fields || {}; done[c.id] = !!c.done; });
  const allowed = ['final_idea', 'brief', 'caption', 'script', 'product', 'needs_shoot', 'content_type', 'link'];
  P.idx.forEach(r => {
    const o = rowToObj(COLS, P.vals[r]), f = ch[o.id];
    if (!f) return;
    const role = { plan_draft: 'writer', plan_review: 'reviewer', plan_ok: 'approver' }[o.stage];
    // الكاتب بيعدّل القطعة اللي اتطلب تعديلها بس، والباقي للي الخطة عنده
    const asked = planAsked(o), writer = asked && can(user, 'writer');
    if (!role || !(can(user, role) || writer)) throw new Error('التعديل على الخطة مش عندك دلوقتي');
    allowed.forEach(k => { if (f[k] !== undefined && !(k === 'link' && !f[k])) o[k] = String(f[k]); }); // المرجع بيتبدّل ومابيتمسحش
    o.log.push(logEntry(user, 'عدّل في الخطة'));
    if (done[o.id] && writer) { planAskDone(o); o.log.push(logEntry(user, '✅ سلّم التعديل')); }
    o.updated_at = new Date().toISOString();
    P.vals[r] = rowVals(o); changed.push(r);
  });
  P.save(changed);
  return { changed: changed.length };
}
// ======= مسودة الخطة جوه السيستم + نسخة ثابتة من كل خطة بعد اعتمادها =======
const SH_PDRAFT = 'مسودات الخطة', SH_PARCH = 'أرشيف الخطط';
const PL_FIELDS = ['date', 'type', 'product', 'design', 'tov', 'caption', 'subtitle', 'ref', 'shoot', 'notes'];
function plSheet(name) {
  const ss = SS();
  let sh = ss.getSheetByName(name);
  if (!sh) { sh = ss.insertSheet(name); sh.appendRow(['month', 'n'].concat(PL_FIELDS).concat(['idea_id', 'at', 'by'])); sh.setRightToLeft(true); }
  return sh;
}
function plRows(name, month) {
  const sh = SS().getSheetByName(name);
  if (!sh) return [];
  const v = sh.getDataRange().getValues(), head = v[0];
  return v.slice(1).filter(r => String(r[0]) === month).map(r => { const o = {}; head.forEach((h, i) => { let x = r[i]; if (x instanceof Date) x = x.toISOString().slice(0, 10); o[h] = x; }); return o; }).sort((a, b) => Number(a.n) - Number(b.n));
}
function plWrite(name, month, rows, user) {
  const sh = plSheet(name), v = sh.getDataRange().getValues();
  for (let i = v.length; i >= 2; i--) if (String(v[i - 1][0]) === month) sh.deleteRow(i);
  const now = new Date().toISOString();
  rows.forEach((r, k) => sh.appendRow([month, k + 1].concat(PL_FIELDS.map(f => String(r[f] == null ? '' : r[f]).slice(0, 4000))).concat([String(r.idea_id || ''), now, user.name])));
  return now;
}
function planDraftSave(user, p) {
  if (!can(user, 'writer')) throw new Error('كتابة الخطة لـ' + whoS('writer'));
  const month = String(p.month || '');
  if (/^C\d/.test(month)) {
    const c = campList().filter(x => x.id === month)[0];
    if (!c) throw new Error('الكامبين مش موجودة');
    if (c.status !== 'active') throw new Error('الكامبين دي اتقفلت');
    return { saved: (p.rows || []).length, at: plWrite(SH_PDRAFT, month, (p.rows || []).slice(0, 200), user) };
  }
  if (!/^\d{4}-\d{2}$/.test(month)) throw new Error('الشهر غلط');
  const P = planLoad(month), stI = COLS.indexOf('stage');
  if (P.idx.some(r => ['plan_draft'].indexOf(String(P.vals[r][stI])) < 0)) throw new Error('الخطة دي اتبعتت للمراجعة — التعديل دلوقتي من جدول الخطة');
  const rows = (p.rows || []).slice(0, 200);
  return { saved: rows.length, at: plWrite(SH_PDRAFT, month, rows, user) };
}
// نسخة ثابتة: من الأفكار بعد تعديلات المراجعة + تفاصيل المسودة (الكلام على التصميم وعنوان الريل)
function planSnapshot(user, month) {
  const P = planLoad(month), draft = plRows(SH_PDRAFT, month), rows = [];
  // الكلام من القطعة نفسها (بعد تعديلات المراجعة)، والمسودة للي القطعة مافيهوش
  P.idx.forEach(r => {
    const o = rowToObj(COLS, P.vals[r]), n = parseInt(String(o.id).split('-').pop(), 10), d = draft.filter(x => Number(x.n) === n)[0] || {}, t = G.script(o.script);
    rows.push({ date: String(o.publish_date || '').slice(0, 10), type: o.content_type, product: o.product, design: t.design || d.design || o.final_idea || o.summary,
      tov: t.tov || d.tov || '', caption: o.caption || o.brief || d.caption || '', subtitle: t.subtitle || d.subtitle || '', ref: [o.link, d.ref].find(x => /https?:\/\/\S/.test(String(x || ''))) || d.ref || o.link || '', shoot: String(o.needs_shoot) === 'لا' ? 'تصميم' : 'تصوير', notes: d.notes || '', idea_id: o.id });
  });
  if (rows.length) plWrite(SH_PARCH, month, rows, user);
  return rows.length;
}
// مواعيد الخطة من times.js (مشترك مع الواجهة): 3 دفعات، ولو الخطة اتأخرت الأيام الباقية بتتقسم عليهم
function planBatchDeadlines(pub0, month) { return G.times.piece(pub0, month, ymd(new Date())); }
const planStageDl = (month, stage) => { const o = {}; o[stage] = G.times.stage(month, stage, ymd(new Date())); return o; };
// إعادة توزيع مواعيد القطع اللي لسه ماخلصتش (خطة اتأخرت أو اتغيّر ظرفها). المعتمد أو المتابعة
function planRetime(user, p) {
  if (!can(user, 'approver') && !can(user, 'manager')) throw new Error('توزيع المواعيد لـ' + whoS('approver') + ' أو المتابعة بس');
  const month = String(p.month || '');
  const P = planLoad(month), changed = [];
  P.idx.forEach(r => {
    const o = rowToObj(COLS, P.vals[r]);
    // ستوري كان عند المصمم من قبل القاعدة دي: بيتنقل لجاهز للنشر. stories = الستوري بس، من غير ما مواعيد الباقي تتغيّر
    if (noDesign(o) && ['edit', 'final_ok'].indexOf(o.stage) >= 0) {
      setStage(o, 'ready'); o.log.push(logEntry(user, 'الستوري مابيروحش للمصمم ← ' + STAGES.ready.label));
      o.updated_at = new Date().toISOString(); P.vals[r] = rowVals(o); changed.push(r); return;
    }
    if (p.stories) return;
    if (['brief', 'review', 'script_ok', 'shoot', 'raw_ok', 'edit', 'final_ok'].indexOf(o.stage) < 0) return;
    o.deadlines = G.times.retime(o.deadlines, o.stage, planBatchDeadlines(String(o.publish_date || '').slice(0, 10), month));
    o.log.push(logEntry(user, 'وزّع المواعيد من جديد — دفعة ' + o.deadlines.batch));
    o.updated_at = new Date().toISOString();
    P.vals[r] = rowVals(o); changed.push(r);
  });
  if (!changed.length) throw new Error('مفيش قطع شغالة في خطة الشهر ده');
  P.save(changed);
  return { changed: changed.length };
}
function planDecide(user, p) {
  const P = planLoad(String(p.month)), stI = COLS.indexOf('stage');
  if (!P.idx.length) throw new Error('مفيش خطة للشهر ده');
  if (!P.pend.length) throw new Error('الخطة مش مستنية اعتماد');
  const st = String(P.vals[P.pend[0]][stI]);
  const need = st === 'plan_review' ? 'reviewer' : (st === 'plan_ok' ? 'approver' : '');
  if (!need) throw new Error('الخطة مش مستنية اعتماد');
  if (!can(user, need)) throw new Error('الخطوة دي مش عندك');
  if (p.decision === 'return' && !p.note) throw new Error('اكتب الملاحظات');
  // اللي معاه المراجعة والاعتماد الاتنين بيعتمد مرة واحدة: من غير كده الخطة كانت بترجعله هو نفسه يعتمدها تاني
  const both = st === 'plan_review' && user.roles.indexOf('approver') >= 0;
  const go = p.decision !== 'return' && (st === 'plan_ok' || both);
  P.pend.forEach(r => {
    const o = rowToObj(COLS, P.vals[r]), ask = planAsked(o) ? o.review_note : '';
    if (ask) o.review_note = '';
    if (p.decision === 'return') { setStage(o, 'plan_draft'); o.deadlines = planStageDl(String(p.month), 'plan_draft'); o.review_note = [p.note, ask].filter(Boolean).join('\n'); o.log.push(logEntry(user, 'رجّع الخطة لـ' + whoS('writer') + ' — ' + p.note)); }
    else if (!go) { setStage(o, 'plan_ok'); o.deadlines = planStageDl(String(p.month), 'plan_ok'); o.log.push(logEntry(user, 'راجعت الخطة وبعتتها لـ' + whoS('approver'))); }
    else {
      o.decision = 'خطة شهرية معتمدة';
      o.deadlines = planBatchDeadlines(String(o.publish_date || '').slice(0, 10), String(p.month));
      setStage(o, afterOk(o));
      ensureFolder(o);
      o.log.push(logEntry(user, (both ? 'راجع واعتمد' : 'اعتمد') + ' الخطة الشهرية — دفعة ' + o.deadlines.batch));
    }
    o.updated_at = new Date().toISOString();
    P.vals[r] = rowVals(o);
  });
  P.save(P.pend);
  if (go) { try { planSnapshot(user, String(p.month)); } catch (e) {} }
  return { ok: true, live: go };
}
function extraDigest(m, ideas) {
  let h = '';
  if (!(m.roles.length === 1 && m.roles[0] === 'admin')) reqList().forEach(r => {
    if (r.by_email === m.email || Date.now() > new Date(r.due_at).getTime() + 864e5) return;
    const n = ideas.filter(i => i.request === r.id && String(i.created_by_email) === m.email).length;
    if (n < 1) h += '<br>🎯 مطلوب منك <b>فكرة</b> لمنتج <b>' + r.product + '</b> قبل ' + Utilities.formatDate(new Date(r.due_at), 'Asia/Riyadh', 'd/M h:mm a') + '<br>';
  });
  const plans = {};
  ideas.forEach(i => { if (String(i.stage).indexOf('plan_') === 0) plans[i.plan] = i.stage; });
  Object.keys(plans).forEach(k => { const st = plans[k]; if (m.roles.indexOf(STAGES[st].role) >= 0) h += '<br>📅 خطة شهر ' + k + ' مستنياك: <b>' + STAGES[st].label + '</b><br>'; });
  return h;
}

// ======= الهاشتاجات (إضافات السيو والإعلانات — مش بيوقف عليها شغل) =======
function addTags(user, p) {
  const t = String(p.text || '').trim();
  if (!t) throw new Error('اكتب الهاشتاجات');
  const g = getIdea(p.id), o = g.obj;
  let a = []; try { a = JSON.parse(o.hashtags || '[]'); } catch (e) {}
  a.push({ by: user.name, text: t.slice(0, 1000), at: new Date().toISOString() });
  o.hashtags = JSON.stringify(a);
  return writeIdea(g.row, o);
}

// ======= رفع الملفات من السيستم للدرايف =======
function uploadAsset(user, p) {
  const o0 = getIdea(p.id).obj;
  const need = { shoot: 'shooter', raw_ok: 'approver', edit: 'designer', final_ok: 'approver', ready: 'publisher' }[o0.stage];
  if (!need || !can(user, need)) throw new Error('رفع الملفات مش متاح ليك في المرحلة دي');
  if (!p.data) throw new Error('الملف فاضي');
  if (!o0.folder) withLock(() => { const g = getIdea(p.id); ensureFolder(g.obj); writeIdea(g.row, g.obj); });
  const o1 = getIdea(p.id).obj, m = /folders\/([\w-]+)/.exec(String(o1.folder || ''));
  if (!m) throw new Error('فولدر الدرايف مش جاهز — كلّم المدير');
  const subName = p.sub === 'raw' ? SUB_RAW : SUB_FINAL;
  const root = DriveApp.getFolderById(m[1]), it = root.getFoldersByName(subName), dest = it.hasNext() ? it.next() : root.createFolder(subName);
  const orig = String(p.name || 'ملف'), ext = (orig.match(/\.[A-Za-z0-9]{2,5}$/) || [''])[0];
  const fname = o1.id + ' - ' + (p.sub === 'raw' ? 'خام' : 'نهائي') + ' - ' + Utilities.formatDate(new Date(), 'Asia/Riyadh', 'yyyy-MM-dd HHmm') + ' - ' + orig.replace(ext, '').slice(0, 40) + ext;
  const file = dest.createFile(Utilities.newBlob(Utilities.base64Decode(p.data), p.mime || 'application/octet-stream', fname));
  file.setDescription('استوديو المحتوى — ' + o1.id + ' — ' + String(o1.final_idea || o1.summary).slice(0, 80) + ' — رفعه ' + user.name);
  const asset = { name: fname, id: file.getId(), url: file.getUrl(), mime: p.mime || '', size: file.getSize(), sub: p.sub === 'raw' ? 'raw' : 'final', by: user.name, at: new Date().toISOString() };
  return withLock(() => {
    const g = getIdea(p.id), o = g.obj;
    let a = []; try { a = JSON.parse(o.assets || '[]'); } catch (e) {}
    a.push(asset); o.assets = JSON.stringify(a);
    o.log.push(logEntry(user, 'رفع ملف ' + (asset.sub === 'raw' ? 'خام' : 'نهائي') + ': ' + orig));
    writeIdea(g.row, o);
    return { asset: asset };
  });
}
function folderFiles(user, p) {
  const o = getIdea(p.id).obj, m = /folders\/([\w-]+)/.exec(String(o.folder || ''));
  if (!m) return { raw: [], final: [], folder: '' };
  const root = DriveApp.getFolderById(m[1]);
  const list = name => { const it = root.getFoldersByName(name); if (!it.hasNext()) return []; const f = it.next().getFiles(), out = []; while (f.hasNext() && out.length < 60) { const x = f.next(); out.push({ name: x.getName(), id: x.getId(), mime: x.getMimeType(), size: x.getSize(), url: x.getUrl() }); } return out; };
  return { raw: list(SUB_RAW), final: list(SUB_FINAL), folder: o.folder };
}

function authCheck() {
  Logger.log(MailApp.getRemainingDailyQuota());
  Logger.log(SpreadsheetApp.openById(SHEET_ID).getName());
}

function selfTest() {
  const sig = parseDerSig(u8(b64uToBytes('MEUCIBen_OhvmlZ2OzN4jQhfofe1mLDC8t8JtYsfn9McjLeiAiEAlO-4HtwbHyIzR6IGqu0DZsOlcPgSGRXY-OAIrymUdWA')));
  const t0 = Date.now();
  const ok = p256Verify(BigInt('0x205af67a02dc10a49880b66d2b93008dc4710b24738721f553b8ff51dfadb83b'), sig.r, sig.s,
    BigInt('0xec488deb7d63bee35673e0d49192acfb6b0608c9bfec4b9e12877d5fa69e9a2f'), BigInt('0x566be8add6791643138702622adcfc5eda1e5ed266784bc5dea30fb9387c246d'));
  const bad = p256Verify(BigInt('0x205af67a02dc10a49880b66d2b93008dc4710b24738721f553b8ff51dfadb83c'), sig.r, sig.s,
    BigInt('0xec488deb7d63bee35673e0d49192acfb6b0608c9bfec4b9e12877d5fa69e9a2f'), BigInt('0x566be8add6791643138702622adcfc5eda1e5ed266784bc5dea30fb9387c246d'));
  return { ok: ok, rejectsBad: !bad, ms: Date.now() - t0 };
}

// ======= كلمات السر المؤقتة (المدير بيحددها والعضو يغيرها أول دخول) =======
function mustChange(email) { const r = props().getProperty('pw_' + email); return !!(r && JSON.parse(r).temp); }
function changePassword(user, p) { setPassword(user.email, p.password, false); return { ok: true }; }
function adminTeam(user) {
  if (!can(user, 'admin')) throw new Error('الصفحة دي للمدير بس');
  const all = props().getProperties();
  return { depts: deptList(), team: teamAll().map(m => { const r = all['pw_' + m.email]; return { email: m.email, name: m.name, roles: m.roles, active: m.active, dept: m.dept, title: m.title, pw: r ? (JSON.parse(r).temp ? 'مؤقتة' : 'خاصة') : 'مفيش' }; }) };
}
function adminSetTemp(user, p) {
  if (!can(user, 'admin')) throw new Error('الصفحة دي للمدير بس');
  const m = memberByEmail(p.email);
  setPassword(m.email, p.password, true);
  return { ok: true };
}

// ======= الهوية والقوالب =======
const SH_BRAND = 'الهوية';
function brandSheet() {
  const ss = SS();
  let sh = ss.getSheetByName(SH_BRAND);
  if (!sh) {
    sh = ss.insertSheet(SH_BRAND);
    sh.getRange(1, 1, 1, 4).setValues([['النوع', 'الاسم', 'القيمة / اللينك', 'ملاحظة']]).setFontWeight('bold').setBackground('#efe6d6');
    sh.setFrozenRows(1); sh.setRightToLeft(true);
  }
  return sh;
}
function brandList() {
  const v = brandSheet().getDataRange().getValues().slice(1);
  return { items: v.map((r, i) => ({ row: i + 2, type: String(r[0]), name: String(r[1]), value: String(r[2]), note: String(r[3]) })).filter(x => x.name || x.value) };
}
function brandAdd(user, p) {
  if (!can(user, 'admin')) throw new Error('الإضافة للمدير بس');
  if (!p.name || !p.value) throw new Error('اكتب الاسم والقيمة أو اللينك');
  brandSheet().appendRow([p.type || 'رابط', p.name, p.value, p.note || '']);
  return brandList();
}
function brandDel(user, p) {
  if (!can(user, 'admin')) throw new Error('الحذف للمدير بس');
  const sh = brandSheet(); const r = +p.row;
  if (!(r >= 2 && r <= sh.getLastRow())) throw new Error('العنصر مش موجود');
  sh.deleteRow(r);
  return brandList();
}

// ======= جدول مهامي (درايف) =======
function myTasksSheet(user) {
  const key = 'mts_' + user.email;
  let ss = null; const id = props().getProperty(key);
  if (id) { try { ss = SpreadsheetApp.openById(id); } catch (e) { ss = null; } }
  if (!ss) {
    ss = SpreadsheetApp.create('جدول مهامي - ' + user.name + ' - استوديو المحتوى');
    props().setProperty(key, ss.getId());
    try { ss.addViewer(user.email); } catch (e) {}
  }
  const sh = ss.getSheets()[0];
  sh.clear(); sh.setRightToLeft(true);
  const cs = campList(), cn = id => ((cs.filter(c => c.id === id)[0]) || {}).name || '';
  const list = readIdeas().filter(i => STAGES[i.stage] && STAGES[i.stage].role && i.stage !== 'new' && can(user, STAGES[i.stage].role));
  const rows = [['الكود', 'الفكرة', 'المرحلة', 'النوع', 'بقالها (يوم)', 'موعد النشر', 'لينك الملفات', 'آخر ملاحظة', 'الكامبين']].concat(list.map(i => [
    i.id, i.final_idea || i.summary, STAGES[i.stage].label, i.content_type || '', Math.floor((Date.now() - new Date(i.stage_since)) / 864e5),
    i.publish_date ? "'" + String(i.publish_date).slice(0, 10) : '', i.files_link || '', i.review_note || '', i.campaign ? cn(i.campaign) : '']));
  sh.getRange(1, 1, rows.length, 9).setValues(rows);
  sh.getRange(1, 1, 1, 9).setFontWeight('bold').setBackground('#efe6d6');
  sh.setFrozenRows(1);
  sh.getRange(rows.length + 2, 1).setValue('اتحدّث: ' + Utilities.formatDate(new Date(), 'Asia/Riyadh', 'yyyy-MM-dd HH:mm') + ' — التعديل بيتم من السيستم نفسه');
  return { url: ss.getUrl() };
}

  if (!G.serverMode) {
    ensureFolder = function (o) { if (!o.folder) G.wantFolder(o.id); };
    folderHasFiles = function (o, sub) { return assetsOf(o, sub === SUB_RAW ? 'raw' : 'final').length > 0; };
  }
  return {
    fn: G.serverMode ? function (n) { return eval(n); } : null,
    run: function (action, payload, email) {
      try { __FSUSER = memberByEmail(email); } catch (e) { return JSON.stringify({ ok: false, error: String(e.message || e) }); }
      try { return doPost({ postData: { contents: JSON.stringify({ action: action, payload: payload || {}, token: 'fs' }) } }).s; }
      finally { __FSUSER = null; }
    },
    STAGES: STAGES, COLS: COLS
  };
};
