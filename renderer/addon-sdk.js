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
  // A panel on a game page grows to fit its content (up to 4000 pixels).
  const report = () => ask("ui.setHeight", Math.ceil(document.documentElement.scrollHeight)).catch(() => {});
  window.addEventListener("load", () => { report(); new ResizeObserver(report).observe(document.documentElement); });

  window.DecompBuddy = Object.freeze({
    /** Every game in the catalog: [{ id, slug, title, console, platforms, completeness, features, genres, repo, url }] */
    games: Object.freeze({
      list: () => ask("games.list"),
      /** The game a game-page panel is showing (null on the add-on's own screen). */
      current: () => ask("games.current"),
      /** Open this game's set-up in Decomp Buddy; the player presses Set Up. Only from the screen or panel, while showing. */
      install: (id) => ask("games.install", id),
    }),
    /** Games installed on this computer: [{ id, title, console, minutesPlayed, lastPlayed }] */
    library: Object.freeze({
      list: () => ask("library.list"),
      /** Start an installed game, like pressing Play. Only from the add-on's screen or panel, while it's showing. */
      play: (id) => ask("library.play", id),
    }),
    /** A box of your own (20 MB in all), kept on this computer. Values are anything JSON can hold. */
    storage: Object.freeze({ get: (key) => ask("storage.get", key), set: (key, value) => ask("storage.set", key, value) }),
    /** The internet, only for the websites your addon.json lists in "hosts". Resolves to { status, headers, body }
     *  (body is text; use JSON.parse for JSON). Redirects come back as 3xx with headers.location. */
    net: Object.freeze({ fetch: (url, { method = "GET", headers = {}, body, as = "text" } = {}) => ask("net.fetch", String(url), { method, headers, body, as }) }),
    /** Files the player picks in the system's own window. open({ accept: ["json"], as: "text" | "base64" }) resolves to
     *  { name, size, data, ref } or null if they cancel (200 MB at most). save(name, data, { encoding: "text" | "base64" })
     *  resolves to the saved file's name, or null; with { ref: true } it resolves to { name, ref }. A ref names that file
     *  for setup.attach (this session, this add-on only). Only from the add-on's screen or panel, while it's showing. */
    files: Object.freeze({ open: (opts) => ask("files.open", opts || {}), save: (name, data, opts) => ask("files.save", name, data, opts || {}) }),
    clipboard: Object.freeze({ copy: (text) => ask("clipboard.copy", String(text)) }),
    ui: Object.freeze({
      /** Open a game's page in Decomp Buddy. */
      openGame: (id) => ask("ui.openGame", id),
      /** Open an https:// link in the player's browser. */
      openLink: (url) => ask("ui.openLink", String(url)),
      /** A short message at the bottom of the window (140 characters at most). */
      toast: (text) => ask("ui.toast", String(text)),
      /** A desktop notification (one every 10 seconds at most). */
      notify: (title, body) => ask("ui.notify", String(title), String(body || "")),
      /** A small badge on your sidebar button (up to 4 characters), or "" to clear it. */
      setBadge: (text) => ask("ui.setBadge", String(text ?? "")),
    }),
    /** Game Setup (a setupPanel add-on): current() lists the games being set up and their required-file rows:
     *  [{ id, title, console, rows: [{ row, label, kind, formats, expectedFilename, region, filled, check, summary }] }].
     *  attach(gameId, row, file) offers a file from files.open / files.save (the object, or its ref) for that row: the
     *  player is asked first, then it's checked exactly like Choose…. Resolves to { check, summary }, or null if the player
     *  said no. The "setupChanged" event fires with the same list whenever a row changes. */
    setup: Object.freeze({ current: () => ask("setup.current"), attach: (gameId, row, file) => ask("setup.attach", String(gameId), Number(row), file && typeof file === "object" ? String(file.ref || "") : String(file || "")),
      /** Where to get a Companion File row's file: [{ url, name?, size?, sha256? }] - https (on your hosts) or magnet links.
       *  Decomp Buddy shows its own button on the row, downloads, tries the next source if one fails, and checks the file
       *  like Choose…. An empty list takes the offer back. Resolves { sources, dropped }. */
      offer: (gameId, row, sources) => ask("setup.offer", String(gameId), Number(row), Array.isArray(sources) ? sources.map((s) => (typeof s === "string" ? { url: s } : { url: String(s?.url || ""), name: s?.name ?? null, size: s?.size ?? null, sha256: s?.sha256 ?? null })) : []) }),
    /** Your own list in Browse's List filter: setList({ title, ids }) (game ids from games.list), or setList(null). */
    browse: Object.freeze({ setList: (list) => ask("browse.setList", list) }),
    /** Things that happen: "gamePlayed" { id, title, minutes }, "gameShown" { id } (game-page panels), "theme" { ... } */
    on: (event, cb) => { if (!handlers.has(event)) handlers.set(event, []); handlers.get(event).push(cb); },
    /** Which Decomp Buddy this is: { app, version, place: "screen" | "gamePanel" | "background" } */
    info: () => ask("info"),
  });
})();
