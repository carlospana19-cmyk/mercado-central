package com.example.mercadocentral_app

import android.graphics.Bitmap
import android.graphics.Matrix
import android.media.MediaMetadataRetriever
import java.io.File
import kotlin.math.*

/** Extracts only the best image per stable, sensor-tagged video window.
 * The source MP4 is never deleted here. All failed outputs are removed. */
internal object SphereVideo {
    fun extract(cacheDir: File, clipPath: String, elapsedMs: Long,
                groups: List<List<Map<String, Any>>>, sensor: List<Double>): Map<String, Any> {
        val clip = File(clipPath).canonicalFile
        require(clip.path.startsWith(cacheDir.canonicalPath + File.separator) && clip.isFile &&
            clip.extension.equals("mp4", true) && clip.length() in 1L..500_000_000L)
        require(groups.size in 1..121 && elapsedMs in 900L..242000L &&
            sensor.size == 2 && sensor.all { it.isFinite() && it in .2..4.0 })
        val files = mutableListOf<File>()
        val reader = MediaMetadataRetriever()
        try {
            reader.setDataSource(clip.path)
            fun meta(key: Int) = requireNotNull(reader.extractMetadata(key)).toLong()
            val duration = meta(MediaMetadataRetriever.METADATA_KEY_DURATION)
            val w = meta(MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH)
            val h = meta(MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT)
            val rotation = reader.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_ROTATION)?.toIntOrNull() ?: 0
            require(w in 240L..4096L && h in 240L..4096L && rotation in listOf(0,90,180,270))
            require(duration in 900L..245000L && abs(duration-elapsedMs) <= 1200)
            val portraitW = if (rotation == 90 || rotation == 270) h else w
            val portraitH = if (rotation == 90 || rotation == 270) w else h
            require(portraitH >= portraitW)
            val aspect = portraitW.toDouble()/portraitH
            val lens = if (aspect < sensor[0]/sensor[1])
                listOf(sensor[1]*aspect,sensor[1]) else listOf(sensor[0],sensor[0]/aspect)
            // start/stop acknowledgements bracket the encoded time approximately.
            // Stable windows deliberately allow timing uncertainty; no
            // unsupported time drift is silently mapped onto the sphere.
            val offset = (duration-elapsedMs)/2
            var last = -1L
            val frames = ArrayList<Map<String,Any>>()
            for (group in groups) {
                require(group.size in 1..2)
                var best: Bitmap? = null
                var bestMatrix: List<Double>? = null
                var bestScore = -1.0
                try {
                    for (row in group) {
                        val t = (row["ms"] as Number).toLong()
                        require(t > last && t in 300L until elapsedMs)
                        last=t
                        val matrix = (row["matrix"] as List<*>).map { (it as Number).toDouble() }
                        require(matrix.size == 9 && matrix.all { it.isFinite() && it in -1.01..1.01 })
                        val at = t+offset
                        require(at in 0L until duration)
                        val raw = requireNotNull(reader.getFrameAtTime(at*1000, MediaMetadataRetriever.OPTION_CLOSEST))
                        var frame = raw
                        try {
                            if (raw.width > raw.height && rotation in listOf(90,270)) {
                                frame=Bitmap.createBitmap(raw,0,0,raw.width,raw.height,Matrix().apply { postRotate(rotation.toFloat()) },true)
                            }
                            require(frame.height >= frame.width)
                            val scale=min(1.0,1600.0/max(frame.width,frame.height))
                            val sized=if(scale < 1.0) Bitmap.createScaledBitmap(frame,(frame.width*scale).roundToInt(),(frame.height*scale).roundToInt(),true) else frame
                            try {
                                val score=sharpness(sized)
                                if (score > bestScore) {
                                    val copy=requireNotNull(sized.copy(Bitmap.Config.ARGB_8888,false))
                                    best?.recycle();best=copy;bestMatrix=matrix;bestScore=score
                                }
                            } finally {if(sized !== frame) sized.recycle()}
                        } finally {if(frame !== raw) frame.recycle();raw.recycle()}
                    }
                    val chosen=requireNotNull(best)
                    val out=File.createTempFile("sphere-video-", ".jpg",cacheDir)
                    files.add(out)
                    out.outputStream().buffered().use { check(chosen.compress(Bitmap.CompressFormat.JPEG,95,it)) }
                    require(out.length() in 1L..5242880L)
                    frames.add(mapOf("path" to out.absolutePath,"matrix" to requireNotNull(bestMatrix)))
                } finally {best?.recycle()}
            }
            return mapOf("frames" to frames,"lens" to lens,"duration" to duration)
        } catch(e: Throwable) {
            files.forEach { it.delete() };throw e
        } finally {reader.release()}
    }

    private fun sharpness(bitmap: Bitmap): Double {
        // Downsample luminance for a Laplacian variance quality score.
        val sample=Bitmap.createScaledBitmap(bitmap,96,128,true)
        try {
            val p=IntArray(96*128);sample.getPixels(p,0,96,0,0,96,128)
            val gray=p.map { ((it shr 16 and 255)*3+(it shr 8 and 255)*6+(it and 255))/10.0 }
            var sum=0.0;var squares=0.0;var n=0
            for(y in 1..126) for(x in 1..94) {
                val i=y*96+x
                val v=4*gray[i]-gray[i-1]-gray[i+1]-gray[i-96]-gray[i+96]
                sum+=v;squares+=v*v;n++
            }
            return squares/n-(sum/n).pow(2)
        } finally {if(sample !== bitmap)sample.recycle()}
    }
}
