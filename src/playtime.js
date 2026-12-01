// Play time per day: each game's manifest keeps playByDay { "YYYY-MM-DD": minutes } (the player's own calendar
// days), added to when a game closes or the app quits with it still running. Nothing leaves the computer.
// Wave 4 (yearly recap, stamps, challenges) reads it through playTotals.

export const KEEP_DAYS = 1100; // three years of days played; older ones drop off so the manifest stays small

const pad = (n) => String(n).padStart(2, "0");
export const dayKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

// A session from..to split across the local days it touched, in whole minutes. Returns a new object.
export function addPlay(byDay, from, to, { keep = KEEP_DAYS } = {}) {
  const out = { ...(byDay || {}) };
  let t = new Date(from).getTime(); const end = new Date(to).getTime();
  while (t < end) {
    const d = new Date(t), next = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();
    const mins = Math.round((Math.min(end, next) - t) / 60000);
    if (mins > 0) out[dayKey(d)] = (out[dayKey(d)] || 0) + mins;
    t = next;
  }
  const days = Object.keys(out).sort();
  for (const k of days.slice(0, Math.max(0, days.length - keep))) delete out[k];
  return out;
}

// Totals for one game's playByDay, or several merged: minutes, days played, by year and by month.
export function playTotals(...byDays) {
  const r = { minutes: 0, days: 0, byYear: {}, byMonth: {}, byDay: {} };
  for (const b of byDays) for (const [day, m] of Object.entries(b || {})) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !(m > 0)) continue;
    r.byDay[day] = (r.byDay[day] || 0) + m;
    r.byYear[day.slice(0, 4)] = (r.byYear[day.slice(0, 4)] || 0) + m;
    r.byMonth[day.slice(0, 7)] = (r.byMonth[day.slice(0, 7)] || 0) + m;
    r.minutes += m;
  }
  r.days = Object.keys(r.byDay).length;
  return r;
}
