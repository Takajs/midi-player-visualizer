import { usePlayback } from '../context/PlaybackContext'

export default function TrackList() {
  const { parsedMIDI, trackMuteStates, trackSoloStates, toggleMute, toggleSolo } = usePlayback()

  if (!parsedMIDI) return null

  return (
    <div className="flex flex-wrap gap-2 max-h-40 overflow-y-auto p-1">
      {parsedMIDI.tracks.map((track, i) => (
        <div key={i} className="flex items-center gap-2 bg-gray-800/50 rounded px-3 py-1.5 text-sm">
          <span className="text-gray-300 truncate max-w-32" title={track.name}>{track.name}</span>
          <button
            onClick={() => toggleMute(i)}
            className={`px-2 py-0.5 rounded text-xs font-medium transition-colors ${
              trackMuteStates[i] ? 'bg-red-700 text-white' : 'bg-gray-700 text-gray-400 hover:bg-gray-600'
            }`}
          >
            M
          </button>
          <button
            onClick={() => toggleSolo(i)}
            className={`px-2 py-0.5 rounded text-xs font-medium transition-colors ${
              trackSoloStates[i] ? 'bg-yellow-600 text-white' : 'bg-gray-700 text-gray-400 hover:bg-gray-600'
            }`}
          >
            S
          </button>
        </div>
      ))}
    </div>
  )
}
