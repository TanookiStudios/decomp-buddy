// Random Pick: a sample add-on. A short spin through the names, then one game, with Play or its page.
const DB = window.DecompBuddy;
let chosen = null;
async function pool() {
  if (document.getElementById("mine").checked) return (await DB.library.list()).filter((g) => g.id);
  return (await DB.games.list()).filter((g) => ["playable", "mostly"].includes(g.completeness));
}
document.getElementById("spin").onclick = async () => {
  const games = await pool(), out = document.getElementById("pick"), mine = document.getElementById("mine").checked;
  if (!games.length) { out.textContent = ""; document.getElementById("note").textContent = mine ? "No installed games from the catalog yet. Untick the box to pick from every playable game." : "Nothing to pick from."; return; }
  document.getElementById("note").textContent = "";
  for (let i = 0; i < 14; i++) { out.textContent = games[Math.floor(Math.random() * games.length)].title; await new Promise((r) => setTimeout(r, 40 + i * 12)); }
  chosen = games[Math.floor(Math.random() * games.length)]; out.textContent = chosen.title;
  document.getElementById("play").hidden = !mine; document.getElementById("page").hidden = false;
};
document.getElementById("play").onclick = () => chosen && DB.library.play(chosen.id).catch((e) => (document.getElementById("note").textContent = e.message));
document.getElementById("page").onclick = () => chosen && DB.ui.openGame(chosen.id);
