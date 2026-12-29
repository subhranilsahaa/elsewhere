package com.elsewhere.roleplay

import androidx.compose.runtime.Immutable
import org.json.JSONArray
import org.json.JSONObject

@Immutable data class Character(
    val id: String, val name: String, val universe: String, val tag: String,
    val description: String, val avatar: String, val visibility: String, val version: Int,
    val slug: String = id, val personaJson: String? = null, val owned: Boolean = false
) {
    fun toJson() = JSONObject().apply {
        put("id", id); put("slug", slug); put("name", name); put("universe", universe)
        put("tag", tag); put("description", description); put("avatar", avatar)
        put("visibility", visibility); put("persona", JSONObject(personaJson ?: "{}"))
    }
    companion object {
        fun from(o: JSONObject) = Character(o.optString("id"), o.optString("name"),
            o.optString("universe"), o.optString("tag"), o.optString("description"),
            o.optString("avatar"), o.optString("visibility", "published"), o.optInt("version"),
            o.optString("slug", o.optString("id")), o.optJSONObject("persona")?.toString(2), o.optBoolean("owned"))
    }
}
@Immutable data class Message(val role: String, val content: String)
data class Conversation(
    val id: String, val characterId: String, val name: String, val personaVersion: Int,
    val test: Boolean, val updated: Long, val messages: List<Message>
) {
    companion object {
        fun from(o: JSONObject) = Conversation(
            o.optString("id"), o.optString("characterId"), o.optString("name"),
            o.optInt("personaVersion"), o.optBoolean("test"), o.optLong("updated"),
            o.objects("messages").map { Message(it.optString("role"), it.optString("content")) }
        )
    }
}
@Immutable data class Account(val username: String, val mustChange: Boolean,
    val personal: Boolean = false, val displayName: String = username)
@Immutable data class Status(
    val account: Account?, val admin: Boolean, val inference: Boolean, val model: String,
    val providerMode: String, val gemini: String, val geminiLite: String, val groq: String,
    val qwen: String, val cloud: String, val localOnline: Boolean, val googleConfigured: Boolean = false
) {
    companion object {
        fun from(o: JSONObject) = Status(
            o.optJSONObject("account")?.let { Account(it.optString("username"), it.optBoolean("mustChange"), it.optBoolean("personal"), it.optString("displayName", it.optString("username"))) },
            o.optBoolean("admin"), o.optBoolean("inference"), o.optString("model"),
            o.optString("providerMode"), o.optString("geminiModel"), o.optString("geminiFallbackModel"),
            o.optString("groqModel"), o.optString("qwenModel"), o.optString("cloudModel"), o.optBoolean("localOnline"), o.optBoolean("googleConfigured")
        )
    }
}
fun JSONObject.objects(key: String): List<JSONObject> = optJSONArray(key)?.let { array ->
    (0 until array.length()).mapNotNull { array.optJSONObject(it) }
} ?: emptyList()
fun payload(vararg pairs: Pair<String, Any?>): JSONObject = JSONObject().apply {
    for ((key, value) in pairs) put(key, value ?: JSONObject.NULL)
}
sealed interface StreamEvent {
    data class Delta(val text: String): StreamEvent
    data class Provider(val provider: String, val model: String): StreamEvent
    data class Error(val message: String): StreamEvent
    data object Done: StreamEvent
    companion object {
        fun parse(data: String): StreamEvent? {
            val o = JSONObject(data)
            return when {
                o.has("error") -> Error(o.optString("error"))
                o.optBoolean("done") -> Done
                o.has("delta") -> Delta(o.optString("delta"))
                o.has("provider") -> Provider(o.optString("provider"), o.optString("model"))
                else -> null
            }
        }
    }
}
fun readSse(readLine: () -> String?, emit: (StreamEvent) -> Unit) {
    val data = StringBuilder()
    fun flush() {
        if (data.isNotEmpty()) {
            StreamEvent.parse(data.toString())?.let(emit)
            data.clear()
        }
    }
    while (true) {
        val line = readLine() ?: break
        if (line.isEmpty()) flush()
        else if (line.startsWith("data:")) {
            if (data.isNotEmpty()) data.append('\n')
            data.append(line.substring(5).removePrefix(" "))
        }
    }
    flush()
}
// A Unicode code point is the smallest tick, so a supplementary character never displays half a surrogate.
fun String.nextCodePointOffset(start: Int): Int =
    if (start >= length) length else start + CharacterCodePoints.count(codePointAt(start))
private object CharacterCodePoints {
    fun count(codePoint: Int) = java.lang.Character.charCount(codePoint)
}

// Adaptive batch size keeps the typewriter responsive without producing a state change per code point.
// Advance by Unicode code points, never through a surrogate pair.
fun String.nextRevealOffset(start: Int): Int {
    val remaining = length - start
    val count = when {
        remaining > 240 -> 10
        remaining > 100 -> 5
        remaining > 36 -> 3
        else -> 1
    }
    var offset = start.coerceIn(0, length)
    repeat(count) { if (offset < length) offset = nextCodePointOffset(offset) }
    return offset
}
