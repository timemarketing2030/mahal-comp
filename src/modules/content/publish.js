// تاب «النشر» في استوديو المحتوى: جدولة منشور على حسابات السوشيال بتاعة البراند المفتوح بس.
// كل حساب ليه طريق: من المنصة مباشرة (socialPublish) لو متفعّل من إدارة البراند ← السوشيال، وإلا عن طريق OneUp. المعتمد ومدير الاستوديو بس يجدولوا.
import { h, card, empty } from '../../core/ui.js';
import { uiConfirm, uiError } from '../../core/dialog.js';
import { undoToast } from '../../core/undo.js';
import { remoteDb } from '../../core/remote.js';
import { STAGES, OFF_STAGES, piecesFrom } from './mine.js';
import { weeksCard } from './score.js';
import { look } from './work.js';
import { storiesCard } from './stories.js';

const ICON = { يوتيوب: '▶️', فيسبوك: '📘', إنستجرام: '📸', 'تيك توك': '🎵', سناب: '👻' };
const pad = n => String(n).padStart(2, '0');

// كل نوع بينزل افتراضيًا على أنهي منصات (قرار مركزي): الفيديو والريلز على الكل، والبوست (صورة أو نص) على فيسبوك وإنستجرام بس.
// الباقي بيتعلّم باليد وقت الجدولة. البراند يقدر يغيّرها من brand.modules.content.publishNets = { video: [...], image: [...], text: [...] } (فاضي = الكل).
const NETS = { video: [], image: ['فيسبوك', 'إنستجرام'], carousel: ['فيسبوك', 'إنستجرام', 'تيك توك'], text: ['فيسبوك', 'إنستجرام'], 'story-image': ['فيسبوك', 'إنستجرام'], 'story-video': ['فيسبوك', 'إنستجرام'] };
export const defaultNets = (brand, kind) => { const own = brand?.modules?.content?.publishNets?.[kind]; return Array.isArray(own) ? own : NETS[kind] || []; };

// «جدول النشر»: كل قطعة ليها تاريخ نشر من النهارده وطالع (من الخطة المعتمدة أو اللي لسه في المراجعة)، يوم بيوم، وحالتها دلوقتي.
const DAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
export const scheduleDays = (ideas, today, days = 45) => { const end = new Date(new Date(today + 'T12:00:00Z').getTime() + days * 864e5).toISOString().slice(0, 10), by = new Map();
  ideas.filter(i => { const d = String(i.publish_date || '').slice(0, 10); return d >= today && d <= end && !['rejected', 'archived', 'merged'].includes(i.stage); })
    .sort((a, b) => String(a.publish_date).localeCompare(String(b.publish_date))).forEach(i => { const d = String(i.publish_date).slice(0, 10); by.set(d, [...(by.get(d) || []), i]); });
  return [...by.entries()]; };
async function scheduleCard({ store, brand, member }) {
  const today = new Date(Date.now() + 3 * 36e5).toISOString().slice(0, 10);
  try {
    const R = await remoteDb(store, 'studio', brand, member?.email);
    const [rows, set] = await Promise.all([R.list('rows', R.F.where('s', '==', 'الأفكار')), R.one('settings', 'studio').catch(() => null)]);
    const ideas = piecesFrom(rows), list = scheduleDays(ideas, today), n = list.reduce((a, x) => a + x[1].length, 0);
    const stage = i => STAGES[i.stage]?.[0] || OFF_STAGES[i.stage] || i.stage || '';
    return h('div', {}, weeksCard(ideas, today, Math.max(1, parseInt(set?.postsPerWeek, 10) || 4)),
      card(`🗓️ جدول النشر (${n} منشور في الـ45 يوم الجايين)`, n ? h('div', { class: 'pub-sched' }, list.map(([d, l]) => h('div', { class: 'pub-day' + (d === today ? ' today' : '') },
        h('div', { class: 'pub-date' }, h('b', {}, DAYS[new Date(d + 'T12:00:00Z').getUTCDay()]), h('span', { class: 'small muted' }, d === today ? 'النهارده' : `${+d.slice(8)}/${+d.slice(5, 7)}`)),
        h('div', { class: 'pub-items' }, l.map(i => h('div', { class: 'pub-item' }, look(i, { store, brand }, { cls: 'wk-mini' }), h('span', { class: 'chip' }, i.content_type || 'منشور'),
          h('span', { class: 'pub-title' }, String(i.final_idea || i.idea || i.caption || i.id).split('\n')[0].slice(0, 90)),
          i.product ? h('span', { class: 'small muted' }, '🏷️ ' + String(i.product).slice(0, 40)) : null,
          h('span', { class: 'pill', style: i.stage === 'published' ? 'color:#1b7a3d' : i.stage === 'ready' ? 'color:#1b7a3d' : '' }, stage(i))))))))
        : empty('مفيش منشورات ليها تاريخ نشر جاي. التواريخ بتيجي من الخطة الشهرية بعد ما تتبعت.')));
  } catch (e) { return card('🗓️ جدول النشر', h('p', { class: 'small err' }, '⚠️ ' + e.message)); }
}

// الحسابات من كل الطرق في قايمة واحدة: المباشر الأول، وبعده OneUp، والنشر باليد (hand) لما مايكونش فيه غيره. الحساب اللي نشره بقى مباشر مابيظهرش تاني من OneUp، عشان المنشور ماينزلش مرتين.
const same = s => String(s || '').trim().replace(/^@/, '').toLowerCase();
export function mergeAccounts(direct, oneup) {
  return [...direct.filter(a => !a.hand || !oneup.some(x => x.network === a.network)).map(a => ({ ...a, id: 'd:' + a.key, direct: true })),
    ...oneup.filter(a => { const d = direct.filter(x => x.network === a.network && !x.hand); return !d.length || (oneup.filter(x => x.network === a.network).length > 1 && !d.some(x => same(x.name) === same(a.name))); })];
}

const who = a => a.hand ? `مهمة على ${a.name}` : a.name;
const TONE = { published: 'ok', failed: 'err', partial: 'err', check: 'err' };
function directRow(p, act, can) {
  const btn = (label, fn) => { const b = h('button', { type: 'button', class: 'soc-b', onclick: async () => { b.disabled = true; try { await fn(); } catch (e) { uiError(e.message); } b.disabled = false; } }, label); return b; };
  const acts = [];
  if (can && (p.status === 'scheduled' || (p.status === 'waiting' && !p.targets.some(t => t.status === 'published')))) acts.push(btn('إلغاء النشر', async () => { await act('cancel', p.id); undoToast('المنشور اتلغى ومش هينزل', () => act('resume', p.id)); }));
  if (can && ['cancelled', 'draft'].includes(p.status) && !p.mediaGone) acts.push(btn(p.status === 'draft' ? '🗓️ جدوله' : '↩️ رجّعه للجدول', async () => { if (await uiConfirm(`المنشور هينزل فعلًا ${p.when} على ${p.targets.map(t => t.network).join('، ')}.`, { ok: 'جدوله' })) await act('resume', p.id); }));
  if (can && ['failed', 'partial', 'check'].includes(p.status) && !p.mediaGone) acts.push(btn('🔁 حاول تاني', async () => { const l = p.targets.filter(t => ['failed', 'check'].includes(t.status));
    if (await uiConfirm(`ننشره تاني على ${l.map(t => t.network).join('، ')}؟\n${l.some(t => t.status === 'check') ? 'بص على الحساب الأول: لو كان نزل خلاص هيتكرر.' : 'هينزل خلال دقايق. اللي نزل قبل كده مش هيتكرر.'}`, { ok: 'انشر تاني' })) await act('retry', p.id); }));
  return h('li', { class: 'pub-row' },
    h('div', { class: 'pub-top' }, h('b', {}, p.title || p.text.slice(0, 60) || (p.story ? 'ستوري' : 'منشور')), h('span', { class: 'pill ' + (TONE[p.status] || '') }, p.statusAr)),
    h('small', { class: 'muted' }, `${p.when} · ${p.byName || p.by}`),
    h('ul', { class: 'pub-nets' }, p.targets.map(t => h('li', {}, ICON[t.network] || '•', ' ', t.network, ' ', h('small', { class: 'muted' }, who(t)), ': ', t.url ? h('a', { href: t.url, target: '_blank', rel: 'noopener' }, t.statusAr + ' ↗') : t.statusAr,
      t.error && t.status !== 'published' ? h('small', { class: 'err' }, ' ⚠️ ' + t.error) : null, t.warn ? h('small', { class: 'muted' }, ' ' + t.warn) : null))),
    acts.length ? h('div', { class: 'chips' }, acts) : null);
}

export async function render(ctx) {
  const { store, brand } = ctx, [story, days] = await Promise.all([storiesCard(ctx), scheduleCard(ctx)]), sched = h('div', {}, story, days);
  // أي طريق فيهم واقع مايوقفش التاني
  const [one, dir] = await Promise.allSettled(['oneup', 'socialPublish'].map(fn => store.call(fn, { action: 'accounts', brandId: brand.id })));
  if (one.reason && dir.reason) return h('div', {}, sched, card('النشر على السوشيال', h('p', { class: 'small err' }, '⚠️ ' + one.reason.message)));
  const info = { accounts: mergeAccounts(dir.value?.accounts || [], one.value?.accounts || []), canSchedule: !!(one.value || dir.value).canSchedule }, viaOneup = info.accounts.some(a => !a.direct);
  const list = h('div');
  const act = async (action, id) => { await store.call('socialPublish', { action, brandId: brand.id, id }); await loadPosts(); };
  const loadPosts = async () => {
    if (!list.childNodes.length) list.replaceChildren(h('div', { class: 'loading' }, 'بيحمّل…'));
    const [o, d] = await Promise.allSettled(['oneup', 'socialPublish'].map(fn => store.call(fn, { action: 'posts', brandId: brand.id })));
    const rows = [...(d.value?.posts || []).map(p => [p.at, directRow(p, act, d.value.canSchedule)]),
      ...(o.value?.posts || []).map(p => [p.at, h('li', { class: 'pub-row' },
        h('div', { class: 'pub-top' }, h('b', {}, p.title || p.text.slice(0, 60)), h('span', { class: 'pill' }, [...new Set(p.statusAr)].join(' / ') || '—')),
        h('small', { class: 'muted' }, `${p.draft ? 'مسودة · ' : ''}${p.when} · ${p.accounts.join('، ')} · ${p.byName || p.by} · OneUp`),
        p.errors?.length ? h('small', { class: 'err' }, ' ⚠️ ' + p.errors.join(' | ')) : null, o.value.canSchedule && p.canCancel ? cancelUp(p) : null)])].sort((a, b) => String(b[0]).localeCompare(String(a[0]))).map(x => x[1]);
    const bad = o.reason && d.reason ? o.reason : null;
    list.replaceChildren(bad ? h('p', { class: 'small err' }, '⚠️ ' + bad.message) : rows.length ? h('ul', { class: 'list pub-list' }, rows) : empty('لسه مفيش منشورات اتجدولت من هنا.'));
  };
  loadPosts();
  const cancelUp = p => { const b = h('button', { type: 'button', class: 'soc-b', onclick: async () => {
    if (!await uiConfirm(`تلغي المنشور ده؟ هيتشال من OneUp ومش هينزل على ${p.accounts.join('، ')}. لو احتجته تاني هتجدوله من جديد.`, { ok: 'الغي النشر', danger: true })) return;
    b.disabled = true; try { await store.call('oneup', { action: 'cancel', brandId: brand.id, id: p.id }); await loadPosts(); } catch (e) { uiError(e.message); b.disabled = false; } } }, 'إلغاء النشر'); return h('div', { class: 'chips' }, b); };
  const again = h('button', { type: 'button', class: 'soc-b', onclick: async () => { again.disabled = true; await loadPosts(); again.disabled = false; } }, '🔄 حدّث الحالة');
  const log = card('اللي اتجدول من المنصة', h('div', { class: 'chips' }, again), list);

  if (!info.accounts.length) return h('div', {}, sched, card('النشر على السوشيال',
    h('p', {}, 'مفيش حسابات سوشيال متربوطة بالبراند ده لسه.'),
    h('p', { class: 'muted small' }, 'مدير النظام يربطها من إدارة البراند ← السوشيال.')), log);
  if (!info.canSchedule) return h('div', {}, sched, card('النشر على السوشيال', h('p', { class: 'muted small' }, 'الجدولة للمعتمد أو مدير الاستوديو. تقدر تشوف اللي اتجدول تحت.')), log);

  const checks = info.accounts.map(a => ({ a, box: h('input', { type: 'checkbox', checked: true, onchange: () => promoShow() }) }));
  const netHint = h('p', { class: 'muted small' });
  const applyNets = () => {
    const want = defaultNets(brand, kind.value);
    checks.forEach(c => { c.box.checked = !want.length || want.includes(c.a.network); });
    const off = checks.filter(c => !c.box.checked).map(c => c.a.network);
    const v = kind.value === 'video', snapOn = v && checks.some(c => c.a.network === 'سناب');
    igFeedRow.style.display = v ? '' : 'none'; snapRow.style.display = snapOn ? '' : 'none';
    promoShow();
    netHint.textContent = off.length ? `النوع ده بينزل على ${want.join(' و')} بس. عايزه على ${[...new Set(off)].join(' أو ')} كمان؟ علّم عليهم.` : '';
  };
  // تيك توك بيطلب الإفصاح عن المحتوى الترويجي (بيظهر عليه علامة «محتوى ترويجي»)
  const promo = h('input', { type: 'checkbox' }), promoRow = h('label', {}, promo, ' محتوى ترويجي لمنتجاتنا (علامة تيك توك)');
  const promoShow = () => { promoRow.style.display = checks.some(c => c.box.checked && c.a.direct && c.a.net === 'tiktok') ? '' : 'none'; };
  const kind = h('select', { onchange: () => applyNets() }, h('option', { value: 'video' }, '🎬 فيديو / ريل'), h('option', { value: 'image' }, '🖼️ بوست (صورة)'), h('option', { value: 'carousel' }, '🎠 كاروسيل (كذا صورة)'),
    h('option', { value: 'story-image' }, '📱 ستوري صورة'), h('option', { value: 'story-video' }, '📱 ستوري فيديو'), h('option', { value: 'text' }, '📝 نص بس'));
  // الافتراضي من إعداد البراند (modules.content.publishOpts) وإلا القاعدة العامة: ريل إنستجرام من غير شبكة البروفايل، وسناب سبوتلايت + ستوري
  const po = brand.modules?.content?.publishOpts || {};
  const igGrid = h('input', { type: 'checkbox', checked: po.igFeed === true });
  const igFeedRow = h('label', { class: 'chip' }, igGrid, ' ريل إنستجرام يظهر في شبكة البروفايل كمان');
  const snapSel = h('select', {}, [['both', 'سبوتلايت + ستوري'], ['spot', 'سبوتلايت بس'], ['story', 'ستوري بس']].map(([v, l]) => h('option', { value: v, selected: (po.snap || 'both') === v }, l)));
  const snapRow = h('label', { class: 'chip' }, '👻 سناب: ', snapSel);
  const media = h('textarea', { rows: 2, style: 'width:100%;box-sizing:border-box', dir: 'ltr', placeholder: 'لينك الفيديو أو الصور (لينك مباشر أو لينك درايف عام)، كل لينك في سطر' });
  const title = h('input', { type: 'text', maxlength: 100, placeholder: 'العنوان (لازم ليوتيوب)' });
  const text = h('textarea', { rows: 5, style: 'width:100%;box-sizing:border-box', placeholder: 'نص المنشور / الوصف' });
  const first = h('input', { type: 'text', placeholder: 'أول تعليق (اختياري: فيسبوك وإنستجرام ويوتيوب)' });
  // ساعة النشر الافتراضية (قرار مركزي): 8 بالليل بتوقيت الرياض، أقرب مرة جاية. البراند يغيّرها من modules.content.publishOpts.hour
  const prime = () => { const hr = Number(brand.modules?.content?.publishOpts?.hour ?? 20), r = new Date(Date.now() + 3 * 36e5);
    if (r.getUTCHours() >= hr) r.setUTCDate(r.getUTCDate() + 1); return `${r.toISOString().slice(0, 10)}T${pad(hr)}:00`; };
  const at = h('input', { type: 'datetime-local', value: prime() });
  // القطعة اللي المنشور طالع منها: النص والعنوان بيتملوا منها، ونتايجه بترجع لها لوحدها
  const piece = h('select', { onchange: () => { const p = pieces.find(x => x.id === piece.value); if (!p) return; if (!text.value.trim()) text.value = [p.caption, p.hashtags].filter(Boolean).join('\n\n'); if (!title.value.trim()) title.value = String(p.final_idea || p.summary || '').split('\n')[0].slice(0, 100); } }, h('option', { value: '' }, '— من غير قطعة —'));
  let pieces = []; const pieceRow = h('div', { hidden: true });
  remoteDb(store, 'studio', brand, ctx.member?.email).then(R => R.list('rows', R.F.where('s', '==', 'الأفكار'))).then(rows => {
    pieces = piecesFrom(rows).filter(p => ['final_ok', 'ready', 'published'].includes(p.stage) && !p.campaign).map(p => ({ ...p, id: String(p.id) })).sort((a, b) => (a.stage === 'published') - (b.stage === 'published') || String(a.publish_date).localeCompare(String(b.publish_date))).slice(0, 80);
    piece.append(...pieces.map(p => h('option', { value: p.id }, `${String(p.final_idea || p.summary || p.id).split('\n')[0].slice(0, 60)} (${STAGES[p.stage]?.[0] || OFF_STAGES[p.stage]})`))); pieceRow.hidden = !pieces.length;
  }).catch(e => console.warn('publish pieces', e?.message || e));
  const privacy = h('select', {}, h('option', { value: 'public' }, 'عام'), h('option', { value: 'unlisted' }, 'غير مدرج'), h('option', { value: 'private' }, 'خاص'));
  const short = h('input', { type: 'checkbox', checked: true });
  const ai = h('input', { type: 'checkbox' });
  const draft = h('input', { type: 'checkbox', checked: true });
  const msg = h('p', { class: 'small' });
  const field = (label, el) => h('label', { class: 'field', style: 'display:block;margin:8px 0' }, h('div', { class: 'small muted' }, label), el);

  pieceRow.append(field('القطعة من الاستوديو (اختياري)', piece));
  applyNets();
  const go = h('button', { class: 'primary', onclick: async () => {
    const on = checks.filter(c => c.box.checked), names = on.map(c => c.a.hand ? `${c.a.network} (${who(c.a)})` : `${c.a.network} ${c.a.name}`).join('، '), isDraft = draft.checked;
    if (!on.length) { msg.className = 'small err'; msg.textContent = '⚠️ اختار حساب واحد على الأقل.'; return; }
    if (!isDraft && !await uiConfirm(`تجدول المنشور؟ هينزل فعلًا على: ${names}\nالميعاد: ${at.value.replace('T', ' ')}`, { ok: 'جدول النشر' })) return;
    go.disabled = true; msg.className = 'small'; msg.textContent = media.value.trim() ? 'بيجهّز الملفات، ممكن ياخد دقيقة أو أكتر مع الفيديو…' : 'بيجدول…';
    const data = { action: 'schedule', brandId: brand.id, kind: kind.value.replace('story-', '').replace('carousel', 'image'), story: kind.value.startsWith('story-'), igFeed: igGrid.checked, snap: kind.value === 'video' ? snapSel.value : 'story',
      media: media.value.split(/\s+/).filter(Boolean), title: title.value, text: text.value, firstComment: first.value,
      when: at.value, youtubePrivacy: privacy.value, short: short.checked, aiGenerated: ai.checked, draft: isDraft, piece: piece.value };
    const jobs = [[on.filter(c => c.a.direct), l => store.call('socialPublish', { ...data, promo: promo.checked, keys: l.map(c => c.a.key) })],
      [on.filter(c => !c.a.direct), l => store.call('oneup', { ...data, accountIds: l.map(c => c.a.id) })]].filter(([l]) => l.length), good = [], bad = [];
    // اللي نجح بيتشال من الاختيار، فلو حد داس تاني عشان الباقي المنشور مايتكررش
    for (const [l, send] of jobs) try { const r = await send(l); l.forEach(c => { c.box.checked = false; }); good.push(...l.map(c => c.a.network)); bad.push(...(r.errors || [])); } catch (e) { bad.push(`${l.map(c => c.a.network).join('، ')}: ${e.message}`); }
    promoShow();
    msg.className = 'small ' + (bad.length ? 'err' : 'ok');
    msg.textContent = [good.length ? `✅ ${isDraft ? 'اتحفظ مسودة' : 'اتجدول'}: ${good.join('، ')}.` : '', bad.length ? '⚠️ ' + bad.join(' | ') : ''].filter(Boolean).join(' ');
    if (good.length) loadPosts();
    go.disabled = false;
  } }, '🗓️ احفظ المنشور');

  return h('div', {}, sched,
    card('جدولة منشور على السوشيال',
      h('p', { class: 'muted small' }, `المنشور بينزل على حسابات البراند ده بس، والميعاد بتوقيت الرياض. «مسودة» بتتحفظ من غير ما تنزل.${viaOneup ? ' الحساب اللي جنبه OneUp بينزل عن طريق OneUp.' : ''}${info.accounts.some(a => a.hand) ? ' اللي جنبه «مهمة على…» بيوصل لصاحبه مهمة بالملف والنص والميعاد وينشره بنفسه.' : ''}`),
      field('الحسابات', h('div', {}, h('div', { class: 'chips' }, checks.map(({ a, box }) => h('label', { class: 'chip' }, box, ' ', ICON[a.network] || '•', ' ', a.network, ' ', h('small', { class: 'muted' }, who(a) + (a.direct ? '' : ' · OneUp'))))), netHint)),
      pieceRow, field('النوع', kind), h('div', { class: 'chips' }, igFeedRow, snapRow), field('الميديا', media), field('العنوان', title), field('النص', text), field('أول تعليق', first), field('الميعاد', at),
      field('يوتيوب', h('div', { class: 'chips' }, privacy, h('label', {}, short, ' شورت'))),
      h('div', { class: 'chips' }, h('label', {}, ai, ' محتوى معمول بالذكاء الاصطناعي'), promoRow, h('label', {}, draft, ' مسودة بس (مايتنشرش)')),
      h('div', { class: 'chips' }, go), msg),
    log);
}
