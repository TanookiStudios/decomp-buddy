// Search By Feature: "60 fps n64" means Nintendo 64 games with the 60 FPS badge, not titles with "60" and "fps" in them.
// Pulls feature words and console nicknames out of a search and leaves the rest as title words. Used by the app's Browse
// (main process, ipc "search:parse") and, as the same source, by the website's game list (its build inlines it), so
// keep it free of imports: the console table (src/renames.js CONSOLE_NICKNAMES) is passed in.
// Returns { features: ["fps60", ...], console: "Nintendo 64" | "", words: ["mario"] } - words are lowercase, no accents.
const FEATURE_WORDS = {
  "60 fps": "fps60", "60fps": "fps60", "120 fps": "fps60", "120fps": "fps60", fps60: "fps60", "high frame rate": "fps60", "high framerate": "fps60",
  widescreen: "widescreen", "wide screen": "widescreen", ultrawide: "widescreen", "ultra wide": "widescreen",
  hd: "hd", "4k": "hd", "high resolution": "hd", "hi res": "hd",
  "ray tracing": "raytracing", raytracing: "raytracing", rtx: "raytracing",
  mods: "mods", mod: "mods", modding: "mods", "mod support": "mods",
  online: "online", netplay: "online", "online multiplayer": "online",
  "co op": "coop", coop: "coop", "local multiplayer": "coop", multiplayer: "coop", "split screen": "coop", splitscreen: "coop", "couch co op": "coop",
  "light gun": "lightgun", lightgun: "lightgun",
};
export function parseQuery(q, nicknames = {}) {
  const words = String(q || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/&/g, " and ").split(/[^a-z0-9]+/).filter(Boolean);
  const features = [], left = []; let con = "";
  // Longest phrase first at each spot: "playstation 2" before "playstation", "online multiplayer" before "online".
  for (let i = 0; i < words.length;) {
    let hit = 0;
    for (let n = Math.min(3, words.length - i); n >= 1 && !hit; n--) {
      const p = words.slice(i, i + n).join(" ");
      if (FEATURE_WORDS[p]) { if (!features.includes(FEATURE_WORDS[p])) features.push(FEATURE_WORDS[p]); hit = n; }
      else if (!con && Object.hasOwn(nicknames, p)) { con = nicknames[p]; hit = n; }
    }
    if (hit) i += hit; else left.push(words[i++]);
  }
  return { features, console: con, words: left };
}
