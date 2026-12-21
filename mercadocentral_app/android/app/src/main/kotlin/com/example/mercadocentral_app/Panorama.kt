package com.example.mercadocentral_app

import android.graphics.Bitmap
import android.graphics.Color
import android.media.MediaMetadataRetriever
import kotlin.math.*

/** Stitch a level sweep in longitude / latitude coordinates. Retain only
 * thumbnails and the current full frame while estimating the overlap. */
internal object Panorama {
    private const val sampleWidth = 128
    private const val outputWidth = 3840
    private const val overlap = 12

    private data class Shift(val dx: Int, val dy: Int, val score: Double)

    // Compare small patches midway between adjacent optical axes. Subtract
    // mean brightness so auto-exposure changes do not bias the alignment.
    private fun match(a: IntArray, b: IntArray, h: Int): Shift {
        var best = Shift(0, 0, Double.NEGATIVE_INFINITY)
        for (dx in 14..85) {
            for (dy in -10..10) {
                var sumA = 0.0
                var sumB = 0.0
                var aa = 0.0
                var bb = 0.0
                var ab = 0.0
                var n = 0
                for (y in h/4 until h*3/4 step 3) {
                    for (x in -15..15 step 3) {
                        val index = y * sampleWidth + (sampleWidth + dx)/2 + x
                        val u = a[index].toDouble()
                        val v = b[index - dx + dy * sampleWidth].toDouble()
                        sumA += u
                        sumB += v
                        aa += u*u
                        bb += v*v
                        ab += u*v
                        n++
                    }
                }
                val variance = (aa - sumA*sumA/n) * (bb - sumB*sumB/n)
                if (variance <= 1.0) continue
                val score = (ab - sumA*sumB/n) / sqrt(variance)
                if (score > best.score) best = Shift(dx, dy, score)
            }
        }
        return best
    }

    fun stitch(reader: MediaMetadataRetriever, times: List<Long>): Bitmap {
        require(times.size == 24)
        fun read(time: Long) = checkNotNull(reader.getFrameAtTime(time,
            MediaMetadataRetriever.OPTION_CLOSEST))
        var height = 0
        val samples = times.map { time ->
            val image = read(time)
            height = (sampleWidth * image.height / image.width).coerceIn(44, 384)
            val small = Bitmap.createScaledBitmap(image, sampleWidth, height, true)
            val pixels = IntArray(sampleWidth * height)
            small.getPixels(pixels, 0, sampleWidth, 0, 0, sampleWidth, height)
            small.recycle()
            image.recycle()
            for (i in pixels.indices) pixels[i] = Color.green(pixels[i])
            pixels
        }
        val matches = samples.indices.map { match(samples[it], samples[(it+1)%samples.size], height) }
        val good = matches.filter { it.score > .65 }.map { it.dx }.sorted()
        val typical = if (good.size >= 5) good[good.size/2].toDouble()
            else if (height > sampleWidth) 48.0 else 27.0
        val step = 2*PI/times.size
        val focal = typical / (2*tan(step/2))
        val reliable = matches.map { it.score > .65 && abs(it.dx - typical) < typical*.32 }
        val angles = matches.mapIndexed { i, shift ->
            if (reliable[i]) 2*atan(shift.dx/(2*focal)) else step
        }
        val offsets = matches.mapIndexed { i, shift -> if (reliable[i]) shift.dy else 0 }
        val drift = offsets.average()
        var vertical = 0.0
        val centers = offsets.map { dy ->
            val center = vertical
            vertical += dy - drift
            center
        }
        val mid = centers.average()
        val outputHeight = (atan(height*.43/focal)*outputWidth/PI).roundToInt()
        val output = Bitmap.createBitmap(outputWidth, outputHeight, Bitmap.Config.ARGB_8888)
        val scale = outputWidth / angles.sum()
        var start = 0.0
        for (i in times.indices) {
            val image = read(times[i])
            val w = image.width
            val h = image.height
            val pixels = IntArray(w*h)
            image.getPixels(pixels, 0, w, 0, 0, w, h)
            image.recycle()
            val f = focal*w/sampleWidth
            val centerY = h*.5 + (centers[i]-mid).coerceIn(-height*.05, height*.05)*h/height
            val left = (start - angles[(i+times.size-1)%times.size]*scale/2).roundToInt()
            val right = (start + angles[i]*scale/2).roundToInt()
            val column = IntArray(outputHeight)
            val previous = IntArray(outputHeight)
            for (x in left-overlap until right+overlap) {
                val longitude = (x-start)*2*PI/outputWidth
                val sx = (w*.5 + f*tan(longitude)).roundToInt().coerceIn(0,w-1)
                val factor = f/cos(longitude)
                val dest = (x + outputWidth + outputWidth/2) % outputWidth
                val blend = when {
                    i > 0 && x < left+overlap -> (x-left+overlap)/(2.0*overlap)
                    i == times.lastIndex && x >= right-overlap -> (right+overlap-x)/(2.0*overlap)
                    else -> 1.0
                }
                if (blend < 1) output.getPixels(previous,0,1,dest,0,1,outputHeight)
                for (y in column.indices) {
                    val latitude = (y-outputHeight*.5)*2*PI/outputWidth
                    val sy = (centerY + factor*tan(latitude)).roundToInt().coerceIn(0,h-1)
                    val color = pixels[sy*w+sx]
                    column[y] = if (blend == 1.0) color else mix(previous[y], color, blend)
                }
                output.setPixels(column,0,1,dest,0,1,outputHeight)
            }
            start += angles[i]*scale
        }
        return output
    }

    private fun mix(a: Int, b: Int, t: Double): Int {
        fun channel(x: Int, y: Int) = (x+(y-x)*t).roundToInt()
        return Color.rgb(channel(Color.red(a),Color.red(b)),
            channel(Color.green(a),Color.green(b)), channel(Color.blue(a),Color.blue(b)))
    }
}
