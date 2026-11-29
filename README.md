# Decomp Buddy

[![Games in the catalog](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Ftanookistudios.com%2Fdecomp-buddy%2Fcatalog.json&query=%24.count&label=games%20in%20the%20catalog&color=e0a53a)](https://decompbuddy.com/games)
[![Latest release](https://img.shields.io/github/v/release/TanookiStudios/decomp-buddy?label=download&color=1d2140)](https://decompbuddy.com/download)
[![License: GPL v3](https://img.shields.io/badge/license-GPL--3.0-1d2140)](LICENSE)
![Mac · Windows · Linux · ARM Linux · Steam Deck](https://img.shields.io/badge/runs%20on-Mac%20%C2%B7%20Windows%20%C2%B7%20Linux%20%C2%B7%20ARM%20Linux%20%C2%B7%20Steam%20Deck-1d2140)
[![GitHub stars](https://img.shields.io/github/stars/TanookiStudios/decomp-buddy?style=flat&color=e0a53a)](https://github.com/TanookiStudios/decomp-buddy/stargazers)
[![Donate: keep the games online](https://img.shields.io/badge/donate-keep%20the%20games%20online-e0a53a)](https://decompbuddy.com/donate)

**Every game decompilation, recompilation and native PC port in one place, each one as close to a one-click install as I can make it.**

**[Download for Windows](https://decompbuddy.com/download) · [Mac](https://decompbuddy.com/download) · [Linux, ARM Linux and Steam Deck](https://decompbuddy.com/download)** - free, no account, no ads. Made by Maddie at [Tanooki Studios](https://tanookistudios.com). If it helps you, a ⭐ helps other people find it.

> [!IMPORTANT]
> **Help keep the games online.** Projects keep getting taken down, so Decomp Buddy now keeps its own copy of every game. That's expensive: hosting, storage (with multiple backups, some held in safe countries, which cost more), and transfer for every download. Right now the costs far outweigh the donations. I'm not taking a cent from it: every donation goes into keeping the files online.
>
> **[Donate at decompbuddy.com/donate](https://decompbuddy.com/donate)** ~ Maddie

![Browse: box art for every game in the catalog, console buttons along the top, sort and filter switches](docs/screenshots/browse.png)

### Why Decomp Buddy

- **The biggest catalog of playable ports.** Over 4,700 games (the badge above is live), every one checked before it's listed, plus about 4,700 more on Coming Soon.
- **Games stay downloadable when their project is taken down.** Decomp Buddy keeps its own copy of every game's files, malware-scanned, and checks every download against it.
- **It sets up your own game file, not just the download.** It checks the exact ROM or disc the project needs (checksum, region and version), adds BIOS files, converts and patches when the project says so, and puts it in the right folder.
- **No AI key needed.** Install steps are written ahead of time for every game.
- **Your saves are safe.** Backed up before every update, with Restore any time.
- **Updates and Roll Back.** See what changed, Update or Update All, and go back if a release breaks.
- **Steam and Steam Deck.** Install To Steam with full box art, and Big Picture Mode for the TV.
- **ARM Linux too.** Decomp Buddy runs on 64-bit ARM Linux computers and handhelds, and over 200 games have an ARM Linux version (Browse → Runs On → Linux (ARM)).
- **Open source** (GPL-3.0), in six languages, and nothing about you leaves your computer unless you say so.

## Screenshots

| | |
|---|---|
| ![A game's page: box art, release date, downloads, version and GitHub stars, a How To Set Up card and What It Adds badges](docs/screenshots/game-page.png) **A game's page** - what it needs, how to set it up, and what it adds. | ![Installed Games: box art for every installed game, each with Play Game, Go To Folder and Uninstall Game buttons](docs/screenshots/installed-games.png) **Installed Games** - play, update, back up saves, add to Steam. |
| ![Kirby AI answering a question about which game to play, using games from the catalog](docs/screenshots/ask-kirby.png) **Kirby AI** - ask what to play or how to set something up. | ![What Should I Play: picks for Nintendo 64 games that are complete and played alone](docs/screenshots/what-should-i-play.png) **What Should I Play** - a few questions, a few good picks. |
| ![Big Picture Mode: large box art tiles for the TV, built for a controller](docs/screenshots/big-picture-mode.png) **Big Picture Mode** - for the TV or Steam Deck. | ![Coming Soon: games people are decompiling or porting that don't have a download yet](docs/screenshots/coming-soon.png) **Coming Soon** - tap Notify Me and hear the day it's playable. |
| ![Games You May Like: suggestions grouped under the games you already have](docs/screenshots/games-you-may-like.png) **Games You May Like** - picked from what you've installed. | ![Make It Yours in Settings: accent color, background picture, background music and layout choices](docs/screenshots/make-it-yours.png) **Make It Yours** - your colors, background and music. |

Screenshots are taken by `scripts/screenshots.sh` from the real app, hidden, on made-up demo data.

## What it does

### Keeps every game online

Projects keep disappearing from GitHub and other hosts, and their downloads go with them. So Decomp Buddy keeps its own copy of every game's files, newest and older versions, and downloads them from there.

- **Checked every time.** Each file is checked against the one I scanned for malware. If my copy can't be reached, the app uses the project's own download instead.
- **Games stay listed after their project is removed**, as long as I hold a scanned copy.
- **Source code too.** Each project's source code is saved as well, including Coming Soon projects that don't have a download yet.
- **[Taken Down](https://decompbuddy.com/taken-down)** on the website lists projects removed by a legal notice, with a link to the notice and to my copy when I have one.

### Installing

- **Download Selected Games.** Tick games in Browse, press one button, choose your own copy of each, and they're all set up at once.
- **Install With Decomp Buddy.** Every game on [decompbuddy.com](https://decompbuddy.com/games) has an Install button that opens it straight in the app.
- **Finds your Steam, GOG and Epic games.** PC remakes fill in the files they need from the copy you already own. They're copied, never moved, so the game still works in Steam.
- **Install Doctor.** When a game won't start, it checks the usual reasons (missing files, the wrong game file, a Mac blocking it, missing Windows parts, graphics errors) and gives you a button for each fix.
- **Best Version For You.** If players say a game's newest version doesn't start, Decomp Buddy installs the last version that ran well, until a fixed one comes out.
- **Console ports.** Homebrew ports for Xbox 360, Switch, Wii U, PS Vita, 3DS and more: Decomp Buddy downloads the scanned file, unpacks it, and gives you the project's steps for copying it to your console. Android ports go onto a phone, handheld or Meta Quest over a USB cable.
- **Any GitHub link works too.** Paste a project that isn't in the catalog into **Install From GitHub**. With your own AI key (Claude, any OpenAI-compatible service, Apple Intelligence on a Mac, or a free local model through Ollama) Decomp Buddy reads that project and sets it up.

### Finding your next game

- **Sort and filter Browse.** Popular, Newest, Recently Updated, Most GitHub Stars or A-Z, plus switches for Easy Setup, Multiplayer, Plays Great and Hide AI-Assisted.
- **What It Adds badges.** 60 FPS, Widescreen, HD, Ray Tracing, Mods, Online Play and Local Multiplayer, each one taken from the project's own README.
- **Game pages** with release date, downloads, version and GitHub stars, a How To Set Up card, an AI-Assisted label when the project says so, and Other Ports and More Like This.
- **Safety Report** on every game: when its download was scanned, who uploaded it, and its license.
- **How It Runs.** After you play, one click tells everyone how the game ran, and every game page shows what players reported.
- **Kirby AI.** Ask what to play, what a game needs, or how to set it up. It answers from the catalog, and your questions aren't saved.
- **Search by other names**, like a game's title in another language or region.

### Your games

- **Installed Games** has three buttons on every game: Play Game, Go To Folder and Uninstall Game. Saves, mods, updates and the rest live under More…
- **Saves** are backed up before every update, and every backup can be restored.
- **Keep Old Versions** (the last 2, the last 1, or none) and **Roll Back** with one click.
- **Mods**, including browsing Thunderstore for games that use it.
- **Move To Another Folder**, saves included, to any folder or drive.
- **About This Game.txt** in every game folder says which version it is, who made it and where its updates come from.

### Fast, and it works offline

Browse opens in a moment, even the very first time: the app downloads one finished catalog, and a copy comes inside the app. Offline or on bad Wi-Fi, Browse and Coming Soon open on their saved lists and update quietly when the internet comes back. **Save All Covers For Offline** keeps every cover on your computer.

## Your game files

Decomp Buddy downloads the ports, never the games themselves. You bring a copy of the game you own, and Decomp Buddy checks it's the one the project needs.

## Community

- **[r/DecompBuddy](https://www.reddit.com/r/DecompBuddy)** is the best place to reach me: bug reports, game requests, setup help and what's coming next. Bug reports usually get fixed the same day.
- **[Discord](https://discord.gg/3eAH5qP7Fd)** for chatting.
- **[GitHub Issues](https://github.com/TanookiStudios/decomp-buddy/issues)** work too.
- Every version's changes are at [decompbuddy.com/changelog](https://decompbuddy.com/changelog).

## For developers

```bash
npm install
npm start      # run the app
npm test       # run the tests
```

```bash
node cli.js <catalog repo url>                                # set up one game from the command line, using its published plan
DECOMP_PROVIDER=ollama DECOMP_MODEL=… node cli.js <url>       # any other repo, with a local model
```

`./scripts/release.sh` builds the Mac (signed and notarized), Windows and Linux apps and uploads them to this repository's Releases. `./scripts/screenshots.sh` retakes the pictures above.

## License

Decomp Buddy is free software: you can redistribute it and/or modify it under the terms of the
GNU General Public License as published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version. See [LICENSE](LICENSE).

In plain words: use it, study it, change it, share it. If you share a changed version - free or
paid - you have to share your full source under this same license too.

**The name and logo are not part of that.** "Decomp Buddy", the Decomp Buddy icon and "Tanooki
Studios" belong to Tanooki Studios LLC. A fork is welcome, under its own name and icon.

Bundled third-party code keeps its own license: RomPatcher.js (MIT, `src/vendor/rom-patcher/LICENSE`),
Bricolage Grotesque and IBM Plex Mono (SIL Open Font License, `renderer/fonts/`).

~ Maddie

**Website:** [decompbuddy.com](https://decompbuddy.com) · **GitHub:** [github.com/TanookiStudios/decomp-buddy](https://github.com/TanookiStudios/decomp-buddy)

---

**Reddit:** [r/DecompBuddy](https://www.reddit.com/r/DecompBuddy) · **Discord:** [discord.gg/3eAH5qP7Fd](https://discord.gg/3eAH5qP7Fd)
