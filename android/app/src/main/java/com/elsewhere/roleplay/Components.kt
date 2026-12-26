package com.elsewhere.roleplay

import android.graphics.BitmapFactory
import android.util.Base64
import androidx.compose.foundation.*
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
    Row(modifier, verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        OrbitMark(Modifier.size(28.dp))
        Text("elsewhere", color = TextMain, fontSize = 25.sp, fontWeight = FontWeight.Bold, letterSpacing = (-1.4).sp)
        Text(".", color = Muted, fontSize = 25.sp)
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
@Composable fun Primary(label: String, action: ()->Unit, modifier: Modifier = Modifier, enabled: Boolean = true) {
    Button(onClick = action, modifier = modifier.heightIn(min = 44.dp), enabled = enabled,
        shape = RoundedCornerShape(14.dp), colors = ButtonDefaults.buttonColors(containerColor = WhiteButton, contentColor = Bg),
        contentPadding = PaddingValues(horizontal = 15.dp, vertical = 12.dp)) { Text(label, fontWeight = FontWeight.Medium) }
}
@Composable fun Ghost(label: String, action: ()->Unit, modifier: Modifier = Modifier, enabled: Boolean = true) {
    OutlinedButton(onClick = action, modifier = modifier.heightIn(min = 42.dp), enabled = enabled,
        colors = ButtonDefaults.outlinedButtonColors(contentColor = TextMain),
        border = BorderStroke(1.dp, Line), shape = RoundedCornerShape(13.dp),
        contentPadding = PaddingValues(horizontal = 12.dp, vertical = 9.dp)) { Text(label, fontSize = 13.sp, maxLines = 1) }
}
@Composable fun Field(label: String, value: String, change: (String)->Unit, modifier: Modifier = Modifier,
                      placeholder: String = "", password: Boolean = false, lines: Int = 1,
                      maxLines: Int = if (lines == 1) 1 else 20, keyboard: KeyboardOptions = KeyboardOptions.Default,
                      enabled: Boolean = true) {
    Column(modifier, verticalArrangement = Arrangement.spacedBy(6.dp)) {
        if (label.isNotBlank()) Text(label, color = Muted, fontSize = 13.sp)
        OutlinedTextField(value, change, Modifier.fillMaxWidth(), placeholder = { if (placeholder.isNotBlank()) Text(placeholder, color = Muted) },
            singleLine = lines == 1, minLines = lines, maxLines = maxLines, enabled = enabled,
            visualTransformation = if (password) PasswordVisualTransformation() else VisualTransformation.None,
            keyboardOptions = keyboard, shape = RoundedCornerShape(14.dp),
            colors = OutlinedTextFieldDefaults.colors(focusedBorderColor = Muted, unfocusedBorderColor = Line,
                focusedContainerColor = Bg, unfocusedContainerColor = Bg, cursorColor = TextMain),
            textStyle = LocalTextStyle.current.copy(fontSize = 15.sp, lineHeight = 22.sp))
    }
}
@Composable fun PanelCard(modifier: Modifier = Modifier, content: @Composable ColumnScope.()->Unit) {
    Column(modifier.clip(RoundedCornerShape(22.dp)).background(Panel).border(1.dp, Line, RoundedCornerShape(22.dp))
        .padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp), content = content)
}
@Composable fun PageHeader(title: String, menu: ()->Unit, wide: Boolean, trailing: @Composable RowScope.()->Unit = {}) {
    Row(Modifier.fillMaxWidth().heightIn(min = 58.dp).background(Color(0xFF111111)).padding(horizontal = 12.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        if (!wide) Ghost("☰", menu, modifier = Modifier.semantics { contentDescription = "Open menu" })
        Text(title, fontWeight = FontWeight.SemiBold, fontSize = 17.sp, modifier = Modifier.weight(1f), maxLines = 1, overflow = TextOverflow.Ellipsis)
        trailing()
    }
    HorizontalDivider(color = Line)
}
@Composable fun Avatar(character: Character?, name: String, modifier: Modifier = Modifier.size(38.dp), corner: Dp = 11.dp, large: Boolean = false) {
    val avatar = character?.avatar.orEmpty()
    val custom = remember(avatar) {
        if (avatar.startsWith("data:image/jpeg;base64,") && avatar.length <= 42700)
            runCatching {
                val bytes = Base64.decode(avatar.substringAfter(','), Base64.DEFAULT)
                val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
                BitmapFactory.decodeByteArray(bytes, 0, bytes.size, bounds)
                if (bounds.outWidth in 1..384 && bounds.outHeight in 1..384)
                    BitmapFactory.decodeByteArray(bytes, 0, bytes.size)?.asImageBitmap() else null
            }.getOrNull() else null
    }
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
