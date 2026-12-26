package com.elsewhere.roleplay

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Rect
import android.net.Uri
import android.util.Base64
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.ByteArrayOutputStream

suspend fun importAvatar(context: Context, uri: Uri): String = withContext(Dispatchers.IO) {
    val type = context.contentResolver.getType(uri)
    require(type in setOf("image/jpeg","image/png","image/webp")) { "Choose a JPG, PNG or WebP image." }
    val bytes = context.contentResolver.openInputStream(uri)?.use { input ->
        val out = ByteArrayOutputStream()
        val buf = ByteArray(8192)
        while (true) {
            val n = input.read(buf)
            if (n < 0) break
            require(out.size()+n <= 12*1024*1024) { "Choose an image under 12 MB." }
            out.write(buf,0,n)
        }
        out.toByteArray()
    } ?: error("Unable to open image.")
    val bounds=BitmapFactory.Options().apply{inJustDecodeBounds=true}
    BitmapFactory.decodeByteArray(bytes,0,bytes.size,bounds)
    require(bounds.outWidth>0&&bounds.outHeight>0&&bounds.outWidth.toLong()*bounds.outHeight<=64_000_000){"Invalid or oversized image."}
    var sample=1
    while(bounds.outWidth/sample>1600 || bounds.outHeight/sample>1600) sample*=2
    val bitmap=BitmapFactory.decodeByteArray(bytes,0,bytes.size,BitmapFactory.Options().apply{inSampleSize=sample})
        ?: error("Could not decode image.")
    try {
        val crop=minOf(bitmap.width,bitmap.height)
        val left=(bitmap.width-crop)/2; val top=(bitmap.height-crop)/2
        val source=Rect(left,top,left+crop,top+crop)
        for(side in listOf(384,320,256,192)) {
            val scaled=Bitmap.createBitmap(side,side,Bitmap.Config.ARGB_8888)
            try {
                Canvas(scaled).apply{drawColor(android.graphics.Color.rgb(24,24,24));drawBitmap(bitmap,source,Rect(0,0,side,side),Paint(Paint.FILTER_BITMAP_FLAG))}
                for(quality in listOf(90,78,65,50)) {
                    val output=ByteArrayOutputStream()
                    scaled.compress(Bitmap.CompressFormat.JPEG,quality,output)
                    if(output.size()<=32000) return@withContext "data:image/jpeg;base64,"+Base64.encodeToString(output.toByteArray(),Base64.NO_WRAP)
                }
            } finally { scaled.recycle() }
        }
        error("Could not compress the avatar.")
    } finally { bitmap.recycle() }
}
