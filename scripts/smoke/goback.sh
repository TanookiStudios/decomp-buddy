#!/bin/zsh
# Go Back A Version smoke: a fake game on v2 with v1 kept; its card offers Go Back To v1, one press puts v1 back.
set -eu
cd "$(dirname "$0")/../.."
W=~/.decomp-buddy-smoke/goback; rm -rf $W; T=$W/fx; P=$W/profile; G=$T/lib/Ignition; mkdir -p "$G/Ignition.app/Contents/MacOS" "$G/Versions/v1/Ignition.app/Contents/MacOS" "$T/xfer" $P
echo two > "$G/Ignition.app/Contents/MacOS/x"; echo one > "$G/Versions/v1/Ignition.app/Contents/MacOS/x"; chmod +x "$G/Ignition.app/Contents/MacOS/x" "$G/Versions/v1/Ignition.app/Contents/MacOS/x"
echo '{"tag":"v1","keptAt":"2026-11-20T00:00:00.000Z","files":["Ignition.app"]}' > "$G/Versions/v1/.version.json"
cat > "$G/decomp-buddy.json" <<JSON
{"decompBuddyVersion":1,"setUpAt":"2026-11-01T00:00:00.000Z","target":"macos-arm64","repo":"x/ignition","repoUrl":"https://github.com/x/ignition","release":{"tag":"v2","url":"u","files":["Ignition.app"]},"folder":"Ignition","status":"ready","statusDetail":"","plan":{"game_title":"Ignition","console":"PC","build":{"method":"release","executable":"Ignition.app"},"game_files":[],"notes":[]}}
JSON
V=$(node -p 'require("./package.json").version')
echo "{\"lastVersion\":\"$V\",\"installDir\":\"$T/lib\",\"transferDir\":\"$T/xfer\",\"sawLegal\":true,\"sawWhere\":true,\"countSetups\":false}" > $P/settings.json
cat > $W/script.js <<'JS'
await refresh(); showView("library"); await renderLibrary(); await wait(300);
const btn = () => document.querySelector('.book [data-lib="goback"]'), out = { offered: btn()?.textContent };
window.confirm = () => true; btn().click();
for (let i = 0; i < 50 && !/again/.test($("libStatus").textContent); i++) await wait(100);
out.status = $("libStatus").textContent; out.after = library.find((x) => x.title === "Ignition")?.tag;
return { ok: out.offered === "Go Back To v1" && out.after === "v1" && /on v1 again/.test(out.status), ...out };
JS
OUT=$(SMOKE_TIMEOUT=60000 scripts/smoke.sh $W/script.js $P 2>&1 || true); print -r -- "$OUT" | grep -v '^\['
print -r -- "$OUT" | grep -q '^ "ok": true' || { echo "FAIL: no passing RESULT"; exit 1; }
[[ "$(cat $G/Ignition.app/Contents/MacOS/x)" == one ]] || { echo "FAIL: the v1 program isn't back"; exit 1; }
echo "PASS"
