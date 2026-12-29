package com.elsewhere.roleplay

import android.content.Context
import java.net.URI
import java.security.MessageDigest
import java.security.SecureRandom
import java.util.Base64

/** Browser OAuth returns a short-lived ticket, never an account session.
 * Only the app with this one-time verifier can redeem it. */
internal object GoogleProof {
    private val proofPattern = Regex("[A-Za-z0-9_-]{43}")
    private val ticketPattern = Regex("[A-Za-z0-9_-]{16}\\.[A-Za-z0-9_-]{1,1183}")
    private fun encode(bytes: ByteArray) = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes)
    fun verifier(): String = encode(ByteArray(32).also(SecureRandom()::nextBytes))
    fun challenge(verifier: String): String {
        require(proofPattern.matches(verifier))
        return encode(MessageDigest.getInstance("SHA-256").digest(verifier.toByteArray(Charsets.UTF_8)))
    }
    data class Return(val state: String, val ticket: String?)
    fun parse(raw: String?): Return? = runCatching {
        if (raw == null || raw.length > 1800) return null
        val uri = URI(raw)
        if (uri.scheme != "com.elsewhere.roleplay" || uri.host != "auth" ||
            uri.rawPath != "/google" || uri.port != -1 || uri.rawUserInfo != null || uri.rawFragment != null) return null
        val pairs = (uri.rawQuery ?: return null).split("&").map {
            val parts = it.split("=", limit = 2)
            if (parts.size != 2) return null
            parts[0] to parts[1]
        }
        if (pairs.size != 2 || pairs.map { it.first }.distinct().size != 2) return null
        val values = pairs.toMap()
        val state = values["state"] ?: return null
        if (!proofPattern.matches(state)) return null
        val ticket = values["ticket"]
        if (ticket != null && ticketPattern.matches(ticket)) Return(state, ticket)
        else if (values["error"] == "1") Return(state, null) else null
    }.getOrNull()
}

/** App-private, non-backed-up, ten-minute verifier; session cookies remain
 * encrypted by SecureCookies. Persist only the proof across browser/process recreation. */
internal class PendingGoogleLogin(context: Context) {
    private val prefs = context.applicationContext.getSharedPreferences("pending_google_login", Context.MODE_PRIVATE)
    fun start(): String {
        val verifier = GoogleProof.verifier()
        check(prefs.edit().putString("verifier", verifier)
            .putLong("expires", System.currentTimeMillis() + 10 * 60_000L).commit()) { "Could not start Google sign-in. Try again." }
        return "$ELSEWHERE_ORIGIN/api/auth/google/start?android_challenge=${GoogleProof.challenge(verifier)}"
    }
    fun accept(result: GoogleProof.Return): String? {
        val verifier = prefs.getString("verifier", null) ?: return null
        if (System.currentTimeMillis() >= prefs.getLong("expires", 0)) { clear(); return null }
        if (runCatching { GoogleProof.challenge(verifier) }.getOrNull() != result.state) return null
        clear()
        return verifier
    }
    fun clear() { prefs.edit().clear().apply() }
}
