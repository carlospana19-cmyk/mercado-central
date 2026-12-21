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

/** Native OpenCV global registration, spherical projection and blending. */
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
                "exportCapture" -> {
                    val frames = requireNotNull(call.argument<List<Map<String,Any>>>("frames"))
                    require(frames.size in 1..120)
                    val lens = requireNotNull(call.argument<List<Double>>("lens"))
                    val origin = requireNotNull(call.argument<Double>("origin"))
                    val archive = File.createTempFile("mercados-captura-", ".zip", context.cacheDir)
                    try {
                        val metadata = org.json.JSONObject()
                        metadata.put("version",29)
                        metadata.put("lens",org.json.JSONArray(lens))
                        metadata.put("origin",origin)
                        val list=org.json.JSONArray()
                        java.util.zip.ZipOutputStream(archive.outputStream().buffered()).use { zip ->
                            frames.forEachIndexed { index, frame ->
                                val file=cachedPhoto(frame["path"] as String)
                                val name="capture_%03d.jpg".format(java.util.Locale.ROOT,index+1)
                                zip.putNextEntry(java.util.zip.ZipEntry(name))
                                file.inputStream().use { it.copyTo(zip) }
                                zip.closeEntry()
                                list.put(org.json.JSONObject().put("file",name)
                                    .put("matrix",org.json.JSONArray(frame["matrix"] as List<*>)))
                            }
                            metadata.put("frames",list)
                            zip.putNextEntry(java.util.zip.ZipEntry("capture.json"))
                            zip.write(metadata.toString().toByteArray(Charsets.UTF_8))
                            zip.closeEntry()
                        }
                        result.success(archive.absolutePath)
                    } catch(e: Exception) { archive.delete(); throw e }
                }
                "compose" -> {
                    val frames = requireNotNull(call.argument<List<Map<String,Any>>>("frames"))
                    val lens = requireNotNull(call.argument<List<Double>>("lens"))
                    require(frames.size in 6..120 && lens.size == 2 && lens.all { it.isFinite() && it in .2..4.0 })
                    val session = requireNotNull(call.argument<String>("session"))
                    fun progress(value: Double, stage: String) = reportProgress(session, value, stage)
                    progress(0.0, "prepare")
                    val origin = requireNotNull(call.argument<Double>("origin"))
                    val matrix = FloatArray(frames.size * 9)
                    val normalized = ArrayList<File>()
                    try {
                        for ((index, frame) in frames.withIndex()) {
                            val file = try {
                                cachedPhoto(frame["path"] as String).also { checkPhoto(it) }
                            } catch(e: Exception) {
                                throw CaptureFailure((e as? CaptureFailure)?.code ?: "photo_decode",index)
                            }
                            val pose=(frame["matrix"] as List<*>).map { (it as Number).toFloat() }
                            if(pose.size!=9 || pose.any { !it.isFinite() }) throw CaptureFailure("photo_pose",index)
                            pose.forEachIndexed { j,v -> matrix[index*9+j]=v }
                            val photo=try { readPortrait(file,1600) } catch(e: Exception) {
                                throw CaptureFailure("photo_decode",index)
                            }
                            try {
                                val temp=File.createTempFile("sphere-cv-", ".jpg",context.cacheDir)
                                normalized.add(temp)
                                temp.outputStream().use { check(photo.compress(Bitmap.CompressFormat.JPEG,96,it)) }
                            } finally { photo.recycle() }
                            progress(.20*(index+1)/frames.size,"prepare")
                        }
                        val destination=File.createTempFile("sphere-", ".jpg", context.cacheDir)
                        output=destination
                        val memory=(context.getSystemService(Context.ACTIVITY_SERVICE) as android.app.ActivityManager).memoryClass
                        val width=if(memory>=256)4096 else 3072
                        progress(.25,"register")
                        val native=SphereCv.nativeCompose(normalized.map { it.absolutePath }.toTypedArray(),
                            matrix,lens[0],lens[1],origin,width,destination.absolutePath)
                        when(native.firstOrNull()?.toInt()) {
                            0 -> {
                                check(destination.length() in 1..5242880L)
                                progress(1.0,"complete")
                                result.success(mapOf("status" to "complete","path" to destination.absolutePath))
                            }
                            1 -> {
                                destination.delete()
                                require(native.size==5)
                                result.success(mapOf("status" to "missing","coverage" to native[1],
                                    "yaw" to native[2],"pitch" to native[3],"missingPixels" to native[4].toInt()))
                            }
                            -1 -> throw CaptureFailure("sphere_registration")
                            -3 -> throw CaptureFailure("sphere_memory")
                            else -> throw CaptureFailure("compose_processing")
                        }
                    } finally { normalized.forEach { it.delete() } }

                }
                else -> result.notImplemented()
            }
        } catch (e: CaptureFailure) {
            output?.delete()
            result.error(e.code, e.code, e.index)
        } catch (e: LinkageError) {
            output?.delete()
            result.error("sphere_engine", "OpenCV native library unavailable", null)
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

    private fun readPortrait(file: File, target: Int = 1024): Bitmap {
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeFile(file.path,bounds)
        val opts = BitmapFactory.Options().apply {
            inSampleSize = max(1, Integer.highestOneBit(max(bounds.outWidth,bounds.outHeight)/target))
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
