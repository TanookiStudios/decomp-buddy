// ROG Ally And Legion Go Mode: on a first run where the BIOS says ROG Ally (DECOMP_HANDHELD_MODEL), Decomp Buddy opens
// Big Picture Mode at 125%, saves both as ordinary settings, and Settings says why. Run by scripts/smoke/handheld.sh.
await wait(2500);
await refresh();
const s = await window.buddy.getSettings();
const out = { couch: !$("couch").hidden, handheld: s.handheld, startCouch: s.startCouch, uiScale: s.uiScale, note: $("handheldNote").hidden ? null : $("handheldNote").textContent };
return { ok: SMOKE_WANT ? out.couch && out.handheld === "ROG Ally" && out.startCouch && out.uiScale === 1.25 && /ROG Ally/.test(out.note || "") : !out.couch && out.handheld === null && !out.startCouch && out.uiScale === 1 && out.note === null, ...out };
