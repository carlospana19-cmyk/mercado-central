package com.example.mercadocentral_app

internal object SphereCv {
    init { System.loadLibrary("mercados_sphere") }
    external fun nativeCompose(
        paths: Array<String>, matrices: FloatArray, lensX: Double, lensY: Double,
        origin: Double, width: Int, output: String
    ): DoubleArray
}
