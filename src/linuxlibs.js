// Linux Parts Installer: which shared libraries a Linux game is missing (from `ldd` or from what it printed), and the
// one command that installs them on this kind of Linux. Decomp Buddy only shows the command with a Copy button; it
// never runs sudo itself.

// "libSDL2-2.0.so.0 => not found" lines from ldd.
export const parseLdd = (text) => [...new Set([...String(text || "").matchAll(/^\s*(\S+\.so[\w.+-]*)\s+=>\s+not found/gm)].map((m) => m[1]))];

// "error while loading shared libraries: libfoo.so.1: cannot open shared object file" (the loader), and AppImage's
// "dlopen(): error loading libfuse.so.2".
export const missingFromLog = (text) => [...new Set([...String(text || "").matchAll(/(?:error while loading shared libraries|error loading):?\s+(lib[\w.+-]*\.so[\w.]*)/g)].map((m) => m[1].replace(/[.:]+$/, "")))];

// soname (up to ".so") -> the package that has it on Debian/Ubuntu, Fedora, Arch. A list means the name changed between
// releases (newest first): the computer's own package manager says which one it has. Checked against real Ubuntu 24.04,
// Debian 13, Fedora 45 and Arch repositories on 30 Nov 2026 (SDL2 became sdl2-compat, zlib zlib-ng-compat, libzip4 libzip5).
const LIBS = {
  "libSDL2-2.0": ["libsdl2-2.0-0", ["sdl2-compat", "SDL2"], ["sdl2-compat", "sdl2"]],
  "libSDL3": ["libsdl3-0", "SDL3", "sdl3"],
  "libSDL2_mixer-2.0": ["libsdl2-mixer-2.0-0", "SDL2_mixer", "sdl2_mixer"],
  "libSDL2_image-2.0": ["libsdl2-image-2.0-0", "SDL2_image", "sdl2_image"],
  "libSDL2_ttf-2.0": ["libsdl2-ttf-2.0-0", "SDL2_ttf", "sdl2_ttf"],
  "libSDL2_net-2.0": ["libsdl2-net-2.0-0", "SDL2_net", "sdl2_net"],
  "libGLEW": ["libglew2.2", "glew", "glew"],
  "libGL": ["libgl1", "mesa-libGL", "libglvnd"],
  "libEGL": ["libegl1", "mesa-libEGL", "libglvnd"],
  "libGLU": ["libglu1-mesa", "mesa-libGLU", "glu"],
  "libvulkan": ["libvulkan1", "vulkan-loader", "vulkan-icd-loader"],
  "libopenal": ["libopenal1", "openal-soft", "openal"],
  "libasound": ["libasound2", "alsa-lib", "alsa-lib"],
  "libpulse": ["libpulse0", "pulseaudio-libs", "libpulse"],
  "libpng16": ["libpng16-16", "libpng", "libpng"],
  "libz": ["zlib1g", ["zlib-ng-compat", "zlib"], "zlib"],
  "libbz2": ["libbz2-1.0", "bzip2-libs", "bzip2"],
  "libfreetype": ["libfreetype6", "freetype", "freetype2"],
  "libX11": ["libx11-6", "libX11", "libx11"],
  "libXrandr": ["libxrandr2", "libXrandr", "libxrandr"],
  "libXi": ["libxi6", "libXi", "libxi"],
  "libXcursor": ["libxcursor1", "libXcursor", "libxcursor"],
  "libXinerama": ["libxinerama1", "libXinerama", "libxinerama"],
  "libgtk-3": ["libgtk-3-0", "gtk3", "gtk3"],
  "libfuse": ["libfuse2", "fuse-libs", "fuse2"],
  "libcurl": ["libcurl4", "libcurl", "curl"],
  "libssl": ["libssl3", "openssl-libs", "openssl"],
  "libcrypto": ["libssl3", "openssl-libs", "openssl"],
  "libstdc++": ["libstdc++6", "libstdc++", "gcc-libs"],
  "libsndfile": ["libsndfile1", "libsndfile", "libsndfile"],
  "libzip": [["libzip5", "libzip4"], "libzip", "libzip"],
  "libdecor-0": ["libdecor-0-0", "libdecor", "libdecor"],
};
const FAMILY_COL = { apt: 0, dnf: 1, pacman: 2, "rpm-ostree": 1 };
const INSTALL = { apt: "sudo apt install", dnf: "sudo dnf install", pacman: "sudo pacman -S --needed", "rpm-ostree": "rpm-ostree install" };

// /etc/os-release -> which package manager, and whether the system can't be changed (SteamOS).
export function linuxFamily(osRelease) {
  const v = Object.fromEntries([...String(osRelease || "").matchAll(/^(\w+)=["']?([^"'\n]*)/gm)].map((m) => [m[1], m[2].toLowerCase()]));
  const ids = [v.ID, ...(v.ID_LIKE || "").split(/\s+/)].filter(Boolean);
  const name = v.NAME ? String(osRelease).match(/^NAME=["']?([^"'\n]*)/m)[1] : "Linux";
  if (ids[0] === "steamos") return { family: null, readOnly: true, name };
  if (["bazzite", "silverblue", "kinoite"].includes(ids[0]) || ["silverblue", "kinoite"].includes(v.VARIANT_ID)) return { family: "rpm-ostree", readOnly: false, name };
  const family = ids.some((i) => ["debian", "ubuntu"].includes(i)) ? "apt" : ids.some((i) => ["fedora", "rhel", "centos"].includes(i)) ? "dnf" : ids.some((i) => i === "arch") ? "pacman" : null;
  return { family, readOnly: false, name };
}

// The packages for some missing libraries on one family, and the libraries nobody knows the package for.
export function packagesFor(libs, family, has) {
  const col = FAMILY_COL[family], pkgs = new Set(), unknown = [];
  for (const lib of libs) {
    const row = LIBS[String(lib).replace(/\.so.*$/, "")];
    if (!row || col === undefined) { unknown.push(lib); continue; }
    // With has(): only a name this computer's package manager knows (none, e.g. SDL3 on Ubuntu 24.04 = say so, don't guess).
    const names = [].concat(row[col]), pick = has ? names.find((n) => has(n)) : names[0];
    if (pick) pkgs.add(pick); else unknown.push(lib);
  }
  return { pkgs: [...pkgs], unknown };
}

// What the Check panel shows: the command to copy, or why there isn't one.
// has(pkg): whether this computer's package manager knows that name (packageQuery), to pick between renamed packages.
export function partsAdvice(libs, osRelease, { has } = {}) {
  if (!libs.length) return null;
  const { family, readOnly, name } = linuxFamily(osRelease);
  if (readOnly) return { libs, readOnly: true, name, command: null, unknown: libs };
  const { pkgs, unknown } = packagesFor(libs, family, has);
  return { libs, readOnly: false, name, family, command: pkgs.length ? `${INSTALL[family]} ${pkgs.join(" ")}` : null, unknown };
}

// The command that asks a package manager whether it has a package (exit 0 = yes), for partsAdvice's has().
export function packageQuery(osRelease, pkg) {
  const { family } = linuxFamily(osRelease);
  return { apt: ["apt-cache", ["show", pkg]], dnf: ["dnf", ["-q", "info", pkg]], pacman: ["pacman", ["-Si", pkg]] }[family] || null;
}
