package com.elsewhere.roleplay

import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject

private val setupTopics = listOf(
    "Connect AI" to "How do I connect my own AI provider?",
    "Gemini" to "How do I connect my Gemini API key?",
    "Groq" to "How do I connect my Groq API key?",
    "Make a bot" to "How do I create my own character?",
    "Fix a chat" to "Why is my character not answering?"
)

@Composable
fun HelpScreen(api: ElsewhereApi, navigateBackOrMenu: () -> Unit, wide: Boolean) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val listState = rememberLazyListState()
    var question by remember { mutableStateOf("") }
    var messages by remember { mutableStateOf(listOf(Message("assistant", "Hi! I’m Elsewhere Help. Ask me how to sign in, connect AI, create a character or fix a chat."))) }
    var history by remember { mutableStateOf(emptyList<Message>()) }
    var busy by remember { mutableStateOf(false) }
    var guide by remember { mutableStateOf(false) }
    fun ask(raw: String) {
        val content = raw.trim()
        if (content.isBlank() || busy) return
        question = ""
        busy = true
        val user = Message("user", content)
        messages = messages + user
        scope.launch {
            val requestHistory = history.takeLast(6) + user
            try {
                val array = JSONArray()
                requestHistory.forEach { array.put(JSONObject().put("role", it.role).put("content", it.content)) }
                val reply = api.json("/help", "POST", JSONObject().put("messages", array)).optString("reply")
                if (reply.isBlank()) throw IllegalStateException("No help reply. Try again.")
                val answer = Message("assistant", reply)
                history = requestHistory + answer
                messages = messages + answer
            } catch (e: CancellationException) { throw e }
            catch (e: Exception) {
                messages = messages + Message("assistant", e.message ?: "Support is temporarily unavailable. Use the quick guide below.")
            } finally { busy = false }
        }
    }
    LaunchedEffect(messages.size, busy) {
        if (messages.isNotEmpty()) listState.animateScrollToItem(messages.lastIndex)
    }
    Column(Modifier.fillMaxSize().imePadding()) {
        PageHeader("Elsewhere Help", navigateBackOrMenu, wide) { Ghost("Setup guide", { guide = !guide }) }
        Column(Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 8.dp), verticalArrangement = Arrangement.spacedBy(9.dp)) {
            Text("AI support · Uses Elsewhere’s shared quota, even before you connect an AI. Never share API keys or passwords here. Messages are sent to a cloud AI provider.", color = Muted, fontSize = 12.sp, lineHeight = 18.sp)
            LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                items(setupTopics, key = { it.first }) { (label, prompt) ->
                    AssistChip(onClick = { ask(prompt) }, label = { Text(label) }, enabled = !busy)
                }
            }
            if (guide) PanelCard(Modifier.fillMaxWidth()) {
                Text("1. Sign in on the website with Google.\n2. Open My AI. Connect OpenRouter, or create a Gemini/Groq key and enter it only in My AI.\n3. Select a model, save, and create a bot in My characters.", color = TextMain, fontSize = 13.sp, lineHeight = 19.sp)
                Ghost("Open website", { context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(ELSEWHERE_ORIGIN))) })
            }
        }
        LazyColumn(Modifier.weight(1f).fillMaxWidth(), state = listState, contentPadding = PaddingValues(14.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            items(messages.size) { i ->
                val item = messages[i]
                Column(Modifier.fillMaxWidth(), horizontalAlignment = if (item.role == "user") Alignment.End else Alignment.Start) {
                    Text(if (item.role == "user") "You" else "Elsewhere Help", color = Muted, fontSize = 11.sp)
                    Text(item.content, modifier = Modifier.widthIn(max = 600.dp).background(if (item.role == "user") SurfaceDark else Panel, RoundedCornerShape(16.dp))
                        .border(1.dp, Line, RoundedCornerShape(16.dp)).padding(12.dp), color = TextMain, fontSize = 15.sp, lineHeight = 22.sp)
                }
            }
        }
        if (busy) Text("Thinking…", Modifier.padding(horizontal = 16.dp), color = Muted, fontSize = 12.sp)
        Row(Modifier.fillMaxWidth().padding(12.dp), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.Bottom) {
            Field("", question, { question = it.take(600) }, Modifier.weight(1f), placeholder = "Ask about Elsewhere…", lines = 2, maxLines = 4, enabled = !busy)
            Primary("Send", { ask(question) }, enabled = !busy && question.isNotBlank())
        }
        TextButton(onClick = { context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("$ELSEWHERE_ORIGIN/rights.html"))) }, modifier = Modifier.align(Alignment.CenterHorizontally)) {
            Text("Fan content & copyright", fontSize = 12.sp, color = Muted)
        }
    }
}
