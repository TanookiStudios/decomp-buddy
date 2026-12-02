// Session Log: a sample background add-on. The hidden background copy writes every session down; the screen shows them.
const DB = window.DecompBuddy;
async function start() {
  const { place } = await DB.info();
  if (place === "background") {
    DB.on("gamePlayed", async ({ title, minutes }) => {
      const log = (await DB.storage.get("log")) || [];
      log.push({ title, minutes, at: new Date().toISOString() });
      await DB.storage.set("log", log.slice(-500));
    });
    return;
  }
  const draw = async () => {
    const log = ((await DB.storage.get("log")) || []).slice().reverse(), weekAgo = Date.now() - 7 * 86400000;
    const week = log.filter((l) => Date.parse(l.at) > weekAgo).reduce((n, l) => n + l.minutes, 0);
    document.getElementById("week").textContent = log.length ? `${log.length} sessions logged. This week: ${week} minutes.` : "Nothing yet. Play a game for a few minutes and it shows up here.";
    document.getElementById("rows").replaceChildren(...log.map((l) => { const tr = document.createElement("tr"); for (const v of [l.title, l.minutes, new Date(l.at).toLocaleString()]) { const td = document.createElement("td"); td.textContent = v; tr.append(td); } return tr; }));
  };
  DB.on("gamePlayed", () => setTimeout(draw, 500)); // the background copy writes first
  await draw();
}
start();
