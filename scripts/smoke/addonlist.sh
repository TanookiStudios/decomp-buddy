#!/bin/zsh
# Official Add-On List smoke: a local list with My Backlog (right checksum) and Random Pick (wrong checksum). Backlog
# installs from the list; Random Pick is refused; an older installed Backlog is offered Update To the list's version.
set -eu
cd "$(dirname "$0")/../.."
W=~/.decomp-buddy-smoke/addonlist; rm -rf "${W:?}"; mkdir -p $W/profile $W/www $W/old
(cd addons && zip -qr $W/www/backlog.zip backlog && zip -qr $W/www/random.zip random-pick)
cp -R addons/backlog $W/old/backlog; sed -i '' 's/"version": "1.0.0"/"version": "0.9.0"/' $W/old/backlog/addon.json
SB=$(shasum -a 256 $W/www/backlog.zip | cut -d' ' -f1)
PORT=$((40000 + RANDOM % 20000)); (cd $W/www && python3 -m http.server $PORT --bind 127.0.0.1 >/dev/null 2>&1) & SRV=$!; trap "kill $SRV 2>/dev/null" EXIT; sleep 1
cat > $W/list.json <<JSON
{"addons":[{"id":"backlog","name":"My Backlog","version":"1.0.0","description":"d","author":"Tanooki Studios","hosts":[],"screen":{"title":"My Backlog"},"zipUrl":"http://127.0.0.1:$PORT/backlog.zip","sha256":"$SB"},
 {"id":"random-pick","name":"Random Pick","version":"1.0.0","description":"d","author":"Tanooki Studios","hosts":[],"screen":{"title":"Random Pick"},"zipUrl":"http://127.0.0.1:$PORT/random.zip","sha256":"$(printf '0%.0s' {1..64})"}]}
JSON
V=$(node -p 'require("./package.json").version')
echo "{\"lastVersion\":\"$V\",\"sawLegal\":true,\"sawWhere\":true,\"countSetups\":false,\"seasonAsked\":[\"snowy-2026\"]}" > $W/profile/settings.json
cat > $W/script.js.in <<'JS'
await refresh(); await wait(500); await loadOfficial(); await wait(300);
const out = { listed: [...document.querySelectorAll("#addonsOfficial .addonRow b")].map((b) => b.textContent) };
document.querySelector('#addonsOfficial [data-official="random-pick"]').click(); await wait(2500);
out.randomRefused = $("addonsStatus").textContent; out.askOpenRandom = $("addonAsk").open;
// An older My Backlog (0.9.0, from a folder) is installed first: the list offers Update To 1.0.0 on its row.
const t = await window.buddy.addonsInspect("__OLD__"); await window.buddy.addonsInstall(t.token); await loadAddons(); await loadOfficial(); await wait(300);
out.updateButton = document.querySelector('[data-addon-update="backlog"]')?.textContent;
document.querySelector('[data-addon-update="backlog"]').click(); await wait(2500);
out.askOpen = $("addonAsk").open; out.askName = $("addonAskName").textContent; out.replaces = $("addonAskReplaces").textContent; $("addonAskYes").click(); await wait(1500);
out.installed = (await window.buddy.addonsList()).map((a) => `${a.id} ${a.version} ${a.source}`);
return { ok: out.listed.length === 2 && /isn't the one that was checked/.test(out.randomRefused) && !out.askOpenRandom && out.askOpen && out.updateButton === "Update To 1.0.0" && /replaces version 0.9.0/.test(out.replaces) && out.askName === "My Backlog 1.0.0" && out.installed.includes("backlog 1.0.0 list"), ...out };
JS
sed "s|__OLD__|$W/old/backlog|" $W/script.js.in > $W/script.js
OUT=$(DECOMP_ADDONS_LIST=$W/list.json SMOKE_TIMEOUT=90000 scripts/smoke.sh $W/script.js $W/profile 2>&1 || true); print -r -- "$OUT" | grep -v '^\[' | grep -v "Error occurred\|^    at "
print -r -- "$OUT" | grep -q '^ "ok": true' || { echo "FAIL: no passing RESULT"; exit 1; }
echo "PASS"
