#!/bin/zsh
# Builds the plugin and packs it the way Decky Loader installs it: dist/Decomp Buddy.zip with one "Decomp Buddy" folder.
# Not submitted to any store - that's a separate step Maddie approves.
set -eu
cd "$(dirname "$0")"
[[ -d node_modules ]] || npm install --no-audit --no-fund
npx tsc --noEmit -p .   # type check first: rollup alone lets type errors through
npx rollup -c
W=$(mktemp -d); P="$W/Decomp Buddy"; mkdir -p "$P/dist"
cp dist/index.js "$P/dist/"; cp main.py plugin.json package.json LICENSE README.md "$P/"
rm -f "dist/Decomp Buddy.zip"; (cd "$W" && zip -qr - "Decomp Buddy") > "dist/Decomp Buddy.zip"; rm -rf "$W"
unzip -l "dist/Decomp Buddy.zip"
