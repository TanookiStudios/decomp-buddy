// Renamed projects listed twice. GitHub keeps answering to a project's old name after it is renamed or moves to
// another account, so a list that knew the old name and a list that found the new one gave the same project two cards
// (68 of them on 3 Dec 2026, reported by a player). scripts/renames.mjs keeps renamed.json - old name -> current
// name for every listed GitHub project - and the catalog build folds each group onto one card here.

const keyOf = (g) => (g.owner && g.repo && (g.repoHost || "github") === "github" ? `${g.owner}/${g.repo}`.toLowerCase() : null);

// games: the merged catalog (one entry per repository). renamed: { "old/name" (lowercase): "New/Name" }.
// hasPlan(g): whether a published install plan exists under that entry's name - the card that can be installed wins,
// then the current name. Returns the kept games and which ids were folded into which.
export function collapseRenamed(games, renamed = {}, hasPlan = () => false) {
  const now = (k) => String(renamed[k] || k).toLowerCase();
  const groups = new Map();
  for (const g of games) { const k = keyOf(g); if (k) (groups.get(now(k)) || groups.set(now(k), []).get(now(k))).push(g); }
  const drop = new Map(); // dropped game -> survivor
  for (const [cur, list] of groups) {
    if (new Set(list.map(keyOf)).size < 2) continue;
    const rank = (g) => (hasPlan(g) ? 2 : 0) + (keyOf(g) === cur ? 1 : 0);
    const keep = list.slice().sort((a, b) => rank(b) - rank(a))[0];
    for (const g of list) if (keyOf(g) !== keyOf(keep)) drop.set(g, keep);
  }
  for (const [g, keep] of drop) {
    keep.sources = [...new Set([...(keep.sources || []), ...(g.sources || [])])];
    keep.platforms = [...new Set([...(keep.platforms || []), ...(g.platforms || [])])];
  }
  return { games: games.filter((g) => !drop.has(g)), folded: [...drop].map(([g, keep]) => ({ from: g.id, to: keep.id })) };
}

// Page addresses to keep answering: every slug the folded ids (and the survivors) had in the last published catalog
// that the new build doesn't use any more goes onto the survivor's formerSlugs, so the website forwards it there.
export function carrySlugs(out, prevGames, folded) {
  const lc = (s) => String(s || "").toLowerCase(), used = new Set(out.map((g) => g.slug));
  for (const { from, to } of folded) {
    const targets = out.filter((g) => lc(g.id) === lc(to) || lc(g.id).startsWith(`${lc(to)}#`));
    if (!targets.length) continue;
    for (const p of prevGames || []) {
      const id = lc(p.id), base = [from, to].map(lc).find((b) => id === b || id.startsWith(`${b}#`));
      if (!base || !p.slug || used.has(p.slug)) continue;
      const suffix = id.slice(base.length), t = targets.find((g) => lc(g.id) === lc(to) + suffix) || targets[0];
      t.formerSlugs = [...new Set([...(t.formerSlugs || []), p.slug])];
    }
  }
  return out;
}
