import { PlaybackProvider, usePlayback } from '../context/PlaybackContext'
import FileUpload from './FileUpload'
import PlaybackControls from './PlaybackControls'
import Timeline from './Timeline'
import Visualizer from './Visualizer'
import TrackList from './TrackList'
import LoadingProgress from './LoadingProgress'

function AppContent() {
  const { error, parsedMIDI, performanceMode, setPerformanceMode } = usePlayback()

  return (
    <div className="h-screen flex flex-col bg-[#0a0a0f] text-white">
      {/* Top bar */}
      <div className="flex items-center gap-4 px-4 py-3 border-b border-gray-800 flex-shrink-0">
        <h1 className="text-lg font-semibold hidden sm:block">MIDI Visualizer</h1>
        <FileUpload />
        <PlaybackControls />
        <div className="ml-auto">
          <button
            onClick={() => setPerformanceMode(!performanceMode)}
            className={`text-xs px-2 py-1 rounded transition-colors ${
              performanceMode ? 'bg-orange-700 text-white' : 'bg-gray-800 text-gray-500 hover:text-gray-300'
            }`}
            title="Performance Mode - disables bloom effects"
          >
            Perf
          </button>
        </div>
      </div>

      {/* Timeline */}
      {parsedMIDI && (
        <div className="px-4 py-2 border-b border-gray-800 flex-shrink-0">
          <Timeline />
        </div>
      )}

      {/* Error */}
      {error && (
        <div className="px-4 py-2 bg-red-900/50 text-red-300 text-sm flex-shrink-0">
          {error}
        </div>
      )}

      {/* Visualizer */}
      <div className="flex-1 min-h-0 relative">
        <LoadingProgress />
        <Visualizer />
      </div>

      {/* Track list */}
      {parsedMIDI && (
        <div className="px-4 py-2 border-t border-gray-800 flex-shrink-0">
          <TrackList />
        </div>
      )}
    </div>
  )
}

export default function App() {
  return (
    <PlaybackProvider>
      <AppContent />
    </PlaybackProvider>
  )
}
