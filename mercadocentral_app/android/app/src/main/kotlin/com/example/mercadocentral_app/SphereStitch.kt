package com.example.mercadocentral_app

import kotlin.math.*

/** Bounded, sensor-prior visual registration and selective seam feathering.
 * No extrapolation: only pixels inside an actual camera frame can contribute.
 * Rotation-only registration cannot remove parallax from moving the camera. */
internal object SphereStitch {
    internal data class Registration(
        val matrix: FloatArray,
        val correlation: Double,
        val samples: Int,
        val corrected: Boolean,
        val exposureOffset: Float
    )

    private data class Sample(val x: Float, val y: Float, val z: Float, val grey: Float)
    private data class Match(val quality: Double, val offset: Float, val count: Int)
    private data class Candidate(val yaw: Double, val pitch: Double, val roll: Double, val match: Match)

    /** Rotate the three camera basis columns around the camera's local axes. */
    fun rotatePose(matrix: FloatArray, yaw: Double, pitch: Double, roll: Double): FloatArray {
        val a = matrix.copyOf()
        fun rotateColumns(i: Int, j: Int, angle: Double) {
            val c = cos(angle * PI / 180).toFloat()
            val s = sin(angle * PI / 180).toFloat()
            for (row in 0..2) {
                val p = row * 3 + i; val q = row * 3 + j
                val u = a[p]; val v = a[q]
                a[p] = c*u+s*v; a[q] = -s*u+c*v
            }
        }
        rotateColumns(0, 2, yaw)
        rotateColumns(1, 2, pitch)
        rotateColumns(0, 1, roll)
        return a
    }

    private fun grey(p: Int): Float =
        (.299f * (p shr 16 and 255) + .587f * (p shr 8 and 255) + .114f * (p and 255))

    /** Bilinear interpolation keeps sensor reprojection from adding jagged seams. */
    fun sample(source: IntArray, width: Int, sx: Float, sy: Float): Int {
        val x = sx.toInt(); val y = sy.toInt()
        val a = source[y * width + x]; val b = source[y * width + x + 1]
        val c = source[(y+1) * width + x]; val d = source[(y+1) * width + x+1]
        val u = sx-x; val v = sy-y
        fun channel(shift: Int): Int {
            val top = (a shr shift and 255)*(1-u)+(b shr shift and 255)*u
            val bottom = (c shr shift and 255)*(1-u)+(d shr shift and 255)*u
            return (top*(1-v)+bottom*v+.5f).toInt().coerceIn(0,255)
        }
        return (255 shl 24) or (channel(16) shl 16) or (channel(8) shl 8) or channel(0)
    }

    /** Derive a small rotation correction only from real, textured overlap
     * with the already projected photos. Weak/ambiguous matches keep the
     * original sensor pose rather than blindly moving a photo. */
    fun register(
        initial: FloatArray, source: IntArray, pw: Int, ph: Int, focal: Float,
        reference: IntArray, scores: FloatArray, width: Int, height: Int,
        raysX: FloatArray, raysY: FloatArray, raysZ: FloatArray
    ): Registration {
        val samples = ArrayList<Sample>()
        val stride = max(4, width / 160)
        val delta = max(1, width / 512)
        for (y in delta until height-delta step stride) for (x in 0 until width step stride) {
            val i = y*width+x
            if (scores[i] <= 0f) continue
            val left = y*width+(x+width-delta)%width
            val right = y*width+(x+delta)%width
            val top = i-delta*width; val bottom = i+delta*width
            if (scores[left] <= 0f || scores[right] <= 0f ||
                scores[top] <= 0f || scores[bottom] <= 0f) continue
            // Ignore uniform walls and use actual edges/texture from the overlap.
            if (abs(grey(reference[left])-grey(reference[right])) +
                abs(grey(reference[top])-grey(reference[bottom])) < 14f) continue
            val rx=raysX[i]; val ry=raysY[i]; val rz=raysZ[i]
            val z=-(initial[2]*rx+initial[5]*ry+initial[8]*rz)
            if (z <= .25f) continue
            val sx=pw*.5f+focal*(initial[0]*rx+initial[3]*ry+initial[6]*rz)/z
            val sy=ph*.5f-focal*(initial[1]*rx+initial[4]*ry+initial[7]*rz)/z
            if (sx < pw*.08f || sx >= pw*.92f || sy < ph*.08f || sy >= ph*.92f) continue
            samples.add(Sample(rx,ry,rz,grey(reference[i])))
        }
        if (samples.size < 35) return Registration(initial,-1.0,samples.size,false,0f)

        fun evaluate(m: FloatArray): Match {
            var sa=0.0; var sb=0.0; var aa=0.0; var bb=0.0; var ab=0.0; var n=0
            for (p in samples) {
                val z=-(m[2]*p.x+m[5]*p.y+m[8]*p.z)
                if (z <= 0f) continue
                val sx=pw*.5f+focal*(m[0]*p.x+m[3]*p.y+m[6]*p.z)/z
                val sy=ph*.5f-focal*(m[1]*p.x+m[4]*p.y+m[7]*p.z)/z
                if (sx < 2f || sx >= pw-2 || sy < 2f || sy >= ph-2) continue
                val a=p.grey.toDouble()
                val b=grey(sample(source,pw,sx,sy)).toDouble()
                sa+=a; sb+=b; aa+=a*a; bb+=b*b; ab+=a*b; n++
            }
            if (n < 35 || n < samples.size*.86) return Match(-1.0,0f,n)
            val va=aa-sa*sa/n; val vb=bb-sb*sb/n
            if (va/n < 64 || vb/n < 64) return Match(-1.0,0f,n)
            val corr=(ab-sa*sb/n)/sqrt(va*vb)
            return Match(corr.coerceIn(-1.0,1.0),((sa-sb)/n).toFloat(),n)
        }
        val base=evaluate(initial)
        var best=Candidate(0.0,0.0,0.0,base)
        val evaluated=ArrayList<Candidate>()
        evaluated.add(best)
        fun merit(c: Candidate) = c.match.quality - .002*(abs(c.yaw)+abs(c.pitch)+abs(c.roll))
        fun search(yaw: Double, pitch: Double, roll: Double) {
            if (abs(yaw)>6 || abs(pitch)>6 || abs(roll)>3) return
            val c=Candidate(yaw,pitch,roll,evaluate(rotatePose(initial,yaw,pitch,roll)))
            evaluated.add(c)
            if (merit(c)>merit(best)) best=c
        }
        for (yaw in -6..6 step 3) for (pitch in -6..6 step 3) for (roll in -3..3 step 3)
            search(yaw.toDouble(),pitch.toDouble(),roll.toDouble())
        for (step in listOf(1.5,.5)) {
            val center=best
            for (y in -1..1) for (p in -1..1) for (r in -1..1)
                search(center.yaw+y*step,center.pitch+p*step,center.roll+r*step)
        }
        val ambiguous=evaluated.any {
            abs(it.yaw-best.yaw)+abs(it.pitch-best.pitch)+abs(it.roll-best.roll)>=4.5 &&
                it.match.quality >= best.match.quality-.018
        }
        val accepted=!ambiguous && best.match.quality >= .68 && best.match.quality-base.quality >= .035 &&
            (best.yaw != 0.0 || best.pitch != 0.0 || best.roll != 0.0)
        val match=if (accepted) best.match else base
        val offset=if (match.quality>=.78) match.offset.coerceIn(-24f,24f) else 0f
        return Registration(
            if (accepted) rotatePose(initial,best.yaw,best.pitch,best.roll) else initial,
            match.quality,match.count,accepted,offset
        )
    }

    /** A continuous weight drops toward photograph edges, not abruptly at
     * a rectangular tile border. Keep a tiny positive weight for real coverage. */
    fun weight(sx: Float, sy: Float, width: Int, height: Int, forward: Float): Float {
        val edge=min(min(sx,width-sx)/width,min(sy,height-sy)/height)
        val t=(edge/.18f).coerceIn(0f,1f)
        val feather=.015f+.985f*t*t*(3f-2f*t)
        return feather*forward*forward
    }

    fun adjustExposure(pixel: Int, offset: Float): Int {
        if (offset == 0f) return pixel
        fun ch(s: Int) = ((pixel shr s and 255)+offset).roundToInt().coerceIn(0,255)
        return (255 shl 24) or (ch(16) shl 16) or (ch(8) shl 8) or ch(0)
    }

    /** Blend compatible content. A strongly incompatible observation (e.g.
     * parallax or movement) is not averaged into a double image. */
    fun merge(index: Int, incoming: Int, weight: Float,
              pixels: IntArray, strongest: FloatArray, totals: FloatArray) {
        if (strongest[index] <= 0f) {
            pixels[index]=incoming; strongest[index]=weight; totals[index]=weight
            return
        }
        val old=pixels[index]
        fun difference(s: Int) = abs((old shr s and 255)-(incoming shr s and 255))
        val distance=(difference(16)+difference(8)+difference(0))/3f
        if (distance > 48f) {
            if (weight > strongest[index]) {
                pixels[index]=incoming; strongest[index]=weight; totals[index]=weight
            }
            return
        }
        val sum=totals[index]+weight
        val t=weight/sum
        fun ch(s: Int) = ((old shr s and 255)*(1-t)+(incoming shr s and 255)*t).roundToInt().coerceIn(0,255)
        pixels[index]=(255 shl 24) or (ch(16) shl 16) or (ch(8) shl 8) or ch(0)
        totals[index]=sum
        strongest[index]=max(strongest[index],weight)
    }
}
