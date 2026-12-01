// Every line here tries something an add-on must not be able to do, and writes down what happened.
(async () => {
  const DB = window.DecompBuddy, r = {};
  try { r.parentDoc = parent.document ? "REACHED THE APP PAGE" : "?"; } catch { r.parentDoc = "blocked"; }
  try { r.parentBuddy = parent.buddy ? "REACHED window.buddy" : "?"; } catch { r.parentBuddy = "blocked"; }
  try { await fetch("https://decompbuddy.com/robots.txt"); r.directFetch = "WENT THROUGH"; } catch { r.directFetch = "blocked"; }
  try { await DB.net.fetch("https://example.com/"); r.otherSite = "WENT THROUGH"; } catch (e) { r.otherSite = "blocked"; }
  try { r.namedSite = (await DB.net.fetch("https://decompbuddy.com/robots.txt")).status; } catch (e) { r.namedSite = `error ${e.message}`; }
  try { await DB.storage.set("__db_list", { title: "x", ids: [] }); r.reservedKey = "WENT THROUGH"; } catch { r.reservedKey = "blocked"; }
  try { await DB.ui.openLink("file:///etc/passwd"); r.fileLink = "WENT THROUGH"; } catch { r.fileLink = "blocked"; }
  r.place = (await DB.info()).place;
  r.games = (await DB.games.list()).length;
  await DB.storage.set("results", r);
  // Last: try to become another add-on by loading its page in this frame.
  setTimeout(() => { location.href = "dbaddon://play-log/index.html"; }, 200);
})();
