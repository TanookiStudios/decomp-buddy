#!/bin/zsh
# Big Picture extras smoke: search with the on-screen keyboard, a game's trailer full screen (only after X), and button
# hints that name the controller's own buttons. Two fake games; one is a real catalog game with a gameplay video.
set -eu
cd "$(dirname "$0")/../.."
W=~/.decomp-buddy-smoke/couchplus; rm -rf $W; T=$W/fx; P=$W/profile; mkdir -p "$T/xfer" $P
mk() { local N=$1 REPO=$2 TITLE=$3; local G="$T/lib/$N"; mkdir -p "$G/$N.app/Contents/MacOS"; echo x > "$G/$N.app/Contents/MacOS/x"; chmod +x "$G/$N.app/Contents/MacOS/x"
cat > "$G/decomp-buddy.json" <<JSON
{"decompBuddyVersion":1,"setUpAt":"2026-11-01T00:00:00.000Z","target":"macos-arm64","repo":"$REPO","repoUrl":"https://github.com/$REPO","release":{"tag":"v1","url":"u","files":["$N.app"]},"folder":"$N","status":"ready","statusDetail":"","plan":{"game_title":"$TITLE","console":"Xbox 360","build":{"method":"release","executable":"$N.app"},"game_files":[],"notes":[]}}
JSON
}
mk Condemned psxrestore/Condemned2Recomp "Condemned 2: Bloodshot"; mk Pyramid x/pyramid "Pyramid Head Racing"
V=$(node -p 'require("./package.json").version')
echo "{\"lastVersion\":\"$V\",\"installDir\":\"$T/lib\",\"transferDir\":\"$T/xfer\",\"sawLegal\":true,\"sawWhere\":true,\"countSetups\":false}" > $P/settings.json
cat > $W/script.js <<'JS'
await refresh(); await loadCatalog({ refresh: false }); await renderLibrary(); await wait(300);
const out = {}; await openCouch(); await wait(300);
out.hints = $("couchHints").textContent;
couchAction("x"); await wait(100); out.keysOpen = !$("couchKeys").hidden;
for (const k of ["P", "Y"]) keyPress(k); couchAction("start"); await wait(100);
out.searchRow = $("couchRows").querySelector("h2")?.textContent; out.found = [...$("couchRows").querySelectorAll(".ctile .ctitle")].map((x) => x.textContent);
couchAction("b"); await wait(100); out.cleared = !couchQ;
document.querySelector('[data-couch$="|Condemned"]')?.focus(); couchAction("y"); await wait(100);
out.detailHint = $("couchDetail").querySelector(".chint")?.textContent;
out.iframeBefore = !!document.querySelector("#couchVideo iframe");
couchAction("x"); await wait(200);
out.video = document.querySelector("#couchVideo iframe")?.src || "";
couchAction("b"); await wait(100); out.videoClosed = $("couchVideo").hidden && !document.querySelector("#couchVideo iframe");
closeCouch();
// A PlayStation pad: the hints name its shapes.
const realPads = navigator.getGamepads.bind(navigator); navigator.getGamepads = () => [{ id: "Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)", buttons: [], axes: [] }];
couchHints(); out.sonyHints = $("couchHints").textContent; navigator.getGamepads = realPads;
return { ok: /✕ Play/.test(out.sonyHints) && /□ Search/.test(out.sonyHints) && /Options Exit/.test(out.sonyHints) && /A Play/.test(out.hints) && /X Search/.test(out.hints) && out.keysOpen && /Search: “PY” \(1\)/.test(out.searchRow) && out.found.join() === "Pyramid Head Racing" && out.cleared
  && /X Watch Trailer/.test(out.detailHint) && !out.iframeBefore && /youtube-nocookie\.com\/embed\/028_cJIhIjA/.test(out.video) && out.videoClosed, ...out };
JS
OUT=$(SMOKE_NETLOG=$W/net.log SMOKE_TIMEOUT=90000 scripts/smoke.sh $W/script.js $P 2>&1 || true); print -r -- "$OUT" | grep -v '^\['
print -r -- "$OUT" | grep -q '^ "ok": true' || { echo "FAIL: no passing RESULT"; exit 1; }
echo "PASS"
