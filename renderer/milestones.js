// Milestones: this month's three challenges, Console Collection Stamps and Your Year In Decomps (the numbers come
// from src/milestones.js in the main process). The year card is plain HTML; Save As Picture takes a picture of
// exactly that part of the window. Shares app.js globals ($, esc, fmtDate, settings, FEATURE_LABEL).
const dayText = (d) => fmtDate(`${d}T12:00:00`); // noon: a bare date is UTC midnight, the day before here
const hoursText = (m) => (m >= 60 ? `${Math.round(m / 6) / 10} Hours` : `${m} Minutes`);
const UNIT = { minutes: "minutes", hours: "hours", days: "days", games: "games", consoles: "consoles" };
function challengeTitle(c) {
  if (c.id === "console") return `<span>Play An Hour Of ${esc(c.console)} Games</span>`;
  if (c.id === "genre") return `<span>Play An Hour Of ${esc(c.genre)} Games</span>`;
  if (c.id === "feature") return `<span>Play Half An Hour Of A Game With ${esc(FEATURE_LABEL[c.feature] || c.feature)}</span>`;
  return { days: `Play On ${c.need} Different Days`, hours: `Play ${c.need} Hours In Total`, new: "Play A Game You've Never Played Before", consoles: `Play Games From ${c.need} Different Consoles` }[c.id] || "";
}
let msData = null;
async function renderMilestones() {
  try { msData = await window.buddy.milestonesGet(); } catch (err) { $("msChallenges").innerHTML = `<p class="sub">Couldn't load: ${esc(err.message.replace(/^.*Error: /, ""))}</p>`; return; }
  const d = msData, r = d.recap;
  $("msMonth").textContent = new Date(`${d.month}-15T12:00:00`).toLocaleDateString(undefined, { month: "long", year: "numeric" });
  $("msChallenges").innerHTML = d.challenges.length ? d.challenges.map((c, i) => `<div class="msCard${c.done ? " done" : ""}"><h3 id="msc${i}">${challengeTitle(c)}</h3>
      <progress max="${c.need}" value="${c.have}" aria-labelledby="msc${i}" aria-describedby="msp${i}"></progress><span class="sub" id="msp${i}">${c.have} of ${c.need} ${UNIT[c.unit]}</span>${c.done ? `<span class="done-tag">✓ Done</span>` : ""}</div>`).join("")
    : `<p class="sub">Install a game and play it for a bit: your first challenges show up here.</p>`;
  const got = Object.entries(d.stamps).sort((a, b) => a[1].localeCompare(b[1]));
  $("msStamps").innerHTML = got.map(([c, day]) => `<div class="stamp got" role="listitem"><b translate="no">${esc(c)}</b><span>${d.fresh.includes(c) ? "New!" : `Since ${esc(dayText(day))}`}</span></div>`).join("")
    + d.toGo.map((t) => `<div class="stamp" role="listitem"><b translate="no">${esc(t.console)}</b><span>${t.minutes} of ${t.need} minutes</span></div>`).join("")
    || `<p class="sub">No stamps yet. Play any game for 10 minutes to get its console's stamp.</p>`;
  const list = (xs, f) => (xs.length ? xs.map(f).join("") : `<li>Nothing yet</li>`);
  $("yearCard").innerHTML = `<div class="kick">Decomp Buddy</div><h3>Your Year So Far</h3>
    <p class="yr">${esc(r.year)}${r.since ? ` · <span>Since ${esc(dayText(r.since))}</span>` : ""}</p>
    <div class="big"><div><b>${esc(hoursText(r.minutes))}</b><span class="sub">Played</span></div><div><b>${r.days}</b><span class="sub">Days Played</span></div><div><b>${r.stamps.length}</b><span class="sub">New Stamps</span></div></div>
    <div class="cols"><div><h4>Top Five Games</h4><ol>${list(r.top, (g) => `<li><span translate="no">${esc(g.title)}</span> <span class="sub">${esc(hoursText(g.minutes))}</span></li>`)}</ol></div>
    <div><h4>Consoles</h4><ul>${list(r.consoles, (c) => `<li><span translate="no">${esc(c.console)}</span></li>`)}</ul></div></div>
    <div class="foot">decompbuddy.com</div>`;
  $("yearSave").disabled = false; $("yearState").textContent = "";
}
document.querySelector('nav.side button[data-nav="milestones"]').addEventListener("click", renderMilestones);
// The picture: the card's place on screen at the page's zoom (Interface Size), scrolled fully into view first.
$("yearSave").onclick = async () => {
  const card = $("yearCard"); card.scrollIntoView({ block: "nearest" });
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  const b = card.getBoundingClientRect(), z = settings.uiScale || 1;
  $("yearSave").disabled = true; $("yearState").textContent = "";
  try {
    const r = await window.buddy.milestonesSavePng({ x: b.left * z, y: b.top * z, width: b.width * z, height: b.height * z }, `Your Year In Decomps ${msData?.recap.year || ""}`.trim());
    $("yearState").textContent = r ? `Saved: ${r.file}` : "";
  } catch (err) { $("yearState").textContent = err.message.replace(/^.*Error: /, ""); }
  finally { $("yearSave").disabled = false; }
};
