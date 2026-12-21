package com.example.mercadocentral_app

import java.io.File
import java.nio.file.Files
import java.util.Locale
import java.util.zip.ZipEntry
import java.util.zip.ZipOutputStream

fun main() {
    val dir = Files.createTempDirectory("mc-archive-test").toFile()
    val archive = File(dir, "capture.zip")
    fun zip(count: Int, badPose: Boolean = false, unexpected: Boolean = false) {
        ZipOutputStream(archive.outputStream()).use { out ->
            fun entry(name: String, text: String) {
                out.putNextEntry(ZipEntry(name))
                out.write(text.toByteArray())
                out.closeEntry()
            }
            val rows=(1..count).map { i ->
                val name="capture_%03d.jpg".format(Locale.ROOT, i)
                entry(name, "JPEG-$i")
                val z=if (badPose && i==count) 9 else 0
                """{"file":"$name","matrix":[1,0,0,0,0,-1,0,1,$z]}"""
            }
            entry("capture.json","""{"version":29,"lens":[1.12,1.49],"origin":0.43,"frames":[${rows.joinToString(",")}]}""")
            if (unexpected) entry("other.txt","extra")
        }
    }
    try {
        zip(46)
        var checked=0
        val result=SphereArchive.restore(archive,dir){ file ->
            checked++
            check(file.readText()=="JPEG-$checked")
        }
        check(checked==46 && (result["frames"] as List<*>).size==46 && result["closure"]==false)
        dir.listFiles()!!.filter { it.name.startsWith("sphere-import-") }.forEach { it.delete() }
        for (case in 0..3) {
            zip(if(case==0) 4 else 46,case==1,case==2)
            val failure=runCatching { SphereArchive.restore(archive,dir) { if(case==3) error("bad photo") } }
            check(failure.isFailure && dir.listFiles()!!.size==1)
        }
        println("V29 archive: 46 originals restored in order, 4 invalid cases rejected with cleanup.")
    } finally { dir.deleteRecursively() }
}
