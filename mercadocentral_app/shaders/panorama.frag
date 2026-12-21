#include <flutter/runtime_effect.glsl>
precision highp float;
uniform vec2 size;
uniform float yaw;
uniform float pitch;
uniform float focal;
uniform float verticalSpan;
uniform sampler2D panorama;
out vec4 fragColor;

void main() {
  const float tau = 6.28318530718;
  vec2 xy = (FlutterFragCoord().xy - 0.5 * size) / focal;
  float y = xy.y * cos(pitch) + sin(pitch);
  float z = cos(pitch) - xy.y * sin(pitch);
  float u = fract(0.5 + (atan(xy.x, z) + yaw) / tau);
  float v = 0.5 + atan(y, length(vec2(xy.x, z))) / verticalSpan;
  if (v < 0.0 || v > 1.0) {
    fragColor = vec4(0.035, 0.045, 0.055, 1.0);
  } else {
    fragColor = texture(panorama, vec2(u, v));
  }
}
