// GameBanana mods, read-only, through its public site API (apiv11 - no key; undocumented, so every
// field is read defensively). Mods download straight from GameBanana to this computer, are checked
// against the MD5 GameBanana publishes, and credit + link back to the author's page.

export const GB = "https://gamebanana.com/apiv11";
const UA = { "User-Agent": "DecompBuddy (+https://tanookistudios.com/decomp-buddy)", Accept: "application/json" };

// Games we've matched by hand; everything else is found by search and confirmed by the player.
export const KNOWN_GAMES = {
  "harbourmasters/shipwright": 16121,
  "zelda64recomp/zelda64recomp": 21763,
  "hedge-dev/unleashedrecomp": 21975,
  "banjorecomp/banjorecomp": 24169,
};

async function get(url, fetchImpl) {
  const res = await fetchImpl(url, { headers: UA, signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`GameBanana answered ${res.status}`);
  const j = await res.json();
  if (j?._sErrorCode) throw new Error(`GameBanana: ${j._sErrorCode}`);
  return j;
}

export async function searchGames(q, { fetchImpl = fetch } = {}) {
  const j = await get(`${GB}/Util/Search/Results?_sModelName=Game&_sOrder=best_match&_sSearchString=${encodeURIComponent(q)}`, fetchImpl);
  return (j._aRecords || []).slice(0, 8).map((r) => ({ id: r._idRow, name: r._sName, url: r._sProfileUrl || null, icon: r._sIconUrl || null }));
}

// Adult content: GameBanana has no NSFW flag; it sets _sInitialVisibility "warn"/"hide" (vs "show") on mods whose
// content ratings are sexual (e.g. "sa": "Skimpy Attire", "pn": "Partial Nudity"). Gore or drug ratings stay "show".
const ADULT_RATING = /nudity|sexual|skimpy|suggestive|lewd/i;
export const isAdult = (r) => ["warn", "hide"].includes(r._sInitialVisibility) || Object.values(r._aContentRatings || {}).some((v) => ADULT_RATING.test(v));
// Shared by GameBanana and Thunderstore lists: adult mods only when Settings › Show Adult Mods is on.
export const hideAdult = (mods, show) => (show ? mods : mods.filter((m) => !m.adult));

const SORTS ={ popular: "Generic_MostDownloaded", new: "Generic_Newest", updated: "Generic_LatestUpdated", liked: "Generic_MostLiked" };
const img = (r) => { const i = r._aPreviewMedia?._aImages?.[0]; return i ? `${i._sBaseUrl}/${i._sFile220 || i._sFile}` : null; };
export function modOf(r) {
  return {
    id: r._idRow, name: r._sName || "Untitled", url: r._sProfileUrl || `https://gamebanana.com/mods/${r._idRow}`,
    author: r._aSubmitter?._sName || null, authorUrl: r._aSubmitter?._sProfileUrl || null, category: r._aRootCategory?._sName || null,
    image: img(r), likes: r._nLikeCount || 0, views: r._nViewCount || 0, version: r._sVersion || null,
    updated: r._tsDateUpdated || r._tsDateModified || r._tsDateAdded ? new Date(1000 * (r._tsDateUpdated || r._tsDateModified || r._tsDateAdded)).toISOString() : null,
    hasFiles: r._bHasFiles !== false, obsolete: !!r._bIsObsolete, adult: isAdult(r),
  };
}
// category: one of the game's mod categories (its Textures one, for the Texture Packs tab) instead of the whole game.
export async function listMods(gameId, { page = 1, sort = "popular", category = null, fetchImpl = fetch } = {}) {
  const filter = category ? `Generic_Category%5D=${Number(category)}` : `Generic_Game%5D=${Number(gameId)}`;
  const j = await get(`${GB}/Mod/Index?_nPage=${page}&_nPerpage=20&_aFilters%5B${filter}&_sSort=${SORTS[sort] || SORTS.popular}`, fetchImpl);
  // count: records on this page before any filtering, so paging still knows whether there's a next page.
  return { total: j._aMetadata?._nRecordCount || 0, complete: !!j._aMetadata?._bIsComplete, count: (j._aRecords || []).length, mods: (j._aRecords || []).filter((r) => r._sModelName === "Mod").map(modOf) };
}

// A game's texture category on GameBanana ("Textures", "Texture Packs", ...): { id, name } or null when it has none.
export async function textureCategory(gameId, { fetchImpl = fetch } = {}) {
  const cats = await get(`${GB}/Mod/Categories?_idGameRow=${Number(gameId)}&_sSort=a_to_z&_bShowEmpty=true`, fetchImpl);
  const c = (Array.isArray(cats) ? cats : []).find((x) => /^(hd )?textures?( packs?)?$/i.test(String(x._sName).trim())) || (Array.isArray(cats) ? cats : []).find((x) => /texture/i.test(x._sName));
  return c ? { id: c._idRow, name: c._sName } : null;
}

const strip = (html) => String(html || "").replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/\n{3,}/g, "\n\n").trim();
export async function modFiles(modId, { fetchImpl = fetch } = {}) {
  const j = await get(`${GB}/Mod/${Number(modId)}/ProfilePage`, fetchImpl);
  return {
    ...modOf(j), description: j._sDescription || "", license: strip(j._sLicense).slice(0, 600),
    updatedTs: j._tsDateUpdated || j._tsDateModified || null,
    files: (j._aFiles || []).map((f) => ({
      id: f._idRow, name: f._sFile, size: f._nFilesize || 0, md5: f._sMd5Checksum || null, url: f._sDownloadUrl || `https://gamebanana.com/dl/${f._idRow}`,
      description: f._sDescription || "", added: f._tsDateAdded ? new Date(f._tsDateAdded * 1000).toISOString() : null,
      clean: f._sAvResult ? f._sAvResult === "clean" : null, archived: !!f._bIsArchived,
    })).filter((f) => !f.archived),
  };
}
