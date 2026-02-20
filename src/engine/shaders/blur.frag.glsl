precision mediump float;

varying vec2 v_uv;
uniform sampler2D u_texture;
uniform vec2 u_direction;

void main() {
  vec4 sum = vec4(0.0);
  // 9-tap gaussian
  sum += texture2D(u_texture, v_uv + u_direction * -4.0) * 0.0162;
  sum += texture2D(u_texture, v_uv + u_direction * -3.0) * 0.0540;
  sum += texture2D(u_texture, v_uv + u_direction * -2.0) * 0.1216;
  sum += texture2D(u_texture, v_uv + u_direction * -1.0) * 0.1945;
  sum += texture2D(u_texture, v_uv)                       * 0.2270;
  sum += texture2D(u_texture, v_uv + u_direction *  1.0) * 0.1945;
  sum += texture2D(u_texture, v_uv + u_direction *  2.0) * 0.1216;
  sum += texture2D(u_texture, v_uv + u_direction *  3.0) * 0.0540;
  sum += texture2D(u_texture, v_uv + u_direction *  4.0) * 0.0162;
  gl_FragColor = sum;
}
