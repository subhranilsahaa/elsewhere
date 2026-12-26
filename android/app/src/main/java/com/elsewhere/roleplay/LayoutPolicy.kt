package com.elsewhere.roleplay

enum class NavigationMode { COMPACT, RAIL, SIDEBAR }

fun navigationMode(widthDp: Float, fontScale: Float): NavigationMode {
    val effective = widthDp / (fontScale / 1.15f).coerceAtLeast(1f)
    return when {
        effective >= 960f -> NavigationMode.SIDEBAR
        effective >= 600f && fontScale <= 1.3f -> NavigationMode.RAIL
        else -> NavigationMode.COMPACT
    }
}

// Visible character cards never become narrower than their readable content.
fun discoveryColumns(widthDp: Float, fontScale: Float): Int {
    val minCard = if (fontScale > 1.3f) 260f else if (widthDp < 600f) 156f else 220f
    return ((widthDp - 24f + 10f) / (minCard + 10f)).toInt().coerceIn(1, 4)
}
