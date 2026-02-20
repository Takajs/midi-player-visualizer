import { ShaderProgram } from './ShaderProgram'
import screenVertSrc from './shaders/screen.vert.glsl'
import bloomFragSrc from './shaders/bloom.frag.glsl'
import blurFragSrc from './shaders/blur.frag.glsl'
import compositeFragSrc from './shaders/composite.frag.glsl'

interface FBO {
  framebuffer: WebGLFramebuffer
  texture: WebGLTexture
  width: number
  height: number
}

export class BloomPass {
  private gl: WebGLRenderingContext
  private bloomShader: ShaderProgram
  private blurShader: ShaderProgram
  private compositeShader: ShaderProgram
  private quadVBO: WebGLBuffer

  sceneFBO!: FBO
  private brightFBO!: FBO
  private blurFBO_A!: FBO
  private blurFBO_B!: FBO

  constructor(gl: WebGLRenderingContext) {
    this.gl = gl
    this.bloomShader = new ShaderProgram(gl, screenVertSrc, bloomFragSrc)
    this.blurShader = new ShaderProgram(gl, screenVertSrc, blurFragSrc)
    this.compositeShader = new ShaderProgram(gl, screenVertSrc, compositeFragSrc)

    // Fullscreen quad: two triangles covering [-1,1]
    this.quadVBO = gl.createBuffer()!
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadVBO)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([
      -1, -1, 1, -1, -1, 1,
      -1, 1, 1, -1, 1, 1,
    ]), gl.STATIC_DRAW)
  }

  resize(width: number, height: number) {
    this.deleteFBOs()
    this.sceneFBO = this.createFBO(width, height)
    const hw = Math.max(1, width >> 1)
    const hh = Math.max(1, height >> 1)
    this.brightFBO = this.createFBO(hw, hh)
    this.blurFBO_A = this.createFBO(hw, hh)
    this.blurFBO_B = this.createFBO(hw, hh)
  }

  private createFBO(width: number, height: number): FBO {
    const gl = this.gl
    const texture = gl.createTexture()!
    gl.bindTexture(gl.TEXTURE_2D, texture)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)

    const framebuffer = gl.createFramebuffer()!
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0)
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    return { framebuffer, texture, width, height }
  }

  private drawQuad(shader: ShaderProgram) {
    const gl = this.gl
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadVBO)
    const aPos = shader.getAttrib('a_position')
    gl.enableVertexAttribArray(aPos)
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0)
    gl.drawArrays(gl.TRIANGLES, 0, 6)
  }

  apply(canvasWidth: number, canvasHeight: number) {
    const gl = this.gl
    const hw = this.brightFBO.width
    const hh = this.brightFBO.height

    // Step 1: Extract bright pixels from scene
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.brightFBO.framebuffer)
    gl.viewport(0, 0, hw, hh)
    this.bloomShader.use()
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, this.sceneFBO.texture)
    this.bloomShader.setInt('u_texture', 0)
    this.bloomShader.setFloat('u_threshold', 0.15)
    this.drawQuad(this.bloomShader)

    // Step 2: Horizontal blur
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.blurFBO_A.framebuffer)
    gl.viewport(0, 0, hw, hh)
    this.blurShader.use()
    gl.bindTexture(gl.TEXTURE_2D, this.brightFBO.texture)
    this.blurShader.setInt('u_texture', 0)
    this.blurShader.setVec2('u_direction', 1.0 / hw, 0)
    this.drawQuad(this.blurShader)

    // Step 3: Vertical blur
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.blurFBO_B.framebuffer)
    gl.viewport(0, 0, hw, hh)
    gl.bindTexture(gl.TEXTURE_2D, this.blurFBO_A.texture)
    this.blurShader.setVec2('u_direction', 0, 1.0 / hh)
    this.drawQuad(this.blurShader)

    // Extra blur pass for wider glow
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.blurFBO_A.framebuffer)
    gl.bindTexture(gl.TEXTURE_2D, this.blurFBO_B.texture)
    this.blurShader.setVec2('u_direction', 2.0 / hw, 0)
    this.drawQuad(this.blurShader)

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.blurFBO_B.framebuffer)
    gl.bindTexture(gl.TEXTURE_2D, this.blurFBO_A.texture)
    this.blurShader.setVec2('u_direction', 0, 2.0 / hh)
    this.drawQuad(this.blurShader)

    // Step 4: Composite scene + bloom to screen
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.viewport(0, 0, canvasWidth, canvasHeight)
    this.compositeShader.use()
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, this.sceneFBO.texture)
    gl.activeTexture(gl.TEXTURE1)
    gl.bindTexture(gl.TEXTURE_2D, this.blurFBO_B.texture)
    this.compositeShader.setInt('u_scene', 0)
    this.compositeShader.setInt('u_bloom', 1)
    this.compositeShader.setFloat('u_bloomIntensity', 0.8)
    this.drawQuad(this.compositeShader)
  }

  private deleteFBOs() {
    const gl = this.gl
    for (const fbo of [this.sceneFBO, this.brightFBO, this.blurFBO_A, this.blurFBO_B]) {
      if (fbo) {
        gl.deleteFramebuffer(fbo.framebuffer)
        gl.deleteTexture(fbo.texture)
      }
    }
  }

  destroy() {
    this.deleteFBOs()
    this.bloomShader.destroy()
    this.blurShader.destroy()
    this.compositeShader.destroy()
    this.gl.deleteBuffer(this.quadVBO)
  }
}
