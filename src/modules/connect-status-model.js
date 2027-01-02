// حالة الربط لكل براند: إيه مربوط وإيه لأ. حساب صافي من غير شاشة، ونفس القاعدة لأي براند (حالي أو جديد).
// كل سطر: { id, icon, name, st, text, go } و st واحدة من: ok مربوط · warn فيه مشكلة · off ناقص
import { CONNECTORS } from '../connectors/index.js';

const NETS = [['instagram', '📸', 'إنستجرام'], ['facebook', '📘', 'فيسبوك'], ['tiktok', '🎵', 'تيك توك'], ['snapchat', '👻', 'سناب'], ['youtube', '▶️', 'يوتيوب']];
const ADS = [['meta', '📘', 'ميتا'], ['google', '🔍', 'جوجل'], ['tiktok', '🎬', 'تيك توك'], ['snap', '👻', 'سناب']];
const ONEUP = { instagram: /insta|إنستا|انستا/i, facebook: /facebook|فيسبوك/i, tiktok: /tik ?tok|تيك ?توك/i, snapchat: /snap|سناب/i, youtube: /youtube|يوتيوب/i };
const LIVE = new Set(['live', 'on']);
const KINDS = [['sales', '🛍️', 'المتجر'], ['payment', '💳', 'الدفع'], ['shipping', '🚚', 'الشحن']];

const unread = (id, icon, name) => ({ id, icon, name, st: 'unknown', text: 'ماقدرناش نقرا الحالة' });
const names = xs => xs.map(a => a.name).filter(Boolean).join('، ');

function channels(b) {
  return KINDS.flatMap(([kind, icon, label]) => {
    const mine = (b.channels || []).filter(c => CONNECTORS[c.type]?.kind === kind && c.status !== 'off');
    if (!mine.length) return [{ id: kind, icon, name: label, st: 'off', text: 'مفيش حاجة متضافة', go: 'brand' }];
    return mine.map((c, i) => ({ id: `${kind}_${c.type}_${i}`, icon: CONNECTORS[c.type].icon || icon, name: CONNECTORS[c.type].name, go: 'brand',
      ...(LIVE.has(c.status) ? { st: 'ok', text: c.label === CONNECTORS[c.type].name ? '' : c.label || '' } : c.status === 'error' ? { st: 'warn', text: 'الربط فيه مشكلة' } : c.status === 'waiting' ? { st: 'warn', text: 'مستنية التفعيل من المنصة' } : { st: 'off', text: 'متضافة بس لسه مش مربوطة' }) }));
  });
}
function social(b, conns, oneup) {
  const direct = conns?.flatMap(c => c.accounts || []), via = (oneup || []).flatMap(c => c.accounts || []);
  return NETS.map(([net, icon, name]) => {
    const own = a => a.brandId === b.id && !a.off, mine = (direct || []).filter(a => a.net === net && own(a)), one = via.filter(a => own(a) && ONEUP[net].test(a.network || ''));
    const bad = mine.find(a => a.lastError);
    if (bad) return { id: net, icon, name, st: 'warn', text: bad.lastError, go: 'social' };
    if (mine.length) return { id: net, icon, name, st: 'ok', text: names(mine), go: 'social' };
    if (one.length) return { id: net, icon, name, st: 'ok', text: `${names(one)} (عن طريق OneUp)`, go: 'social' };
    // مانقولش «ناقص» لو واحد من المصدرين ماتقراش
    return direct && oneup ? { id: net, icon, name, st: 'off', text: '', go: 'social' } : unread(net, icon, name);
  });
}
function ads(b, platforms) {
  return ADS.map(([id, icon, name]) => {
    if (!platforms) return unread(id, icon, name);
    const p = platforms.find(x => x.id === id), mine = (p?.accounts || []).filter(a => a.brandId === b.id && !a.off), bad = mine.find(a => a.lastError);
    if (!mine.length) return { id, icon, name, st: 'off', text: 'مفيش حساب إعلاني للبراند ده', go: 'ads' };
    if (p.status === 'error' || bad) return { id, icon, name, st: 'warn', text: bad?.lastError || p.lastError || 'الربط فيه مشكلة', go: 'ads' };
    return { id, icon, name, st: 'ok', text: names(mine), go: 'ads' };
  });
}
function google(b) {
  const s = b.modules?.seo || {}, row = (id, icon, name, v) => ({ id, icon, name, st: v ? 'ok' : 'off', text: v || '', go: 'google' });
  return [row('gsc', '🔎', 'سيرش كونسول', s.gscSite), row('ga', '📈', 'أناليتكس', s.gaProperty)];
}

function drive(b) {
  const d = b.storage.drive, q = d.quota, full = q?.limit && q.used / q.limit >= .9;
  return [{ id: 'drive', icon: '☁️', name: 'درايف البراند', go: 'drive', ...(d.error ? { st: 'warn', text: d.error } : full ? { st: 'warn', text: 'المساحة قربت تخلص' } : { st: 'ok', text: d.email }) }];
}

// data: { platforms, conns, oneup } وأي واحدة null = القراية فشلت
export function brandStatus(b, data = {}) {
  const on = id => b.modules?.[id]?.enabled === true;
  const groups = [
    { id: 'store', name: 'المتجر والدفع والشحن', rows: channels(b) },
    { id: 'social', name: 'السوشيال', note: on('inbox') ? '' : 'قسم «السوشيال» مش مفعّل للبراند ده', rows: social(b, data.conns, data.oneup) },
    { id: 'ads', name: 'الإعلانات', note: on('ads') ? '' : 'قسم «الإعلانات» مش مفعّل للبراند ده', rows: ads(b, data.platforms) },
    { id: 'google', name: 'جوجل', note: on('seo') ? '' : 'قسم «السيو» مش مفعّل للبراند ده', rows: google(b) },
    b.storage?.drive && { id: 'files', name: 'الملفات', rows: drive(b) },
  ].filter(Boolean);
  const all = groups.flatMap(g => g.rows), n = st => all.filter(r => r.st === st).length;
  return { groups, ok: n('ok'), warn: n('warn'), off: n('off'), unknown: n('unknown') };
}
