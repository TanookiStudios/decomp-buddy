// The Rejected list on the admin page (tanookistudios.com/admin/decomp-buddy?show=rejected, Maddie 30 Nov 2026):
// every project turned away (waiting.json hidden[]), with what it plays on, its original console and why.
// rejects.json is written next to the catalog by every catalog build, so each new rejection shows up there by itself.

// What a turned-away project looked like when it was decided, kept on its waiting.json hidden entry. Only the facts
// that are known go in (waiting.json is downloaded by the app, so empty fields stay out).
//   c: the sorter's job context (src/sources/finds.js enrich: platforms from release file names, releases[].files)
export function hiddenFacts(c, { console: con, at } = {}) {
  const platforms = (c?.platforms || []).filter(Boolean);
  const hasDownload = (c?.releases || []).some((r) => r.files?.length) || platforms.length > 0;
  return {
    ...(con && con !== "Unknown" ? { console: con } : {}),
    ...(platforms.length ? { platforms } : {}),
    ...(hasDownload ? { hasDownload: true } : {}),
    ...(at ? { decidedAt: String(at).slice(0, 10) } : {}),
  };
}

// One row per turned-away project. Skipped: Maddie's own Remove (the "Removed By You" list has those), repos that no
// longer exist (follow.mjs stamps "gone"), catalog-id entries with no repository to approve, and names cut short
// with "..." by an old import (84 on 30 Nov 2026, none with a download): no such repo, and the admin page refuses the key.
// Order: a project with a download first (the likeliest mistake), then newest decision first; entries added later in
// waiting.json count as newer when the date is missing or the same.
export function rejectsList(hidden = []) {
  const rows = hidden.map((g, i) => ({ g, i }))
    .filter(({ g }) => g.repo && !g.repo.includes("..") && !g.gone && !/^removed by maddie/i.test(g.reason || ""))
    .map(({ g, i }) => ({ i, row: {
      key: `${g.host || "github"}:${g.repo}`.toLowerCase(), repo: g.repo, host: g.host || "github", title: g.title || g.repo,
      originalConsole: g.console || null, playsOn: g.platforms || [], reason: g.reason || "", decidedAt: g.decidedAt || null,
      hasDownload: !!(g.hasDownload || g.platforms?.length) } }));
  rows.sort((a, b) => (b.row.hasDownload - a.row.hasDownload) || String(b.row.decidedAt || "").localeCompare(String(a.row.decidedAt || "")) || b.i - a.i);
  return { updatedAt: new Date().toISOString(), count: rows.length, rejects: rows.map((r) => r.row) };
}
