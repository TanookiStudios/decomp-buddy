package com.tanookistudios.decompbuddy

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.util.Base64

class PhoneLinkTests {
    private val key = "BwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwc="
    private val plain = """{"m":"hello","p":{},"ts":1700000000000}"""
    // Sealed by the desktop's own node:crypto AES-256-GCM (same key, nonce 03 x12), as src/phonecrypto.js does.
    private val fromDesktop = Envelope("AwMDAwMDAwMDAwMD", "XtzOIWAKNicWLCx+x3WPLtdHncOW4edSFe+wgdPVcIiBl00Sq8vYxYOXggYb2Yad0jaLItUgLQ==")

    @Test fun sealsExactlyLikeTheDesktop() {
        val k = Base64.getDecoder().decode(key)
        assertEquals(fromDesktop, Seal.seal(k, plain, ByteArray(12) { 3 }))
        assertEquals(plain, Seal.open(k, fromDesktop))
    }

    @Test(expected = Exception::class) fun refusesATamperedMessage() {
        val bad = fromDesktop.copy(ct = "Y" + fromDesktop.ct.drop(1))
        Seal.open(Base64.getDecoder().decode(key), bad)
    }

    @Test fun readsThePairingLink() {
        // What the desktop's pairingLink() builds with URLSearchParams.
        val link = "decompbuddy://pair?h=192.168.1.5%2C10.0.0.2&p=47613&k=${java.net.URLEncoder.encode(key, "UTF-8")}&n=Steam+Deck"
        val c = parsePairingLink(link)!!
        assertEquals(listOf("192.168.1.5", "10.0.0.2"), c.hosts)
        assertEquals(47613, c.port)
        assertEquals(key, c.key)
        assertEquals("Steam Deck", c.name)
        assertNull(c.synced)
    }

    @Test fun refusesBadPairingLinks() {
        assertNull(parsePairingLink("https://decompbuddy.com/pair?h=1.2.3.4&p=1&k=$key"))
        assertNull(parsePairingLink("decompbuddy://pair?h=1.2.3.4&p=47613&k=c2hvcnQ="))
        assertNull(parsePairingLink("decompbuddy://pair?h=&p=47613&k=$key"))
        assertNull(parsePairingLink("decompbuddy://pair?h=1.2.3.4&p=99999&k=$key"))
        assertNull(parsePairingLink("not a link at all"))
    }

    @Test fun firstSyncJoinsBothLists() {
        assertEquals(setOf("a", "b", "c"), mergeWishlist(setOf("a", "b"), setOf("b", "c"), null))
    }

    @Test fun removalsOnEitherSideStick() {
        val last = setOf("a", "b", "c")
        assertEquals(setOf("b", "c", "phone-new"), mergeWishlist(setOf("b", "c", "phone-new"), last, last))      // removed on the phone
        assertEquals(setOf("a", "c", "pc-new"), mergeWishlist(last, setOf("a", "c", "pc-new"), last))            // removed on the computer
        assertEquals(last, mergeWishlist(last, last, last))
    }

    @Test fun comparesVersions() {
        assertTrue(isNewerVersion("0.3.0", "0.2.0"))
        assertTrue(isNewerVersion("0.10.0", "0.9.5"))
        assertTrue(isNewerVersion("1.0", "0.99.9"))
        assertFalse(isNewerVersion("0.2.0", "0.2.0"))
        assertFalse(isNewerVersion("0.2", "0.2.0"))
        assertFalse(isNewerVersion("0.1.9", "0.2.0"))
    }
}
