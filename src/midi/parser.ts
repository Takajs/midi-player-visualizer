import { Midi } from '@tonejs/midi'
import type { ParsedMIDI, Note, Track, TempoChange } from '../types'

const MAX_FILE_SIZE = 1024 * 1024 // 1MB

export function validateFile(file: File): string | null {
  if (file.size > MAX_FILE_SIZE) return 'File too large (max 1MB)'
  if (!file.name.match(/\.midi?$/i)) return 'Invalid file type. Please upload a .mid or .midi file'
  return null
}

export function parseMIDI(buffer: ArrayBuffer): ParsedMIDI {
  const midi = new Midi(buffer)

  let lowestNote = 127
  let highestNote = 0
  let duration = 0
  const pitchSet = new Set<number>()

  const tracks: Track[] = midi.tracks
    .map((midiTrack, i) => {
      const notes: Note[] = midiTrack.notes.map(n => {
        const endTime = n.time + n.duration
        if (endTime > duration) duration = endTime
        if (n.midi < lowestNote) lowestNote = n.midi
        if (n.midi > highestNote) highestNote = n.midi
        pitchSet.add(n.midi)
        return {
          startTime: n.time,
          duration: n.duration,
          pitch: n.midi,
          velocity: Math.round(n.velocity * 127),
          track: i,
        }
      })
      return {
        name: midiTrack.name || `Track ${i + 1}`,
        channel: midiTrack.channel,
        program: midiTrack.instrument?.number ?? 0,
        notes,
        muted: false,
        solo: false,
      }
    })
    .filter(t => t.notes.length > 0)

  // Re-index tracks after filtering
  tracks.forEach((t, i) => {
    t.notes.forEach(n => { n.track = i })
  })

  if (tracks.length === 0) {
    throw new Error('No notes found in MIDI file')
  }

  if (lowestNote > highestNote) {
    lowestNote = 60
    highestNote = 72
  }

  const tempoMap: TempoChange[] = midi.header.tempos.map(t => ({
    time: midi.header.ticksToSeconds(t.ticks),
    bpm: t.bpm,
  }))

  const notePitches = Array.from(pitchSet).sort((a, b) => a - b)

  return { tracks, duration, tempoMap, lowestNote, highestNote, notePitches }
}
