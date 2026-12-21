package com.example.mercadocentral_app

import android.graphics.Bitmap
import android.media.MediaMetadataRetriever
import io.flutter.plugin.common.MethodCall
import io.flutter.plugin.common.MethodChannel
import java.io.File

/** Decode one bitmap at a time off the UI thread. Only JPEGs leave the editor. */
internal class SpinFrames(private val cacheDir: File) : MethodChannel.MethodCallHandler {
    override fun onMethodCall(call: MethodCall, result: MethodChannel.Result) {
        if (call.method != "extract") {
            result.notImplemented()
            return
        }
        val files = mutableListOf<File>()
        try {
            val clip = File(requireNotNull(call.argument<String>("path"))).canonicalFile
            require(clip.parentFile == cacheDir.canonicalFile && clip.isFile && clip.extension == "mp4")
            val positions = requireNotNull(call.argument<List<Double>>("positions"))
            require(positions.size in 2..24 && positions.all { it >= 0 && it < 1 })
            val reader = MediaMetadataRetriever()
            try {
                reader.setDataSource(clip.path)
                val ms = reader.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)
                    ?.toLongOrNull() ?: 0L
                require(ms >= 900)
                val times = positions.map { (it * ms * 1000).toLong() }
                fun save(frame: Bitmap) {
                    try {
                        val file = File.createTempFile("spin-", ".jpg", cacheDir)
                        files.add(file)
                        file.outputStream().buffered().use {
                            check(frame.compress(Bitmap.CompressFormat.JPEG, 90, it))
                        }
                        check(file.length() in 1L..5242880L)
                    } finally {
                        frame.recycle()
                    }
                }
                if (call.argument<Boolean>("panorama") == true) {
                    save(Panorama.stitch(reader, times))
                } else {
                    for (time in times) {
                        save(checkNotNull(reader.getFrameAtTime(
                            time, MediaMetadataRetriever.OPTION_CLOSEST)))
                    }
                }
            } finally {
                reader.release()
            }
            result.success(files.map { it.absolutePath })
        } catch (_: Exception) {
            files.forEach { it.delete() }
            result.error("spin_decode", "Could not prepare the spin.", null)
        }
    }
}
