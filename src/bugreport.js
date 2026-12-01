// One-Click Bug Report: the project's own "new issue" page, filled in with what a developer needs when a port won't
// start. Opened in the player's browser; they read it and submit it themselves. Nothing is sent by Decomp Buddy, and
// the player's home folder (which usually holds their name) never appears: it becomes "~".
const OS = { darwin: "macOS", win32: "Windows", linux: "Linux" };
import { FORGEJO } from "./forges.js";

// Any home-folder path (this user's, or a Windows/Mac/Linux one from a log) -> "~".
export function scrub(text, home = "") {
  let t = String(text || "");
  if (home) for (const h of [home, home.replace(/\\/g, "/"), home.replace(/\//g, "\\")]) t = t.split(h).join("~");
  return t.replace(/[A-Za-z]:\\Users\\[^\\\s"']+/gi, "~").replace(/\/(?:Users|home)\/[^/\s"']+/g, "~");
}

// attach: the Collect Crash Report zip's file name, when the player made one; the text tells them to add it.
export function reportBody({ title, tag, platform, arch, appVersion, exit, tail, home, attach = null }) {
  const lines = scrub(tail, home).split(/\r?\n/).filter(Boolean).slice(-15).join("\n").slice(-2500);
  return [`**Game:** ${title}${tag ? ` (${tag})` : ""}`, `**Computer:** ${OS[platform] || platform}${arch ? ` (${arch})` : ""}`,
    `**What happened:** it closed right away${exit ? ` (${exit})` : ""}.`, "", "**The last lines it printed:**", "```", lines || "(nothing)", "```", "",
    ...(attach ? [`**Crash report:** \`${scrub(attach, home)}\` (up to five launch logs, the computer's details and the end of Decomp Buddy's log, home folder paths replaced with ~).`,
      `_Player: drag ${scrub(attach, home)} from the folder Decomp Buddy just opened into this box before you submit._`, ""] : []),
    `_Filled in by Decomp Buddy ${appVersion}. The player read this before posting it; nothing was sent automatically._`].join("\n");
}

// The new-issue page on the project's host, or null when the link isn't one we know.
export function issueUrl(repoUrl, title, body) {
  let u; try { u = new URL(repoUrl); } catch { return null; }
  const repo = u.pathname.replace(/^\/|\.git$|\/$/g, ""); if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) return null;
  const q = (o) => Object.entries(o).map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join("&");
  if (u.hostname === "github.com") return `https://github.com/${repo}/issues/new?${q({ title, body })}`;
  if (Object.values(FORGEJO).some((f) => f.domain === u.hostname)) return `https://${u.hostname}/${repo}/issues/new?${q({ title, body })}`;
  if (u.hostname === "gitlab.com") return `https://gitlab.com/${repo}/-/issues/new?${q({ "issue[title]": title, "issue[description]": body })}`;
  return null;
}

// Collect Crash Report: the files that go in the zip, every one through scrub(). launchLogs: [{ name, text }] newest first.
export function crashFiles({ title, tag, target, launchLogs = [], computer = {}, versions = {}, appLog = "", home = "" }) {
  const about = [`Game: ${title}${tag ? ` (${tag})` : ""}`, target ? `Built for: ${target}` : "", ...Object.entries(versions).map(([k, v]) => `${k}: ${v}`),
    ...Object.entries(computer).filter(([, v]) => v !== "" && v != null).map(([k, v]) => `Computer ${k}: ${v}`), "", `Launch logs: ${launchLogs.length ? launchLogs.map((l) => l.name).join(", ") : "none yet"}`].filter((x) => x !== "").join("\n");
  return [{ name: "about.txt", text: scrub(about, home) }, ...launchLogs.map((l) => ({ name: l.name, text: scrub(l.text, home) })),
    { name: "decomp-buddy-log-end.txt", text: scrub(String(appLog).split(/\r?\n/).slice(-300).join("\n"), home) }];
}
export const crashZipName = (title, now = new Date()) => `Crash Report - ${String(title || "Game").replace(/[\\/:*?"<>|\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 60)} - ${now.toISOString().slice(0, 16).replace(/[T:]/g, "-")}.zip`;
