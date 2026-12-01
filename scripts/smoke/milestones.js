// Run by scripts/smoke/milestones.sh (fake games, the day pinned to 30 November 2026).
const W = "__W__", out = {};
await refresh(); await wait(500);
document.querySelector('nav.side button[data-nav="milestones"]').click(); await wait(2000);
out.challenges = [...document.querySelectorAll("#msChallenges .msCard h3")].map((h) => h.textContent.replace(/\s+/g, " ").trim());
out.progress = [...document.querySelectorAll("#msChallenges progress")].map((p) => `${p.value}/${p.max}`);
out.stamps = [...document.querySelectorAll("#msStamps .stamp")].map((s) => `${s.classList.contains("got") ? "★" : "·"} ${s.textContent.trim()}`);
out.card = $("yearCard").innerText.replace(/\n+/g, " | ");
// Save As Picture: the app's own Save window comes up (never the system one in the harness); answer it.
$("yearSave").click();
for (let i = 0; i < 40 && $("padPicker").hidden; i++) await wait(100);
out.saveWindow = !$("padPicker").hidden && $("padPickerTitle").textContent;
pickDone([`${W}/year.png`]); await wait(1500);
out.saved = $("yearState").textContent;
const ok = out.challenges.length === 3 && out.progress.length === 3
  && out.stamps.some((s) => /^★ Nintendo 64/.test(s)) && out.stamps.some((s) => /^★ PlayStation/.test(s)) && out.stamps.some((s) => /^★ Dreamcast/.test(s)) && out.stamps.includes("· Sega Genesis7 of 10 minutes")
  && /Your Year So Far/.test(out.card) && /2026 · Since Mar 14, 2026/.test(out.card) && /6\.8 Hours/.test(out.card) && /Spyro 3\.8 Hours \| Harkinian 2\.5 Hours \| Perfect 30 Minutes \| Mania 7 Minutes/.test(out.card)
  && out.saveWindow === "Save Your Year Card" && out.saved === `Saved: ${W}/year.png`;
return { ok, ...out };
