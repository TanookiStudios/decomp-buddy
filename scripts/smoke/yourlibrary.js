// Run by scripts/smoke/yourlibrary.sh (fake games in a throwaway profile).
const T = "__T__", out = {};
const shelfTitles = () => [...document.querySelectorAll("#shelves .shelf-title")].map((x) => x.textContent);
const allGames = () => [...document.querySelectorAll("#shelves .shelf")].find((s) => s.querySelector(".shelf-title").textContent === "All Games");
const order = () => [...allGames().querySelectorAll(".book .title")].map((x) => x.textContent);
await refresh();
showView("library"); await wait(1500);
// Hours on the card: "12 Hours Played · Last Played Yesterday".
const zelda = [...document.querySelectorAll(".book")].find((b) => b.querySelector(".title")?.textContent === "Zelda");
out.played = zelda?.querySelector(".played")?.textContent;
out.deltaHasNoLine = ![...document.querySelectorAll(".book")].find((b) => b.querySelector(".title")?.textContent === "Delta")?.querySelector(".played");
// The game page shows the same as a stat.
out.page = (playedHere({ owner: "x", repo: "Zelda" }) || [])[1]?.replace(/<[^>]+>/g, "");
// Sort.
out.recent = order();
$("libSort").value = "most"; $("libSort").dispatchEvent(new Event("change", { bubbles: true })); await wait(800); out.most = order();
$("libSort").value = "name"; $("libSort").dispatchEvent(new Event("change", { bubbles: true })); await wait(800); out.name = order();
// The heart: Bravo becomes a Favorite, gets the shelf (Favorites shows as a shelf by default) and the tag is in its manifest.
const heart = [...document.querySelectorAll(".book")].find((b) => b.querySelector(".title")?.textContent === "Bravo").querySelector('[data-lib="fav"]');
out.heartName = heart.getAttribute("aria-label"); out.heartBefore = heart.getAttribute("aria-pressed");
heart.click(); await wait(1200);
out.shelvesAfterHeart = shelfTitles();
out.bravoTags = library.find((g) => g.title === "Bravo").tags;
out.focusKept = document.activeElement?.dataset?.lib === "fav";
// Show As Shelf for the Couch tag: pick the tag, tick the box, back to All.
document.querySelector('#libTags [data-tag="Couch"]').click(); await wait(800);
$("libShelfTag").click(); await wait(500);
document.querySelector('#libTags [data-tag=""]').click(); await wait(800);
out.shelvesWithCouch = shelfTitles();
out.saved = (await window.buddy.getSettings()).shelfTags;
// Heart again: off.
[...document.querySelectorAll(".book")].find((b) => b.querySelector(".title")?.textContent === "Bravo").querySelector('[data-lib="fav"]').click(); await wait(1200);
out.bravoTagsAfter = library.find((g) => g.title === "Bravo").tags;
try { localStorage.removeItem("libSort"); localStorage.removeItem("libTag"); } catch {}
const ok = out.played === "12 Hours Played · Last Played Yesterday" && out.deltaHasNoLine && out.page === out.played
  && out.recent.join() === "Zelda,Bravo,Charlie,Delta" && out.most.join() === "Charlie,Zelda,Bravo,Delta" && out.name.join() === "Bravo,Charlie,Delta,Zelda"
  && out.heartBefore === "false" && out.heartName === "Favorite: Bravo" && out.shelvesAfterHeart.includes("Favorites") && out.bravoTags.includes("Favorites") && out.focusKept
  && out.shelvesWithCouch.includes("Couch") && out.saved.includes("Couch") && !out.bravoTagsAfter.includes("Favorites");
return { ok, ...out };
