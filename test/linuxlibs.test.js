import test from "node:test";
import assert from "node:assert/strict";
import { parseLdd, missingFromLog, linuxFamily, packagesFor, partsAdvice } from "../src/linuxlibs.js";
import { logHint } from "../src/doctor.js";

const LDD = `\tlinux-vdso.so.1 (0x00007ffd)
\tlibSDL2-2.0.so.0 => not found
\tlibGLEW.so.2.2 => not found
\tlibm.so.6 => /lib/x86_64-linux-gnu/libm.so.6 (0x00007f)
\tlibSDL2-2.0.so.0 => not found`;

test("parseLdd lists each missing library once, and nothing that was found", () => {
  assert.deepEqual(parseLdd(LDD), ["libSDL2-2.0.so.0", "libGLEW.so.2.2"]);
  assert.deepEqual(parseLdd(""), []);
});

test("missingFromLog reads the loader's error and AppImage's libfuse error", () => {
  assert.deepEqual(missingFromLog("./Ship: error while loading shared libraries: libopenal.so.1: cannot open shared object file: No such file or directory"), ["libopenal.so.1"]);
  assert.deepEqual(missingFromLog("dlopen(): error loading libfuse.so.2\n\nAppImages require FUSE to run."), ["libfuse.so.2"]);
  assert.equal(logHint("error while loading shared libraries: libz.so.1: cannot open").kind, "libs");
});

test("linuxFamily: Ubuntu is apt, Fedora dnf, Arch pacman, SteamOS read-only, Bazzite rpm-ostree", () => {
  assert.equal(linuxFamily('NAME="Ubuntu"\nID=ubuntu\nID_LIKE=debian').family, "apt");
  assert.equal(linuxFamily('NAME="Linux Mint"\nID=linuxmint\nID_LIKE="ubuntu debian"').family, "apt");
  assert.equal(linuxFamily("NAME=\"Fedora Linux\"\nID=fedora").family, "dnf");
  assert.equal(linuxFamily("NAME=\"EndeavourOS\"\nID=endeavouros\nID_LIKE=arch").family, "pacman");
  const deck = linuxFamily('NAME="SteamOS"\nID=steamos\nID_LIKE=arch');
  assert.equal(deck.readOnly, true); assert.equal(deck.family, null); assert.equal(deck.name, "SteamOS");
  assert.equal(linuxFamily("NAME=\"Bazzite\"\nID=bazzite\nID_LIKE=\"fedora\"").family, "rpm-ostree");
  assert.equal(linuxFamily("ID=gentoo").family, null);
});

test("packagesFor maps libraries to one family's packages and keeps the unknown ones", () => {
  assert.deepEqual(packagesFor(["libSDL2-2.0.so.0", "libssl.so.3", "libcrypto.so.3", "libmystery.so.1"], "dnf"), { pkgs: ["sdl2-compat", "openssl-libs"], unknown: ["libmystery.so.1"] });
  assert.deepEqual(packagesFor(["libvulkan.so.1"], "pacman").pkgs, ["vulkan-icd-loader"]);
});

test("partsAdvice: a command to copy (never run), or a plain read-only answer on SteamOS", () => {
  assert.equal(partsAdvice([], "ID=ubuntu"), null);
  assert.equal(partsAdvice(["libSDL2-2.0.so.0", "libGLEW.so.2.2"], "ID=ubuntu").command, "sudo apt install libsdl2-2.0-0 libglew2.2");
  assert.equal(partsAdvice(["libfuse.so.2"], "ID=arch").command, "sudo pacman -S --needed fuse2");
  const deck = partsAdvice(["libSDL2-2.0.so.0"], "NAME=SteamOS\nID=steamos");
  assert.equal(deck.readOnly, true); assert.equal(deck.command, null);
  assert.equal(partsAdvice(["libSDL2-2.0.so.0"], "ID=gentoo").command, null);
});

test("renamed packages: the computer's own package manager picks the name it has", async () => {
  const { packageQuery } = await import("../src/linuxlibs.js");
  // Ubuntu 24.04 still has libzip4; Debian 13 has libzip5. Older Fedora/Arch still have SDL2/sdl2.
  assert.equal(partsAdvice(["libzip.so.4"], "ID=ubuntu", { has: (p) => p === "libzip4" }).command, "sudo apt install libzip4");
  assert.equal(partsAdvice(["libzip.so.5"], "ID=debian", { has: (p) => p === "libzip5" }).command, "sudo apt install libzip5");
  assert.equal(partsAdvice(["libSDL2-2.0.so.0"], "ID=fedora", { has: (p) => p === "SDL2" }).command, "sudo dnf install SDL2");
  assert.equal(partsAdvice(["libSDL2-2.0.so.0", "libz.so.1"], "ID=fedora", { has: () => true }).command, "sudo dnf install sdl2-compat zlib-ng-compat");
  assert.equal(partsAdvice(["libSDL2-2.0.so.0"], "ID=arch").command, "sudo pacman -S --needed sdl2-compat");
  // A library this Linux has no package for at all (SDL3 on Ubuntu 24.04): no command that would fail, it's listed as unknown.
  const none = partsAdvice(["libSDL3.so.0"], "ID=ubuntu", { has: () => false });
  assert.equal(none.command, null); assert.deepEqual(none.unknown, ["libSDL3.so.0"]);
  assert.deepEqual(packageQuery("ID=fedora", "SDL2"), ["dnf", ["-q", "info", "SDL2"]]);
  assert.equal(packageQuery("ID=steamos", "x"), null);
});
