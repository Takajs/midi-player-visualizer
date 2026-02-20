interface WaveZone {
  keyRangeLow: number
  keyRangeHigh: number
  originalPitch: number
  buffer?: AudioBuffer
  sampleRate: number
  loopStart: number
  loopEnd: number
  coarseTune: number
  fineTune: number
  delay?: number
  ahdsr?: boolean | { duration: number; volume: number }[]
  sample?: string
  file?: string
  sustain?: number
}

interface WavePreset {
  zones: WaveZone[]
}

interface WaveEnvelope {
  audioBufferSourceNode?: AudioBufferSourceNode | null
  target: AudioNode
  when: number
  duration: number
  cancel: () => void
  pitch: number
  preset: WavePreset
}

interface PresetInfo {
  variable: string
  url: string
  title: string
  pitch: number
}

interface WebAudioFontLoader {
  cached: { filePath: string; variableName: string }[]
  startLoad(audioContext: AudioContext, filePath: string, variableName: string): void
  decodeAfterLoading(audioContext: AudioContext, variableName: string): void
  waitOrFinish(variableName: string, onFinish: () => void): void
  loaded(variableName: string): boolean
  instrumentInfo(n: number): PresetInfo
  instrumentKeys(): string[]
  instrumentTitles(): string[]
  findInstrument(program: number): number
  drumInfo(n: number): PresetInfo
  drumKeys(): string[]
  drumTitles(): string[]
  findDrum(nn: number): number
}

declare class WebAudioFontPlayer {
  envelopes: WaveEnvelope[]
  loader: WebAudioFontLoader
  afterTime: number
  nearZero: number
  queueWaveTable(
    audioContext: AudioContext,
    target: AudioNode,
    preset: WavePreset,
    when: number,
    pitch: number,
    duration: number,
    volume?: number,
    slides?: unknown[]
  ): WaveEnvelope | null
  cancelQueue(audioContext: AudioContext): void
  adjustPreset(audioContext: AudioContext, preset: WavePreset): void
  createChannel(audioContext: AudioContext): { input: GainNode; output: GainNode }
  limitVolume(volume?: number): number
  resumeContext(audioContext: AudioContext): void
}

interface Window {
  [key: string]: unknown
}
