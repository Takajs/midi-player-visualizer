/// <reference path="./webaudiofont.d.ts" />

export interface LoadProgress {
  loaded: number
  total: number
  name: string
}

export class InstrumentLoader {
  private player: WebAudioFontPlayer
  private loadedPrograms = new Set<number>()
  private drumLoaded = false

  constructor(player: WebAudioFontPlayer) {
    this.player = player
  }

  async loadInstruments(
    audioContext: AudioContext,
    programs: number[],
    hasDrums: boolean,
    onProgress?: (p: LoadProgress) => void
  ): Promise<void> {
    const toLoad: { info: PresetInfo; isDrum: boolean }[] = []

    for (const program of programs) {
      if (!this.loadedPrograms.has(program)) {
        const idx = this.player.loader.findInstrument(program)
        const info = this.player.loader.instrumentInfo(idx)
        toLoad.push({ info, isDrum: false })
      }
    }

    if (hasDrums && !this.drumLoaded) {
      const idx = this.player.loader.findDrum(0)
      const info = this.player.loader.drumInfo(idx)
      toLoad.push({ info, isDrum: true })
    }

    const total = toLoad.length
    for (let i = 0; i < toLoad.length; i++) {
      const { info, isDrum } = toLoad[i]
      onProgress?.({ loaded: i, total, name: info.title })

      this.player.loader.startLoad(audioContext, info.url, info.variable)
      await this.waitForLoad(info.variable)
      this.player.adjustPreset(audioContext, (window as Record<string, unknown>)[info.variable] as WavePreset)

      if (isDrum) {
        this.drumLoaded = true
      } else {
        // Find which program this was for
        const programIdx = programs.find(p => {
          const pidx = this.player.loader.findInstrument(p)
          return this.player.loader.instrumentInfo(pidx).variable === info.variable
        })
        if (programIdx !== undefined) this.loadedPrograms.add(programIdx)
      }
    }
    if (total > 0) onProgress?.({ loaded: total, total, name: 'Ready' })
  }

  private waitForLoad(variable: string): Promise<void> {
    return new Promise(resolve => {
      const check = () => {
        if (this.player.loader.loaded(variable)) {
          resolve()
        } else {
          setTimeout(check, 50)
        }
      }
      check()
    })
  }

  getPreset(program: number): WavePreset | null {
    const idx = this.player.loader.findInstrument(program)
    const info = this.player.loader.instrumentInfo(idx)
    return ((window as Record<string, unknown>)[info.variable] as WavePreset) ?? null
  }

  getDrumPreset(): WavePreset | null {
    const idx = this.player.loader.findDrum(0)
    const info = this.player.loader.drumInfo(idx)
    return ((window as Record<string, unknown>)[info.variable] as WavePreset) ?? null
  }
}
