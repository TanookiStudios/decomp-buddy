// Installed Games: how the shelves are sorted, which shelves show, and the play-time line on a card.
// Plain functions with no page access, so test/shelves.test.js can run this file on its own.

const LIB_SORTS = [["recent", "Recently Played"], ["most", "Most Played"], ["name", "Name"]];
const byLastPlayed = (a, b) => (b.lastPlayed || b.setUpAt || "").localeCompare(a.lastPlayed || a.setUpAt || "");
function sortLibrary(list, how) {
  const by = how === "most" ? (a, b) => (b.playMinutes || 0) - (a.playMinutes || 0) || byLastPlayed(a, b)
    : how === "name" ? (a, b) => String(a.title).localeCompare(String(b.title), undefined, { sensitivity: "base", numeric: true }) : byLastPlayed;
  return [...list].sort(by);
}

// shown: the games left after the tag filter and Show Hidden. Shelves in page order; the caller leaves out empty ones.
// A tag in shelfTags (Settings: Show As Shelf) gets its own shelf above All Games while no tag filter is on.
function libraryShelves(shown, { tag = "", shelfTags = [], sort = "recent" } = {}) {
  const here = sortLibrary(shown.filter((g) => !g.onDevice), sort);
  const has = (g, t) => (g.tags || []).some((x) => x.toLowerCase() === t.toLowerCase());
  return [
    { title: "Recently Played", items: shown.filter((g) => g.lastPlayed).sort(byLastPlayed).slice(1, 9) }, // the newest is the Continue Playing card
    ...(tag ? [] : shelfTags.map((t) => ({ title: t, tag: t, items: here.filter((g) => has(g, t)) }))),
    { title: tag ? `Tagged “${tag}”` : "All Games", items: here },
    { title: "On Your Phones And Headsets", items: sortLibrary(shown.filter((g) => g.onDevice), sort) },
  ];
}

// ["12 Hours Played", "Last Played Tuesday"]: either part is left out when there's nothing to say.
function playedLine(g, now = new Date()) {
  const m = Math.round(g.playMinutes || 0), out = [];
  if (m >= 60) { const h = Math.round(m / 60); out.push(h === 1 ? "1 Hour Played" : `${h} Hours Played`); }
  else if (m >= 1) out.push(m === 1 ? "1 Minute Played" : `${m} Minutes Played`);
  if (g.lastPlayed) {
    const d = new Date(g.lastPlayed), day = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
    const ago = Math.round((day(now) - day(d)) / 86400000);
    out.push(ago <= 0 ? "Last Played Today" : ago === 1 ? "Last Played Yesterday"
      : `Last Played ${d.toLocaleDateString(undefined, ago < 7 ? { weekday: "long" } : { month: "short", day: "numeric", ...(d.getFullYear() !== now.getFullYear() ? { year: "numeric" } : {}) })}`);
  }
  return out;
}
