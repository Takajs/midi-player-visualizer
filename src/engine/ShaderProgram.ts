export class ShaderProgram {
  program: WebGLProgram
  private gl: WebGLRenderingContext
  private uniforms = new Map<string, WebGLUniformLocation>()
  private attributes = new Map<string, number>()

  constructor(gl: WebGLRenderingContext, vertSrc: string, fragSrc: string) {
    this.gl = gl
    const vert = this.compile(gl.VERTEX_SHADER, vertSrc)
    const frag = this.compile(gl.FRAGMENT_SHADER, fragSrc)
    this.program = gl.createProgram()!
    gl.attachShader(this.program, vert)
    gl.attachShader(this.program, frag)
    gl.linkProgram(this.program)
    if (!gl.getProgramParameter(this.program, gl.LINK_STATUS)) {
      throw new Error('Shader link error: ' + gl.getProgramInfoLog(this.program))
    }
    gl.deleteShader(vert)
    gl.deleteShader(frag)
  }

  private compile(type: number, src: string): WebGLShader {
    const gl = this.gl
    const shader = gl.createShader(type)!
    gl.shaderSource(shader, src)
    gl.compileShader(shader)
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const info = gl.getShaderInfoLog(shader)
      gl.deleteShader(shader)
      throw new Error('Shader compile error: ' + info)
    }
    return shader
  }

  use() {
    this.gl.useProgram(this.program)
  }

  getAttrib(name: string): number {
    let loc = this.attributes.get(name)
    if (loc === undefined) {
      loc = this.gl.getAttribLocation(this.program, name)
      this.attributes.set(name, loc)
    }
    return loc
  }

  getUniform(name: string): WebGLUniformLocation {
    let loc = this.uniforms.get(name)
    if (!loc) {
      loc = this.gl.getUniformLocation(this.program, name)!
      this.uniforms.set(name, loc)
    }
    return loc
  }

  setFloat(name: string, v: number) { this.gl.uniform1f(this.getUniform(name), v) }
  setVec2(name: string, x: number, y: number) { this.gl.uniform2f(this.getUniform(name), x, y) }
  setInt(name: string, v: number) { this.gl.uniform1i(this.getUniform(name), v) }

  destroy() {
    this.gl.deleteProgram(this.program)
  }
}
