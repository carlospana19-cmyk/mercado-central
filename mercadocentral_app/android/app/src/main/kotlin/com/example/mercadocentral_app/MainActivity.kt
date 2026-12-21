package com.example.mercadocentral_app

import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.os.Handler
import android.os.Looper
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.EventChannel
import io.flutter.plugin.common.MethodChannel
import io.flutter.plugin.common.StandardMethodCodec
import kotlin.math.atan2

class MainActivity : FlutterActivity() {
    private var sphere: MethodChannel? = null
    private var sphereEvents: EventChannel? = null
    private var sphereRotation: SpinRotation? = null
    private var frames: MethodChannel? = null
    private var rotation: SpinRotation? = null
    private var channel: EventChannel? = null

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        rotation = SpinRotation(getSystemService(SENSOR_SERVICE) as SensorManager)
        channel = EventChannel(flutterEngine.dartExecutor.binaryMessenger, "mercadoscentral/spin")
        channel?.setStreamHandler(rotation)
        val messenger = flutterEngine.dartExecutor.binaryMessenger
        frames = MethodChannel(messenger, "mercadoscentral/spinFrames",
            StandardMethodCodec.INSTANCE, messenger.makeBackgroundTaskQueue())
        frames?.setMethodCallHandler(SpinFrames(applicationContext.cacheDir))
        sphereRotation = SpinRotation(getSystemService(SENSOR_SERVICE) as SensorManager, true)
        sphereEvents = EventChannel(messenger, "mercadoscentral/spherePose")
        sphereEvents?.setStreamHandler(sphereRotation)
        sphere = MethodChannel(messenger, "mercadoscentral/sphere",
            StandardMethodCodec.INSTANCE, messenger.makeBackgroundTaskQueue())
        sphere?.setMethodCallHandler(SphereCapture(applicationContext) { session, value, stage ->
            Handler(Looper.getMainLooper()).post {
                sphere?.invokeMethod("composeProgress", mapOf("session" to session,
                    "value" to value, "stage" to stage))
            }
        })
    }

    override fun cleanUpFlutterEngine(flutterEngine: FlutterEngine) {
        sphere?.setMethodCallHandler(null)
        sphereEvents?.setStreamHandler(null)
        sphereRotation?.onCancel(null)
        frames?.setMethodCallHandler(null)
        frames = null
        rotation?.onCancel(null)
        channel?.setStreamHandler(null)
        channel = null
        rotation = null
        super.cleanUpFlutterEngine(flutterEngine)
    }
}

private class SpinRotation(private val sensors: SensorManager, private val fullPose: Boolean = false) :
    EventChannel.StreamHandler, SensorEventListener {
    private var sink: EventChannel.EventSink? = null
    private val matrix = FloatArray(9)

    override fun onListen(arguments: Any?, events: EventChannel.EventSink) {
        onCancel(null)
        // Relative yaw is sufficient and avoids magnetic interference near cars.
        for (type in listOf(Sensor.TYPE_GAME_ROTATION_VECTOR, Sensor.TYPE_ROTATION_VECTOR)) {
            val sensor = sensors.getDefaultSensor(type) ?: continue
            if (sensors.registerListener(this, sensor, 40000)) {
                sink = events
                return
            }
        }
        events.endOfStream()
    }

    override fun onCancel(arguments: Any?) {
        sensors.unregisterListener(this)
        sink = null
    }

    override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) {}

    override fun onSensorChanged(event: SensorEvent) {
        SensorManager.getRotationMatrixFromVector(matrix, event.values)
        if (fullPose) {
            sink?.success(matrix.map { it.toDouble() })
            return
        }
        // The rear camera points down the phone's negative Z axis in both
        // portrait and landscape. Ignore readings aimed at the sky or floor.
        val east = -matrix[2].toDouble()
        val north = -matrix[5].toDouble()
        if (east * east + north * north > 0.15) {
            sink?.success(Math.toDegrees(atan2(east, north)))
        }
    }
}
