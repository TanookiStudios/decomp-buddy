// Copy To SD Card: a Switch game in Console Games has the button; the panel lists the (fake) card; Copy Here puts the
// game in switch/<game>/ on it with its steps file, and Decomp Buddy's own files stay behind. Run by sdcard.sh.
const out = {};
await refresh(); await wait(800);
showView("library"); await renderLibrary(); await wait(1000);
const g = library.find((x) => /Cave/.test(x.title)); out.found = !!g; out.sdFlag = !!g?.sdCard;
const tile = document.querySelector(`.book[data-key="${CSS.escape(g.key)}"]`);
const btn = tile?.querySelector('[data-lib="sdcard"]'); out.button = btn?.textContent || null;
btn?.click(); await wait(1500);
const rows = [...$("sdDrives").querySelectorAll("[data-sd]")]; out.drives = rows.map((b) => b.getAttribute("aria-label"));
rows[0]?.click(); await wait(2500);
out.state = $("gamePanelState").textContent;
const pc = library.find((x) => /Alpha/.test(x.title)); out.pcHasButton = !!document.querySelector(`.book[data-key="${CSS.escape(pc.key)}"] [data-lib="sdcard"]`);
return { ok: out.found && out.sdFlag && out.button === "Copy To SD Card" && out.drives.length === 1 && /^Done: copied to .*switch\/Cave Story$/.test(out.state.split(" (")[0].replace(/\. Eject.*$/, "")) && !out.pcHasButton, ...out };
