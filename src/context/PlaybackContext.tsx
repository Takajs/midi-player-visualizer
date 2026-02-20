import { createContext, useContext, useRef, useState, useCallback, type ReactNode } from 'react'
import type { ParsedMIDI, ActiveNote, LoadingState } from '../types'
import { parseMIDI, validateFile } from '../midi/parser'
import { buildSortedNotes, findActiveNotes } from '../midi/seekIndex'
import { AudioEngine } from '../audio/AudioEngine'
import { Scheduler } from '../audio/Scheduler'
import { VisualizationEngine } from '../engine/VisualizationEngine'

const FADE_OUT_MS = 250

interface FadingNote {
  pitch: number
  track: number
  velocity: number
  fadeStart: number
}

interface PlaybackContextType {
  parsedMIDI: ParsedMIDI | null
  isPlaying: boolean
  currentTime: number
  duration: number
  loadingState: LoadingState
  error: string | null
  trackMuteStates: Record<number, boolean>
  trackSoloStates: Record<number, boolean>
  performanceMode: boolean
  loadFile: (file: File) => Promise<void>
  play: () => void
  pause: () => void
  seek: (time: number) => void
  toggleMute: (track: number) => void
  toggleSolo: (track: number) => void
  setPerformanceMode: (enabled: boolean) => void
  setVisualizationEngine: (engine: VisualizationEngine | null) => void
}

const PlaybackContext = createContext<PlaybackContextType | null>(null)

export function usePlayback() {
  const ctx = useContext(PlaybackContext)
  if (!ctx) throw new Error('usePlayback must be inside PlaybackProvider')
  return ctx
}

export function PlaybackProvider({ children }: { children: ReactNode }) {
  const [parsedMIDI, setParsedMIDI] = useState<ParsedMIDI | null>(null)
  const [isPlaying, setIsPlaying] = useState(false)
  const [currentTime, setCurrentTime] = useState(0)
  const [loadingState, setLoadingState] = useState<LoadingState>({ phase: 'idle' })
  const [error, setError] = useState<string | null>(null)
  const [trackMuteStates, setTrackMuteStates] = useState<Record<number, boolean>>({})
  const [trackSoloStates, setTrackSoloStates] = useState<Record<number, boolean>>({})
  const [performanceMode, setPerformanceModeState] = useState(
    () => localStorage.getItem('performanceMode') === 'true'
  )

  const audioEngineRef = useRef<AudioEngine | null>(null)
  const schedulerRef = useRef<Scheduler | null>(null)
  const engineRef = useRef<VisualizationEngine | null>(null)
  const fadingNotesRef = useRef<FadingNote[]>([])
  const prevActiveKeysRef = useRef(new Set<string>())
  const sortedTracksRef = useRef<ReturnType<typeof buildSortedNotes>[]>([])
  const isPlayingRef = useRef(false)
  const currentTimeRef = useRef(0)
  const parsedMIDIRef = useRef<ParsedMIDI | null>(null)
  const muteRef = useRef<Record<number, boolean>>({})
  const soloRef = useRef<Record<number, boolean>>({})

  const setVisualizationEngine = useCallback((engine: VisualizationEngine | null) => {
    engineRef.current = engine
  }, [])

  const getEffectiveMuteStates = useCallback((): Record<number, boolean> => {
    const mutes = muteRef.current
    const solos = soloRef.current
    const hasSolo = Object.values(solos).some(v => v)
    if (!hasSolo) return mutes

    const result: Record<number, boolean> = {}
    const midi = parsedMIDIRef.current
    if (midi) {
      for (let i = 0; i < midi.tracks.length; i++) {
        result[i] = !solos[i]
      }
    }
    return result
  }, [])

  const computeActiveNotes = useCallback((time: number): ActiveNote[] => {
    const midi = parsedMIDIRef.current
    if (!midi) return []
    const effectiveMutes = getEffectiveMuteStates()
    const now = performance.now()
    const result: ActiveNote[] = []
    const currentActiveKeys = new Set<string>()

    for (let t = 0; t < sortedTracksRef.current.length; t++) {
      const active = findActiveNotes(sortedTracksRef.current[t], time)
      for (const note of active) {
        const key = `${note.track}_${note.pitch}`
        currentActiveKeys.add(key)
        const alpha = note.velocity / 127
        const dimmed = effectiveMutes[t] ? alpha * 0.15 : alpha
        result.push({ pitch: note.pitch, track: t, velocity: note.velocity, alpha: dimmed })
      }
    }

    // Detect notes that ended → add to fading
    for (const key of prevActiveKeysRef.current) {
      if (!currentActiveKeys.has(key)) {
        const [trackStr, pitchStr] = key.split('_')
        const track = parseInt(trackStr)
        const pitch = parseInt(pitchStr)
        // Find velocity from previous frame (approximate with 100)
        fadingNotesRef.current.push({ pitch, track, velocity: 80, fadeStart: now })
      }
    }
    prevActiveKeysRef.current = currentActiveKeys

    // Process fading notes
    const stillFading: FadingNote[] = []
    for (const fn of fadingNotesRef.current) {
      const elapsed = now - fn.fadeStart
      if (elapsed >= FADE_OUT_MS) continue
      const progress = elapsed / FADE_OUT_MS
      const alpha = (fn.velocity / 127) * (1 - progress)
      const effectiveMutes2 = getEffectiveMuteStates()
      const dimmed = effectiveMutes2[fn.track] ? alpha * 0.15 : alpha
      // Only add if this note isn't currently active
      const key = `${fn.track}_${fn.pitch}`
      if (!currentActiveKeys.has(key)) {
        result.push({ pitch: fn.pitch, track: fn.track, velocity: fn.velocity, alpha: dimmed })
        stillFading.push(fn)
      }
    }
    fadingNotesRef.current = stillFading

    return result
  }, [getEffectiveMuteStates])

  // Called by the engine's rAF loop via setOnFrame
  const onFrame = useCallback(() => {
    const scheduler = schedulerRef.current
    if (!scheduler || !isPlayingRef.current) return

    const midiTime = scheduler.getCurrentMidiTime()
    const midi = parsedMIDIRef.current
    if (midi && midiTime >= midi.duration) {
      setIsPlaying(false)
      isPlayingRef.current = false
      scheduler.stop()
      currentTimeRef.current = midi.duration
      setCurrentTime(midi.duration)
      engineRef.current?.setOnFrame(null)
      return
    }

    currentTimeRef.current = midiTime
    setCurrentTime(midiTime)
    const notes = computeActiveNotes(midiTime)
    engineRef.current?.updateActiveNotes(notes)
  }, [computeActiveNotes])

  const play = useCallback(() => {
    const audio = audioEngineRef.current
    const scheduler = schedulerRef.current
    const engine = engineRef.current
    if (!audio || !scheduler || !parsedMIDIRef.current || !engine) return

    audio.resume()
    setIsPlaying(true)
    isPlayingRef.current = true

    scheduler.setMuteStates(getEffectiveMuteStates())
    scheduler.start(currentTimeRef.current)
    engine.setOnFrame(onFrame)
  }, [onFrame, getEffectiveMuteStates])

  const pause = useCallback(() => {
    setIsPlaying(false)
    isPlayingRef.current = false
    engineRef.current?.setOnFrame(null)
    schedulerRef.current?.stop()
  }, [])

  const seek = useCallback((time: number) => {
    const wasPlaying = isPlayingRef.current
    if (wasPlaying) {
      isPlayingRef.current = false
      engineRef.current?.setOnFrame(null)
    }

    currentTimeRef.current = time
    setCurrentTime(time)
    fadingNotesRef.current = []
    prevActiveKeysRef.current = new Set()

    const scheduler = schedulerRef.current
    if (scheduler) {
      scheduler.seek(time)
    }

    // Update visualization immediately
    const notes = computeActiveNotes(time)
    engineRef.current?.updateActiveNotes(notes)

    if (wasPlaying) {
      isPlayingRef.current = true
      setIsPlaying(true)
      scheduler?.start(time)
      engineRef.current?.setOnFrame(onFrame)
    }
  }, [computeActiveNotes, onFrame])

  const loadFile = useCallback(async (file: File) => {
    // Clean up previous state
    pause()
    currentTimeRef.current = 0
    setCurrentTime(0)
    setError(null)
    fadingNotesRef.current = []
    prevActiveKeysRef.current = new Set()

    const validationError = validateFile(file)
    if (validationError) {
      setError(validationError)
      return
    }

    setLoadingState({ phase: 'parsing' })
    try {
      const buffer = await file.arrayBuffer()
      const midi = parseMIDI(buffer)
      setParsedMIDI(midi)
      parsedMIDIRef.current = midi
      sortedTracksRef.current = midi.tracks.map(t => buildSortedNotes(t.notes))

      // Reset mute/solo
      setTrackMuteStates({})
      setTrackSoloStates({})
      muteRef.current = {}
      soloRef.current = {}

      // Configure visualization
      engineRef.current?.configure(midi)

      // Init audio
      if (!audioEngineRef.current) {
        audioEngineRef.current = new AudioEngine()
      }
      if (!schedulerRef.current) {
        schedulerRef.current = new Scheduler(audioEngineRef.current)
      }
      schedulerRef.current.setMIDI(midi)

      setLoadingState({ phase: 'loading-instruments' })
      await audioEngineRef.current.loadInstruments(midi, (p) => {
        setLoadingState({ phase: 'loading-instruments', progress: p })
      })

      setLoadingState({ phase: 'ready' })
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to parse MIDI file')
      setLoadingState({ phase: 'idle' })
    }
  }, [pause])

  const toggleMute = useCallback((track: number) => {
    setTrackMuteStates(prev => {
      const next = { ...prev, [track]: !prev[track] }
      muteRef.current = next
      schedulerRef.current?.setMuteStates(getEffectiveMuteStates())
      return next
    })
  }, [getEffectiveMuteStates])

  const toggleSolo = useCallback((track: number) => {
    setTrackSoloStates(prev => {
      const next = { ...prev, [track]: !prev[track] }
      soloRef.current = next
      schedulerRef.current?.setMuteStates(getEffectiveMuteStates())
      return next
    })
  }, [getEffectiveMuteStates])

  const setPerformanceMode = useCallback((enabled: boolean) => {
    setPerformanceModeState(enabled)
    localStorage.setItem('performanceMode', String(enabled))
    engineRef.current?.setPerformanceMode(enabled)
  }, [])

  return (
    <PlaybackContext.Provider value={{
      parsedMIDI,
      isPlaying,
      currentTime,
      duration: parsedMIDI?.duration ?? 0,
      loadingState,
      error,
      trackMuteStates,
      trackSoloStates,
      performanceMode,
      loadFile,
      play,
      pause,
      seek,
      toggleMute,
      toggleSolo,
      setPerformanceMode,
      setVisualizationEngine,
    }}>
      {children}
    </PlaybackContext.Provider>
  )
}
