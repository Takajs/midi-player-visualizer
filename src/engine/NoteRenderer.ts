import { ShaderProgram } from './ShaderProgram'
import type { ActiveNote } from '../types'
import noteVertSrc from './shaders/note.vert.glsl'
import noteFragSrc from './shaders/note.frag.glsl'

// Pitch-to-color: low(red) → mid(yellow/green) → high(blue/cyan)
function pitchToColor(pitch: number): [number, number, number] {
  // Map 0-127 to hue 0-270
  const t = pitch / 127
  const hue = t * 270
  return hslToRgb(hue / 360, 0.9, 0.55)
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const c = (1 - Math.abs(2 * l - 1)) * s
  const x = c * (1 - Math.abs((h * 6) % 2 - 1))
  const m = l - c / 2
  let r = 0, g = 0, b = 0
  const sector = Math.floor(h * 6)
  switch (sector % 6) {
    case 0: r = c; g = x; break
    case 1: r = x; g = c; break
    case 2: g = c; b = x; break
    case 3: g = x; b = c; break
    case 4: r = x; b = c; break
    case 5: r = c; b = x; break
  }
  return [r + m, g + m, b + m]
}

// Unit quad: two triangles
const QUAD_VERTS = new Float32Array([
  0, 0,  1, 0,  0, 1,
  0, 1,  1, 0,  1, 1,
])

export class NoteRenderer {
  private gl: WebGLRenderingContext
  private isWebGL2: boolean
  shader: ShaderProgram
  private quadVBO: WebGLBuffer
  private instanceVBO: WebGLBuffer
  private dynamicVBO: WebGLBuffer
  private lowestNote = 0
  private noteRange = 1
  private trackCount = 1
  private cellPadding = 0.002

  constructor(gl: WebGLRenderingContext, isWebGL2: boolean) {
    this.gl = gl
    this.isWebGL2 = isWebGL2
    this.shader = new ShaderProgram(gl, noteVertSrc, noteFragSrc)

    this.quadVBO = gl.createBuffer()!
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadVBO)
    gl.bufferData(gl.ARRAY_BUFFER, QUAD_VERTS, gl.STATIC_DRAW)

    this.instanceVBO = gl.createBuffer()!
    this.dynamicVBO = gl.createBuffer()!
  }

  configure(lowestNote: number, highestNote: number, trackCount: number) {
    this.lowestNote = lowestNote
    this.noteRange = Math.max(highestNote - lowestNote + 1, 1)
    this.trackCount = Math.max(trackCount, 1)
  }

  render(notes: ActiveNote[]) {
    if (notes.length === 0) return
    const gl = this.gl
    const cellW = 1 / this.noteRange
    const cellH = 1 / this.trackCount
    const pad = this.cellPadding

    if (this.isWebGL2) {
      this.renderInstanced(gl as WebGL2RenderingContext, notes, cellW, cellH, pad)
    } else {
      this.renderDynamic(gl, notes, cellW, cellH, pad)
    }
  }

  private renderInstanced(gl2: WebGL2RenderingContext, notes: ActiveNote[], cellW: number, cellH: number, pad: number) {
    const gl = this.gl
    this.shader.use()

    const instanceData = new Float32Array(notes.length * 6)
    for (let i = 0; i < notes.length; i++) {
      const n = notes[i]
      const [r, g, b] = pitchToColor(n.pitch)
      const x = (n.pitch - this.lowestNote) * cellW + pad
      const y = n.track * cellH + pad
      const off = i * 6
      instanceData[off] = x
      instanceData[off + 1] = y
      instanceData[off + 2] = r
      instanceData[off + 3] = g
      instanceData[off + 4] = b
      instanceData[off + 5] = n.alpha
    }

    // Quad VBO - scale by cell size
    // We need to pass cell size to shader. Let's use the quad buffer with scaled coords.
    const scaledQuad = new Float32Array(12)
    const w = cellW - pad * 2
    const h = cellH - pad * 2
    for (let i = 0; i < 6; i++) {
      scaledQuad[i * 2] = QUAD_VERTS[i * 2] * w
      scaledQuad[i * 2 + 1] = QUAD_VERTS[i * 2 + 1] * h
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadVBO)
    gl.bufferData(gl.ARRAY_BUFFER, scaledQuad, gl.DYNAMIC_DRAW)
    const aQuad = this.shader.getAttrib('a_quad')
    gl.enableVertexAttribArray(aQuad)
    gl.vertexAttribPointer(aQuad, 2, gl.FLOAT, false, 0, 0)
    gl2.vertexAttribDivisor(aQuad, 0)

    // Instance VBO
    gl.bindBuffer(gl.ARRAY_BUFFER, this.instanceVBO)
    gl.bufferData(gl.ARRAY_BUFFER, instanceData, gl.DYNAMIC_DRAW)

    const aPos = this.shader.getAttrib('a_position')
    const aCol = this.shader.getAttrib('a_color')
    const aAlpha = this.shader.getAttrib('a_alpha')
    const stride = 6 * 4

    gl.enableVertexAttribArray(aPos)
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, stride, 0)
    gl2.vertexAttribDivisor(aPos, 1)

    gl.enableVertexAttribArray(aCol)
    gl.vertexAttribPointer(aCol, 3, gl.FLOAT, false, stride, 8)
    gl2.vertexAttribDivisor(aCol, 1)

    gl.enableVertexAttribArray(aAlpha)
    gl.vertexAttribPointer(aAlpha, 1, gl.FLOAT, false, stride, 20)
    gl2.vertexAttribDivisor(aAlpha, 1)

    gl2.drawArraysInstanced(gl.TRIANGLES, 0, 6, notes.length)

    gl2.vertexAttribDivisor(aPos, 0)
    gl2.vertexAttribDivisor(aCol, 0)
    gl2.vertexAttribDivisor(aAlpha, 0)
  }

  private renderDynamic(gl: WebGLRenderingContext, notes: ActiveNote[], cellW: number, cellH: number, pad: number) {
    if (notes.length === 0) return
    this.shader.use()

    const w = cellW - pad * 2
    const h = cellH - pad * 2
    const data = new Float32Array(notes.length * 6 * 8)
    let off = 0
    for (const n of notes) {
      const [r, g, b] = pitchToColor(n.pitch)
      const x = (n.pitch - this.lowestNote) * cellW + pad
      const y = n.track * cellH + pad

      for (let v = 0; v < 6; v++) {
        data[off++] = QUAD_VERTS[v * 2] * w     // a_quad.x
        data[off++] = QUAD_VERTS[v * 2 + 1] * h // a_quad.y
        data[off++] = x
        data[off++] = y
        data[off++] = r
        data[off++] = g
        data[off++] = b
        data[off++] = n.alpha
      }
    }

    gl.bindBuffer(gl.ARRAY_BUFFER, this.dynamicVBO)
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW)

    const stride = 8 * 4
    const aQuad = this.shader.getAttrib('a_quad')
    const aPos = this.shader.getAttrib('a_position')
    const aCol = this.shader.getAttrib('a_color')
    const aAlpha = this.shader.getAttrib('a_alpha')

    gl.enableVertexAttribArray(aQuad)
    gl.vertexAttribPointer(aQuad, 2, gl.FLOAT, false, stride, 0)
    gl.enableVertexAttribArray(aPos)
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, stride, 8)
    gl.enableVertexAttribArray(aCol)
    gl.vertexAttribPointer(aCol, 3, gl.FLOAT, false, stride, 16)
    gl.enableVertexAttribArray(aAlpha)
    gl.vertexAttribPointer(aAlpha, 1, gl.FLOAT, false, stride, 28)

    gl.drawArrays(gl.TRIANGLES, 0, notes.length * 6)
  }

  destroy() {
    this.gl.deleteBuffer(this.quadVBO)
    this.gl.deleteBuffer(this.instanceVBO)
    this.gl.deleteBuffer(this.dynamicVBO)
    this.shader.destroy()
  }
}
