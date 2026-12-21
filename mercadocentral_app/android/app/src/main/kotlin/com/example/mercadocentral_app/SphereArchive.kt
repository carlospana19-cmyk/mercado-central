package com.example.mercadocentral_app

import java.io.ByteArrayOutputStream
import java.io.File
import java.io.OutputStream
import java.util.zip.ZipFile
import java.util.Locale
import kotlin.math.abs
import org.json.JSONObject

/** Accept the original V29 archive, never using archive-provided output paths. */
internal object SphereArchive {
    private const val MIB = 1024L * 1024
    fun restore(file: File, cache: File, validate: (File) -> Unit): Map<String, Any> {
        val temporary = mutableListOf<File>()
        var accepted = false
        try {
            require(file.isFile && file.length() in 1..320*MIB)
            ZipFile(file).use { zip ->
                require(zip.size() in 7..121)
                var total = 0L
                fun copy(name: String, limit: Long, out: OutputStream) {
                    val entry = requireNotNull(zip.getEntry(name))
                    require(!entry.isDirectory && entry.size in 1..limit)
                    var written = 0L
                    zip.getInputStream(entry).use { input ->
                        val buffer = ByteArray(32768)
                        while (true) {
                            val read = input.read(buffer)
                            if (read < 0) break
                            written += read
                            total += read
                            require(written <= entry.size && total <= 320*MIB)
                            out.write(buffer, 0, read)
                        }
                    }
                    require(written == entry.size)
                }
                val json = ByteArrayOutputStream()
                copy("capture.json", 256*1024L, json)
                val meta = JSONObject(json.toString("UTF-8"))
                require(meta.getInt("version") == 29)
                val origin = meta.getDouble("origin")
                require(origin.isFinite() && abs(origin) <= 3.15)
                val optics = meta.getJSONArray("lens")
                require(optics.length() == 2)
                val lens = List(2) { optics.getDouble(it) }
                require(lens.all { it.isFinite() && it in .2..4.0 })
                val list = meta.getJSONArray("frames")
                require(list.length() in 6..120 && zip.size() == list.length()+1)
                val frames = List(list.length()) { index ->
                    val info = list.getJSONObject(index)
                    val name = "capture_%03d.jpg".format(Locale.ROOT, index+1)
                    require(info.getString("file") == name)
                    val m = info.getJSONArray("matrix")
                    require(m.length() == 9)
                    val pose = List(9) { m.getDouble(it) }
                    require(pose.all { it.isFinite() && abs(it) <= 1.001 })
                    for (i in 0..2) for (j in i..2) {
                        val dot = (0..2).sumOf { k -> pose[3*k+i] * pose[3*k+j] }
                        require(abs(dot - (if (i==j) 1.0 else 0.0)) < .005)
                    }
                    val det = pose[0]*(pose[4]*pose[8]-pose[5]*pose[7]) -
                        pose[1]*(pose[3]*pose[8]-pose[5]*pose[6]) +
                        pose[2]*(pose[3]*pose[7]-pose[4]*pose[6])
                    require(det > .99)
                    val photo = File.createTempFile("sphere-import-", ".jpg", cache)
                    temporary.add(photo)
                    photo.outputStream().buffered().use { copy(name,16*MIB,it) }
                    validate(photo)
                    mapOf("path" to photo.absolutePath, "matrix" to pose)
                }
                accepted = true
                return mapOf("frames" to frames, "lens" to lens, "origin" to origin,
                    "closure" to meta.optBoolean("closure",false))
            }
        } finally {
            if (!accepted) temporary.forEach { it.delete() }
        }
    }
}
