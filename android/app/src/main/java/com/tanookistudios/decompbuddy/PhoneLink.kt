package com.tanookistudios.decompbuddy

// Phone Link: the same link the iPhone app uses to reach Decomp Buddy on a computer (its Settings → Phone).
// Every request and answer is sealed with AES-256-GCM under the key from the pairing QR code, in the desktop's
// src/phonecrypto.js format: a 12-byte nonce and ciphertext+tag, both base64, plus the message's own time so the
// computer can refuse stale or replayed ones. Plain HTTP on the home network; nothing goes through the internet.

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URI
import java.net.URL
import java.net.URLDecoder
import java.security.SecureRandom
import java.util.Base64
import java.util.UUID
import javax.crypto.Cipher
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

/** A paired computer. [synced] is the wishlist both sides last agreed on (null before the first sync). */
@Serializable
data class Computer(val id: String, val name: String, val hosts: List<String>, val port: Int, val key: String, val synced: List<String>? = null)

@Serializable
data class Envelope(val iv: String, val ct: String)

object Seal {
    private val random = SecureRandom()
    private val b64 = Base64.getEncoder()

    fun seal(key: ByteArray, plain: String, iv: ByteArray = ByteArray(12).also(random::nextBytes)): Envelope {
        val c = Cipher.getInstance("AES/GCM/NoPadding")
        c.init(Cipher.ENCRYPT_MODE, SecretKeySpec(key, "AES"), GCMParameterSpec(128, iv))
        return Envelope(b64.encodeToString(iv), b64.encodeToString(c.doFinal(plain.toByteArray())))
    }

    fun open(key: ByteArray, env: Envelope): String {
        val iv = Base64.getDecoder().decode(env.iv)
        val raw = Base64.getDecoder().decode(env.ct)
        if (iv.size != 12 || raw.size < 17) throw IOException("bad message")
        val c = Cipher.getInstance("AES/GCM/NoPadding")
        c.init(Cipher.DECRYPT_MODE, SecretKeySpec(key, "AES"), GCMParameterSpec(128, iv))
        return String(c.doFinal(raw))
    }
}

/** decompbuddy://pair?h=192.168.1.5,10.0.0.2&p=47613&k=<base64 key>&n=Mac, from the QR code in Settings → Phone. */
fun parsePairingLink(link: String): Computer? {
    val uri = runCatching { URI(link.trim()) }.getOrNull() ?: return null
    if (uri.scheme != "decompbuddy" || uri.host != "pair") return null
    val q = uri.rawQuery.orEmpty().split('&').mapNotNull { part ->
        val kv = part.split('=', limit = 2)
        if (kv.size == 2) URLDecoder.decode(kv[0], "UTF-8") to URLDecoder.decode(kv[1], "UTF-8") else null
    }.toMap()
    val key = q["k"] ?: return null
    if (runCatching { Base64.getDecoder().decode(key) }.getOrNull()?.size != 32) return null
    val hosts = q["h"].orEmpty().split(',').map { it.trim() }.filter { it.isNotEmpty() }
    val port = q["p"]?.toIntOrNull()?.takeIf { it in 1..65535 } ?: return null
    if (hosts.isEmpty()) return null
    val name = q["n"].orEmpty().trim().take(40).ifEmpty { "Computer" }
    return Computer(UUID.randomUUID().toString(), name, hosts, port, key)
}

class LinkException(val reason: Reason, val detail: String? = null) : IOException(detail ?: reason.name) {
    enum class Reason { NotPaired, SwitchedOff, Unreachable, Refused }
}

/** One request to one computer: tries each address it gave and returns the answer's "result". Blocking; call off the main thread. */
fun phoneCall(c: Computer, method: String, params: JsonObject = JsonObject(emptyMap())): JsonElement {
    val key = Base64.getDecoder().decode(c.key)
    val msg = buildJsonObject { put("m", method); put("p", params); put("ts", System.currentTimeMillis()) }
    val body = json.encodeToString(Envelope.serializer(), Seal.seal(key, msg.toString())).toByteArray()
    for (host in c.hosts) {
        val conn = runCatching { URL("http://$host:${c.port}/v1").openConnection() as HttpURLConnection }.getOrNull() ?: continue
        try {
            conn.connectTimeout = 3_000
            conn.readTimeout = 10_000
            conn.requestMethod = "POST"
            conn.doOutput = true
            conn.setRequestProperty("content-type", "application/json")
            conn.outputStream.use { it.write(body) }
            when (conn.responseCode) {
                401 -> throw LinkException(LinkException.Reason.NotPaired)
                403 -> throw LinkException(LinkException.Reason.SwitchedOff)
            }
            val env = json.decodeFromString(Envelope.serializer(), conn.inputStream.bufferedReader().use { it.readText() })
            val answer = json.parseToJsonElement(Seal.open(key, env)).jsonObject
            if (answer["ok"]?.jsonPrimitive?.booleanOrNull == true) return answer["result"] ?: JsonNull
            throw LinkException(LinkException.Reason.Refused, answer["error"]?.jsonPrimitive?.contentOrNull)
        } catch (e: LinkException) {
            throw e
        } catch (_: Exception) {
            // That address didn't answer; try the computer's next one.
        } finally { conn.disconnect() }
    }
    throw LinkException(LinkException.Reason.Unreachable)
}

/**
 * Three-way merge of the phone's wishlist with one computer's. [lastSynced] (what both last agreed on) tells a
 * removal from an addition: a game that was there and is now gone on either side was removed; anything else new joins.
 */
fun mergeWishlist(phone: Set<String>, computer: Set<String>, lastSynced: Set<String>?): Set<String> {
    if (lastSynced == null) return phone + computer
    return (phone + computer) - (lastSynced - phone) - (lastSynced - computer)
}
