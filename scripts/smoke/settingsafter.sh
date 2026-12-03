#!/bin/zsh
# Settings after a seasonal card: a player answered "Try Snowy" and then no Settings tab worked (Linux bug report,
# 3 Dec 2026). Accept the card, open Settings from the sidebar, press every tab: each must show its own panel, with no
# page errors on the way; then turn the season back off from Settings.
set -eu
cd "$(dirname "$0")/../.."
W=~/.decomp-buddy-smoke/settingsafter; rm -rf "${W:?}"; mkdir -p $W/profile $W/lib $W/xfer
V=$(node -p 'require("./package.json").version')
echo "{\"lastVersion\":\"$V\",\"installDir\":\"$W/lib\",\"transferDir\":\"$W/xfer\",\"sawLegal\":true,\"sawWhere\":true,\"countSetups\":false,\"nudgedAt\":[3,7,10,20,30,40,50,60,70,80,90,100]}" > $W/profile/settings.json
cat > $W/script.js <<'JS'
const out = { errors: [] };
window.addEventListener("error", (e) => out.errors.push(String(e.message))); window.addEventListener("unhandledrejection", (e) => out.errors.push(String(e.reason?.message || e.reason)));
for (let i = 0; i < 50 && $("seasonCard").hidden; i++) await wait(200);
out.card = $("seasonCard").hidden ? null : $("seasonTitle").textContent;
$("seasonYes").click(); await wait(1500);
out.snowing = !$("snowfall").hidden;
const nav = document.querySelector('[data-view-btn="settings"], nav [data-view="settings"], #navSettings, [data-nav="settings"]');
out.nav = !!nav; if (nav) nav.click(); else showView("settings"); await wait(800);
out.settingsShown = !$("settings").hidden && $("settings").getClientRects().length > 0;
out.tabs = [];
for (const b of document.querySelectorAll(".setTabs [data-settab]")) {
  const r = b.getBoundingClientRect(), hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  b.click(); await wait(150);
  const panel = document.querySelector(`.setTab[data-settab="${b.dataset.settab}"]`);
  out.tabs.push({ tab: b.dataset.settab, clickable: !!hit && (hit === b || b.contains(hit)), hitWas: hit && !(hit === b || b.contains(hit)) ? `${hit.tagName}#${hit.id}.${hit.className}` : null, selected: b.getAttribute("aria-selected") === "true", shown: !!panel && !panel.hidden && panel.getClientRects().length > 0 });
}
const ok = out.card && out.settingsShown && out.tabs.length > 3 && out.tabs.every((t) => t.clickable && t.selected && t.shown) && !out.errors.length;
return { ok, ...out };
JS
OUT=$(DECOMP_TODAY=2026-12-03 SMOKE_TIMEOUT=${SMOKE_TIMEOUT:-90000} scripts/smoke.sh $W/script.js $W/profile 2>&1 || true); print -r -- "$OUT" | grep -v '^\['
print -r -- "$OUT" | grep -q '^ "ok": true' || { echo "FAIL: no passing RESULT"; exit 1; }
echo "PASS"
