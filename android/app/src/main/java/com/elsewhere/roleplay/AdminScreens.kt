package com.elsewhere.roleplay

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
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.ArrowBack
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.*
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.*
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject

@Composable fun StudioScreen(state: UiState,vm:ElsewhereViewModel,menu:()->Unit,wide:Boolean){
    Column(Modifier.fillMaxSize()){
        PageHeader("Studio",menu,wide){Primary("+ Character",vm::createCharacter,enabled=!state.busy)}
        LazyVerticalGrid(columns=GridCells.Adaptive(260.dp),modifier=Modifier.fillMaxSize(),contentPadding=PaddingValues(12.dp),
            horizontalArrangement=Arrangement.spacedBy(9.dp),verticalArrangement=Arrangement.spacedBy(9.dp)){
            item(key="adminHeader",span={GridItemSpan(maxLineSpan)}) {
                Column(verticalArrangement=Arrangement.spacedBy(7.dp)){
                    Text("Admin studio",fontSize=25.sp,fontWeight=FontWeight.SemiBold)
                    Text("Manage characters, providers and account access.",color=Muted,fontSize=13.sp)
                    PanelCard(Modifier.fillMaxWidth()){
                        Text("Inference providers",fontSize=16.sp,fontWeight=FontWeight.SemiBold)
                        Text("Set model priority, enable fallback models and manage local pairing.",color=Muted,fontSize=12.sp)
                        Ghost("Manage providers & laptop",{vm.navigate(Page.PROVIDERS)})
                    }
                    Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.spacedBy(7.dp)){
                        Ghost("User conversations",{vm.navigate(Page.ADMIN_HISTORY)},Modifier.weight(1f))
                        Ghost("User accounts",{vm.navigate(Page.ACCOUNTS)},Modifier.weight(1f))
                    }
                    Text("Characters",fontWeight=FontWeight.SemiBold,fontSize=18.sp,modifier=Modifier.padding(top=6.dp))
                }
            }
            items(state.characters,key={it.id},contentType={"admin-character"}){c->
                PanelCard(Modifier.fillMaxWidth().clickable{vm.editCharacter(c)}){
                    Row(verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(10.dp)){
                        Avatar(c,c.name,Modifier.size(45.dp),10.dp)
                        Column(Modifier.weight(1f)){
                            Text(c.name.ifBlank{"Untitled"},fontWeight=FontWeight.SemiBold,maxLines=2,overflow=TextOverflow.Ellipsis)
                            Text("${c.visibility} · v${c.version}",color=Muted,fontSize=12.sp)
                        }
                        Text("›",color=Muted,fontSize=20.sp)
                    }
                }
            }
        }
    }
}
@Composable fun CharacterEditorScreen(state:UiState,vm:ElsewhereViewModel,menu:()->Unit,wide:Boolean){
    val original=state.edit?:return
    var name by rememberSaveable(original.id,original.version){mutableStateOf(original.name)}
    var universe by rememberSaveable(original.id,original.version){mutableStateOf(original.universe)}
    var tag by rememberSaveable(original.id,original.version){mutableStateOf(original.tag)}
    var description by rememberSaveable(original.id,original.version){mutableStateOf(original.description)}
    var avatar by remember(original.id,original.version){mutableStateOf(original.avatar)}
    var persona by remember(original.id,original.version){mutableStateOf(original.personaJson.orEmpty())}
    var avatarBusy by remember{mutableStateOf(false)}
    var validation by remember{mutableStateOf("")}
    var preview by remember{mutableStateOf(false)}
    var versions by remember{mutableStateOf<List<JSONObject>?>(null)}
    var evaluate by remember{mutableStateOf(false)}
    val scope=rememberCoroutineScope()
    val context=LocalContext.current
    val imagePicker=rememberLauncherForActivityResult(ActivityResultContracts.GetContent()){uri->
        if(uri!=null){avatarBusy=true;scope.launch{
            try{avatar=importAvatar(context,uri);validation="Avatar ready. Save to apply."}
            catch(e:Exception){validation=e.message?:"Unable to import avatar."}
            finally{avatarBusy=false}
        }}
    }
    val personaPicker=rememberLauncherForActivityResult(ActivityResultContracts.GetContent()){uri->
        if(uri!=null)scope.launch{
            try{
                persona=withContext(Dispatchers.IO){context.contentResolver.openInputStream(uri)?.bufferedReader()?.use{
                    val buf=CharArray(160001); var total=0
                    while(total<buf.size){val n=it.read(buf,total,buf.size-total);if(n<0)break;total+=n}
                    require(total<=160000){"Persona file is too large."};String(buf,0,total)
                }?:error("Unable to open JSON.")}
                validation="Persona imported. Validate before saving."
            }catch(e:Exception){validation=e.message?:"Unable to read persona."}
        }
    }
    fun draft()=original.copy(name=name.trim(),universe=universe,tag=tag,description=description,avatar=avatar,personaJson=persona)
    fun validate():Boolean=try{
        val p=JSONObject(persona)
        require(p.opt("schema_version") is Number && p.optInt("schema_version")==1){"schema_version must be the number 1, not a string."}
        persona=p.toString(2);validation="JSON is valid. The server validates the full schema on save.";true
    }catch(e:Exception){validation=e.message?:"Invalid JSON.";false}
    Column(Modifier.fillMaxSize()){
        PageHeader("Edit character",menu,wide){IconControl(Icons.Default.ArrowBack,"Return to characters",{vm.navigate(Page.STUDIO)})}
        LazyColumn(Modifier.fillMaxSize().imePadding(),contentPadding=PaddingValues(12.dp),verticalArrangement=Arrangement.spacedBy(9.dp)){
            item{
                PanelCard(Modifier.fillMaxWidth()){
                    Text(name.ifBlank{"New character"},fontSize=25.sp,fontWeight=FontWeight.Bold)
                    Text("${original.visibility} · v${original.version}",color=Muted,fontSize=12.sp)
                    Field("Display name",name,{name=it.take(80)})
                    Field("Universe",universe,{universe=it.take(100)})
                    Field("Category",tag,{tag=it.take(40)})
                    Text("Character avatar",color=Muted,fontSize=13.sp)
                    Row(verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(12.dp)){
                        Avatar(draft(),name,Modifier.size(86.dp),18.dp)
                        Column(Modifier.weight(1f),verticalArrangement=Arrangement.spacedBy(6.dp)){
                            Selector("Avatar preset",when(avatar){"batman"->"Noir detective";"gayman"->"Velvet hero";""->"Default (initial)";else->"Custom image"},
                                listOf("Default (initial)","Noir detective","Velvet hero")+(if(avatar.startsWith("data:"))listOf("Custom image")else emptyList())){
                                avatar=when(it){"Default (initial)"->"";"Noir detective"->"batman";"Velvet hero"->"gayman";else->avatar}
                            }
                            Ghost(if(avatarBusy)"Preparing…" else "Upload or replace image",{imagePicker.launch("image/*")},Modifier.fillMaxWidth(),!avatarBusy&&!state.busy)
                        }
                    }
                    Text("JPG, PNG or WebP, up to 12 MB. Automatically cropped and compressed. Published avatars are public.",color=Muted,fontSize=12.sp)
                    Field("Public description",description,{description=it.take(1000)},lines=3)
                    Text("Persona JSON · schema v1",color=Muted,fontSize=13.sp)
                    Text("Paste only a JSON object with numeric schema_version: 1, or load the included example.",color=Muted,fontSize=12.sp)
                    Row(horizontalArrangement=Arrangement.spacedBy(6.dp)){
                        Ghost("Validate & format",{validate()},Modifier.weight(1f))
                        Ghost("Import JSON",{personaPicker.launch("application/json")},Modifier.weight(1f))
                    }
                    Ghost("Load example JSON",{
                        persona=context.assets.open("persona-example.json").bufferedReader().use{it.readText()};validation="Example loaded. Edit before saving."
                    },Modifier.fillMaxWidth())
                    Field("",persona,{persona=it.take(160000)},lines=10,maxLines=18)
                    if(validation.isNotBlank())Text(validation,color=Muted,fontSize=12.sp)
                    Row(horizontalArrangement=Arrangement.spacedBy(6.dp)){
                        Primary("Save version",{if(validate())vm.saveCharacter(draft(),original.visibility=="published")},Modifier.weight(1f),!state.busy&&!avatarBusy)
                        Ghost(if(original.visibility=="published")"Unpublish" else "Publish",
                            {if(validate())vm.saveCharacter(draft(),original.visibility!="published")},Modifier.weight(1f),!state.busy&&!avatarBusy)
                    }
                    Row(horizontalArrangement=Arrangement.spacedBy(6.dp)){
                        Ghost("Preview",{preview=true},Modifier.weight(1f))
                        Ghost("Test chat",{if(validate())vm.testChat(draft())},Modifier.weight(1f),!state.busy&&!avatarBusy)
                    }
                    if(original.version>0){
                        Row(horizontalArrangement=Arrangement.spacedBy(6.dp)){
                            Ghost("Versions",{vm.runAction{versions=vm.api.json("/admin/characters/${original.id}/versions").objects("versions")}},Modifier.weight(1f))
                            Ghost("Evaluation lab",{evaluate=true},Modifier.weight(1f))
                        }
                    }
                }
            }
        }
    }
    if(preview)CharacterDetails(draft(),{preview=false})
    versions?.let{list->AlertDialog(onDismissRequest={versions=null},title={Text("Persona versions")},text={
        Column(Modifier.heightIn(max=400.dp).verticalScroll(rememberScrollState()),verticalArrangement=Arrangement.spacedBy(10.dp)){
            list.forEach{v->Ghost("Version ${v.optInt("version")} · Load",{persona=v.optJSONObject("persona")?.toString(2).orEmpty();versions=null;validation="Version loaded as an unsaved draft."},Modifier.fillMaxWidth())}
        }
    },confirmButton={Ghost("Close",{versions=null})})}
    if(evaluate)EvaluationDialog(original,vm,{evaluate=false})
}
@Composable fun Selector(label:String,value:String,options:List<String>,select:(String)->Unit){
    var open by remember{mutableStateOf(false)}
    Column {
        if(label.isNotEmpty())Text(label,color=Muted,fontSize=12.sp)
        Box{
            Ghost(value+" ▾",{open=true},Modifier.fillMaxWidth())
            DropdownMenu(expanded=open,onDismissRequest={open=false}){
                options.forEach{option->DropdownMenuItem(text={Text(option)},onClick={open=false;select(option)})}
            }
        }
    }
}
@Composable fun EvaluationDialog(character:Character,vm:ElsewhereViewModel,dismiss:()->Unit){
    var prompt by remember{mutableStateOf("")}
    var answer by remember{mutableStateOf("")}
    var running by remember{mutableStateOf(false)}
    var models by remember{mutableStateOf<List<JSONObject>>(emptyList())}
    var selected by remember{mutableStateOf("Live route")}
    val scope=rememberCoroutineScope()
    LaunchedEffect(Unit){
        runCatching{vm.api.json("/admin/providers").objects("choices")}.onSuccess{groups->models=groups.flatMap { group -> val ids=group.optJSONArray("models"); (0 until (ids?.length() ?: 0)).map { index -> payload("provider" to group.optString("provider"), "model" to ids!!.getString(index), "configured" to group.optBoolean("configured")) } }}
    }
    val choices=listOf("Live route")+models.filter{it.optBoolean("configured")&&it.optString("provider")!="auto"}.map{it.optString("provider")+" · "+it.optString("model")}
    AlertDialog(onDismissRequest={if(!running)dismiss()},title={Text("Evaluation lab")},text={
        Column(Modifier.verticalScroll(rememberScrollState()),verticalArrangement=Arrangement.spacedBy(10.dp)){
            Text("Use a synthetic, fictional test prompt. Every reply consumes model quota.",color=Muted,fontSize=12.sp)
            Selector("Model",selected,choices.distinct()){selected=it}
            Field("Synthetic test prompt",prompt,{prompt=it.take(5000)},lines=3)
            if(answer.isNotBlank())Text(answer,lineHeight=22.sp)
        }
    },confirmButton={Primary(if(running)"Running…" else "Run test",{
        running=true;scope.launch{
            try{
                val model=models.find{it.optString("provider")+" · "+it.optString("model")==selected}
                val response=vm.api.json("/admin/evaluate","POST",payload("characterId" to character.id,"variant" to "B",
                    "provider" to (model?.optString("provider")?:"auto"),"model" to model?.optString("model"),
                    "messages" to JSONArray().put(payload("role" to "user","content" to prompt))))
                answer=response.optString("reply")+"\n\n"+response.optString("model")+" · "+response.optLong("latencyMs")+" ms"
            }catch(e:Exception){answer=e.message?:"Evaluation failed."}finally{running=false}
        }
    },enabled=!running&&prompt.isNotBlank())},dismissButton={Ghost("Close",dismiss,enabled=!running)})
}
@Composable fun AccountsScreen(vm:ElsewhereViewModel,menu:()->Unit,wide:Boolean) {
    var accounts by remember{mutableStateOf<List<JSONObject>>(emptyList())}
    var loading by remember{mutableStateOf(true)}
    var error by remember{mutableStateOf("")}
    var refresh by remember{mutableIntStateOf(0)}
    var form by remember{mutableStateOf<Pair<String,String>?>(null)}
    var confirm by remember{mutableStateOf<Pair<String,String>?>(null)}
    val scope=rememberCoroutineScope()
    LaunchedEffect(refresh){
        loading=true;error=""
        try{accounts=vm.api.json("/admin/accounts").objects("accounts")}
        catch(e:Exception){error=e.message?:"Accounts unavailable."}
        finally{loading=false}
    }
    fun perform(action:String,body:JSONObject) {vm.runAction{vm.api.json("/admin/accounts/$action","POST",body);refresh++}}
    Column(Modifier.fillMaxSize()){
        PageHeader("User accounts",menu,wide){IconControl(Icons.Default.Refresh,"Refresh accounts",{refresh++},enabled=!loading)}
        LazyColumn(Modifier.fillMaxSize(),contentPadding=PaddingValues(12.dp),verticalArrangement=Arrangement.spacedBy(9.dp)){
            item {
                Text("User accounts",fontSize=26.sp,fontWeight=FontWeight.Bold)
                Text("Manage access and reset passwords. Existing passwords cannot be viewed.",color=Muted,fontSize=13.sp)
                Primary("＋ Create account",{form="create" to ""},Modifier.fillMaxWidth().padding(top=12.dp))
                if(loading)LinearProgressIndicator(Modifier.fillMaxWidth())
                if(error.isNotBlank())Text(error,color=Danger)
            }
            items(accounts,key={it.optString("username")}){u->
                val username=u.optString("username");val suspended=u.optBoolean("suspended")
                PanelCard(Modifier.fillMaxWidth()){
                    Text(username,fontWeight=FontWeight.SemiBold)
                    Text(if(suspended)"Suspended" else "Active",color=if(suspended)Danger else Muted,fontSize=12.sp)
                    Ghost("Change password",{form="reset" to username},Modifier.fillMaxWidth())
                    Row(horizontalArrangement=Arrangement.spacedBy(8.dp)){
                        Ghost(if(suspended)"Reactivate" else "Suspend",{confirm=(if(suspended)"reactivate" else "suspend") to username},Modifier.weight(1f))
                        Ghost("Delete",{confirm="delete" to username},Modifier.weight(1f))
                    }
                }
            }
        }
    }
    form?.let{(action,user)->
        var username by remember(action,user){mutableStateOf(user)}
        var pass by remember(action,user){mutableStateOf("")}
        var confirmPass by remember(action,user){mutableStateOf("")}
        val create=action=="create"
        AlertDialog(onDismissRequest={form=null},title={Text(if(create)"Create account" else "Change password")},text={
            Column(verticalArrangement=Arrangement.spacedBy(10.dp)){
                if(create)Field("Username",username,{username=it.take(40)})else Text(username)
                Field("New password",pass,{pass=it.take(72)},password=true)
                Field("Confirm password",confirmPass,{confirmPass=it.take(72)},password=true)
                Text("At least 12 characters. Share the password privately; it cannot be recovered later.",color=Muted,fontSize=12.sp)
            }
        },confirmButton={Primary("Save",{val data=payload("username" to username,"password" to pass);form=null;perform(action,data)},
            enabled=username.matches(Regex("[A-Za-z0-9_]{3,40}"))&&pass.length>=12&&pass==confirmPass)},dismissButton={Ghost("Cancel",{form=null})})
    }
    confirm?.let{(action,user)->
        var typed by remember(action,user){mutableStateOf("")}
        val delete=action=="delete"
        AlertDialog(onDismissRequest={confirm=null},title={Text(if(delete)"Delete $user?" else if(action=="suspend")"Suspend $user?" else "Reactivate $user?")},text={
            Column(verticalArrangement=Arrangement.spacedBy(10.dp)){
                Text(if(delete)"This permanently deletes the account and its conversations. Type the exact username to confirm." else if(action=="suspend")"This account will be signed out and blocked from chatting." else "Restore access to this account.")
                if(delete)Field("Username",typed,{typed=it})
            }
        },confirmButton={Primary(if(delete)"Delete permanently" else "Confirm",{
            confirm=null
            if(delete)perform("delete",payload("username" to user,"confirmation" to typed))
            else perform("suspend",payload("username" to user,"suspended" to (action=="suspend")))
        },enabled=!delete||typed==user)},dismissButton={Ghost("Cancel",{confirm=null})})
    }
}
private data class HistoryNode(val path:String,val title:String,val level:Int)
@Composable fun AdminHistoryScreen(vm:ElsewhereViewModel,menu:()->Unit,wide:Boolean){
    var nodes by remember{mutableStateOf(listOf(HistoryNode("/admin/history/users","User conversations",0)))}
    val node=nodes.last()
    var data by remember(node){mutableStateOf<JSONObject?>(null)}
    var items by remember(node){mutableStateOf<List<JSONObject>>(emptyList())}
    var messages by remember(node){mutableStateOf<List<JSONObject>>(emptyList())}
    var next by remember(node){mutableStateOf<String?>(null)}
    var loading by remember(node){mutableStateOf(true)}
    var error by remember(node){mutableStateOf("")}
    val scope=rememberCoroutineScope()
    val export=transcriptExporter(vm)
    suspend fun load(more:Boolean){
        val cursor=next
        loading=true;error=""
        try{
            val url=node.path+if(more&&cursor!=null)if(node.level==3)"?before="+Uri.encode(cursor) else "?offset="+Uri.encode(cursor) else ""
            val result=vm.api.json(url);data=result
            if(node.level==3){messages=if(more)result.objects("messages")+messages else result.objects("messages");next=if(result.isNull("nextBefore"))null else result.optString("nextBefore").ifBlank{null}}
            else{items=if(more)items+result.objects("items") else result.objects("items");next=if(result.isNull("nextOffset"))null else result.optString("nextOffset").ifBlank{null}}
        }catch(e:Exception){error=e.message?:"History unavailable."}finally{loading=false}
    }
    LaunchedEffect(node){load(false)}
    Column(Modifier.fillMaxSize()){
        PageHeader("User conversations",menu,wide){if(nodes.size>1)IconControl(Icons.Default.ArrowBack,"Previous history level",{nodes=nodes.dropLast(1)})}
        LazyColumn(Modifier.fillMaxSize(),contentPadding=PaddingValues(12.dp),verticalArrangement=Arrangement.spacedBy(9.dp)){
            item{
                Text(node.title,fontWeight=FontWeight.Bold,fontSize=25.sp)
                Text(if(node.level==3)"Read-only transcript" else "Read-only account history",color=Muted,fontSize=12.sp)
                if(error.isNotBlank())Text(error,color=Danger)
                if(loading)LinearProgressIndicator(Modifier.fillMaxWidth())
                if(node.level==3)Ghost("Download conversation (.txt)",{export(node.path+"/export",node.title)},Modifier.fillMaxWidth())
            }
            if(node.level==3){
                if(next!=null)item{Ghost("Load older messages",{scope.launch{load(true)}},Modifier.fillMaxWidth(),!loading)}
                val bot=data?.optJSONObject("bot")
                items(messages,key={it.optString("id")}){m->ChatBubble(Message(m.optString("role"),m.optString("content")),bot?.let{Character.from(it)},bot?.optString("name")?:"Character")}
            }else{
                if(!loading&&items.isEmpty())item{EmptyState("No saved conversations.")}
                items(items,key={it.optString("id")}){entry->
                    val id=Uri.encode(entry.optString("id"))
                    val title=when(node.level){0->entry.optString("username");1->entry.optString("name");else->entry.optString("title","New conversation")}
                    PanelCard(Modifier.fillMaxWidth().clickable{
                        val path=when(node.level){0->node.path+"/$id/bots";1->node.path+"/$id/chats";else->node.path+"/$id"}
                        nodes=nodes+HistoryNode(path,title,node.level+1)
                    }){
                        Row(verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(12.dp)){
                            if(node.level==1)Avatar(Character.from(entry),title,Modifier.size(48.dp))
                            Column(Modifier.weight(1f)){
                                Text(title,fontWeight=FontWeight.SemiBold)
                                val sub=if(node.level==2)entry.optString("preview") else "${entry.optInt("chatCount")} chats"+(if(node.level==0)" · ${entry.optInt("botCount")} bots" else "")
                                Text(sub,color=Muted,maxLines=3,overflow=TextOverflow.Ellipsis,fontSize=13.sp)
                            }
                            Text("›",color=Muted,fontSize=22.sp)
                        }
                    }
                }
                if(next!=null)item{Ghost("Load more",{scope.launch{load(true)}},Modifier.fillMaxWidth(),!loading)}
            }
        }
    }
}
@Composable fun ProvidersScreen(state:UiState,vm:ElsewhereViewModel,menu:()->Unit,wide:Boolean){
    var local by remember{mutableStateOf<JSONObject?>(null)}
    var code by remember{mutableStateOf<JSONObject?>(null)}
    var notice by remember{mutableStateOf("")}
    var revoke by remember{mutableStateOf(false)}
    var refreshing by remember{mutableStateOf(false)}
    var routing by remember{mutableStateOf<JSONObject?>(null)}
    var draft by remember{mutableStateOf<List<JSONObject>>(emptyList())}
    var saving by remember{mutableStateOf(false)}
    var dirty by remember{mutableStateOf(false)}
    val clip=LocalClipboardManager.current
    val scope=rememberCoroutineScope()
    fun applyRouting(value:JSONObject){routing=value;draft=value.objects("entries");dirty=false}
    suspend fun refresh(){
        if(saving)return
        refreshing=true
        try{local=vm.api.json("/admin/local/status");applyRouting(vm.api.json("/admin/model-routing"));notice=""}
        catch(e:Exception){notice=e.message?:"Unavailable."}finally{refreshing=false}
    }
    fun moveModel(id:String,offset:Int){
        val enabled=draft.indices.filter{draft[it].optBoolean("enabled")}
        val from=enabled.indexOfFirst{draft[it].optString("id")==id}
        val to=from+offset
        if(from<0||to !in enabled.indices)return
        val copy=draft.toMutableList()
        val a=enabled[from];val b=enabled[to];val x=copy[a];copy[a]=copy[b];copy[b]=x
        draft=copy;dirty=true
    }
    fun toggleModel(id:String,enabled:Boolean){
        val found=draft.find{it.optString("id")==id}?:return
        val entry=JSONObject(found.toString()).put("enabled",enabled)
        draft=draft.filter{it.optString("id")!=id}+entry
        dirty=true
    }
    fun resetPriority(){
        val value=routing?:return
        draft=value.objects("defaults").mapNotNull{d->
            draft.find{it.optString("id")==d.optString("id")}?.let{JSONObject(it.toString()).put("enabled",d.optBoolean("enabled"))}
        }
        dirty=true
    }
    suspend fun savePriority(){
        if(saving||!dirty)return
        val value=routing?:return
        saving=true
        try{
            val entries=JSONArray()
            draft.forEach{entries.put(payload("id" to it.optString("id"),"enabled" to it.optBoolean("enabled")))}
            applyRouting(vm.api.json("/admin/model-routing","PUT",payload("revision" to value.optInt("revision"),"entries" to entries)))
            notice="Model priority saved for all chats."
        }catch(e:Exception){notice=e.message?:"Could not save priority."}finally{saving=false}
    }
    LaunchedEffect(Unit){refresh()}
    val mode=local?.optString("mode")?:state.status?.providerMode?:"auto"
    val labels=linkedMapOf("cloud" to "Cloud only — model priority","auto" to "Auto — include laptop in priority","local" to "Local only")
    Column(Modifier.fillMaxSize()){
        PageHeader("Inference providers",menu,wide){IconControl(Icons.Default.Refresh,"Refresh providers",{scope.launch{refresh()}},enabled=!refreshing&&!saving&&!dirty)}
        LazyColumn(Modifier.fillMaxSize(),contentPadding=PaddingValues(12.dp),verticalArrangement=Arrangement.spacedBy(9.dp)){
            item{PanelCard(Modifier.fillMaxWidth()){
                Text("Model priority",fontSize=20.sp,fontWeight=FontWeight.Bold)
                Text("Enabled models are tried in order for every user's chat. Offline or rate-limited models are skipped.",fontSize=13.sp,color=Muted)
                if(mode=="local")Text("Local only mode overrides the cloud order.",color=Muted,fontSize=12.sp)
                if(routing==null){
                    Text(if(refreshing)"Loading priority…" else "Priority unavailable. Refresh to retry.",color=Muted,fontSize=13.sp)
                }else{
                    val enabled=draft.filter{it.optBoolean("enabled")}
                    enabled.forEachIndexed{index,entry->
                        val id=entry.optString("id")
                        Column(Modifier.fillMaxWidth().padding(vertical=5.dp),verticalArrangement=Arrangement.spacedBy(4.dp)){
                            Row(verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(10.dp)){
                                Text((index+1).toString(),fontSize=18.sp,fontWeight=FontWeight.Bold,color=Muted)
                                Column(Modifier.weight(1f)){
                                    Text(entry.optString("label"),fontWeight=FontWeight.SemiBold)
                                    Text(entry.optString("model").ifBlank{"Paired laptop"},fontSize=11.sp,color=Muted)
                                    if(!entry.optBoolean("configured"))Text("Offline or not configured",fontSize=11.sp,color=Muted)
                                }
                            }
                            Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.spacedBy(5.dp)){
                                Ghost("↑ Up",{moveModel(id,-1)},Modifier.weight(1f),!saving&&index>0)
                                Ghost("↓ Down",{moveModel(id,1)},Modifier.weight(1f),!saving&&index<enabled.lastIndex)
                                Ghost("Disable",{toggleModel(id,false)},Modifier.weight(1f),!saving)
                            }
                            HorizontalDivider(color=Line)
                        }
                    }
                    Text("Available models",fontWeight=FontWeight.SemiBold)
                    draft.filter{!it.optBoolean("enabled")}.forEach{entry->
                        Row(Modifier.fillMaxWidth().padding(vertical=4.dp),verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(8.dp)){
                            Column(Modifier.weight(1f)){
                                Text(entry.optString("label"),fontSize=13.sp)
                                Text(entry.optString("model"),fontSize=11.sp,color=Muted)
                                if(!entry.optBoolean("configured"))Text("Not configured",fontSize=11.sp,color=Muted)
                            }
                            Ghost("+ Enable",{toggleModel(entry.optString("id"),true)},enabled=!saving)
                        }
                    }
                    Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.spacedBy(8.dp)){
                        Ghost("Restore defaults",{resetPriority()},Modifier.weight(1f),!saving)
                        Primary(if(saving)"Saving…" else "Save priority",{scope.launch{savePriority()}},Modifier.weight(1f),dirty&&!saving&&draft.any{it.optBoolean("enabled")&&it.optBoolean("configured")&&it.optString("provider")!="local"})
                    }
                    if(dirty){
                        Text("Save to apply to all chats, or discard your changes.",color=Muted,fontSize=12.sp)
                        Ghost("Discard changes",{routing?.let{applyRouting(it)};scope.launch{refresh()}},Modifier.fillMaxWidth(),!saving)
                    }
                }
                HorizontalDivider(color=Line)
                Text("Inference mode",fontSize=20.sp,fontWeight=FontWeight.Bold)
                Selector("",labels[mode]?:mode,labels.values.toList()){choice->vm.runAction{
                    local=vm.api.json("/admin/local/mode","POST",payload("mode" to labels.entries.first{it.value==choice}.key))
                }}
                Text("Gemini: ${state.status?.gemini} → ${state.status?.geminiLite}",fontSize=13.sp,color=Muted)
                Text("Groq: ${state.status?.groq} → ${state.status?.qwen}",fontSize=13.sp,color=Muted)
                Text("Cloudflare: ${state.status?.cloud}",fontSize=13.sp,color=Muted)
                Ghost("Test Groq",{vm.runAction{val result=vm.api.json("/admin/groq/test","POST",JSONObject());notice="Groq online · "+result.optString("model")}},Modifier.fillMaxWidth())
                HorizontalDivider(color=Line)
                Text("Laptop inference",fontSize=18.sp,fontWeight=FontWeight.SemiBold)
                Text(if(local?.optBoolean("online")==true)"Connected · "+local?.optString("model") else if(local?.optBoolean("paired")==true)"Paired · offline" else "Not paired",color=Muted)
                Primary("Pair laptop",{vm.runAction{code=vm.api.json("/admin/local/pair","POST",JSONObject())}},Modifier.fillMaxWidth())
                Ghost("Disconnect laptop",{revoke=true},Modifier.fillMaxWidth())
                Text("Install the Elsewhere Windows connector on your laptop. Keep your local model server running.",color=Muted,fontSize=12.sp)
                if(notice.isNotBlank())Text(notice,color=TextMain,fontSize=13.sp)
            }}
        }
    }
    code?.let{issued->AlertDialog(onDismissRequest={code=null},title={Text("Pair your laptop")},text={
        Column(verticalArrangement=Arrangement.spacedBy(12.dp)){
            Text("Enter this one-time code into the Windows connector.")
            Text(issued.optString("code"),fontSize=29.sp,fontWeight=FontWeight.Bold)
            Text("Expires: "+java.text.DateFormat.getTimeInstance().format(java.util.Date(issued.optLong("expiresAt"))),color=Muted,fontSize=12.sp)
            Ghost("Copy code",{clip.setText(AnnotatedString(issued.optString("code")))},Modifier.fillMaxWidth())
        }
    },confirmButton={Ghost("Done",{code=null;scope.launch{refresh()}})})}
    if(revoke)AlertDialog(onDismissRequest={revoke=false},title={Text("Disconnect laptop?")},text={Text("This revokes the existing pairing. Pair again to use local inference.")},confirmButton={
        Primary("Disconnect",{revoke=false;vm.runAction{local=vm.api.json("/admin/local/revoke","POST",JSONObject())}})
    },dismissButton={Ghost("Cancel",{revoke=false})})
}

