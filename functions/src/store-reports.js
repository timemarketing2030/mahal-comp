// أرقام المتجر جوه قسم الإعلانات: الزيارات وخطوات الشراء ومصادر المبيعات، يوم بيوم في brands/<b>/m/ads/store/<اليوم>.
// مصدرين: تقارير المتجر نفسه بموصّله (MCP بـ OAuth، موافقة مرة واحدة)، ولو مش متربط: أناليتكس لو البراند رابطه في السيو.
// قراية بس: التوكن بتاع الموصّل ممكن يسمح بالكتابة، فأي أداة برّه READ_TOOLS مابتتندهش أبدًا.
import * as mcp from './csbot-mcp.js';
import { randomBytes } from 'node:crypto';
import { sourceOf } from './ads-dash.js';
import { n, emptyPlats } from './store-agg.js';
export { aggregateStore } from './store-agg.js';

export const REPORT_MCP = { salla: 'https://mcp.salla.dev/mcp' };
export const READ_TOOLS = ['reports_conversion_funnel', 'reports_conversions_by', 'reports_sales_by'];
export const KEEP_DAYS = 62, REFRESH_DAYS = 3;
const DAY = 864e5;
const add = (d, k) => new Date(Date.parse(d) + k * DAY).toISOString().slice(0, 10);
const label = v => String(v || '').trim().slice(0, 60) || 'غير محدد';

export const reportUrl = brand => REPORT_MCP[(brand?.channels || []).find(c => REPORT_MCP[c?.type] && c.status !== 'off')?.type] || null;
// أقل صلاحية: القراية لو الموصّل بيقسّمها، وإلا من غير تحديد (صفحة الموافقة هي اللي بتقول)
export const readScope = (all = []) => { const r = all.filter(s => /read/i.test(s) && !/write/i.test(s)); return r.length ? [...r, ...all.filter(s => s === 'offline_access')].join(' ') : ''; };

// يوم واحد من تقارير المتجر. القمع لازم ينجح، والباقي لو وقع بيتساب الرقم القديم.
export async function sallaDay(call, date) {
  const C = (t, a) => { if (!READ_TOOLS.includes(t)) throw new Error('أداة مش مسموحة'); return call(t, { ...a, from_date: date, to_date: date }); };
  const f = (await C('reports_conversion_funnel', {}))?.totals;
  if (!f || f.visits == null) throw new Error('تقرير الزيارات رجع فاضي.');
  const out = { src: 'store', visits: n(f.visits), addToCart: n(f.add_to_cart), cartViews: n(f.cart_views), checkouts: n(f.checkouts), orders: n(f.orders) };
  const rows = async (t, a) => { const all = []; for (let offset = 0, i = 0; i < 5; i++) { const r = await C(t, { ...a, offset }); all.push(...(r?.rows || [])); if (r?.next_offset == null || a.limit < 100) break; offset = r.next_offset; } return all; };
  const opt = async fn => { try { await fn(); } catch (e) { if (e.status === 401) throw e; console.warn('store report', date, e.message); } };
  await opt(async () => { out.sources = (await rows('reports_conversions_by', { dimension: 'source', limit: 20 })).map(r => ({ name: label(r.label), visits: n(r.visits), orders: n(r.purchases), sales: n(r.sales) })); });
  await opt(async () => { const p = emptyPlats(); for (const r of await rows('reports_conversions_by', { dimension: 'campaign', limit: 100 })) { const x = p[sourceOf({ source: r.details?.source || 'other' })]; if (x) { x.visits += n(r.visits); x.orders += n(r.purchases); x.sales = n(x.sales + n(r.sales)); } } out.plats = p; });
  await opt(async () => { out.cities = (await rows('reports_sales_by', { dimension: 'city', limit: 20 })).map(r => ({ name: label(r.label), sales: n(r.sales) })); });
  await opt(async () => { out.pays = (await rows('reports_sales_by', { dimension: 'payment_method', limit: 20 })).map(r => ({ name: label(r.label), orders: n(r.orders), sales: n(r.sales) })); });
  return out;
}

// أناليتكس لفترة: run(body) بيرجّع runReport. المدفوع = الوسيط cpc/paid/ads.
export async function gaDays(run, from, to) {
  const q = (dims, mets) => run({ dateRanges: [{ startDate: from, endDate: to }], dimensions: ['date', ...dims].map(name => ({ name })), metrics: mets.map(name => ({ name })), limit: 50000 });
  const rows = r => (r?.rows || []).map(x => ({ d: x.dimensionValues.map(v => v.value), m: x.metricValues.map(v => +v.value || 0) }));
  const [f, s, c] = await Promise.all([q([], ['sessions', 'addToCarts', 'checkouts', 'ecommercePurchases']), q(['sessionSource', 'sessionMedium'], ['sessions', 'ecommercePurchases', 'purchaseRevenue']), q(['city'], ['purchaseRevenue'])]);
  const days = {}, D = ymd => (days[`${ymd.slice(0, 4)}-${ymd.slice(4, 6)}-${ymd.slice(6, 8)}`] ||= { src: 'ga', visits: 0, addToCart: 0, cartViews: null, checkouts: 0, orders: 0, sources: {}, plats: emptyPlats(), cities: [], pays: [] });
  for (let d = from; d <= to; d = add(d, 1)) D(d.replaceAll('-', ''));
  for (const { d, m } of rows(f)) Object.assign(D(d[0]), { visits: n(m[0]), addToCart: n(m[1]), checkouts: n(m[2]), orders: n(m[3]) });
  for (const { d, m } of rows(s)) {
    const X = D(d[0]), name = d[1] === '(direct)' ? 'direct' : label(d[1]), S = (X.sources[name] ||= { name, visits: 0, orders: 0, sales: 0 });
    for (const t of [S, /cpc|ppc|paid|ads?\b|cpm/i.test(d[2]) ? X.plats[sourceOf({ source: d[1] })] : null]) if (t) { t.visits += m[0]; t.orders += n(m[1]); t.sales = n(t.sales + m[2]); }
  }
  for (const { d, m } of rows(c)) if (m[0]) D(d[0]).cities.push({ name: label(d[1] === '(not set)' ? '' : d[1]), sales: n(m[0]) });
  for (const X of Object.values(days)) { X.sources = Object.values(X.sources).sort((a, b) => b.visits - a.visits).slice(0, 20); X.cities = X.cities.sort((a, b) => b.sales - a.sales).slice(0, 20); }
  return days;
}

// الأيام اللي محتاجة سحب: آخر 3 أيام دايمًا، وبعدها الناقص (أو اللي من مصدر تاني) الأحدث الأول
export function pullDays(have, src, today, max = 14, keep = KEEP_DAYS) {
  const out = []; for (let i = 0; i < keep && out.length < max; i++) { const d = add(today, -i); if (i < REFRESH_DAYS || have[d] !== src) out.push(d); }
  return out;
}

// ── التشغيل ── deps: { db, WS, redirect, today(), ga(brand) → run(body) أو null, notifyAdmins(msg) }
export function storeReports({ db, WS, redirect, today, ga, notifyAdmins }) {
  const tokRef = b => db.doc(`${WS}/secrets/${b}_storereports`), stRef = b => db.doc(`${WS}/brands/${b}/m/ads/storeState/main`), dayCol = b => db.collection(`${WS}/brands/${b}/m/ads/store`);
  const brandOf = async b => (await db.doc(`${WS}/brands/${b}`).get()).data();

  async function start(brandId, by) {
    const url = reportUrl(await brandOf(brandId)); if (!url) throw new Error('المتجر ده مالوش موصّل تقارير. الأرقام بتيجي من أناليتكس لو متربط في السيو.');
    const meta = await mcp.discover(url), ref = db.doc(`${WS}/secrets/_storereports_client_${new URL(url).host.replace(/[^\w.-]/g, '_')}`);
    let clientId = (await ref.get()).data()?.clientId;
    if (!clientId) { clientId = await mcp.register(meta, redirect); await ref.set({ clientId, redirect, at: new Date() }); }
    const { verifier, challenge } = mcp.pkce(), state = randomBytes(18).toString('hex');
    await db.doc(`${WS}/secrets/_storereports_state_${state}`).set({ brandId, verifier, clientId, url, by, exp: Date.now() + 15 * 60e3 });
    return mcp.authorizeUrl(meta, { clientId, redirectUri: redirect, state, challenge, scope: readScope(meta.scopes) });
  }
  async function takeState(state) {
    if (!/^[a-f0-9]{36}$/.test(state)) throw new Error('الطلب مش معروف.');
    const ref = db.doc(`${WS}/secrets/_storereports_state_${state}`), st = (await ref.get()).data(); await ref.delete().catch(() => {});
    if (!st || st.exp < Date.now()) throw new Error('الطلب انتهى، دوس «اربط» تاني.');
    return st;
  }
  async function finish(st, code) {
    const t = await mcp.exchange(await mcp.discover(st.url), { clientId: st.clientId, code, verifier: st.verifier, redirectUri: redirect });
    const names = (await new mcp.McpClient(st.url, t.access_token).tools()).map(x => x.name);
    if (!names.includes(READ_TOOLS[0])) throw new Error('الحساب ده مش مسموحله يقرا تقارير المتجر.');
    await tokRef(st.brandId).set({ ...t, clientId: st.clientId, url: st.url, by: st.by, at: new Date() });
    await stRef(st.brandId).set({ connected: true, by: st.by, connectedAt: new Date().toISOString(), lastError: null, alerted: false }, { merge: true });
    await db.collection(`${WS}/events`).add({ type: 'brand', text: 'ربط تقارير المتجر بقسم الإعلانات', brandId: st.brandId, by: st.by, at: new Date() });
  }
  async function client(brandId) {
    const ref = tokRef(brandId), s = (await ref.get()).data(); if (!s?.access_token) return null;
    let tok = s;
    if (s.exp < Date.now()) {
      const expired = m => Object.assign(new Error(m), { status: 401 }); if (!s.refresh_token) throw expired('ربط تقارير المتجر انتهى.');
      try { tok = await mcp.refresh(await mcp.discover(s.url), { clientId: s.clientId, refreshToken: s.refresh_token }); } catch (e) { throw [400, 401, 403].includes(e.status) ? expired('ربط تقارير المتجر انتهى.') : e; }
      await ref.set(tok, { merge: true });
    }
    return new mcp.McpClient(s.url, tok.access_token);
  }

  async function sync(brandId) {
    const st = stRef(brandId), now = Date.now();
    // مفتاح التجديد بيتستخدم مرة واحدة، فمفيش سحبين لنفس البراند في نفس الوقت
    const free = await db.runTransaction(async tx => { const s = (await tx.get(st)).data(); if (s?.busyUntil > now) return false; tx.set(st, { busyUntil: now + 9 * 60e3 }, { merge: true }); return true; });
    if (!free) return { busy: true };
    let src = null, saved = 0;
    try {
      const have = Object.fromEntries((await dayCol(brandId).select('src').get()).docs.map(d => [d.id, d.data().src])), put = (d, x) => dayCol(brandId).doc(d).set({ ...x, at: new Date().toISOString() }, { merge: true }), t = today();
      const c = await client(brandId);
      if (c) { src = 'store'; for (const d of pullDays(have, src, t)) { if (Date.now() - now > 7 * 60e3) break; await put(d, await sallaDay((a, b) => c.call(a, b), d)); saved++; } }
      else {
        const run = await ga(await brandOf(brandId)); if (!run) { await st.set({ busyUntil: 0, src: null }, { merge: true }); return { linked: false }; }
        // الأيام اللي اتسحبت من المتجر قبل كده أدق، فمابنكتبش فوقها
        src = 'ga'; const want = pullDays(have, src, t, KEEP_DAYS).filter(d => have[d] !== 'store'), days = want.length ? await gaDays(run, want[want.length - 1], want[0]) : {};
        for (const d of want) if (days[d]) { await put(d, days[d]); saved++; }
      }
      await st.set({ busyUntil: 0, src, lastSync: new Date().toISOString(), lastError: null, alerted: false }, { merge: true });
      return { ok: true, src, days: saved };
    } catch (e) {
      const s = (await st.get()).data() || {}, dead = e.status === 401 && src !== 'ga', error = String(e.message || e).slice(0, 300);
      await st.set({ busyUntil: 0, lastError: error, ...(dead ? { connected: false, alerted: true } : {}) }, { merge: true });
      if (dead && !s.alerted) await notifyAdmins({ type: 'info', title: '⚠️ ربط تقارير المتجر وقف', body: 'الإدارة ← البراند ← القنوات والربط ← «تقارير المتجر» ودوس «اربط» تاني.', link: `#/${brandId}/admin`, brandId }).catch(() => {});
      return { ok: false, error, days: saved };
    }
  }
  async function status(brandId) {
    const [b, s] = await Promise.all([brandOf(brandId), stRef(brandId).get()]), x = s.data() || {};
    return { canConnect: !!reportUrl(b), connected: !!x.connected, src: x.src || null, lastSync: x.lastSync || null, lastError: x.lastError || null, connectedAt: x.connectedAt || null };
  }
  async function off(brandId) { await tokRef(brandId).delete(); await stRef(brandId).set({ connected: false, lastError: null }, { merge: true }); return status(brandId); }
  const read = async (brandId, from, to, idField) => Object.fromEntries((await dayCol(brandId).where(idField, '>=', from).where(idField, '<=', to).get()).docs.map(d => [d.id, d.data()]));
  return { start, takeState, finish, sync, status, off, read };
}
