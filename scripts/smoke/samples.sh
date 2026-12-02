#!/bin/zsh
# Sample add-ons smoke: My Backlog, Session Log and Random Pick load from their folders, their screens and panel
# talk to the app, and Session Log's background copy writes a session down.
set -eu
cd "$(dirname "$0")/../.."
W=~/.decomp-buddy-smoke/samples; rm -rf "${W:?}"; mkdir -p $W/profile
V=$(node -p 'require("./package.json").version')
echo "{\"lastVersion\":\"$V\",\"sawLegal\":true,\"sawWhere\":true,\"countSetups\":false,\"seasonAsked\":[\"snowy-2026\"]}" > $W/profile/settings.json
cat > $W/script.js <<JS
await refresh(); await loadCatalog({ refresh: false }); await wait(500);
const calls = []; for (const k of Object.keys(ANSWER)) { const f = ANSWER[k]; ANSWER[k] = (fr, ...a) => { calls.push(fr.addon.id + ":" + fr.place + ":" + k); return f(fr, ...a); }; }
for (const d of ["backlog", "session-log", "random-pick"]) await window.buddy.addonsDevAdd("$PWD/addons/" + d);
await loadAddons(); await wait(2500);
for (const id of ["backlog", "session-log", "random-pick"]) { document.querySelector('[data-addon-nav="' + id + '"]').click(); await wait(1800); }
await showDetail(catalog.games[0]); await wait(2500);
broadcast({ event: "gamePlayed", data: { id: "x", title: "Alpha", minutes: 7 } });
let log = null; for (let i = 0; i < 75 && !log?.length; i++) { await wait(200); log = await window.buddy.addonsStorageGet("session-log", "log"); } // a busy Mac took over 4 s
const u = (p) => [...new Set(calls.filter((c) => c.startsWith(p)))];
return { ok: u("backlog:screen").length > 2 && u("backlog:gamePanel:games.current").length === 1 && u("random-pick:screen").length > 0 && u("session-log:background").length > 0 && log?.[0]?.title === "Alpha",
  backlogScreen: u("backlog:screen"), backlogPanel: u("backlog:gamePanel"), random: u("random-pick:screen"), session: u("session-log"), log };
JS
OUT=$(SMOKE_TIMEOUT=120000 scripts/smoke.sh $W/script.js $W/profile 2>&1 || true); print -r -- "$OUT" | grep -v '^\['
print -r -- "$OUT" | grep -q '^ "ok": true' || { echo "FAIL: no passing RESULT"; exit 1; }
echo "PASS"
