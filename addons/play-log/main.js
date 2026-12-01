// Play Log: a sample Decomp Buddy add-on. Everything it does goes through window.DecompBuddy (see the add-on guide).
const DB = window.DecompBuddy;
const hours = (m) => (m >= 60 ? `${(m / 60).toFixed(1)} hours` : `${m} minutes`);

async function start() {
  const { place } = await DB.info();
  if (place === "screen") return screen();
  return panel();
}

// The add-on's own screen: installed games, most played first.
async function screen() {
  document.getElementById("screen").hidden = false;
  const draw = async () => {
    const games = (await DB.library.list()).sort((a, b) => b.minutesPlayed - a.minutesPlayed);
    const top = Math.max(1, ...games.map((g) => g.minutesPlayed));
    const ol = document.getElementById("games");
    ol.replaceChildren(...games.map((g) => {
      const li = document.createElement("li"), b = document.createElement("button"), t = document.createElement("span"), bar = document.createElement("div");
      b.textContent = g.title; b.disabled = !g.id; b.onclick = () => DB.ui.openGame(g.id);
      t.className = "muted"; t.textContent = g.minutesPlayed ? hours(g.minutesPlayed) : "Not played yet";
      bar.className = "bar"; bar.style.width = `${(100 * g.minutesPlayed) / top}%`;
      li.append(b, t, bar); return li;
    }));
    if (!games.length) ol.innerHTML = `<li class="muted">No games installed yet.</li>`;
  };
  await draw();
  DB.on("gamePlayed", draw); // finished a game: the times move
  // A Browse list of the games you've written notes for.
  const noted = (await DB.storage.get("noted")) || [];
  await DB.browse.setList(noted.length ? { title: "Games I Have Notes For", ids: noted } : null);
}

// The panel on each game page: a notes box, saved per game.
async function panel() {
  document.getElementById("panel").hidden = false;
  const box = document.getElementById("note"), saved = document.getElementById("saved");
  let game = null, t;
  const load = async () => { game = await DB.games.current(); box.value = (game && (await DB.storage.get(`note:${game.id}`))) || ""; saved.textContent = ""; };
  box.oninput = () => {
    clearTimeout(t);
    t = setTimeout(async () => {
      if (!game) return;
      const text = box.value.trim();
      await DB.storage.set(`note:${game.id}`, text || null);
      const noted = new Set((await DB.storage.get("noted")) || []);
      if (text) noted.add(game.id); else noted.delete(game.id);
      await DB.storage.set("noted", [...noted]);
      await DB.browse.setList(noted.size ? { title: "Games I Have Notes For", ids: [...noted] } : null);
      saved.textContent = "Saved";
    }, 500);
  };
  DB.on("gameShown", load);
  await load();
}
start();
