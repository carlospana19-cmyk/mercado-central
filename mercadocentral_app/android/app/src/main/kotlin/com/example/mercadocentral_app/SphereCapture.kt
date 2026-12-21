package com.example.mercadocentral_app

import android.content.Context
import android.hardware.camera2.CameraCharacteristics
import android.hardware.camera2.CameraManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Matrix
import android.media.ExifInterface
import io.flutter.plugin.common.MethodCall
import io.flutter.plugin.common.MethodChannel
import java.io.File
import kotlin.math.*

/** Sensor-prior visual registration with selective seam blending.
 * Coverage remains based on real projected photographs. */
internal class SphereCapture(
    private val context: Context,
    private val reportProgress: (String, Double, String) -> Unit = { _, _, _ -> }
) : MethodChannel.MethodCallHandler {
    private class CaptureFailure(val code: String, val index: Int? = null) : Exception(code)
    private fun cachedPhoto(path: String): File {
        val file = File(path).canonicalFile
        if (!file.path.startsWith(context.cacheDir.canonicalPath + File.separator) || !file.isFile)
            throw CaptureFailure("photo_unavailable")
        return file
    }
    private fun checkPhoto(file: File) {
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeFile(file.path,bounds)
        if (bounds.outWidth <= 0 || bounds.outHeight <= 0) throw CaptureFailure("photo_decode")
        val orientation = ExifInterface(file.path).getAttributeInt(ExifInterface.TAG_ORIENTATION, 1)
        val portrait = when (orientation) {
            0, 1, 3 -> bounds.outHeight >= bounds.outWidth
            6, 8 -> bounds.outWidth >= bounds.outHeight
            else -> throw CaptureFailure("photo_orientation")
        }
        if (!portrait) throw CaptureFailure("photo_orientation")
    }
    override fun onMethodCall(call: MethodCall, result: MethodChannel.Result) {
        var output: File? = null
        try {
            when (call.method) {
                "lens" -> {
                    val camera = context.getSystemService(Context.CAMERA_SERVICE) as CameraManager
                    val info = camera.getCameraCharacteristics(requireNotNull(call.argument<String>("id")))
                    require(info.get(CameraCharacteristics.LENS_FACING) == CameraCharacteristics.LENS_FACING_BACK)
                    val size = requireNotNull(info.get(CameraCharacteristics.SENSOR_INFO_PHYSICAL_SIZE))
                    val focal = requireNotNull(info.get(CameraCharacteristics.LENS_INFO_AVAILABLE_FOCAL_LENGTHS)).first()
                    // Portrait image: long sensor edge runs vertically.
                    result.success(listOf(min(size.width,size.height)/focal.toDouble(),
                        max(size.width,size.height)/focal.toDouble()))
                }
                "inspectPhoto" -> {
                    checkPhoto(cachedPhoto(requireNotNull(call.argument<String>("path"))))
                    result.success(true)
                }
                "verifyClosure" -> {
                    fun load(key: String): IntArray {
                        val file = try {
                            cachedPhoto(requireNotNull(call.argument<String>(key))).also { checkPhoto(it) }
                        } catch (e: Exception) {
                            throw CaptureFailure(if (key == "first") "closure_first_invalid" else "closure_last_invalid")
                        }
                        val full = try { readPortrait(file) } catch (e: Exception) {
                            throw CaptureFailure(if (key == "first") "closure_first_invalid" else "closure_last_invalid")
                        }
                        val scaled = Bitmap.createScaledBitmap(full, 64, 64, true)
                        try {
                            val arr = IntArray(4096)
                            scaled.getPixels(arr,0,64,0,0,64,64)
                            return arr.map { (it shr 16 and 255)*3 + (it shr 8 and 255)*6 + (it and 255) }.toIntArray()
                        } finally {
                            if (scaled !== full) scaled.recycle()
                            full.recycle()
                        }
                    }
                    val a = load("first")
                    val b = load("last")
                    var best = -1.0
                    for (dx in -6..6) for (dy in -6..6) {
                        var sa=0.0; var sb=0.0; var aa=0.0; var bb=0.0; var ab=0.0; var n=0
                        for (y in 16..47) for (x in 16..47) {
                            val u=a[y*64+x].toDouble(); val v=b[(y+dy)*64+x+dx].toDouble()
                            sa+=u; sb+=v; aa+=u*u; bb+=v*v; ab+=u*v; n++
                        }
                        val va=aa-sa*sa/n; val vb=bb-sb*sb/n
                        if (va/n>100 && vb/n>100) best=max(best,(ab-sa*sb/n)/sqrt(va*vb))
                    }
                    result.success(best >= .70)
                }
                "compose" -> {
                    val frames = requireNotNull(call.argument<List<Map<String,Any>>>("frames"))
                    val lens = requireNotNull(call.argument<List<Double>>("lens"))
                    require(frames.size in 6..120 && lens.size == 2 && lens.all { it.isFinite() && it in .2..4.0 })
                    val session = requireNotNull(call.argument<String>("session"))
                    fun progress(value: Double, stage: String) = reportProgress(session, value, stage)
                    progress(0.0, "prepare")
                    val w = 2048; val h = 1024; val count = w*h
                    val raysX = FloatArray(count); val raysY = FloatArray(count); val raysZ = FloatArray(count)
                    val scores = FloatArray(count)
                    val totals = FloatArray(count)
                    val pixels = IntArray(count)
                    val origin = requireNotNull(call.argument<Double>("origin"))
                    // Precompute the trigonometry once per column/row, rather
                    // than repeating the same sin/cos operations for every pixel.
                    val sinYaw = FloatArray(w) { x -> sin(origin + 2*PI*((x+.5)/w-.5)).toFloat() }
                    val cosYaw = FloatArray(w) { x -> cos(origin + 2*PI*((x+.5)/w-.5)).toFloat() }
                    for (y in 0 until h) {
                        val pitch = PI/2 - PI*(y+.5)/h
                        val cp = cos(pitch).toFloat()
                        val sp = sin(pitch).toFloat()
                        for (x in 0 until w) {
                            val i = y*w+x
                            raysX[i] = sinYaw[x]*cp
                            raysY[i] = cosYaw[x]*cp
                            raysZ[i] = sp
                        }
                    }
                    for ((index, frame) in frames.withIndex()) {
                        val file = try {
                            cachedPhoto(frame["path"] as String).also { checkPhoto(it) }
                        } catch (e: Exception) {
                            throw CaptureFailure((e as? CaptureFailure)?.code ?: "photo_decode", index)
                        }
                        val sensorMatrix = (frame["matrix"] as List<*>).map { (it as Number).toFloat() }.toFloatArray()
                        if (sensorMatrix.size != 9 || sensorMatrix.any { !it.isFinite() }) throw CaptureFailure("photo_pose", index)
                        val photo = try { readPortrait(file) } catch(e: Exception) {
                            throw CaptureFailure("photo_decode", index)
                        }
                        try {
                            val pw = photo.width; val ph = photo.height
                            if (ph < pw) throw CaptureFailure("photo_orientation", index)
                            val source = IntArray(pw*ph)
                            photo.getPixels(source,0,pw,0,0,pw,ph)
                            val fx = max(pw/lens[0], ph/lens[1]).toFloat()
                            val registration = SphereStitch.register(sensorMatrix,source,pw,ph,fx,
                                pixels,scores,w,h,raysX,raysY,raysZ)
                            val matrix = registration.matrix
                            for (i in 0 until count) {
                                val x = raysX[i]; val y = raysY[i]; val z = raysZ[i]
                                val forward = -(matrix[2]*x + matrix[5]*y + matrix[8]*z)
                                if (forward <= 0f) continue
                                val sx = pw*.5f + fx*(matrix[0]*x + matrix[3]*y + matrix[6]*z)/forward
                                val sy = ph*.5f - fx*(matrix[1]*x + matrix[4]*y + matrix[7]*z)/forward
                                if (sx < 2 || sy < 2 || sx >= pw-2 || sy >= ph-2) continue
                                val weight = SphereStitch.weight(sx,sy,pw,ph,forward)
                                val sampled = SphereStitch.sample(source,pw,sx,sy)
                                val color = SphereStitch.adjustExposure(sampled,registration.exposureOffset)
                                SphereStitch.merge(i,color,weight,pixels,scores,totals)
                            }
                        } finally { photo.recycle() }
                        progress(.05 + .85 * (index+1) / frames.size, "project")
                    }
                    progress(.92, "coverage")
                    val gap = missingRegion(scores, w, h, origin)
                    if (gap != null) {
                        result.success(mapOf("status" to "missing", "missingPixels" to gap.count,
                            "coverage" to 1.0-gap.count.toDouble()/count,
                            "yaw" to gap.yaw, "pitch" to gap.pitch))
                        return
                    }
                    progress(.96, "export")
                    val bitmap = Bitmap.createBitmap(pixels,w,h,Bitmap.Config.ARGB_8888)
                    try {
                        output = File.createTempFile("sphere-", ".jpg", context.cacheDir)
                        output.outputStream().use { check(bitmap.compress(Bitmap.CompressFormat.JPEG, 90,it)) }
                        check(output.length() in 1..5242880L)
                        progress(1.0, "complete")
                        result.success(mapOf("status" to "complete", "path" to output.absolutePath))
                    } finally { bitmap.recycle() }
                }
                else -> result.notImplemented()
            }
        } catch (e: CaptureFailure) {
            output?.delete()
            result.error(e.code, e.code, e.index)
        } catch (e: OutOfMemoryError) {
            output?.delete()
            result.error("sphere_memory", "Not enough memory to compose the panorama", null)
        } catch (e: Exception) {
            output?.delete()
            val code = when (call.method) {
                "verifyClosure" -> "closure_processing"
                "compose" -> "compose_processing"
                "inspectPhoto" -> "photo_decode"
                else -> "sphere_capture"
            }
            result.error(code, code, null)
        }
    }

    private fun readPortrait(file: File): Bitmap {
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeFile(file.path,bounds)
        val opts = BitmapFactory.Options().apply {
            inSampleSize = max(1, Integer.highestOneBit(max(bounds.outWidth,bounds.outHeight)/1024))
        }
        val raw = BitmapFactory.decodeFile(file.path,opts) ?: throw CaptureFailure("photo_decode")
        val orientation = ExifInterface(file.path).getAttributeInt(ExifInterface.TAG_ORIENTATION, 1)
        val angle = when (orientation) { 0, 1 -> 0f; 3 -> 180f; 6 -> 90f; 8 -> 270f; else -> { raw.recycle(); error("Unsupported photo orientation") } }
        if (angle == 0f) return raw
        val corrected = Bitmap.createBitmap(raw,0,0,raw.width,raw.height,Matrix().apply { postRotate(angle) },true)
        if (corrected !== raw) raw.recycle()
        return corrected
    }
}
