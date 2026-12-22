package com.tanookistudios.decompbuddy

import android.app.Application
import android.net.Uri
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import java.time.Instant

enum class Tab { Browse, Wishlist, Installed, About }

/** What the install button area shows for the game being installed. */
sealed interface InstallStatus {
    data class Working(val text: String, val progress: Float? = null) : InstallStatus
    data class Done(val text: String) : InstallStatus
    data class Error(val text: String) : InstallStatus
}

class AppViewModel(app: Application) : AndroidViewModel(app) {
    private val repo = Repository(app.filesDir)
    val installer = Installer(app)
    private fun str(id: Int, vararg args: Any) = getApplication<Application>().getString(id, *args)

    /** Every game, A to Z; [androidList] is the ones this device can run, ready-to-install first. */
    var games by mutableStateOf<List<AndroidGame>>(emptyList()); private set
    var androidList by mutableStateOf<List<AndroidGame>>(emptyList()); private set
    var showAll by mutableStateOf(false)
    var loading by mutableStateOf(true); private set
    var loadError by mutableStateOf<String?>(null); private set
    var offline by mutableStateOf(false); private set
    var query by mutableStateOf("")
    var tab by mutableStateOf(Tab.Browse)
    var selected by mutableStateOf<AndroidGame?>(null)
    var installed by mutableStateOf(repo.installed()); private set

    /** Install status per game id; game-file messages per "gameId#index". */
    val status = mutableStateMapOf<String, InstallStatus>()
    val fileStatus = mutableStateMapOf<String, InstallStatus>()

    /** Set when Install was tapped without the install permission; the install carries on once it is granted. */
    var waitingForInstallPermission by mutableStateOf<(() -> Unit)?>(null)

    private val phone = repo.phoneState()
    var wishlist by mutableStateOf(phone.wishlist.toSet()); private set
    var computers by mutableStateOf(phone.computers); private set
    /** Per computer id: how its last wishlist sync went. */
    val computerStatus = mutableStateMapOf<String, String>()
    var pairMessage by mutableStateOf<String?>(null); private set

    val appVersion: String = runCatching { app.packageManager.getPackageInfo(app.packageName, 0).versionName }.getOrNull() ?: "0"
    var update by mutableStateOf<AppUpdate?>(null); private set
    var updateStatus by mutableStateOf<InstallStatus?>(null); private set

    private var syncJob: Job? = null
    private var syncAgain = false

    init {
        load()
        viewModelScope.launch { update = repo.latestApp()?.takeIf { isNewerVersion(it.version, appVersion) } }
        syncWishlist()
    }

    fun load() {
        loading = true
        loadError = null
        viewModelScope.launch {
            try {
                val (list, stale) = repo.loadGames()
                games = list
                androidList = list.filter { it.onAndroid }.sortedByDescending { it.installable } // ready-to-install first; already alphabetical
                offline = stale
            } catch (e: CancellationException) { throw e } catch (e: Exception) {
                loadError = str(R.string.load_failed, e.message ?: str(R.string.unknown_error))
            }
            loading = false
        }
    }

    val visibleGames: List<AndroidGame>
        get() {
            val base = if (showAll) games else androidList
            val q = query.trim()
            if (q.isEmpty()) return base
            return base.filter { listOf(it.game.title, it.game.console, it.game.project).any { s -> s.contains(q, ignoreCase = true) } }
        }

    fun installedEntry(id: String) = installed.firstOrNull { it.id == id }

    /** Called when the app comes back to the front: the user may have granted a permission or removed a game. */
    fun onResume() {
        val pm = getApplication<Application>().packageManager
        val still = installed.filter { runCatching { pm.getPackageInfo(it.packageId, 0) }.isSuccess }
        if (still.size != installed.size) { installed = still; repo.saveInstalled(still) }
        waitingForInstallPermission?.let { if (installer.canInstall()) { waitingForInstallPermission = null; it() } }
        syncWishlist()
    }

    fun install(ag: AndroidGame) {
        val plan = ag.plan ?: return
        val id = ag.game.id
        if (status[id] is InstallStatus.Working) return
        // Refuse a flagged build before anything is downloaded.
        if (scanDecision(plan.build.scanned, null) == ScanDecision.Flagged) { status[id] = InstallStatus.Error(str(R.string.flagged)); return }
        if (ag.game.host != "github") { status[id] = InstallStatus.Error(str(R.string.unsupported_host)); return }
        if (!installer.canInstall()) { waitingForInstallPermission = { install(ag) }; return }
        viewModelScope.launch {
            try {
                status[id] = InstallStatus.Working(str(R.string.status_finding))
                val asset = plan.build.releaseAsset!!
                val url = repo.releaseAssetUrl(ag.repoForReleases, ag.installTag ?: error("no release tag"), asset)
                var shown = -1
                val (apk, sha) = installer.download(url, asset) { p ->
                    val pct = ((p ?: 0f) * 100).toInt()
                    if (pct != shown) { shown = pct; status[id] = InstallStatus.Working(str(R.string.status_downloading), p) }
                }
                when (scanDecision(plan.build.scanned, sha)) {
                    ScanDecision.Mismatch -> { apk.delete(); status[id] = InstallStatus.Error(str(R.string.mismatch)); return@launch }
                    ScanDecision.Flagged -> { apk.delete(); status[id] = InstallStatus.Error(str(R.string.flagged)); return@launch }
                    else -> Unit
                }
                val pkg = installer.packageNameOf(apk)
                if (pkg == null) { apk.delete(); status[id] = InstallStatus.Error(str(R.string.not_apk)); return@launch }
                status[id] = InstallStatus.Working(str(R.string.status_installing))
                val outcome = installer.install(apk)
                apk.delete()
                status[id] = when (outcome) {
                    Installer.Outcome.Installed -> {
                        val entry = InstalledGame(id, ag.game.title, pkg, ag.installTag, sha)
                        installed = installed.filter { it.id != id } + entry
                        repo.saveInstalled(installed)
                        InstallStatus.Done(str(R.string.status_installed, ag.game.title))
                    }
                    Installer.Outcome.Cancelled -> InstallStatus.Error(str(R.string.status_cancelled))
                    is Installer.Outcome.Failed -> InstallStatus.Error(str(R.string.status_failed, outcome.message ?: str(R.string.unknown_error)))
                }
            } catch (e: CancellationException) { throw e } catch (e: Exception) {
                status[id] = InstallStatus.Error(str(R.string.status_failed, e.message ?: str(R.string.unknown_error)))
            }
        }
    }

    /** Checks a picked game file against the plan, then copies it to where the port looks for it. */
    fun placeFile(ag: AndroidGame, index: Int, uri: Uri) {
        val spec = ag.plan?.gameFiles?.getOrNull(index) ?: return
        val key = "${ag.game.id}#$index"
        viewModelScope.launch {
            try {
                fileStatus[key] = InstallStatus.Working(str(R.string.file_checking))
                if (spec.expectedHashes.isNotEmpty() || (spec.expectedSize ?: 0) > 0) {
                    when (val check = checkGameFile(spec, installer.hashPicked(uri, algosFor(spec)))) {
                        is FileCheck.WrongSize -> { fileStatus[key] = InstallStatus.Error(str(R.string.file_wrong_size, check.actual, check.expected)); return@launch }
                        FileCheck.NoHashMatch -> { fileStatus[key] = InstallStatus.Error(str(R.string.file_no_match)); return@launch }
                        FileCheck.Ok -> Unit
                    }
                }
                if (spec.pushTo.isNullOrBlank()) { fileStatus[key] = InstallStatus.Done(str(R.string.file_ok_keep)); return@launch }
                val rel = safeStoragePath(spec.pushTo, spec.expectedFilename ?: installer.displayName(uri))
                if (rel == null) { fileStatus[key] = InstallStatus.Error(str(R.string.file_bad_path)); return@launch }
                val dest = installer.copyToStorage(uri, rel)
                fileStatus[key] = InstallStatus.Done(str(R.string.file_placed, dest.path))
            } catch (e: CancellationException) { throw e } catch (e: Exception) {
                fileStatus[key] = InstallStatus.Error(str(R.string.file_failed, e.message ?: str(R.string.unknown_error)))
            }
        }
    }

    fun showManualCopy(ag: AndroidGame, index: Int) {
        val spec = ag.plan?.gameFiles?.getOrNull(index) ?: return
        fileStatus["${ag.game.id}#$index"] = InstallStatus.Done(str(R.string.manual_copy, spec.pushTo.orEmpty()))
    }

    /** Downloads the newer Decomp Buddy and hands it to Android, which replaces this app (settings and games stay). */
    fun installUpdate() {
        val u = update ?: return
        if (updateStatus is InstallStatus.Working) return
        if (!installer.canInstall()) { waitingForInstallPermission = { installUpdate() }; return }
        viewModelScope.launch {
            try {
                var shown = -1
                val (apk, _) = installer.download(u.url, "decomp-buddy-${u.version}.apk") { p ->
                    val pct = ((p ?: 0f) * 100).toInt()
                    if (pct != shown) { shown = pct; updateStatus = InstallStatus.Working(str(R.string.status_downloading), p) }
                }
                val app = getApplication<Application>()
                if (installer.packageNameOf(apk) != app.packageName) { apk.delete(); updateStatus = InstallStatus.Error(str(R.string.not_apk)); return@launch }
                updateStatus = InstallStatus.Working(str(R.string.status_installing))
                val outcome = installer.install(apk)
                apk.delete()
                updateStatus = when (outcome) {
                    Installer.Outcome.Installed -> InstallStatus.Done(str(R.string.update_done))
                    Installer.Outcome.Cancelled -> InstallStatus.Error(str(R.string.status_cancelled))
                    is Installer.Outcome.Failed -> InstallStatus.Error(str(R.string.status_failed, outcome.message ?: str(R.string.unknown_error)))
                }
            } catch (e: CancellationException) { throw e } catch (e: Exception) {
                updateStatus = InstallStatus.Error(str(R.string.status_failed, e.message ?: str(R.string.unknown_error)))
            }
        }
    }

    // ---- Wishlist and Phone Link

    private fun savePhone() = repo.savePhoneState(PhoneState(wishlist.toList(), computers))

    fun toggleWish(id: String) {
        wishlist = if (id in wishlist) wishlist - id else wishlist + id
        savePhone()
        syncWishlist()
    }

    /** Merges the wishlist with every paired computer, one at a time. A call while one runs makes it go round again. */
    fun syncWishlist() {
        if (computers.isEmpty()) return
        if (syncJob?.isActive == true) { syncAgain = true; return }
        syncJob = viewModelScope.launch {
            do {
                syncAgain = false
                for (c in computers.toList()) syncOne(c)
            } while (syncAgain)
        }
    }

    private suspend fun syncOne(c: Computer) {
        val before = wishlist
        try {
            val theirs = withContext(Dispatchers.IO) { phoneCall(c, "wishlist") } as? JsonObject ?: JsonObject(emptyMap())
            val merged = mergeWishlist(before, theirs.keys, c.synced?.toSet())
            if (merged != theirs.keys) {
                // Keep what the computer already knows about each game; a new one gets the date it was added.
                val now = Instant.now().toString()
                val out = JsonObject(merged.associateWith { theirs[it] ?: buildJsonObject { put("addedAt", now) } })
                withContext(Dispatchers.IO) { phoneCall(c, "setWishlist", buildJsonObject { put("wishlist", out) }) }
            }
            // Anything tapped on this phone while the computer was answering is kept on top of the merge.
            wishlist = merged + (wishlist - before) - (before - wishlist)
            computers = computers.map { if (it.id == c.id) it.copy(synced = merged.toList()) else it }
            computerStatus[c.id] = str(R.string.computer_synced)
        } catch (e: CancellationException) { throw e } catch (e: Exception) {
            computerStatus[c.id] = linkMessage(e, c.name)
        }
        savePhone()
    }

    private fun linkMessage(e: Exception, name: String): String = when ((e as? LinkException)?.reason) {
        LinkException.Reason.NotPaired -> str(R.string.link_not_paired, name)
        LinkException.Reason.SwitchedOff -> str(R.string.link_off, name)
        LinkException.Reason.Refused -> e.message ?: str(R.string.unknown_error)
        else -> str(R.string.link_unreachable, name)
    }

    /** From the QR code (a decompbuddy://pair link) or a pasted link: checks the computer answers before keeping it. */
    fun pair(link: String) {
        val c = parsePairingLink(link) ?: run { pairMessage = str(R.string.pair_bad_link); return }
        tab = Tab.Wishlist
        pairMessage = str(R.string.pairing)
        viewModelScope.launch {
            try {
                val hello = withContext(Dispatchers.IO) { phoneCall(c, "hello") }.jsonObject
                val named = c.copy(name = hello["computer"]?.jsonPrimitive?.contentOrNull?.trim()?.take(40)?.ifEmpty { null } ?: c.name)
                computers = computers.filterNot { it.hosts == c.hosts && it.port == c.port } + named // pairing again replaces the old entry
                savePhone()
                pairMessage = str(R.string.paired, named.name)
                syncWishlist()
            } catch (e: CancellationException) { throw e } catch (e: Exception) {
                pairMessage = linkMessage(e, c.name)
            }
        }
    }

    fun forget(c: Computer) {
        computers = computers.filterNot { it.id == c.id }
        computerStatus.remove(c.id)
        savePhone()
    }
}
