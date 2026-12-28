package com.elsewhere.roleplay

import android.content.Intent
import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.*
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.GridItemSpan
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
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
    Column(Modifier.fillMaxSize().background(Brush.verticalGradient(listOf(Color(0xFF1C1C1C),Bg,Bg)))
        .imePadding().verticalScroll(rememberScrollState()).padding(horizontal = 20.dp, vertical = 24.dp),
        horizontalAlignment = Alignment.CenterHorizontally) {
        Brand(Modifier.align(Alignment.Start))
        Spacer(Modifier.height(35.dp))
        Column(Modifier.widthIn(max = 440.dp).fillMaxWidth().clip(RoundedCornerShape(28.dp))
            .background(Brush.linearGradient(listOf(Color(0xFF202020),Panel))).border(1.dp,Line,RoundedCornerShape(28.dp))
            .padding(26.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
            Box(Modifier.size(54.dp).clip(RoundedCornerShape(17.dp)).background(SurfaceDark).border(1.dp,Line,RoundedCornerShape(17.dp)), contentAlignment = Alignment.Center) {
                OrbitMark(Modifier.size(30.dp))
            }
            Text(if (mustChange) "Change password." else if (admin) "Admin sign in" else "Welcome back.",
                fontSize = 31.sp, fontWeight = FontWeight.Bold, letterSpacing = (-1.4).sp)
            Text(if (mustChange) "Update your password to continue." else if (admin) "Sign in to manage character prompts, instructions and published personas."
                else "Sign in to continue your conversations.", color = Muted, fontSize = 14.sp)
            if (!admin && !mustChange) Text("Fictional AI roleplay. Unofficial fan content; no affiliation or endorsement. Cloud AI providers process messages. Avoid sharing sensitive information.", color = Muted, lineHeight = 18.sp, fontSize = 12.sp)
            if (state.error != null) Text(state.error, color = Danger, fontSize = 13.sp)
            if (!admin && !mustChange) Field("Username", username, { username = it.take(40) }, placeholder = "Username", enabled = !state.busy)
            Field(if (mustChange) "Current password" else if (admin) "Admin access key" else "Password", password,
                { password = it.take(if (admin) 500 else 72) }, password = true, enabled = !state.busy,
                keyboard = KeyboardOptions(keyboardType = KeyboardType.Password))
            if (mustChange) Field("New password",replacement,{ replacement = it.take(72) },password = true, keyboard = KeyboardOptions(keyboardType = KeyboardType.Password))
            Primary(if (state.busy) "Please wait…" else if (mustChange) "Update password" else "Sign in", {
                focus.clearFocus()
                if (mustChange) vm.changePassword(password,replacement) else vm.login(username,password,admin)
                password = ""; replacement = ""
            }, Modifier.fillMaxWidth(), !state.busy && password.isNotBlank() && (admin || mustChange || username.isNotBlank()) && (!mustChange || replacement.length >= 12))
            if (!admin && !mustChange) {
                Ghost("Google sign-in / My AI (website)", { context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(ELSEWHERE_ORIGIN))) }, Modifier.fillMaxWidth(), !state.busy)
                Ghost("Need help setting up?", { vm.navigate(Page.HELP) }, Modifier.fillMaxWidth(), !state.busy)
                TextButton(onClick = { context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("$ELSEWHERE_ORIGIN/rights.html"))) }) { Text("Fan content & copyright", color = Muted, fontSize = 12.sp) }
            }
            if (mustChange) Ghost("Sign out", vm::logout, Modifier.fillMaxWidth(), !state.busy)
            else Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
                TextButton(onClick = { context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("$ELSEWHERE_ORIGIN/privacy.html"))) }) {
                    Text("Privacy", color = Muted, fontSize = 12.sp)
                }
                TextButton(onClick = { admin = !admin; password = ""; vm.dismissError() }, enabled = !state.busy) {
                    Text(if (admin) "User sign in" else "Admin sign in", color = Muted, fontSize = 12.sp)
                }
            }
        }
    }
}
@Composable fun DiscoverScreen(state: UiState, vm: ElsewhereViewModel, menu: ()->Unit, wide: Boolean) {
    var search by rememberSaveable { mutableStateOf("") }
    var tag by rememberSaveable { mutableStateOf("All") }
    var details by remember { mutableStateOf<Character?>(null) }
    val chars = remember(state.characters, search, tag) { state.characters.filter {
        it.visibility == "published" && (tag == "All" || it.tag == tag) &&
            (search.isBlank() || listOf(it.name,it.universe,it.tag,it.description).any { field -> field.contains(search,ignoreCase = true) })
    } }
    val tags = remember(state.characters) { listOf("All") + state.characters.filter { it.visibility == "published" }.map { it.tag }.filter { it.isNotBlank() }.distinct() }
    val grid = androidx.compose.foundation.lazy.grid.rememberLazyGridState()
    val scope = rememberCoroutineScope()
    Column(Modifier.fillMaxSize()) {
        PageHeader("Discover",menu,wide) { Ghost("History",{vm.navigate(Page.HISTORY)}) }
        BoxWithConstraints(Modifier.fillMaxSize()) {
            val screenWidth = maxWidth
            val columns = if (screenWidth < 360.dp) 1 else if (screenWidth >= 1000.dp) 3 else 2
            LazyVerticalGrid(columns = GridCells.Fixed(columns), state = grid, contentPadding = PaddingValues(13.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                item(span = { GridItemSpan(maxLineSpan) }) {
                    Box(Modifier.fillMaxWidth().clip(RoundedCornerShape(24.dp)).background(
                        Brush.linearGradient(listOf(Color(0xFF232323),Panel,Bg))).border(1.dp,Line,RoundedCornerShape(24.dp))) {
                        Canvas(Modifier.matchParentSize()) {
                            val center = androidx.compose.ui.geometry.Offset(size.width*.92f,size.height*.30f)
                            for (n in 1..5) drawCircle(Color.White.copy(alpha=.035f), size.minDimension*(.25f+n*.14f),center,style=androidx.compose.ui.graphics.drawscope.Stroke(1.dp.toPx()))
                        }
                        Column(Modifier.padding(22.dp), verticalArrangement = Arrangement.spacedBy(15.dp)) {
                            Text("●  A world beyond yours", color = Muted, fontSize = 12.sp)
                            Text("Every story\nstarts elsewhere.", fontWeight = FontWeight.Bold, fontSize = if (screenWidth < 400.dp) 36.sp else 48.sp,
                                lineHeight = if (screenWidth < 400.dp) 40.sp else 53.sp, letterSpacing = (-1.8).sp)
                            Text("Meet extraordinary characters. Enter their worlds. Discover a story that belongs to you.",color=Muted,fontSize=14.sp,lineHeight=21.sp)
                            Primary("Explore characters ↗", { scope.launch { grid.animateScrollToItem(1) } })
                        }
                    }
                }
                item(span = { GridItemSpan(maxLineSpan) }) {
                    Column(verticalArrangement = Arrangement.spacedBy(12.dp), modifier = Modifier.padding(top=14.dp)) {
                        Text("Find your next story.", fontSize = 25.sp, fontWeight = FontWeight.Bold, letterSpacing = (-.8).sp)
                        Text("Choose a character and see where the conversation takes you.", color = Muted, fontSize = 13.sp)
                        Field("", search,{search=it},placeholder="Search characters")
                        LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            items(tags, key = { it }) { item ->
                                FilterChip(selected = tag == item,onClick = {tag=item},label={Text(item)},
                                    colors=FilterChipDefaults.filterChipColors(selectedContainerColor=WhiteButton,selectedLabelColor=Bg))
                            }
                        }
                    }
                }
                if (chars.isEmpty()) item(span={GridItemSpan(maxLineSpan)}) { EmptyState("No characters found.","Try a different search.") }
                items(chars,key={it.id}) { character ->
                    Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(18.dp)).background(Panel).border(1.dp,Line,RoundedCornerShape(18.dp)).padding(8.dp)) {
                        Box {
                            Avatar(character,character.name,Modifier.fillMaxWidth().aspectRatio(1f),16.dp,true)
                            if (character.tag.isNotBlank()) Text(character.tag,modifier=Modifier.padding(8.dp).clip(RoundedCornerShape(50.dp)).background(Bg.copy(alpha=.8f)).padding(horizontal=8.dp,vertical=4.dp),color=TextMain,fontSize=11.sp)
                        }
                        Column(Modifier.padding(vertical=10.dp,horizontal=4.dp),verticalArrangement=Arrangement.spacedBy(7.dp)) {
                            Text(character.name,fontWeight=FontWeight.Bold,fontSize=18.sp,lineHeight=20.sp,maxLines=2,overflow=TextOverflow.Ellipsis)
                            Text(character.universe,color=Muted,fontSize=12.sp,maxLines=1,overflow=TextOverflow.Ellipsis)
                            Text(character.description,color=Muted,fontSize=12.sp,lineHeight=17.sp,maxLines=4,overflow=TextOverflow.Ellipsis)
                            Primary("Start chat ↗",{vm.startChat(character)},Modifier.fillMaxWidth(),!state.busy)
                            Ghost("Details",{details=character},Modifier.fillMaxWidth())
                        }
                    }
                }
            }
        }
    }
    details?.let { CharacterDetails(it,{details=null},{vm.startChat(it)}) }
}
@Composable fun HistoryScreen(state: UiState, vm: ElsewhereViewModel, menu: ()->Unit, wide: Boolean) {
    var selected by rememberSaveable { mutableStateOf<String?>(null) }
    val groups = remember(state.sessions) { state.sessions.sortedByDescending { it.updated }.groupBy { it.characterId } }
    Column(Modifier.fillMaxSize()) {
        PageHeader("Conversations",menu,wide) { Ghost("Refresh",vm::reload) }
        LazyColumn(Modifier.fillMaxSize(),contentPadding=PaddingValues(16.dp),verticalArrangement=Arrangement.spacedBy(12.dp)) {
            item {
                Text(if (selected == null) "Your conversations" else groups[selected]?.firstOrNull()?.name.orEmpty(),fontWeight=FontWeight.Bold,fontSize=26.sp)
                Text("Pick up where your story left off.",color=Muted,fontSize=13.sp)
                if (selected != null) Ghost("‹ All characters",{selected=null},Modifier.padding(top=8.dp))
            }
            if (groups.isEmpty()) item { EmptyState("No conversations yet.","Discover a character to begin.") }
            if (selected == null) {
                items(groups.values.toList(),key={it.first().characterId}) { group ->
                    val first=group.first(); val c=state.characters.find{it.id==first.characterId}
                    PanelCard(Modifier.clickable{selected=first.characterId}.fillMaxWidth()) {
                        Row(verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(12.dp)) {
                            Avatar(c,first.name,Modifier.size(52.dp))
                            Column(Modifier.weight(1f)) {
                                Text(first.name,fontWeight=FontWeight.SemiBold)
                                Text("${group.size} saved chats",color=Muted,fontSize=12.sp)
                                Text(first.messages.lastOrNull()?.content.orEmpty(),color=Muted,fontSize=13.sp,maxLines=2,overflow=TextOverflow.Ellipsis)
                            }
                            Text("›",color=Muted,fontSize=22.sp)
                        }
                    }
                }
            } else items(groups[selected].orEmpty(),key={it.id}) { session ->
                PanelCard(Modifier.fillMaxWidth().clickable{vm.openChat(session.id)}) {
                    Text(session.name + if(session.test) " · Private test" else "",fontWeight=FontWeight.SemiBold)
                    Text(session.messages.lastOrNull()?.content.orEmpty().ifBlank{"New conversation"},color=Muted,maxLines=3,overflow=TextOverflow.Ellipsis)
                    Text(java.text.DateFormat.getDateTimeInstance().format(java.util.Date(session.updated)),color=Muted,fontSize=11.sp)
                }
            }
        }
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
    val chat=state.chat ?: return
    val character=state.characters.find{it.id==chat.characterId}
    val active by remember(vm){vm.generation.map{it.active}.distinctUntilChanged()}.collectAsStateWithLifecycle(initialValue=false)
    val label by remember(vm){vm.generation.map{it.label}.distinctUntilChanged()}.collectAsStateWithLifecycle(initialValue="")
    var draft by rememberSaveable(chat.id){mutableStateOf("")}
    var options by remember {mutableStateOf(false)}
    var details by remember {mutableStateOf(false)}
    var newConfirm by remember {mutableStateOf(false)}
    var passwordDialog by remember {mutableStateOf(false)}
    val export=transcriptExporter(vm)
    val list=rememberLazyListState()
    LaunchedEffect(chat.id, chat.messages.size, active) {
        if(chat.messages.isNotEmpty()) list.scrollToItem(0)
    }
    Column(Modifier.fillMaxSize().imePadding()) {
        Row(Modifier.background(Color(0xFF111111)).fillMaxWidth().padding(horizontal=10.dp,vertical=9.dp),
            verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(8.dp)) {
            if(!wide) Ghost("☰",menu,Modifier.semantics{contentDescription="Open menu"})
            Avatar(character,chat.name,Modifier.size(38.dp))
            Column(Modifier.weight(1f)){
                Text(chat.name,fontSize=18.sp,fontWeight=FontWeight.Bold,maxLines=1,overflow=TextOverflow.Ellipsis)
                Text((character?.universe?:"Private conversation")+" · "+(if(chat.test)"Private test" else label.ifBlank{"AI roleplay"}),
                    color=Muted,fontSize=11.sp,maxLines=1,overflow=TextOverflow.Ellipsis)
            }
            Ghost("Options",{options=true})
        }
        HorizontalDivider(color=Line)
        Box(Modifier.weight(1f).fillMaxWidth(),contentAlignment=Alignment.TopCenter) {
            LazyColumn(Modifier.widthIn(max=850.dp).fillMaxWidth().fillMaxHeight(),state=list,reverseLayout=true,
                verticalArrangement=Arrangement.spacedBy(18.dp,Alignment.Bottom),contentPadding=PaddingValues(horizontal=12.dp,vertical=16.dp)) {
                if(active) item(key="generation") { StreamingBubble(vm,character,chat.name) }
                items(chat.messages.indices.reversed().toList(),key={"msg-$it"}){index->
                    ChatBubble(chat.messages[index],character,chat.name)
                }
            }
            if(state.busy) LinearProgressIndicator(Modifier.align(Alignment.TopCenter).fillMaxWidth())
        }
        HorizontalDivider(color=Line)
        Row(Modifier.fillMaxWidth().padding(10.dp).clip(RoundedCornerShape(20.dp)).background(SurfaceDark)
            .border(1.dp,Line,RoundedCornerShape(20.dp)).padding(7.dp),verticalAlignment=Alignment.Bottom,horizontalArrangement=Arrangement.spacedBy(7.dp)) {
            BasicTextField(value=draft,onValueChange={draft=it.take(5000)},modifier=Modifier.weight(1f).heightIn(min=44.dp,max=136.dp)
                .padding(horizontal=10.dp,vertical=10.dp),maxLines=5,textStyle=TextStyle(color=TextMain,fontSize=16.sp,lineHeight=22.sp),
                cursorBrush=SolidColor(TextMain),decorationBox={inner->Box{if(draft.isBlank())Text("What do you do next?",color=Muted,fontSize=16.sp);inner()}})
            Button(onClick={if(active)vm.stop() else if(draft.isNotBlank()){val text=draft;draft="";vm.send(text)}},
                enabled=active || (draft.isNotBlank()&&!state.busy),modifier=Modifier.size(46.dp)
                    .semantics{contentDescription=if(active)"Stop generation" else "Send message"},shape=RoundedCornerShape(14.dp),
                contentPadding=PaddingValues(0.dp),colors=ButtonDefaults.buttonColors(containerColor=WhiteButton,contentColor=Bg)){
                Text(if(active)"■" else "↑",fontSize=23.sp)
            }
        }
    }
    if(options) AlertDialog(onDismissRequest={options=false},title={Text(chat.name+" · Chat options")},containerColor=Panel,text={
        Column(verticalArrangement=Arrangement.spacedBy(10.dp)) {
            Primary("＋ Start new chat",{options=false;newConfirm=true},Modifier.fillMaxWidth(),!active)
            Ghost("Download conversation (.txt)",{options=false;export("/conversations/${chat.id}/export",chat.name)},Modifier.fillMaxWidth(),!active)
            Ghost("Refresh conversation",{options=false;vm.refreshChat()},Modifier.fillMaxWidth(),!active)
            if(character!=null) Ghost("Character info",{options=false;details=true},Modifier.fillMaxWidth())
            if(state.status?.account!=null) Ghost("Change password",{options=false;passwordDialog=true},Modifier.fillMaxWidth(),!active)
        }
    },confirmButton={Ghost("Done",{options=false})})
    if(newConfirm) AlertDialog(onDismissRequest={newConfirm=false},title={Text("Start a new chat?")},
        text={Text("This starts a separate story. Your current conversation stays saved.")},confirmButton={Primary("New chat",{newConfirm=false;vm.newChat()})},dismissButton={Ghost("Cancel",{newConfirm=false})})
    if(details&&character!=null) CharacterDetails(character,{details=false})
    if(passwordDialog) PasswordChangeDialog(vm,{passwordDialog=false})
}
@Composable fun StreamingBubble(vm:ElsewhereViewModel, character:Character?,name:String) {
    val generation by vm.generation.collectAsStateWithLifecycle()
    ChatBubble(Message("assistant",generation.text.ifBlank{"Thinking…"}),character,name)
}
@Composable fun ChatBubble(message:Message,character:Character?,name:String) {
    val user=message.role=="user"
    BoxWithConstraints(Modifier.fillMaxWidth()) {
        val bubbleMaxWidth = if(user)maxWidth*.84f else maxWidth-36.dp
        Row(Modifier.fillMaxWidth(),horizontalArrangement=if(user)Arrangement.End else Arrangement.Start,
            verticalAlignment=Alignment.Top) {
            if(!user) { Avatar(character,name,Modifier.size(28.dp),10.dp);Spacer(Modifier.width(8.dp)) }
            Column(Modifier.widthIn(max=bubbleMaxWidth),horizontalAlignment=if(user)Alignment.End else Alignment.Start) {
                Text(if(user)"You" else name,color=Muted,fontSize=11.sp,modifier=Modifier.padding(bottom=5.dp))
                val shape=if(user)RoundedCornerShape(19.dp,19.dp,5.dp,19.dp) else RoundedCornerShape(5.dp,19.dp,19.dp,19.dp)
                Box(Modifier.clip(shape).background(if(user)Color(0xFF252525) else Panel).border(1.dp,Line,shape).padding(horizontal=13.dp,vertical=11.dp)) {
                    Text(message.content,color=TextMain,fontSize=15.sp,lineHeight=23.sp)
                }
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
