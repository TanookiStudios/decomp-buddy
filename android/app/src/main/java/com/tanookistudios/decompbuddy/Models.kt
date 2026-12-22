package com.tanookistudios.decompbuddy

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json

// The public catalog and plans, cut down to what the phone app reads. Unknown fields are ignored,
// and every other target (windows, linux...) is skipped while decoding, which keeps the 7 MB plans file light.

val json = Json { ignoreUnknownKeys = true; explicitNulls = false; coerceInputValues = true }

@Serializable
data class Catalog(val count: Int = 0, val games: List<Game> = emptyList())

@Serializable
data class Game(
    val id: String,
    val title: String,
    val console: String = "",
    val project: String = "",
    val repo: String = "",
    val repoUrl: String = "",
    val host: String = "github",
    val iconUrl: String? = null,
    val boxartUrl: String? = null,
    val platforms: List<String> = emptyList(),
    val version: String? = null,
    val plan: CatalogPlan? = null,
)

@Serializable
data class CatalogPlan(val targets: List<String> = emptyList())

@Serializable
data class Plans(val plans: Map<String, PlanEntry> = emptyMap())

@Serializable
data class PlanEntry(val tag: String? = null, val targets: Targets = Targets())

@Serializable
data class Targets(val android: Target? = null)

@Serializable
data class Target(@SerialName("redirect_repo") val redirectRepo: String? = null, val games: List<PlanGame> = emptyList())

@Serializable
data class PlanGame(
    @SerialName("game_title") val gameTitle: String = "",
    val console: String = "",
    val build: Build = Build(),
    @SerialName("game_files") val gameFiles: List<GameFile> = emptyList(),
    @SerialName("first_run") val firstRun: List<String> = emptyList(),
    val notes: List<String> = emptyList(),
)

@Serializable
data class Build(
    val method: String = "",
    @SerialName("release_asset") val releaseAsset: String? = null,
    @SerialName("release_tag") val releaseTag: String? = null,
    @SerialName("package_id") val packageId: String? = null,
    val scanned: Scanned? = null,
)

@Serializable
data class Scanned(val sha256: String? = null, val at: String? = null, val engine: String? = null, val flagged: Boolean = false)

@Serializable
data class GameFile(
    val label: String = "",
    val description: String = "",
    @SerialName("accepted_formats") val acceptedFormats: List<String> = emptyList(),
    @SerialName("expected_filename") val expectedFilename: String? = null,
    @SerialName("push_to") val pushTo: String? = null,
    @SerialName("drop_into") val dropInto: String? = null,
    @SerialName("expected_hashes") val expectedHashes: List<ExpectedHash> = emptyList(),
    @SerialName("expected_size") val expectedSize: Long? = null,
)

@Serializable
data class ExpectedHash(val algo: String, val value: String)

/**
 * One game for the Browse list. [onAndroid] is false for games that only run elsewhere (shown so they can be wishlisted
 * for a computer); [plan] is null when there are no Android install steps (yet).
 */
data class AndroidGame(val game: Game, val plan: PlanGame?, val repoForReleases: String, val onAndroid: Boolean = true) {
    val installable get() = plan != null && plan.build.method == "release" && !plan.build.releaseAsset.isNullOrBlank()
    /** The release this app installs: the plan's tag, else the catalog version. */
    val installTag get() = plan?.build?.releaseTag ?: game.version
    val scannedClean get() = !plan?.build?.scanned?.sha256.isNullOrBlank()
}

/** "<host>:<owner>/<repo>" for a catalog id; collections add "#<game-slug>", which plans.json doesn't use. */
fun planKey(gameId: String) = gameId.substringBefore('#').lowercase()

private fun norm(s: String) = s.lowercase().replace(Regex("[^a-z0-9]"), "")

/**
 * Every game in the catalog. Those an Android phone or handheld can run have [AndroidGame.onAndroid]: an android plan,
 * or the catalog lists Android with no plan yet (shown as "Install Steps Coming Soon").
 */
fun allGames(catalog: Catalog, plans: Plans): List<AndroidGame> = catalog.games.map { g ->
    val target = plans.plans[planKey(g.id)]?.targets?.android
    val games = target?.games.orEmpty()
    val pg = if (games.size > 1) games.firstOrNull { norm(it.gameTitle) == norm(g.title) } else games.firstOrNull()
    val onAndroid = pg != null || "Android" in g.platforms || "android" in g.plan?.targets.orEmpty()
    AndroidGame(g, pg, target?.redirectRepo?.takeIf { it.isNotBlank() } ?: g.repo, onAndroid)
}.sortedBy { it.game.title.lowercase() }

fun androidGames(catalog: Catalog, plans: Plans): List<AndroidGame> = allGames(catalog, plans).filter { it.onAndroid }

@Serializable
data class InstalledGame(val id: String, val title: String, val packageId: String, val tag: String?, val sha256: String)

/** decompbuddy.com/android.json: the newest Android app, written by the website build from its download link. */
@Serializable
data class AppUpdate(val version: String, val url: String)

/** True when [remote] ("0.10.0") is a later version than [current] ("0.9.2"). */
fun isNewerVersion(remote: String, current: String): Boolean {
    val a = remote.trim().removePrefix("v").split('.').map { it.toIntOrNull() ?: 0 }
    val b = current.trim().removePrefix("v").split('.').map { it.toIntOrNull() ?: 0 }
    for (i in 0 until maxOf(a.size, b.size)) {
        val x = a.getOrElse(i) { 0 }
        val y = b.getOrElse(i) { 0 }
        if (x != y) return x > y
    }
    return false
}

/** The wishlist and paired computers, kept in the app's private files. */
@Serializable
data class PhoneState(val wishlist: List<String> = emptyList(), val computers: List<Computer> = emptyList())
