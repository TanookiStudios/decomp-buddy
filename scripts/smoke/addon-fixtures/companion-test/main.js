// The smoke (scripts/smoke/companion.sh) writes a step into storage ("go"); this panel offers those sources and writes the answer.
const DB = window.DecompBuddy, done = new Set();
(async () => {
  for (;;) {
    const go = await DB.storage.get("go");
    if (go && !done.has(go.step)) {
      done.add(go.step);
      let out; try { out = { ok: await DB.setup.offer(go.gameId, go.row, go.sources) }; } catch (e) { out = { error: e.message }; }
      await DB.storage.set(`res${go.step}`, out);
    }
    await new Promise((r) => setTimeout(r, 150));
  }
})();
