attribute vec2 a_quad;
attribute vec2 a_position;
attribute vec3 a_color;
attribute float a_alpha;

uniform vec2 u_resolution;

varying vec3 v_color;
varying float v_alpha;

void main() {
  vec2 pos = a_position + a_quad;
  // Map from [0,1] space to clip space [-1,1]
  vec2 clip = pos * 2.0 - 1.0;
  // Flip Y so track 0 is at top
  clip.y = -clip.y;
  gl_Position = vec4(clip, 0.0, 1.0);
  v_color = a_color;
  v_alpha = a_alpha;
}
