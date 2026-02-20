/// <reference path="./webaudiofont.d.ts" />

import { InstrumentLoader, type LoadProgress } from './InstrumentLoader'
import type { ParsedMIDI } from '../types'

export class AudioEngine {
  audioContext: AudioContext
  private player: WebAudioFontPlayer
  private instrumentLoader: InstrumentLoader
  private gainNode: GainNode

  constructor() {
    this.audioContext = new (window.AudioContext || (window as Record<string, unknown>).webkitAudioContext as typeof AudioContext)()
    this.player = new WebAudioFontPlayer()
    this.instrumentLoader = new InstrumentLoader(this.player)
    this.gainNode = this.audioContext.createGain()
    this.gainNode.connect(this.audioContext.destination)
  }

  async resume() {
    if (this.audioContext.state === 'suspended') {
      await this.audioContext.resume()
    }
  }

  async loadInstruments(midi: ParsedMIDI, onProgress?: (p: LoadProgress) => void) {
    const programs = [...new Set(midi.tracks.map(t => t.program))]
    const hasDrums = midi.tracks.some(t => t.channel === 9)
    await this.instrumentLoader.loadInstruments(this.audioContext, programs, hasDrums, onProgress)
  }

  playNote(program: number, channel: number, pitch: number, velocity: number, when: number, duration: number): WaveEnvelope | null {
    const preset = channel === 9
      ? this.instrumentLoader.getDrumPreset()
      : this.instrumentLoader.getPreset(program)
    if (!preset) return null

    const volume = (velocity / 127) * 0.7
    return this.player.queueWaveTable(
      this.audioContext, this.gainNode, preset,
      when, pitch, duration, volume
    )
  }

  cancelAll() {
    this.player.cancelQueue(this.audioContext)
  }

  getCurrentTime(): number {
    return this.audioContext.currentTime
  }

  destroy() {
    this.cancelAll()
    this.audioContext.close()
  }
}
