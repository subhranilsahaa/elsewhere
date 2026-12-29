package com.elsewhere.roleplay

import android.app.Application
import androidx.compose.runtime.Immutable
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.collect
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.coroutineScope
import org.json.JSONObject
import java.util.UUID

enum class Page { DISCOVER, HISTORY, CHAT, STUDIO, ACCOUNTS, ADMIN_HISTORY, CHARACTER, PROVIDERS, HELP }
data class UiState(
    val booting: Boolean = true, val busy: Boolean = false, val status: Status? = null,
    val characters: List<Character> = emptyList(), val sessions: List<Conversation> = emptyList(),
    val page: Page = Page.DISCOVER, val chat: Conversation? = null, val edit: Character? = null,
    val error: String? = null
)
@Immutable data class Generation(val active: Boolean = false, val text: String = "", val label: String = "")

class ElsewhereViewModel(application: Application): AndroidViewModel(application) {
    val api = ElsewhereApi(application)
    private val _state = MutableStateFlow(UiState())
    val state = _state.asStateFlow()
    private val _generation = MutableStateFlow(Generation())
    val generation = _generation.asStateFlow()
    private var streamJob: Job? = null
    private val pendingGoogle = PendingGoogleLogin(application)
    init { reload() }

    private fun change(block: (UiState) -> UiState) = _state.update(block)
    fun error(message: String) { change { it.copy(error = message) } }
    fun dismissError() { change { it.copy(error = null) } }
    private suspend fun updateStatus() {
        val s = api.status()
        val signed = s.admin || (s.account != null && !s.account.mustChange)
        val chars = if (signed) api.characters(s.admin).let { list ->
            if (s.account?.personal == true && !s.admin) list.filter { it.visibility == "private" && it.owned } else list
        } else emptyList()
        val chats = if (signed) api.conversations() else emptyList()
        change { prior ->
            prior.copy(status = s, characters = chars, sessions = chats,
                page = if (!signed) Page.DISCOVER else if (s.admin && (prior.status?.admin != true)) Page.STUDIO
                      else if (!s.admin && prior.page in listOf(Page.STUDIO, Page.ACCOUNTS, Page.ADMIN_HISTORY, Page.CHARACTER, Page.PROVIDERS)) Page.DISCOVER
                      else prior.page,
                chat = if (signed) prior.chat else null, edit = if (s.admin) prior.edit else null)
        }
    }
    fun runAction(action: suspend () -> Unit) {
        if (_state.value.busy) return
        change { it.copy(busy = true, error = null) }
        viewModelScope.launch {
            try { action() }
            catch (e: CancellationException) { throw e }
            catch (e: Exception) {
                if (e is ApiException && e.status in listOf(401,403) && _state.value.status != null) {
                    runCatching { updateStatus() }
                }
                error(e.message ?: "Something went wrong. Please try again.")
            } finally { change { it.copy(busy = false, booting = false) } }
        }
    }
    fun reload() = runAction { updateStatus() }
    fun beginGoogleLogin(): String = pendingGoogle.start()
    fun completeGoogleLogin(link: String) {
        val result = GoogleProof.parse(link) ?: return
        val verifier = pendingGoogle.accept(result)
        viewModelScope.launch {
            state.first { !it.busy }
            if (_state.value.status?.let { it.admin || it.account != null } == true) return@launch
            if (verifier == null || result.ticket == null) {
                error("Google sign-in did not complete. Tap Continue with Google to try again.")
                return@launch
            }
            runAction {
                api.json("/auth/google/android/exchange", "POST", payload("ticket" to result.ticket, "verifier" to verifier))
                change { UiState(booting = false, busy = true) }
                updateStatus()
            }
        }
    }
    fun login(username: String, password: String, admin: Boolean) = runAction {
        pendingGoogle.clear()
        // A status request establishes the first-party guest cookie used by admin authentication.
        val status = api.status()
        if (admin && status.account != null) api.json("/auth/logout", "POST")
        if (admin) api.json("/admin/login", "POST", payload("key" to password))
        else api.json("/auth/login", "POST", payload("username" to username.trim(), "password" to password, "importChats" to false))
        updateStatus()
    }
    fun logout() = runAction {
        pendingGoogle.clear()
        if (_generation.value.active) throw IllegalStateException("Stop the current reply first.")
        if (_state.value.status?.admin == true) api.json("/admin/logout", "POST")
        else api.json("/auth/logout", "POST")
        change { UiState(booting = false, busy = true) }
        updateStatus()
    }
    fun changePassword(current: String, replacement: String) = runAction {
        api.json("/auth/password","POST",payload("current" to current,"password" to replacement))
        updateStatus()
    }
    fun navigate(page: Page) {
        if (page == _state.value.page) return
        if (_generation.value.active && page != Page.CHAT) { error("Wait for the reply to finish or stop it."); return }
        if (page in listOf(Page.STUDIO,Page.ACCOUNTS,Page.ADMIN_HISTORY,Page.CHARACTER,Page.PROVIDERS) && _state.value.status?.admin != true) return
        change { it.copy(page = page, error = null) }
        if (page == Page.HISTORY) runAction { val chats = api.conversations(); change { it.copy(sessions = chats) } }
    }
    private fun open(chat: Conversation) {
        change { it.copy(page = Page.CHAT, chat = chat, sessions = listOf(chat) + it.sessions.filterNot { s -> s.id == chat.id }) }
        _generation.value = Generation()
    }
    fun openChat(id: String) {
        if (_generation.value.active) return
        runAction { open(api.conversation(id)) }
    }
    fun startChat(character: Character) {
        if (_generation.value.active) return
        runAction { open(api.start(character.id)) }
    }
    fun newChat() {
        val id = _state.value.chat?.id ?: return
        if (_generation.value.active) return
        runAction { open(api.newChat(id)) }
    }
    fun refreshChat() {
        val id = _state.value.chat?.id ?: return
        if (_generation.value.active) return
        runAction { open(api.conversation(id)) }
    }
    fun send(content: String) {
        val chat = _state.value.chat ?: return
        val text = content.trim()
        if (text.isEmpty() || text.length > 5000 || _generation.value.active || _state.value.busy) return
        val optimistic = chat.copy(messages = chat.messages + Message("user",text), updated = System.currentTimeMillis())
        change { it.copy(chat = optimistic, error = null) }
        _generation.value = Generation(active = true)
        streamJob = viewModelScope.launch {
            val accumulated = StringBuilder()
            var confirmed = false
            var streamEnded = false
            var streamError: String? = null
            var label = ""
            var visible = 0
            var cancelled = false
            try {
                coroutineScope {
                    launch {
                        try {
                            api.stream(chat.id, text, UUID.randomUUID().toString()).collect { event ->
                                when (event) {
                                    is StreamEvent.Delta -> accumulated.append(event.text)
                                    is StreamEvent.Provider -> label = event.model.ifBlank { if (event.provider == "scene") "Roleplay" else event.provider }
                                    is StreamEvent.Error -> streamError = event.message
                                    StreamEvent.Done -> confirmed = true
                                }
                            }
                        } catch (e: CancellationException) { throw e }
                        catch (e: Exception) { streamError = e.message ?: "Connection interrupted." }
                        finally { streamEnded = true }
                    }
                    // Batch visible code points at a bounded cadence instead of publishing up to 200
                    // snapshots per second. Only the active assistant bubble observes the text.
                    while (!streamEnded || visible < accumulated.length) {
                        if (visible < accumulated.length) {
                            val available = accumulated.toString()
                            visible = available.nextRevealOffset(visible)
                            _generation.value = Generation(true, available.substring(0, visible), label)
                            delay(16)
                        } else {
                            if (_generation.value.label != label) _generation.value = _generation.value.copy(label = label)
                            delay(25)
                        }
                    }
                }
                if (!confirmed || streamError != null) {
                    error(streamError ?: "Reply interrupted. Refresh the chat before sending again.")
                }
                // Only trust the server for persisted message history. Fall back to visible text if fetch fails.
                if (confirmed) {
                    val saved = runCatching { api.conversation(chat.id) }.getOrElse {
                        optimistic.copy(messages = optimistic.messages + Message("assistant", accumulated.toString()))
                    }
                    change { it.copy(chat = saved, sessions = listOf(saved) + it.sessions.filterNot { s -> s.id == saved.id }) }
                } else {
                    val saved = runCatching { api.conversation(chat.id) }.getOrNull()
                    if (saved != null) change { it.copy(chat = saved, sessions = listOf(saved) + it.sessions.filterNot { s -> s.id == saved.id }) }
                    else if (visible > 0) change { it.copy(chat = optimistic.copy(messages = optimistic.messages + Message("assistant", accumulated.substring(0, visible)))) }
                }
            } catch (_: CancellationException) {
                cancelled = true
                // Stop cancels the display and socket; the server may finish and persist independently.
            } finally {
                if (cancelled) {
                    if (visible > 0) change { it.copy(chat = optimistic.copy(messages = optimistic.messages + Message("assistant", accumulated.substring(0, visible)))) }
                    error("Stopped. Refresh to recover any reply that finished on the server.")
                }
                _generation.value = Generation(label = label)
            }
        }
    }
    fun stop() { streamJob?.cancel() }

    fun editCharacter(character: Character) {
        if (_state.value.status?.admin == true) change { it.copy(edit = character, page = Page.CHARACTER) }
    }
    fun createCharacter() {
        val id = UUID.randomUUID().toString()
        val template = getApplication<Application>().assets.open("persona-example.json").bufferedReader().use { it.readText() }
        editCharacter(Character(id,"","","","","","draft",0, id, template))
    }
    fun saveCharacter(character: Character, publish: Boolean) = runAction {
        require(character.name.isNotBlank()) { "Display name required." }
        val draft = character.copy(visibility = if (publish) "published" else "draft")
        val payload = draft.toJson()
        val p = payload.getJSONObject("persona")
        require(p.opt("schema_version") is Number && p.optInt("schema_version") == 1) { "schema_version must be the number 1." }
        val result = Character.from(api.json("/admin/characters/${draft.id}", "PUT", payload).getJSONObject("character"))
        val chars = api.characters(true)
        change { it.copy(edit = result, characters = chars) }
    }
    fun testChat(character: Character) = runAction {
        val payload = character.toJson()
        val result = api.json("/admin/test-chat","POST",payload("character" to payload))
        open(Conversation.from(result.getJSONObject("conversation")))
    }
}
