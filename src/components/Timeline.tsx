import { useRef, useCallback, useState } from 'react'
import { usePlayback } from '../context/PlaybackContext'

function formatTime(seconds: number): string {
  const m = Math.floor(seconds / 60)
  const s = Math.floor(seconds % 60)
  return `${m}:${s.toString().padStart(2, '0')}`
}

export default function Timeline() {
  const { currentTime, duration, seek, parsedMIDI } = usePlayback()
  const barRef = useRef<HTMLDivElement>(null)
  const [hoverTime, setHoverTime] = useState<number | null>(null)
  const [dragging, setDragging] = useState(false)

  const getTimeFromEvent = useCallback((clientX: number): number => {
    const bar = barRef.current
    if (!bar || !duration) return 0
    const rect = bar.getBoundingClientRect()
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width))
    return ratio * duration
  }, [duration])

  const onPointerDown = useCallback((e: React.PointerEvent) => {
    if (!parsedMIDI) return
    e.preventDefault()
    setDragging(true)
    ;(e.target as HTMLElement).setPointerCapture(e.pointerId)
    seek(getTimeFromEvent(e.clientX))
  }, [parsedMIDI, seek, getTimeFromEvent])

  const onPointerMove = useCallback((e: React.PointerEvent) => {
    const time = getTimeFromEvent(e.clientX)
    setHoverTime(time)
    if (dragging) {
      seek(time)
    }
  }, [dragging, seek, getTimeFromEvent])

  const onPointerUp = useCallback(() => {
    setDragging(false)
  }, [])

  const progress = duration > 0 ? (currentTime / duration) * 100 : 0

  return (
    <div className="flex items-center gap-3 w-full">
      <span className="text-sm text-gray-400 w-12 text-right font-mono">{formatTime(currentTime)}</span>
      <div
        ref={barRef}
        className="flex-1 h-3 bg-gray-800 rounded-full cursor-pointer relative group"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerLeave={() => { setHoverTime(null); setDragging(false) }}
      >
        <div
          className="h-full bg-blue-500 rounded-full transition-none"
          style={{ width: `${progress}%` }}
        />
        {/* Scrubber thumb */}
        <div
          className="absolute top-1/2 -translate-y-1/2 w-4 h-4 bg-white rounded-full shadow-lg opacity-0 group-hover:opacity-100 transition-opacity"
          style={{ left: `calc(${progress}% - 8px)` }}
        />
        {/* Hover time preview */}
        {hoverTime !== null && (
          <div
            className="absolute -top-8 -translate-x-1/2 text-xs bg-gray-700 px-2 py-1 rounded font-mono"
            style={{ left: `${(hoverTime / (duration || 1)) * 100}%` }}
          >
            {formatTime(hoverTime)}
          </div>
        )}
      </div>
      <span className="text-sm text-gray-400 w-12 font-mono">{formatTime(duration)}</span>
    </div>
  )
}
