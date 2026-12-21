package com.example.mercadocentral_app

import kotlin.math.PI
import kotlin.math.floor

fun main() {
    val w = 240
    val h = 120
    val origin = .7
    val scores = FloatArray(w*h) { 1f }
    fun checkRegion(expected: Int) {
        val gap = checkNotNull(missingRegion(scores,w,h,origin))
        check(gap.count == expected)
        val x = floor(((gap.yaw-origin)/(2*PI)+.5)*w).toInt()
        val y = floor((PI/2-gap.pitch)/PI*h).toInt()
        check(x in 0 until w && y in 0 until h)
        check(scores[y*w+x] == 0f)
    }
    check(missingRegion(scores,w,h,origin) == null)
    scores[0] = 0f
    checkRegion(1)
    scores[0] = 1f
    for (x in 0..11) scores[(h-1)*w+x] = 0f
    checkRegion(12)
    for (x in 0..11) scores[(h-1)*w+x] = 1f
    // Seam-separated gaps and irregular shape. The returned coordinate is
    // always an actually uncovered pixel, even if the centroid was covered.
    scores[60*w] = 0f
    scores[60*w+w-1] = 0f
    for (x in 31..37) {
        scores[41*w+x] = 0f
        scores[47*w+x] = 0f
    }
    for (y in 42..46) {
        scores[y*w+31] = 0f
        scores[y*w+37] = 0f
    }
    checkRegion(26)
    scores.fill(1f)
    check(missingRegion(scores,w,h,origin) == null)
    println("5 native coverage checks passed")
}
