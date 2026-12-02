#!/bin/zsh
# Crash Helper smoke: the third close-right-away in a row says so and offers Go Back To v1, which puts v1 back.
set -eu
cd "$(dirname "$0")/../.."
W=~/.decomp-buddy-smoke/crash; rm -rf $W; T=$W/fx; P=$W/profile; G=$T/lib/Ignition; mkdir -p "$G/Ignition.app/Contents/MacOS" "$G/Versions/v1/Ignition.app/Contents/MacOS" "$T/xfer" $P
echo two > "$G/Ignition.app/Contents/MacOS/x"; echo one > "$G/Versions/v1/Ignition.app/Contents/MacOS/x"; chmod +x "$G/Ignition.app/Contents/MacOS/x" "$G/Versions/v1/Ignition.app/Contents/MacOS/x"
echo '{"tag":"v1","keptAt":"2026-11-20T00:00:00.000Z","files":["Ignition.app"]}' > "$G/Versions/v1/.version.json"
cat > "$G/decomp-buddy.json" <<JSON
{"decompBuddyVersion":1,"setUpAt":"2026-11-01T00:00:00.000Z","target":"macos-arm64","repo":"x/ignition","repoUrl":"https://github.com/x/ignition","release":{"tag":"v2","url":"u","files":["Ignition.app"]},"folder":"Ignition","status":"ready","statusDetail":"","plan":{"game_title":"Ignition","console":"PC","build":{"method":"release","executable":"Ignition.app"},"game_files":[],"notes":[]}}
JSON
V=$(node -p 'require("./package.json").version')
echo "{\"lastVersion\":\"$V\",\"installDir\":\"$T/lib\",\"transferDir\":\"$T/xfer\",\"sawLegal\":true,\"sawWhere\":true,\"countSetups\":false}" > $P/settings.json
cat > $W/script.js <<'JS'
await refresh(); showView("library"); await renderLibrary(); await wait(2500); // the harness sends game:failed at 1.5 s
const el = $("launchFail"), out = { shown: !el.hidden, says: /3 times in a row/.test(el.textContent), button: el.querySelector('[data-lf="goback"]')?.textContent };
el.querySelector('[data-lf="goback"]')?.click();
for (let i = 0; i < 50 && !/again/.test($("libStatus").textContent); i++) await wait(100);
out.status = $("libStatus").textContent;
return { ok: out.shown && out.says && out.button === "Go Back To v1" && /On v1 again/.test(out.status), ...out };
JS
OUT=$(SMOKE_SEND="[\"game:failed\",{\"folder\":\"$G\",\"title\":\"Ignition\",\"code\":1,\"tail\":\"segfault\",\"logPath\":\"$G/x.log\",\"streak\":3,\"goBackTo\":\"v1\"}]" SMOKE_TIMEOUT=60000 scripts/smoke.sh $W/script.js $P 2>&1 || true); print -r -- "$OUT" | grep -v '^\['
print -r -- "$OUT" | grep -q '^ "ok": true' || { echo "FAIL: no passing RESULT"; exit 1; }
[[ "$(cat $G/Ignition.app/Contents/MacOS/x)" == one ]] || { echo "FAIL: the v1 program isn't back"; exit 1; }
echo "PASS"
