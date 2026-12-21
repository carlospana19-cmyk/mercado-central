package com.example.mercadocentral_app

import kotlin.math.PI

/** Exact output-pixel coverage, independent of the capture count. */
internal data class MissingRegion(val count: Int, val yaw: Double, val pitch: Double)

internal fun missingRegion(scores: FloatArray, width: Int, height: Int, origin: Double): MissingRegion? {
    require(scores.size == width * height && width > 0 && height > 0)
    val columns = 24
    val rows = 12
    val counts = IntArray(columns * rows)
    val sumX = LongArray(counts.size)
    val sumY = LongArray(counts.size)
    fun bin(x: Int, y: Int) = (y * rows / height) * columns + x * columns / width
    var missing = 0
    for (y in 0 until height) for (x in 0 until width) {
        if (scores[y * width + x] > 0f) continue
        missing++
        val b = bin(x,y)
        counts[b]++
        sumX[b] += x.toLong()
        sumY[b] += y.toLong()
    }
    if (missing == 0) return null
    val best = counts.indices.maxByOrNull { counts[it] }!!
    val cx = sumX[best].toDouble() / counts[best]
    val cy = sumY[best].toDouble() / counts[best]
    // Choose a truly uncovered pixel, not the center of a bounding box
    // which might already be covered (e.g. a ring-shaped or irregular gap).
    var closest = Double.POSITIVE_INFINITY
    var selectedX = 0
    var selectedY = 0
    for (y in 0 until height) for (x in 0 until width) {
        if (bin(x,y) != best || scores[y * width + x] > 0f) continue
        val distance = (x-cx)*(x-cx) + (y-cy)*(y-cy)
        if (distance < closest) {
            closest = distance
            selectedX = x
            selectedY = y
        }
    }
    return MissingRegion(missing,
        origin + 2*PI*((selectedX+.5)/width-.5),
        PI/2 - PI*(selectedY+.5)/height)
}
