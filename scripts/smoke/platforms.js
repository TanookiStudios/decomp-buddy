// New install targets in the hidden app (run by platforms.sh): an iPhone game and an N64 game set up by the real
// setupGame are console games in the Library with How To Install, whose file holds the steps (the .ipa kept as it is);
// a browser port's page has Play In Your Browser and no Download, and the button hands its address to the system
// browser (the harness records shell.openExternal instead of opening anything).
const out = {}, T = "__T__";
await refresh(); await wait(800);
showView("library"); await renderLibrary(); await wait(1000);
const phone = library.find((x) => /Pocket Cave/.test(x.title)), cart = library.find((x) => /Cart Cave/.test(x.title));
out.phone = phone && { label: phone.consoleLabel, sd: phone.sdCard }; out.cart = cart && { label: cart.consoleLabel, sd: cart.sdCard };
const tile = (g) => g && [...(document.querySelector(`.book[data-key="${CSS.escape(g.key)}"]`)?.querySelectorAll(".main3 button") || [])].map((b) => b.textContent);
out.phoneTile = tile(phone); out.cartTile = tile(cart);
const how = async (g) => g ? window.buddy.gamePlay(g.folder).then((r) => r.howTo || "", (e) => "ERR " + e.message) : "";
out.phoneHowTo = await how(phone); out.cartHowTo = await how(cart);
// The browser port: a catalog card with only a play address.
const web = { id: "github:smoke/webport", title: "Web Port", console: "PC (Windows)", platforms: ["Browser"], repoUrl: "https://github.com/smoke/webport", owner: null, repo: "webport", playUrl: "https://smoke.example.org/play/", sources: [] };
catalog.games.push(web);
await showDetail(web); await wait(300);
const acts = [...$("detailActions").querySelectorAll("button")].map((b) => b.textContent);
out.webButtons = acts;
$("detailActions").querySelector('[data-det="play"]')?.click(); await wait(800);
return { ok: out.phone?.label === "iPhone Or iPad" && out.cart?.label === "Nintendo 64" && out.cart.sd === true && out.phone.sd === false
  && (out.phoneTile || [])[0] === "How To Install" && /HOW TO PUT IT ON YOUR IPHONE OR IPAD\.txt$/.test(out.phoneHowTo) && /HOW TO PUT IT ON YOUR NINTENDO 64\.txt$/.test(out.cartHowTo)
  && acts.includes("Play In Your Browser") && !acts.includes("Download"), ...out };
