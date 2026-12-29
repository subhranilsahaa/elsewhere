package com.elsewhere.roleplay

import android.os.Bundle
import android.os.Build
import android.view.WindowManager
import android.content.Intent
import android.net.Uri
import androidx.activity.ComponentActivity
import androidx.activity.viewModels
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.SystemBarStyle
import androidx.compose.animation.*
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.animation.animateColorAsState
import androidx.compose.foundation.*
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.List
import androidx.compose.material.icons.filled.Menu
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.filled.Info
import androidx.compose.runtime.saveable.rememberSaveableStateHolder
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.*
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.*
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.launch

class MainActivity: ComponentActivity() {
    private val model: ElsewhereViewModel by viewModels()
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge(statusBarStyle = SystemBarStyle.dark(android.graphics.Color.TRANSPARENT),
            navigationBarStyle = SystemBarStyle.dark(android.graphics.Color.TRANSPARENT))
        window.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE)
        requestHighRefresh()
        handleGoogleReturn(intent)
        setContent { ElsewhereTheme { ElsewhereApp(model) } }
    }
    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handleGoogleReturn(intent)
    }
    private fun handleGoogleReturn(intent: Intent?) {
        if (intent?.action != Intent.ACTION_VIEW) return
        val data = intent.dataString ?: return
        model.completeGoogleLogin(data)
        // Prevent repeating the same callback when the Activity is recreated.
        setIntent(Intent(intent).setData(null))
    }
    @Suppress("DEPRECATION")
    private fun requestHighRefresh() {
        // Do not change resolution, user display settings, or power saving. The OS decides final refresh rate.
        val display = if (Build.VERSION.SDK_INT >= 30) display else windowManager.defaultDisplay
        val current = display?.mode ?: return
        val available = display.supportedModes.filter {
            it.physicalWidth == current.physicalWidth && it.physicalHeight == current.physicalHeight
        }
        val mode = available.filter { it.refreshRate <= 121f }.maxByOrNull { it.refreshRate }
            ?: available.minByOrNull { it.refreshRate } ?: current
        window.attributes = window.attributes.apply {
            preferredRefreshRate = mode.refreshRate
            if (Build.VERSION.SDK_INT < 31) preferredDisplayModeId = mode.modeId
        }
    }
}
val Bg = Color(0xFF0D0D0D)
val Panel = Color(0xFF151515)
val SurfaceDark = Color(0xFF1A1A1A)
val Line = Color(0xFF2D2D2D)
val TextMain = Color(0xFFF3F3F3)
val Muted = Color(0xFF909090)
val WhiteButton = Color(0xFFF4F4F4)
val Danger = Color(0xFFFFA0A0)
@Composable fun ElsewhereTheme(content: @Composable () -> Unit) {
    MaterialTheme(colorScheme = darkColorScheme(
        primary = WhiteButton, onPrimary = Bg, secondary = Muted, background = Bg,
        onBackground = TextMain, surface = Panel, onSurface = TextMain,
        surfaceVariant = SurfaceDark, onSurfaceVariant = Muted, outline = Line, error = Danger
    ), typography = Typography(), shapes = Shapes(small = RoundedCornerShape(10.dp), medium = RoundedCornerShape(16.dp), large = RoundedCornerShape(22.dp)), content = content)
}
private data class NavTarget(val page: Page, val label: String, val icon: ImageVector)

private fun targets(admin: Boolean) = buildList {
    add(NavTarget(Page.DISCOVER, "Discover", Icons.Default.Home))
    add(NavTarget(Page.HISTORY, "Chats", Icons.Default.List))
    add(NavTarget(Page.HELP, "Help", Icons.Default.Info))
    if (admin) add(NavTarget(Page.STUDIO, "Studio", Icons.Default.Settings))
}

private fun selectedTarget(page: Page): Page = when (page) {
    Page.CHAT -> Page.HISTORY
    Page.CHARACTER, Page.ACCOUNTS, Page.ADMIN_HISTORY, Page.PROVIDERS -> Page.STUDIO
    else -> page
}

@Composable fun ElsewhereApp(vm: ElsewhereViewModel = viewModel()) {
    val state by vm.state.collectAsStateWithLifecycle()
    val active by remember(vm) { vm.generation.map { it.active }.distinctUntilChanged() }.collectAsStateWithLifecycle(initialValue = false)
    val drawer = rememberDrawerState(DrawerValue.Closed)
    val scope = rememberCoroutineScope()
    val signed = state.status?.let { it.admin || (it.account != null && !it.account.mustChange) } ?: false
    val snackbar = remember { SnackbarHostState() }
    val currentPage = state.page
    LaunchedEffect(state.error, signed) {
        if (signed) state.error?.let { snackbar.showSnackbar(it, withDismissAction = true); vm.dismissError() }
    }
    LaunchedEffect(signed) { if (!signed && drawer.isOpen) drawer.close() }
    val openMenu = { scope.launch { drawer.open() }; Unit }
    val navigate: (Page) -> Unit = { page -> scope.launch { drawer.close() }; vm.navigate(page) }
    BackHandler((signed && (drawer.isOpen || currentPage != Page.DISCOVER)) || currentPage == Page.HELP) {
        if (drawer.isOpen) scope.launch { drawer.close() }
        else vm.navigate(when (currentPage) {
            Page.CHAT -> Page.HISTORY
            Page.ACCOUNTS, Page.ADMIN_HISTORY, Page.CHARACTER, Page.PROVIDERS -> Page.STUDIO
            else -> Page.DISCOVER
        })
    }
    Surface(color = Bg, modifier = Modifier.fillMaxSize()) {
        BoxWithConstraints(Modifier.fillMaxSize().safeDrawingPadding()) {
            val width = maxWidth
            val navigation = navigationMode(width.value, LocalDensity.current.fontScale)
            val expanded = navigation == NavigationMode.SIDEBAR
            val medium = navigation == NavigationMode.RAIL
            val admin = state.status?.admin == true
            val navTargets = remember(admin) { targets(admin) }
            val navSelected = selectedTarget(currentPage)
            val keyboardVisible = WindowInsets.ime.getBottom(LocalDensity.current) > 0
            LaunchedEffect(expanded) { if (expanded && drawer.isOpen) drawer.close() }
            if (state.booting) {
                Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                    Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(13.dp)) {
                        Brand()
                        CircularProgressIndicator(Modifier.size(23.dp), strokeWidth = 2.dp)
                        Text("Connecting…", color = Muted, fontSize = 12.sp)
                    }
                }
            } else if (!signed) {
                if (currentPage == Page.HELP) HelpScreen(vm.api, { vm.navigate(Page.DISCOVER) }, false)
                else LoginScreen(state, vm)
            } else {
                // Keep screen saveable state across width changes and page transitions, but never across sign-out.
                val holder = rememberSaveableStateHolder()
                val closeAndOpen: (String)->Unit = { id -> scope.launch { drawer.close() }; vm.openChat(id) }
                ModalNavigationDrawer(drawerState = drawer, gesturesEnabled = !expanded && !active,
                    drawerContent = {
                        if (expanded) Spacer(Modifier.width(1.dp).fillMaxHeight())
                        else ModalDrawerSheet(drawerContainerColor = Panel, drawerShape = RoundedCornerShape(topEnd = 20.dp, bottomEnd = 20.dp),
                            modifier = Modifier.width(minOf(304.dp, width * .86f)).fillMaxHeight()) {
                            Sidebar(state, active, navigate, closeAndOpen, { scope.launch { drawer.close() }; vm.logout() }, Modifier.fillMaxWidth())
                        }
                    }) {
                    Row(Modifier.fillMaxSize()) {
                        if (expanded) {
                            Sidebar(state, active, navigate, vm::openChat, vm::logout, Modifier.width(230.dp))
                            VerticalDivider(color = Line)
                        } else if (medium) {
                            Column(Modifier.width(72.dp).fillMaxHeight().background(Panel).verticalScroll(rememberScrollState()).selectableGroup(),
                                horizontalAlignment = Alignment.CenterHorizontally) {
                                IconControl(Icons.Default.Menu, "Open navigation", openMenu)
                                Spacer(Modifier.height(8.dp))
                                navTargets.forEach { t ->
                                    DockItem(t, navSelected == t.page, !active && !state.busy, { navigate(t.page) }, Modifier.fillMaxWidth())
                                }
                            }
                            VerticalDivider(color = Line)
                        }
                        Scaffold(modifier = Modifier.weight(1f), containerColor = Bg, snackbarHost = { SnackbarHost(snackbar) },
                            contentWindowInsets = WindowInsets(0,0,0,0),
                            bottomBar = {
                                if (!expanded && !medium) AnimatedVisibility(
                                    visible = currentPage in listOf(Page.DISCOVER, Page.HISTORY, Page.STUDIO, Page.HELP) && !keyboardVisible,
                                    enter = fadeIn(tween(160)) + expandVertically(tween(200)),
                                    exit = fadeOut(tween(100)) + shrinkVertically(tween(180))) {
                                    Column(Modifier.background(Panel)) {
                                        HorizontalDivider(color = Line)
                                        Row(Modifier.fillMaxWidth().selectableGroup().padding(horizontal = 8.dp, vertical = 2.dp),
                                            horizontalArrangement = Arrangement.SpaceEvenly) {
                                            navTargets.forEach { target ->
                                                DockItem(target, navSelected == target.page, !active && !state.busy,
                                                    { navigate(target.page) }, Modifier.weight(1f))
                                            }
                                        }
                                    }
                                }
                            }) { padding ->
                            Box(Modifier.padding(padding).fillMaxSize()) {
                                AnimatedContent(targetState = currentPage, modifier = Modifier.fillMaxSize(),
                                    transitionSpec = {
                                        (fadeIn(tween(180)) + slideInHorizontally(tween(220)) { it / 24 }) togetherWith fadeOut(tween(120))
                                    }, label = "screen") { page ->
                                    holder.SaveableStateProvider(page.name) {
                                        when (page) {
                                            Page.DISCOVER -> DiscoverScreen(state, vm, openMenu, expanded || medium)
                                            Page.HISTORY -> HistoryScreen(state, vm, openMenu, expanded || medium)
                                            Page.CHAT -> key(state.chat?.id) { ChatScreen(state, vm, openMenu, expanded || medium) }
                                            else -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.TopCenter) {
                                                Box(Modifier.widthIn(max = 1000.dp).fillMaxSize()) {
                                                    when (page) {
                                                        Page.STUDIO -> StudioScreen(state, vm, openMenu, expanded || medium)
                                                        Page.CHARACTER -> key(state.edit?.id, state.edit?.version) { CharacterEditorScreen(state, vm, openMenu, expanded || medium) }
                                                        Page.ACCOUNTS -> AccountsScreen(vm, openMenu, expanded || medium)
                                                        Page.ADMIN_HISTORY -> AdminHistoryScreen(vm, openMenu, expanded || medium)
                                                        Page.PROVIDERS -> ProvidersScreen(state, vm, openMenu, expanded || medium)
                                                        Page.HELP -> HelpScreen(vm.api, openMenu, expanded || medium)
                                                        else -> Unit
                                                    }
                                                }
                                            }
                                        }
                                    }
                                }
                                if (state.busy && currentPage != Page.CHAT) LinearProgressIndicator(
                                    modifier = Modifier.align(Alignment.TopCenter).fillMaxWidth().height(2.dp), color = WhiteButton, trackColor = Line)
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable private fun DockItem(target: NavTarget, selected: Boolean, enabled: Boolean, action: ()->Unit, modifier: Modifier = Modifier) {
    val tint by animateColorAsState(if (selected) TextMain else Muted, tween(150), label = "nav tint")
    val fill by animateColorAsState(if (selected) Color(0xFF303030) else Color.Transparent, tween(150), label = "nav fill")
    Column(modifier.heightIn(min = 54.dp).clip(RoundedCornerShape(12.dp))
        .selectable(selected, enabled = enabled, role = Role.Tab, onClick = action).padding(vertical = 5.dp),
        horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center) {
        Box(Modifier.width(44.dp).height(25.dp).clip(RoundedCornerShape(12.dp)).background(fill), contentAlignment = Alignment.Center) {
            Icon(target.icon, contentDescription = null, tint = tint, modifier = Modifier.size(19.dp))
        }
        Text(target.label, fontSize = 11.sp, lineHeight = 14.sp, color = tint, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
}

@Composable fun Sidebar(state: UiState, active: Boolean, navigate: (Page)->Unit, open: (String)->Unit,
                         logout: ()->Unit, modifier: Modifier = Modifier) {
    val allowed = !active && !state.busy
    val admin = state.status?.admin == true
    val navSelected = selectedTarget(state.page)
    val lookup = remember(state.characters) { state.characters.associateBy { it.id } }
    Column(modifier.fillMaxHeight().background(Panel)) {
    LazyColumn(Modifier.weight(1f).fillMaxWidth(),contentPadding = PaddingValues(10.dp),
        verticalArrangement = Arrangement.spacedBy(2.dp)) {
        item { Brand(Modifier.padding(horizontal = 8.dp, vertical = 12.dp)) }
        item { Text("EXPLORE", color = Muted, fontSize = 10.sp, letterSpacing = 1.sp, modifier = Modifier.padding(start = 10.dp, top = 8.dp, bottom = 4.dp)) }
        item { NavButton("Discover", navSelected == Page.DISCOVER, allowed, Icons.Default.Home) { navigate(Page.DISCOVER) } }
        item { NavButton("Conversations", navSelected == Page.HISTORY, allowed, Icons.Default.List) { navigate(Page.HISTORY) } }
        item { NavButton("Help & setup", navSelected == Page.HELP, allowed, Icons.Default.Info) { navigate(Page.HELP) } }
        if (admin) {
            item { NavButton("Admin studio", navSelected == Page.STUDIO && state.page !in listOf(Page.ACCOUNTS, Page.ADMIN_HISTORY), allowed, Icons.Default.Settings) { navigate(Page.STUDIO) } }
            item { NavButton("User conversations", state.page == Page.ADMIN_HISTORY, allowed) { navigate(Page.ADMIN_HISTORY) } }
            item { NavButton("User accounts", state.page == Page.ACCOUNTS, allowed) { navigate(Page.ACCOUNTS) } }
        }
        item { Text("RECENT CHATS", color = Muted, fontSize = 10.sp, letterSpacing = 1.sp, modifier = Modifier.padding(start = 10.dp, top = 18.dp, bottom = 6.dp)) }
        if (state.sessions.isEmpty()) item { Text("No conversations yet", color = Muted, fontSize = 12.sp, modifier = Modifier.padding(10.dp)) }
        items(state.sessions.take(20), key = { it.id }) { chat ->
            val selected = state.chat?.id == chat.id && state.page == Page.CHAT
            Row(Modifier.fillMaxWidth().heightIn(min = 48.dp).clip(RoundedCornerShape(10.dp))
                .background(if (selected) Color(0xFF282828) else Color.Transparent)
                .clickable(enabled = allowed) { open(chat.id) }.padding(horizontal = 9.dp, vertical = 6.dp),
                verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(9.dp)) {
                Avatar(lookup[chat.characterId], chat.name, Modifier.size(27.dp), 7.dp)
                Text(chat.name, color = if (selected) TextMain else Muted, fontSize = 13.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
        }
    }
        Column(Modifier.fillMaxWidth().padding(horizontal = 10.dp, vertical = 4.dp)) {
            HorizontalDivider(color = Line, modifier = Modifier.padding(bottom = 5.dp))
            state.status?.account?.let { Text(it.displayName, Modifier.padding(horizontal = 10.dp, vertical = 4.dp), color = TextMain, fontWeight = FontWeight.Medium, fontSize = 13.sp) }
            NavButton("Sign out", false, allowed, action = logout)
            Row(Modifier.padding(horizontal = 10.dp, vertical = 6.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                Box(Modifier.size(6.dp).clip(CircleShape).background(if (state.status?.inference == true) TextMain else Muted))
                Text(if (state.status?.inference == true) "Live inference" else "Inference unavailable", color = Muted, fontSize = 11.sp)
            }
        }
    }
}
@Composable fun NavButton(label: String, selected: Boolean, enabled: Boolean = true, icon: ImageVector? = null, action: ()->Unit) {
    val background by animateColorAsState(if (selected) Color(0xFF282828) else Color.Transparent, tween(140), label = "sidebar selection")
    Row(Modifier.fillMaxWidth().heightIn(min = 48.dp).clip(RoundedCornerShape(10.dp)).background(background)
        .clickable(enabled = enabled, onClick = action).padding(horizontal = 10.dp, vertical = 6.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(9.dp)) {
        if (icon != null) Icon(icon, contentDescription = null, tint = if (selected) TextMain else Muted, modifier = Modifier.size(19.dp))
        Text(label, color = if (selected) TextMain else Muted, modifier = Modifier.weight(1f), maxLines = 2,
            overflow = TextOverflow.Ellipsis, fontSize = 13.sp, lineHeight = 17.sp)
    }
}
