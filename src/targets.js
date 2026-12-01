// What we're building the game folder for. The host app can target any of them;
// the AI is told which one so it picks the right release asset.

// Consoles a homebrew port can run on. platform: the name on catalog cards and filters.
// ext: a file type only that console runs, which settles it. name: the console named in a file name, which doesn't -
// PC recomps of Xbox 360 or PSP games name the original console all the time ("Spider-Man.3.Xbox.360.Recomp.zip"),
// so a named console is only a hint the sorter confirms from the README.
// sdLayout: where Copy To SD Card puts a game on that console's SD card (src/sdcard.js): every file goes in dir
// ({name} = the game), except the file types in ext, which go to their own folder (a 3DS .cia to cias/ for FBI).
// null: that console doesn't take games from an SD card (USB, hard drive, disc), so there's no button.
export const CONSOLES = {
  "xbox360":    { label: "Xbox 360",        platform: "Xbox 360",    how: "a modded RGH/JTAG Xbox 360 running homebrew from a USB stick or its hard drive", ext: /\.xex$/i, name: /xbox[-_. ]?360|(^|[^a-z0-9])x360([^a-z0-9]|$)|xenon/i, sdLayout: null },
  "xbox":       { label: "Original Xbox",   platform: "Xbox",        how: "a softmodded or modchipped original Xbox", ext: /\.xbe$/i, name: /(^|[^a-z])og[-_ ]?xbox|xbox[-_ ]?(og|classic)/i, sdLayout: null },
  "xboxseries": { label: "Xbox Series X|S", platform: "Xbox Series", how: "an Xbox One or Series X|S in Developer Mode", ext: /\.never$/, name: /xbox[-_ ]?(series|sx|one)|xboxsx|(^|[^a-z])xbsx([^a-z]|$)/i, sdLayout: null },
  "switch":     { label: "Nintendo Switch", platform: "Switch",      how: "a Switch running custom firmware, files copied to its SD card", ext: /\.(nro|nsp|xci)$/i, name: /switch/i, sdLayout: { dir: "switch/{name}" } },
  "wiiu":       { label: "Wii U",           platform: "Wii U",       how: "a Wii U running Aroma or Tiramisu, files copied to its SD card", ext: /\.(wuhb|rpx|wua)$/i, name: /wii[-_ ]?u/i, sdLayout: { dir: "wiiu/apps/{name}" } },
  "wii":        { label: "Wii",             platform: "Wii",         how: "a Wii with the Homebrew Channel, files copied to its SD card", ext: /\.(dol|wad)$/i, name: /(^|[^a-z])wii(?![-_ ]?u)([^a-z]|$)/i, sdLayout: { dir: "apps/{name}", ext: { wad: "wad" } } },
  "gamecube":   { label: "GameCube",        platform: "GameCube",    how: "a GameCube running Swiss or another homebrew loader", ext: /\.gci$/i, name: /gamecube|(^|[^a-z])ngc([^a-z]|$)/i, sdLayout: null },
  "3ds":        { label: "Nintendo 3DS",    platform: "3DS",         how: "a 3DS running custom firmware, files copied to its SD card", ext: /\.(3dsx|cia)$/i, name: /3ds/i, sdLayout: { dir: "3ds/{name}", ext: { cia: "cias" } } },
  "nds":        { label: "Nintendo DS",     platform: "DS",          how: "a DS flash cart or a DSi/3DS running homebrew", ext: /\.nds$/i, name: /(^|[^a-z])nds([^a-z]|$)/i, sdLayout: { dir: "{name}" } },
  "vita":       { label: "PS Vita",         platform: "PS Vita",     how: "a PS Vita running HENkaku, installed with VitaShell", ext: /\.vpk$/i, name: /vita/i, sdLayout: { dir: "data/{name}", ext: { vpk: "vpk" } } },
  "psp":        { label: "PSP",             platform: "PSP",         how: "a PSP running custom firmware, copied to its memory stick", ext: /\.pbp$/i, name: /(^|[^a-z])psp([^a-z]|$)/i, sdLayout: { dir: "PSP/GAME/{name}" } },
  "ps2":        { label: "PlayStation 2",   platform: "PS2",         how: "a PS2 running FreeMcBoot or another homebrew loader", ext: /\.never$/, name: /(^|[^a-z0-9])ps2([^a-z0-9]|$)/i, sdLayout: null },
  "ps3":        { label: "PlayStation 3",   platform: "PS3",         how: "a PS3 running custom firmware or HEN, installed as a .pkg", ext: /\.never$/, name: /(^|[^a-z0-9])ps3([^a-z0-9]|$)/i, sdLayout: null },
  "psvr":       { label: "PlayStation VR",  platform: "PSVR",        how: "a jailbroken PS4 or PS5 with a PlayStation VR headset plugged in, installed as a homebrew .pkg", ext: /\.never$/, name: /psvr/i, sdLayout: null },
  "ps4":        { label: "PlayStation 4",   platform: "PS4",         how: "a jailbroken PS4, installed as a .pkg", ext: /\.never$/, name: /(^|[^a-z0-9])ps4([^a-z0-9]|$)/i, sdLayout: null },
  "dreamcast":  { label: "Dreamcast",       platform: "Dreamcast",   how: "a Dreamcast, burned to a disc or loaded from an SD card or GDEMU", ext: /\.cdi$/i, name: /dreamcast/i, sdLayout: null },
  // .elf and .pkg are PS2/Wii/Mac files too, so only the name says PS5.
  "ps5":        { label: "PlayStation 5",   platform: "PS5",         how: "a jailbroken PS5 running etaHEN: an .elf sent with its payload loader, or a .pkg installed from its package installer", ext: /\.never$/, name: /(^|[^a-z0-9])ps5([^a-z0-9]|$)/i, sdLayout: null },
  // PS1 homebrew is a PS-X .exe or a disc image (.bin/.cue/.chd), all shared with PCs or other consoles. A name ending
  // ".ps1" is a PowerShell script, not a PS1 game.
  "ps1":        { label: "PlayStation",     platform: "PS1",         how: "a PlayStation running a homebrew loader (Unirom, FreePSXBoot, a modchip or an ODE), or a burned disc", ext: /\.never$/, name: /(^|[^a-z0-9])(ps1|psx|psone)(?![a-z0-9])(?!$)/i, sdLayout: null },
  "n64":        { label: "Nintendo 64",     platform: "N64",         how: "a Nintendo 64 with a flash cart (EverDrive 64, SummerCart64), the file copied to the cart's SD card", ext: /\.(z64|n64|v64)$/i, name: /(^|[^a-z0-9])n64([^a-z0-9]|$)|nintendo[-_. ]?64/i, sdLayout: { dir: "{name}" } },
  "gba":        { label: "Game Boy Advance", platform: "GBA",        how: "a Game Boy Advance (or a DS) with a flash cart, the .gba file copied to the cart's SD card", ext: /\.gba$/i, name: /(^|[^a-z0-9])gba([^a-z0-9]|$)/i, sdLayout: { dir: "{name}" } },
  "portmaster": { label: "Retro Handheld (PortMaster)", platform: "Retro Handheld", how: "a Linux retro handheld with PortMaster (Miyoo, TrimUI, Anbernic RG/RGB, Retroid running Linux and similar), the port copied to the ports folder of its SD card", ext: /\.never$/, name: /portmaster|miyoo|trimui|anbernic|retroid/i, sdLayout: { dir: "ports/{name}" } },
  "3do":        { label: "3DO",             platform: "3DO",         how: "a 3DO, burned to a disc or loaded from an optical drive emulator", ext: /\.never$/, name: /(^|[^a-z0-9])3do([^a-z0-9]|$)/i, sdLayout: null },
  "atarist":    { label: "Atari ST",        platform: "Atari ST",    how: "an Atari ST (or STE, Falcon), from a floppy disk image or a hard drive / SD card adapter", ext: /\.(st|msa|stx)$/i, name: /atari[-_. ]?st(?![a-z])/i, sdLayout: null },
  "uefi":       { label: "UEFI (Boots From USB)", platform: "UEFI",  how: "any 64-bit PC that boots from a USB stick: the .efi file copied to EFI/BOOT/BOOTX64.EFI on a FAT32 stick, then the PC started from that stick", ext: /\.efi$/i, name: /(^|[^a-z0-9])uefi([^a-z0-9]|$)/i, sdLayout: null },
  "x16":        { label: "Commander X16",   platform: "Commander X16", how: "a Commander X16, the files copied to its SD card and loaded from BASIC", ext: /\.never$/, name: /commander[-_. ]?x16|(^|[^a-z0-9])x16([^a-z0-9]|$)/i, sdLayout: { dir: "{name}" } },
  "numworks":   { label: "NumWorks Calculator", platform: "NumWorks", how: "a NumWorks calculator, the .nwa app sent to it over USB from the NumWorks website", ext: /\.nwa$/i, name: /numworks/i, sdLayout: null },
  // Apple doesn't let other apps install on an iPhone, iPad or Vision Pro: the .ipa is downloaded for the player to
  // sideload. A visionOS .ipa names it, so it's checked first.
  "visionpro":  { label: "Apple Vision Pro", platform: "Vision Pro", how: "an Apple Vision Pro, the .ipa sideloaded with your own free Apple Account", ext: /^(?=.*(vision[-_. ]?(os|pro)|xros)).*\.ipa$/i, name: /vision[-_. ]?(os|pro)|xros/i, sdLayout: null, steps: [
    "You need a Mac. Turn on Developer Mode on the Vision Pro: Settings > Privacy & Security > Developer Mode (it restarts).",
    "Pair it with the Mac: on the Vision Pro open Settings > General > Remote Devices; on the Mac open Xcode (free from the App Store), choose Window > Devices and Simulators, pick the Vision Pro and enter the code it shows.",
    "Install a sideloading app that signs with your own Apple Account and supports Vision Pro (the project's page names the one it uses), then add the .ipa from this folder with it.",
    "The first time it opens, the Vision Pro asks you to trust the developer: Settings > General > VPN & Device Management, pick your Apple Account, Trust.",
    "With a free Apple Account the app stops opening after 7 days: install it again the same way to keep playing.",
  ] },
  "ios":        { label: "iPhone Or iPad",  platform: "iOS",         how: "an iPhone or iPad, the .ipa sideloaded with AltStore or SideStore using your own free Apple Account", ext: /\.ipa$/i, name: /(^|[^a-z0-9])(ios|iphone|ipad|ipados)([^a-z0-9]|$)/i, sdLayout: null, steps: [
    "On a Mac or Windows PC, download AltServer from altstore.io and open it. (SideStore, from sidestore.io, works too and needs the computer only once; its own guide walks you through it.)",
    "Plug the iPhone or iPad into the computer with its cable. Unlock it and tap Trust if it asks.",
    "In AltServer's menu (the menu bar on a Mac, the taskbar tray on Windows) choose Install AltStore and pick your iPhone or iPad. Sign in with your Apple Account when AltServer asks: it goes only to Apple, never to Decomp Buddy.",
    "On the iPhone or iPad: Settings > General > VPN & Device Management, tap your Apple Account, then Trust. On iOS 16 or newer also turn on Settings > Privacy & Security > Developer Mode and let it restart.",
    "Copy the .ipa file from this folder to the iPhone or iPad (AirDrop or iCloud Drive), open AltStore, go to My Apps, tap + and pick the .ipa.",
    "With a free Apple Account the game stops opening after 7 days: open AltStore while the computer running AltServer is on the same Wi-Fi to refresh it. Up to 3 sideloaded apps at a time.",
  ] },
};
// "an Xbox", "an iPhone", but "a UEFI" (said "you-eefee").
export const an = (w) => `${/^(?!UEFI)[AEIOUXi]/.test(w) ? "an" : "a"} ${w}`;
// The console a file type proves, or null.
export const consoleOfAsset = (name) => Object.entries(CONSOLES).find(([, c]) => c.ext.test(String(name)))?.[0] || null;
// A console a file name mentions (a hint only, see above), or null.
export const consoleNamedIn = (name) => Object.entries(CONSOLES).find(([, c]) => c.name.test(String(name)))?.[0] || null;
export const CONSOLE_PLATFORMS = Object.values(CONSOLES).map((c) => c.platform);

export const TARGETS = {
  "windows":       { label: "Windows PC",          prompt: "Windows x64",                     assetKey: "windows",       buildDoc: "BUILD ON PC.txt",    where: "the PC",        os: "windows", arch: "x64",   kind: "desktop" },
  "windows-arm64": { label: "Windows PC (ARM)",    prompt: "Windows on ARM64 (Snapdragon)",   assetKey: "windows-arm64", buildDoc: "BUILD ON PC.txt",    where: "the PC",        os: "windows", arch: "arm64", kind: "desktop" },
  "macos-arm64":   { label: "Mac (Apple Silicon)", prompt: "macOS on Apple Silicon (arm64)",  assetKey: "macos-arm64",   buildDoc: "BUILD ON MAC.txt",   where: "your Mac",      os: "macos",   arch: "arm64", kind: "desktop" },
  "macos-x64":     { label: "Mac (Intel)",         prompt: "macOS on Intel (x86_64)",         assetKey: "macos-x64",     buildDoc: "BUILD ON MAC.txt",   where: "your Mac",      os: "macos",   arch: "x64", kind: "desktop" },
  "linux":         { label: "Linux",               prompt: "Linux x64",                       assetKey: "linux",         buildDoc: "BUILD ON LINUX.txt", where: "your Linux PC", os: "linux",   arch: "x64", kind: "desktop" },
  "linux-arm64":   { label: "Linux (ARM)",         prompt: "Linux on ARM64 (aarch64)",        assetKey: "linux-arm64",   buildDoc: "BUILD ON LINUX.txt", where: "your Linux PC", os: "linux",   arch: "arm64", kind: "desktop" },
  // Devices: the game is an Android app (.apk) staged in the Library, then installed over USB with adb (src/adb.js).
  "android":       { label: "Android Phone Or Handheld", prompt: "an Android phone or handheld (an .apk installed over USB)", assetKey: "android", buildDoc: "BUILD THE APP.txt", where: "your phone", os: "android", arch: "arm64", kind: "device" },
  "quest":         { label: "Meta Quest",          prompt: "a Meta Quest VR headset (an Android .apk sideloaded over USB)", assetKey: "quest", buildDoc: "BUILD THE APP.txt", where: "your headset", os: "quest", arch: "arm64", kind: "device" },
  "pico":          { label: "Pico Headset",        prompt: "a Pico VR headset (an Android .apk sideloaded over USB)", assetKey: "pico", buildDoc: "BUILD THE APP.txt", where: "your headset", os: "pico", arch: "arm64", kind: "device" },
  // Consoles: homebrew ports. Decomp Buddy downloads and unpacks the scanned file into Console Games with the project's
  // own steps for getting it onto the console (USB stick, SD card, FTP); it can't install onto a console itself.
  ...Object.fromEntries(Object.entries(CONSOLES).map(([id, c]) => [id, { label: c.label, prompt: `${c.label} homebrew (${c.how})`, assetKey: id, buildDoc: `HOW TO PUT IT ON YOUR ${c.label.toUpperCase()}.txt`, where: `your ${c.label}`, os: id, arch: "", kind: "console", platform: c.platform }])),
};

// Which computer a target's builds are listed under on catalog cards (Windows / macOS / Linux).
export const PLATFORM_OF_TARGET = Object.fromEntries(Object.entries(TARGETS).map(([id, t]) => [id, id === "linux-arm64" ? "Linux (ARM)" : t.platform || { windows: "Windows", macos: "macOS", linux: "Linux", android: "Android", quest: "Meta Quest", pico: "Pico" }[t.os]]));
// ARM Linux builds are their own platform: an x64 Linux build doesn't run there, so "Linux" alone would promise too much.
// An ARM target without its own published plan uses the x64 one: Windows on ARM runs x64 programs, and on
// ARM Linux setup swaps in the release's aarch64 file when there is one (armSibling).
export const PLAN_FALLBACK = { "macos-x64": "macos-arm64", "windows-arm64": "windows", "linux-arm64": "linux" };

export const targetOf = (id) => TARGETS[id] || TARGETS.windows;
export const isDeviceTarget = (id) => TARGETS[id]?.kind === "device";
export const isConsoleTarget = (id) => TARGETS[id]?.kind === "console";
export const hostTarget = (platform = process.platform, arch = process.arch) => platform === "win32" ? (arch === "arm64" ? "windows-arm64" : "windows")
  : platform === "linux" ? (arch === "arm64" ? "linux-arm64" : "linux") : arch === "arm64" ? "macos-arm64" : "macos-x64";

// Does a target run on the machine the app is on? Intel Mac builds run on Apple Silicon (Rosetta) and x64 Windows
// builds on Windows on ARM (Prism); x64 Linux builds don't run on ARM Linux.
export function targetIsHost(id, platform = process.platform, arch = process.arch) {
  const t = TARGETS[id]; if (!t || t.kind !== "desktop") return false;
  const hostOs = { win32: "windows", darwin: "macos", linux: "linux" }[platform];
  if (t.os !== hostOs) return false;
  return hostOs !== "linux" || t.arch === (arch === "arm64" ? "arm64" : "x64");
}

import os from "node:os";
import path from "node:path";
export const defaultInstallDir = () => path.join(os.homedir(), "Games", "Decomp Buddy");
export const defaultTransferDir = () => path.join(os.homedir(), "Downloads", process.platform === "win32" ? "Transfer to Mac or Linux" : "Transfer to PC");

// Does an asset filename obviously belong to another platform than the target? (Hard guard behind the AI.)
// Devices take an .apk only. A Quest takes any .apk (plain Android apps run in a window there); when a release has
// several, the planner is told to prefer the one naming quest/oculus/vr (src/plan.js). A phone refuses VR builds.
// A Pico takes any .apk except one naming the Quest, and a Quest any except one naming the Pico.
const VR_BUILD = /quest|oculus|openxr|pico|(^|[^a-z])(vr|xr)([^a-z]|$)/;
export function assetMismatch(name, id) {
  const n = String(name).toLowerCase();
  if (isDeviceTarget(id)) return !/\.apk$/.test(n) ? "a computer build (a device needs an .apk)" : id === "android" && VR_BUILD.test(n) ? "a VR headset build"
    : id === "pico" && /quest|oculus/.test(n) ? "a Meta Quest build" : id === "quest" && /pico/.test(n) ? "a Pico build" : null;
  // A console takes a file for that console; one naming another console (or plainly a computer/phone build) is refused.
  // An iPhone, iPad or Vision Pro can only sideload an .ipa.
  if ((id === "ios" || id === "visionpro") && !/\.ipa$/.test(n)) return consoleOfAsset(n) ? `${an(CONSOLES[consoleOfAsset(n)].label)} build` : "not an .ipa (Apple devices only sideload an .ipa)";
  if (isConsoleTarget(id)) { const c = consoleOfAsset(n) || (consoleNamedIn(n) !== id && consoleNamedIn(n)); return c && c !== id ? `${an(CONSOLES[c].label)} build` : !c && /\.apk$|\.exe$|\.msi$|\.dmg$|\.appimage$|\.deb$/.test(n) ? "a computer or phone build" : null; }
  if (/\.apk$/.test(n)) return "an Android app";
  if (consoleOfAsset(n)) return `${an(CONSOLES[consoleOfAsset(n)].label)} build`;
  const isWin = /(?<!dar)win(dows|64|32)?[-_.]|\.exe$|\.msi$/.test(n) || /-win\b/.test(n);
  const isMac = /mac(os)?|darwin|\.dmg$|\.pkg$/.test(n);
  const isLinux = /linux|\.appimage$|\.deb$|\.rpm$|\.tar\.zst$/.test(n);
  if (id === "windows" && (isMac || isLinux) && !isWin) return "a Mac/Linux build";
  if (id.startsWith("macos") && (isWin || isLinux) && !isMac) return "a Windows/Linux build";
  if (id === "linux" && (isWin || isMac) && !isLinux) return "a Windows/Mac build";
  if (id === "macos-arm64" && isMac && /x64|x86_64|intel/.test(n) && !/arm64|aarch64|universal/.test(n)) return "an Intel Mac build";
  if (id === "macos-x64" && isMac && /arm64|aarch64|apple[-_]?silicon/.test(n) && !/x64|x86_64|universal/.test(n)) return "an Apple Silicon build";
  if (id === "linux-arm64" && isLinux && /x86[-_]64|amd64|\bx64\b|i[36]86/.test(n) && !/arm64|aarch64/.test(n)) return "an x64 Linux build";
  if ((id === "linux" || id === "windows") && /arm64|aarch64/.test(n) && !/x64|x86[-_]64|amd64|universal/.test(n)) return "an ARM build";
  return null;
}

// On ARM Linux: the aarch64 file released beside a planned x86_64 one (same name, other CPU), if there is one.
export function armSibling(assets, name) {
  const want = [/x86[-_]64/i, /amd64/i, /\bx64\b/i].flatMap((re) => re.test(name) ? ["aarch64", "arm64"].map((a) => name.replace(re, a).toLowerCase()) : []);
  return (assets || []).find((a) => want.includes(a.name.toLowerCase())) || null;
}

// The ARM Linux file of a release whose x64 Linux file is `name`: the same name with the other CPU, else the one
// 64-bit ARM Linux download that starts like it and is packed the same way ("Game-Linux.tar.gz" -> "Game-Linux-ARM64.tar.gz").
// Servers, tools, debug files, handheld-launcher bundles and distro packages don't count; only a single clear pick does.
const ARM64 = /aarch64|arm64/i, NOT_A_GAME = /server|debug|symbol|zsync|sha(1|256|512)?$|\.sig$|\.asc$|\.json$|tool|makeobj|portmaster|steam[-_ ]?frame|rpi|raspberry|source|src|android|\.apk$|mac|osx|darwin|apple|\.dmg$|win|\.exe$|switch|vita|ios|\.ipa$|quest|\.deb$|\.rpm$|flatpak/i;
const packing = (n) => (String(n).toLowerCase().match(/\.(appimage|zip|7z|tar\.gz|tgz|tar\.xz|tar\.bz2|tar\.zst)$/) || ["", ""])[1].replace("tgz", "tar.gz");
const stem = (n) => String(n).toLowerCase().match(/^[a-z0-9]+/)?.[0] || "";
export function armTwin(assets, name) {
  const exact = armSibling(assets, name); if (exact) return exact;
  if (ARM64.test(name)) return null; // already an ARM file: nothing to swap
  const hits = (assets || []).filter((a) => ARM64.test(a.name) && !NOT_A_GAME.test(a.name) && stem(a.name) === stem(name) && packing(a.name) === packing(name)
    && (/linux|appimage/i.test(a.name) || packing(name) === "appimage"));
  return hits.length === 1 ? hits[0] : null;
}

// A Steam Deck in Gaming Mode (Steam runs apps inside gamescope there).
export const inGamingMode = (env = process.env) => env.SteamDeck === "1" && (env.XDG_CURRENT_DESKTOP === "gamescope" || !!env.GAMESCOPE_WAYLAND_DISPLAY || env.SteamGamepadUI === "1");
