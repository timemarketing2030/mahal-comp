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
    var it = folder.getFilesByName(name);
    while (it.hasNext()) { var f = it.next(); if (f.getMimeType() === 'application/vnd.google-apps.spreadsheet' && !f.isTrashed()) return { ok: true, id: f.getId(), url: f.getUrl(), created: false }; }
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
    // مشاركة مع فريق المحتوى كمحررين من غير إيميل إشعار
    (req.editors || []).slice(0, 30).forEach(function (em) {
      try {
        UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files/' + ss.getId() + '/permissions?sendNotificationEmail=false', { method: 'post', contentType: 'application/json',
          payload: JSON.stringify({ role: 'writer', type: 'user', emailAddress: String(em) }), headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true });
      } catch (e) {}
    });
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
    var fc = req.fillHead ? relaySheetCol_(values[0], req.fillHead) : req.fillCol;
    if (fc < 0) fc = null;
    if (fc != null && fc < lc) {
      for (var r = 1; r < values.length; r++) {
        var has = values[r].some(function (v, i) { return i !== fc && String(v).trim(); });
        if (has && !String(values[r][fc]).trim()) { values[r][fc] = 'r' + Utilities.getUuid().replace(/-/g, '').slice(0, 10); sh.getRange(r + 1, fc + 1).setValue(values[r][fc]); }
      }
    }
    return { ok: true, name: ss.getName(), url: ss.getUrl(), values: values };
  } catch (e) { return { ok: false, error: String(e.message || e) }; }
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
    var lc = sh.getLastColumn(), row = sh.getRange(1, 1, 1, lc).getDisplayValues()[0];
    if (relaySheetCol_(row, hd) >= 0) return;
    var b = relaySheetCol_(row, beforeHead), col;
    if (b >= 0) { sh.insertColumnBefore(b + 1); col = b + 1; } else { sh.insertColumnAfter(lc); col = lc + 1; }
    sh.showColumns(col);
    sh.getRange(1, col, sh.getMaxRows(), 1).setNumberFormat('@').setWrap(true).setVerticalAlignment('top').clearDataValidations();
    sh.getRange(1, col).setValue(String(hd)).setFontWeight('bold').setBackground('#f3e9d8');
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
      var values = sh.getRange(1, 1, lr, lc).getDisplayValues(), sc = relaySheetCol_(values[0], req.stateHead), rc = relaySheetCol_(values[0], req.beforeHead);
      if (sc >= 0 && lr > 1) {
        var out = [];
        for (var r = 1; r < lr; r++) {
          var has = values[r].some(function (v, i) { return i !== sc && i !== rc && String(v).trim(); });
          out.push([has ? String(req.state).slice(0, 300) : '']); if (has) n++;
        }
        sh.getRange(2, sc + 1, out.length, 1).setValues(out);
      }
    }
    if (req.lock === true && !sh.getProtections(SpreadsheetApp.ProtectionType.SHEET).length) {
      var p = sh.protect().setDescription('الخطة اتعتمدت على المنصة: الشيت للقراية بس');
      p.removeEditors(p.getEditors()); if (p.canDomainEdit()) p.setDomainEdit(false);
    }
    return { ok: true, rows: n };
  } catch (e) { return { ok: false, error: String(e.message || e) }; }
}
