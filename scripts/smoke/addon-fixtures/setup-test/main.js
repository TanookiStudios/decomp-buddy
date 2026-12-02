// The smoke (scripts/smoke/setupattach.sh) writes a step into storage ("go"); this panel does it and writes the answer.
const DB = window.DecompBuddy, done = new Set();
DB.on("setupChanged", (list) => DB.storage.set("changed", list));
(async () => {
  await DB.storage.set("first", await DB.setup.current());
  for (;;) {
    const go = await DB.storage.get("go");
    if (go && !done.has(go.step)) {
      done.add(go.step);
      let out; try { out = { ok: await DB.setup.attach(go.gameId, go.row, go.file) }; } catch (e) { out = { error: e.message }; }
      await DB.storage.set(`res${go.step}`, out);
    }
    await new Promise((r) => setTimeout(r, 150));
  }
})();
