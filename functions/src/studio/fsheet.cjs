// منقول زي ما هو من استوديو المحتوى القديم (fsheet.js): جدول في الذاكرة فوق مستندات الصفوف { s, o, v, u }.
/* eslint-disable */
// ===== FSheet: جدول في الذاكرة فوق مخزن صفوف فايربيز (مشترك بين المتصفح وأب سكريبت) =====
// كل صف = مستند في كولكشن rows: { s: اسم الشيت, o: الترتيب, v: [القيم], u: رقم النسخة }
var FS_PREFIX = { 'الأفكار': 'ideas', 'الفريق': 'team', 'الأقسام': 'depts', 'الكامبينات': 'camps', 'طلبات الأفكار': 'reqs', 'الهوية': 'brand' };
function fsPrefix(name) {
  if (FS_PREFIX[name]) return FS_PREFIX[name];
  var h = 0; for (var i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) | 0;
  return 'x' + Math.abs(h).toString(36);
}
function fsClean(x) {
  if (x instanceof Date) return isNaN(x.getTime()) ? '' : x.toISOString();
  if (typeof x === 'string' && x.charAt(0) === "'") return x.slice(1);
  if (x === null || x === undefined) return '';
  if (typeof x === 'number' && !isFinite(x)) return '';
  return x;
}
function fsKey(x) { return String(x).trim().toLowerCase().replace(/\//g, '_').replace(/^\.+$/, '_').slice(0, 300); }

function FSRange(sh, r, c, nr, nc) { this.sh = sh; this.r = r; this.c = c; this.nr = nr || 1; this.nc = nc || 1; }
FSRange.prototype.getValues = function () {
  var out = [];
  for (var i = 0; i < this.nr; i++) {
    var src = this.sh.rows[this.r - 1 + i], row = [];
    for (var j = 0; j < this.nc; j++) { var x = src ? src.v[this.c - 1 + j] : ''; row.push(x === undefined || x === null ? '' : x); }
    out.push(row);
  }
  return out;
};
FSRange.prototype.getDisplayValues = function () { return this.getValues().map(function (r) { return r.map(function (x) { return String(x); }); }); };
FSRange.prototype.getValue = function () { return this.getValues()[0][0]; };
FSRange.prototype.setValues = function (vals) {
  var self = this;
  vals.forEach(function (row, i) {
    var R = self.sh._row(self.r - 1 + i);
    row.forEach(function (x, j) { while (R.v.length < self.c - 1 + j) R.v.push(''); R.v[self.c - 1 + j] = fsClean(x); });
  });
  return this;
};
FSRange.prototype.setValue = function (x) { return this.setValues([[x]]); };
['setFontWeight', 'setBackground', 'setFontColor', 'setNumberFormat', 'setWrap', 'setHorizontalAlignment', 'setFontSize', 'setNote'].forEach(function (k) { FSRange.prototype[k] = function () { return this; }; });

function FSSheet(book, name) { this.book = book; this.n = name; this.rows = []; }
FSSheet.prototype._row = function (i) { while (this.rows.length <= i) this.rows.push(this.book._newRow(this)); return this.rows[i]; };
FSSheet.prototype.getName = function () { return this.n; };
FSSheet.prototype.getRange = function (r, c, nr, nc) { return new FSRange(this, r, c, nr, nc); };
FSSheet.prototype.getDataRange = function () {
  var nc = 1; this.rows.forEach(function (r) { if (r.v.length > nc) nc = r.v.length; });
  return new FSRange(this, 1, 1, Math.max(this.rows.length, 1), nc);
};
FSSheet.prototype.getLastRow = function () { return this.rows.length; };
FSSheet.prototype.getLastColumn = function () { var nc = 0; this.rows.forEach(function (r) { if (r.v.length > nc) nc = r.v.length; }); return nc; };
FSSheet.prototype.appendRow = function (vals) { var r = this.book._newRow(this); r.v = vals.map(fsClean); this.rows.push(r); return this; };
FSSheet.prototype.deleteRow = function (i) { var r = this.rows.splice(i - 1, 1)[0]; if (r && !r.isNew) this.book.deleted.push(r); return this; };
FSSheet.prototype.clear = function () { var b = this.book; this.rows.forEach(function (r) { if (!r.isNew) b.deleted.push(r); }); this.rows = []; return this; };
['setFrozenRows', 'setRightToLeft', 'setColumnWidth', 'autoResizeColumns', 'hideSheet', 'setTabColor'].forEach(function (k) { FSSheet.prototype[k] = function () { return this; }; });

// docs: [{id, s, o, v, u, t}] — t = وقت التحديث (للسيرفر)
function FSBook(docs) {
  this.sheets = {}; this.deleted = []; this.seq = 0;
  var self = this, by = {};
  (docs || []).forEach(function (d) { (by[d.s] = by[d.s] || []).push(d); });
  Object.keys(by).forEach(function (name) {
    var sh = new FSSheet(self, name);
    by[name].sort(function (a, b) { return (a.o - b.o) || (a.id < b.id ? -1 : 1); }).forEach(function (d) {
      sh.rows.push({ id: d.id, o: d.o, v: (d.v || []).slice(), u: d.u || 0, t: d.t || '', orig: JSON.stringify(d.v || []) });
    });
    self.sheets[name] = sh;
  });
}
FSBook.prototype._newRow = function (sh) {
  var maxO = 0; sh.rows.forEach(function (r) { if (r.o > maxO) maxO = r.o; });
  return { id: null, o: maxO + 1, v: [], u: 0, isNew: true };
};
FSBook.prototype.getSheetByName = function (n) { return this.sheets[n] || null; };
FSBook.prototype.insertSheet = function (n) { return this.sheets[n] = this.sheets[n] || new FSSheet(this, n); };
FSBook.prototype.getSheets = function () { var s = this.sheets; return Object.keys(s).map(function (k) { return s[k]; }); };
FSBook.prototype.deleteSheet = function (sh) { var b = this; sh.rows.forEach(function (r) { if (!r.isNew) b.deleted.push(r); }); delete this.sheets[sh.n]; };
['rename', 'addEditor', 'addViewer', 'setSpreadsheetTimeZone'].forEach(function (k) { FSBook.prototype[k] = function () { return this; }; });
FSBook.prototype.getName = function () { return 'استوديو المحتوى'; };
FSBook.prototype.getId = function () { return 'firestore'; };
// التغييرات: [{op:'set'|'del', id, s, o, v, u(القديمة), t, isNew}]
FSBook.prototype.changes = function () {
  var out = [], used = {}, gone = {};
  var self = this;
  this.deleted.forEach(function (r) { gone[r.id] = r; });
  Object.keys(this.sheets).forEach(function (name) {
    var sh = self.sheets[name], pre = fsPrefix(name);
    sh.rows.forEach(function (r) { if (r.id) used[r.id] = 1; });
    sh.rows.forEach(function (r, i) {
      if (r.isNew) {
        var first = r.v.length ? String(r.v[0]).trim() : '';
        var base = pre + '__' + (i === 0 ? '#head' : (first ? fsKey(first) : '~' + Date.now().toString(36)));
        if (gone[base] && !used[base]) {
          // صف اتمسح واتضاف تاني بنفس المفتاح في نفس الإجراء = تعديل للمستند نفسه
          var g0 = gone[base]; delete gone[base]; used[base] = 1; r.id = base; r.isNew = false;
          out.push({ op: 'set', id: base, s: name, o: r.o, v: r.v, u: g0.u, t: g0.t });
          return;
        }
        var id = base, k = 2;
        while (used[id] || gone[id]) id = base + '~' + (k++) + Math.random().toString(36).slice(2, 5);
        used[id] = 1; r.id = id;
        out.push({ op: 'set', id: id, s: name, o: r.o, v: r.v, u: 0, isNew: true });
      } else if (JSON.stringify(r.v) !== r.orig) {
        out.push({ op: 'set', id: r.id, s: name, o: r.o, v: r.v, u: r.u, t: r.t });
      }
    });
  });
  Object.keys(gone).forEach(function (id) { var r = gone[id]; out.push({ op: 'del', id: r.id, u: r.u, t: r.t }); });
  return out;
};

module.exports = { FSBook: FSBook, fsPrefix: fsPrefix, fsKey: fsKey };
