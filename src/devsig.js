// Check Developers' Own Signatures (2 Dec 2026): many projects publish a checksum list with each release
// (SHA256SUMS, checksums.txt, <file>.sha256), and a few sign that list with their GPG key. The scan compares the file it
// scanned against the developer's own list, and checks the signature against the keys on the owner's GitHub account.
// A match is a badge; a mismatch is logged for a person to look at (an old list is the usual cause), never shown as safe.
const SUMS = /(^|[._-])(sha256sums?|checksums?|sha256)(\.txt)?$|\.sha256(sum)?$/i;
export const checksumAssets = (assets) => (assets || []).filter((a) => SUMS.test(a.name || "") && (a.size || 0) < 1e6);
// A signature for a list: <list>.asc / <list>.sig / <list>.gpg in the same release.
export const signatureFor = (name, assets) => (assets || []).find((a) => [".asc", ".sig", ".gpg"].some((x) => a.name === name + x));
// Lines like "<hex>  file", "<hex> *file" or "SHA256 (file) = <hex>". A lone "<file>.sha256" may hold just the hash.
export function parseSums(text, listName = "") {
  const out = new Map();
  for (const raw of String(text || "").split(/\r?\n/)) {
    const line = raw.trim(); let m;
    if ((m = line.match(/^([0-9a-f]{64})\s+\*?(.+)$/i))) out.set(m[2].trim().replace(/^\.\//, "").split("/").pop(), m[1].toLowerCase());
    else if ((m = line.match(/^SHA256 \((.+)\) = ([0-9a-f]{64})$/i))) out.set(m[1].split("/").pop(), m[2].toLowerCase());
    else if ((m = line.match(/^([0-9a-f]{64})$/i)) && /\.sha256(sum)?$/i.test(listName)) out.set(listName.replace(/\.sha256(sum)?$/i, ""), m[1].toLowerCase());
  }
  return out;
}
// "match" / "mismatch" when the developer's list names this file, else null (the list is about other files).
// Names are compared ignoring case (GitHub keeps both spellings of a file apart, but the fingerprint must match anyway).
export function compareSums(sums, fileName, sha256) {
  const lc = String(fileName).toLowerCase(), want = sums.get(fileName) ?? [...sums].find(([n]) => n.toLowerCase() === lc)?.[1]; return want ? (want === String(sha256).toLowerCase() ? "match" : "mismatch") : null;
}
// What the published plan carries for a build (src/scan.js applyScans): only a match counts.
export const devBadge = (dev) => (dev?.checksum === "match" ? { checksum: true, ...(dev.signed === "verified" ? { signed: true } : {}) } : null);
