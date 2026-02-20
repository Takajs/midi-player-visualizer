import type { ParsedMIDI, Note } from '../types'
import type { AudioEngine } from './AudioEngine'
import { buildSortedNotes, findActiveNotes, findUpcomingNotes } from '../midi/seekIndex'

const LOOKAHEAD_SEC = 0.3
const SCHEDULE_INTERVAL_MS = 25

export class Scheduler {
  private audioEngine: AudioEngine
  private midi: ParsedMIDI | null = null
  private sortedTracks: Note[][] = []
  private scheduledSet = new Set<string>()
  private activeEnvelopes: { envelope: ReturnType<AudioEngine['playNote']>; noteKey: string }[] = []
  private intervalId: number | null = null
  private playbackStartTime = 0 // audioContext time when playback started
  private playbackOffset = 0    // MIDI time offset at start of playback
  private muteStates: Record<number, boolean> = {}

  constructor(audioEngine: AudioEngine) {
    this.audioEngine = audioEngine
  }

  setMIDI(midi: ParsedMIDI) {
    this.midi = midi
    this.sortedTracks = midi.tracks.map(t => buildSortedNotes(t.notes))
  }

  setMuteStates(states: Record<number, boolean>) {
    this.muteStates = states
  }

  start(fromMidiTime: number) {
    this.stop()
    this.playbackOffset = fromMidiTime
    this.playbackStartTime = this.audioEngine.audioContext.currentTime
    this.scheduledSet.clear()
    this.scheduleLoop()
    this.intervalId = window.setInterval(() => this.scheduleLoop(), SCHEDULE_INTERVAL_MS)
  }

  stop() {
    if (this.intervalId !== null) {
      clearInterval(this.intervalId)
      this.intervalId = null
    }
    this.audioEngine.cancelAll()
    this.activeEnvelopes = []
    this.scheduledSet.clear()
  }

  seek(midiTime: number) {
    this.stop()
    this.playbackOffset = midiTime
    this.playbackStartTime = this.audioEngine.audioContext.currentTime

    // Find currently active notes at the seek position and trigger them
    if (this.midi) {
      for (let t = 0; t < this.sortedTracks.length; t++) {
        if (this.muteStates[t]) continue
        const active = findActiveNotes(this.sortedTracks[t], midiTime)
        for (const note of active) {
          const remaining = (note.startTime + note.duration) - midiTime
          if (remaining > 0.01) {
            const key = this.noteKey(note)
            this.scheduledSet.add(key)
            const when = this.audioEngine.audioContext.currentTime
            const env = this.audioEngine.playNote(
              this.midi.tracks[t].program,
              this.midi.tracks[t].channel,
              note.pitch, note.velocity, when, remaining
            )
            if (env) this.activeEnvelopes.push({ envelope: env, noteKey: key })
          }
        }
      }
    }
  }

  getCurrentMidiTime(): number {
    const elapsed = this.audioEngine.audioContext.currentTime - this.playbackStartTime
    return this.playbackOffset + elapsed
  }

  private scheduleLoop() {
    if (!this.midi) return
    const currentMidiTime = this.getCurrentMidiTime()

    for (let t = 0; t < this.sortedTracks.length; t++) {
      if (this.muteStates[t]) continue
      const upcoming = findUpcomingNotes(this.sortedTracks[t], currentMidiTime, LOOKAHEAD_SEC)
      for (const note of upcoming) {
        const key = this.noteKey(note)
        if (this.scheduledSet.has(key)) continue
        this.scheduledSet.add(key)

        // Convert MIDI time to audioContext time
        const noteAudioTime = this.playbackStartTime + (note.startTime - this.playbackOffset)
        const when = Math.max(noteAudioTime, this.audioEngine.audioContext.currentTime)
        const env = this.audioEngine.playNote(
          this.midi.tracks[t].program,
          this.midi.tracks[t].channel,
          note.pitch, note.velocity, when, note.duration
        )
        if (env) this.activeEnvelopes.push({ envelope: env, noteKey: key })
      }
    }

    // Clean up old entries from scheduledSet (notes far in the past)
    if (this.scheduledSet.size > 5000) {
      this.scheduledSet.clear()
    }
  }

  private noteKey(note: Note): string {
    return `${note.track}_${note.startTime}_${note.pitch}`
  }
}
