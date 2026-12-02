// How To Set Up, for a game's page: what you bring and what happens the first time it starts, taken from the
// published install steps (plans.json, written from the project's own instructions). The steps for the computer
// asked for win, then Windows, Mac, Linux, then any other. The website's build uses this same file.
const compact = (x) => String(x || "").toLowerCase().replace(/[^a-z0-9]/g, "");

// Easy Setup: a ready-made download, at most one game of your own (the discs of a multi-disc game count once), and
// three steps or fewer the first time it starts. The file is easy when the program's own picker takes it, or when it
// just sits beside the program under any name (the app puts it there); never a whole folder of game files.
// easyWhy says which rule a game misses, in plain words, for its page (the catalog's Easy Setup badge uses it too).
const discSet = (label) => String(label || "").toLowerCase().replace(/\b(disc|disk|cd)\s*\d+(\s*of\s*\d+)?\b/g, "disc").replace(/\s+/g, " ").trim();
const easyFile = (f) => f.kind === "game" && (f.how_provided === "in_app_picker"
  || (f.how_provided === "folder" && !f.expected_filename && [".", "./"].includes(f.drop_into) && !/\bfiles\b/i.test(f.label || "")));
export function easyWhy(x) {
  const files = x?.game_files || [], steps = (x?.first_run || []).length, sets = new Set(files.map((f) => discSet(f.label))).size, why = [];
  if (x?.build?.method !== "release") why.push(x?.build?.method === "source" ? "it's built from its source code on your computer" : "there's no ready-made download");
  if (sets > 1) why.push(`it needs ${sets} different files of yours`);
  if (files.some((f) => f.kind !== "game")) why.push("it needs a system file (like a BIOS) as well as the game");
  else if (!files.every(easyFile)) why.push(files.some((f) => /\bfiles\b/i.test(f.label || "")) ? "it needs a whole folder of the game's files" : "a file has to go in a particular place or have a particular name");
  if (steps > 3) why.push(`it has ${steps} steps the first time it starts`);
  return { ok: !why.length, why, files: sets, steps };
}
export function setupCard(entry, { gameTitle = "", target = "" } = {}) {
  for (const t of [target, "windows", "macos-arm64", "linux", ...Object.keys(entry?.targets || {})].filter(Boolean)) {
    const games = entry?.targets?.[t]?.games || [], g = gameTitle ? games.find((x) => compact(x.game_title) === compact(gameTitle)) : games[0];
    if (!g || g.build?.method === "unsupported") continue;
    const files = (g.game_files || []).filter((f) => f.label).map((f) => ({ label: f.label, description: f.description || "" }));
    const steps = (g.first_run || []).filter(Boolean);
    if (files.length || steps.length || g.build?.scanned?.size) return { target: t, files, steps, size: g.build?.scanned?.size || 0, easy: easyWhy(g), saves: (entry.facts?.save_paths || []).filter((p) => p?.path).slice(0, 4) };
  }
  return null;
}
