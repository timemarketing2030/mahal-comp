// فحص لينكات التحويلات من السيرفر: بيمشي ورا التحويلات خطوة خطوة، ومابيفتحش أي عنوان بره موقع البراند ولا عنوان داخلي.
import { lookup as dnsLookup } from 'node:dns/promises';
import { WOO_UA } from './woo-http.js';
import { siteOf } from './seo.js';
import { privateIp } from './social-publish.js';
import { cleanPair, onSite, verdict } from './redirects.js';

export function hostsOf(brand, storeUrl) {
  const site = siteOf(brand?.modules?.seo?.gscSite), out = [];
  if (site) out.push(site.startsWith('sc-domain:') ? site.slice(10) : new URL(site).hostname);
  try { if (storeUrl) out.push(new URL(storeUrl).hostname); } catch { /* لينك متجر مش مظبوط */ }
  return [...new Set(out)];
}

export async function probe(url, hosts, { fetchFn = fetch, lookup = dnsLookup } = {}) {
  const hops = [];
  for (let i = 0; i < 7; i++) {
    const u = new URL(url);
    if (!onSite(u, hosts) || u.port || !/^https?:$/.test(u.protocol)) return { status: 200, final: u.href, hops }; // حوّل بره الموقع: مابنفتحوش
    const ips = await lookup(u.hostname, { all: true }).catch(() => []);
    if (!ips.length || ips.some(x => privateIp(x.address))) return { status: 0, final: u.href, hops, error: 'dns' };
    let r; try { r = await fetchFn(u.href, { redirect: 'manual', headers: { 'User-Agent': WOO_UA, Accept: 'text/html' }, signal: AbortSignal.timeout(15000) }); }
    catch { return { status: 0, final: u.href, hops, error: 'net' }; }
    await r.body?.cancel?.().catch(() => {});
    const loc = r.headers.get('location');
    if (r.status >= 300 && r.status < 400 && loc) { hops.push(r.status); try { url = new URL(loc, u).href; } catch { return { status: 0, final: u.href, hops, error: 'loc' }; } continue; }
    return { status: r.status, final: u.href, hops, ...([401, 403, 429].includes(r.status) ? { blocked: true } : {}) };
  }
  return { status: 0, final: url, hops, error: 'loop' };
}

export async function checkPairs(list, hosts, io) {
  if (!hosts.length) throw new Error('موقع البراند مش معروف. اربط سيرش كونسول أو المتجر من الإدارة الأول.');
  if (!Array.isArray(list) || !list.length || list.length > 20) throw new Error('الفحص من لينك لـ 20 في المرة.');
  const out = [];
  for (let i = 0; i < list.length; i += 4) out.push(...await Promise.all(list.slice(i, i + 4).map(async x => { // 4 مع بعض عشان مانضغطش على الموقع
    const p = cleanPair(x, hosts), [a, b] = await Promise.all([probe(p.from, hosts, io), probe(p.to, hosts, io)]);
    return { ...p, check: { verdict: verdict(a, b), oldStatus: a.hops[0] || a.status, newStatus: b.status, final: a.hops.length ? a.final : null, at: new Date().toISOString() } };
  })));
  return out;
}
