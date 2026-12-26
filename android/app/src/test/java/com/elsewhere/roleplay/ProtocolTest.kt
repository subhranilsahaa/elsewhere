package com.elsewhere.roleplay
import org.junit.Assert.*
import org.junit.Test
import org.json.JSONObject
import okhttp3.CookieJar
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.flow.toList

class ProtocolTest {
    @Test fun streamPreservesUnicodeAndProvider() {
        val sse = ": heartbeat\ndata: {\"provider\":\"gemini\",\"model\":\"gemini-helium\"}\n\ndata: {\"delta\":\"A😀\"}\n\ndata: {\"done\":true}\n\n"
        val events = mutableListOf<StreamEvent>()
        val reader = sse.reader().buffered()
        readSse(reader::readLine,events::add)
        assertEquals(StreamEvent.Provider("gemini","gemini-helium"),events[0])
        assertEquals(StreamEvent.Delta("A😀"),events[1])
        assertEquals(StreamEvent.Done,events[2])
        assertEquals(1,"A😀".nextCodePointOffset(0))
        assertEquals(3,"A😀".nextCodePointOffset(1))
    }
    @Test fun streamUsesServerProtocolAndOrigin() = runBlocking {
        MockWebServer().use { server ->
            server.enqueue(MockResponse().setResponseCode(200).addHeader("Content-Type","text/event-stream")
                .setBody("data: {\"delta\":\"Hello\"}\n\ndata: {\"done\":true}\n\n"))
            val origin=server.url("/").toString().trimEnd('/')
            val client=ElsewhereApi(origin,CookieJar.NO_COOKIES)
            val events=client.stream("chat-1","hello","request-1").toList()
            assertEquals(listOf(StreamEvent.Delta("Hello"),StreamEvent.Done),events)
            val req=server.takeRequest()
            assertEquals("POST",req.method)
            assertEquals("/api/conversations/chat-1/messages",req.path)
            assertEquals(origin,req.getHeader("Origin"))
            assertEquals("request-1",JSONObject(req.body.readUtf8()).getString("requestId"))
        }
    }
    @Test fun characterAndAccountContract() {
        val c=Character.from(JSONObject("""{"id":"one","name":"Demo","avatar":"batman","visibility":"published","version":2}"""))
        assertEquals("one",c.id);assertEquals("batman",c.avatar);assertEquals(2,c.version)
        val s=Status.from(JSONObject("""{"admin":false,"inference":true,"account":{"username":"demo","mustChange":false}}"""))
        assertEquals("demo",s.account?.username);assertFalse(s.admin);assertTrue(s.inference)
    }
    @Test fun serverErrorsAreDisplayedRatherThanFakeReplies() {
        val events=mutableListOf<StreamEvent>()
        val r="data: {\"error\":\"Quota exceeded\"}\n\n".reader().buffered()
        readSse(r::readLine,events::add)
        assertEquals(listOf(StreamEvent.Error("Quota exceeded")),events)
    }
    @Test fun layoutAdaptsToScreensAndTextScaling() {
        assertEquals(NavigationMode.COMPACT, navigationMode(360f, 1f))
        assertEquals(NavigationMode.RAIL, navigationMode(720f, 1f))
        assertEquals(NavigationMode.SIDEBAR, navigationMode(1200f, 1f))
        assertEquals(NavigationMode.COMPACT, navigationMode(720f, 1.8f))
        assertEquals(1, discoveryColumns(320f, 1f))
        assertEquals(2, discoveryColumns(360f, 1f))
        assertEquals(3, discoveryColumns(850f, 1f))
        assertEquals(4, discoveryColumns(1300f, 1f))
        assertEquals(1, discoveryColumns(390f, 1.5f))
    }
    @Test fun frameBatchedRevealNeverSplitsUnicode() {
        val text = "A😀B🎉" + "x".repeat(300)
        var offset = 0
        var updates = 0
        while (offset < text.length) {
            val next = text.nextRevealOffset(offset)
            assertTrue(next > offset && next <= text.length)
            assertFalse(java.lang.Character.isHighSurrogate(text[next - 1]))
            offset = next
            updates++
        }
        assertTrue(updates < text.codePointCount(0, text.length))
        assertEquals(3, "A😀".nextRevealOffset(1))
    }
}
