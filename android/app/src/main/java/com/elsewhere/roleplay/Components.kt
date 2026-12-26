package com.elsewhere.roleplay

import android.graphics.BitmapFactory
import android.util.LruCache
import android.util.Base64
import androidx.compose.foundation.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Menu
import androidx.compose.ui.graphics.vector.ImageVector
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.*
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.*
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.*

@Composable fun Brand(modifier: Modifier = Modifier) {
    Row(modifier, verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(7.dp)) {
        OrbitMark(Modifier.size(25.dp))
        Text("elsewhere.", color = TextMain, fontSize = 23.sp, fontWeight = FontWeight.SemiBold, letterSpacing = (-1.3).sp)
    }
}
@Composable fun OrbitMark(modifier: Modifier = Modifier) {
    Canvas(modifier) {
        drawCircle(TextMain, radius = size.minDimension * .46f, style = Stroke(1.4.dp.toPx()))
        drawLine(TextMain, androidx.compose.ui.geometry.Offset(size.width * .11f, size.height * .73f),
            androidx.compose.ui.geometry.Offset(size.width * .89f, size.height * .27f), strokeWidth = 1.3.dp.toPx())
        drawCircle(TextMain, radius = size.minDimension * .08f,
            center = androidx.compose.ui.geometry.Offset(size.width*.8f,size.height*.3f))
    }
}
// Compact visible controls retain Material's 48dp minimum interactive target.
@Composable fun Primary(label: String, action: ()->Unit, modifier: Modifier = Modifier, enabled: Boolean = true) {
    Button(onClick = action, modifier = modifier.heightIn(min = 34.dp), enabled = enabled,
        shape = RoundedCornerShape(10.dp), colors = ButtonDefaults.buttonColors(containerColor = WhiteButton, contentColor = Bg,
            disabledContainerColor = Color(0xFF282828), disabledContentColor = Muted),
        contentPadding = PaddingValues(horizontal = 12.dp, vertical = 6.dp)) {
        Text(label, fontSize = 13.sp, lineHeight = 17.sp, fontWeight = FontWeight.SemiBold, maxLines = 2,
            overflow = TextOverflow.Ellipsis, textAlign = androidx.compose.ui.text.style.TextAlign.Center)
    }
}
@Composable fun Ghost(label: String, action: ()->Unit, modifier: Modifier = Modifier, enabled: Boolean = true) {
    OutlinedButton(onClick = action, modifier = modifier.heightIn(min = 34.dp), enabled = enabled,
        colors = ButtonDefaults.outlinedButtonColors(contentColor = TextMain),
        border = BorderStroke(1.dp, Line), shape = RoundedCornerShape(10.dp),
        contentPadding = PaddingValues(horizontal = 10.dp, vertical = 5.dp)) {
        Text(label, fontSize = 12.sp, lineHeight = 16.sp, maxLines = 2, overflow = TextOverflow.Ellipsis,
            textAlign = androidx.compose.ui.text.style.TextAlign.Center)
    }
}
@Composable fun IconControl(icon: ImageVector, description: String, action: ()->Unit,
                           modifier: Modifier = Modifier, enabled: Boolean = true, filled: Boolean = false) {
    IconButton(onClick = action, modifier = modifier.size(48.dp), enabled = enabled) {
        Box(Modifier.size(34.dp).clip(RoundedCornerShape(10.dp))
            .background(if (filled && enabled) WhiteButton else if (filled) Color(0xFF303030) else Color.Transparent),
            contentAlignment = Alignment.Center) {
            Icon(icon, contentDescription = description, modifier = Modifier.size(19.dp),
                tint = if (!enabled) Color(0xFF626262) else if (filled) Bg else TextMain)
        }
    }
}
@Composable fun Field(label: String, value: String, change: (String)->Unit, modifier: Modifier = Modifier,
                      placeholder: String = "", password: Boolean = false, lines: Int = 1,
                      maxLines: Int = if (lines == 1) 1 else 20, keyboard: KeyboardOptions = KeyboardOptions.Default,
                      enabled: Boolean = true) {
    Column(modifier, verticalArrangement = Arrangement.spacedBy(4.dp)) {
        if (label.isNotBlank()) Text(label, color = Muted, fontSize = 12.sp)
        OutlinedTextField(value, change, Modifier.fillMaxWidth(), placeholder = { if (placeholder.isNotBlank()) Text(placeholder, color = Muted) },
            singleLine = lines == 1, minLines = lines, maxLines = maxLines, enabled = enabled,
            visualTransformation = if (password) PasswordVisualTransformation() else VisualTransformation.None,
            keyboardOptions = keyboard, shape = RoundedCornerShape(12.dp),
            colors = OutlinedTextFieldDefaults.colors(focusedBorderColor = Muted, unfocusedBorderColor = Line,
                focusedContainerColor = Bg, unfocusedContainerColor = Bg, cursorColor = TextMain),
            textStyle = LocalTextStyle.current.copy(fontSize = 14.sp, lineHeight = 21.sp))
    }
}
@Composable fun PanelCard(modifier: Modifier = Modifier, content: @Composable ColumnScope.()->Unit) {
    Column(modifier.clip(RoundedCornerShape(16.dp)).background(Panel).border(1.dp, Line, RoundedCornerShape(16.dp))
        .padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp), content = content)
}
@Composable fun PageHeader(title: String, menu: ()->Unit, wide: Boolean, trailing: @Composable RowScope.()->Unit = {}) {
    Row(Modifier.fillMaxWidth().heightIn(min = 54.dp).background(Bg).padding(horizontal = 12.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        if (!wide) IconControl(Icons.Default.Menu, "Open navigation", menu)
        Text(title, fontWeight = FontWeight.SemiBold, fontSize = 17.sp, modifier = Modifier.weight(1f),
            maxLines = 1, overflow = TextOverflow.Ellipsis)
        trailing()
    }
    HorizontalDivider(color = Line, thickness = 1.dp)
}

// Bounded cache shares decoded custom portraits between discovery, sidebar and chat.
private val avatarCache = object : LruCache<String, ImageBitmap>(8 * 1024) {
    override fun sizeOf(key: String, value: ImageBitmap): Int = (value.width * value.height * 4 / 1024).coerceAtLeast(1)
}

@Composable private fun customAvatar(avatar: String): ImageBitmap? = key(avatar) {
    val valid = avatar.startsWith("data:image/jpeg;base64,") && avatar.length <= 44000
    val bitmap by produceState<ImageBitmap?>(initialValue = if (valid) avatarCache.get(avatar) else null, key1 = avatar) {
        if (valid && value == null) {
            value = withContext(Dispatchers.Default) {
                runCatching {
                    val bytes = Base64.decode(avatar.substringAfter(','), Base64.DEFAULT)
                    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
                    BitmapFactory.decodeByteArray(bytes, 0, bytes.size, bounds)
                    if (bounds.outWidth in 1..384 && bounds.outHeight in 1..384)
                        BitmapFactory.decodeByteArray(bytes, 0, bytes.size)?.asImageBitmap() else null
                }.getOrNull()?.also { avatarCache.put(avatar, it) }
            }
        }
    }
    bitmap
}
@Composable fun Avatar(character: Character?, name: String, modifier: Modifier = Modifier.size(38.dp), corner: Dp = 11.dp, large: Boolean = false) {
    val avatar = character?.avatar.orEmpty()
    val custom = customAvatar(avatar)
    Box(modifier.clip(RoundedCornerShape(corner)).background(Color(0xFF292929)), contentAlignment = Alignment.Center) {
        when {
            custom != null -> Image(custom, null, Modifier.fillMaxSize(), contentScale = ContentScale.Crop)
            avatar == "batman" -> Image(painterResource(R.drawable.portrait_noir), null, Modifier.fillMaxSize(), contentScale = ContentScale.Crop)
            avatar == "gayman" -> Image(painterResource(R.drawable.portrait_velvet), null, Modifier.fillMaxSize(), contentScale = ContentScale.Crop)
            else -> {
                if (large) Box(Modifier.fillMaxSize().background(Brush.radialGradient(listOf(Color(0xFF4A4A4A),Bg))))
                Text(name.take(1).ifBlank { "?" }.uppercase(), color = TextMain, fontWeight = FontWeight.SemiBold, fontSize = if (large) 48.sp else 18.sp)
            }
        }
    }
}
@Composable fun CharacterDetails(character: Character, dismiss: ()->Unit, start: (() -> Unit)? = null) {
    AlertDialog(onDismissRequest = dismiss, containerColor = Panel, title = { Text(character.name) },
        text = {
            Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Avatar(character,character.name,Modifier.fillMaxWidth().height(180.dp), corner = 16.dp, large = true)
                Text(character.universe + " · " + character.tag, color = Muted)
                Text(character.description, color = TextMain)
                Text("Fictional AI roleplay", color = Muted, fontSize = 12.sp)
            }
        }, confirmButton = { if (start != null) Primary("Start chat ↗", { dismiss(); start() }) else Ghost("Done", dismiss) },
        dismissButton = { if (start != null) Ghost("Close", dismiss) })
}
@Composable fun EmptyState(title: String, text: String = "") {
    PanelCard(Modifier.fillMaxWidth()) {
        Text(title, fontWeight = FontWeight.SemiBold)
        if (text.isNotBlank()) Text(text, color = Muted, fontSize = 13.sp)
    }
}
