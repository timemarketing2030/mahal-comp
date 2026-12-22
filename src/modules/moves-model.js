// حركة الفريق خلال اليوم من سجل الجلسات: مين فتح، مين قفل، وقعد قد إيه. حساب بس من غير واجهة.
// «زيارة» = جلسات الشخص الورا بعض أو اللي فوق بعض (تابين، أو موبايل وكمبيوتر) متلمومة في فتحة واحدة.
const MIN = 60e3, JOIN = 5 * MIN, ONLINE = 3 * MIN, AWAY = 30 * MIN;
const DAY = 864e5, RY = 3 * 36e5; // اليوم بتوقيت الرياض زي باقي المنصة

export const ryDay = t => new Date(t + RY).toISOString().slice(0, 10);
export const dayStart = d => Date.parse(d + 'T00:00:00+03:00');
export const shiftDay = (d, n) => ryDay(dayStart(d) + n * DAY);

// on = فاتح دلوقتي، away = الشاشة مش قدامه بس ممكن يرجع لنفس الجلسة، off = قفل
const stateOf = (s, now) => {
  const idle = now - Date.parse(s.lastSeen);
  return s.end ? 'off' : idle < ONLINE ? 'on' : idle < AWAY ? 'away' : 'off';
};
const RANK = { off: 0, away: 1, on: 2 };

export function visitsOf(sessions, now = Date.now()) {
  const by = new Map(), out = [];
  for (const s of sessions) {
    const e = String(s.email || '').toLowerCase();
    if (!e || !s.start) continue;
    if (!by.has(e)) by.set(e, []);
    by.get(e).push(s);
  }
  for (const [email, list] of by) {
    let v = null;
    for (const s of list.sort((a, b) => a.start.localeCompare(b.start))) {
      const start = Date.parse(s.start), end = Math.max(start, Date.parse(s.lastSeen) || start), state = stateOf(s, now);
      if (!v || start - v.end > JOIN) out.push(v = { email, start, end, activeSec: 0, state, devices: [] });
      v.end = Math.max(v.end, end);
      v.activeSec += +s.activeSec || 0;
      if (RANK[state] > RANK[v.state]) v.state = state;
      if (s.device && !v.devices.includes(s.device)) v.devices.push(s.device);
    }
  }
  return out;
}

// يوم واحد: events بالأحدث، وpeople صف لكل واحد في الفريق (اللي مادخلش visits عنده فاضية)
export function dayMoves(sessions, people, day, now = Date.now()) {
  const from = dayStart(day), to = from + DAY;
  const team = new Map(people.map(p => [p.email.toLowerCase(), { email: p.email, name: p.name || p.email, visits: [], peeks: 0, stay: 0, active: 0, state: 'none' }]));
  for (const v of visitsOf(sessions, now)) {
    const p = team.get(v.email);
    if (!p || v.start >= to || v.end < from) continue;
    // زيارة عدّت نص الليل: بيتحسب منها الجزء اللي جوه اليوم بس
    const start = Math.max(v.start, from), end = Math.min(v.end, to), stay = (end - start) / 1000;
    const x = { ...v, name: p.name, start, end, stay, active: Math.min(v.activeSec, stay), before: v.start < from, after: v.end > to };
    if (x.after) x.state = 'off';
    if (stay < 60 && x.state !== 'on') { p.peeks++; p.peekAt = Math.max(p.peekAt || 0, end); continue; }
    p.visits.push(x); p.stay += stay; p.active += x.active;
  }
  const events = [];
  for (const p of team.values()) {
    p.visits.sort((a, b) => a.start - b.start);
    const last = p.visits.at(-1);
    p.first = p.visits[0]?.start ?? null;
    p.last = last?.end ?? p.peekAt ?? null;
    if (last) p.state = last.state; else if (p.peeks) p.state = 'peek';
    for (const v of p.visits) {
      if (!v.before) events.push({ type: 'open', at: v.start, v });
      if (v.state !== 'on' && !v.after) events.push({ type: v.state === 'away' ? 'away' : 'close', at: v.end, v });
    }
  }
  events.sort((a, b) => b.at - a.at);
  const order = { on: 0, away: 1, off: 2, peek: 3, none: 4 };
  return { events, people: [...team.values()].sort((a, b) => order[a.state] - order[b.state] || (b.last || 0) - (a.last || 0) || a.name.localeCompare(b.name, 'ar')) };
}
