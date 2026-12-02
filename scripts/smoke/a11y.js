// Every button, input, select and textarea on every screen (and in the new panels) has a name a
// screen reader can read, every control can be reached with Tab, no picture has a generic or missing alt text, and
// every dialog has a name, keeps Tab inside, closes on Escape and gives the focus back. Prints what fails; ok only
// when nothing does. Run by scripts/smoke/a11y.sh (two fake games in a throwaway profile).
const nameOf = (el) => (el.getAttribute("aria-label") || el.getAttribute("aria-labelledby") && document.getElementById(el.getAttribute("aria-labelledby"))?.textContent || (el.id && document.querySelector(`label[for="${CSS.escape(el.id)}"]`)?.textContent) || el.closest("label")?.textContent || (el.tagName === "BUTTON" || el.tagName === "A" ? el.textContent : "") || el.getAttribute("title") || el.getAttribute("placeholder") || "").trim();
const desc = (el) => `<${el.tagName.toLowerCase()} id="${el.id}" class="${el.className}" ${Object.keys(el.dataset).map((k) => `data-${k}`).join(" ")}>${el.tagName === "IMG" ? ` alt="${el.getAttribute("alt")}" src="${String(el.getAttribute("src")).slice(0, 60)}"` : ""}${el.tagName === "A" ? ` ${el.outerHTML.slice(0, 160)} tabIndex=${el.tabIndex} in ${el.parentElement?.closest("[id]")?.id}` : ""}`;
// On screen to a person: laid out, not hidden or inert, and not tucked inside a closed <details> (Chromium keeps a
// layout box for those, but they can't be reached until it's opened, which is right).
const shown = (el) => el.getClientRects().length && !el.closest("[hidden],[inert]") && el.checkVisibility({ visibilityProperty: true });
const bad = new Set(), unreachable = new Set(), badAlt = new Set(), dialogs = [];
const CONTROLS = 'button, input:not([type=hidden]), select, textarea, a[href], summary, [role="button"], [role="link"], [role="checkbox"], [role="switch"], [role="tab"]';
// Tab reaches a control when it takes focus and isn't taken out of the Tab order (Chromium's own rule for Tab).
const reachable = (el) => { if (el.disabled || el.closest("fieldset[disabled]")) return true; if (el.tabIndex < 0) return false; el.focus({ preventScroll: true }); return document.activeElement === el; };
// Alt text that tells a screen reader nothing: "image", "Screenshot", "icon 2", a file name.
const GENERIC_ALT = /^(image|img|picture|photo|screenshot|screen shot|icon|logo|graphic|banner|thumbnail|cover|art|artwork)s?(\s*\d+)?$|\.(png|jpe?g|gif|webp|svg|ico)$/i;
const sweep = (where) => {
  for (const el of document.querySelectorAll("button, input:not([type=hidden]), select, textarea")) { if (el.closest("[hidden]") && !el.closest("#couch")) continue; if (!nameOf(el)) bad.add(`${where}: ${desc(el)}`); }
  for (const el of document.querySelectorAll(CONTROLS)) if (shown(el) && !reachable(el)) unreachable.add(`${where}: ${desc(el)}`);
  for (const el of document.querySelectorAll("img")) if (shown(el) && (!el.hasAttribute("alt") || GENERIC_ALT.test(el.getAttribute("alt").trim()))) badAlt.add(`${where}: ${desc(el)}`);
};
const steps = [];
const within = (p, ms, what) => { let t; return Promise.race([p, new Promise((r) => (t = setTimeout(() => { steps.push(`${what}: still waiting after ${ms} ms (network)`); r(); }, ms)))]).finally(() => clearTimeout(t)); };
const key = (k, shift = false) => (document.activeElement || document.body).dispatchEvent(new KeyboardEvent("keydown", { key: k, shiftKey: shift, bubbles: true, cancelable: true }));
// One dialog: open it from `opener`, then name, focus inside, Tab wraps both ways, Escape closes it, focus comes back.
async function dialog(id, open, { opener = null, grabs = true } = {}) {
  const el = $(id); opener?.focus();
  await within(Promise.resolve(open()), 8000, id); await wait(500);
  const label = el.getAttribute("aria-label") || (el.getAttribute("aria-labelledby") || "").split(" ").map((x) => $(x)?.textContent || "").join(" ").trim();
  const r = { id, open: !el.hidden, role: el.getAttribute("role") || el.tagName.toLowerCase(), name: label, focusIn: el.contains(document.activeElement) };
  if (!grabs && !r.focusIn) { el.focus(); r.focusIn = "not taken (came up by itself)"; }
  const f = [...el.querySelectorAll(FOCUSABLE)].filter(shown);
  if (f.length) { f.at(-1).focus(); key("Tab"); r.tabWraps = document.activeElement === f[0]; f[0].focus(); key("Tab", true); r.shiftTabWraps = document.activeElement === f.at(-1); }
  key("Escape"); await wait(400);
  r.escCloses = el.hidden || el.getClientRects().length === 0;
  r.focusBack = !opener || document.activeElement === opener;
  r.ok = r.open && r.role === "dialog" && !!r.name && !!r.focusIn && r.tabWraps !== false && r.shiftTabWraps !== false && r.escCloses && r.focusBack;
  dialogs.push(r);
}
await refresh();
for (const v of ["browse", "new", "foryou", "library", "setup", "settings", "addons"]) { showView(v); await wait(v === "browse" ? 2500 : 700); sweep(v); steps.push(v); }
// Every Settings tab, not just the one that happens to be open.
for (const b of document.querySelectorAll(".setTabs [data-settab]")) { settingsTab(b.dataset.settab); await wait(300); sweep(`settings: ${b.textContent}`); steps.push(`settings: ${b.textContent}`); }
settingsTab("games");
// Wave 1: the Free Up Space list, and Where Should This Go? on the simple Set Up screen (shown with 2+ game folders).
showView("settings"); $("cleanFind").click(); await wait(1500); sweep("free up space"); steps.push("free up space");
showView("setup"); setSimple(true); await wait(300); sweep("setup (simple)"); setSimple(false);
// Wave 4: Milestones (challenges, stamps, the year card).
showView("milestones"); await renderMilestones(); await wait(300); sweep("milestones"); steps.push("milestones");
showView("library"); await wait(800);
if (library[0]) { await within(openMore(library[0]), 8000, "more"); await wait(800); sweep("more"); await within(openMods(library[0]), 8000, "mods"); await wait(500); sweep("mods"); steps.push("panels"); }
$("libPack").click(); await wait(300); sweep("pack");
const g = catalog.games[0]; if (g) { await within(showDetail(g), 8000, "detail"); await wait(1500); sweep("detail"); steps.push("detail"); }
// Wave 2: the screenshot viewer, open (the page's video, Scan Report and ports table are part of "detail").
if (g) { showShots(g, ["data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="]); openShot(0); sweep("screenshot viewer"); closeShot(); steps.push("screenshot viewer"); }
$("moreFilters").hidden = false; sweep("more filters"); $("moreFilters").hidden = true;
showView("library"); $("libCouch").click(); await wait(500); sweep("couch"); closeCouch();

// The dialogs, each opened the way the app opens it (the Build panel without starting a build).
showView("library"); await wait(800);
for (const p of ["gamePanel", "modsPanel", "savesPanel", "txPanel", "buildPanel"]) $(p).hidden = true;
const lib0 = library[0], moreBtn = () => [...document.querySelectorAll('#shelves [data-lib="more"]')].find(shown) || $("libRefresh");
if (lib0) {
  await dialog("gamePanel", () => openMore(lib0), { opener: moreBtn() });
  await dialog("modsPanel", () => openMods(lib0), { opener: moreBtn() });
  await dialog("savesPanel", () => openSaves(lib0), { opener: moreBtn() });
  await dialog("uninstallDlg", () => openUninstall(lib0), { opener: moreBtn() });
}
await dialog("txPanel", () => $("libSend").click(), { opener: $("libSend") });
await dialog("buildPanel", () => { $("buildTitle").textContent = "Build From Source - Alpha"; $("buildPanel").hidden = false; }, { opener: $("libRefresh") });
await dialog("ranAsk", () => savesFound({ folder: lib0?.folder || "", title: "Alpha" }), { grabs: false });
await dialog("nudge", () => showNudge(10, 2), { opener: $("libRefresh") });
await dialog("pickDlg", () => { showView("browse"); openPick(); }, { opener: $("pickBtn") });
const png1 = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
if (g) { showView("detail"); await wait(300); await dialog("shotBox", () => { showShots(g, [png1, png1]); openShot(0); }, { opener: $("detailBack") }); }
showView("library"); await wait(300);
// Waits for the browser itself: listing the drives can take a second or more on a busy Mac (a fixed 1.2 s raced it).
await dialog("padPicker", async () => { window.buddy.chooseFolder(); for (let i = 0; i < 50 && $("padPicker").hidden; i++) await wait(100); await wait(200); }, { opener: $("libRefresh") });
steps.push("dialogs");
const ok = bad.size === 0 && unreachable.size === 0 && badAlt.size === 0 && dialogs.every((d) => d.ok);
return { ok, unnamed: [...bad], unreachable: [...unreachable], badAlt: [...badAlt], dialogs: dialogs.filter((d) => !d.ok), dialogsChecked: dialogs.map((d) => `${d.id}${d.ok ? "" : " FAIL"}`), steps };
