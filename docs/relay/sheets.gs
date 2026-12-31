/**
 * Mahal Comp — إضافة «شيت الخطة على جوجل شيت» لوسيط سلة (Apps Script «Mahal Comp - وسيط سلة» على حساب time.marketing2030).
 * الاستخدام: الخطة الشهرية في استوديو المحتوى. المنصة بتولّد شيت للشهر في فولدر محتوى البراند، الكاتب يملاه، والمنصة تسحبه.
 *
 *   { action: 'sheetMake', folderId, path: ['الاستوديو', 'خطط الشهور'], name, header: [...], rows: [[...]],
 *     lists: { '1': ['بوست','ريل'], ... } (قوايم اختيار لعمود برقمه من 0), hide: [10] (أعمدة تتخبى), editors: [emails] }
 *      ← { ok, id, url, created }     لو الشيت موجود بنفس الاسم في الفولدر بيرجّعه زي ما هو من غير ما يكتب عليه.
 *   { action: 'sheetRead', id, fillHead: 'رقم السطر', ensure: ['عمود ناقص', ...] }
 *      ← { ok, name, values: [[...]] }  القيم زي ما هي ظاهرة. fillHead: بداية عنوان عمود «رقم السطر»، أي سطر فيه كتابة ومن غير رقم بياخد رقم.
 *
 *   { action: 'sheetState', id, ensure: [...], beforeHead: 'رقم السطر', stateHead: 'الحالة', state: 'اتبعتت للمراجعة', lock: true|false }
 *      ← { ok, rows }   بيكتب الحالة قدام كل سطر فيه كتابة، وlock=true بيقفل الشيت للقراية بس (false بيفتحه).
 *
 *   sheetMake بـ layout: { title, header, sections: [{ name, rows }], cols: { cat, product, img, plink, shoot, rid }, spare, style, widths, own } + products: [[القسم، الاسم، اللينك، الصورة]]
 *      style (ألوان، وchips: لون لكل نوع) + widths (عرض كل عمود) + own (أول عمود من أعمدة المنصة): شكل الجدول الواحد من غير أشرطة أقسام (اسم القسم فاضي).
 *      ← نفس الرد. الشكل: صف عنوان، صف عناوين، وقسم لكل نوع، وتاب «المنتجات» بالصور، واختيار المنتج قايمة منه (cat: بمنتجات القسم المكتوب بس) واللينك والصورة (img) بيتملوا لوحدهم. replaceId بيسمّي الشيت القديم «(قديم)».
 *
 * التركيب: الصق الدوال دي في آخر ملف الوسيط، وفي doPost جنب سطر backupTabs ضيف:
 *      if (b.action === 'sheetMake') return out_({ status: 200, body: relaySheetMake_(b) });
 *      if (b.action === 'sheetRead') return out_({ status: 200, body: relaySheetRead_(b) });
 *      if (b.action === 'sheetState') return out_({ status: 200, body: relaySheetState_(b) });
 * بعدها: Deploy ← Manage deployments ← ✏️ ← New version ← Deploy (نفس اللينك).
 * محتاجة relayUploadFolder_ من uploads.gs (موجودة في الوسيط من الإصدار 14).
 */
function relaySheetMake_(req) {
  try {
    if (!req.folderId || !req.name || !Array.isArray(req.header)) return { ok: false, error: 'ناقص الفولدر أو الاسم أو العناوين' };
    var folder = relayUploadFolder_(req.folderId, req.path || []), name = String(req.name).slice(0, 150);
    // replaceId: الشيت القديم بيتسمّى «(قديم)» ويفضل في مكانه، وبيتعمل واحد جديد
    if (req.replaceId) { try { var oldF = DriveApp.getFileById(String(req.replaceId)); oldF.setName(oldF.getName() + ' (قديم ' + Utilities.formatDate(new Date(), 'Asia/Riyadh', 'd-M HH:mm') + ')'); } catch (e) {} }
    var it = folder.getFilesByName(name);
    while (it.hasNext()) { var f = it.next(); if (f.getMimeType() === 'application/vnd.google-apps.spreadsheet' && !f.isTrashed()) return { ok: true, id: f.getId(), url: f.getUrl(), created: false }; }
    if (req.layout) return relaySheetMakeLayout_(req, folder, name);
    var ss = SpreadsheetApp.create(name), file = DriveApp.getFileById(ss.getId());
    file.moveTo(folder);
    var sh = ss.getSheets()[0], width = req.header.length;
    sh.setName('الخطة');
    var rows = [req.header].concat(req.rows || []).map(function (r) { var x = r.slice(0, width); while (x.length < width) x.push(''); return x.map(function (v) { return v == null ? '' : String(v); }); });
    var extra = 60; // سطور فاضية جاهزة للإضافة
    if (sh.getMaxRows() < rows.length + extra) sh.insertRowsAfter(sh.getMaxRows(), rows.length + extra - sh.getMaxRows());
    sh.getRange(1, 1, sh.getMaxRows(), width).setNumberFormat('@'); // نص: التاريخ يفضل زي ما اتكتب
    sh.getRange(1, 1, rows.length, width).setValues(rows);
    sh.setFrozenRows(1);
    sh.getRange(1, 1, 1, width).setFontWeight('bold').setBackground('#f3e9d8');
    sh.getRange(1, 1, sh.getMaxRows(), width).setWrap(true).setVerticalAlignment('top');
    try { sh.setRightToLeft(true); } catch (e) {}
    for (var c = 1; c <= width; c++) sh.setColumnWidth(c, c <= 3 ? 110 : c === 4 ? 200 : 280);
    var lists = req.lists || {};
    Object.keys(lists).forEach(function (k) {
      var vals = (lists[k] || []).map(String).filter(String).slice(0, 500); if (!vals.length) return;
      var rule = SpreadsheetApp.newDataValidation().requireValueInList(vals, true).setAllowInvalid(true).build();
      sh.getRange(2, Number(k) + 1, sh.getMaxRows() - 1, 1).setDataValidation(rule);
    });
    (req.hide || []).forEach(function (k) { sh.hideColumns(Number(k) + 1); });
    if (sh.getMaxColumns() > width) sh.deleteColumns(width + 1, sh.getMaxColumns() - width);
    relaySheetShare_(ss.getId(), req.editors);
    return { ok: true, id: ss.getId(), url: ss.getUrl(), created: true };
  } catch (e) { return { ok: false, error: String(e.message || e) }; }
}

function relaySheetRead_(req) {
  try {
    if (!req.id) return { ok: false, error: 'ناقص رقم الشيت' };
    var ss = SpreadsheetApp.openById(String(req.id)), sh = ss.getSheets()[0];
    if (req.ensure) relaySheetEnsure_(sh, req.ensure, req.fillHead);
    var lr = Math.min(sh.getLastRow(), 600), lc = Math.min(sh.getLastColumn(), 30);
    if (lr < 1 || lc < 1) return { ok: true, name: ss.getName(), values: [] };
    var values = sh.getRange(1, 1, lr, lc).getDisplayValues();
    var hr = req.fillHead ? relaySheetHeadRow_(values, req.fillHead) : 0;
    var fc = req.fillHead ? relaySheetCol_(values[hr], req.fillHead) : req.fillCol;
    if (fc < 0) fc = null;
    if (fc != null && fc < lc) {
      for (var r = hr + 1; r < values.length; r++) {
        var has = values[r].some(function (v, i) { return i !== fc && i > 0 && String(v).trim(); }); // العمود الأول (م / عنوان القسم) مش محتوى
        if (has && !String(values[r][fc]).trim()) { values[r][fc] = 'r' + Utilities.getUuid().replace(/-/g, '').slice(0, 10); sh.getRange(r + 1, fc + 1).setValue(values[r][fc]); }
      }
    }
    relaySheetLinks_(sh, values, hr);
    return { ok: true, name: ss.getName(), url: ss.getUrl(), values: values };
  } catch (e) { return { ok: false, error: String(e.message || e) }; }
}

// أعمدة المرجع واللينك: كلمة عليها لينك («مرجع الفكرة») بترجع باللينك نفسه مش بالكلمة
function relaySheetLinks_(sh, values, hr) {
  try {
    (values[hr] || []).forEach(function (hd, c) {
      if (!/^(ريفيرنس|المرجع|مرجع|رابط|لينك|ref)/i.test(String(hd).trim()) || values.length < hr + 2) return;
      var rg = sh.getRange(hr + 2, c + 1, values.length - hr - 1, 1), rt = rg.getRichTextValues(), fx = rg.getFormulas();
      for (var r = 0; r < rt.length; r++) {
        var v = String(values[hr + 1 + r][c] || ''); if (!v.trim() || /https?:/.test(v)) continue;
        var u = rt[r][0] && rt[r][0].getLinkUrl(), m = String(fx[r][0]).match(/^=HYPERLINK\(\s*"(https?:[^"]+)"/i);
        if (!u && rt[r][0]) rt[r][0].getRuns().some(function (x) { u = x.getLinkUrl(); return u; });
        if (u || m) values[hr + 1 + r][c] = u || m[1];
      }
    });
  } catch (e) {}
}
// رقم العمود (من 0) اللي عنوانه بيبدأ بـ head، أو -1
function relaySheetCol_(headRow, head) {
  var h = String(head || '').trim();
  for (var i = 0; i < headRow.length; i++) if (h && String(headRow[i]).trim().indexOf(h) === 0) return i;
  return -1;
}
// يضيف الأعمدة الناقصة (بعنوانها) قبل عمود beforeHead، أو في الآخر. مابيلمسش عمود موجود.
function relaySheetEnsure_(sh, heads, beforeHead) {
  (heads || []).slice(0, 10).forEach(function (hd) {
    var lc = sh.getLastColumn(), top = sh.getRange(1, 1, Math.min(sh.getLastRow(), 10) || 1, lc).getDisplayValues();
    var hr = relaySheetHeadRow_(top, beforeHead), row = top[hr];
    if (relaySheetCol_(row, hd) >= 0) return;
    var b = relaySheetCol_(row, beforeHead), col;
    if (b >= 0) { sh.insertColumnBefore(b + 1); col = b + 1; } else { sh.insertColumnAfter(lc); col = lc + 1; }
    sh.showColumns(col);
    sh.getRange(1, col, sh.getMaxRows(), 1).setNumberFormat('@').setWrap(true).setVerticalAlignment('top').clearDataValidations();
    var hc = sh.getRange(hr + 1, col).setValue(String(hd)).setFontWeight('bold');
    try { var nb = sh.getRange(hr + 1, b >= 0 ? b + 2 : Math.max(col - 1, 1)); hc.setBackground(nb.getBackground()).setFontColor(nb.getFontColor()); } catch (e) { hc.setBackground('#f3e9d8'); }
    sh.setColumnWidth(col, 220);
  });
}
function relaySheetState_(req) {
  try {
    if (!req.id) return { ok: false, error: 'ناقص رقم الشيت' };
    var ss = SpreadsheetApp.openById(String(req.id)), sh = ss.getSheets()[0], n = 0;
    // القفل بيتفك الأول عشان الكتابة تعدي، ويتحط في الآخر
    sh.getProtections(SpreadsheetApp.ProtectionType.SHEET).forEach(function (p) { if (p.canEdit() && req.lock !== true && req.lock != null) p.remove(); });
    var heads = (req.ensure || []).slice(); if (req.stateHead && heads.indexOf(req.stateHead) < 0) heads.push(req.stateHead);
    relaySheetEnsure_(sh, heads, req.beforeHead);
    if (req.stateHead && req.state != null) {
      var lr = Math.min(sh.getLastRow(), 600), lc = Math.min(sh.getLastColumn(), 30);
      var values = sh.getRange(1, 1, lr, lc).getDisplayValues(), hr = relaySheetHeadRow_(values, req.beforeHead);
      var sc = relaySheetCol_(values[hr], req.stateHead), rc = relaySheetCol_(values[hr], req.beforeHead);
      if (sc >= 0 && lr > hr + 1) {
        var out = [];
        for (var r = hr + 1; r < lr; r++) {
          var has = values[r].some(function (v, i) { return i !== sc && i !== rc && i > 0 && String(v).trim(); });
          out.push([has ? String(req.state).slice(0, 300) : '']); if (has) n++;
        }
        sh.getRange(hr + 2, sc + 1, out.length, 1).setValues(out);
      }
    }
    if (req.lock === true && !sh.getProtections(SpreadsheetApp.ProtectionType.SHEET).length) {
      var p = sh.protect().setDescription('الخطة اتعتمدت على المنصة: الشيت للقراية بس');
      p.removeEditors(p.getEditors()); if (p.canDomainEdit()) p.setDomainEdit(false);
    }
    return { ok: true, rows: n };
  } catch (e) { return { ok: false, error: String(e.message || e) }; }
}

// صف العناوين: أول صف في أول 10 فيه عمود بيبدأ بـ head (الشيت بالشكل الجديد فوقه صف عنوان)
function relaySheetHeadRow_(values, head) {
  for (var r = 0; r < Math.min(values.length, 10); r++) if (relaySheetCol_(values[r], head) >= 0) return r;
  return 0;
}
// مشاركة مع فريق المحتوى كمحررين من غير إيميل إشعار
function relaySheetShare_(id, editors) {
  (editors || []).slice(0, 30).forEach(function (em) {
    try {
      UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files/' + id + '/permissions?sendNotificationEmail=false', { method: 'post', contentType: 'application/json',
        payload: JSON.stringify({ role: 'writer', type: 'user', emailAddress: String(em) }), headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true });
    } catch (e) {}
  });
}
function relayColA1_(i) { var s = ''; i++; while (i > 0) { var m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = (i - m - 1) / 26; } return s; }
// الشيت بالشكل المقسّم: عنوان ← عناوين الأعمدة ← (شريط القسم + سطوره + سطور فاضية) لكل قسم، وتاب «المنتجات»
function relaySheetMakeLayout_(req, folder, name) {
  var L = req.layout, width = L.header.length, C = L.cols || {}, spare = Math.min(Number(L.spare) || 8, 30);
  var S = L.style || {}, DARK = S.title || '#1f3d36', HEAD = S.head || DARK, BAND = '#b08d57', ALT = S.alt || '#f7f3ec';
  var ss = SpreadsheetApp.create(name); DriveApp.getFileById(ss.getId()).moveTo(folder);
  var sh = ss.getSheets()[0]; sh.setName('الخطة');
  var pad = function (r) { var x = (r || []).slice(0, width).map(function (v) { return v == null ? '' : String(v); }); while (x.length < width) x.push(''); return x; };
  var grid = [pad([L.title || name]), pad(L.header)], bands = [], dataRows = [];
  (L.sections || []).slice(0, 8).forEach(function (sec) {
    if (sec.name) { bands.push(grid.length + 1); grid.push(pad([sec.name])); }
    (sec.rows || []).slice(0, 300).forEach(function (r) { dataRows.push(grid.length + 1); grid.push(pad(r)); });
    for (var k = 0; k < spare; k++) { dataRows.push(grid.length + 1); grid.push(pad([])); }
  });
  if (sh.getMaxRows() < grid.length + 5) sh.insertRowsAfter(sh.getMaxRows(), grid.length + 5 - sh.getMaxRows());
  if (sh.getMaxColumns() > width) sh.deleteColumns(width + 1, sh.getMaxColumns() - width);
  if (sh.getMaxColumns() < width) sh.insertColumnsAfter(sh.getMaxColumns(), width - sh.getMaxColumns());
  var all = sh.getRange(1, 1, sh.getMaxRows(), width);
  all.setNumberFormat('@').setWrap(true).setVerticalAlignment('top').setFontSize(10);
  sh.getRange(1, 1, grid.length, width).setValues(grid);
  try { sh.setRightToLeft(true); } catch (e) {}
  sh.getRange(1, 1, 1, width).merge().setBackground(DARK).setFontColor('#ffffff').setFontWeight('bold').setFontSize(14).setVerticalAlignment('middle'); sh.setRowHeight(1, 34);
  sh.getRange(2, 1, 1, width).setBackground(HEAD).setFontColor('#ffffff').setFontWeight('bold').setHorizontalAlignment('center').setVerticalAlignment('middle');
  if (L.own != null && S.own) sh.getRange(2, Number(L.own) + 1, 1, width - Number(L.own)).setBackground(S.own); // أعمدة المنصة بلون مختلف
  sh.setFrozenRows(2);
  bands.forEach(function (r) { sh.getRange(r, 1, 1, width).merge().setBackground(BAND).setFontColor('#ffffff').setFontWeight('bold').setFontSize(12); });
  var first = dataRows[0], one = dataRows.length && !bands.length; // جدول واحد متصل: كل عمود بيتظبط مرة واحدة بدل سطر سطر
  if (one) sh.getRange(first, 1, dataRows.length, width).setBackgrounds(dataRows.map(function (r, i) { return pad([]).map(function () { return i % 2 ? ALT : '#ffffff'; }); }));
  else dataRows.forEach(function (r, i) { if (i % 2) sh.getRange(r, 1, 1, width).setBackground(ALT); });
  var rule_ = function (col, rl) { if (one) sh.getRange(first, col + 1, dataRows.length, 1).setDataValidation(rl); else dataRows.forEach(function (r) { sh.getRange(r, col + 1).setDataValidation(rl); }); };
  var W = { n: 40, date: 95, product: 170, plink: 150, shoot: 110, rid: 110 };
  for (var c = 0; c < width; c++) sh.setColumnWidth(c + 1, c === 0 ? W.n : c === 1 ? W.date : c === C.product ? W.product : c === C.plink ? W.plink : c === C.shoot ? W.shoot : c === C.rid ? W.rid : 230);
  sh.getRange(1, 1, sh.getMaxRows(), 2).setHorizontalAlignment('center');
  if (L.widths) L.widths.slice(0, width).forEach(function (w, c) { sh.setColumnWidth(c + 1, Math.max(40, Math.min(Number(w) || 150, 500))); });
  if (S.line) sh.getRange(1, 1, grid.length, width).setBorder(true, true, true, true, true, true, S.line, SpreadsheetApp.BorderStyle.SOLID);
  if (S.line && one) { sh.getRange(first, 1, dataRows.length, 2).setFontWeight('bold').setVerticalAlignment('middle'); sh.getRange(1, 1).setHorizontalAlignment('center'); }
  // النوع ملوّن لوحده حسب القيمة
  if (S.chips && C.type != null && one) {
    var tr = sh.getRange(first, C.type + 1, dataRows.length, 1);
    sh.setConditionalFormatRules(Object.keys(S.chips).slice(0, 10).map(function (k) { return SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo(k).setBackground(S.chips[k]).setFontColor('#ffffff').setRanges([tr]).build(); }));
  }
  // تاب المنتجات: القسم، المنتج، اللينك، الصورة، وفوق كل قسم شريط باسمه وعدد منتجاته
  var prods = (req.products || []).slice(0, 800).map(function (p) { return [String(p[0] || ''), String(p[1] || ''), String(p[2] || ''), String(p[3] || '')]; }).filter(function (p) { return p[1]; });
  if (prods.length && C.product != null) {
    var ps = ss.insertSheet('المنتجات'); try { ps.setRightToLeft(true); } catch (e) {}
    var bySec = C.cat != null && one, count = {}, list = [], heads = [], prev = null;
    prods.forEach(function (p) { count[p[0]] = (count[p[0]] || 0) + 1; });
    prods.forEach(function (p) { if (bySec && p[0] !== prev) { prev = p[0]; heads.push(list.length + 2); list.push([(p[0] || 'من غير قسم') + ' (' + count[p[0]] + ')', '', '', '']); } list.push(p); });
    var N = list.length, end = N + 1;
    if (ps.getMaxRows() < end) ps.insertRowsAfter(ps.getMaxRows(), end - ps.getMaxRows());
    ps.getRange(1, 1, 1, 4).setValues([['القسم', 'المنتج', 'اللينك', 'الصورة']]).setBackground(DARK).setFontColor('#ffffff').setFontWeight('bold'); ps.setFrozenRows(1);
    ps.getRange(2, 1, N, 3).setNumberFormat('@').setValues(list.map(function (p) { return p.slice(0, 3); })).setVerticalAlignment('middle').setWrap(true);
    if (bySec) ps.getRange(2, 3, N, 1).setWrapStrategy(SpreadsheetApp.WrapStrategy.CLIP);
    // الصورة جوه الخانة نفسها (مش دالة IMAGE اللي بتطلب «السماح بالدخول» من اللي يفتح الشيت). جوجل بيحمّل كل صورة،
    // فبنحطهم مجموعات لحد 70 ثانية، والباقي (لو المتجر كبير) بياخد دالة IMAGE عشان الشيت مايتأخرش.
    var t0 = Date.now(), has = function (p) { return /^https:\/\//.test(p[3]); }, done = 0;
    for (; done < N && Date.now() - t0 < 70000; done += 25) {
      var part = list.slice(done, done + 25);
      try { ps.getRange(done + 2, 4, part.length, 1).setValues(part.map(function (p) { return [has(p) ? SpreadsheetApp.newCellImage().setSourceUrl(p[3]).build() : '']; })); SpreadsheetApp.flush(); }
      catch (e) { ps.getRange(done + 2, 4, part.length, 1).setFormulas(part.map(function (p) { return [has(p) ? '=IMAGE("' + p[3].replace(/"/g, '') + '")' : '']; })); }
    }
    if (done < N) ps.getRange(done + 2, 4, N - done, 1).setFormulas(list.slice(done).map(function (p) { return [has(p) ? '=IMAGE("' + p[3].replace(/"/g, '') + '")' : '']; }));
    ps.setColumnWidth(1, 150); ps.setColumnWidth(2, 280); ps.setColumnWidth(3, 220); ps.setColumnWidth(4, 90);
    ps.setRowHeights(2, N, 70);
    if (bySec) {
      ps.getRange(2, 1, N, 1).setFontColor('#8a949b'); // القسم متكرر جنب كل منتج عشان القوايم بتقرا منه، فلونه هادي
      heads.forEach(function (r) { ps.setRowHeight(r, 32); ps.getRange(r, 1, 1, 4).setBackground(HEAD).setFontColor('#ffffff').setFontWeight('bold').setFontSize(12); ps.getRange(r, 1).setWrapStrategy(SpreadsheetApp.WrapStrategy.OVERFLOW); });
    } else { var last = ''; prods.forEach(function (p, i) { if (p[0] !== last) { last = p[0]; ps.getRange(i + 2, 1).setFontWeight('bold').setBackground('#efe6d6'); } }); }
    var pc = relayColA1_(C.product);
    // فاصل الدوال بيختلف حسب لغة الشيت (العربي بياخد «;»): بنجرّب في خانة ونمسحها
    var SEP = ','; try { var t = ps.getRange(1, 6); t.setFormula('=SUM(1,2)'); SpreadsheetApp.flush(); if (String(t.getDisplayValue()) !== '3') SEP = ';'; t.clearContent(); } catch (e) {}
    var fx = function (r) { var v = 'VLOOKUP(' + pc + r + SEP + "'المنتجات'!B:C" + SEP + '2' + SEP + 'FALSE)'; return '=IFERROR(' + (one ? 'HYPERLINK(' + v + SEP + '"رابط المنتج")' : v) + SEP + '"")'; };
    if (bySec) relaySheetPick_(ss, sh, first, dataRows.length, C, end, SEP);
    else rule_(C.product, SpreadsheetApp.newDataValidation().requireValueInRange(ps.getRange(2, 2, N, 1), true).setAllowInvalid(true).build());
    if (C.plink != null && one) sh.getRange(first, C.plink + 1, dataRows.length, 1).setNumberFormat('General').setFormulas(dataRows.map(function (r) { return [fx(r)]; }));
    else if (C.plink != null) dataRows.forEach(function (r) { sh.getRange(r, C.plink + 1).setNumberFormat('General').setFormula(fx(r)); });
    if (ps.getMaxColumns() > 4) ps.deleteColumns(5, ps.getMaxColumns() - 4);
    ss.setActiveSheet(sh);
  }
  var lists = req.lists || {};
  Object.keys(lists).forEach(function (k) {
    var vals = (lists[k] || []).map(String).filter(String).slice(0, 500); if (!vals.length) return;
    var rl = SpreadsheetApp.newDataValidation().requireValueInList(vals, true).setAllowInvalid(true).build();
    rule_(Number(k), rl);
  });
  (req.hide || []).forEach(function (k) { sh.hideColumns(Number(k) + 1); });
  relaySheetShare_(ss.getId(), req.editors);
  return { ok: true, id: ss.getId(), url: ss.getUrl(), created: true };
}
// القسم بيفلتر قايمة المنتج: تاب «قوايم» المخفي فيه عمود لكل سطر في الخطة بمنتجات القسم المكتوب فيه (ولو القسم فاضي: كل المنتجات).
// والصورة بتتجاب من تاب المنتجات حسب المنتج المختار.
function relaySheetPick_(ss, sh, first, n, C, end, SEP) {
  var P = "'المنتجات'!", names = P + '$B$2:$B$' + end, secs = P + '$A$2:$A$' + end, cc = relayColA1_(C.cat), pc = relayColA1_(C.product), rowsN = end - 1;
  var ls = ss.insertSheet('قوايم', ss.getSheets().length);
  if (ls.getMaxColumns() < n) ls.insertColumnsAfter(ls.getMaxColumns(), n - ls.getMaxColumns());
  if (ls.getMaxRows() < rowsN) ls.insertRowsAfter(ls.getMaxRows(), rowsN - ls.getMaxRows());
  var fs = [], rules = [], pics = [];
  for (var i = 0; i < n; i++) {
    var r = first + i, cell = "'الخطة'!$" + cc + '$' + r;
    fs.push('=IFERROR(FILTER(' + names + SEP + names + '<>""' + SEP + '(' + secs + '=' + cell + ')+(' + cell + '=""))' + SEP + '"")');
    rules.push([SpreadsheetApp.newDataValidation().requireValueInRange(ls.getRange(1, i + 1, rowsN, 1), true).setAllowInvalid(true).build()]);
    pics.push(['=IFERROR(VLOOKUP(' + pc + r + SEP + P + '$B:$D' + SEP + '3' + SEP + 'FALSE)' + SEP + '"")']);
  }
  ls.getRange(1, 1, 1, n).setFormulas([fs]);
  sh.getRange(first, C.product + 1, n, 1).setDataValidations(rules);
  if (C.img != null) { sh.getRange(first, C.img + 1, n, 1).setNumberFormat('General').setFormulas(pics).setHorizontalAlignment('center').setVerticalAlignment('middle'); sh.setRowHeights(first, n, 60); }
  ls.hideSheet();
}
