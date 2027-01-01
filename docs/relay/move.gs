/**
 * Mahal Comp — إضافة «نسخ ملفات البراند لدرايفه» لوسيط سلة (Apps Script «Mahal Comp - وسيط سلة» على حساب time.marketing2030).
 * لما براند يربط درايفه ويدوس «انسخ الملفات القديمة»، السيرفر بيلف على فولدراته هنا ويقرا الملفات (functions/src/drive-move.js). قراية بس، مفيش مسح ولا تعديل.
 *
 *   { action: 'driveTree', id, next }   ← { ok, items: [{ id, name, type, size, pub, editors }], next }    صفحة من اللي جوه فولدر واحد (next = الصفحة اللي بعدها)
 *   { action: 'driveExport', id, mime } ← { ok, data (base64) }    شيت أو دوك بصيغة أوفيس (لحد 10 ميجا)
 *
 * التركيب: الصق الدالتين في آخر ملف الوسيط، وفي doPost جنب سطر driveCopy ضيف:
 *      if (b.action === 'driveTree') return out_({ status: 200, body: relayDriveTree_(b) });
 *      if (b.action === 'driveExport') return out_({ status: 200, body: relayDriveExport_(b) });
 * بعدها: Deploy ← Manage deployments ← ✏️ ← New version ← Deploy (نفس اللينك). بيعتمد على relayLkGet_ من links.gs.
 */
function relayDriveTree_(req) {
  try {
    var r = relayLkGet_(LK_API_ + '?supportsAllDrives=true&includeItemsFromAllDrives=true&pageSize=200&q=' + encodeURIComponent("'" + String(req.id).replace(/[^-\w]/g, '') + "' in parents and trashed = false")
      + '&fields=' + encodeURIComponent('nextPageToken,files(id,name,mimeType,size,permissions(type,role,emailAddress))') + (req.next ? '&pageToken=' + encodeURIComponent(req.next) : ''));
    if (r.getResponseCode() !== 200) return { ok: false, error: 'الدرايف ردّ ' + r.getResponseCode() };
    var d = JSON.parse(r.getContentText());
    return { ok: true, next: d.nextPageToken || null, items: (d.files || []).map(function (f) {
      var p = f.permissions || [];
      return { id: f.id, name: f.name, type: f.mimeType, size: Number(f.size) || 0, pub: p.some(function (x) { return x.type === 'anyone'; }),
        editors: p.filter(function (x) { return x.type === 'user' && x.role === 'writer'; }).map(function (x) { return x.emailAddress; }) };
    }) };
  } catch (e) { return { ok: false, error: String(e && e.message || e) }; }
}
function relayDriveExport_(req) {
  try {
    var r = relayLkGet_(LK_API_ + '/' + encodeURIComponent(req.id) + '/export?mimeType=' + encodeURIComponent(req.mime));
    if (r.getResponseCode() !== 200) return { ok: false, error: 'الدرايف ردّ ' + r.getResponseCode() };
    return { ok: true, data: Utilities.base64Encode(r.getContent()) };
  } catch (e) { return { ok: false, error: String(e && e.message || e) }; }
}
