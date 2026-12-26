package com.elsewhere.roleplay

import android.content.Context
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.buffer
import kotlinx.coroutines.flow.callbackFlow
import kotlinx.coroutines.withContext
import okhttp3.Call
import okhttp3.Callback
import okhttp3.CookieJar
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response
import org.json.JSONObject
import java.io.IOException
import java.util.concurrent.TimeUnit

const val ELSEWHERE_ORIGIN = "https://elsewhere.subhranilsaha.workers.dev"
class ApiException(val status: Int, override val message: String): IOException(message)

class ElsewhereApi(
    private val origin: String,
    cookies: CookieJar
) {
    constructor(context: Context): this(ELSEWHERE_ORIGIN, SecureCookies(context, ELSEWHERE_ORIGIN))
    private val client = OkHttpClient.Builder()
        .cookieJar(cookies)
        .followRedirects(false).followSslRedirects(false)
        .connectTimeout(15, TimeUnit.SECONDS).readTimeout(205, TimeUnit.SECONDS)
        .writeTimeout(15, TimeUnit.SECONDS).retryOnConnectionFailure(false)
        .build()
    private fun request(path: String, method: String = "GET", body: JSONObject? = null, stream: Boolean = false): Request {
        require(path.startsWith("/") && !path.startsWith("//") && !path.contains("://"))
        val builder = Request.Builder().url(origin + "/api" + path)
            .header("Origin", origin).header("Accept", if (stream) "text/event-stream" else "application/json")
            .header("User-Agent", "Elsewhere-Android/1.0")
        return builder.method(method, if (method in listOf("POST", "PUT", "PATCH"))
            (body ?: JSONObject()).toString().toRequestBody("application/json; charset=utf-8".toMediaType()) else null).build()
    }
    private fun Response.check() {
        if (!isSuccessful) {
            val raw = body?.string().orEmpty()
            val error = runCatching { JSONObject(raw).optString("error") }.getOrDefault("")
            throw ApiException(code, error.ifBlank { "Request failed (HTTP $code). Please try again." })
        }
    }
    suspend fun json(path: String, method: String = "GET", body: JSONObject? = null): JSONObject =
        withContext(Dispatchers.IO) {
            client.newCall(request(path, method, body)).execute().use {
                it.check(); JSONObject(it.body?.string() ?: "{}")
            }
        }
    suspend fun text(path: String): String = withContext(Dispatchers.IO) {
        client.newCall(request(path)).execute().use { it.check(); it.body?.string().orEmpty() }
    }
    fun stream(conversationId: String, content: String, requestId: String): Flow<StreamEvent> = callbackFlow {
        val call = client.newCall(request("/conversations/$conversationId/messages", "POST",
            payload("content" to content, "requestId" to requestId), stream = true))
        call.enqueue(object : Callback {
            override fun onFailure(call: Call, e: IOException) { close(e) }
            override fun onResponse(call: Call, response: Response) {
                try {
                    response.use { r ->
                        r.check()
                        val source = r.body?.source() ?: throw IOException("Empty response")
                        readSse({ source.readUtf8Line() }) { event -> trySend(event) }
                    }
                    close()
                } catch (e: Exception) { close(e) }
            }
        })
        awaitClose { call.cancel() }
    }.buffer(Channel.UNLIMITED)
    suspend fun status() = Status.from(json("/status"))
    suspend fun characters(admin: Boolean = false) =
        json(if (admin) "/admin/characters" else "/characters").objects("characters").map { Character.from(it) }
    suspend fun conversations() = json("/conversations").objects("conversations").map { Conversation.from(it) }
    suspend fun conversation(id: String) = Conversation.from(json("/conversations/$id").getJSONObject("conversation"))
    suspend fun start(id: String) = Conversation.from(json("/conversations", "POST",
        payload("characterId" to id)).getJSONObject("conversation"))
    suspend fun newChat(id: String) = Conversation.from(json("/conversations/$id/new", "POST").getJSONObject("conversation"))
}
