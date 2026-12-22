// السلاسل: حلقات بشخصية ثابتة (تخطيط ← نص ← إنتاج ← مراجعة ← جدولة ← نشر) جوه استوديو المحتوى (parent: 'content').
// التوليد: «انسخ طلب لـ Claude» بياخد قواعد السلسلة والمواضيع اللي فاتت، و«الصق رد Claude» بيحوّل الرد لحلقات على المواعيد الفاضية.
// النشر من أداة النشر بتاعة البراند (مكتوبة في إعدادات السلسلة)، والحلقة بتشيل رقم البوست ولينك النزول.
// الصلاحيات: مشاهد يشوف · كاتب يضيف ويعدّل الحلقات · مدير القسم إعدادات السلسلة والمسح. البيانات في model.js.
import { h, card, empty } from '../../core/ui.js';
import { uiConfirm, uiCopy } from '../../core/dialog.js';
import * as M from './model.js';

const ui = { show: null, tab: 'plan', stage: '', q: '', edit: null, gen: { count: 2, extra: '' } };
const newId = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const fmtAt = at => at ? `${M.DAYS[new Date(at.slice(0, 10) + 'T12:00:00Z').getUTCDay()]} ${at.slice(0, 10)} · ${at.slice(11, 16)}` : '—';

export async function render(ctx) {
  const { store, brand, member, role } = ctx;
  const isMgr = !!(member.isAdmin || member.isOwner || role === 'manager');
  const canEdit = isMgr || role === 'writer';
  const toast = msg => { const t = h('div', { class: 'ff-toast' }, msg); document.body.append(t); setTimeout(() => t.remove(), 3500); };
  const copy = async (text, ok = '📋 اتنسخ') => { try { await navigator.clipboard.writeText(text); toast(ok); } catch { uiCopy('انسخ من هنا:', text); } };

  let shows = [], episodes = [];
  async function load() {
    const [s, e] = await Promise.all([store.mdocs(brand.id, 'series', 'shows'), store.mdocs(brand.id, 'series', 'episodes')]);
    shows = s.filter(x => !x.deleted).sort((a, b) => (a.name || '').localeCompare(b.name || '', 'ar'));
    episodes = e.filter(x => !x.deleted);
  }
  const saveEp = (id, data) => store.setMdoc(brand.id, 'series', 'episodes', id, data);
  const saveShow = (id, data) => store.setMdoc(brand.id, 'series', 'shows', id, data);

  const bar = h('div', { class: 'tabs' });
  const body = h('div', {});
  async function draw(reload = true) {
    body.replaceChildren(h('div', { class: 'muted' }, 'جاري التحميل…'));
    try {
      if (reload) await load();
      const show = shows.find(s => s.id === ui.show) || shows[0] || null;
      ui.show = show?.id || null;
      const tabs = show ? [['plan', '📅 الجدول'], ['eps', '🎬 الحلقات'], ['gen', '🤖 التوليد'], ['set', '⚙️ السلسلة']] : [];
      bar.replaceChildren(...[
        shows.length > 1 ? h('select', { style: 'margin-inline-end:8px', onchange: e => { ui.show = e.target.value; ui.edit = null; draw(false); } },
          shows.map(s => h('option', { value: s.id, selected: s.id === ui.show }, s.name))) : null,
        ...tabs.map(([k, l]) => h('button', { class: k === ui.tab && !ui.edit ? 'on' : '', onclick: () => { ui.tab = k; ui.edit = null; draw(false); } }, l)),
        isMgr ? h('button', { onclick: () => { ui.edit = { kind: 'show', item: { schedule: { days: [], time: '19:30', tz: 'Asia/Riyadh' }, channels: ['youtube'], segments: 3, status: 'active' } }; draw(false); } }, '+ سلسلة') : null].filter(Boolean));
      let view;
      if (ui.edit?.kind === 'show') view = showForm(ui.edit.item);
      else if (!show) view = h('div', { class: 'inf-stack' }, empty('مفيش سلاسل لسه.'), isMgr ? importBox(null) : h('p', { class: 'muted' }, 'مدير القسم بيضيف السلسلة.'));
      else if (ui.edit?.kind === 'ep') view = epForm(show, ui.edit.item);
      else view = ui.tab === 'eps' ? epsTab(show) : ui.tab === 'gen' ? genTab(show) : ui.tab === 'set' ? setTab(show) : planTab(show);
      body.replaceChildren(view);
    } catch (e) { body.replaceChildren(empty('⚠️ ' + e.message)); }
  }
  const openEp = item => { ui.edit = { kind: 'ep', item }; draw(false); window.scrollTo?.(0, 0); };
  const blankEp = (show, publishAt = '') => ({ showId: show.id, no: M.nextNo(show, episodes), stage: 'idea', publishAt, script: [], sources: [], tags: [], channels: [] });

  const epLine = (show, e) => {
    const iss = M.issues(e, show);
    return h('li', { class: 'inf-li', onclick: () => openEp(e) },
      h('b', {}, (e.no ? '#' + e.no + ' ' : '') + (e.title || e.topic || 'من غير عنوان')),
      h('span', { class: 'pill', style: 'margin-inline-start:6px' }, M.STAGE_LABEL[e.stage] || e.stage),
      e.publishAt ? h('small', { class: 'muted' }, ' · ' + fmtAt(e.publishAt)) : null,
      iss.length && M.stageIndex(e.stage) >= M.stageIndex('approved') ? h('small', { style: 'color:#b45309' }, ' · ⚠️ ' + iss.join('، ')) : null);
  };

  // ─────────── الجدول ───────────
  function planTab(show) {
    const now = M.nowIn(show.schedule?.tz);
    const s = M.summary(show, episodes, now);
    const wrap = h('div', { class: 'inf-stack' });
    const kpi = (label, value, sub) => h('div', { class: 'kpi' }, h('small', {}, label), h('b', {}, value), sub ? h('small', { class: 'muted' }, sub) : null);
    wrap.append(h('div', { class: 'kpis' },
      kpi('الحلقات', String(s.total), `${s.published} نزلت`),
      kpi('تحت الشغل', String(s.pipeline), 'قبل الجدولة'),
      kpi('الميعاد الجاي', s.nextSlot ? s.nextSlot.day + ' ' + s.nextSlot.date.slice(5) : '—', s.nextSlot ? (s.nextSlot.episode ? 'عليه حلقة' : '⚠️ فاضي') : 'الجدول مش متحدد'),
      kpi('مواعيد فاضية', String(s.emptySlots), 'من الأربعة الجايين')));
    if (show.status === 'paused') wrap.append(h('p', { class: 'muted' }, '⏸️ السلسلة موقوفة مؤقتًا.'));

    const up = M.slots(show, episodes, { count: 8, now });
    wrap.append(card(`📅 المواعيد الجاية${show.schedule?.days?.length ? ` (${show.schedule.days.map(d => M.DAYS[d]).join(' و')} ${show.schedule.time})` : ''}`,
      up.length ? h('ul', { class: 'list' }, up.map(sl => sl.episode ? epLine(show, sl.episode)
        : h('li', {}, h('b', {}, `${sl.day} ${sl.date}`), h('span', { class: 'muted' }, ' · فاضي '),
            canEdit ? h('button', { class: 'btn small', onclick: () => openEp(blankEp(show, sl.at)) }, '+ حلقة') : null,
            canEdit ? h('button', { class: 'btn small', style: 'margin-inline-start:6px', onclick: () => { ui.tab = 'gen'; draw(false); } }, '🤖 اطلبها من Claude') : null)))
        : h('p', { class: 'muted' }, 'حدد أيام النشر والساعة من ⚙️ السلسلة.')));

    if (s.late.length) wrap.append(card(`⏰ ميعادها فات ولسه مااتجدولتش (${s.late.length})`, h('ul', { class: 'list' }, s.late.map(e => epLine(show, e)))));

    wrap.append(card('المراحل', h('div', { class: 'inf-pipe' }, M.STAGES.filter(([k]) => k !== 'cancelled').map(([k, l]) =>
      h('button', { class: 'inf-stage', onclick: () => { ui.tab = 'eps'; ui.stage = k; draw(false); } }, h('b', {}, s.byStage[k] || 0), h('small', {}, l))))));
    return wrap;
  }

  // ─────────── الحلقات ───────────
  function epsTab(show) {
    const wrap = h('div', { class: 'inf-stack' });
    const listEl = h('ul', { class: 'list' });
    const fill = () => {
      const q = ui.q.trim().toLowerCase();
      const eps = episodes.filter(e => e.showId === show.id && (!ui.stage || e.stage === ui.stage)
        && (!q || [e.title, e.topic, e.fact, e.caption].join(' ').toLowerCase().includes(q)))
        .sort((a, b) => (b.publishAt || '9').localeCompare(a.publishAt || '9') || (Number(b.no) || 0) - (Number(a.no) || 0));
      listEl.replaceChildren(...(eps.length ? eps.map(e => epLine(show, e)) : [h('li', { class: 'muted' }, 'مفيش حلقات بالفلتر ده.')]));
    };
    wrap.append(h('div', { class: 'filters' },
      h('input', { placeholder: 'بحث في العنوان والموضوع…', value: ui.q, oninput: e => { ui.q = e.target.value; fill(); } }),
      h('select', { onchange: e => { ui.stage = e.target.value; fill(); } }, h('option', { value: '' }, 'كل المراحل'), M.STAGES.map(([k, l]) => h('option', { value: k, selected: ui.stage === k }, l))),
      canEdit ? h('button', { class: 'primary', onclick: () => openEp(blankEp(show)) }, '+ حلقة جديدة') : null));
    wrap.append(card(show.name, listEl));
    fill();
    return wrap;
  }

  // ─────────── فورم الحلقة ───────────
  const inp = (v, key, attrs = {}) => h('input', { value: v[key] ?? '', ...attrs, oninput: e => { v[key] = e.target.value; } });
  const area = (v, key, rows = 3, attrs = {}) => h('textarea', { rows, ...attrs, oninput: e => { v[key] = e.target.value; } }, Array.isArray(v[key]) ? v[key].join('\n') : (v[key] ?? ''));
  const fld = (label, el, wide) => h(el.tagName === 'DIV' ? 'div' : 'label', { class: 'inf-f', style: wide ? 'grid-column:1/-1' : null }, h('span', {}, label), el);
  const chanPick = (v, key) => h('div', { class: 'chips' }, Object.entries(M.CHANNELS).map(([k, c]) => h('label', { class: 'chip' },
    h('input', { type: 'checkbox', checked: (v[key] || []).includes(k), onchange: e => { const s = new Set(v[key] || []); e.target.checked ? s.add(k) : s.delete(k); v[key] = [...s]; } }), ' ', c.icon, ' ', c.label)));

  function epForm(show, item) {
    const v = structuredClone(item);
    v.script = (v.script || []).length ? v.script : Array.from({ length: Number(show.segments) || 3 }, () => ({ text: '', shot: '' }));
    v.assets ||= [];
    const msg = h('span', { class: 'small' });
    const segBox = h('div', { class: 'inf-stack' });
    const drawSegs = () => segBox.replaceChildren(...v.script.map((s, i) => h('div', { class: 'card', style: 'padding:10px' },
      h('div', { class: 'chips' }, h('b', {}, `المقطع ${i + 1}`), canEdit ? h('button', { class: 'btn small', onclick: () => { v.script.splice(i, 1); drawSegs(); } }, '✕') : null),
      h('textarea', { rows: 3, placeholder: 'الكلام (بالتشكيل للكلمات الصعبة)', oninput: e => { s.text = e.target.value; } }, s.text || ''),
      h('input', { placeholder: 'اللقطة / المشهد', value: s.shot || '', oninput: e => { s.shot = e.target.value; } }))),
      canEdit ? h('button', { class: 'btn', onclick: () => { v.script.push({ text: '', shot: '' }); drawSegs(); } }, '+ مقطع') : '');
    drawSegs();
    const assetBox = h('div', {});
    const drawAssets = () => assetBox.replaceChildren(h('ul', { class: 'list' }, v.assets.map((a, i) => h('li', {},
      h('input', { placeholder: 'الاسم (مقطع 1، المبخرة…)', value: a.label || '', oninput: e => { a.label = e.target.value; } }),
      h('input', { placeholder: 'https://…', dir: 'ltr', value: a.url || '', oninput: e => { a.url = e.target.value; } }),
      M.safeUrl(a.url) ? h('a', { href: M.safeUrl(a.url), target: '_blank', rel: 'noopener' }, ' فتح ↗') : null,
      canEdit ? h('button', { class: 'btn small', onclick: () => { v.assets.splice(i, 1); drawAssets(); } }, '✕') : null))),
      canEdit ? h('button', { class: 'btn', onclick: () => { v.assets.push({ label: '', url: '' }); drawAssets(); } }, '+ ملف') : '');
    drawAssets();

    const collect = () => {
      const c = M.cleanEpisode(v);
      return { ...c, showId: show.id, no: Number(v.no) || null, stage: v.stage || 'idea', publishAt: (v.publishAt || '').slice(0, 16),
        channels: v.channels || [], assets: (v.assets || []).map(a => ({ label: String(a.label || '').trim(), url: M.safeUrl(a.url) })).filter(a => a.url),
        coverUrl: M.safeUrl(v.coverUrl) || '', videoUrl: M.safeUrl(v.videoUrl) || '', publishedUrl: M.safeUrl(v.publishedUrl) || '',
        publishRef: String(v.publishRef || '').trim(), version: String(v.version || '').trim(), notes: String(v.notes || '').trim(), deleted: false };
    };
    const save = async () => {
      const data = collect();
      if (!data.title && !data.topic) { msg.textContent = '⚠️ اكتب العنوان أو الموضوع.'; return; }
      const iss = M.issues(data, show);
      if (M.stageIndex(data.stage) >= M.stageIndex('ready') && iss.length && !await uiConfirm('تحفظ الحلقة وهي ناقصة؟ ناقصها: ' + iss.join('، '), { ok: 'احفظ كده' })) return;
      const id = v.id || newId('e');
      await saveEp(id, data);
      store.log('series', `${item.id ? 'عدّل' : 'ضاف'} حلقة «${data.title || data.topic}» (${M.STAGE_LABEL[data.stage]})`, { brandId: brand.id });
      toast('✅ اتحفظت'); ui.edit = null; draw();
    };
    const del = async () => {
      if (!await uiConfirm('تمسح الحلقة دي؟', { ok: 'امسح', danger: true })) return;
      await saveEp(v.id, { deleted: true }); store.log('series', `مسح حلقة «${v.title || v.topic}»`, { brandId: brand.id }); ui.edit = null; draw();
    };
    const iss = v.id ? M.issues(v, show) : [];
    const link = (label, u) => M.safeUrl(u) ? h('a', { href: M.safeUrl(u), target: '_blank', rel: 'noopener', class: 'chip' }, label + ' ↗') : null;
    return h('div', { class: 'inf-stack' },
      h('div', { class: 'chips' }, h('button', { class: 'btn', onclick: () => { ui.edit = null; draw(false); } }, '→ رجوع'),
        v.id ? h('button', { class: 'btn', onclick: () => copy(M.publishBrief(collect(), show), '📋 اتنسخت بيانات الجدولة. الصقها لـ Claude في المشروع.') }, '📋 انسخ بيانات الجدولة') : null,
        link('▶️ الفيديو', v.videoUrl), link('🖼️ الغلاف', v.coverUrl), link('🔗 بعد النشر', v.publishedUrl)),
      iss.length ? h('p', { style: 'color:#b45309' }, '⚠️ ناقص: ' + iss.join('، ')) : null,
      card(v.id ? `${v.no ? '#' + v.no + ' ' : ''}${v.title || v.topic || 'حلقة'}` : 'حلقة جديدة',
        h('fieldset', { class: 'inf-grid', disabled: !canEdit },
          fld('رقم الحلقة', inp(v, 'no', { inputmode: 'numeric', dir: 'ltr' })),
          fld('المرحلة', h('select', { onchange: e => { v.stage = e.target.value; } }, M.STAGES.map(([k, l]) => h('option', { value: k, selected: v.stage === k }, l)))),
          fld(`ميعاد النشر (${show.schedule?.tz || 'Asia/Riyadh'})`, h('input', { type: 'datetime-local', value: (v.publishAt || '').slice(0, 16), oninput: e => { v.publishAt = e.target.value; } })),
          fld('النسخة (v3…)', inp(v, 'version', { dir: 'ltr' })),
          fld('العنوان', inp(v, 'title'), true),
          fld('الموضوع', inp(v, 'topic'), true),
          fld('المعلومة الموثقة', area(v, 'fact', 2), true),
          fld('المصادر (سطر لكل مصدر)', area(v, 'sources', 2, { dir: 'auto' }), true))),
      card('📝 النص', h('fieldset', { disabled: !canEdit, style: 'border:0;padding:0;margin:0' }, segBox)),
      card('📣 النشر', h('fieldset', { class: 'inf-grid', disabled: !canEdit },
        fld('الكابشن', area(v, 'caption', 2), true),
        fld('الوصف', area(v, 'description', 5), true),
        fld(`التاجز (بفاصلة؛ الثابتة بتاعة السلسلة بتتضاف لوحدها: ${(show.tags || []).length})`, area(v, 'tags', 2), true),
        fld('القنوات (فاضي = قنوات السلسلة)', chanPick(v, 'channels'), true),
        fld('فكرة الغلاف', inp(v, 'cover'), true),
        fld('لينك الغلاف', inp(v, 'coverUrl', { dir: 'ltr', placeholder: 'https://…' })),
        fld('لينك الفيديو النهائي', inp(v, 'videoUrl', { dir: 'ltr', placeholder: 'https://…' })),
        fld(`رقم البوست${show.publisher ? ' في ' + show.publisher : ''}`, inp(v, 'publishRef', { dir: 'ltr' })),
        fld('لينك الحلقة بعد النزول', inp(v, 'publishedUrl', { dir: 'ltr', placeholder: 'https://…' })))),
      card('📁 ملفات الإنتاج', h('fieldset', { disabled: !canEdit, style: 'border:0;padding:0;margin:0' }, assetBox)),
      card('ملاحظات', h('fieldset', { disabled: !canEdit, style: 'border:0;padding:0;margin:0' }, area(v, 'notes', 3))),
      canEdit ? h('div', { class: 'chips' }, h('button', { class: 'primary', onclick: save }, 'حفظ'), isMgr && v.id ? h('button', { class: 'btn danger', onclick: del }, 'مسح') : null, msg) : null);
  }

  // ─────────── التوليد مع Claude ───────────
  function importBox(show) {
    const ta = h('textarea', { rows: 8, placeholder: 'الصق رد Claude هنا (لازم يكون فيه بلوك ```json)', dir: 'auto' });
    const out = h('div', {});
    const run = async () => {
      let r; try { r = M.parseReply(ta.value); } catch (e) { out.replaceChildren(h('p', { style: 'color:#b91c1c' }, '⚠️ ' + e.message)); return; }
      let target = show;
      if (r.show) {
        if (!isMgr) { out.replaceChildren(h('p', { style: 'color:#b91c1c' }, '⚠️ إعدادات السلسلة لمدير القسم بس.')); return; }
        const same = shows.find(s => s.name === r.show.name);
        const id = same?.id || newId('s');
        await saveShow(id, { ...r.show, deleted: false });
        target = { ...r.show, id };
        ui.show = id;
      }
      if (!target) { out.replaceChildren(h('p', { style: 'color:#b91c1c' }, '⚠️ الرد مافيهوش سلسلة، وده أول استيراد.')); return; }
      const free = M.slots(target, episodes, { count: 12 }).filter(s => !s.episode);
      let no = M.nextNo(target, episodes);
      const eps = M.assignSlots(r.episodes, free);
      for (const e of eps) {
        await saveEp(newId('e'), { stage: 'script', channels: [], assets: [], ...e, no: e.no || no++, showId: target.id, deleted: false });
      }
      store.log('series', `استورد ${eps.length} حلقة من Claude لسلسلة «${target.name}»`, { brandId: brand.id });
      toast(`✅ اتضاف ${eps.length} حلقة${r.show ? ' والسلسلة' : ''}`); ui.tab = 'plan'; draw();
    };
    return card('📥 الصق رد Claude', h('p', { class: 'muted small' }, 'الحلقات بتتحط على المواعيد الفاضية بالترتيب في مرحلة «نص»، وتقدر تعدّلها بعد كده.'),
      ta, h('div', { class: 'chips' }, h('button', { class: 'primary', onclick: run }, 'ضيف الحلقات')), out);
  }

  function genTab(show) {
    const free = M.slots(show, episodes, { count: 12 }).filter(s => !s.episode);
    const pre = h('pre', { style: 'white-space:pre-wrap;max-height:320px;overflow:auto;background:var(--bg);padding:10px;border-radius:8px;font-size:.85em' });
    const refresh = () => { pre.textContent = M.brief(show, episodes, { count: Number(ui.gen.count) || 1, slotsFor: free.slice(0, Number(ui.gen.count) || 1), extra: ui.gen.extra }); };
    refresh();
    return h('div', { class: 'inf-stack' },
      card('🤖 اطلب حلقات من Claude',
        h('p', { class: 'muted small' }, 'انسخ الطلب ده والصقه لـ Claude في المشروع. هو بيكتب النص والمعلومة والوصف، والصور والفيديو المدفوعين مابيتعملوش غير بعد ما يوريك السعر وتوافق.'),
        h('div', { class: 'inf-grid' },
          fld('عدد الحلقات', h('input', { type: 'number', min: 1, max: 12, value: ui.gen.count, oninput: e => { ui.gen.count = e.target.value; refresh(); } })),
          fld('ملاحظات للدفعة دي (موضوع معين، منتج، مناسبة…)', h('input', { value: ui.gen.extra, oninput: e => { ui.gen.extra = e.target.value; refresh(); } }), true)),
        pre, h('div', { class: 'chips' }, h('button', { class: 'primary', onclick: () => copy(pre.textContent, '📋 اتنسخ الطلب. الصقه لـ Claude.') }, '📋 انسخ الطلب'))),
      canEdit ? importBox(show) : null);
  }

  // ─────────── إعدادات السلسلة ───────────
  function setTab(show) {
    return h('div', { class: 'inf-stack' },
      card(show.name,
        h('p', {}, show.schedule?.days?.length ? `بتنزل ${show.schedule.days.map(d => M.DAYS[d]).join(' و')} الساعة ${show.schedule.time} (${show.schedule.tz})` : 'مفيش جدول نشر'),
        h('p', { class: 'muted' }, `القنوات: ${(show.channels || []).map(c => M.CHANNELS[c]?.icon + ' ' + M.CHANNELS[c]?.label).join('، ') || '—'}${show.playlist ? ' · القايمة: ' + show.playlist : ''}${show.publisher ? ' · النشر من ' + show.publisher : ''}`),
        show.character ? h('p', {}, h('b', {}, 'الشخصية: '), show.character) : null,
        M.lines(show.rules).length ? h('ul', { class: 'list' }, M.lines(show.rules).map(r => h('li', {}, r))) : null,
        show.pipeline ? h('details', {}, h('summary', {}, 'خطوات الإنتاج'), h('pre', { style: 'white-space:pre-wrap' }, show.pipeline)) : null,
        isMgr ? h('div', { class: 'chips' }, h('button', { class: 'primary', onclick: () => { ui.edit = { kind: 'show', item: show }; draw(false); } }, 'تعديل'),
          h('button', { class: 'btn', onclick: () => copy(JSON.stringify({ show: Object.fromEntries(Object.entries(show).filter(([k]) => !['id', 'at', 'by'].includes(k))), episodes: episodes.filter(e => e.showId === show.id).map(({ id, at, by, showId, deleted, ...e }) => e) }, null, 1), '📋 اتنسخت السلسلة كلها (JSON)') }, '📋 نسخة JSON')) : null));
  }

  function showForm(item) {
    const v = structuredClone(item); v.schedule ||= { days: [], time: '19:30', tz: 'Asia/Riyadh' };
    const msg = h('span', { class: 'small' });
    const save = async () => {
      const data = M.cleanShow(v);
      if (!data.name) { msg.textContent = '⚠️ اكتب اسم السلسلة.'; return; }
      const id = v.id || newId('s');
      await saveShow(id, { ...data, deleted: false });
      store.log('series', `${v.id ? 'عدّل' : 'ضاف'} سلسلة «${data.name}»`, { brandId: brand.id });
      ui.show = id; ui.edit = null; ui.tab = 'set'; toast('✅ اتحفظت'); draw();
    };
    const del = async () => { if (!await uiConfirm(`تمسح سلسلة «${v.name}»؟ الحلقات بتفضل محفوظة.`, { ok: 'امسح السلسلة', danger: true })) return; await saveShow(v.id, { deleted: true }); ui.show = null; ui.edit = null; draw(); };
    return h('div', { class: 'inf-stack' },
      h('div', { class: 'chips' }, h('button', { class: 'btn', onclick: () => { ui.edit = null; draw(false); } }, '→ رجوع')),
      card(v.id ? 'تعديل السلسلة' : 'سلسلة جديدة', h('div', { class: 'inf-grid' },
        fld('الاسم', inp(v, 'name')),
        fld('الحالة', h('select', { onchange: e => { v.status = e.target.value; } }, [['active', 'شغالة'], ['paused', 'موقوفة مؤقتًا']].map(([k, l]) => h('option', { value: k, selected: v.status === k }, l)))),
        fld('عدد مقاطع النص', inp(v, 'segments', { type: 'number', min: 1, max: 10 })),
        fld('أيام النشر', h('div', { class: 'chips' }, M.DAYS.map((d, i) => h('label', { class: 'chip' }, h('input', { type: 'checkbox', checked: v.schedule.days.includes(i), onchange: e => { const s = new Set(v.schedule.days); e.target.checked ? s.add(i) : s.delete(i); v.schedule.days = [...s].sort(); } }), ' ', d))), true),
        fld('الساعة', h('input', { type: 'time', value: v.schedule.time, oninput: e => { v.schedule.time = e.target.value; } })),
        fld('التوقيت', h('input', { value: v.schedule.tz, dir: 'ltr', oninput: e => { v.schedule.tz = e.target.value; } })),
        fld('القنوات', chanPick(v, 'channels'), true),
        fld('القايمة (Playlist)', inp(v, 'playlist')),
        fld('النشر من (أداة النشر)', inp(v, 'publisher', { placeholder: 'OneUp…' })),
        fld('الشخصية', area(v, 'character', 3), true),
        fld('الأسلوب واللهجة', area(v, 'tone', 2), true),
        fld('شكل الحلقة (المدة، المقاس…)', area(v, 'format', 2), true),
        fld('القواعد الثابتة (سطر لكل قاعدة)', area(v, 'rules', 8), true),
        fld('خطوات الإنتاج', area(v, 'pipeline', 6), true),
        fld('تاجز ثابتة (بفاصلة)', area(v, 'tags', 2), true),
        fld('ذيل الوصف (بيتضاف لكل حلقة)', area(v, 'descFooter', 3), true))),
      h('div', { class: 'chips' }, h('button', { class: 'primary', onclick: save }, 'حفظ'), v.id ? h('button', { class: 'btn danger', onclick: del }, 'مسح السلسلة') : null, msg),
      !v.id ? importBox(null) : null);
  }

  await draw();
  return h('div', { class: 'inf ser' }, bar, body);
}
