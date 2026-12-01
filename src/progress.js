// How far along a Coming Soon decomp is, from the project's own numbers (scripts/progress.mjs writes it onto waiting.json).
// decomp.dev's public report first (https://decomp.dev/<owner>/<repo>.json, "matched code"), else a progress badge in the
// README. Never estimated: no number from the project means no bar.

const round = (n) => Math.round(Math.min(100, Math.max(0, n)) * 10) / 10;

// The decomp.dev project a README's badge points at ("decomp.dev/zeldaret/tww.svg?..."), which can differ from the repo's own name.
export function decompDevProject(readme) {
  const m = String(readme || "").match(/https?:\/\/decomp\.dev\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)\.svg/i);
  return m ? `${m[1]}/${m[2]}` : null;
}

// decomp.dev's report JSON -> percent of the code matched, or null.
export function decompDevPercent(report) {
  const p = report?.measures?.matched_code_percent;
  return typeof p === "number" && Number.isFinite(p) ? round(p) : null;
}

// A static shields.io badge whose label says progress ("progress-62.5%25-green", "decompiled-40%-blue").
const LABEL = /progress|decomp|match|complete|done|code|functions/i;
export function badgePercent(readme) {
  for (const m of String(readme || "").matchAll(/img\.shields\.io\/badge\/([^)\s"'<>]+)/gi)) {
    let parts; try { parts = decodeURIComponent(m[1].split("?")[0]).split(/(?<!-)-(?!-)/); } catch { continue; }
    if (parts.length < 2 || !LABEL.test(parts[0])) continue;
    const v = parts[1].match(/^(\d{1,3}(?:\.\d+)?)\s*%/);
    if (v && Number(v[1]) <= 100) return round(Number(v[1]));
  }
  return null;
}

// Puts each repo's progress on its waiting.json entry and leaves every other field as it was.
// found: { "owner/repo" (lowercase): { percent, source } }; checked: repos whose README/report were actually read
// (an unreadable one keeps the bar it had rather than losing it to a network blip).
export function applyProgress(doc, found, checked) {
  let set = 0, cleared = 0;
  const games = (doc.games || []).map((g) => {
    const k = String(g.repo || "").toLowerCase(), p = found[k];
    if (p) { set++; return { ...g, progress: { percent: p.percent, source: p.source } }; }
    if (g.progress && checked.has(k)) { cleared++; const { progress, ...rest } = g; return rest; }
    return g;
  });
  return { doc: { ...doc, games }, set, cleared };
}
