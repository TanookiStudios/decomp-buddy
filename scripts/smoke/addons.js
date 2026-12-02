// Run by scripts/smoke/addons.sh. Installs the sample add-on (Play Log) from its folder, loads Wall Test as a
// developer folder, and checks: both show up, their screens and the game-page panel work through the SDK, Wall Test
// can't get out of its walls, a bad add-on is refused with a reason, and switching off / forgetting works.
const ROOT = "__ROOT__", out = {}, calls = [];
await refresh(); await wait(800);
for (const k of Object.keys(ANSWER)) { const f = ANSWER[k]; ANSWER[k] = (fr, ...a) => { calls.push(`${fr.addon.id}:${fr.place}:${k}`); return f(fr, ...a); }; }
const r = await window.buddy.addonsInspect(`${ROOT}/addons/play-log`);
out.asked = `${r.manifest.name} ${r.manifest.version}`;
await window.buddy.addonsInstall(r.token);
try { await window.buddy.addonsInspect(`${ROOT}/scripts/smoke/addon-fixtures/bad-addon`); out.bad = "INSTALLED"; } catch (e) { out.bad = e.message.replace(/^.*Error: /, ""); }
await window.buddy.addonsDevAdd(`${ROOT}/scripts/smoke/addon-fixtures/wall-test`);
await window.buddy.addonsDevAdd(`${ROOT}/scripts/smoke/addon-fixtures/bg-test`);
await loadAddons(); await wait(300);
out.rows = [...document.querySelectorAll("#addonsList .addonRow b")].map((b) => b.textContent);
// Waits for the background add-on to finish (it starts with the app; a busy Mac took over 3.5 s).
for (let i = 0; i < 75 && !out.background; i++) { await wait(200); out.background = await window.buddy.addonsStorageGet("bg-test", "results"); }
for (const el of liveFrames()) if (frameInfo.get(el).place === "background") post(el.contentWindow, { event: "gamePlayed", data: { id: "x", title: "Alpha", minutes: 5 } });
await wait(800); out.heard = await window.buddy.addonsStorageGet("bg-test", "heard");
await loadAddons(); await wait(1500); out.bgStarts = await window.buddy.addonsStorageGet("bg-test", "starts"); // a reload mustn't restart it
out.nav = [...document.querySelectorAll("[data-addon-nav]")].map((b) => b.textContent);
document.querySelector('[data-addon-nav="wall-test"]').click(); await wait(6000);
out.walls = await window.buddy.addonsStorageGet("wall-test", "results");
await wait(2500);
out.becamePlayLog = calls.some((c) => c.startsWith("wall-test:") && /games\.current|library\.list/.test(c));
document.querySelector('[data-addon-nav="play-log"]').click(); await wait(3000);
out.screenAsked = calls.filter((c) => c.startsWith("play-log:screen:")).filter((v, i, a) => a.indexOf(v) === i);
await showDetail(catalog.games[0]); await wait(3500);
const pf = document.querySelector("#detailAddons iframe");
out.panel = pf ? { height: pf.style.height, title: document.querySelector("#detailAddons h3")?.textContent.trim() } : null;
out.panelAsked = calls.filter((c) => c.startsWith("play-log:gamePanel:")).filter((v, i, a) => a.indexOf(v) === i);
document.querySelector('[data-addon-on="play-log"]').click(); await wait(1500);
out.navAfterOff = [...document.querySelectorAll("[data-addon-nav]")].map((b) => b.textContent);
await window.buddy.addonsRemove("wall-test"); await window.buddy.addonsRemove("bg-test"); await loadAddons();
out.rowsAfterForget = [...document.querySelectorAll("#addonsList .addonRow b")].map((b) => b.textContent);
const w = out.walls || {};
const bg = out.background || {};
const ok = out.asked === "Play Log 1.0.0" && /web files/.test(out.bad) && [...out.rows].sort().join() === "Background Test,Play Log,Wall Test" && out.nav.length === 2
  && out.bgStarts === 1 && bg.place === "background" && bg.fileOpen === "blocked" && bg.fileSave === "blocked" && bg.play === "blocked" && bg.install === "blocked" && bg.firstNote === "WENT THROUGH" && bg.secondNote === "blocked" && bg.copy === "WENT THROUGH" && out.heard?.title === "Alpha"
  && w.parentDoc === "blocked" && w.parentBuddy === "blocked" && w.directFetch === "blocked" && w.otherSite === "blocked" && w.namedSite === 200
  && w.reservedKey === "blocked" && w.fileLink === "blocked" && w.place === "screen" && w.games > 1000 && out.becamePlayLog === false
  && out.screenAsked.includes("play-log:screen:library.list") && out.panel && out.panel.height && out.panel.height !== "120px"
  && out.panelAsked.includes("play-log:gamePanel:games.current") && out.navAfterOff.join() === "Wall Test" && out.rowsAfterForget.join() === "Play Log";
return { ok, ...out };
