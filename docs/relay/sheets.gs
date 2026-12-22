/**
 * Mahal Comp — إضافة «شيت الخطة على جوجل شيت» لوسيط سلة (Apps Script «Mahal Comp - وسيط سلة» على حساب time.marketing2030).
 * الاستخدام: الخطة الشهرية في استوديو المحتوى. المنصة بتولّد شيت للشهر في فولدر محتوى البراند، الكاتب يملاه، والمنصة تسحبه.
 *
 *   { action: 'sheetMake', folderId, path: ['الاستوديو', 'خطط الشهور'], name, header: [...], rows: [[...]],
 *     lists: { '1': ['بوست','ريل'], ... } (قوايم اختيار لعمود برقمه من 0), hide: [10] (أعمدة تتخبى), editors: [emails] }
 *      ← { ok, id, url, created }     لو الشيت موجود بنفس الاسم في الفولدر بيرجّعه زي ما هو من غير ما يكتب عليه.
 *   { action: 'sheetRead', id, fillCol: 10 }
 *      ← { ok, name, values: [[...]] }  القيم زي ما هي ظاهرة. fillCol: عمود «رقم السطر»، أي سطر فيه كتابة ومن غير رقم بياخد رقم.
 *
 * التركيب: الصق الدوال دي في آخر ملف الوسيط، وفي doPost جنب سطر backupTabs ضيف:
 *      if (b.action === 'sheetMake') return out_({ status: 200, body: relaySheetMake_(b) });
 *      if (b.action === 'sheetRead') return out_({ status: 200, body: relaySheetRead_(b) });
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
    var lr = Math.min(sh.getLastRow(), 600), lc = Math.min(sh.getLastColumn(), 30);
    if (lr < 1 || lc < 1) return { ok: true, name: ss.getName(), values: [] };
    var values = sh.getRange(1, 1, lr, lc).getDisplayValues();
    var fc = req.fillCol;
    if (fc != null && fc < lc) {
      for (var r = 1; r < values.length; r++) {
        var has = values[r].some(function (v, i) { return i !== fc && String(v).trim(); });
        if (has && !String(values[r][fc]).trim()) { values[r][fc] = 'r' + Utilities.getUuid().replace(/-/g, '').slice(0, 10); sh.getRange(r + 1, fc + 1).setValue(values[r][fc]); }
      }
    }
    return { ok: true, name: ss.getName(), url: ss.getUrl(), values: values };
  } catch (e) { return { ok: false, error: String(e.message || e) }; }
}
