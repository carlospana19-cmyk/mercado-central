package com.example.mercadocentral_app

import kotlin.math.*

fun main() {
    val w=640; val h=320; val pw=240; val ph=320; val focal=220f
    val initial=floatArrayOf(1f,0f,0f, 0f,0f,-1f, 0f,1f,0f)
    val expected=SphereStitch.rotatePose(initial,3.0,-1.5,1.5)
    val source=IntArray(pw*ph) { i ->
        val x=i%pw; val y=i/pw
        val v=(128+54*sin(x*.19)+40*cos(y*.16)+24*sin((x+y)*.31)+7*cos((x-2*y)*.5)).roundToInt().coerceIn(0,255)
        (255 shl 24) or (v shl 16) or (v shl 8) or v
    }
    val rx=FloatArray(w*h); val ry=FloatArray(w*h); val rz=FloatArray(w*h)
    val pixels=IntArray(w*h); val scores=FloatArray(w*h)
    for (y in 0 until h) for (x in 0 until w) {
        val i=y*w+x
        val yaw=2*PI*((x+.5)/w-.5); val pitch=PI/2-PI*(y+.5)/h
        rx[i]=(sin(yaw)*cos(pitch)).toFloat()
        ry[i]=(cos(yaw)*cos(pitch)).toFloat()
        rz[i]=sin(pitch).toFloat()
        val z=-(expected[2]*rx[i]+expected[5]*ry[i]+expected[8]*rz[i])
        if(z<=0) continue
        val sx=pw*.5f+focal*(expected[0]*rx[i]+expected[3]*ry[i]+expected[6]*rz[i])/z
        val sy=ph*.5f-focal*(expected[1]*rx[i]+expected[4]*ry[i]+expected[7]*rz[i])/z
        if(sx<2 || sx>=pw*.74 || sy<2 || sy>=ph-2) continue
        pixels[i]=SphereStitch.sample(source,pw,sx,sy)
        scores[i]=z
    }
    val fit=SphereStitch.register(initial,source,pw,ph,focal,pixels,scores,w,h,rx,ry,rz)
    println("Registration: corrected=${fit.corrected}, correlation=${fit.correlation}, samples=${fit.samples}")
    check(fit.corrected && fit.correlation>.88)
    check(expected.indices.maxOf { abs(expected[it]-fit.matrix[it]) } < .04f)
    val aligned=SphereStitch.register(expected,source,pw,ph,focal,pixels,scores,w,h,rx,ry,rz)
    check(!aligned.corrected && aligned.correlation>.98)
    val empty=SphereStitch.register(initial,source,pw,ph,focal,pixels,FloatArray(w*h),w,h,rx,ry,rz)
    check(!empty.corrected && empty.matrix.contentEquals(initial))
    val uniform=SphereStitch.register(initial,source,pw,ph,focal,IntArray(w*h){0xff777777.toInt()},scores,w,h,rx,ry,rz)
    check(!uniform.corrected && uniform.matrix.contentEquals(initial))
    check(SphereStitch.weight(120f,160f,pw,ph,1f)>SphereStitch.weight(2f,160f,pw,ph,1f))
    val out=IntArray(1); val strong=FloatArray(1); val total=FloatArray(1)
    SphereStitch.merge(0,0xff646464.toInt(),.5f,out,strong,total)
    SphereStitch.merge(0,0xff787878.toInt(),.5f,out,strong,total)
    check(out[0]==0xff6e6e6e.toInt() && strong[0]>0f)
    SphereStitch.merge(0,0xffeeeeee.toInt(),.2f,out,strong,total)
    check(out[0]==0xff6e6e6e.toInt()) // incompatible frame must not create a ghost
    SphereStitch.merge(0,0xffeeeeee.toInt(),.8f,out,strong,total)
    check(out[0]==0xffeeeeee.toInt()) // stronger real observation replaces poor one
    println("7 native stitching checks passed")
}
