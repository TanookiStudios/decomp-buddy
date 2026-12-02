// The Stuck Alarm: a game waiting at the same step (its install steps, the virus scan, a safety hold) for 3 days or
// more. status.json has no times, so the publish run keeps its own note of when each game was first seen at each step
// (since: { "key|stage": ISO date }). A game already waiting the first time this ran counts from when its install
// steps were written (the plan's generatedAt) if it's at the scan, else from that day.
export const STUCK_DAYS = 3;
const MOVING = new Set(["queued", "held", "blocked"]);
export function stuckItems(status, since = {}, plans = {}, now = new Date()) {
  const today = now.toISOString().slice(0, 10), next = {}, items = [];
  for (const g of status?.games || []) {
    if (!MOVING.has(g.outcome)) continue;
    const k = `${g.key}|${g.stage}`, plan = plans[g.key];
    next[k] = since[k] || (g.stage === "scan" && plan?.generatedAt ? plan.generatedAt.slice(0, 10) : today);
    const days = Math.floor((Date.parse(today) - Date.parse(next[k])) / 864e5);
    if (days >= STUCK_DAYS) items.push({ key: g.key, title: g.title || g.repo, stage: (g.steps || []).find((s) => s.id === g.stage)?.label || g.stage, since: next[k], days, why: (g.steps || []).find((s) => s.state === "now")?.note || g.outcome });
  }
  // One entry per game (a collection has a line per game): keep the longest wait.
  const one = new Map(); for (const i of items.sort((a, b) => b.days - a.days)) if (!one.has(i.key)) one.set(i.key, i);
  return { since: next, items: [...one.values()] };
}
