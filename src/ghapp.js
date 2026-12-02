// The hourly run's own GitHub allowance (2 Dec 2026): a GitHub App installed on the TanookiStudios account gets its own
// 5,000+ requests an hour, separate from Maddie's account token (which releases and everything else share).
// ~/.decomp-buddy-scan/github-app.json: { "appId": 123, "installationId": 456, "keyFile": "<path to the app's .pem>" }.
// The app's private key never leaves that file; this only signs a 9-minute request for a 1-hour token.
import crypto from "node:crypto";

const b64url = (x) => Buffer.from(x).toString("base64url");
export function appJwt(appId, pem, now = Math.floor(Date.now() / 1000)) {
  const head = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" })), body = b64url(JSON.stringify({ iat: now - 60, exp: now + 540, iss: String(appId) }));
  return `${head}.${body}.${crypto.sign("RSA-SHA256", Buffer.from(`${head}.${body}`), pem).toString("base64url")}`;
}
export async function installationToken({ appId, installationId, pem }, { fetch: f = fetch } = {}) {
  if (!/^\d+$/.test(String(appId)) || !/^\d+$/.test(String(installationId))) throw new Error("github-app.json needs a numeric appId and installationId");
  const res = await f(`https://api.github.com/app/installations/${installationId}/access_tokens`, { method: "POST",
    headers: { Authorization: `Bearer ${appJwt(appId, pem)}`, Accept: "application/vnd.github+json", "User-Agent": "decomp-buddy", "X-GitHub-Api-Version": "2022-11-28" } });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || !j.token) throw new Error(`GitHub App token: ${res.status} ${j.message || ""}`.trim());
  return j.token;
}
