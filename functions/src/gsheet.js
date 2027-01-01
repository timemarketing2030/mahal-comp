// الشيتات على درايف البراند المربوط: خطة الشهر (عمل وقراية وحالة وقفل) ونسخة الباك أب. نفس شكل ورد الوسيط (docs/relay/sheets.gs و backup.gs)، بس بـ Sheets API.
// d = العميل بتاع gdrive.js. لو غيّرت شكل الشيت في الوسيط غيّره هنا كمان.
const SHEETS = 'https://sheets.googleapis.com/v4/spreadsheets', GSHEET = 'application/vnd.google-apps.spreadsheet';
export const colA1 = i => { let s = ''; i++; while (i > 0) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = (i - m - 1) / 26; } return s; };
const rgb = hex => { const n = parseInt(String(hex).replace('#', ''), 16); return { red: (n >> 16 & 255) / 255, green: (n >> 8 & 255) / 255, blue: (n & 255) / 255 }; };
const str = v => (v == null ? '' : String(v)), tabQ = t => `'${t.replace(/'/g, "''")}'`;
const head = (row, h) => { const w = str(h).trim(); return w ? row.findIndex(x => str(x).trim().startsWith(w)) : -1; };
export const headRow = (values, h) => { for (let r = 0; r < Math.min(values.length, 10); r++) if (head(values[r], h) >= 0) return r; return 0; };
const sheetUrl = id => `https://docs.google.com/spreadsheets/d/${id}/edit`;
const batch = (d, id, requests, waits) => requests.length ? d.call(`${SHEETS}/${id}:batchUpdate`, { method: 'POST', json: { requests }, timeout: 170000, waits }) : null;
const info = (d, id) => d.call(`${SHEETS}/${id}`, { params: { fields: 'properties.title,sheets(properties(sheetId,title,index,gridProperties),protectedRanges(protectedRangeId,range,requestingUserCanEdit))' } });
const write = (d, id, data, waits) => data.length ? d.call(`${SHEETS}/${id}/values:batchUpdate`, { method: 'POST', json: { valueInputOption: 'RAW', data }, waits }) : null;

// ─────────── الباك أب ───────────
// جوجل بتسمح بـ ٦٠ كتابة في الدقيقة للحساب الواحد، وكذا براند ممكن يبقوا على نفس الحساب: التابات كلها بتتجهّز في نداء واحد وبتتكتب في نداءات بالحجم
const SLOW = [2000, 5000, 15000, 30000, 30000];
export async function backupTabs(d, { sheetId, tabs }) {
  if (!sheetId || !Array.isArray(tabs)) return { ok: false, error: 'ناقص sheetId أو tabs' };
  const have = new Map((await info(d, sheetId)).sheets.map(s => [s.properties.title, s.properties.sheetId])), used = new Set(have.values()), out = [], setup = [], parts = [];
  let cur = [], size = 0, next = 1;
  for (const t of tabs) {
    const name = str(t.tab).slice(0, 90); if (!name) continue;
    const rows = [t.header || [], ...(t.rows || [])], width = Math.max(1, ...rows.map(r => r.length)), gridProperties = { rowCount: rows.length + 1, columnCount: width, frozenRowCount: 1 };
    let sid = have.get(name);
    if (sid == null) { while (used.has(next)) next++; sid = next; used.add(sid); have.set(name, sid); setup.push({ addSheet: { properties: { sheetId: sid, title: name, rightToLeft: true, gridProperties } } }); }
    else setup.push({ updateCells: { range: { sheetId: sid }, fields: 'userEnteredValue' } }, { updateSheetProperties: { properties: { sheetId: sid, rightToLeft: true, gridProperties }, fields: 'rightToLeft,gridProperties(rowCount,columnCount,frozenRowCount)' } });
    setup.push({ repeatCell: { range: { sheetId: sid, startRowIndex: 0, endRowIndex: 1 }, cell: { userEnteredFormat: { textFormat: { bold: true } } }, fields: 'userEnteredFormat.textFormat.bold' } });
    for (let i = 0, n = 0; i < rows.length; i = n) { // دفعات بالحجم
      for (n = i; n < rows.length && (n === i || size < 2e6); n++) size += JSON.stringify(rows[n]).length;
      cur.push({ range: `${tabQ(name)}!A${i + 1}`, values: rows.slice(i, n).map(r => r.map(v => v ?? '')) });
      if (size >= 2e6) { parts.push(cur); cur = []; size = 0; }
    }
    out.push({ tab: name, rows: rows.length - 1 });
  }
  if (cur.length) parts.push(cur);
  await batch(d, sheetId, setup, SLOW);
  for (const p of parts) await write(d, sheetId, p, SLOW);
  return { ok: true, tabs: out, at: new Date().toISOString() };
}

// ─────────── خطة الشهر ───────────
// كل طلبات رسم الشيت (من غير أي نداء، عشان تتختبر). sid = رقم أول تاب في الشيت الجديد
export function planRequests(req, sid = 0) {
  const L = req.layout, out = [], width = (L ? L.header : req.header).length, C = L?.cols || {}, S = L?.style || {};
  const DARK = S.title || '#1f3d36', HEAD = S.head || DARK, BAND = '#b08d57', ALT = S.alt || '#f7f3ec', PROD = sid + 1, LIST = sid + 2;
  const pad = r => Array.from({ length: width }, (_, i) => str(r?.[i]));
  const base = { numberFormat: { type: 'TEXT' }, wrapStrategy: 'WRAP', verticalAlignment: 'TOP', textFormat: { fontSize: 10 } };
  const line = S.line ? Object.fromEntries(['top', 'bottom', 'left', 'right'].map(k => [k, { style: 'SOLID', color: rgb(S.line) }])) : null;
  const cell = (v, f = {}) => ({ ...(v === '' ? {} : { userEnteredValue: typeof v === 'object' ? v : { stringValue: v } }), userEnteredFormat: { ...base, ...(line ? { borders: line } : {}), ...f, textFormat: { ...base.textFormat, ...f.textFormat } } });
  const WHITE = { foregroundColor: rgb('#ffffff'), bold: true }, fx = f => ({ formulaValue: f }), GENERAL = { numberFormat: { type: 'NUMBER', pattern: 'General' } };
  const range = (r0, r1, c0, c1, sheetId = sid) => ({ sheetId, startRowIndex: r0, endRowIndex: r1, startColumnIndex: c0, endColumnIndex: c1 });
  const put = (rows, r0 = 0, sheetId = sid) => out.push({ updateCells: { start: { sheetId, rowIndex: r0, columnIndex: 0 }, rows: rows.map(values => ({ values })), fields: 'userEnteredValue,userEnteredFormat,dataValidation' } });
  const dim = (dimension, a, b, properties, sheetId = sid) => out.push({ updateDimensionProperties: { range: { sheetId, dimension, startIndex: a, endIndex: b }, properties, fields: Object.keys(properties).join(',') } });
  const rule = (type, values) => ({ condition: { type, values: values.map(userEnteredValue => ({ userEnteredValue })) }, strict: false, showCustomUi: true });
  const prods = L && C.product != null ? (req.products || []).slice(0, 800).map(p => [0, 1, 2, 3].map(i => str(p[i]))).filter(p => p[1]) : [];

  let rows, first, last;
  const sheet = n => out.push({ updateSpreadsheetProperties: { properties: { locale: 'en_US' }, fields: 'locale' } }, // فاصل الدوال «,» مهما كانت لغة الحساب
    { updateSheetProperties: { properties: { sheetId: sid, title: 'الخطة', rightToLeft: true, gridProperties: { rowCount: n, columnCount: width, frozenRowCount: L ? 2 : 1 } }, fields: 'title,rightToLeft,gridProperties(rowCount,columnCount,frozenRowCount)' } });
  if (!L) {
    rows = [req.header, ...(req.rows || [])].map((r, i) => pad(r).map(v => cell(v, i ? {} : { backgroundColor: rgb('#f3e9d8'), textFormat: { bold: true } })));
    first = 1; last = rows.length + 60; sheet(last);
    while (rows.length < last) rows.push(pad([]).map(v => cell(v)));
    put(rows);
    for (let c = 0; c < width; c++) dim('COLUMNS', c, c + 1, { pixelSize: c <= 2 ? 110 : c === 3 ? 200 : 280 });
  } else {
    const spare = Math.min(Number(L.spare) || 8, 30), bands = [], data = [];
    rows = [pad([L.title || req.name]).map(v => cell(v, { backgroundColor: rgb(DARK), verticalAlignment: 'MIDDLE', horizontalAlignment: 'CENTER', textFormat: { ...WHITE, fontSize: 14 } })),
      pad(L.header).map((v, c) => cell(v, { backgroundColor: rgb(L.own != null && S.own && c >= Number(L.own) ? S.own : HEAD), horizontalAlignment: 'CENTER', verticalAlignment: 'MIDDLE', textFormat: WHITE }))];
    for (const sec of (L.sections || []).slice(0, 8)) {
      if (sec.name) { bands.push(rows.length); rows.push(pad([sec.name]).map(v => cell(v, { backgroundColor: rgb(BAND), textFormat: { ...WHITE, fontSize: 12 } }))); }
      for (const r of [...(sec.rows || []).slice(0, 300), ...Array(spare).fill([])]) { data.push(rows.length); rows.push(pad(r)); }
    }
    const one = !bands.length && data.length > 0, bySec = C.cat != null && one; first = data[0] ?? 2; last = (data.at(-1) ?? 2) + 1; sheet(rows.length + 5);
    if (prods.length) {
      const count = {}, list = [], heads = []; let prev = null; for (const p of prods) count[p[0]] = (count[p[0]] || 0) + 1;
      for (const p of prods) { if (bySec && p[0] !== prev) { prev = p[0]; heads.push(list.length); list.push([`${p[0] || 'من غير قسم'} (${count[p[0]]})`, '', '', '']); } list.push(p); }
      const end = list.length + 1; let was = null;
      out.push({ addSheet: { properties: { sheetId: PROD, title: 'المنتجات', index: 1, rightToLeft: true, gridProperties: { rowCount: end, columnCount: 4, frozenRowCount: 1 } } } });
      put([['القسم', 'المنتج', 'اللينك', 'الصورة'].map(v => cell(v, { borders: undefined, backgroundColor: rgb(DARK), textFormat: WHITE })), ...list.map((p, i) => { const bar = heads.includes(i), start = !bySec && p[0] !== was; was = p[0];
        const f = bar ? { backgroundColor: rgb(HEAD), textFormat: { ...WHITE, fontSize: 12 }, wrapStrategy: 'OVERFLOW_CELL' } : {}, plain = { borders: undefined, verticalAlignment: 'MIDDLE' };
        return p.map((v, c) => cell(c === 3 ? (/^https:\/\//.test(v) ? fx(`=IMAGE("${v.replace(/"/g, '')}")`) : '') : v, { ...plain, ...(c === 2 && bySec ? { wrapStrategy: 'CLIP' } : {}), ...(c === 3 ? GENERAL : {}), ...(c === 0 && bySec ? { textFormat: { foregroundColor: rgb('#8a949b') } } : {}), ...(c === 0 && start ? { backgroundColor: rgb('#efe6d6'), textFormat: { bold: true } } : {}), ...f })); })], 0, PROD);
      [150, 280, 220, 90].forEach((pixelSize, c) => dim('COLUMNS', c, c + 1, { pixelSize }, PROD)); dim('ROWS', 1, end, { pixelSize: 70 }, PROD); for (const i of heads) dim('ROWS', i + 1, i + 2, { pixelSize: 32 }, PROD);
      const pc = colA1(C.product), P = "'المنتجات'!";
      if (bySec) { // القسم بيفلتر قايمة المنتج: تاب «قوايم» المخفي فيه عمود لكل سطر
        out.push({ addSheet: { properties: { sheetId: LIST, title: 'قوايم', index: 2, hidden: true, gridProperties: { rowCount: list.length, columnCount: data.length } } } });
        const names = `${P}$B$2:$B$${end}`, secs = `${P}$A$2:$A$${end}`;
        put([data.map(r => { const c = `'الخطة'!$${colA1(C.cat)}$${r + 1}`; return { userEnteredValue: fx(`=IFERROR(FILTER(${names},${names}<>"",(${secs}=${c})+(${c}="")),"")`) }; })], 0, LIST);
        if (C.img != null) dim('ROWS', first, last, { pixelSize: 60 });
      }
      data.forEach((r, i) => { const row = rows[r], v = `VLOOKUP(${pc}${r + 1},${P}B:C,2,FALSE)`;
        if (C.plink != null) row[C.plink] = fx(`=IFERROR(${one ? `HYPERLINK(${v},"رابط المنتج")` : v},"")`);
        if (bySec && C.img != null) row[C.img] = fx(`=IFERROR(VLOOKUP(${pc}${r + 1},${P}$B:$D,3,FALSE),"")`);
        row.pick = bySec ? rule('ONE_OF_RANGE', [`='قوايم'!$${colA1(i)}$1:$${colA1(i)}$${list.length}`]) : rule('ONE_OF_RANGE', [`=${P}$B$2:$B$${end}`]); });
    }
    data.forEach((r, i) => { const row = rows[r], bg = i % 2 ? { backgroundColor: rgb(ALT) } : one ? { backgroundColor: rgb('#ffffff') } : {};
      rows[r] = row.map((v, c) => ({ ...cell(v, { ...bg, ...(typeof v === 'object' ? GENERAL : {}), ...(c < 2 ? { horizontalAlignment: 'CENTER', ...(S.line && one ? { verticalAlignment: 'MIDDLE', textFormat: { bold: true } } : {}) } : {}), ...(bySec && c === C.img ? { horizontalAlignment: 'CENTER', verticalAlignment: 'MIDDLE' } : {}) }), ...(c === C.product && row.pick ? { dataValidation: row.pick } : {}) })); });
    put(rows);
    for (const r of [0, ...bands]) out.push({ mergeCells: { range: range(r, r + 1, 0, width), mergeType: 'MERGE_ALL' } });
    dim('ROWS', 0, 1, { pixelSize: 34 });
    const W = { [C.shoot]: 110, [C.rid]: 110, [C.plink]: 150, [C.product]: 170, 1: 95, 0: 40 };
    for (let c = 0; c < width; c++) dim('COLUMNS', c, c + 1, { pixelSize: L.widths?.[c] != null ? Math.max(40, Math.min(Number(L.widths[c]) || 150, 500)) : W[c] || 230 });
    if (S.chips && C.type != null && one) Object.entries(S.chips).slice(0, 10).forEach(([k, color], index) => out.push({ addConditionalFormatRule: { index, rule: { ranges: [range(first, last, C.type, C.type + 1)], booleanRule: { condition: { type: 'TEXT_EQ', values: [{ userEnteredValue: k }] }, format: { backgroundColor: rgb(color), textFormat: { foregroundColor: rgb('#ffffff') } } } } } }));
  }
  for (const [k, l] of Object.entries(req.lists || {})) { const vals = (l || []).map(String).filter(Boolean).slice(0, 500); if (vals.length) out.push({ setDataValidation: { range: range(first, last, Number(k), Number(k) + 1), rule: rule('ONE_OF_LIST', vals) } }); }
  for (const k of req.hide || []) dim('COLUMNS', Number(k), Number(k) + 1, { hiddenByUser: true });
  return out;
}

export async function sheetMake(d, req) {
  if (!req.folderId || !req.name || !Array.isArray(req.header)) return { ok: false, error: 'ناقص الفولدر أو الاسم أو العناوين' };
  await d.root(req.folderId);
  const folder = await d.path(req.folderId, req.path), name = str(req.name).slice(0, 150), F = 'https://www.googleapis.com/drive/v3/files/';
  const rename = (id, n) => d.call(F + encodeURIComponent(id), { method: 'PATCH', json: { name: n } });
  if (req.replaceId) { const old = await d.file(req.replaceId).catch(() => null), now = new Date().toLocaleString('en-GB', { timeZone: 'Asia/Riyadh', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' }).replace(/\//g, '-').replace(',', ''); if (old) await rename(old.id, `${old.name} (قديم ${now})`); }
  const same = (await d.list(d.kids(folder.id, ` and mimeType = '${GSHEET}' and name = '${name.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`), { pageSize: 1 })).files?.[0];
  if (same) return { ok: true, id: same.id, url: same.webViewLink || sheetUrl(same.id), created: false };
  // بيتعمل باسم مؤقت وبياخد اسمه بعد ما يكمل: لو وقف في النص مايتحسبش شيت جاهز
  const f = await d.create({ name: name + ' (بيتجهّز)', mimeType: GSHEET, parents: [folder.id] });
  try { await batch(d, f.id, planRequests(req, (await info(d, f.id)).sheets[0].properties.sheetId)); await rename(f.id, name); }
  catch (e) { await d.call(F + encodeURIComponent(f.id), { method: 'PATCH', json: { trashed: true } }).catch(() => {}); throw e; }
  for (const emailAddress of (req.editors || []).slice(0, 30)) await d.share(f.id, { role: 'writer', type: 'user', emailAddress }).catch(() => {});
  return { ok: true, id: f.id, url: f.webViewLink || sheetUrl(f.id), created: true };
}

async function grid(d, id) {
  const m = await info(d, id), s = m.sheets.map(x => x).sort((a, b) => (a.properties.index || 0) - (b.properties.index || 0))[0], title = s.properties.title;
  const v = (await d.call(`${SHEETS}/${id}/values/${encodeURIComponent(tabQ(title) + '!A1:AD600')}`, { params: { valueRenderOption: 'FORMATTED_VALUE' } })).values || [], w = Math.max(0, ...v.map(r => r.length));
  return { name: m.properties.title, sid: s.properties.sheetId, title, locks: s.protectedRanges || [], values: v.map(r => Array.from({ length: w }, (_, i) => str(r[i]))) };
}
// يضيف الأعمدة الناقصة بعنوانها قبل عمود before، أو في الآخر
async function ensure(d, id, g, heads, before) {
  let n = 0;
  for (const h of (heads || []).slice(0, 10)) {
    const hr = headRow(g.values, before), row = g.values[hr] || []; if (head(row, h) >= 0) continue;
    const b = head(row, before), c = b >= 0 ? b : row.length, range = { sheetId: g.sid, startColumnIndex: c, endColumnIndex: c + 1 }, at = { sheetId: g.sid, dimension: 'COLUMNS', startIndex: c, endIndex: c + 1 };
    await batch(d, id, [{ insertDimension: { range: at, inheritFromBefore: b < 0 && c > 0 } }, { setDataValidation: { range } }, { updateDimensionProperties: { range: at, properties: { pixelSize: 220, hiddenByUser: false }, fields: 'pixelSize,hiddenByUser' } },
      { updateCells: { start: { sheetId: g.sid, rowIndex: hr, columnIndex: c }, rows: [{ values: [{ userEnteredValue: { stringValue: h } }] }], fields: 'userEnteredValue' } }]);
    g.values.forEach((r, i) => r.splice(c, 0, i === hr ? h : '')); n++;
  }
  return n;
}
const filled = (r, ...skip) => r.some((v, i) => i > 0 && !skip.includes(i) && v.trim()); // العمود الأول (م) مش محتوى

export async function sheetRead(d, req) {
  const id = str(req.id); if (!id) return { ok: false, error: 'ناقص رقم الشيت' };
  const g = await grid(d, id); if (req.ensure && g.values.length) await ensure(d, id, g, req.ensure, req.fillHead);
  const hr = headRow(g.values, req.fillHead), fc = head(g.values[hr] || [], req.fillHead), put = [];
  if (fc >= 0) for (let r = hr + 1; r < g.values.length; r++) if (filled(g.values[r], fc) && !g.values[r][fc].trim()) {
    const v = g.values[r][fc] = 'r' + crypto.randomUUID().replace(/-/g, '').slice(0, 10); put.push({ range: `${tabQ(g.title)}!${colA1(fc)}${r + 1}`, values: [[v]] }); }
  await write(d, id, put);
  // كلمة عليها لينك («مرجع الفكرة») بترجع باللينك نفسه
  const cols = (g.values[hr] || []).flatMap((h, c) => /^(ريفيرنس|المرجع|مرجع|رابط|لينك|ref)/i.test(h.trim()) ? [c] : []);
  if (cols.length && g.values.length > hr + 1) {
    const s = (await d.call(`${SHEETS}/${id}`, { params: { ranges: cols.map(c => `${tabQ(g.title)}!${colA1(c)}${hr + 2}:${colA1(c)}${g.values.length}`), fields: 'sheets.data(rowData.values(hyperlink,textFormatRuns.format.link))' } })).sheets?.[0]?.data || [];
    cols.forEach((c, i) => (s[i]?.rowData || []).forEach((row, r) => { const v = g.values[hr + 1 + r], x = row.values?.[0]; if (!v?.[c].trim() || /https?:/.test(v[c])) return;
      const u = x?.hyperlink || x?.textFormatRuns?.map(t => t.format?.link?.uri).find(Boolean); if (u) v[c] = u; }));
  }
  return { ok: true, name: g.name, url: sheetUrl(id), values: g.values };
}

export async function sheetState(d, req) {
  const id = str(req.id); if (!id) return { ok: false, error: 'ناقص رقم الشيت' };
  const g = await grid(d, id), whole = g.locks.filter(p => p.range?.startRowIndex == null && p.range?.startColumnIndex == null); let n = 0;
  if (req.lock === false) await batch(d, id, whole.filter(p => p.requestingUserCanEdit !== false).map(p => ({ deleteProtectedRange: { protectedRangeId: p.protectedRangeId } })));
  await ensure(d, id, g, [...new Set([...(req.ensure || []), ...(req.stateHead ? [req.stateHead] : [])])], req.beforeHead);
  if (req.stateHead && req.state != null) {
    const hr = headRow(g.values, req.beforeHead), sc = head(g.values[hr] || [], req.stateHead), rc = head(g.values[hr] || [], req.beforeHead), rows = g.values.slice(hr + 1);
    if (sc >= 0 && rows.length) await write(d, id, [{ range: `${tabQ(g.title)}!${colA1(sc)}${hr + 2}`, values: rows.map(r => { const on = filled(r, sc, rc); if (on) n++; return [on ? str(req.state).slice(0, 300) : '']; }) }]);
  }
  if (req.lock === true && !whole.length) await batch(d, id, [{ addProtectedRange: { protectedRange: { range: { sheetId: g.sid }, description: 'الخطة اتعتمدت على المنصة: الشيت للقراية بس', editors: { users: [], domainUsersCanEdit: false } } } }]);
  return { ok: true, rows: n };
}
