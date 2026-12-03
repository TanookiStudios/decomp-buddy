#!/bin/zsh
# Startup logo smoke: on a slow first launch (cold caches after an update) the logo must still get out of the way.
# A copy of the page gets a 3-second script in the middle; 3 seconds after the page has loaded the logo must be gone.
# Before Dec 2026 its fade timer ran before the logo existed, so a slow load left it covering the app for good.
set -eu
cd "$(dirname "$0")/../.."
W=~/.decomp-buddy-smoke/splash; rm -rf "${W:?}"; mkdir -p $W
cp -R renderer $W/r
echo 'const t = Date.now(); while (Date.now() - t < 3000) {}' > $W/slow.js
python3 - $W/r/index.html <<'PY'
import sys; p=sys.argv[1]; s=open(p).read(); a='<script src="more.js"></script>'
assert a in s, "more.js script tag moved: update this smoke"; open(p,"w").write(s.replace(a,'<script src="../slow.js"></script>'+a,1))
PY
cat > $W/main.cjs <<'JS'
const { app, BrowserWindow } = require("electron");
app.whenReady().then(async () => {
  const w = new BrowserWindow({ show: false, width: 1200, height: 800 });
  const done = new Promise((r) => w.webContents.once("did-finish-load", r)); w.loadFile(process.argv[process.argv.length - 1]); await done;
  await new Promise((r) => setTimeout(r, 3000));
  const s = await w.webContents.executeJavaScript(`(() => { const s = document.getElementById("splash"); return s ? getComputedStyle(s).visibility + "/" + getComputedStyle(s).opacity : "removed"; })()`);
  console.log(s === "removed" || s.startsWith("hidden") ? "PASS" : `FAIL: logo still covering (${s})`); app.exit(0);
});
JS
OUT=$(npx electron --user-data-dir=$W/ud $W/main.cjs $W/r/index.html 2>/dev/null || true); echo "$OUT"
[[ "$OUT" == *PASS* ]]
