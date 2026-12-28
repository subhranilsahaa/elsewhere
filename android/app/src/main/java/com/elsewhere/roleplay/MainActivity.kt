package com.elsewhere.roleplay

import android.os.Bundle
import android.os.Build
import android.view.WindowManager
import android.content.Intent
import android.net.Uri
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.SystemBarStyle
import androidx.compose.foundation.*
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
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge(statusBarStyle = SystemBarStyle.dark(android.graphics.Color.TRANSPARENT),
            navigationBarStyle = SystemBarStyle.dark(android.graphics.Color.TRANSPARENT))
        window.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE)
        requestHighRefresh()
        setContent { ElsewhereTheme { ElsewhereApp() } }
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
    ), typography = Typography(), content = content)
}
@Composable fun ElsewhereApp(vm: ElsewhereViewModel = viewModel()) {
    val state by vm.state.collectAsStateWithLifecycle()
    val active by remember(vm) { vm.generation.map { it.active }.distinctUntilChanged() }.collectAsStateWithLifecycle(initialValue = false)
    val drawer = rememberDrawerState(DrawerValue.Closed)
    val scope = rememberCoroutineScope()
    val signed = state.status?.let { it.admin || (it.account != null && !it.account.mustChange) } ?: false
    val snackbar = remember { SnackbarHostState() }
    LaunchedEffect(state.error, signed) {
        if (signed) state.error?.let { snackbar.showSnackbar(it, withDismissAction = true); vm.dismissError() }
    }
    val openMenu = { scope.launch { drawer.open() }; Unit }
    val navigate: (Page) -> Unit = { page -> scope.launch { drawer.close() }; vm.navigate(page) }
    BackHandler((signed && (drawer.isOpen || state.page != Page.DISCOVER)) || state.page == Page.HELP) {
        if (drawer.isOpen) scope.launch { drawer.close() }
        else vm.navigate(if (state.page in listOf(Page.ACCOUNTS, Page.ADMIN_HISTORY, Page.CHARACTER, Page.PROVIDERS)) Page.STUDIO else Page.DISCOVER)
    }
    Surface(color = Bg, modifier = Modifier.fillMaxSize()) {
        BoxWithConstraints(Modifier.fillMaxSize().safeDrawingPadding()) {
            val wide = maxWidth >= 840.dp
            if (state.booting) {
                Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                    Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(16.dp)) {
                        Brand()
                        CircularProgressIndicator(Modifier.size(28.dp), strokeWidth = 2.dp)
                        Text("Connecting to Elsewhere…", color = Muted)
                    }
                }
            } else if (!signed) {
                if (state.page == Page.HELP) HelpScreen(vm.api, { vm.navigate(Page.DISCOVER) }, false)
                else LoginScreen(state, vm)
            } else {
                val body: @Composable () -> Unit = {
                    Scaffold(containerColor = Bg, snackbarHost = { SnackbarHost(snackbar) },
                        contentWindowInsets = WindowInsets(0,0,0,0)) { padding ->
                        Box(Modifier.padding(padding).fillMaxSize()) {
                            when (state.page) {
                                Page.DISCOVER -> DiscoverScreen(state, vm, openMenu, wide)
                                Page.HISTORY -> HistoryScreen(state, vm, openMenu, wide)
                                Page.CHAT -> ChatScreen(state, vm, openMenu, wide)
                                Page.STUDIO -> StudioScreen(state, vm, openMenu, wide)
                                Page.CHARACTER -> CharacterEditorScreen(state, vm, openMenu, wide)
                                Page.ACCOUNTS -> AccountsScreen(vm, openMenu, wide)
                                Page.ADMIN_HISTORY -> AdminHistoryScreen(vm, openMenu, wide)
                                Page.PROVIDERS -> ProvidersScreen(state, vm, openMenu, wide)
                                Page.HELP -> HelpScreen(vm.api, openMenu, wide)
                            }
                            if (state.busy && state.page != Page.CHAT) LinearProgressIndicator(
                                modifier = Modifier.align(Alignment.TopCenter).fillMaxWidth(), color = WhiteButton, trackColor = Line)
                        }
                    }
                }
                if (wide) {
                    Row(Modifier.fillMaxSize()) {
                        Sidebar(state, active, navigate, { id -> vm.openChat(id) }, { vm.logout() }, Modifier.width(250.dp))
                        VerticalDivider(color = Line)
                        Box(Modifier.weight(1f)) { body() }
                    }
                } else {
                    ModalNavigationDrawer(drawerState = drawer, gesturesEnabled = true,
                        drawerContent = {
                            ModalDrawerSheet(drawerContainerColor = Panel, drawerShape = RoundedCornerShape(0.dp),
                                modifier = Modifier.width(280.dp).fillMaxHeight()) {
                                Sidebar(state, active, navigate, { id -> scope.launch { drawer.close() }; vm.openChat(id) },
                                    { scope.launch { drawer.close() }; vm.logout() }, Modifier.fillMaxWidth())
                            }
                        }) { body() }
                }
            }
        }
    }
}
@Composable fun Sidebar(state: UiState, active: Boolean, navigate: (Page)->Unit, open: (String)->Unit,
                         logout: ()->Unit, modifier: Modifier = Modifier) {
    Column(modifier.fillMaxHeight().background(Panel).padding(16.dp)) {
        Brand(Modifier.padding(8.dp))
        Spacer(Modifier.height(26.dp))
        Text("EXPLORE", color = Muted, fontSize = 11.sp, modifier = Modifier.padding(start = 12.dp))
        NavButton("◈  Discover", state.page == Page.DISCOVER) { navigate(Page.DISCOVER) }
        NavButton("☷  Conversations", state.page == Page.HISTORY) { navigate(Page.HISTORY) }
        NavButton("?  Help & setup", state.page == Page.HELP) { navigate(Page.HELP) }
        if (state.status?.admin == true) {
            NavButton("⚙  Admin studio", state.page in listOf(Page.STUDIO,Page.CHARACTER,Page.PROVIDERS)) { navigate(Page.STUDIO) }
            NavButton("User conversations", state.page == Page.ADMIN_HISTORY) { navigate(Page.ADMIN_HISTORY) }
            NavButton("User accounts", state.page == Page.ACCOUNTS) { navigate(Page.ACCOUNTS) }
        }
        Spacer(Modifier.height(20.dp))
        Text("RECENT CONVERSATIONS", color = Muted, fontSize = 11.sp, modifier = Modifier.padding(start = 12.dp))
        LazyColumn(Modifier.weight(1f)) {
            items(state.sessions.take(30), key = { it.id }) { chat ->
                NavButton("◌  " + chat.name, state.chat?.id == chat.id && state.page == Page.CHAT, !active) { open(chat.id) }
            }
        }
        HorizontalDivider(color = Line)
        state.status?.account?.let { Text(it.username, Modifier.padding(12.dp), color = TextMain, fontWeight = FontWeight.Medium) }
        NavButton("Sign out", false, !active, logout)
        Text(if (state.status?.inference == true) "●  Live inference" else "○  Inference unavailable",
            color = Muted, fontSize = 12.sp, modifier = Modifier.padding(12.dp))
    }
}
@Composable fun NavButton(label: String, selected: Boolean, enabled: Boolean = true, action: ()->Unit) {
    TextButton(onClick = action, enabled = enabled, modifier = Modifier.fillMaxWidth(),
        colors = ButtonDefaults.textButtonColors(containerColor = if (selected) Color(0xFF282828) else Color.Transparent),
        shape = RoundedCornerShape(12.dp), contentPadding = PaddingValues(horizontal = 12.dp, vertical = 11.dp)) {
        Text(label, color = if (selected) TextMain else Muted, modifier = Modifier.weight(1f), maxLines = 1)
    }
}
