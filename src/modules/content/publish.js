// تاب «النشر» في استوديو المحتوى: جدولة منشور على حسابات السوشيال بتاعة البراند المفتوح بس (عن طريق OneUp).
// الحسابات بتتوزع على البراندات من الإدارة ← حسابات السوشيال. المعتمد ومدير الاستوديو بس يجدولوا.
import { h, card, empty } from '../../core/ui.js';
import { uiConfirm } from '../../core/dialog.js';
import { remoteDb } from '../../core/remote.js';
import { STAGES, OFF_STAGES, piecesFrom } from './mine.js';
import { weeksCard } from './score.js';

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
        h('div', { class: 'pub-items' }, l.map(i => h('div', { class: 'pub-item' }, h('span', { class: 'chip' }, i.content_type || 'منشور'),
          h('span', { class: 'pub-title' }, String(i.final_idea || i.idea || i.caption || i.id).split('\n')[0].slice(0, 90)),
          i.product ? h('span', { class: 'small muted' }, '🏷️ ' + String(i.product).slice(0, 40)) : null,
          h('span', { class: 'pill', style: i.stage === 'published' ? 'color:#1b7a3d' : i.stage === 'ready' ? 'color:#1b7a3d' : '' }, stage(i))))))))
        : empty('مفيش منشورات ليها تاريخ نشر جاي. التواريخ بتيجي من الخطة الشهرية بعد ما تتبعت.')));
  } catch (e) { return card('🗓️ جدول النشر', h('p', { class: 'small err' }, '⚠️ ' + e.message)); }
}

export async function render(ctx) {
  const { store, brand } = ctx, sched = await scheduleCard(ctx);
  let info;
  try { info = await store.call('oneup', { action: 'accounts', brandId: brand.id }); }
  catch (e) { return h('div', {}, sched, card('النشر على السوشيال', h('p', { class: 'small err' }, '⚠️ ' + e.message))); }
  const list = h('div');
  const loadPosts = async () => {
    list.replaceChildren(h('div', { class: 'loading' }, 'بيحمّل…'));
    try {
      const { posts } = await store.call('oneup', { action: 'posts', brandId: brand.id });
      list.replaceChildren(posts.length ? h('ul', { class: 'list' }, posts.map(p => h('li', {},
        h('span', {}, h('b', {}, p.title || p.text.slice(0, 60)), ' ',
          h('small', { class: 'muted' }, `${p.draft ? 'مسودة · ' : ''}${p.when} · ${p.accounts.join('، ')} · ${p.byName || p.by}`)),
        ' ', h('span', { class: 'pill' }, [...new Set(p.statusAr)].join(' / ') || '—'),
        p.errors?.length ? h('small', { class: 'err' }, ' ⚠️ ' + p.errors.join(' | ')) : null))) : empty('لسه مفيش منشورات اتجدولت من هنا.'));
    } catch (e) { list.replaceChildren(h('p', { class: 'small err' }, '⚠️ ' + e.message)); }
  };
  loadPosts();
  const log = card('اللي اتجدول من المنصة', h('p', { class: 'muted small' }, 'الحالة بتتحدث من OneUp كل ما تفتح التاب.'), list);

  if (!info.accounts.length) return h('div', {}, sched, card('النشر على السوشيال',
    h('p', {}, 'مفيش حسابات سوشيال متربوطة بالبراند ده لسه.'),
    h('p', { class: 'muted small' }, 'مدير النظام يربطها من الإدارة ← الربط والمفاتيح ← حسابات السوشيال.')), log);
  if (!info.canSchedule) return h('div', {}, sched, card('النشر على السوشيال', h('p', { class: 'muted small' }, 'الجدولة للمعتمد أو مدير الاستوديو. تقدر تشوف اللي اتجدول تحت.')), log);

  const checks = info.accounts.map(a => ({ a, box: h('input', { type: 'checkbox', checked: true }) }));
  const netHint = h('p', { class: 'muted small' });
  const applyNets = () => {
    const want = defaultNets(brand, kind.value);
    checks.forEach(c => { c.box.checked = !want.length || want.includes(c.a.network); });
    const off = checks.filter(c => !c.box.checked).map(c => c.a.network);
    const v = kind.value === 'video', snapOn = v && checks.some(c => c.a.network === 'سناب');
    igFeedRow.style.display = v ? '' : 'none'; snapRow.style.display = snapOn ? '' : 'none';
    netHint.textContent = off.length ? `النوع ده بينزل على ${want.join(' و')} بس. عايزه على ${[...new Set(off)].join(' أو ')} كمان؟ علّم عليهم.` : '';
  };
  const kind = h('select', { onchange: () => applyNets() }, h('option', { value: 'video' }, '🎬 فيديو / ريل'), h('option', { value: 'image' }, '🖼️ بوست (صورة)'), h('option', { value: 'carousel' }, '🎠 كاروسيل (كذا صورة)'),
    h('option', { value: 'story-image' }, '📱 ستوري صورة'), h('option', { value: 'story-video' }, '📱 ستوري فيديو'), h('option', { value: 'text' }, '📝 نص بس'));
  // الافتراضي من إعداد البراند (modules.content.publishOpts) وإلا القاعدة العامة: ريل إنستجرام من غير شبكة البروفايل، وسناب سبوتلايت + ستوري
  const po = brand.modules?.content?.publishOpts || {};
  const igGrid = h('input', { type: 'checkbox', checked: po.igFeed === true });
  const igFeedRow = h('label', { class: 'chip' }, igGrid, ' ريل إنستجرام يظهر في شبكة البروفايل كمان');
  const snapSel = h('select', {}, [['both', 'سبوتلايت + ستوري'], ['spot', 'سبوتلايت بس'], ['story', 'ستوري بس']].map(([v, l]) => h('option', { value: v, selected: (po.snap || 'both') === v }, l)));
  const snapRow = h('label', { class: 'chip' }, '👻 سناب: ', snapSel);
  const media = h('textarea', { rows: 2, dir: 'ltr', placeholder: 'لينك الفيديو أو الصور (لينك مباشر أو لينك درايف عام)، كل لينك في سطر' });
  const title = h('input', { type: 'text', maxlength: 100, placeholder: 'العنوان (لازم ليوتيوب)' });
  const text = h('textarea', { rows: 5, placeholder: 'نص المنشور / الوصف' });
  const first = h('input', { type: 'text', placeholder: 'أول تعليق (اختياري: فيسبوك وإنستجرام ويوتيوب)' });
  // ساعة النشر الافتراضية (قرار مركزي): 8 بالليل بتوقيت الرياض، أقرب مرة جاية. البراند يغيّرها من modules.content.publishOpts.hour
  const prime = () => { const hr = Number(brand.modules?.content?.publishOpts?.hour ?? 20), r = new Date(Date.now() + 3 * 36e5);
    if (r.getUTCHours() >= hr) r.setUTCDate(r.getUTCDate() + 1); return `${r.toISOString().slice(0, 10)}T${pad(hr)}:00`; };
  const at = h('input', { type: 'datetime-local', value: prime() });
  const privacy = h('select', {}, h('option', { value: 'public' }, 'عام'), h('option', { value: 'unlisted' }, 'غير مدرج'), h('option', { value: 'private' }, 'خاص'));
  const short = h('input', { type: 'checkbox', checked: true });
  const ai = h('input', { type: 'checkbox' });
  const draft = h('input', { type: 'checkbox', checked: true });
  const msg = h('p', { class: 'small' });
  const field = (label, el) => h('label', { class: 'field', style: 'display:block;margin:8px 0' }, h('div', { class: 'small muted' }, label), el);

  applyNets();
  const go = h('button', { class: 'primary', onclick: async () => {
    const accountIds = checks.filter(c => c.box.checked).map(c => c.a.id);
    const names = checks.filter(c => c.box.checked).map(c => `${c.a.network} ${c.a.name}`).join('، ');
    if (!draft.checked && !await uiConfirm(`تجدول المنشور؟ هينزل فعلًا على: ${names}\nالميعاد: ${at.value.replace('T', ' ')}`, { ok: 'جدول النشر' })) return;
    go.disabled = true; msg.className = 'small'; msg.textContent = 'بيبعت لـ OneUp…';
    try {
      const r = await store.call('oneup', { action: 'schedule', brandId: brand.id, accountIds, kind: kind.value.replace('story-', '').replace('carousel', 'image'), story: kind.value.startsWith('story-'), igFeed: igGrid.checked, snap: kind.value === 'video' ? snapSel.value : 'story',
        media: media.value.split(/\s+/).filter(Boolean), title: title.value, text: text.value, firstComment: first.value,
        when: at.value, youtubePrivacy: privacy.value, short: short.checked, aiGenerated: ai.checked, draft: draft.checked });
      msg.className = 'small ok';
      msg.textContent = `✅ ${draft.checked ? 'اتحفظ مسودة في OneUp' : 'اتجدول'} (${r.postIds.length} منشور).` + (r.errors?.length ? ' ⚠️ ' + r.errors.join(' | ') : '');
      loadPosts();
    } catch (e) { msg.className = 'small err'; msg.textContent = '⚠️ ' + e.message; }
    go.disabled = false;
  } }, '🗓️ ابعت لـ OneUp');

  return h('div', {}, sched,
    card('جدولة منشور على السوشيال',
      h('p', { class: 'muted small' }, 'المنشور بيروح لـ OneUp على حسابات البراند ده بس. «مسودة» بتتحفظ في OneUp من غير ما تنزل، ومن غيرها بيتنشر في الميعاد. الميعاد بتوقيت حساب OneUp.'),
      field('الحسابات', h('div', {}, h('div', { class: 'chips' }, checks.map(({ a, box }) => h('label', { class: 'chip' }, box, ' ', ICON[a.network] || '•', ' ', a.network, ' ', h('small', { class: 'muted' }, a.name)))), netHint)),
      field('النوع', kind), h('div', { class: 'chips' }, igFeedRow, snapRow), field('الميديا', media), field('العنوان', title), field('النص', text), field('أول تعليق', first), field('الميعاد', at),
      field('يوتيوب', h('div', { class: 'chips' }, privacy, h('label', {}, short, ' شورت'))),
      h('div', { class: 'chips' }, h('label', {}, ai, ' محتوى معمول بالذكاء الاصطناعي'), h('label', {}, draft, ' مسودة بس (مايتنشرش)')),
      h('div', { class: 'chips' }, go), msg),
    log);
}
