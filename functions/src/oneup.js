// OneUp (أداة جدولة السوشيال): مفتاح واحد للشركة، والمجموعات/الحسابات بتتوزع على البراندات من الإدارة.
// الاستوديو بيجدول لحسابات البراند المفتوح بس. مفيش هنا أي حاجة خاصة ببراند.
// الوثائق: https://docs.oneupapp.io (listcategory, listcategoryaccount, schedule{text,image,video}post, getscheduledpostsbyid)

export const BASE = 'https://www.oneupapp.io/api';

// أنواع الحسابات زي ما OneUp بيرجّعها → اسم عربي قصير
export const NETWORKS = {
  youtube: 'يوتيوب', facebook: 'فيسبوك', instagram: 'إنستجرام', tiktok: 'تيك توك', snapchat: 'سناب',
  linkedin: 'لينكدإن', x: 'إكس', twitter: 'إكس', pinterest: 'بنترست', threads: 'ثريدز', gbp: 'جوجل بيزنس', bluesky: 'بلوسكاي', reddit: 'ريديت',
};
export const netKey = t => String(t || '').toLowerCase().replace(/[^a-z]/g, '');
export const netName = t => NETWORKS[netKey(t)] || String(t || '');

// نداء على OneUp. fetchFn بيتبدّل في الاختبارات.
export async function call(path, params, { method = 'GET', fetchFn = fetch } = {}) {
  const body = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === '') continue;
    if (Array.isArray(v)) v.forEach(x => body.append(k, String(x)));
    else body.append(k, typeof v === 'object' ? JSON.stringify(v) : String(v));
  }
  const url = `${BASE}/${path}` + (method === 'GET' ? '?' + body : '');
  let res, j;
  try {
    res = await fetchFn(url, method === 'GET' ? {} : { method, body, headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });
    j = await res.json();
  } catch (e) {
    throw new Error(res ? `OneUp رجّع رد مش مفهوم (${res.status})` : 'مش قادر أوصل لـ OneUp: ' + e.message);
  }
  if (!res.ok || j?.error === true || j?.error === 'true') {
    const m = String(j?.message || j?.error_message || res.status);
    throw new Error(res.status === 401 || /api ?key|unauthor/i.test(m) ? 'مفتاح OneUp مش شغال. اتأكد إنك لزقته صح.' : 'OneUp: ' + m);
  }
  return j;
}

// المجموعات وحساباتها: [{ id, name, paused, accounts: [{ id, name, type }] }]
export async function listAll(apiKey, opts) {
  const cats = (await call('listcategory', { apiKey }, opts)).data || [];
  const out = [];
  for (const c of cats) {
    const accts = (await call('listcategoryaccount', { apiKey, category_id: c.id }, opts)).data || [];
    out.push({ id: String(c.id), name: c.category_name || String(c.id), paused: !!Number(c.isPaused),
      accounts: accts.map(a => ({ id: String(a.social_network_id), name: a.social_network_name || '', type: a.social_network_type || '' })) });
  }
  return out;
}

// «2026-12-24T19:30» أو «2026-12-24 19:30» → «2026-12-24 19:30» (الصيغة اللي OneUp عايزها)
export function whenFmt(s) {
  const m = String(s || '').trim().match(/^(\d{4}-\d{2}-\d{2})[T ](\d{2}):(\d{2})/);
  if (!m) throw new Error('الميعاد لازم يبقى تاريخ وساعة.');
  return `${m[1]} ${m[2]}:${m[3]}`;
}

const httpsUrl = u => { try { return new URL(u).protocol === 'https:'; } catch { return false; } };

// يجهّز طلب الجدولة ويتأكد إن الحسابات كلها بتاعة البراند ومن نفس المجموعة (OneUp بياخد مجموعة واحدة في الطلب).
// owned: الحسابات المسموحة للبراند [{ id, categoryId, type }]. بيرجّع [{ path, params }] واحد لكل مجموعة.
export function buildSchedule(input, owned, { now = new Date() } = {}) {
  const ids = [...new Set((input.accountIds || []).map(String))];
  if (!ids.length) throw new Error('اختار حساب واحد على الأقل.');
  const map = new Map(owned.map(a => [String(a.id), a]));
  const bad = ids.filter(i => !map.has(i));
  if (bad.length) throw new Error('فيه حسابات مش تبع البراند ده.');
  const text = String(input.text || '').trim();
  if (!text) throw new Error('اكتب نص المنشور.');
  if (text.length > 5000) throw new Error('النص طويل أوي.');
  const draft = !!input.draft;
  const when = draft && !input.when ? whenFmt(new Date(now.getTime() + 3 * 36e5 + 36e5).toISOString()) : whenFmt(input.when);
  const kind = input.kind === 'video' ? 'video' : input.kind === 'image' ? 'image' : 'text';
  const media = (input.media || []).map(String).map(s => s.trim()).filter(Boolean);
  if (kind !== 'text' && !media.length) throw new Error(kind === 'video' ? 'حط لينك الفيديو.' : 'حط لينك صورة واحدة على الأقل.');
  if (media.some(u => !httpsUrl(u))) throw new Error('اللينكات لازم تبدأ بـ https.');
  const types = ids.map(i => netKey(map.get(i).type));
  if (kind === 'text' && types.some(t => ['youtube', 'tiktok', 'snapchat', 'instagram'].includes(t)))
    throw new Error('يوتيوب وتيك توك وسناب وإنستجرام محتاجين صورة أو فيديو.');
  if (kind === 'image' && types.includes('youtube') && !input.title) throw new Error('يوتيوب محتاج عنوان.');
  if (kind === 'video' && types.includes('youtube') && !String(input.title || '').trim()) throw new Error('يوتيوب محتاج عنوان.');

  const base = { content: text, scheduled_date_time: when, title: String(input.title || '').trim().slice(0, 100) || undefined,
    isDraftPost: draft ? 'true' : undefined, first_comment: String(input.firstComment || '').trim() || undefined };
  if (kind === 'video') base.video_url = media[0];
  if (kind === 'image') base.image_url = media.slice(0, 10).join('~~');
  if (types.includes('youtube') && kind !== 'text')
    base.youtube = { privacy: ['public', 'private', 'unlisted'].includes(input.youtubePrivacy) ? input.youtubePrivacy : 'public', is_short: input.short !== false, made_for_kids: false };
  if (input.aiGenerated) { base.instagram = { is_ai_generated: true }; base.tiktok = { is_ai_generated: true }; }
  // خصائص النشر: ستوري (فيسبوك وإنستجرام)، ريل إنستجرام من غير ما يظهر في شبكة البروفايل، ومكان الفيديو على سناب (سبوتلايت/ستوري/الاتنين)
  const story = !!input.story && kind !== 'text';
  if (story) { base.instagram = { ...base.instagram, isStory: true }; base.facebook = { isStory: true }; }
  else if (kind === 'video' && input.igFeed === false) base.instagram = { ...base.instagram, addToFeed: 0 };
  if (types.includes('snapchat') && kind !== 'text') {
    const sn = story ? 'story' : ['both', 'spot', 'story'].includes(input.snap) ? input.snap : 'story';
    base.snapchat = { isStory: sn !== 'spot', isSpotLight: sn !== 'story' };
  }
  const path = kind === 'video' ? 'schedulevideopost' : kind === 'image' ? 'scheduleimagepost' : 'scheduletextpost';
  const byCat = {};
  for (const i of ids) (byCat[map.get(i).categoryId] ||= []).push(i);
  return Object.entries(byCat).map(([cat, list]) => ({ path, params: { ...base, category_id: cat, social_network_id: JSON.stringify(list) } }));
}

// حالة المنشورات من getscheduledpostsbyid → { postId: 'Scheduled' | 'Published' | … }
export function statusMap(rows) {
  const out = {};
  // المسودات والمنشورات الممسوحة بترجع Unknown/NA: بنسيب الحالة القديمة زي ما هي
  for (const r of rows || []) {
    const s = String(r?.isPublished || r?.status || 'Scheduled');
    if (r?.post_id != null && !/^(unknown|na)$/i.test(s)) out[String(r.post_id)] = s;
  }
  return out;
}
// المنشورات اللي فشلت وسببها (من getfailedposts) لأرقام معينة بس
export async function failReasons(apiKey, ids, opts) {
  const want = new Set(ids.map(String)), out = {};
  for (const r of (await call('getfailedposts', { apiKey }, opts)).data || []) if (want.has(String(r?.post_id)) && r.fail_reason) out[String(r.post_id)] = String(r.fail_reason).slice(0, 300);
  return out;
}
// إلغاء اللي لسه مانزلش: كل رقم لوحده، واللي OneUp رفضه بيرجع بحالته القديمة وسببه
export const canCancel = s => /^(scheduled|draft)$/i.test(String(s || ''));
export async function cancelPosts(apiKey, status, opts) {
  const next = { ...status }, errors = [];
  for (const [id, s] of Object.entries(status || {})) if (canCancel(s)) try { await call('deletescheduledpost', { apiKey, post_id: id }, { ...opts, method: 'POST' }); next[id] = 'Cancelled'; } catch (e) { errors.push(e.message); }
  return { status: next, errors };
}
export const STATUS_AR = { cancelled: 'اتلغى', scheduled: 'متجدول', published: 'اتنشر', failed: 'فشل', draft: 'مسودة', na: 'مش موجود', unknown: 'مسودة أو اتمسح' };
export const statusAr = s => STATUS_AR[String(s || '').toLowerCase()] || String(s || '');
