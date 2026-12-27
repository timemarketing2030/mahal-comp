// ربط السيرفر بمساعد الشات مباشرة عن طريق موصّل MCP بتاعه (OAuth 2.1 + PKCE + تسجيل عميل تلقائي)،
// من غير أي مهمة مجدولة لـ Claude. المدير بيدوس «اربط» مرة، والسيرفر بيحفظ refresh token ويسحب كل شوية.
// كل نداءات الشبكة بتاخد fetch من بره عشان الاختبارات.
import { createHash, randomBytes } from 'node:crypto';

const b64url = buf => Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export function pkce() {
  const verifier = b64url(randomBytes(32));
  return { verifier, challenge: b64url(createHash('sha256').update(verifier).digest()) };
}

// نداء شبكة بمحاولة تانية لو الاتصال نفسه وقع، والسبب الحقيقي (زي ETIMEDOUT) بيظهر بدل «fetch failed»
export async function net(f, url, init = {}, tries = 2) {
  for (let i = 1; ; i++) {
    try { return await f(url, { ...init, signal: AbortSignal.timeout(25000) }); }
    catch (e) {
      if (i < tries) { await new Promise(r => setTimeout(r, 1500)); continue; }
      const c = e.cause || {}, why = c.code || c.name || e.name || '';
      const err = new Error(`السيرفر مش قادر يوصل لـ ${new URL(url).host} (${why || e.message}${c.message && c.message !== why ? ': ' + c.message : ''}).`);
      err.network = true; throw err;
    }
  }
}

async function getJson(f, url, init) {
  const r = await net(f, url, init);
  const t = await r.text();
  let j; try { j = t ? JSON.parse(t) : {}; } catch { j = { raw: t.slice(0, 200) }; }
  if (!r.ok) { const e = new Error(`${r.status} ${j.error_description || j.error || j.message || j.raw || ''}`.trim()); e.status = r.status; throw e; }
  return j;
}

// من لينك الموصّل ← بيانات الدخول (RFC 9728 ثم RFC 8414)
export async function discover(mcpUrl, f = fetch) {
  const u = new URL(mcpUrl);
  if (u.protocol !== 'https:') throw new Error('لينك الموصّل لازم يكون https.');
  let pr = {};
  // العنوان بمسار الموصّل احتياطي (RFC 9728/8414)، وفيه سيرفرات بتنشر openid-configuration بس
  const first = async urls => { let err; for (const x of [...new Set(urls)]) { try { return await getJson(f, x); } catch (e) { err ||= e; if (e.network) break; } } throw err; };
  const path = p => p.replace(/\/+$/, '');
  try { pr = await first([`${u.origin}/.well-known/oauth-protected-resource`, `${u.origin}/.well-known/oauth-protected-resource${path(u.pathname)}`]); } catch { /* سيرفرات قديمة */ }
  const as = new URL(pr.authorization_servers?.[0] || u.origin), ap = path(as.pathname);
  const m = await first([`${as.origin}/.well-known/oauth-authorization-server`, `${as.origin}/.well-known/oauth-authorization-server${ap}`, `${as.origin}${ap}/.well-known/openid-configuration`]);
  if (!m.authorization_endpoint || !m.token_endpoint) throw new Error('الموصّل مابيدعمش الربط بـ OAuth.');
  return { resource: pr.resource || mcpUrl, authorization_endpoint: m.authorization_endpoint, token_endpoint: m.token_endpoint,
    registration_endpoint: m.registration_endpoint || null, scopes: m.scopes_supported || pr.scopes_supported || [] };
}

export async function register(meta, redirectUri, f = fetch) {
  if (!meta.registration_endpoint) throw new Error('الموصّل مابيسمحش بتسجيل برنامج جديد؛ محتاجين client id من الشركة.');
  const j = await getJson(f, meta.registration_endpoint, { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ client_name: 'Mahal Comp', redirect_uris: [redirectUri], grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'], token_endpoint_auth_method: 'none' }) });
  if (!j.client_id) throw new Error('التسجيل مارجّعش client_id.');
  return j.client_id;
}

// أعلى صلاحية متاحة (قراية وكتابة) + offline_access عشان refresh token
export function pickScope(scopes = []) {
  const full = scopes.find(s => /:full$|write|read_write/.test(s)) || scopes.find(s => /:read$/.test(s));
  return [full, scopes.includes('offline_access') ? 'offline_access' : null].filter(Boolean).join(' ');
}

export function authorizeUrl(meta, { clientId, redirectUri, state, challenge, scope: want }) {
  const q = new URLSearchParams({ response_type: 'code', client_id: clientId, redirect_uri: redirectUri, state,
    code_challenge: challenge, code_challenge_method: 'S256', resource: meta.resource });
  const scope = want ?? pickScope(meta.scopes);
  if (scope) q.set('scope', scope);
  return `${meta.authorization_endpoint}?${q}`;
}

const tokenOut = j => {
  if (!j.access_token) throw new Error('مارجعش توكن.');
  return { access_token: j.access_token, refresh_token: j.refresh_token || null, exp: Date.now() + Math.max(60, +j.expires_in || 3600) * 1e3 - 60e3 };
};
export async function exchange(meta, { clientId, code, verifier, redirectUri }, f = fetch) {
  return tokenOut(await getJson(f, meta.token_endpoint, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'authorization_code', code, code_verifier: verifier, client_id: clientId, redirect_uri: redirectUri, resource: meta.resource }) }));
}
export async function refresh(meta, { clientId, refreshToken }, f = fetch) {
  const t = tokenOut(await getJson(f, meta.token_endpoint, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: refreshToken, client_id: clientId, resource: meta.resource }) }));
  return { ...t, refresh_token: t.refresh_token || refreshToken };
}

// رد MCP ممكن ييجي JSON أو SSE (text/event-stream)
export function parseRpc(text, id) {
  const t = String(text || '').trim();
  if (t.startsWith('{') || t.startsWith('[')) { const j = JSON.parse(t); return Array.isArray(j) ? j.find(x => x.id === id) : j; }
  let found = null;
  for (const block of t.split(/\r?\n\r?\n/)) {
    const data = block.split(/\r?\n/).filter(l => l.startsWith('data:')).map(l => l.slice(5).trimStart()).join('\n');
    if (!data) continue;
    try { const j = JSON.parse(data); if (j.id === id) found = j; } catch { /* سطر مش JSON */ }
  }
  return found;
}

// نتيجة الأداة: structuredContent أو أول نص JSON
export function toolResult(result) {
  if (!result) return null;
  if (result.isError) throw new Error(String(result.content?.map(c => c.text).join(' ') || 'الأداة رجّعت خطأ').slice(0, 300));
  if (result.structuredContent) return result.structuredContent;
  const txt = (result.content || []).filter(c => c.type === 'text').map(c => c.text).join('\n');
  try { return JSON.parse(txt); } catch { return txt; }
}

export class McpClient {
  // apiKey: مفتاح ثابت من لوحة الموصّل بدل OAuth، بيتبعت Bearer و x-api-key الاتنين لنفس السيرفر
  constructor(url, token, f = fetch, { apiKey = false } = {}) { this.url = url; this.token = token; this.f = f; this.apiKey = apiKey; this.session = null; this.n = 0; this.ready = false; }
  async rpc(method, params, notify = false) {
    const id = notify ? undefined : ++this.n;
    const headers = { 'content-type': 'application/json', accept: 'application/json, text/event-stream', authorization: `Bearer ${this.token}`,
      'mcp-protocol-version': '2025-06-18', ...(this.apiKey ? { 'x-api-key': this.token } : {}), ...(this.session ? { 'mcp-session-id': this.session } : {}) };
    const r = await net(this.f, this.url, { method: 'POST', headers, body: JSON.stringify({ jsonrpc: '2.0', method, ...(params ? { params } : {}), ...(notify ? {} : { id }) }) });
    const sid = r.headers?.get?.('mcp-session-id');
    if (sid) this.session = sid;
    if (r.status === 401 || r.status === 403) { const e = new Error(this.apiKey ? 'المفتاح مرفوض أو اتلغى، الزق مفتاح جديد.' : 'الربط انتهى، ادوس «اربط» تاني.'); e.status = 401; throw e; }
    if (notify) return null;
    const text = await r.text();
    if (!r.ok) throw new Error(`MCP ${r.status}: ${text.slice(0, 200)}`);
    const j = parseRpc(text, id);
    if (!j) throw new Error('رد الموصّل مش مفهوم.');
    if (j.error) throw new Error(`MCP: ${j.error.message || JSON.stringify(j.error).slice(0, 200)}`);
    return j.result;
  }
  async init() {
    if (this.ready) return;
    await this.rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'mahal-comp', version: '1' } });
    await this.rpc('notifications/initialized', null, true);
    this.ready = true;
  }
  async tools() { await this.init(); return (await this.rpc('tools/list', {}))?.tools || []; }
  async call(name, args = {}) {
    await this.init();
    return toolResult(await this.rpc('tools/call', { name, arguments: args }));
  }
}
