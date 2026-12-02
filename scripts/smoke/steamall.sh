#!/bin/zsh
# Add All To Steam smoke: two fake games go into a throwaway Steam folder's shortcuts in one press (never the real Steam).
set -eu
cd "$(dirname "$0")/../.."
W=~/.decomp-buddy-smoke/steamall; rm -rf $W; T=$W/fx; P=$W/profile; G=$T/lib/Ignition; mkdir -p "$G/Ignition.app/Contents/MacOS" "$G/Versions/v1/Ignition.app/Contents/MacOS" "$T/xfer" $P
echo two > "$G/Ignition.app/Contents/MacOS/x"; echo one > "$G/Versions/v1/Ignition.app/Contents/MacOS/x"; chmod +x "$G/Ignition.app/Contents/MacOS/x" "$G/Versions/v1/Ignition.app/Contents/MacOS/x"
echo '{"tag":"v1","keptAt":"2026-11-20T00:00:00.000Z","files":["Ignition.app"]}' > "$G/Versions/v1/.version.json"
mkdir -p $W/steam/userdata/12345/config
for N in Ignition Pyramid; do GG=$T/lib/$N; mkdir -p "$GG/$N.app/Contents/MacOS"; echo x > "$GG/$N.app/Contents/MacOS/x"; chmod +x "$GG/$N.app/Contents/MacOS/x"; cat > "$GG/decomp-buddy.json" <<JSON
{"decompBuddyVersion":1,"setUpAt":"2026-11-01T00:00:00.000Z","target":"macos-arm64","repo":"x/$N","repoUrl":"https://github.com/x/$N","release":{"tag":"v2","url":"u","files":["$N.app"]},"folder":"$N","status":"ready","statusDetail":"","plan":{"game_title":"$N","console":"PC","build":{"method":"release","executable":"$N.app"},"game_files":[],"notes":[]}}
JSON
done
cat > /dev/null <<JSON
{"decompBuddyVersion":1,"setUpAt":"2026-11-01T00:00:00.000Z","target":"macos-arm64","repo":"x/ignition","repoUrl":"https://github.com/x/ignition","release":{"tag":"v2","url":"u","files":["Ignition.app"]},"folder":"Ignition","status":"ready","statusDetail":"","plan":{"game_title":"Ignition","console":"PC","build":{"method":"release","executable":"Ignition.app"},"game_files":[],"notes":[]}}
JSON
V=$(node -p 'require("./package.json").version')
echo "{\"lastVersion\":\"$V\",\"installDir\":\"$T/lib\",\"transferDir\":\"$T/xfer\",\"sawLegal\":true,\"sawWhere\":true,\"countSetups\":false}" > $P/settings.json
cat > $W/script.js <<'JS'
await refresh(); showView("library"); await renderLibrary(); await wait(300);
const out = { shown: !$("libSteamAll").hidden };
$("libSteamAll").click();
for (let i = 0; i < 80 && !/Restart Steam/.test($("libStatus").textContent); i++) await wait(100);
out.status = $("libStatus").textContent;
return { ok: out.shown && /2 game\(s\) added to Steam/.test(out.status), ...out };
JS
OUT=$(DECOMP_STEAM_DIR=$W/steam SMOKE_TIMEOUT=60000 scripts/smoke.sh $W/script.js $P 2>&1 || true); print -r -- "$OUT" | grep -v '^\['
print -r -- "$OUT" | grep -q '^ "ok": true' || { echo "FAIL: no passing RESULT"; exit 1; }
V2=$W/steam/userdata/12345/config/shortcuts.vdf; [[ -s $V2 ]] || { echo "FAIL: no shortcuts file"; exit 1; }
for N in Ignition Pyramid; do grep -aq "$N" $V2 || { echo "FAIL: $N isn't in Steam's shortcuts"; exit 1; }; done
echo "PASS"
