# Store listings

`node scripts/packages.mjs [version]` writes these from a published GitHub release (checksums from GitHub, nothing
downloaded). release.sh runs it after every release. Sending them is public, under Tanooki Studios: Maddie approves
each one first (her rule, 28 Oct 2026).

Live since 2 Dec 2026 (0.37.0, at Maddie's "send them"): Homebrew tap and Scoop bucket repos exist and are updated by
pushing the new file; winget's first request was https://github.com/microsoft/winget-pkgs/pull/495334.

- winget/ -> a pull request to microsoft/winget-pkgs (copy manifests/t/TanookiStudios/DecompBuddy/<version>/).
- homebrew/ -> the repo TanookiStudios/homebrew-tap (Casks/decomp-buddy.rb). Users: `brew tap tanookistudios/tap`, `brew trust tanookistudios/tap` (newer Homebrew asks), `brew install --cask decomp-buddy`.
  Checked with `brew style` and `brew audit --cask --online` (passes; the main Homebrew list needs 75+ stars).
- scoop/ -> the repo TanookiStudios/scoop-bucket (bucket/decomp-buddy.json). Users: `scoop bucket add tanooki
  https://github.com/TanookiStudios/scoop-bucket` then `scoop install decomp-buddy`.
- Steam Deck plugin: ~/Documents/GitHub/decky-decomp-buddy -> its own repo, then a pull request to
  SteamDeckHomebrew/decky-plugin-database.
