// The Decomp Buddy add-on SDK. An add-on's page loads it with
//   <script src="/__db/sdk.js"></script>
// and then uses window.DecompBuddy. Every call is a question to the app, answered with a Promise.
// The full guide: docs/addons.md (decompbuddy.com/developers/addons).
(() => {
  "use strict";
  let next = 1;
  const waiting = new Map(), handlers = new Map();
  const ask = (method, ...args) => new Promise((resolve, reject) => {
    const call = next++;
    waiting.set(call, { resolve, reject });
    parent.postMessage({ db: 1, call, method, args }, "*");
  });
  window.addEventListener("message", (e) => {
    if (e.source !== parent) return;
    const m = e.data;
    if (!m || m.db !== 1) return;
    if (m.reply) {
      const w = waiting.get(m.reply); if (!w) return;
      waiting.delete(m.reply);
      if (m.error) w.reject(new Error(m.error)); else w.resolve(m.result);
    } else if (m.event) {
      if (m.event === "theme") applyTheme(m.data);
      for (const cb of handlers.get(m.event) || []) { try { cb(m.data); } catch (err) { console.error(err); } }
    }
  });
  // The app's colors as CSS variables, so an add-on can match light and dark: --db-bg, --db-fg, --db-card,
  // --db-line, --db-muted, --db-accent, --db-accentfg.
  function applyTheme(t) {
    for (const [k, v] of Object.entries(t || {})) if (/^[a-z]+$/.test(k) && typeof v === "string") document.documentElement.style.setProperty(`--db-${k}`, v);
    document.documentElement.style.colorScheme = t?.dark ? "dark" : "light";
  }
  // A panel on a game page grows to fit its content (up to 2000 pixels).
  const report = () => ask("ui.setHeight", Math.ceil(document.documentElement.scrollHeight)).catch(() => {});
  window.addEventListener("load", () => { report(); new ResizeObserver(report).observe(document.documentElement); });

  window.DecompBuddy = Object.freeze({
    /** Every game in the catalog: [{ id, slug, title, console, platforms, completeness, features, genres, repo, url }] */
    games: Object.freeze({
      list: () => ask("games.list"),
      /** The game a game-page panel is showing (null on the add-on's own screen). */
      current: () => ask("games.current"),
    }),
    /** Games installed on this computer: [{ id, title, console, minutesPlayed, lastPlayed }] */
    library: Object.freeze({ list: () => ask("library.list") }),
    /** A small box of your own (1 MB in all), kept on this computer. Values are anything JSON can hold. */
    storage: Object.freeze({ get: (key) => ask("storage.get", key), set: (key, value) => ask("storage.set", key, value) }),
    /** The internet, only for the websites your addon.json lists in "hosts". Resolves to { status, headers, body }
     *  (body is text; use JSON.parse for JSON). Redirects come back as 3xx with headers.location. */
    net: Object.freeze({ fetch: (url, { method = "GET", headers = {}, body } = {}) => ask("net.fetch", String(url), { method, headers, body }) }),
    ui: Object.freeze({
      /** Open a game's page in Decomp Buddy. */
      openGame: (id) => ask("ui.openGame", id),
      /** Open an https:// link in the player's browser. */
      openLink: (url) => ask("ui.openLink", String(url)),
      /** A short message at the bottom of the window (140 characters at most). */
      toast: (text) => ask("ui.toast", String(text)),
    }),
    /** Your own list in Browse's List filter: setList({ title, ids }) (game ids from games.list), or setList(null). */
    browse: Object.freeze({ setList: (list) => ask("browse.setList", list) }),
    /** Things that happen: "gamePlayed" { id, title, minutes }, "gameShown" { id } (game-page panels), "theme" { ... } */
    on: (event, cb) => { if (!handlers.has(event)) handlers.set(event, []); handlers.get(event).push(cb); },
    /** Which Decomp Buddy this is: { app, version, place: "screen" | "gamePanel" } */
    info: () => ask("info"),
  });
})();
