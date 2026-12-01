// Wave 3 on the game page and Coming Soon, with fabricated games: Verified Developer and Decomp Of The Month chips, the
// developer's own words shown as plain text, the Community link, the month vote (one per month), and the progress bar.
// Run with scripts/smoke/devpage.sh (headless: the vote is answered by the app itself, nothing is sent).
const out = {};
await wait(1500); $("whatsNew").hidden = true;
const g = { id: "github:smoke/fake", title: "Fake Game", console: "Nintendo 64", platforms: ["Windows"], verified: true, monthWinner: ["2026-10"],
  claim: { description: "From the dev <b>not bold</b>", installNotes: "Line one\nLine two", discord: "https://discord.gg/smoke1" }, facts: { discord: "https://discord.gg/readme" } };
const g2 = { id: "github:smoke/other", title: "Other Game", console: "Nintendo 64", platforms: ["Windows"], facts: { discord: "https://discord.gg/readme2" } };
catalog.games.push(g, g2);
await showDetail(g);
for (let i = 0; i < 40 && !$("monthVoteBtn"); i++) await wait(100);
const box = () => $("detailFacts").querySelector(".fromdev");
out.chips = /Verified Developer/.test(box().textContent) && /Decomp Of The Month: October 2026/.test(box().textContent);
out.plainText = box().textContent.includes("From the dev <b>not bold</b>") && !box().querySelector("p b:not(:first-child)") && !box().innerHTML.includes("<b>not bold</b>");
out.notesKeepLines = getComputedStyle(box().querySelector(".prewrap")).whiteSpace === "pre-wrap";
out.discordIsTheirs = box().querySelector("[data-ext]")?.dataset.ext === "https://discord.gg/smoke1";
out.voteButton = !!$("monthVoteBtn") && /scrambled number/.test(box().textContent);
$("monthVoteBtn").click();
for (let i = 0; i < 40 && !/You Voted/.test($("monthVote").textContent); i++) await wait(100);
out.voted = /You Voted For This Game This Month/.test($("monthVote").textContent) && !$("monthVoteBtn");
await showDetail(g2);
for (let i = 0; i < 40 && !$("monthVote")?.textContent; i++) await wait(100);
out.oncePerMonth = /already voted/.test($("monthVote").textContent) && /Fake Game/.test($("monthVote").textContent) && !$("monthVoteBtn");
out.readmeDiscord = $("detailFacts").querySelector(".fromdev [data-ext]")?.dataset.ext === "https://discord.gg/readme2" && !/Verified Developer/.test($("detailFacts").textContent);
// Coming Soon: a bar only where the project gave a number.
soon = { games: [{ repo: "a/b", title: "Prog Game", console: "Nintendo 64", boxartUrl: "", progress: { percent: 62.5, source: "https://decomp.dev/a/b" } }, { repo: "c/d", title: "No Bar", console: "Nintendo 64" }], at: new Date().toISOString(), from: "smoke" };
showView("soon"); renderSoon();
const bars = $("soonList").querySelectorAll("progress");
out.oneBar = bars.length === 1 && bars[0].value === 62.5 && bars[0].getAttribute("aria-label") === "Prog Game: 62.5% Decompiled" && /62.5% Decompiled/.test($("soonList").textContent);
out.whereFrom = $("soonList").querySelector(".soonProg [data-soon]")?.dataset.soon === "https://decomp.dev/a/b";
return { ok: Object.values(out).every(Boolean), ...out };
