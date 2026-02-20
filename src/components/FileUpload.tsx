import { useCallback, useRef, useState } from 'react'
import { usePlayback } from '../context/PlaybackContext'

export default function FileUpload() {
  const { loadFile, parsedMIDI, loadingState } = usePlayback()
  const inputRef = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)
  const [fileName, setFileName] = useState<string | null>(null)

  const handleFile = useCallback((file: File) => {
    setFileName(file.name)
    loadFile(file)
  }, [loadFile])

  const onDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    setDragging(false)
    const file = e.dataTransfer.files[0]
    if (file) handleFile(file)
  }, [handleFile])

  const onDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    setDragging(true)
  }, [])

  const onChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) handleFile(file)
  }, [handleFile])

  if (parsedMIDI && loadingState.phase === 'ready') {
    return (
      <div className="flex items-center gap-3">
        <span className="text-sm text-gray-400 truncate max-w-48">{fileName}</span>
        <button
          onClick={() => inputRef.current?.click()}
          className="text-sm px-3 py-1 rounded bg-gray-700 hover:bg-gray-600 transition-colors"
        >
          Change file
        </button>
        <input ref={inputRef} type="file" accept=".mid,.midi" className="hidden" onChange={onChange} />
      </div>
    )
  }

  return (
    <div
      onDrop={onDrop}
      onDragOver={onDragOver}
      onDragLeave={() => setDragging(false)}
      onClick={() => inputRef.current?.click()}
      className={`border-2 border-dashed rounded-lg p-8 text-center cursor-pointer transition-colors ${
        dragging ? 'border-blue-400 bg-blue-400/10' : 'border-gray-600 hover:border-gray-400'
      }`}
    >
      <p className="text-gray-300">Drag & drop a MIDI file here, or click to browse</p>
      <p className="text-sm text-gray-500 mt-1">.mid / .midi files up to 1MB</p>
      <input ref={inputRef} type="file" accept=".mid,.midi" className="hidden" onChange={onChange} />
    </div>
  )
}
