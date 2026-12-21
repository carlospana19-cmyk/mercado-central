package com.example.mercadocentral_app

internal class SphereProgress(private val callback: (Double, String) -> Unit) {
    @Suppress("unused") // Native callback, synchronous on the background queue.
    fun report(value: Double, stage: String) = callback(value, stage)
}

internal object SphereCv {
    init { System.loadLibrary("mercados_sphere") }
    external fun nativeCompose(
        paths: Array<String>, matrices: FloatArray, lensX: Double, lensY: Double,
        origin: Double, width: Int, output: String, callback: SphereProgress
    ): DoubleArray
}
