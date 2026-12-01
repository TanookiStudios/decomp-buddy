// Run by scripts/smoke/lookfun.sh (the day is 15 October 2026).
const out = {};
const root = document.documentElement, cssVar = (v) => getComputedStyle(root).getPropertyValue(v).trim();
await refresh(); await wait(500);
// The one-time Spooky card comes up by itself after a few seconds, without taking the focus.
await wait(4500);
out.cardShown = !$("seasonCard").hidden; out.cardTitle = $("seasonTitle").textContent; out.cardTookFocus = $("seasonCard").contains(document.activeElement);
const accentBefore = cssVar("--accent");
$("seasonYes").click(); await wait(1200);
out.season = root.dataset.season; out.accentSpooky = cssVar("--accent"); out.accentBefore = accentBefore;
const s1 = await window.buddy.getSettings(); out.asked = s1.seasonAsked; out.savedSeason = s1.look.season;
// Asked once: a new start doesn't offer it again (offerSeason is what the start calls).
$("seasonCard").hidden = true; offerSeason(); out.offeredAgain = !$("seasonCard").hidden;
showView("settings"); await wait(300);
out.selectShows = $("lookSeason").value;
$("lookSeason").value = "snowy"; $("lookSeason").dispatchEvent(new Event("change")); await wait(800); out.accentSnowy = cssVar("--accent");
$("lookSeason").value = ""; $("lookSeason").dispatchEvent(new Event("change")); await wait(800); out.seasonOff = root.dataset.season === undefined && cssVar("--accent") === accentBefore;
// Dyslexia-Friendly Font: the bundled file really loads and every word uses it.
$("lookFont").click(); await wait(800);
out.fontAttr = root.dataset.font; out.bodyFont = getComputedStyle(document.body).fontFamily.split(",")[0];
out.buttonFont = getComputedStyle($("lookReset")).fontFamily.split(",")[0];
out.fontLoaded = await document.fonts.load('16px "OpenDyslexic"').then((f) => f.length > 0 && document.fonts.check('16px "OpenDyslexic"'), (e) => `failed: ${e.message}`);
$("lookFont").click(); await wait(800); out.fontOff = root.dataset.font === undefined;
// Mascot Moments: on by default, off with the switch, and never under reduced motion.
out.mascotDefault = $("lookMascot").checked;
out.popped = mascotMoment() && !!document.querySelector(".mascotPop");
showNudge(10, 2); out.nudgeHop = $("nudge").querySelector("img").classList.contains("hop") && $("nudge").querySelector("img").getAttribute("src") === "mascot.png"; closeNudge();
const mm = window.matchMedia; window.matchMedia = (q) => (/reduce/.test(q) ? { matches: true } : mm(q)); out.reducedMotion = mascotMoment(); window.matchMedia = mm;
$("lookMascot").click(); await wait(800); out.switchedOff = mascotMoment(); showNudge(10, 2); out.nudgeNoHop = !$("nudge").querySelector("img").classList.contains("hop"); closeNudge();
$("lookMascot").click(); await wait(500);
// Retro Startup Sound: off to start; the jingle is real sound when rendered (offline, so nothing plays).
out.soundDefault = $("lookStartSound").checked;
const off = new OfflineAudioContext(1, 44100, 44100); retroJingle(off, 1); const buf = await off.startRendering();
out.jinglePeak = Math.round(Math.max(...buf.getChannelData(0).map(Math.abs)) * 1000) / 1000;
await window.buddy.setSettings({ look: { startSound: true } }); out.soundSaved = (await window.buddy.getSettings()).look.startSound;
await window.buddy.setSettings({ look: null });
const ok = out.cardShown && out.cardTitle === "Spooky Season Is Here" && !out.cardTookFocus && out.season === "spooky" && out.accentSpooky.toUpperCase() === "#FF8A1F"
  && out.asked.includes("spooky-2026") && out.savedSeason === "spooky" && !out.offeredAgain && out.selectShows === "spooky" && out.accentSnowy.toUpperCase() === "#8FD3FF" && out.seasonOff
  && out.fontAttr === "dyslexic" && /OpenDyslexic/.test(out.bodyFont) && /OpenDyslexic/.test(out.buttonFont) && out.fontLoaded === true && out.fontOff
  && out.mascotDefault && out.popped && out.nudgeHop && out.reducedMotion === false && out.switchedOff === false && out.nudgeNoHop
  && out.soundDefault === false && out.jinglePeak > 0.05 && out.soundSaved === true;
return { ok, ...out };
