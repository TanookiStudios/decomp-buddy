// Decomp Buddy in the Quick Access menu: your installed games (Play), and the catalog (Install). Everything is done by
// the Decomp Buddy app's command line (main.py); games are started through Steam, as Steam shortcuts.
// A game that needs the player's own file (a ROM, a disc, a BIOS) can't be finished here: "Finish In Decomp Buddy"
// opens the app in Couch Mode, where the controller can pick the file.
import { ButtonItem, PanelSection, PanelSectionRow, TextField, Spinner } from "@decky/ui";
import { addEventListener, removeEventListener, callable, definePlugin, toaster } from "@decky/api";
import { useEffect, useState } from "react";
import { FaGamepad } from "react-icons/fa";

type Game = { name: string; title: string; console: string; playable: boolean; filesNeeded: number; runsHere: boolean };
type CatalogGame = { id: string; title: string; console: string; needsFile: boolean; installed: boolean };
type Library = { installed?: Game[]; catalog?: CatalogGame[]; shortcuts?: Record<string, number>; type?: string; message?: string };
type Spec = { type: string; appName: string; exe: string; startDir: string; launchOptions: string; iconPath?: string; appid?: number; message?: string };

const library = callable<[], Library>("library");
const install = callable<[id: string], { type: string; ok?: boolean; error?: string; message?: string; games?: Game[] }>("install");
const steamSpec = callable<[name: string], Spec>("steam_spec");
const appSpec = callable<[], Spec>("app_spec");
const rememberShortcut = callable<[name: string, appid: number], boolean>("remember_shortcut");

// Steam's own client API inside Gaming Mode (not typed by @decky/ui).
declare const SteamClient: { Apps: { AddShortcut(name: string, exe: string, startDir: string, launchOptions: string): Promise<number>; SetShortcutName(appid: number, name: string): void; SetShortcutLaunchOptions(appid: number, options: string): void; RunGame(gameId: string, unk1: string, unk2: number, unk3: number): void } };

// A Steam shortcut for the spec (made once, then reused), and start it.
async function startThroughSteam(key: string, spec: Spec, known?: number) {
  if (spec.type === "error") throw new Error(spec.message);
  let appid = spec.appid || known;
  if (!appid) {
    appid = await SteamClient.Apps.AddShortcut(spec.appName, spec.exe, spec.startDir, spec.launchOptions);
    SteamClient.Apps.SetShortcutName(appid, spec.appName);
    SteamClient.Apps.SetShortcutLaunchOptions(appid, spec.launchOptions);
    await rememberShortcut(key, appid);
  }
  // A non-Steam game's id is its app id shifted into the shortcut range.
  SteamClient.Apps.RunGame(String((BigInt(appid) << 32n) | 0x02000000n), "", -1, 100);
}
const say = (title: string, body: string) => toaster.toast({ title, body });
const finishInApp = async (shortcuts: Record<string, number>) => {
  try { await startThroughSteam("Decomp Buddy", await appSpec(), shortcuts["Decomp Buddy"]); }
  catch (err) { say("Decomp Buddy", (err as Error).message); }
};

function Content() {
  const [lib, setLib] = useState<Library | null>(null);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [progress, setProgress] = useState("");
  const load = async () => setLib(await library());
  useEffect(() => { load(); const l = addEventListener<[string]>("db_progress", (m) => setProgress(m)); return () => { removeEventListener("db_progress", l); }; }, []);
  if (!lib) return <PanelSection><PanelSectionRow><Spinner /></PanelSectionRow></PanelSection>;
  if (lib.type === "error") return <PanelSection title="Decomp Buddy"><PanelSectionRow><div>{lib.message}</div></PanelSectionRow><PanelSectionRow><ButtonItem layout="below" onClick={load}>Try Again</ButtonItem></PanelSectionRow></PanelSection>;
  const shortcuts = lib.shortcuts || {};
  const play = async (g: Game) => {
    try { await startThroughSteam(g.name, await steamSpec(g.name), shortcuts[g.name]); }
    catch (err) { say(g.title, (err as Error).message); }
  };
  const get = async (g: CatalogGame) => {
    if (busy) { say(g.title, "Another game is installing - this one can go next."); return; }
    setBusy(g.id); setProgress("Starting…");
    const r = await install(g.id);
    setBusy(null); setProgress("");
    if (!r.ok) { say(g.title, r.error || r.message || "Setup didn't finish."); return; }
    say(g.title, r.games?.some((x) => x.filesNeeded > 0) ? "Installed. It still needs your own game file: press Finish In Decomp Buddy." : "Installed. Press Play.");
    load();
  };
  const found = (lib.catalog || []).filter((g) => !g.installed && (!q || `${g.title} ${g.console}`.toLowerCase().includes(q.toLowerCase()))).slice(0, 25);
  return (
    <>
      <PanelSection title="Installed">
        {(lib.installed || []).length === 0 && <PanelSectionRow><div>No games yet. Pick one below.</div></PanelSectionRow>}
        {(lib.installed || []).map((g) => (
          <PanelSectionRow key={g.name}>
            {g.filesNeeded > 0 || !g.playable
              ? <ButtonItem layout="below" label={g.title} description={g.filesNeeded > 0 ? "Needs your own game file" : g.runsHere ? "Not ready yet" : "Built for another computer"} onClick={() => finishInApp(shortcuts)}>Finish In Decomp Buddy</ButtonItem>
              : <ButtonItem layout="below" label={g.title} description={g.console} onClick={() => play(g)}>Play</ButtonItem>}
          </PanelSectionRow>
        ))}
      </PanelSection>
      <PanelSection title="Get Games">
        <PanelSectionRow><TextField label="Search" value={q} onChange={(e) => setQ(e.target.value)} /></PanelSectionRow>
        {busy && <PanelSectionRow><div>{progress}</div></PanelSectionRow>}
        {found.map((g) => (
          <PanelSectionRow key={g.id}>
            <ButtonItem layout="below" label={g.title} description={`${g.console}${g.needsFile ? " · needs your own game file" : ""}`} onClick={() => get(g)}>{busy === g.id ? "Installing…" : "Install"}</ButtonItem>
          </PanelSectionRow>
        ))}
        <PanelSectionRow><ButtonItem layout="below" onClick={() => finishInApp(shortcuts)}>Open Decomp Buddy</ButtonItem></PanelSectionRow>
      </PanelSection>
    </>
  );
}

export default definePlugin(() => ({
  name: "Decomp Buddy",
  titleView: <div>Decomp Buddy</div>,
  content: <Content />,
  icon: <FaGamepad />,
  onDismount() {},
}));
