import { usePlayback } from '../context/PlaybackContext'

export default function LoadingProgress() {
  const { loadingState } = usePlayback()

  if (loadingState.phase === 'idle' || loadingState.phase === 'ready') return null

  return (
    <div className="absolute inset-0 flex items-center justify-center bg-black/70 z-10">
      <div className="text-center">
        {loadingState.phase === 'parsing' && (
          <p className="text-gray-300">Parsing MIDI...</p>
        )}
        {loadingState.phase === 'loading-instruments' && loadingState.progress && (
          <>
            <p className="text-gray-300 mb-2">
              Loading {loadingState.progress.name} ({loadingState.progress.loaded}/{loadingState.progress.total})
            </p>
            <div className="w-64 h-2 bg-gray-700 rounded-full overflow-hidden">
              <div
                className="h-full bg-blue-500 transition-all duration-200"
                style={{ width: `${(loadingState.progress.loaded / loadingState.progress.total) * 100}%` }}
              />
            </div>
          </>
        )}
      </div>
    </div>
  )
}
