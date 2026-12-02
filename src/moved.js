// Moved Projects Finder (2 Dec 2026): a project gone from GitHub is looked for under the same owner and name on GitLab
// and Codeberg before it's given up on (HUA3 was turned away as "repo no longer exists" when it had moved to GitLab).
// { host, url } of the first place it answers, or null. fetchFn is injectable for tests.
export async function findMoved(full, fetchFn = fetch) {
  const [owner, name] = String(full).split("/"); if (!owner || !name) return null;
  const tries = [
    ["gitlab", `https://gitlab.com/api/v4/projects/${encodeURIComponent(`${owner}/${name}`)}`, (j) => String(j?.path_with_namespace || "").toLowerCase() === `${owner}/${name}`.toLowerCase(), `https://gitlab.com/${owner}/${name}`],
    ["codeberg", `https://codeberg.org/api/v1/repos/${owner}/${name}`, (j) => String(j?.full_name || "").toLowerCase() === `${owner}/${name}`.toLowerCase(), `https://codeberg.org/${owner}/${name}`],
  ];
  for (const [host, api, same, url] of tries) {
    const r = await fetchFn(api, { headers: { "User-Agent": "decomp-buddy", Accept: "application/json" }, signal: AbortSignal.timeout(15000) }).catch(() => null);
    if (r?.ok && same(await r.json().catch(() => null))) return { host, url };
  }
  return null;
}
