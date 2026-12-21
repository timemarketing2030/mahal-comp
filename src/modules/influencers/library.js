// «📚 المكتبة» في البلوجرز: الفيديو الخام (والنهائي) اللي البلوجر بيبعته، بيترفع على درايف البراند
// («<فولدر المحتوى>/البلوجرز/<اسم البلوجر>») بأي حجم (أجزاء ٨ ميجا)، والسجل في brands/<b>/m/influencers/media/<id>.
// الرفع: influencerUploadStart بيفتح جلسة رفع على الدرايف عن طريق الوسيط، والمتصفح بيبعت الأجزاء مباشرة،
// ولو اتمنع بيكمّل عن طريق السيرفر (influencerUploadChunk، أجزاء ٤ ميجا عشان حد الطلب).
import { h, empty } from '../../core/ui.js';

const CH = 8 * 1048576, CH_SERVER = 4 * 1048576;
const b64 = blob => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1] || ''); r.onerror = rej; r.readAsDataURL(blob); });
export const fmtSize = n => !n ? '' : n >= 1073741824 ? (n / 1073741824).toFixed(1) + ' جيجا' : n >= 1048576 ? (n / 1048576).toFixed(1) + ' ميجا' : Math.ceil(n / 1024) + ' ك';
const kindOf = m => /^video\//.test(m || '') ? 'video' : /^image\//.test(m || '') ? 'image' : 'file';
const ICON = { video: '🎬', image: '🖼️', file: '📄' };
const newId = () => 'md' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

// رفع ملف واحد على الدرايف ← { file_id, name, mime, size, url, folderUrl }
export async function uploadFile(store, brandId, personId, file, onp = () => {}) {
  const s = await store.call('influencerUploadStart', { brandId, personId, name: file.name, mime: file.type || 'application/octet-stream', size: file.size, origin: location.origin });
  let off = 0, direct = true, res = null, tries = 0;
  const viaServer = async () => { direct = false; const q = await store.call('influencerUploadChunk', { brandId, url: s.url, total: file.size, query: true }); if (q.done) res = q.file; else off = q.next || 0; };
  while (!res) {
    if (direct) {
      const end = Math.min(off + CH, file.size);
      let r;
      try { r = await fetch(s.url, { method: 'PUT', headers: { 'Content-Range': `bytes ${off}-${end - 1}/${file.size}` }, body: file.slice(off, end) }); } catch { await viaServer(); continue; }
      if (r.status === 200 || r.status === 201) { res = await r.json(); break; }
      if (r.status === 308) { const rg = r.headers.get('Range'); off = rg ? +rg.split('-').pop() + 1 : end; onp(off / file.size); tries = 0; continue; }
      if (++tries > 3) throw new Error(`الرفع وقف (${r.status})`);
      await viaServer(); continue;
    }
    const end = Math.min(off + CH_SERVER, file.size);
    const q = await store.call('influencerUploadChunk', { brandId, url: s.url, offset: off, total: file.size, data: await b64(file.slice(off, end)) });
    if (q.done) { res = q.file; break; }
    off = q.next || end; onp(off / file.size);
  }
  onp(1);
  return { file_id: res.id, name: res.name || file.name, mime: res.mimeType || file.type, size: +res.size || file.size, url: res.webViewLink || `https://drive.google.com/file/d/${res.id}/view`, folderUrl: s.folder?.url || '' };
}

// صندوق رفع (في التاب وفي فورم التعاون). fixed = { personId, collabId, product } لو جاي من تعاون.
export function uploadBox({ store, brand, people, fixed = null, onDone, toast }) {
  const f = { personId: fixed?.personId || '', sub: 'raw', product: fixed?.product || '', note: '' };
  const files = h('input', { type: 'file', multiple: true, accept: 'video/*,image/*' });
  const prog = h('div', { class: 'small muted' });
  const go = h('button', { class: 'primary', onclick: async () => {
    const list = [...(files.files || [])];
    if (!list.length) return toast('اختار ملف الأول');
    if (!f.personId) return toast('اختار البلوجر');
    const p = people.find(x => x.id === f.personId);
    go.disabled = true;
    let done = 0;
    try {
      for (const file of list) {
        const meta = await uploadFile(store, brand.id, f.personId, file, r => { prog.textContent = `بيترفع ${file.name}: ${Math.round(r * 100)}% (${done + 1}/${list.length})`; });
        await store.setMdoc(brand.id, 'influencers', 'media', newId(), { ...meta, kind: kindOf(meta.mime), sub: f.sub, personId: f.personId, personName: p?.name || '', collabId: fixed?.collabId || '', product: f.product || '', note: f.note || '', month: new Date().toISOString().slice(0, 7), uploadedAt: new Date().toISOString() });
        done++;
      }
      prog.textContent = `✅ اترفع ${done} ملف على الدرايف`; files.value = ''; toast(`✅ اترفع ${done} ملف`); onDone?.();
    } catch (e) { prog.textContent = `⚠️ ${e.message}${done ? ` (اترفع ${done} قبلها)` : ''}`; }
    go.disabled = false;
  } }, '⬆️ ارفع على الدرايف');
  const sel = (key, opts) => h('select', { onchange: e => { f[key] = e.target.value; } }, ...Object.entries(opts).map(([k, l]) => h('option', { value: k, selected: f[key] === k }, l)));
  return h('div', { class: 'inf-upload' },
    h('div', { class: 'inf-grid' },
      fixed?.personId ? null : h('label', { class: 'inf-f' }, h('span', {}, 'البلوجر'), sel('personId', { '': '— اختار —', ...Object.fromEntries(people.map(p => [p.id, p.name || p.id])) })),
      h('label', { class: 'inf-f' }, h('span', {}, 'النوع'), sel('sub', { raw: 'خام (زي ما بعته)', final: 'نهائي (بعد المونتاج)' })),
      fixed?.product ? null : h('label', { class: 'inf-f' }, h('span', {}, 'المنتج (اختياري)'), h('input', { value: f.product, oninput: e => { f.product = e.target.value; } })),
      h('label', { class: 'inf-f' }, h('span', {}, 'ملاحظة'), h('input', { oninput: e => { f.note = e.target.value; } }))),
    h('div', { class: 'chips' }, files, go), prog);
}

// كارت ملف في الشبكة
export function mediaCard(it, { personName, onOpenPerson } = {}) {
  const kind = it.kind || kindOf(it.mime);
  const thumb = it.file_id && kind !== 'file'
    ? h('img', { src: `https://drive.google.com/thumbnail?id=${encodeURIComponent(it.file_id)}&sz=w400`, loading: 'lazy', alt: '', onerror: e => e.target.replaceWith(h('span', {}, ICON[kind])) })
    : h('span', {}, ICON[kind]);
  return h('div', { class: 'md-card' }, h('div', { class: 'md-thumb' }, thumb),
    h('b', { class: 'small' }, String(it.name || '').slice(0, 70)),
    h('div', { class: 'chips' }, h('span', { class: 'chip' }, it.sub === 'final' ? 'نهائي' : 'خام'),
      personName ? h('button', { class: 'chip', onclick: onOpenPerson }, '👤 ' + personName) : null),
    h('div', { class: 'small muted' }, [it.product, fmtSize(it.size), it.by, String(it.uploadedAt || '').slice(0, 10)].filter(Boolean).join(' · ')),
    it.note ? h('div', { class: 'small' }, String(it.note)) : null,
    /^https:\/\//.test(String(it.url)) ? h('a', { class: 'btn small', href: String(it.url), target: '_blank', rel: 'noopener' }, '↗ افتح في الدرايف') : null);
}

// تاب المكتبة كله
export function libraryTab({ store, brand, people, media, canEdit, toast, reload, openPerson }) {
  const f = { q: '', person: '', sub: '', month: '' };
  const byId = id => people.find(p => p.id === id);
  const grid = h('div', { class: 'md-grid' }), sum = h('span', { class: 'small muted' });
  const months = [...new Set(media.map(m => m.month).filter(Boolean))].sort().reverse();
  const fill = () => {
    const q = f.q.toLowerCase();
    const list = media.filter(m => (!f.person || m.personId === f.person) && (!f.sub || (m.sub || 'raw') === f.sub) && (!f.month || m.month === f.month)
      && (!q || [m.name, m.personName, m.product, m.note].join(' ').toLowerCase().includes(q)))
      .sort((a, b) => String(b.uploadedAt || '').localeCompare(String(a.uploadedAt || '')));
    grid.replaceChildren(...(list.length ? list.slice(0, 200).map(m => mediaCard(m, { personName: byId(m.personId)?.name || m.personName, onOpenPerson: () => openPerson(m.personId) }))
      : [empty(media.length ? 'مفيش ملفات بالفلتر ده.' : 'المكتبة لسه فاضية. ارفع فيديو البلوجر الخام من فوق أو من فورم التعاون.')]));
    sum.textContent = `${list.length} ملف · ${fmtSize(list.reduce((a, m) => a + (+m.size || 0), 0))}`;
  };
  const sel = (key, opts) => h('select', { onchange: e => { f[key] = e.target.value; fill(); } }, ...Object.entries(opts).map(([k, l]) => h('option', { value: k }, l)));
  const withMedia = people.filter(p => media.some(m => m.personId === p.id));
  fill();
  return h('div', { class: 'inf-stack' },
    canEdit ? h('div', { class: 'card' }, h('h3', {}, '⬆️ ارفع فيديو بلوجر'),
      h('p', { class: 'muted small' }, 'الملف بيروح درايف البراند في فولدر «البلوجرز/<اسم البلوجر>» ويظهر هنا. أي حجم.'),
      uploadBox({ store, brand, people, toast, onDone: reload })) : null,
    h('div', { class: 'filters' },
      h('input', { placeholder: 'دوّر باسم الملف أو المنتج…', oninput: e => { f.q = e.target.value; fill(); } }),
      sel('person', { '': 'كل البلوجرز', ...Object.fromEntries(withMedia.map(p => [p.id, p.name])) }),
      sel('sub', { '': 'خام ونهائي', raw: 'خام', final: 'نهائي' }),
      sel('month', { '': 'كل الشهور', ...Object.fromEntries(months.map(m => [m, m])) }), sum),
    grid);
}
