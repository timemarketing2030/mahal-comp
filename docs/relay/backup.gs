/**
 * Mahal Comp — إضافة «باك أب التابات» لوسيط سلة (Apps Script «Mahal Comp - وسيط سلة» على حساب time.marketing2030).
 * أي قسم عايز ينسخ بياناته في شيت «باك أب - <البراند>» بيبعت: { action: 'backupTabs', sheetId, tabs: [{ tab, header, rows }] }
 * وكل تاب بيتمسح ويتكتب من جديد (النسخة الأساسية على Firebase). بيستخدمه الباك أب الموحّد (functions/src/backup.js: كل الأقسام
 * وكل البراندات كل يوم) والبلوجرز مع كل تحديث (تابين «البلوجرز» و«التعاونات»).
 *
 * التركيب: الصق الملف ده في مشروع الوسيط، وفي doPost بعد التأكد من المفتاح (req.key) ضيف السطر ده جنب driveImages:
 *      if (req.action === 'backupTabs') return json_({ body: relayBackupTabs_(req) });
 *    (زي sallaImage: relayCall في السيرفر بياخد out.body.)
 * بعدها: Deploy ← Manage deployments ← ✏️ ← New version ← Deploy (نفس اللينك).
 */
function relayBackupTabs_(req) {
  try {
    if (!req.sheetId || !Array.isArray(req.tabs)) return { ok: false, error: 'ناقص sheetId أو tabs' };
    var ss = SpreadsheetApp.openById(req.sheetId), out = [];
    req.tabs.forEach(function (t) {
      var name = String(t.tab || '').slice(0, 90);
      if (!name) return;
      var sh = ss.getSheetByName(name) || ss.insertSheet(name);
      var rows = [t.header || []].concat(t.rows || []);
      var width = rows.reduce(function (w, r) { return Math.max(w, r.length); }, 1);
      rows = rows.map(function (r) { var x = r.slice(); while (x.length < width) x.push(''); return x.map(function (v) { return v == null ? '' : v; }); });
      sh.clearContents();
      // الشيت الجديد 1000×26 بس: كبّره قبل الكتابة (الطلبات ممكن آلاف الصفوف وعشرات الأعمدة)
      if (sh.getMaxRows() < rows.length) sh.insertRowsAfter(sh.getMaxRows(), rows.length - sh.getMaxRows());
      if (sh.getMaxColumns() < width) sh.insertColumnsAfter(sh.getMaxColumns(), width - sh.getMaxColumns());
      sh.getRange(1, 1, rows.length, width).setValues(rows);
      sh.setFrozenRows(1);
      sh.getRange(1, 1, 1, width).setFontWeight('bold');
      try { sh.setRightToLeft(true); } catch (e) {}
      out.push({ tab: name, rows: rows.length - 1 });
    });
    return { ok: true, tabs: out, at: new Date().toISOString() };
  } catch (e) {
    return { ok: false, error: String(e && e.message || e) };
  }
}
