# MIDI Visualizer Player - Implementation Steps

Ordered implementation guide. Each step builds on the previous. Steps within a phase can sometimes be parallelized, but phases should be completed sequentially.

---

## Phase 0: Project Scaffolding

### 0.1 — Initialize Vite + React + TypeScript
- `npm create vite@latest . -- --template react-ts`
- Verify `tsconfig.json` has `strict: true`, `noImplicitAny: true`, `strictNullChecks: true`
- Confirm dev server runs: `npm run dev`

### 0.2 — Install & Configure Tailwind CSS
- Install Tailwind CSS v3+ with Vite plugin
- Configure `tailwind.config.js` with dark mode, content paths
- Set up base dark theme styles (dark background `#0a0a0f` or similar)

### 0.3 — Install Core Dependencies
```
npm install @tonejs/midi webaudiofont
```

### 0.4 — Create Project Directory Structure
Create the folder skeleton as defined in SPEC.md:
- `src/components/`, `src/context/`, `src/hooks/`
- `src/engine/`, `src/engine/shaders/`
- `src/audio/`, `src/midi/`, `src/types/`
- `public/instruments/`

### 0.5 — Define TypeScript Interfaces
Create `src/types/index.ts` with all core interfaces:
- `Note` (startTime, duration, pitch, velocity, track)
- `Track` (name, channel, notes, instrument/program, muted)
- `ParsedMIDI` (tracks, duration, tempoMap, lowestNote, highestNote, notePitches)
- `TempoChange` (time, bpm)
- `PlaybackState` (isPlaying, currentTime, file, volume, trackMuteStates)
- `NoteState` (active, fading, fadeProgress) — for visualization
- `VisualizationConfig` (bloomEnabled, fadeOutMs, etc.)

**Deliverable**: Empty app runs, dark-themed, all types defined, all folders exist.

---

## Phase 1: MIDI Parsing & Data Layer

### 1.1 — MIDI Parser Wrapper
Create `src/midi/parser.ts`:
- Accept a `File` or `ArrayBuffer` input
- Use `@tonejs/midi` to parse (`new Midi(arrayBuffer)`)
- Convert to internal `ParsedMIDI` format:
  - Map each `midi.tracks[i]` to a `Track` with its `notes` array
  - Extract track names from metadata (fall back to "Track N")
  - Extract instrument/program numbers from `track.instrument.number`
  - Compute `lowestNote`, `highestNote` across all tracks
  - Build `notePitches` (sorted unique pitch set)
  - Extract `tempoMap` from `midi.header.tempos`
  - Compute total `duration` from latest note end time

### 1.2 — Seek Index Builder
Create `src/midi/seekIndex.ts`:
- For each track, build a time-sorted array of notes (sorted by `startTime`)
- Expose `findActiveNotes(trackNotes, time)`:
  - Binary search to find the first note where `startTime + duration >= time`
  - Scan forward to collect all notes where `startTime <= time < startTime + duration`
  - Return array of currently-active notes at the given time
- Expose `findUpcomingNotes(trackNotes, time, lookaheadMs)`:
  - Binary search to find notes starting in `[time, time + lookaheadMs]`

### 1.3 — File Validation
In the parser:
- Check file size (reject > 1MB before parsing)
- Validate MIDI header (catch `@tonejs/midi` parse errors gracefully)
- Handle empty files (no notes found → specific error message)
- Handle corrupt data (try/catch around parsing, return partial results + warnings)

### 1.4 — File Upload Hook
Create `src/hooks/useMIDIParser.ts`:
- Accept file from input/drag-drop
- Validate file size
- Parse with ArrayBuffer via FileReader
- Return `{ parsedMIDI, isLoading, error, warnings }`

**Deliverable**: Can upload a MIDI file and see parsed data logged to console (track names, note counts, duration, pitch range).

---

## Phase 2: WebGL Rendering Engine (Core)

### 2.1 — WebGL Context Setup
Create `src/engine/WebGLContext.ts`:
- Request WebGL2 context from canvas
- If WebGL2 unavailable, fall back to WebGL1 (set `isWebGL2` flag)
- Handle context loss event: `canvas.addEventListener('webglcontextlost', ...)`
- Handle context restored: re-initialize all GL resources
- Set up viewport, enable blending (`gl.BLEND`, `gl.SRC_ALPHA`, `gl.ONE_MINUS_SRC_ALPHA`)

### 2.2 — Shader Compilation Utility
Create `src/engine/ShaderProgram.ts`:
- Compile vertex + fragment shader from GLSL source strings
- Link program, cache uniform/attribute locations
- Provide `setUniform(name, value)` helper for common types (float, vec2, vec3, vec4, mat4, sampler2D)
- Error logging with shader compilation errors (show GLSL line numbers)

### 2.3 — Note Quad Shaders
Create `src/engine/shaders/note.vert.glsl` and `note.frag.glsl`:

**Vertex shader**:
- Accepts per-vertex quad corners (a unit quad: 2 triangles)
- Per-instance attributes (WebGL2): `a_position` (vec2: x, y in grid), `a_color` (vec3: RGB from pitch), `a_alpha` (float: velocity × fade)
- For WebGL1 fallback: these are per-vertex in a dynamic VBO
- Uniform: `u_projection` (orthographic matrix mapping grid to clip space)
- Output: `v_color`, `v_alpha` to fragment shader

**Fragment shader**:
- Output: `vec4(v_color * v_alpha, v_alpha)` — premultiplied alpha
- Bright enough to feed into the bloom pass

### 2.4 — Note Renderer (Instanced + VBO Fallback)
Create `src/engine/NoteRenderer.ts`:
- **Grid layout calculation**:
  - Given `lowestNote`, `highestNote`, `trackCount`: compute cell width/height in normalized coordinates
  - Each cell position: `x = (pitch - lowestNote) / pitchRange`, `y = trackIndex / trackCount`
- **Instance buffer** (WebGL2 path):
  - Create a static VBO for a unit quad (6 vertices for 2 triangles)
  - Create a dynamic instance VBO for per-note data: `[x, y, r, g, b, alpha]` per active note
  - Use `gl.vertexAttribDivisor()` for instance attributes
  - Single `gl.drawArraysInstanced()` call
- **Dynamic VBO** (WebGL1 fallback):
  - Build a single VBO each frame with all note quads (6 vertices per note)
  - Single `gl.drawArrays()` call
- **Pitch-to-color mapping**:
  - MIDI 0-42 → red hues (HSL: H=0-30)
  - MIDI 42-84 → yellow/green hues (HSL: H=30-180)
  - MIDI 84-127 → blue/cyan hues (HSL: H=180-270)
  - Convert HSL to RGB for shader input
- **Update method**: `updateNotes(activeNotes: ActiveNote[])` — rebuild instance buffer each frame

### 2.5 — Visualization Engine (Main Class)
Create `src/engine/VisualizationEngine.ts`:
- Constructor: accepts `HTMLCanvasElement`, initializes WebGLContext, ShaderProgram, NoteRenderer
- **Public API** (called by React via ref):
  - `configure(parsedMIDI: ParsedMIDI)` — set up grid dimensions, pitch range
  - `updateActiveNotes(notes: ActiveNote[])` — current notes to display (with fade states)
  - `setTrackMuteStates(states: Record<number, boolean>)` — dim muted tracks
  - `resize(width: number, height: number)` — handle canvas resize
  - `setPerformanceMode(enabled: boolean)` — toggle bloom on/off
  - `destroy()` — clean up GL resources
- **Render loop**:
  - `requestAnimationFrame` driven
  - Each frame: clear → render notes to screen (bloom added in Phase 3)
  - Track FPS for performance mode toggle info

### 2.6 — React Visualizer Component
Create `src/components/Visualizer.tsx`:
- Render a `<canvas>` element, full-width within its container
- On mount: create `VisualizationEngine` instance, store in ref
- On unmount: call `engine.destroy()`
- ResizeObserver to call `engine.resize()` on container size changes
- Expose engine ref so parent components can call `updateActiveNotes()` etc.

**Deliverable**: Canvas renders a static grid with colored squares (hardcoded test data). Squares glow with correct pitch colors. Resize works.

---

## Phase 3: Bloom Post-Processing

### 3.1 — Framebuffer Object (FBO) Management
Add to `VisualizationEngine` or create helper:
- Create FBOs with attached color textures for:
  1. **Scene FBO**: Full resolution, notes rendered here
  2. **Bright pass FBO**: Same or half resolution, brightness extraction
  3. **Blur ping-pong FBOs** (2x): Half or quarter resolution, for horizontal and vertical blur passes
- On resize: recreate all FBOs at appropriate resolutions
- Helper: `createFBO(width, height)` → `{ framebuffer, texture }`

### 3.2 — Bloom Shaders
Create shader files:

**`bloom.frag.glsl`** (brightness extraction):
- Sample scene texture
- Output only pixels above a brightness threshold (e.g., `luminance > 0.3`)
- This isolates the bright note glows for blurring

**`blur.frag.glsl`** (gaussian blur):
- 9-tap or 13-tap gaussian kernel
- Uniform `u_direction` (vec2): `(1/width, 0)` for horizontal, `(0, 1/height)` for vertical
- Two-pass separable blur for efficiency

**`composite.frag.glsl`** (final compositing):
- Sample original scene texture + blurred bloom texture
- Additive blend: `output = scene + bloom * bloomIntensity`
- Uniform `u_bloomIntensity` (float, ~0.6-1.0)

### 3.3 — Bloom Pass Pipeline
Create `src/engine/BloomPass.ts`:
- Orchestrates the multi-pass bloom:
  1. Bind scene FBO → render notes (via NoteRenderer)
  2. Bind bright pass FBO → render fullscreen quad with bloom extraction shader, sampling scene texture
  3. Bind blur FBO A → render fullscreen quad with horizontal blur, sampling bright pass
  4. Bind blur FBO B → render fullscreen quad with vertical blur, sampling blur A
  5. (Optional: repeat blur passes for wider glow)
  6. Bind default framebuffer (screen) → render fullscreen quad with composite shader, sampling scene + blur B
- **Performance mode**: skip steps 2-5, render scene directly to screen

### 3.4 — Fullscreen Quad Helper
- Utility to render a fullscreen triangle or quad for post-processing passes
- Static VBO created once, reused for all screen-space passes

**Deliverable**: Notes render with visible bloom glow. Toggle performance mode to see with/without bloom. Glow intensity scales with note alpha (velocity).

---

## Phase 4: Note Animation & Timing

### 4.1 — Note State Manager
Create a note state tracking system (can be part of the playback hook or a separate module):
- For each currently-relevant note, track:
  - `state`: `'active'` (note is ON) or `'fading'` (note ended, in fade-out)
  - `fadeStartTime`: when the note ended (for fade-out calculation)
- **Each frame** (driven by current playback time):
  1. Scan the seek index to find notes where `startTime <= currentTime < startTime + duration` → mark as `active`
  2. Notes that were active last frame but aren't anymore → transition to `fading`, record `fadeStartTime = currentTime`
  3. Fading notes: compute `fadeProgress = (currentTime - fadeStartTime) / FADE_OUT_MS`
  4. Remove notes where `fadeProgress >= 1.0` (fully faded)
  5. Compute per-note alpha: active = `velocity / 127`, fading = `(velocity / 127) * (1 - fadeProgress)`

### 4.2 — Animation Frame Loop Integration
- The `VisualizationEngine` runs its own rAF loop
- Each frame, it calls a callback to get the current set of `ActiveNote[]` with their computed alphas
- The React bridge hook provides this callback, sourcing time from the audio engine

### 4.3 — Muted Track Dimming
- Muted tracks: multiply all note alphas in that track by `0.15` (dim but visible)
- Solo mode: only un-muted tracks get full alpha

**Deliverable**: With hardcoded time progression, notes light up and fade out correctly. Muting dims tracks visually.

---

## Phase 5: Audio Engine

### 5.1 — Instrument Loader
Create `src/audio/InstrumentLoader.ts`:
- Given a list of GM program numbers (from MIDI parsing), load the corresponding WebAudioFont instrument JS files from `/public/instruments/`
- WebAudioFont instruments are JS files that define `_tone_` variables with waveform data
- Load via dynamic `<script>` tag injection or `fetch()` + `eval()`
  - Prefer `fetch()` + function constructor for better error handling
- Track loading progress: emit `{ loaded: number, total: number, currentName: string }`
- Cache loaded instruments (don't reload on second file upload if same instruments needed)

### 5.2 — WebAudioFont Instrument File Setup
- Identify which WebAudioFont instrument JS files correspond to GM program numbers
- Create a mapping file `src/audio/instrumentMap.ts`:
  - Maps GM program number (0-127) to WebAudioFont filename
  - Maps GM percussion (channel 10 key numbers) to percussion instrument filename
- Copy needed instrument files to `public/instruments/` (start with a common subset, add more as needed)
- Alternatively, load from WebAudioFont's CDN URLs as a fallback

### 5.3 — Audio Engine Core
Create `src/audio/AudioEngine.ts`:
- Create `AudioContext` (handle Safari's `webkitAudioContext`)
- Resume context on user gesture (browser autoplay policy)
- Initialize `WebAudioFont.Player` with the AudioContext
- **Public API**:
  - `loadInstruments(programs: number[])` → Promise (sequential with progress callback)
  - `noteOn(program, pitch, velocity, time)` → voice envelope reference
  - `noteOff(envelope, time)` — release note at scheduled time
  - `stopAll()` — cancel all playing notes immediately
  - `getCurrentTime()` → `audioContext.currentTime` (source of truth)
  - `setTrackMuted(trackIndex, muted)` — mute/unmute per track
  - `destroy()` — close AudioContext

### 5.4 — Lookahead Scheduler
Create `src/audio/Scheduler.ts`:
- Maintains a scheduling cursor: `nextNoteTime` per track
- Each frame (called from rAF or setInterval at ~25ms):
  1. Get `audioContext.currentTime`
  2. Compute lookahead window: `[currentTime, currentTime + LOOKAHEAD_MS]` (LOOKAHEAD_MS = 200-500)
  3. For each track (if not muted):
     - Use seek index's `findUpcomingNotes()` to find notes starting in the window
     - For each unscheduled note: call `audioEngine.noteOn()` at `note.startTime`, `audioEngine.noteOff()` at `note.startTime + note.duration`
     - Track scheduled note IDs to avoid double-scheduling
  4. Advance cursor past the window
- **On seek**:
  1. Call `audioEngine.stopAll()`
  2. Reset all cursors to the seek position
  3. Clear scheduled note tracking
  4. Find currently-active notes (binary search) and trigger them immediately
  5. Resume scheduling from the new position

### 5.5 — Audio Engine Hook
Create `src/hooks/useAudioEngine.ts`:
- Initialize AudioEngine on mount
- Expose: `loadInstruments()`, `play()`, `pause()`, `seek()`, `getCurrentTime()`
- Handle AudioContext resume on user interaction
- Clean up on unmount

**Deliverable**: Upload a MIDI file, load instruments (with progress), press play, and hear audio. Pause/resume works. No visualization sync yet.

---

## Phase 6: Playback Orchestration & Sync

### 6.1 — Playback Context
Create `src/context/PlaybackContext.tsx`:
- Global state:
  - `parsedMIDI: ParsedMIDI | null`
  - `isPlaying: boolean`
  - `currentTime: number` (updated each frame from audioContext)
  - `trackMuteStates: Record<number, boolean>`
  - `loadingState: { phase: 'idle' | 'parsing' | 'loading-instruments' | 'ready', progress?: { loaded: number, total: number, name: string } }`
- Actions: `loadFile()`, `play()`, `pause()`, `seek(time)`, `toggleMute(track)`, `toggleSolo(track)`

### 6.2 — Playback Orchestration Hook
Create `src/hooks/usePlayback.ts`:
- Bridges AudioEngine, Scheduler, and VisualizationEngine
- **Play**:
  1. Resume AudioContext
  2. Start Scheduler
  3. Start rAF loop that each frame:
     - Gets `currentTime` from AudioEngine
     - Computes active notes (via seek index) with fade states
     - Passes `ActiveNote[]` to VisualizationEngine
     - Updates PlaybackContext's `currentTime` for UI (timeline)
- **Pause**:
  1. Stop Scheduler
  2. Stop all audio notes
  3. Stop rAF loop
  4. Keep current visualization state frozen
- **Seek**:
  1. Pause everything
  2. Scheduler.seek(newTime)
  3. Compute notes active at newTime → update visualization immediately
  4. If was playing, resume

### 6.3 — Visualizer Bridge Hook
Create `src/hooks/useVisualizerBridge.ts`:
- Connects PlaybackContext state to the VisualizationEngine ref
- When `parsedMIDI` changes: call `engine.configure(parsedMIDI)`
- Each frame during playback: compute active notes, call `engine.updateActiveNotes()`
- When mute states change: call `engine.setTrackMuteStates()`

**Deliverable**: Full audio-visual sync. Play a MIDI file and see notes light up in time with audio. Pause freezes both. Seek jumps both to new position.

---

## Phase 7: UI Components

### 7.1 — File Upload Component
`src/components/FileUpload.tsx`:
- Drag-and-drop zone with dashed border, centered text
- Click to open file picker (accept `.mid`, `.midi`)
- On drop/select: validate size, call `loadFile()` from PlaybackContext
- Show error messages for invalid files
- After load: collapse to a small "Change file" button + filename display

### 7.2 — Loading Progress Component
`src/components/LoadingProgress.tsx`:
- Subscribe to `loadingState` from PlaybackContext
- Show current phase: "Parsing MIDI..." → "Loading Piano (1/4)..." → "Ready"
- Progress bar showing loaded/total instruments
- Appears overlay on the visualizer area during loading

### 7.3 — Playback Controls Component
`src/components/PlaybackControls.tsx`:
- Play/Pause button (toggle)
- Disabled while `loadingState !== 'ready'`
- Spacebar keyboard shortcut for play/pause
- Visual feedback: pulsing outline during playback (Tailwind animation)

### 7.4 — Timeline Component
`src/components/Timeline.tsx`:
- Horizontal progress bar showing `currentTime / duration`
- Click anywhere to seek to that position
- Drag scrubber for continuous seeking
- Time display: `currentTime` / `duration` formatted as `M:SS`
- Hover preview: show time at cursor position
- Debounce rapid seeks: only process the latest seek position

### 7.5 — Track List Component
`src/components/TrackList.tsx`:
- List of all tracks with:
  - Track name (from MIDI metadata or "Track N")
  - Instrument name (from GM program number)
  - Mute toggle (checkbox or icon button)
  - Solo toggle (checkbox or icon button)
- Solo logic: when any track is soloed, only soloed tracks play. Multiple solos allowed.
- Mute/solo changes update both audio and visualization in real time

### 7.6 — App Layout
`src/components/App.tsx`:
- Dark theme container
- Top bar: file upload + playback controls
- Below: timeline scrubber (full width)
- Center (main area): Visualizer canvas (fills available space)
- Bottom or sidebar: Track list with mute/solo
- Mobile: stack vertically, track list collapsible

**Deliverable**: Complete, functional UI. All controls work. Responsive on desktop and mobile.

---

## Phase 8: Polish & Edge Cases

### 8.1 — Performance Mode Toggle
- Add a settings icon/button in the UI
- Toggle: "Performance Mode" — disables bloom, uses simple additive blending
- Persisted in localStorage

### 8.2 — WebGL Context Loss Recovery
In `VisualizationEngine`:
- Listen for `webglcontextlost` event → pause rendering, show message
- Listen for `webglcontextrestored` → reinitialize all GL resources (shaders, FBOs, buffers), resume rendering
- Re-send current note data to the engine after recovery

### 8.3 — AudioContext Autoplay Policy
- On first user interaction (click/tap), call `audioContext.resume()`
- Show a "Click to enable audio" overlay if context is suspended
- Handle gracefully across browsers (Chrome, Safari, Firefox have different policies)

### 8.4 — Error Boundaries
- React error boundary around the main app
- Catch WebGL initialization failures → show "WebGL not supported" message
- Catch AudioContext failures → show "Web Audio not supported" message
- Catch MIDI parse errors → show specific error message with option to try another file

### 8.5 — Rapid Seek Debouncing
- During timeline drag, debounce seek operations
- Cancel previous pending scheduler updates
- Only process the most recent seek position when drag ends or after ~50ms idle

### 8.6 — Memory Cleanup
- When loading a new file:
  - Stop playback
  - Destroy all audio nodes
  - Clear visualization state
  - Clear seek indices
  - Only then parse and load the new file
- When unmounting: full cleanup of AudioContext, WebGL context, rAF loops

### 8.7 — Mobile Optimizations
- Touch event handling for timeline scrubber (touchstart/touchmove/touchend)
- Larger hit targets for all interactive elements (44px+ minimum)
- Prevent page scroll when interacting with canvas/timeline
- Test on iOS Safari and Chrome Mobile

**Deliverable**: App handles edge cases gracefully. No crashes on context loss, corrupt files, or rapid user interaction.

---

## Phase 9: Build & Deploy

### 9.1 — Vite Build Configuration
- Configure GLSL imports (use `vite-plugin-glsl` or raw string imports for `.glsl` files)
- Ensure `public/instruments/` files are copied to build output
- Optimize bundle: check that WebAudioFont instruments are NOT bundled (they're loaded on demand from public/)

### 9.2 — Static Site Deployment
- Configure for GitHub Pages or Vercel
- Set correct base path in `vite.config.ts` if using GitHub Pages subdirectory
- Verify all assets load correctly from deployed URL

### 9.3 — Final Testing Checklist
- [ ] Upload various MIDI files (simple, complex, many tracks, single track, percussion-heavy)
- [ ] Play/pause/seek works without audio artifacts
- [ ] Visualization syncs with audio
- [ ] Track mute/solo works for both audio and visuals
- [ ] Mobile layout works and controls are usable
- [ ] Performance mode toggle works
- [ ] Error messages display for invalid files
- [ ] Context loss recovery works (simulate by backgrounding tab)
- [ ] No memory leaks during extended playback (check DevTools heap)
- [ ] Works on Chrome, Firefox, Safari, Edge

**Deliverable**: Deployed, working application accessible via URL.

---

## Dependency Summary

| Package | Purpose | Approx Size |
|---------|---------|-------------|
| `react`, `react-dom` | UI framework | ~40KB |
| `@tonejs/midi` | MIDI file parsing | ~15KB |
| `webaudiofont` | Audio synthesis + instrument data | ~20KB (core) |
| `tailwindcss` | Styling | Dev dependency only |
| `vite-plugin-glsl` | GLSL shader imports | Dev dependency only |

Total client bundle (excluding on-demand instruments): ~100-150KB gzipped.

---

## Risk Areas & Mitigations

| Risk | Impact | Mitigation |
|------|--------|------------|
| WebGL shader bugs (silent failures) | Blank canvas, wrong colors | Test shaders incrementally. Use `gl.getError()` aggressively during dev. |
| WebAudioFont timing drift | Audio/visual desync | Use `audioContext.currentTime` as single source of truth. Never use `Date.now()` for scheduling. |
| Large MIDI files (10k+ notes) | Slow seek, frame drops | Binary search index. Instance rendering. Profile early. |
| Browser autoplay policy blocks audio | No sound on first play | Show "Click to enable audio" overlay. Resume context on first gesture. |
| Safari WebGL2 quirks | Rendering issues on Safari | Test fallback path early. Safari has partial WebGL2 support — test instanced rendering. |
| Memory leaks from orphaned audio nodes | Increasing memory over time | Explicit cleanup on seek/stop. Periodic audit of active nodes. |
