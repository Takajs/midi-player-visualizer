precision mediump float;

varying vec2 v_uv;
uniform sampler2D u_scene;
uniform sampler2D u_bloom;
uniform float u_bloomIntensity;

void main() {
  vec4 scene = texture2D(u_scene, v_uv);
  vec4 bloom = texture2D(u_bloom, v_uv);
  gl_FragColor = scene + bloom * u_bloomIntensity;
}
