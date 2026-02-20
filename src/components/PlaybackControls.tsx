import { useEffect } from 'react'
import { usePlayback } from '../context/PlaybackContext'

export default function PlaybackControls() {
  const { isPlaying, play, pause, loadingState, parsedMIDI } = usePlayback()
  const ready = loadingState.phase === 'ready' && parsedMIDI !== null

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.code === 'Space' && ready) {
        e.preventDefault()
        isPlaying ? pause() : play()
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [isPlaying, play, pause, ready])

  return (
    <button
      onClick={() => isPlaying ? pause() : play()}
      disabled={!ready}
      className={`px-5 py-2 rounded-lg font-medium transition-all ${
        ready
          ? isPlaying
            ? 'bg-yellow-600 hover:bg-yellow-500 animate-pulse'
            : 'bg-green-600 hover:bg-green-500'
          : 'bg-gray-700 text-gray-500 cursor-not-allowed'
      }`}
    >
      {isPlaying ? 'Pause' : 'Play'}
    </button>
  )
}
