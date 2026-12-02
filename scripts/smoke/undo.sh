#!/bin/zsh
# Undo Uninstall smoke: a fake game is uninstalled, Undo brings it back, a second uninstall is left alone and lands
# in a throwaway Trash after the (shortened) minute, and nothing is left in the hidden waiting folder.
set -eu
cd "$(dirname "$0")/../.."
W=~/.decomp-buddy-smoke/undo; rm -rf $W; T=$W/fx; P=$W/profile; mkdir -p "$T/lib/Ignition/Ignition.app/Contents/MacOS" "$T/xfer" $P
head -c 20000 /dev/urandom > "$T/lib/Ignition/Ignition.app/Contents/MacOS/x"; chmod +x "$T/lib/Ignition/Ignition.app/Contents/MacOS/x"
cat > "$T/lib/Ignition/decomp-buddy.json" <<JSON
{"decompBuddyVersion":1,"setUpAt":"2026-11-01T00:00:00.000Z","target":"macos-arm64","repo":"x/ignition","repoUrl":"https://github.com/x/ignition","release":{"tag":"v1","url":"u","files":[]},"folder":"Ignition","status":"ready","statusDetail":"","plan":{"game_title":"Ignition","console":"PC","build":{"method":"release","executable":"Ignition.app"},"game_files":[],"notes":[]}}
JSON
V=$(node -p 'require("./package.json").version')
echo "{\"lastVersion\":\"$V\",\"installDir\":\"$T/lib\",\"transferDir\":\"$T/xfer\",\"sawLegal\":true,\"sawWhere\":true,\"countSetups\":false}" > $P/settings.json
cat > $W/script.js <<'JS'
const out = {}, until = async (f, ms) => { for (let i = 0; i < ms / 100 && !f(); i++) await wait(100); return f(); };
await refresh(); showView("library"); await renderLibrary(); await wait(300);
const g = () => library.find((x) => x.title === "Ignition");
out.before = !!g();
uninstallGame = g(); await doUninstall("delete"); await wait(300);
out.gone = !g(); out.undoShown = !!$("libStatus").querySelector("button");
$("libStatus").querySelector("button").click(); await until(() => /is back/.test($("libStatus").textContent), 5000);
out.back = !!g(); out.backText = $("libStatus").textContent;
uninstallGame = g(); await doUninstall("delete"); await wait(2500);
const r = await window.buddy.gameUndoRemove("nope").catch((e) => e.message); out.lateUndo = String(r).replace(/^.*Error: /, "");
return { ok: out.before && out.gone && out.undoShown && out.back && !g(), ...out };
JS
OUT=$(DECOMP_TRASH_DIR=$W/trash DECOMP_UNDO_MS=1500 SMOKE_TIMEOUT=60000 scripts/smoke.sh $W/script.js $P 2>&1 || true); print -r -- "$OUT" | grep -v '^\['
print -r -- "$OUT" | grep -q '^ "ok": true' || { echo "FAIL: no passing RESULT"; exit 1; }
[[ -d $T/lib/Ignition ]] && { echo "FAIL: the second uninstall didn't remove the folder"; exit 1; }
ls $W/trash | grep -q Ignition || { echo "FAIL: nothing reached the test Trash"; exit 1; }
[[ -e $T/lib/.decomp-buddy-undo ]] && [[ -n "$(ls -A $T/lib/.decomp-buddy-undo)" ]] && { echo "FAIL: something was left in the waiting folder"; exit 1; }
echo "PASS"
