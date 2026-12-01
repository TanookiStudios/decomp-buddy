// Randomizer: a game whose facts quote a randomizer gets the badge label, the Browse filter option, and the Randomizer
// card on its page (with the checked steps for Ship of Harkinian, and no one-click). Run by scripts/smoke/randomizer.sh.
const out = {};
await refresh(); await wait(500);
const g = { id: "github:harbourmasters/shipwright", title: "Ship of Harkinian", console: "Nintendo 64", owner: "HarbourMasters", repo: "Shipwright", repoUrl: "https://github.com/HarbourMasters/Shipwright", platforms: [], sources: [], facts: { features: { randomizer: "Ship of Harkinian includes a randomizer." } } };
out.filter = [...$("catFeature").options].some((o) => o.value === "randomizer" && o.textContent === "Randomizer");
out.label = FEATURE_LABEL.randomizer;
showDetail(g); await wait(1500);
const t = $("detailFacts").textContent;
out.card = /Randomizer/.test(t) && /includes a randomizer/.test(t) && /Generate Randomizer/.test(t);
out.button = !!$("detailFacts").querySelector('button[data-ext="https://github.com/HarbourMasters/Shipwright"]');
out.noOneClick = !/New Seed And Play/.test(t);
const other = { ...g, id: "x", owner: "x", repo: "y", facts: { features: {} } }; showDetail(other); await wait(800);
out.noCardWithout = !/From the project:/.test($("detailFacts").textContent);
return { ok: out.filter && out.label === "Randomizer" && out.card && out.button && out.noOneClick && out.noCardWithout, ...out };
