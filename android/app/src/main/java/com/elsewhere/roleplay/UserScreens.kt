package com.elsewhere.roleplay

import android.content.Intent
import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.*
import androidx.compose.animation.core.tween
import androidx.compose.foundation.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ArrowForward
import androidx.compose.material.icons.filled.ArrowBack
import androidx.compose.material.icons.filled.Menu
import androidx.compose.material.icons.filled.MoreVert
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Send
import androidx.compose.material.icons.filled.Check
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.foundation.selection.selectable
import androidx.compose.ui.semantics.Role
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.*
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.GridItemSpan
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.lazy.grid.rememberLazyGridState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.*
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.*
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.*
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

@Composable fun LoginScreen(state: UiState, vm: ElsewhereViewModel) {
    var admin by rememberSaveable { mutableStateOf(false) }
    var username by rememberSaveable { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var replacement by remember { mutableStateOf("") }
    val mustChange = state.status?.account?.mustChange == true && state.status?.admin != true
    val context = LocalContext.current
    val focus = LocalFocusManager.current
    val form: @Composable (Modifier) -> Unit = { modifier ->
        Column(modifier, verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Brand()
            Spacer(Modifier.height(10.dp))
            Text(if (mustChange) "Change password." else if (admin) "Admin sign in" else "Welcome back.",
                fontSize = 32.sp, lineHeight = 36.sp, fontWeight = FontWeight.SemiBold, letterSpacing = (-1.5).sp)
            Text(if (mustChange) "Update your password to continue." else if (admin) "Manage characters and access."
                else "Sign in to continue your conversations.", color = Muted, fontSize = 14.sp)
            if (state.error != null) Text(state.error, color = Danger, fontSize = 13.sp)
            Spacer(Modifier.height(4.dp))
            if (!admin && !mustChange) Field("Username", username, { username = it.take(40) }, placeholder = "Username", enabled = !state.busy)
            Field(if (mustChange) "Current password" else if (admin) "Admin access key" else "Password", password,
                { password = it.take(if (admin) 500 else 72) }, password = true, enabled = !state.busy,
                keyboard = KeyboardOptions(keyboardType = KeyboardType.Password))
            if (mustChange) Field("New password", replacement, { replacement = it.take(72) }, password = true,
                keyboard = KeyboardOptions(keyboardType = KeyboardType.Password))
            Primary(if (state.busy) "Please wait…" else if (mustChange) "Update password" else "Sign in", {
                focus.clearFocus()
                if (mustChange) vm.changePassword(password,replacement) else vm.login(username,password,admin)
                password = ""; replacement = ""
            }, Modifier.fillMaxWidth(), !state.busy && password.isNotBlank() && (admin || mustChange || username.isNotBlank()) && (!mustChange || replacement.length >= 12))
            if (!admin && !mustChange) {
                if (state.status?.googleConfigured == true) Primary("Continue with Google", {
                    focus.clearFocus()
                    runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(vm.beginGoogleLogin()))) }
                        .onFailure { vm.error("Unable to open Google sign-in. Check that a browser is installed and try again.") }
                }, Modifier.fillMaxWidth(), !state.busy)
                Ghost("Need help setting up?", { vm.navigate(Page.HELP) }, Modifier.fillMaxWidth(), !state.busy)
                TextButton(onClick = { runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("$ELSEWHERE_ORIGIN/rights.html"))) }.onFailure { vm.error("No browser available.") } }) { Text("Fan content & copyright", color = Muted, fontSize = 12.sp) }
            }
            if (mustChange) Ghost("Sign out", vm::logout, Modifier.fillMaxWidth(), !state.busy)
            else Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                TextButton(onClick = { runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("$ELSEWHERE_ORIGIN/privacy.html"))) }
                    .onFailure { vm.error("No browser is available to open the privacy policy.") } }) { Text("Privacy", color = Muted, fontSize = 12.sp) }
                TextButton(onClick = { admin = !admin; password = ""; vm.dismissError() }, enabled = !state.busy) {
                    Text(if (admin) "User sign in" else "Admin sign in", color = TextMain, fontSize = 12.sp)
                }
            }
            if (!admin && !mustChange) Text("Fictional AI roleplay. Unofficial fan content; no affiliation or endorsement. Cloud AI providers process messages; avoid sharing sensitive information.",
                color = Muted, fontSize = 11.sp, lineHeight = 16.sp)
        }
    }
    BoxWithConstraints(Modifier.fillMaxSize().imePadding()) {
        val split = maxWidth >= 800.dp && maxHeight >= 420.dp && LocalDensity.current.fontScale <= 1.3f
        if (split) {
            Row(Modifier.fillMaxSize().padding(20.dp), verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(28.dp)) {
                Box(Modifier.weight(1f).fillMaxHeight().clip(RoundedCornerShape(24.dp)).background(Panel)) {
                    OrbitArtwork(Modifier.matchParentSize(), .72f)
                    Column(Modifier.align(Alignment.BottomStart).padding(28.dp)) {
                        Text("Every story", color = TextMain, fontSize = 44.sp, lineHeight = 46.sp, letterSpacing = (-2).sp, fontWeight = FontWeight.SemiBold)
                        Text("starts elsewhere.", color = Muted, fontSize = 37.sp, lineHeight = 42.sp, letterSpacing = (-1.8).sp)
                    }
                }
                Box(Modifier.weight(1f).fillMaxHeight(), contentAlignment = Alignment.Center) {
                    form(Modifier.widthIn(max = 430.dp).fillMaxWidth().verticalScroll(rememberScrollState()).padding(12.dp))
                }
            }
        } else {
            Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(horizontal = 22.dp, vertical = 24.dp),
                horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center) {
                form(Modifier.widthIn(max = 420.dp).fillMaxWidth().padding(vertical = 8.dp))
            }
        }
    }
}

@Composable private fun OrbitArtwork(modifier: Modifier = Modifier, opacity: Float = .55f) {
    Canvas(modifier) {
        val radius = size.minDimension * .29f
        if (radius > 0f) {
            val center = Offset(size.width * .78f, size.height * .31f)
            drawCircle(brush = Brush.radialGradient(listOf(Color(0xFFBBBBBB), Color(0xFF545454), Color(0xFF161616), Color(0xFF080808)),
                center = center - Offset(radius * .26f, radius * .28f), radius = radius * 1.45f),
                radius = radius, center = center, alpha = opacity)
            rotate(-28f, pivot = center) {
                drawOval(Color.White.copy(alpha = opacity * .25f), topLeft = center - Offset(radius * 1.66f, radius * .42f),
                    size = Size(radius * 3.32f, radius * .84f), style = Stroke(1.dp.toPx()))
                drawOval(Color.White.copy(alpha = opacity * .12f), topLeft = center - Offset(radius * 1.94f, radius * .66f),
                    size = Size(radius * 3.88f, radius * 1.32f), style = Stroke(1.dp.toPx()))
            }
            drawCircle(Color.White.copy(alpha = opacity * .12f), radius * 1.55f, center, style = Stroke(1.dp.toPx()))
        }
    }
}

@Composable fun DiscoverScreen(state: UiState, vm: ElsewhereViewModel, menu: ()->Unit, wide: Boolean) {
    var search by rememberSaveable { mutableStateOf("") }
    var tag by rememberSaveable { mutableStateOf("All") }
    var details by remember { mutableStateOf<Character?>(null) }
    val personal = state.status?.account?.personal == true
    val context = LocalContext.current
    fun openWeb(path: String) {
        runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("$ELSEWHERE_ORIGIN/$path"))) }
            .onFailure { vm.error("No browser available.") }
    }
    val published = remember(state.characters, personal) { state.characters.filter {
        if (personal) it.visibility == "private" && it.owned else it.visibility == "published"
    } }
    val query = search.trim()
    val chars = remember(published, query, tag) { published.filter {
        (tag == "All" || it.tag == tag) && (query.isBlank() ||
            it.name.contains(query, true) || it.universe.contains(query, true) ||
            it.tag.contains(query, true) || it.description.contains(query, true))
    } }
    val tags = remember(published) { listOf("All") + published.map { it.tag }.filter { it.isNotBlank() && it != "All" }.distinct() }
    LaunchedEffect(tags) { if (tag !in tags) tag = "All" }
    val grid = rememberLazyGridState()
    val scope = rememberCoroutineScope()
    Column(Modifier.fillMaxSize()) {
        PageHeader(if (personal) "My characters" else "Discover",menu,wide) { OrbitMark(Modifier.size(22.dp)) }
        Box(Modifier.fillMaxSize(), contentAlignment = Alignment.TopCenter) {
            BoxWithConstraints(Modifier.widthIn(max = 1300.dp).fillMaxSize()) {
                val width = maxWidth
                val fontScale = LocalDensity.current.fontScale
                val columns = discoveryColumns(width.value, fontScale)
                val heroLarge = width >= 620.dp && fontScale <= 1.3f
                LazyVerticalGrid(columns = GridCells.Fixed(columns), state = grid, contentPadding = PaddingValues(horizontal = 12.dp, vertical = 12.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    if (personal) item(key = "personal-setup", span = { GridItemSpan(maxLineSpan) }) {
                        PanelCard(Modifier.fillMaxWidth()) {
                            Text("Your private characters", fontSize = 20.sp, fontWeight = FontWeight.SemiBold)
                            Text(if (state.status?.inference == true) "Your connected AI is ready. Create or edit characters on the website, then refresh."
                                 else "Connect your own AI and create characters on the website using this same Google account.", color = Muted, fontSize = 13.sp)
                            Primary("Manage My AI", { openWeb("#my-ai") }, Modifier.fillMaxWidth())
                            Ghost("Create / edit characters", { openWeb("#my-characters") }, Modifier.fillMaxWidth())
                            Ghost("Refresh characters & AI", vm::reload, Modifier.fillMaxWidth(), !state.busy)
                        }
                    }
                    if (!personal) item(key = "hero", span = { GridItemSpan(maxLineSpan) }) {
                        Box(Modifier.fillMaxWidth().heightIn(min = if (heroLarge) 230.dp else 176.dp)
                            .clip(RoundedCornerShape(20.dp)).background(Brush.horizontalGradient(listOf(Color(0xFF181818), Color(0xFF242424), Bg)))
                            .border(1.dp,Line,RoundedCornerShape(20.dp))) {
                            OrbitArtwork(Modifier.matchParentSize(), if (heroLarge) .77f else .32f)
                            Column(Modifier.widthIn(max = if (heroLarge) 560.dp else width).padding(if (heroLarge) 26.dp else 18.dp),
                                verticalArrangement = Arrangement.spacedBy(7.dp)) {
                                Text("A world beyond yours", color = Muted, fontSize = 11.sp, letterSpacing = .4.sp)
                                Text("Every story", fontSize = if (heroLarge) 46.sp else 30.sp,
                                    lineHeight = if (heroLarge) 48.sp else 34.sp, letterSpacing = (-1.4).sp, fontWeight = FontWeight.SemiBold)
                                Text("starts elsewhere.", color = Color(0xFFC0C0C0), fontSize = if (heroLarge) 46.sp else 30.sp,
                                    lineHeight = if (heroLarge) 48.sp else 34.sp, letterSpacing = (-1.4).sp, fontWeight = FontWeight.SemiBold)
                                Text("Meet extraordinary characters. Discover a story that belongs to you.", color = Muted,
                                    fontSize = 12.sp, lineHeight = 17.sp, modifier = Modifier.widthIn(max = 320.dp))
                                Primary("Explore characters", { scope.launch { grid.animateScrollToItem(1) } })
                            }
                        }
                    }
                    item(key = "filters", span = { GridItemSpan(maxLineSpan) }) {
                        Column(Modifier.fillMaxWidth().padding(top = 8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Text("Find your next story.", fontSize = 22.sp, fontWeight = FontWeight.SemiBold,
                                    letterSpacing = (-.6).sp, modifier = Modifier.weight(1f))
                                Text("${chars.size} characters",color = Muted,fontSize = 11.sp)
                            }
                            Row(Modifier.fillMaxWidth().heightIn(min = 48.dp).clip(RoundedCornerShape(12.dp)).background(Panel).border(1.dp, Line, RoundedCornerShape(12.dp))
                                .padding(start = 12.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(9.dp)) {
                                Icon(Icons.Default.Search, contentDescription = null, tint = Muted, modifier = Modifier.size(19.dp))
                                BasicTextField(value = search, onValueChange = { search = it.take(120) }, singleLine = true,
                                    modifier = Modifier.weight(1f).padding(vertical = 12.dp), textStyle = TextStyle(color = TextMain, fontSize = 14.sp),
                                    cursorBrush = SolidColor(TextMain), decorationBox = { inner ->
                                        Box { if (search.isEmpty()) Text("Search characters", color = Muted, fontSize = 14.sp); inner() }
                                    })
                                if (search.isNotEmpty()) IconControl(Icons.Default.Close,"Clear search",{search=""}) else Spacer(Modifier.width(12.dp))
                            }
                            if (tags.size > 1) LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                items(tags, key = { it }) { item ->
                                    FilterChip(selected = tag == item, onClick = { tag = item }, label = { Text(item, fontSize = 12.sp) },
                                        colors = FilterChipDefaults.filterChipColors(selectedContainerColor = WhiteButton, selectedLabelColor = Bg,
                                            containerColor = Panel, labelColor = Muted))
                                }
                            }
                        }
                    }
                    if (chars.isEmpty()) item(key = "empty", span = { GridItemSpan(maxLineSpan) }) { EmptyState(if (personal && published.isEmpty()) "No private characters yet." else "No characters found.", if (personal && published.isEmpty()) "Create a character above, then refresh." else "Try a different search.") }
                    items(chars, key = { it.id }, contentType = { "character" }) { character ->
                        CharacterCard(character, !state.busy, { details = character }, { vm.startChat(character) })
                    }
                }
            }
        }
    }
    details?.let { CharacterDetails(it,{details=null},{vm.startChat(it)}) }
}

@Composable private fun CharacterCard(character: Character, enabled: Boolean, details: ()->Unit, start: ()->Unit) {
    Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(15.dp)).background(Panel).border(1.dp, Line, RoundedCornerShape(15.dp))) {
        Column(Modifier.fillMaxWidth().clickable(onClick = details)) {
            Box(Modifier.fillMaxWidth().aspectRatio(1.12f)) {
                Avatar(character, character.name, Modifier.matchParentSize(), 0.dp, true)
                Box(Modifier.matchParentSize().background(Brush.verticalGradient(
                    0f to Color.Transparent, .65f to Color.Transparent, 1f to Panel)))
                if (character.tag.isNotBlank()) Text(character.tag, modifier = Modifier.padding(8.dp).clip(RoundedCornerShape(50.dp))
                    .background(Bg.copy(alpha=.88f)).padding(horizontal = 8.dp, vertical = 4.dp),
                    fontSize = 10.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
            Column(Modifier.padding(horizontal = 11.dp).padding(top = 3.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(character.name, fontWeight = FontWeight.SemiBold, fontSize = 17.sp, lineHeight = 21.sp, maxLines = 2, overflow = TextOverflow.Ellipsis)
                if (character.universe.isNotBlank()) Text(character.universe, color = Muted, fontSize = 11.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                Text(character.description, color = Muted, fontSize = 12.sp, lineHeight = 17.sp, minLines = 2, maxLines = 2, overflow = TextOverflow.Ellipsis)
            }
        }
        Row(Modifier.fillMaxWidth().padding(start = 10.dp, end = 5.dp, top = 4.dp, bottom = 5.dp),
            verticalAlignment = Alignment.CenterVertically) {
            TextButton(onClick = details, modifier = Modifier.weight(1f), contentPadding = PaddingValues(0.dp)) {
                Text("Details", color = Muted, fontSize = 12.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
            IconControl(Icons.Default.ArrowForward, "Start chat with " + character.name, start, enabled = enabled, filled = true)
        }
    }
}

@Composable fun HistoryScreen(state: UiState, vm: ElsewhereViewModel, menu: ()->Unit, wide: Boolean) {
    var selected by rememberSaveable { mutableStateOf<String?>(null) }
    val groups = remember(state.sessions) { state.sessions.sortedByDescending { it.updated }.groupBy { it.characterId } }
    val byCharacter = remember(state.characters) { state.characters.associateBy { it.id } }
    LaunchedEffect(groups) { selected?.let { if (it !in groups) selected = null } }
    Column(Modifier.fillMaxSize()) {
        PageHeader("Conversations",menu,wide) {
            IconControl(Icons.Default.Refresh, "Refresh conversations", vm::reload, enabled = !state.busy)
        }
        Box(Modifier.fillMaxSize(), contentAlignment = Alignment.TopCenter) {
            BoxWithConstraints(Modifier.widthIn(max = 1200.dp).fillMaxSize()) {
                val split = maxWidth >= 680.dp && LocalDensity.current.fontScale <= 1.3f
                val effective = selected?.takeIf { groups.containsKey(it) } ?: if (split) groups.keys.firstOrNull() else null
                if (split) {
                    Row(Modifier.fillMaxSize().padding(12.dp), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        HistoryGroups(groups, byCharacter, effective, { selected = it }, Modifier.weight(.9f).fillMaxHeight())
                        VerticalDivider(color = Line)
                        HistorySessions(groups[effective].orEmpty(), byCharacter, vm::openChat, null, Modifier.weight(1.2f).fillMaxHeight())
                    }
                } else {
                    AnimatedContent(targetState = effective, modifier = Modifier.fillMaxSize(),
                        transitionSpec = { fadeIn(tween(170)) togetherWith fadeOut(tween(110)) }, label = "history detail") { id ->
                        if (id == null) HistoryGroups(groups, byCharacter, null, { selected = it }, Modifier.fillMaxSize().padding(12.dp))
                        else HistorySessions(groups[id].orEmpty(), byCharacter, vm::openChat, { selected = null }, Modifier.fillMaxSize().padding(12.dp))
                    }
                }
            }
        }
    }
}

@Composable private fun HistoryGroups(groups: Map<String,List<Conversation>>, characters: Map<String,Character>, selected: String?,
                                      choose: (String)->Unit, modifier: Modifier) {
    LazyColumn(modifier, verticalArrangement = Arrangement.spacedBy(4.dp), contentPadding = PaddingValues(bottom = 12.dp)) {
        item { Text("Your characters", fontWeight = FontWeight.SemiBold, fontSize = 23.sp, modifier = Modifier.padding(5.dp, 7.dp)) }
        if (groups.isEmpty()) item { EmptyState("No conversations yet.", "Discover a character to begin.") }
        items(groups.values.toList(), key = { it.first().characterId }) { group ->
            val first = group.first()
            ConversationRow(first.name, "${group.size} saved chats", first.messages.lastOrNull()?.content.orEmpty(),
                characters[first.characterId], selected == first.characterId, { choose(first.characterId) })
        }
    }
}

@Composable private fun HistorySessions(sessions: List<Conversation>, characters: Map<String,Character>, open: (String)->Unit,
                                        back: (() -> Unit)?, modifier: Modifier) {
    LazyColumn(modifier, verticalArrangement = Arrangement.spacedBy(4.dp), contentPadding = PaddingValues(bottom = 12.dp)) {
        item {
            Row(verticalAlignment = Alignment.CenterVertically) {
                if (back != null) IconControl(Icons.Default.ArrowBack, "All characters", back)
                Text(sessions.firstOrNull()?.name ?: "Select a character", fontWeight = FontWeight.SemiBold,
                    fontSize = 23.sp, modifier = Modifier.weight(1f).padding(5.dp,7.dp), maxLines = 2, overflow = TextOverflow.Ellipsis)
            }
        }
        items(sessions, key = { it.id }) { session ->
            val subtitle = remember(session.updated) { if (session.updated > 0) java.text.DateFormat.getDateTimeInstance().format(java.util.Date(session.updated)) else "" }
            ConversationRow(session.name + if (session.test) " · Private test" else "", subtitle,
                session.messages.lastOrNull()?.content.orEmpty().ifBlank { "New conversation" }, characters[session.characterId],
                false, { open(session.id) })
        }
    }
}

@Composable private fun ConversationRow(title: String, subtitle: String, preview: String, character: Character?, selected: Boolean, click: ()->Unit) {
    Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(13.dp)).background(if (selected) SurfaceDark else Panel)
        .border(1.dp, if (selected) Color(0xFF555555) else Line, RoundedCornerShape(13.dp)).clickable(onClick=click).padding(11.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        Avatar(character,title,Modifier.size(42.dp),11.dp)
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
            Text(title, fontWeight = FontWeight.SemiBold, fontSize = 15.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
            if (subtitle.isNotBlank()) Text(subtitle, color = Muted, fontSize = 11.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
            if (preview.isNotBlank()) Text(preview, color = Muted, fontSize = 12.sp, lineHeight = 16.sp, maxLines = 2, overflow = TextOverflow.Ellipsis)
        }
        Icon(Icons.Default.ArrowForward, null, tint = Muted, modifier = Modifier.size(16.dp))
    }
}
@Composable fun transcriptExporter(vm: ElsewhereViewModel): (String,String)->Unit {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var pending by remember { mutableStateOf<String?>(null) }
    val launcher = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("text/plain")) { uri ->
        val data=pending;pending=null
        if(uri!=null && data!=null) scope.launch {
            try { withContext(Dispatchers.IO) { context.contentResolver.openOutputStream(uri)?.use { it.write(data.toByteArray(Charsets.UTF_8)) } ?: error("Cannot write file.") } }
            catch(e:Exception){vm.error(e.message?:"Couldn't save transcript.")}
        }
    }
    return { path, name ->
        vm.runAction {
            pending=vm.api.text(path)
            val safe=name.replace(Regex("[^A-Za-z0-9_-]+"),"-").take(60)
            launcher.launch("elsewhere-${safe.ifBlank{"chat"}}.txt")
        }
    }
}
@Composable fun ChatScreen(state: UiState, vm: ElsewhereViewModel, menu: ()->Unit, wide: Boolean) {
    val chat = state.chat ?: return
    val character = remember(state.characters, chat.characterId) { state.characters.find { it.id == chat.characterId } }
    val active by remember(vm) { vm.generation.map { it.active }.distinctUntilChanged() }.collectAsStateWithLifecycle(initialValue = false)
    val label by remember(vm) { vm.generation.map { it.label }.distinctUntilChanged() }.collectAsStateWithLifecycle(initialValue = "")
    var draft by rememberSaveable(chat.id) { mutableStateOf("") }
    var options by remember { mutableStateOf(false) }
    var details by remember { mutableStateOf(false) }
    var newConfirm by remember { mutableStateOf(false) }
    var passwordDialog by remember { mutableStateOf(false) }
    val export = transcriptExporter(vm)
    val list = rememberLazyListState()
    val scope = rememberCoroutineScope()
    val atLatest by remember(list) { derivedStateOf {
        list.firstVisibleItemIndex <= 1 && list.firstVisibleItemScrollOffset < 100
    } }
    LaunchedEffect(chat.id) { if (chat.messages.isNotEmpty()) list.scrollToItem(0) }
    LaunchedEffect(chat.messages.size,active) {
        // Don't jump to a new reply while the reader is deliberately looking at older messages.
        if (atLatest && chat.messages.isNotEmpty()) list.scrollToItem(0)
    }
    Column(Modifier.fillMaxSize().imePadding()) {
        Row(Modifier.background(Bg).fillMaxWidth().heightIn(min = 54.dp).padding(horizontal = 9.dp),
            verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(7.dp)) {
            if (!wide) IconControl(Icons.Default.Menu, "Open navigation", menu)
            Row(Modifier.weight(1f).heightIn(min = 48.dp).clip(RoundedCornerShape(10.dp))
                .clickable(enabled = character != null) { details = true }.padding(vertical = 5.dp),
                verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(9.dp)) {
                Avatar(character,chat.name,Modifier.size(35.dp),10.dp)
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    Text(chat.name,fontSize = 16.sp,fontWeight = FontWeight.SemiBold,maxLines = 1,overflow = TextOverflow.Ellipsis)
                    Text(if (chat.test) "Private test" else label.ifBlank { character?.universe ?: "AI roleplay" },
                        color = Muted,fontSize = 11.sp,maxLines = 1,overflow = TextOverflow.Ellipsis)
                }
            }
            Box {
                IconControl(Icons.Default.MoreVert, "Chat options", { options = true })
                DropdownMenu(expanded = options, onDismissRequest = { options = false }) {
                    DropdownMenuItem(text = { Text("New chat") }, enabled = !active && !state.busy,
                        onClick = { options = false; newConfirm = true })
                    DropdownMenuItem(text = { Text("Download transcript") }, enabled = !active && !state.busy,
                        onClick = { options = false; export("/conversations/${chat.id}/export",chat.name) })
                    DropdownMenuItem(text = { Text("Refresh conversation") }, enabled = !active && !state.busy,
                        onClick = { options = false; vm.refreshChat() })
                    if (character != null) DropdownMenuItem(text = { Text("Character details") }, onClick = { options = false; details = true })
                    if (state.status?.account != null) DropdownMenuItem(text = { Text("Change password") }, enabled = !active && !state.busy,
                        onClick = { options = false; passwordDialog = true })
                }
            }
        }
        HorizontalDivider(color = Line)
        Box(Modifier.weight(1f).fillMaxWidth(),contentAlignment = Alignment.TopCenter) {
            BoxWithConstraints(Modifier.widthIn(max = 794.dp).fillMaxSize()) {
                val bubbleWidth = minOf((maxWidth - 24.dp) * .87f, 620.dp).coerceAtLeast(80.dp)
                LazyColumn(Modifier.fillMaxSize(),state = list,reverseLayout = true,
                    verticalArrangement = Arrangement.spacedBy(13.dp,Alignment.Bottom),
                    contentPadding = PaddingValues(horizontal = 12.dp,vertical = 13.dp)) {
                    if (active) item(key = "generation", contentType = "stream") { StreamingBubble(vm,character,chat.name,bubbleWidth) }
                    items(count = chat.messages.size, key = { "msg-${chat.messages.lastIndex - it}" }, contentType = { "message" }) { index ->
                        ChatBubble(chat.messages[chat.messages.lastIndex - index],character,chat.name,bubbleWidth)
                    }
                    if (chat.messages.isEmpty() && !active) item(key = "opening") {
                        Column(Modifier.fillMaxWidth().padding(22.dp), horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            OrbitMark(Modifier.size(38.dp))
                            Text("A new story with ${chat.name}",fontWeight = FontWeight.SemiBold,fontSize = 20.sp,textAlign = TextAlign.Center)
                            Text("Send a message to begin.",color = Muted,fontSize = 13.sp)
                        }
                    }
                }
                LatestMessagesButton(!atLatest && chat.messages.isNotEmpty(),
                    Modifier.align(Alignment.BottomCenter).padding(bottom = 6.dp)) {
                    scope.launch { list.animateScrollToItem(0) }
                }
                if (state.busy) LinearProgressIndicator(Modifier.align(Alignment.TopCenter).fillMaxWidth().height(2.dp))
            }
        }
        Box(Modifier.fillMaxWidth().background(Bg),contentAlignment = Alignment.Center) {
            Row(Modifier.widthIn(max = 794.dp).fillMaxWidth().padding(horizontal = 10.dp, vertical = 7.dp)
                .clip(RoundedCornerShape(17.dp)).background(SurfaceDark).border(1.dp,Line,RoundedCornerShape(17.dp))
                .padding(start = 10.dp,end = 3.dp,top = 3.dp,bottom = 3.dp),
                verticalAlignment = Alignment.Bottom,horizontalArrangement = Arrangement.spacedBy(3.dp)) {
                BasicTextField(value = draft,onValueChange = { draft = it.take(5000) },
                    modifier = Modifier.weight(1f).heightIn(min = 40.dp,max = 132.dp).padding(vertical = 10.dp)
                        .semantics { contentDescription = "Message" },maxLines = 5,
                    textStyle = TextStyle(color = TextMain,fontSize = 15.sp,lineHeight = 22.sp),cursorBrush = SolidColor(TextMain),
                    decorationBox = { inner -> Box { if (draft.isBlank()) Text("What do you do next?",color = Muted,fontSize = 14.sp); inner() } })
                val canSend = draft.isNotBlank() && !state.busy
                IconButton(onClick = {
                    if (active) vm.stop()
                    else if (canSend) {
                        val text = draft
                        vm.send(text)
                        draft = ""
                        scope.launch { list.scrollToItem(0) }
                    }
                }, enabled = active || canSend, modifier = Modifier.size(48.dp)) {
                    Box(Modifier.size(35.dp).clip(RoundedCornerShape(11.dp)).background(if (active || canSend) WhiteButton else Color(0xFF303030)),
                        contentAlignment = Alignment.Center) {
                        if (active) Box(Modifier.size(13.dp).clip(RoundedCornerShape(2.dp)).background(Bg)
                            .semantics { contentDescription = "Stop generation" })
                        else Icon(Icons.Default.Send,"Send message",tint = if (canSend) Bg else Muted,modifier = Modifier.size(18.dp))
                    }
                }
            }
        }
    }
    if (newConfirm) AlertDialog(onDismissRequest = { newConfirm = false },title = { Text("Start a new chat?") },
        text = { Text("This starts a separate story. Your current conversation stays saved.") },
        confirmButton = { Primary("New chat",{newConfirm=false;vm.newChat()}) }, dismissButton = { Ghost("Cancel",{newConfirm=false}) })
    if (details && character != null) CharacterDetails(character,{details=false})
    if (passwordDialog) PasswordChangeDialog(vm,{passwordDialog=false})
}
@Composable private fun LatestMessagesButton(visible: Boolean, modifier: Modifier, action: ()->Unit) {
    AnimatedVisibility(visible = visible, modifier = modifier,
        enter = fadeIn(tween(150)) + slideInVertically(tween(180)) { it / 2 },
        exit = fadeOut(tween(120))) {
        Primary("Latest messages ↓", action)
    }
}
@Composable fun StreamingBubble(vm: ElsewhereViewModel, character: Character?,name: String,maxBubbleWidth: Dp) {
    val generation by vm.generation.collectAsStateWithLifecycle()
    ChatBubble(Message("assistant",generation.text.ifBlank { "Thinking…" }),character,name,maxBubbleWidth)
}
@Composable fun ChatBubble(message: Message,character: Character?,name: String,maxBubbleWidth: Dp = 620.dp) {
    val user = message.role == "user"
    // The chat computes its responsive maximum once, not in every lazily measured message.
    Row(Modifier.fillMaxWidth(),horizontalArrangement = if (user) Arrangement.End else Arrangement.Start,
        verticalAlignment = Alignment.Top) {
        if (!user) { Avatar(character,name,Modifier.size(27.dp),8.dp); Spacer(Modifier.width(7.dp)) }
        Column(Modifier.widthIn(max = maxBubbleWidth),horizontalAlignment = if (user) Alignment.End else Alignment.Start) {
            Text(if (user) "You" else name,color = Muted,fontSize = 10.sp,modifier = Modifier.padding(bottom = 4.dp),maxLines = 1,overflow = TextOverflow.Ellipsis)
            val shape = remember(user) { if (user) RoundedCornerShape(15.dp,15.dp,5.dp,15.dp) else RoundedCornerShape(5.dp,15.dp,15.dp,15.dp) }
            Box(Modifier.clip(shape).background(if (user) Color(0xFF272727) else Panel).border(1.dp,Line,shape).padding(horizontal = 12.dp,vertical = 9.dp)) {
                Text(message.content,color = TextMain,fontSize = 15.sp,lineHeight = 23.sp)
            }
        }
    }
}
@Composable fun PasswordChangeDialog(vm:ElsewhereViewModel,dismiss:()->Unit) {
    var old by remember{mutableStateOf("")}
    var next by remember{mutableStateOf("")}
    AlertDialog(onDismissRequest=dismiss,title={Text("Change password")},text={
        Column(verticalArrangement=Arrangement.spacedBy(10.dp)){Field("Current password",old,{old=it},password=true);Field("New password",next,{next=it},password=true)}
    },confirmButton={Primary("Save",{vm.changePassword(old,next);dismiss()},enabled=old.isNotBlank()&&next.length>=12)},dismissButton={Ghost("Cancel",dismiss)})
}
