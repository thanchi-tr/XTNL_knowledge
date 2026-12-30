package com.xtnl.app.ui.places

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.ColorSpace
import android.graphics.ImageDecoder
import android.graphics.Matrix
import android.media.ExifInterface
import android.net.Uri
import android.os.Build
import android.util.LruCache
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.core.content.FileProvider
import com.xtnl.app.data.Outcome
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Semaphore
import kotlinx.coroutines.sync.withPermit
import kotlinx.coroutines.withContext
import java.io.ByteArrayOutputStream
import java.io.File
import java.util.UUID
import kotlin.math.max
import kotlin.math.roundToInt

/**
 * A photo made ready to send, on the web's own limits (src/lib/places.ts): upright, at most 1600 px and 1.5 MB, and a
 * thumbnail of at most 480 px. Drawing it again leaves everything else in the file behind, where it was taken included.
 */
object PhotoPrep {
    private const val FULL_EDGE = 1600
    private const val THUMB_EDGE = 480
    private const val FULL_MAX = 1_572_864
    private const val THUMB_MAX = 262_144

    /** Writes `<key>.jpg` and `<key>-t.jpg` into [dir]; false when the photo can't be read. */
    suspend fun prepare(context: Context, from: Uri, dir: File, key: String): Boolean = withContext(Dispatchers.Default) {
        try {
            val full = decode(context, from) ?: return@withContext false
            val thumb = scaled(full, THUMB_EDGE)
            dir.mkdirs()
            full(dir, key).writeBytes(jpeg(full, 82, FULL_MAX))
            thumb(dir, key).writeBytes(jpeg(thumb, 75, THUMB_MAX))
            true
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            false
        } catch (e: OutOfMemoryError) {
            false
        }
    }

    fun full(dir: File, key: String) = File(dir, "$key.jpg")
    fun thumb(dir: File, key: String) = File(dir, "$key-t.jpg")

    private fun decode(context: Context, from: Uri): Bitmap? {
        if (Build.VERSION.SDK_INT >= 28) {
            val b = ImageDecoder.decodeBitmap(ImageDecoder.createSource(context.contentResolver, from)) { decoder, info, _ ->
                val k = FULL_EDGE.toFloat() / max(info.size.width, info.size.height)
                if (k < 1f) decoder.setTargetSize((info.size.width * k).roundToInt().coerceAtLeast(1), (info.size.height * k).roundToInt().coerceAtLeast(1))
                decoder.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
                decoder.setTargetColorSpace(ColorSpace.get(ColorSpace.Named.SRGB))
            }
            // The HDR layer would be written as a second picture after the first; the server keeps only the first.
            if (Build.VERSION.SDK_INT >= 34) b.gainmap = null
            return b
        }
        // Android 8: the decoder leaves a photo as the sensor lay, so it is turned by hand.
        val bytes = context.contentResolver.openInputStream(from)?.use { it.readBytes() } ?: return null
        val size = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeByteArray(bytes, 0, bytes.size, size)
        val rough = BitmapFactory.Options().apply { while (max(size.outWidth, size.outHeight) / (inSampleSize.coerceAtLeast(1) * 2) >= FULL_EDGE) inSampleSize = inSampleSize.coerceAtLeast(1) * 2 }
        val raw = scaled(BitmapFactory.decodeByteArray(bytes, 0, bytes.size, rough) ?: return null, FULL_EDGE)
        val turn = when (runCatching { ExifInterface(bytes.inputStream()).getAttributeInt(ExifInterface.TAG_ORIENTATION, 1) }.getOrDefault(1)) {
            ExifInterface.ORIENTATION_ROTATE_90 -> 90f
            ExifInterface.ORIENTATION_ROTATE_180 -> 180f
            ExifInterface.ORIENTATION_ROTATE_270 -> 270f
            else -> return raw
        }
        return Bitmap.createBitmap(raw, 0, 0, raw.width, raw.height, Matrix().apply { postRotate(turn) }, true)
    }

    private fun scaled(b: Bitmap, edge: Int): Bitmap {
        val k = edge.toFloat() / max(b.width, b.height)
        return if (k >= 1f) b else Bitmap.createScaledBitmap(b, (b.width * k).roundToInt().coerceAtLeast(1), (b.height * k).roundToInt().coerceAtLeast(1), true)
    }

    private fun jpeg(b: Bitmap, quality: Int, max: Int): ByteArray {
        var q = quality
        while (true) {
            val out = ByteArrayOutputStream()
            b.compress(Bitmap.CompressFormat.JPEG, q, out)
            if (out.size() <= max || q <= 30) return out.toByteArray()
            q -= 12
        }
    }

    /** Where the camera app writes the photo it takes. */
    fun cameraFile(context: Context): Pair<File, Uri> {
        val file = File(File(context.cacheDir, "camera").apply { mkdirs() }, "${UUID.randomUUID()}.jpg")
        return file to FileProvider.getUriForFile(context, "${context.packageName}.photos", file)
    }
}

/** The visits' photos, read once: kept in memory while they are on screen, and in the cache folder (an id's bytes never change). */
class PlacePhotos(private val dir: File, private val fetch: suspend (String) -> Outcome<ByteArray>) {
    private val memory = object : LruCache<String, ImageBitmap>(48 * 1024) {
        override fun sizeOf(key: String, value: ImageBitmap) = (value.width * value.height * 4 / 1024).coerceAtLeast(1)
    }
    private val gate = Semaphore(4)

    fun ready(id: String): ImageBitmap? = memory.get(id)

    /** Steps on each good read of the visits: a photo that couldn't be had is tried again. */
    var round by mutableIntStateOf(0)

    /** Null when it can't be had now. */
    suspend fun load(id: String): ImageBitmap? = memory.get(id) ?: gate.withPermit {
        withContext(Dispatchers.IO) {
            val file = File(dir, id.filter { it.isLetterOrDigit() || it == '-' || it == '_' })
            val kept = runCatching { file.takeIf { it.exists() }?.readBytes() }.getOrNull()
            val bytes = kept ?: (fetch(id) as? Outcome.Ok)?.value ?: return@withContext null
            val image = runCatching { BitmapFactory.decodeByteArray(bytes, 0, bytes.size) }.getOrNull()?.asImageBitmap()
            if (image == null) {
                file.delete()
                return@withContext null
            }
            if (kept == null) runCatching {
                dir.mkdirs()
                file.writeBytes(bytes)
                trim()
            }
            memory.put(id, image)
            image
        }
    }

    /** At most 120 MB on the phone: the longest kept go first. */
    private fun trim() {
        val files = dir.listFiles().orEmpty().sortedBy { it.lastModified() }
        var over = files.sumOf { it.length() } - 120L * 1024 * 1024
        for (f in files) {
            if (over <= 0) return
            over -= f.length()
            f.delete()
        }
    }

    suspend fun file(f: File): ImageBitmap? = memory.get(f.name) ?: withContext(Dispatchers.IO) {
        runCatching { BitmapFactory.decodeFile(f.path) }.getOrNull()?.asImageBitmap()?.also { memory.put(f.name, it) }
    }
}
