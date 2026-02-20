import { useRef, useEffect } from 'react'
import { VisualizationEngine } from '../engine/VisualizationEngine'
import { usePlayback } from '../context/PlaybackContext'

export default function Visualizer() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const engineRef = useRef<VisualizationEngine | null>(null)
  const { setVisualizationEngine, parsedMIDI, performanceMode } = usePlayback()

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    const engine = new VisualizationEngine(canvas)
    engineRef.current = engine
    setVisualizationEngine(engine)

    // ResizeObserver for responsive canvas
    const container = containerRef.current!
    const observer = new ResizeObserver(entries => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect
        const dpr = window.devicePixelRatio || 1
        engine.resize(Math.floor(width * dpr), Math.floor(height * dpr))
        canvas.style.width = width + 'px'
        canvas.style.height = height + 'px'
      }
    })
    observer.observe(container)

    return () => {
      observer.disconnect()
      engine.destroy()
      engineRef.current = null
      setVisualizationEngine(null)
    }
  }, [setVisualizationEngine])

  useEffect(() => {
    if (parsedMIDI && engineRef.current) {
      engineRef.current.configure(parsedMIDI)
    }
  }, [parsedMIDI])

  useEffect(() => {
    engineRef.current?.setPerformanceMode(performanceMode)
  }, [performanceMode])

  return (
    <div ref={containerRef} className="w-full flex-1 min-h-0 relative">
      <canvas ref={canvasRef} className="block" />
    </div>
  )
}
