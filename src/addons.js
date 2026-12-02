// Add-ons: small web pages (HTML, JavaScript, CSS, pictures) that anyone can write to add a screen, a panel on game
// pages or a Browse list to Decomp Buddy. This file is the rule book, kept free of Electron so it can be tested:
// what an add-on's addon.json may say, which files an add-on may contain, and the walls it runs inside.
//
// The walls (enforced in src/main/addons.js and renderer/addons.js):
// - An add-on runs in a sandboxed frame with no access to the app, the computer's files or Node.
// - It talks to the app only through window.DecompBuddy (the SDK), which asks the app over postMessage.
// - It reaches the internet only through DecompBuddy.net.fetch, and only the websites its addon.json names. The player
//   sees that list before installing. Pictures may also load from those websites.
import path from "node:path";
import { z } from "zod";

export const ID_RE = /^[a-z0-9][a-z0-9-]{1,40}$/;
// "https://*.example.com" covers every subdomain of example.com (a media player's video servers), never example.com
// itself or a bare ending like *.com: the same rule the page's own walls use (addonCsp).
const WILD = /^https:\/\/\*\.((?:[a-z0-9-]+\.)+[a-z][a-z0-9-]+)\/?$/i;
const host = z.string().max(200).refine((h) => { if (WILD.test(h)) return true; try { const u = new URL(h); return u.protocol === "https:" && u.origin === h.replace(/\/$/, "") && !u.username && !u.hostname.includes("*"); } catch { return false; } },
  { message: "each website must be just https:// and a name, like https://example.com (or https://*.example.com for all its subdomains)" }).transform((h) => h.replace(/\/$/, ""));
const text = (n) => z.string().trim().min(1).max(n);

export const Manifest = z.object({
  id: z.string().regex(ID_RE, "id: 2-41 lowercase letters, digits and dashes"),
  name: text(40),
  version: z.string().regex(/^\d+(\.\d+){0,3}$/, "version: numbers and dots, like 1.0.2"),
  description: text(300),
  author: text(60),
  homepage: z.string().url().startsWith("https://").max(300).optional(),
  entry: z.string().max(200).default("index.html"),
  hosts: z.array(host).max(50).default([]),
  screen: z.object({ title: text(30) }).optional(),
  gamePanel: z.object({ title: text(40) }).optional(),
  setupPanel: z.object({ title: text(40) }).optional(),
  background: z.boolean().optional(),
}).strict().refine((m) => m.screen || m.gamePanel || m.setupPanel || m.background, { message: "an add-on needs a screen, a gamePanel, a setupPanel, background: true, or a mix" })
  .refine((m) => safeRel(m.entry) && /\.html$/i.test(m.entry), { message: "entry must be an .html file inside the add-on" });

// One readable sentence per problem, for the install screen.
export function parseManifest(raw) {
  let json;
  try { json = typeof raw === "string" ? JSON.parse(raw) : raw; } catch { throw new Error("addon.json isn't valid JSON."); }
  const r = Manifest.safeParse(json);
  if (!r.success) throw new Error(`addon.json: ${r.error.issues.map((i) => `${i.path.join(".") || "file"}: ${i.message}`).join("; ")}`);
  return r.data;
}

// What an add-on may ship. No programs, no scripts other than browser JavaScript.
export const MIME = {
  html: "text/html; charset=utf-8", js: "text/javascript; charset=utf-8", mjs: "text/javascript; charset=utf-8", css: "text/css; charset=utf-8",
  json: "application/json; charset=utf-8", txt: "text/plain; charset=utf-8", md: "text/plain; charset=utf-8",
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", svg: "image/svg+xml", ico: "image/x-icon",
  woff2: "font/woff2", woff: "font/woff", ttf: "font/ttf", mp3: "audio/mpeg", ogg: "audio/ogg", wav: "audio/wav", m4a: "audio/mp4", flac: "audio/flac", opus: "audio/ogg", mp4: "video/mp4", webm: "video/webm", avif: "image/avif",
};
// Raised 2 Dec 2026 (Maddie: launcher enhancements, media players and the like need room). Media from a listed website
// plays straight from it (media-src), so a video or music stream isn't held to fetchBytes at all.
const MB = 1024 * 1024;
export const LIMITS = { files: 5000, bytes: 200 * MB, storage: 20 * MB, fetchBytes: 100 * MB, fetchSeconds: 120, postBytes: 10 * MB, fileOpen: 200 * MB, fileSave: 500 * MB, hosts: 50, panelPx: 4000, noteSeconds: 5 };
export const mbOf = (n) => `${Math.round(n / MB)} MB`;
export const extOf = (p) => path.extname(p).slice(1).toLowerCase();

// A path inside the add-on: relative, forward slashes, no "..", no hidden files. Anything else is refused.
export function safeRel(p) {
  if (typeof p !== "string" || !p || p.length > 300 || p.includes("\\") || p.includes("\0") || p.startsWith("/") || /^[a-z]:/i.test(p)) return false;
  return p.split("/").every((part) => part && part !== "." && part !== ".." && !part.startsWith("."));
}

// The files of a zip or folder (paths relative to the add-on's root): refuses the whole add-on on the first bad one,
// so nothing half-checked is ever installed.
export function checkFiles(files) {
  if (!files.some((f) => f.path === "addon.json")) throw new Error("There's no addon.json at the top of this add-on.");
  if (files.length > LIMITS.files) throw new Error(`An add-on can have at most ${LIMITS.files} files.`);
  let total = 0;
  for (const f of files) {
    if (!safeRel(f.path)) throw new Error(`"${f.path}" isn't allowed in an add-on (no hidden files or folders outside it).`);
    if (!MIME[extOf(f.path)]) throw new Error(`"${f.path}": add-ons can only contain web files (HTML, JavaScript, CSS, pictures, fonts, sounds, text).`);
    total += f.size || 0;
  }
  if (total > LIMITS.bytes) throw new Error(`This add-on is bigger than ${mbOf(LIMITS.bytes)}.`);
  return true;
}

// The page's own rules, sent with every file the add-on serves. connect-src is 'none': the internet goes through
// DecompBuddy.net.fetch, which the app checks against `hosts`.
export function addonCsp(m) {
  const self = `dbaddon://${m.id}`, web = m.hosts.join(" ");
  return [
    "default-src 'none'", `script-src ${self}`, `style-src ${self} 'unsafe-inline'`, `img-src ${self} data: blob: ${web}`.trim(),
    `font-src ${self} data:`, `media-src ${self} data: blob: ${web}`.trim(), "connect-src 'none'", "form-action 'none'", "base-uri 'none'", "frame-src 'none'", "object-src 'none'",
  ].join("; ");
}

// DecompBuddy.net.fetch: may this add-on call this address?
export function fetchAllowed(m, url) {
  let u; try { u = new URL(url); } catch { return false; }
  if (u.protocol !== "https:" || u.username || u.password) return false;
  return m.hosts.includes(u.origin) || (!u.port && m.hosts.some((h) => { const w = h.match(WILD); return w && u.hostname.toLowerCase().endsWith(`.${w[1].toLowerCase()}`); }));
}
const BLOCKED_HEADERS = /^(cookie|host|origin|referer|connection|content-length|transfer-encoding|proxy-.*|sec-.*)$/i;
export const cleanHeaders = (h) => Object.fromEntries(Object.entries(h && typeof h === "object" ? h : {}).filter(([k, v]) => typeof v === "string" && /^[A-Za-z0-9-]{1,60}$/.test(k) && !BLOCKED_HEADERS.test(k) && v.length < 2000).slice(0, 20));

// A GitHub link for "Install From GitHub": owner and repo, or null.
export function githubRepo(link) {
  const m = String(link || "").trim().match(/^(?:https?:\/\/)?(?:www\.)?github\.com\/([A-Za-z0-9-]+)\/([A-Za-z0-9._-]+?)(?:\.git)?(?:\/.*)?$/);
  return m ? { owner: m[1], repo: m[2] } : null;
}

// Is version b newer than a? Numbers and dots ("1.10.0" > "1.9.2"); anything else isn't compared.
export function newerVersion(a, b) {
  const p = (v) => (/^\d+(\.\d+){0,3}$/.test(String(v || "")) ? String(v).split(".").map(Number) : null), x = p(a), y = p(b);
  if (!x || !y) return false;
  for (let i = 0; i < 4; i++) { const d = (y[i] || 0) - (x[i] || 0); if (d) return d > 0; }
  return false;
}
