import { NoteRenderer } from './NoteRenderer'
import { BloomPass } from './BloomPass'
import type { ActiveNote, ParsedMIDI } from '../types'

export class VisualizationEngine {
  private canvas: HTMLCanvasElement
  private gl: WebGLRenderingContext
  private isWebGL2: boolean
  private noteRenderer: NoteRenderer
  private bloomPass: BloomPass
  private performanceMode = false
  private rafId = 0
  private activeNotes: ActiveNote[] = []
  private width = 0
  private height = 0
  private contextLost = false
  private onFrameCallback: (() => void) | null = null

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas
    // Try WebGL2 first, fall back to WebGL1
    let gl: WebGLRenderingContext | null = canvas.getContext('webgl2', { alpha: false, premultipliedAlpha: false })
    this.isWebGL2 = !!gl
    if (!gl) {
      gl = canvas.getContext('webgl', { alpha: false, premultipliedAlpha: false })
    }
    if (!gl) throw new Error('WebGL not supported')
    this.gl = gl

    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault()
      this.contextLost = true
    })
    canvas.addEventListener('webglcontextrestored', () => {
      this.contextLost = false
      this.init()
    })

    this.noteRenderer = new NoteRenderer(gl, this.isWebGL2)
    this.bloomPass = new BloomPass(gl)
    this.resize(canvas.width, canvas.height)
    this.startLoop()
  }

  private init() {
    // Reinitialize after context loss
    this.noteRenderer = new NoteRenderer(this.gl, this.isWebGL2)
    this.bloomPass = new BloomPass(this.gl)
    this.resize(this.width, this.height)
  }

  configure(midi: ParsedMIDI) {
    this.noteRenderer.configure(midi.lowestNote, midi.highestNote, midi.tracks.length)
  }

  updateActiveNotes(notes: ActiveNote[]) {
    this.activeNotes = notes
  }

  setPerformanceMode(enabled: boolean) {
    this.performanceMode = enabled
  }

  setOnFrame(cb: (() => void) | null) {
    this.onFrameCallback = cb
  }

  resize(width: number, height: number) {
    if (width < 1 || height < 1) return
    this.width = width
    this.height = height
    this.canvas.width = width
    this.canvas.height = height
    this.gl.viewport(0, 0, width, height)
    this.bloomPass.resize(width, height)
  }

  private startLoop() {
    const frame = () => {
      this.rafId = requestAnimationFrame(frame)
      if (this.contextLost) return
      this.onFrameCallback?.()
      this.draw()
    }
    this.rafId = requestAnimationFrame(frame)
  }

  private draw() {
    const gl = this.gl

    if (this.performanceMode) {
      // Direct render to screen
      gl.bindFramebuffer(gl.FRAMEBUFFER, null)
      gl.viewport(0, 0, this.width, this.height)
      gl.clearColor(0.04, 0.04, 0.06, 1)
      gl.clear(gl.COLOR_BUFFER_BIT)
      gl.enable(gl.BLEND)
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE) // additive
      this.noteRenderer.render(this.activeNotes)
    } else {
      // Render to scene FBO
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.bloomPass.sceneFBO.framebuffer)
      gl.viewport(0, 0, this.width, this.height)
      gl.clearColor(0.04, 0.04, 0.06, 1)
      gl.clear(gl.COLOR_BUFFER_BIT)
      gl.enable(gl.BLEND)
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE) // additive
      this.noteRenderer.render(this.activeNotes)

      // Apply bloom
      gl.disable(gl.BLEND)
      this.bloomPass.apply(this.width, this.height)
    }
  }

  destroy() {
    cancelAnimationFrame(this.rafId)
    this.noteRenderer.destroy()
    this.bloomPass.destroy()
  }
}
