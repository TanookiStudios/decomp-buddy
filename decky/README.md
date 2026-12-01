# Decomp Buddy for Decky Loader

A Steam Deck Quick Access menu for Decomp Buddy: your installed games with Play, and the catalog with Install, without
leaving Gaming Mode. It drives the Decomp Buddy app itself (`decomp-buddy --cli --list-json`, `--install <id>`,
`--add-to-steam <name>`), so games are set up exactly as the app does it. Games start through Steam as shortcuts.
A game that needs your own game file says **Finish In Decomp Buddy**, which opens the app in Couch Mode.

Needs Decomp Buddy installed (the Flatpak from Discover, or the AppImage in ~/Applications).

Build: `./build-zip.sh` → `dist/Decomp Buddy.zip` (install it from Decky's Developer settings: Install Plugin From ZIP).
Started from SteamDeckHomebrew/decky-plugin-template (commit b75c4e9). License: GPL-3.0, like Decomp Buddy.
