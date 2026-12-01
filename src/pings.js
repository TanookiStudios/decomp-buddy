// Instant Listing: a developer's release workflow pings tanookistudios.com/api/decomp-ping (D1 decomp_pings), and
// `scripts/daily.sh ping` (every 10 minutes) runs follow + scan + publish for just those repos. Which ones, here.
// rows: [{ repo: "owner/repo", host, pinged_at (ms) }] still pending; planKeys: plans.json keys ("github:owner/repo").
// Only games already in the catalog run (new projects go through the normal queue); oldest ping first, at most `max`
// a run; a ping older than a day stops being retried (its repo is dropped, i.e. marked done).
export function pickPings(rows, planKeys, { max = 5, now = Date.now(), maxAgeMs = 24 * 3600e3 } = {}) {
  const known = new Set([...planKeys].map((k) => String(k).toLowerCase())), seen = new Set(), run = [], drop = [];
  for (const r of [...(rows || [])].sort((a, b) => Number(a.pinged_at) - Number(b.pinged_at))) {
    const repo = String(r.repo || "").toLowerCase(), key = `${r.host || "github"}:${repo}`;
    if (!/^[a-z0-9._-]+\/[a-z0-9._-]+$/.test(repo) || seen.has(key)) continue;
    seen.add(key);
    if (!known.has(key) || now - Number(r.pinged_at) > maxAgeMs) drop.push(repo);
    else if (run.length < max) run.push(repo);
  }
  return { run, drop };
}
