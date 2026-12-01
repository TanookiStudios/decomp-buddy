// Tell Me When It's Playable: a bell on Coming Soon games. Kept on this computer only (settings.watch), never sent.
// The same project key for a Coming Soon entry ({ repo: "owner/name", host? }) and a catalog game ({ owner, repo, repoHost }).
export const soonKey = (g) => `${g.host || "github"}:${g.repo}`.toLowerCase();
export const gameKey = (g) => (g.owner ? `${g.repoHost || "github"}:${g.owner}/${g.repo}`.toLowerCase() : null);

// Watched projects that are now in the catalog: [{ key, title, id }], one per project (its first game).
export function newlyPlayable(watch, games) {
  const out = [], seen = new Set();
  for (const g of games) {
    const k = gameKey(g);
    if (k && watch[k] && !seen.has(k)) { seen.add(k); out.push({ key: k, title: watch[k].title || g.title, id: g.id }); }
  }
  return out;
}

// Wishlist reminders (settings.wishlist { [gameId]: { sawStatus, sawPlatforms, sawVersion, sawDone } }): what changed since
// each wished game was last looked at. Becomes playable, gains this computer's platform, or gets a new version.
// Returns [{ id, title, news: [...], seen }] - seen is what to store so the same news never comes twice. An entry
// that never recorded how complete it was (older wishlists) records it quietly the first time.
const PLAYABLE = ["playable", "mostly"];
export function wishlistNews(wishlist, games, { platform = null } = {}) {
  const out = [];
  for (const [id, w] of Object.entries(wishlist || {})) {
    const g = games.find((x) => x.id === id); if (!g) continue;
    const done = g.facts?.completeness || null, plats = g.platforms || [], news = [];
    if (w.sawDone !== undefined && !PLAYABLE.includes(w.sawDone) && PLAYABLE.includes(done)) news.push(done === "playable" ? "is now playable start to finish" : "is now mostly playable");
    if (platform && plats.includes(platform) && !(w.sawPlatforms || []).includes(platform)) news.push(`now has a ${platform} version`);
    if (w.sawVersion && g.version && g.version !== w.sawVersion) news.push(`has a new version (${g.version})`);
    const seen = { ...w, sawStatus: g.status, sawPlatforms: plats, sawVersion: g.version || w.sawVersion, sawDone: done };
    if (news.length || w.sawDone === undefined) out.push({ id, title: g.title, news, seen });
  }
  return out;
}
