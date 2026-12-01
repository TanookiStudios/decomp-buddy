// Set-up half of the new-targets smoke (platforms.sh): runs the app's real setupGame against a local web server, so an
// iPhone game and an N64 flash-cart game land in Console Games the way a real download would. Fabricated files only.
//   node scripts/smoke/platforms-prep.mjs <Console Games folder>
import http from "node:http";
import { setupGame } from "../../src/setup.js";
import { Plan } from "../../src/plan.js";

const out = process.argv[2];
if (!out) { console.error("usage: platforms-prep.mjs <Console Games folder>"); process.exit(2); }
const server = http.createServer((_q, r) => { r.writeHead(200, { "content-length": 4 }); r.end("FAKE"); });
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${server.address().port}`;
const plan = (title, asset, steps) => Plan.parse({ game_title: title, console: "PC", build: { method: "release", release_asset: asset, release_tag: "v1", build_steps: steps, required_tools: [], executable: null, package_id: null },
  game_files: [], first_run: [], notes: [], confidence: "high", unsure: [], artwork_url: null, mods_method: "none", mods_folder: null, mods_formats: [], mods_notes: "" });
const ctx = (name) => ({ fullName: "smoke/test", url: "https://github.com/smoke/test", homepage: "", zipballUrl: "", releases: [{ tag: "v1", url: "u", assets: [{ name, size: 4, url: `${base}/${name}` }] }] });
try {
  for (const [title, asset, target, steps] of [["Pocket Cave", "PocketCave-iOS.ipa", "ios", []], ["Cart Cave", "CartCave-n64.z64", "n64", ["Copy CartCave-n64.z64 to the flash cart's SD card."]]]) {
    const m = await setupGame({ plan: plan(title, asset, steps), ctx: ctx(asset), outDir: out, target });
    console.log(`${target}: ${m.status} ${m.folder}`);
    if (m.status !== "console") process.exitCode = 1;
  }
} finally { server.close(); }
