// My Backlog: a sample Decomp Buddy add-on (screen + game-page panel + a Browse list + export/import).
const DB = window.DecompBuddy;
const get = async () => (await DB.storage.get("backlog")) || []; // [{ id, title, added }]
async function save(list) { await DB.storage.set("backlog", list); await DB.browse.setList(list.length ? { title: "My Backlog", ids: list.map((g) => g.id) } : null); }

async function screen() {
  document.getElementById("screen").hidden = false;
  const draw = async () => {
    const list = await get(), ol = document.getElementById("list");
    ol.replaceChildren(...list.map((g) => { const li = document.createElement("li"), a = document.createElement("button"), x = document.createElement("button");
      a.className = "link"; a.textContent = g.title; a.onclick = () => DB.ui.openGame(g.id);
      x.className = "rm"; x.textContent = "Remove"; x.setAttribute("aria-label", `Remove ${g.title}`); x.onclick = async () => { await save((await get()).filter((y) => y.id !== g.id)); draw(); };
      li.append(a, " ", x); return li; }));
    if (!list.length) ol.innerHTML = "<li class='muted'>Nothing yet. Open a game's page and press Add To My Backlog.</li>";
    DB.ui.setBadge(list.length ? String(list.length) : "");
  };
  document.getElementById("export").onclick = async () => DB.files.save("my-backlog.json", JSON.stringify(await get(), null, 2));
  document.getElementById("import").onclick = async () => { const f = await DB.files.open({ accept: ["json"] }); if (!f) return; try { const list = JSON.parse(f.data); if (Array.isArray(list)) { await save(list.filter((g) => g && g.id && g.title)); draw(); DB.ui.toast("Backlog loaded."); } } catch { DB.ui.toast("That file isn't a backlog."); } };
  await draw();
}
async function panel() {
  document.getElementById("panel").hidden = false;
  const btn = document.getElementById("toggle"), note = document.getElementById("note");
  let game = null;
  const draw = async () => { game = await DB.games.current(); if (!game) return; const on = (await get()).some((g) => g.id === game.id); btn.textContent = on ? "Remove From My Backlog" : "Add To My Backlog"; note.textContent = on ? "It's in your backlog." : ""; };
  btn.onclick = async () => { const list = await get(), on = list.some((g) => g.id === game.id); await save(on ? list.filter((g) => g.id !== game.id) : [...list, { id: game.id, title: game.title, added: new Date().toISOString() }]); draw(); };
  DB.on("gameShown", draw); await draw();
}
DB.info().then(({ place }) => (place === "screen" ? screen() : panel()));
