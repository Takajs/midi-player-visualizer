export interface Note {
  startTime: number
  duration: number
  pitch: number
  velocity: number
  track: number
}

export interface Track {
  name: string
  channel: number
  program: number
  notes: Note[]
  muted: boolean
  solo: boolean
}

export interface ParsedMIDI {
  tracks: Track[]
  duration: number
  tempoMap: TempoChange[]
  lowestNote: number
  highestNote: number
  notePitches: number[]
}

export interface TempoChange {
  time: number
  bpm: number
}

export interface ActiveNote {
  pitch: number
  track: number
  velocity: number
  alpha: number
}

export type LoadingPhase = 'idle' | 'parsing' | 'loading-instruments' | 'ready'

export interface LoadingState {
  phase: LoadingPhase
  progress?: { loaded: number; total: number; name: string }
}
