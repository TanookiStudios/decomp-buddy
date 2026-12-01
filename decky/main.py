"""Decomp Buddy for Decky Loader: the backend.

Everything goes through the Decomp Buddy app's own command line (cli.js, run as `decomp-buddy --cli ...`), so the
plugin never sets a game up differently from the app. The app is the Flatpak (com.tanookistudios.DecompBuddy) or an
AppImage in the usual places. Electron runs without a window here (--ozone-platform=headless): the backend has no
screen of its own.
"""
import asyncio
import glob
import json
import os
import shutil

import decky

FLATPAK_ID = "com.tanookistudios.DecompBuddy"
HOME = decky.DECKY_USER_HOME
SHORTCUTS = os.path.join(decky.DECKY_SETTINGS_DIR, "shortcuts.json")


def find_app():
    """The command that starts Decomp Buddy, or None when it isn't installed."""
    flatpak = shutil.which("flatpak")
    if os.path.isdir(f"/var/lib/flatpak/app/{FLATPAK_ID}") or os.path.isdir(os.path.join(HOME, ".local/share/flatpak/app", FLATPAK_ID)):
        return [flatpak or "/usr/bin/flatpak", "run", FLATPAK_ID]
    for pattern in ("Applications/*ecomp*uddy*.AppImage", "Desktop/*ecomp*uddy*.AppImage", "Downloads/*ecomp*uddy*.AppImage", "*ecomp*uddy*.AppImage"):
        hits = sorted(glob.glob(os.path.join(HOME, pattern)))
        if hits:
            return [hits[-1]]
    return None


def env():
    e = dict(os.environ)
    e.update(HOME=HOME, XDG_CONFIG_HOME=os.path.join(HOME, ".config"), LD_PRELOAD="")
    return e


async def cli(*args, on_line=None):
    """Runs `decomp-buddy --cli <args>`; returns the last JSON object it printed (each one goes to on_line too)."""
    app = find_app()
    if not app:
        return {"type": "error", "message": "Decomp Buddy isn't installed. Install it from the Discover store (Desktop Mode) or from decompbuddy.com, then try again."}
    proc = await asyncio.create_subprocess_exec(*app, "--ozone-platform=headless", "--cli", *args, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.PIPE, env=env(), limit=16 * 1024 * 1024)
    last = None
    while True:
        line = await proc.stdout.readline()
        if not line:
            break
        try:
            obj = json.loads(line)
        except ValueError:
            continue  # Electron's own chatter
        last = obj
        if on_line:
            await on_line(obj)
    err = (await proc.stderr.read()).decode(errors="replace").strip()
    await proc.wait()
    if last is None:
        decky.logger.error(f"decomp-buddy --cli {' '.join(args)} printed nothing: {err[-800:]}")
        return {"type": "error", "message": "Decomp Buddy didn't answer. Open it once in Desktop Mode, then try again."}
    return last


def read_shortcuts():
    try:
        with open(SHORTCUTS) as f:
            return json.load(f)
    except (OSError, ValueError):
        return {}


class Plugin:
    async def library(self):
        """{ installed: [...], catalog: [...] } (cli.js --list-json)."""
        r = await cli("--list-json")
        if "installed" in r:
            r["shortcuts"] = read_shortcuts()
        return r

    async def install(self, game_id: str):
        """Sets up a catalog game; each progress line goes to the sidebar as a "db_progress" event."""
        async def progress(obj):
            if obj.get("type") == "log":
                await decky.emit("db_progress", obj.get("message", ""))
        return await cli("--install", game_id, on_line=progress)

    async def steam_spec(self, name: str):
        """What to add to Steam for an installed game (Steam is running, so the sidebar adds it through Steam)."""
        return await cli("--add-to-steam", name)

    async def app_spec(self):
        """Decomp Buddy itself as a Steam shortcut that opens in Couch Mode (for "Finish In Decomp Buddy")."""
        app = find_app()
        if not app:
            return {"type": "error", "message": "Decomp Buddy isn't installed."}
        exe, rest = app[0], app[1:]
        return {"type": "spec", "appName": "Decomp Buddy", "exe": exe, "startDir": HOME, "launchOptions": " ".join([*rest, "--couch"]), "iconPath": ""}

    async def remember_shortcut(self, name: str, appid: int):
        """The Steam shortcut made for a game (or for "Decomp Buddy" itself), so Play reuses it."""
        s = read_shortcuts()
        s[name] = appid
        os.makedirs(decky.DECKY_SETTINGS_DIR, exist_ok=True)
        with open(SHORTCUTS, "w") as f:
            json.dump(s, f)
        return True

    async def _main(self):
        decky.logger.info(f"Decomp Buddy plugin: app is {find_app()}")

    async def _unload(self):
        pass
