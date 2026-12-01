// Genre Tags: each game sorted into one or two of a fixed list (scripts/genres.mjs asks a small model, or takes answers
// made elsewhere). Kept in genres.json next to the catalog, keyed by the game (title without its "(port name)" + console),
// so every port of a game and every new port of it reuse one answer. genres-fixed.json holds hand corrections and wins.
export const GENRES = ["Platformer", "Action", "Adventure", "Role-Playing", "Shooter", "Racing", "Fighting", "Sports", "Puzzle", "Strategy", "Simulation", "Horror", "Beat 'Em Up", "Party"];

// "Crash Team Racing (OCTR)" and "Crash Team Racing" on PlayStation are one key (src/lists.js groups ports the same way).
export const genreKey = (title, console) => `${String(title || "").replace(/\s*\(.*\)$/, "").replace(/[^a-z0-9]+/gi, " ").trim().toLowerCase()}|${console || ""}`;

// A model's (or a person's) answer -> up to two names from GENRES, spelled the list's way. Anything else is dropped,
// so "unknown", [] or a made-up genre all become [] (asked, no genre).
const BY_LOWER = new Map(GENRES.map((g) => [g.toLowerCase().replace(/[^a-z]/g, ""), g]));
export function cleanGenres(answer) {
  const out = [];
  for (const a of [].concat(answer || [])) { const g = BY_LOWER.get(String(a).toLowerCase().replace(/[^a-z]/g, "")); if (g && !out.includes(g) && out.length < 2) out.push(g); }
  return out;
}

// A game's genres: the hand correction, else the cached answer, else null (never asked).
export function genresFor(title, console, cache = {}, fixed = {}) {
  const k = genreKey(title, console), v = Object.hasOwn(fixed, k) ? fixed[k] : cache[k];
  return Array.isArray(v) ? cleanGenres(v) : null;
}
