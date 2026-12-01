// The pieces of cli.js the Steam Deck plugin (decky/) uses: --list-json, --install <id>, --add-to-steam <name>.
// Pure, so they're tested without a Deck.
import path from "node:path";
import { domainOf } from "./forges.js";
import { findExecutable } from "./gametools.js";
import { targetIsHost } from "./targets.js";
import { lookupPlan } from "./plans.js";
import { scanSummary } from "./scan.js";

// "github:owner/repo" -> the project's web address (what the setup pipeline takes), or null for anything else.
export function repoUrlOf(id) {
  const m = String(id || "").match(/^([a-z0-9.-]+):([\w.-]+\/[\w.-]+)$/i);
  const domain = m && !m[2].split("/").some((p) => /^\.+$/.test(p)) && domainOf(m[1].toLowerCase());
  return domain ? `https://${domain}/${m[2]}` : null;
}

// Installed games for the sidebar. filesNeeded > 0: the player's own game file still has to be added (in the app).
export function libraryJson(manifests, outDir, platform = process.platform, arch = process.arch) {
  return manifests.map((m) => {
    const folder = path.join(outDir, m.folder), target = m.target || "windows";
    const runsHere = targetIsHost(target, platform, arch);
    return { name: m.folder, title: m.displayName || m.plan?.game_title || m.folder, console: m.plan?.console || "", target, repo: m.repo ? String(m.repo).toLowerCase() : null,
      folder, runsHere, playable: runsHere && m.status === "ready" && !!findExecutable(folder, m.plan?.build?.executable, platform),
      filesNeeded: (m.plan?.game_files || []).filter((f) => !f.placed).length, steamAppId: m.steamAppId || null };
  }).sort((a, b) => a.title.localeCompare(b.title));
}

// The published catalog for one computer: games with a plan for it whose downloads all scanned clean. needsFile: the
// game asks for the player's own file (a ROM, a disc, a BIOS), which is added in Decomp Buddy, never fetched for them.
export function catalogJson(published, target, installedRepos = new Set()) {
  const out = [];
  for (const [id, e] of Object.entries(published?.plans || {})) {
    const plan = lookupPlan(published, id, target)?.analysis; if (!plan?.games?.length) continue;
    const scan = scanSummary({ ...e, targets: { [target]: plan } });
    if (!scan || scan.flagged) continue;
    const repo = id.split(":")[1];
    out.push({ id, title: plan.games.map((g) => g.game_title).join(" / "), console: plan.games[0].console || "", needsFile: plan.games.some((g) => (g.game_files || []).length > 0), installed: installedRepos.has(repo) });
  }
  return out.sort((a, b) => a.title.localeCompare(b.title));
}

// One JSON line per message for a caller that reads progress (the plugin's backend).
export const jsonLine = (type, data = {}) => JSON.stringify({ type, ...data });
