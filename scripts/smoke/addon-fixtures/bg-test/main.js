// A background add-on: it must run from start-up and hear about play, but never open windows or start games.
(async () => {
  const DB = window.DecompBuddy, r = { place: (await DB.info()).place };
  await DB.storage.set("starts", ((await DB.storage.get("starts")) || 0) + 1);
  const tryIt = async (k, f) => { try { await f(); r[k] = "WENT THROUGH"; } catch { r[k] = "blocked"; } };
  await tryIt("fileOpen", () => DB.files.open());
  await tryIt("fileSave", () => DB.files.save("x.txt", "x"));
  await tryIt("play", () => DB.library.play("anything"));
  await tryIt("install", () => DB.games.install("anything"));
  await tryIt("firstNote", () => DB.ui.notify("Hello", "from the background"));
  await tryIt("secondNote", () => DB.ui.notify("Again", "too soon"));
  await tryIt("copy", () => DB.clipboard.copy("hi"));
  await DB.storage.set("results", r);
  DB.on("gamePlayed", (g) => DB.storage.set("heard", g));
})();
