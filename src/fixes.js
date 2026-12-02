// Fix My Listing (decompbuddy.com game pages -> tanookistudios.com/api/decomp-fix -> Maddie approves on the Developer
// Desk). The publish run applies an approved fix only when the quote really is in the project's README and really
// says that - the same grounding every fact gets (src/facts.js). { facts, result } - result says what happened.
import { groundFacts, squash } from "./facts.js";
import { FEATURES } from "./features.js";

export function applyFix(facts, fix, readme) {
  const f = structuredClone(facts || {}), q = String(fix.quote || "").trim(), inReadme = !!q && squash(readme).includes(squash(q));
  if (!inReadme) return { facts, result: "not applied: that sentence isn't in the project's README" };
  const stamp = (out) => { out.fixed = { ...(out.fixed || {}), [fix.field]: { quote: q, at: new Date().toISOString().slice(0, 10) } }; return out; };
  if (fix.field === "completeness" || fix.field === "steam_deck") {
    const key = fix.field === "completeness" ? "completeness_quote" : "deck_quote";
    const tried = groundFacts({ ...f, [fix.field]: fix.value, [key]: q, save_paths: f.save_paths || [], controller_notes: f.controller_notes || [], config: f.config }, readme);
    if (tried[fix.field] !== fix.value) return { facts, result: `not applied: the quote doesn't say ${fix.field === "steam_deck" ? "anything about Steam Deck" : "how complete it is"}` };
    return { facts: stamp({ ...f, [fix.field]: fix.value, [key]: tried[key] }), result: "applied" };
  }
  const m = /^feature:([a-z0-9]+)$/.exec(fix.field), k = m?.[1];
  if (!k || !FEATURES[k]) return { facts, result: "not applied: unknown badge" };
  if (fix.value === "no") { const out = stamp(f); out.features = { ...(out.features || {}) }; delete out.features[k]; return { facts: out, result: "applied (badge removed)" }; }
  if (!new RegExp(FEATURES[k].re.source, "i").test(q)) return { facts, result: `not applied: the quote doesn't mention ${FEATURES[k].label}` };
  return { facts: stamp({ ...f, features: { ...(f.features || {}), [k]: q.slice(0, 240) } }), result: "applied" };
}
