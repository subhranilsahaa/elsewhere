package com.elsewhere.roleplay

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import okhttp3.Cookie
import okhttp3.CookieJar
import okhttp3.HttpUrl
import okhttp3.HttpUrl.Companion.toHttpUrl
import org.json.JSONArray
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/** Only first-party session cookies, encrypted at rest using a non-exportable Android Keystore key. */
class SecureCookies(context: Context, private val origin: String) : CookieJar {
    private val prefs = context.applicationContext.getSharedPreferences("secure_session", Context.MODE_PRIVATE)
    private val base = origin.toHttpUrl()
    private var initialized = false
    private val cookies = mutableListOf<Cookie>()
    private val alias = "elsewhere.session.v1"
    private fun key(): SecretKey {
        val keystore = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        (keystore.getKey(alias, null) as? SecretKey)?.let { return it }
        return KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore").run {
            init(KeyGenParameterSpec.Builder(alias, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).setKeySize(256).build())
            generateKey()
        }
    }
    private fun load() {
        if (initialized) return
        initialized = true
        try {
            val stored = prefs.getString("ciphertext", null) ?: return
            val parts = stored.split(':', limit = 2)
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            cipher.init(Cipher.DECRYPT_MODE, key(), GCMParameterSpec(128, Base64.decode(parts[0], Base64.NO_WRAP)))
            val array = JSONArray(String(cipher.doFinal(Base64.decode(parts[1], Base64.NO_WRAP)), Charsets.UTF_8))
            for (i in 0 until array.length()) {
                Cookie.parse(base, array.getString(i))?.takeIf { accepted(it) && it.expiresAt > System.currentTimeMillis() }
                    ?.let(cookies::add)
            }
        } catch (_: Exception) {
            // A restored or invalidated key must never cause plaintext fallback.
            prefs.edit().remove("ciphertext").apply()
            cookies.clear()
        }
    }
    private fun accepted(cookie: Cookie) = cookie.secure && cookie.httpOnly &&
        cookie.domain == base.host && cookie.hostOnly &&
        cookie.name in setOf("elsewhere_session", "elsewhere_admin", "elsewhere_account")
    private fun persist() {
        try {
            val array = JSONArray()
            cookies.forEach { array.put(it.toString()) }
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            cipher.init(Cipher.ENCRYPT_MODE, key())
            val encrypted = cipher.doFinal(array.toString().toByteArray(Charsets.UTF_8))
            prefs.edit().putString("ciphertext", Base64.encodeToString(cipher.iv, Base64.NO_WRAP) + ":" +
                Base64.encodeToString(encrypted, Base64.NO_WRAP)).apply()
        } catch (_: Exception) {
            // Continue in memory until app closes; no unencrypted token storage.
            prefs.edit().remove("ciphertext").apply()
        }
    }
    @Synchronized override fun saveFromResponse(url: HttpUrl, incoming: List<Cookie>) {
        if (url.host != base.host || !url.isHttps) return
        load()
        for (cookie in incoming.filter(::accepted)) {
            cookies.removeAll { it.name == cookie.name && it.path == cookie.path }
            if (cookie.expiresAt > System.currentTimeMillis()) cookies.add(cookie)
        }
        persist()
    }
    @Synchronized override fun loadForRequest(url: HttpUrl): List<Cookie> {
        if (url.host != base.host || !url.isHttps) return emptyList()
        load()
        cookies.removeAll { it.expiresAt <= System.currentTimeMillis() }
        return cookies.filter { it.matches(url) }
    }
}
