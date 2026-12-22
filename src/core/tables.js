// جداول الموبايل: أي جدول أعرض من الشاشة بيتحوّل لكروت (سطر = كارت، وكل خانة قدامها اسم عمودها)
// بدل السحب بالجنب. عام لكل الأقسام؛ الجدول اللي لازم يفضل جدول ياخد data-wide على الـ <table>.
const MQ = '(max-width: 640px)';
const txt = el => (el.textContent || '').replace(/\s+/g, ' ').trim();

const label = th => [...th.childNodes].map(n => (n.textContent || '').replace(/\s+/g, ' ').trim()).filter(Boolean).join(' ');

// العناوين من thead بصف واحد، أو من أول صف لو كله <th> (جدول من غير thead)
function plain(table) {
  const head = table.tHead;
  let row = null;
  if (head) { if (head.rows.length !== 1) return null; row = head.rows[0]; }
  else { const r = table.rows[0]; if (!r || table.rows.length < 2 || [...r.cells].some(c => c.tagName !== 'TH')) return null; row = r; row.classList.add('tbl-head'); }
  const ths = [...row.cells];
  if (ths.length < 2 || ths.some(c => c.colSpan > 1 || c.rowSpan > 1)) return null;
  return ths.map(label);
}

export function stackTable(table) {
  if (table.dataset.wide != null) return;
  const labels = plain(table);
  if (!labels) return;
  const wrap = table.parentElement;
  if (!table.classList.contains('tbl-stack')) {
    if (!wrap || table.scrollWidth <= wrap.clientWidth + 8) return;
    table.classList.add('tbl-stack');
  }
  const groups = [...table.tBodies, ...(table.tFoot ? [table.tFoot] : [])];
  for (const tb of groups) for (const tr of tb.rows) {
    if (tr.classList.contains('tbl-head')) continue;
    const cells = [...tr.cells];
    if (cells.some(c => c.colSpan > 1)) { tr.classList.add('tbl-full'); continue; }
    cells.forEach((c, i) => {
      const l = labels[i] || '';
      if (c.dataset.l !== l) c.dataset.l = l;
      const blank = !c.children.length && !txt(c);
      if (c.classList.contains('tbl-blank') !== blank) c.classList.toggle('tbl-blank', blank);
    });
  }
}

export function startTables(root = document) {
  if (typeof window === 'undefined' || typeof MutationObserver === 'undefined' || globalThis.__mahalTables) return;
  globalThis.__mahalTables = true;
  const mq = window.matchMedia(MQ);
  let queued = false;
  const run = () => { queued = false; if (!mq.matches) return; root.querySelectorAll('main table, dialog table').forEach(stackTable); };
  const ask = () => { if (queued) return; queued = true; requestAnimationFrame(run); };
  new MutationObserver(ask).observe(document.body, { childList: true, subtree: true });
  mq.addEventListener?.('change', ask);
  window.addEventListener('resize', ask);
  ask();
}
