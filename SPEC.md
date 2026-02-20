# MIDI Visualizer Player - Product Specification

## Project Overview

A web-based MIDI visualizer and player that allows users to:
1. Upload MIDI files
2. Play them back with Web Audio synthesis
3. Watch animations in real time based on note data
4. Visualize music using a track-by-note-pitch grid with velocity-responsive glowing effects

This is a rich, interactive music visualization tool targeting musicians, producers, and music enthusiasts on both desktop and mobile browsers.

---

## Core Features

### 1. MIDI File Upload & Parsing
- **File Input**: Allow users to drag-and-drop or click to upload MIDI files
- **File Size Limit**: 1MB maximum (covers 99% of real-world MIDI files)
- **Error Handling**:
  - Strict validation for required note data (note on/off events)
  - Lenient parsing for metadata and control messages (skip gracefully if unsupported)
  - Clear error messages for corrupt or invalid files
- **Supported MIDI Features**:
  - Note on/off events with velocity
  - Multiple tracks (unlimited)
  - Tempo changes and time signature variations
  - Control change (CC) messages (sustain pedal, modulation, etc.)
  - Meta events (track names, if available)

### 2. Visualization: Track-by-Note Grid

#### Grid Layout
- **Y-Axis (Vertical)**: One horizontal track row per MIDI track
  - Tracks stack vertically with equal height allocation or proportional based on content
  - Support vertical scrolling for files with many tracks (50+)

- **X-Axis (Horizontal)**: Note pitch range (C0 to B8, or adaptive range)
  - Automatically determine the lowest and highest notes across ALL tracks in the entire MIDI file
  - Allocate equal width to each note in the playable range
  - All tracks use the same pitch scale (even if a track doesn't play the lowest/highest note)
  - Example: If MIDI has lowest note = A1 and highest = C8, all tracks display from A1 to C8

#### Visual Effects
- **Glow Effect**: Each note displays as a glowing square/region when played
  - Brightness/opacity scales with velocity (soft notes dim, loud notes bright)
  - Per-pitch color spectrum: low notes (red) → mid notes (yellow) → high notes (blue)
  - Glow animates smoothly during the note's duration
  - **Snappy fade-out (200-300ms)** when note ends — responsive, rhythmic feel
  - Multi-pass bloom post-processing: render to FBO → downsample → gaussian blur (H+V) → additive composite

#### Visualization Model: Live Dashboard
- **Live-only view**: The grid shows only currently-active notes as glowing cells. No time axis, no piano roll.
  - X-axis = pitch (chromatic), Y-axis = tracks. Like a light show / frequency analyzer.
- **Continuous Background**: Tracks and grid remain visible at all times with their current glow states
- **Note-Triggered Effects**: When a note starts, its glow brightens/animates in (discrete trigger)
- **State Persistence**: Active notes maintain their glow until the note ends, then fade out (200-300ms)
- **Percussion**: Channel 10 (drums) treated identically to pitched instruments — no special handling

### 3. Audio Synthesis

#### Engine
- **WebAudioFont**: JavaScript-encoded instrument definitions using Web Audio API
  - GM instrument data files stored in `/public/instruments/`, loaded on demand
  - On file upload: parse MIDI → identify which programs/instruments are used → load only those
  - ~200KB-2MB per instrument, works fully offline once loaded
- **Instrument Loading**: On-demand per file
  - Sequential loading with progress feedback: "Loading Piano (1/4)... Loading Strings (2/4)..."
  - Play button disabled until all required instruments are loaded

#### Polyphony
- Support unlimited polyphonic voices (subject to browser memory/CPU limits)
- Graceful degradation if browser reaches resource limits (oldest voices may be cut)
- Monitor memory usage but don't enforce hard caps

#### Tempo & Timing
- **Sample-Accurate Timing**: Synchronize animations and audio with Web Audio API sample clock
- **Dynamic Tempo**: Honor tempo changes in MIDI (not just constant BPM)
- **Playback Speed**: (Deferred for v2) Future feature to add playback speed multiplier

### 4. Playback Controls

#### Required for v1
- **Play/Pause**: Start and pause playback
- **Timeline Scrubbing**: Free seeking to any position in the song
  - User clicks/drags on timeline to jump to any time
  - Visual timeline indicator shows current playback position
  - Playback scrubbing updates both audio and visualization in sync

#### Seeking Behavior
- **Pre-Buffer Strategy**: When seeking, pre-load 100-500ms before the target position
  - This allows notes that are sustaining from before the seek point to continue naturally
  - Avoid abrupt cutoffs or awkward note restarts
- **State Management on Seek**:
  - Stop all currently playing Web Audio nodes
  - Reset synth state
  - Calculate which notes should be active at the new position
  - Restart playback with proper pre-buffered state

#### Future Controls (v2+)
- Tempo multiplier (0.5x to 2x)
- Volume control (global or per-track)
- Note name display (e.g., "C4", "D#5")
- Visual timeline with time/bar display
- Piano roll visualization mode (switchable)

### 5. Track Management

#### Display & Organization
- **Track List**: Display all tracks with their names (from MIDI metadata if available)
- **Track Filtering**: Allow muting/soloing individual tracks
  - Mute: Silence track audio, dim visualization for that track
  - Solo: Play only selected track(s)
  - Both features update audio and visualization in real time

#### Multi-Track Scaling
- Stack all tracks vertically with independent visual rows
- Use scrolling if there are many tracks (50+)
- Each track maintains its own color/pitch grid

---

## Technical Architecture

### Technology Stack
- **Framework**: React 18+ (hooks, functional components)
- **Language**: TypeScript with `strict: true` (noImplicitAny, strictNullChecks)
- **Package Manager**: npm
- **Build Tool**: Vite (fast, modern, good for Canvas/WebGL projects)

- **Rendering**: Raw WebGL + custom GLSL shaders
  - No wrapper library (no PixiJS, no Three.js) — direct WebGL2 with WebGL1 fallback
  - Custom multi-pass bloom shader pipeline for glow effects
  - **Draw strategy**: Hybrid — instanced rendering (WebGL2) with dynamic vertex buffer fallback (WebGL1)
  - Handle thousands of glowing squares via single-draw-call batching

- **Audio**: WebAudioFont (Web Audio API + JS-encoded instruments)
  - On-demand instrument loading from `/public/instruments/`
  - Lookahead window scheduling (~200-500ms ahead of current time)
  - Voice management via WebAudioFont API

- **MIDI Parsing**: `@tonejs/midi`
  - TypeScript-native, handles tempo maps and tick-to-second conversion
  - Clean API: `midi.tracks[i].notes` gives `{time, duration, midi, velocity}`

- **React + WebGL Integration**: Imperative engine via ref
  - WebGL visualization engine is a plain TypeScript class (`VisualizationEngine`)
  - React owns the `<canvas>` element, passes data via ref methods (`setNotes()`, `setTime()`)
  - Engine runs its own `requestAnimationFrame` loop, decoupled from React renders

- **State Management**: React Context API + local useState
  - Global state: currentFile, playbackState, tracks, visualizationMode
  - Local state: sliders, UI toggles, scroll position

- **Styling**: Tailwind CSS
  - Mobile-first responsive design
  - Touch-friendly controls (larger hit targets)
  - Dark theme by default

- **Deployment**: Static site (GitHub Pages / Vercel)
  - Pure client-side app, no server needed

### Data Structures

#### ParsedMIDI
```typescript
interface Note {
  startTime: number; // seconds
  duration: number; // seconds
  pitch: number; // 0-127 (MIDI note number)
  velocity: number; // 0-127
  track: number; // which track this note belongs to
}

interface Track {
  name: string;
  channel: number;
  notes: Note[];
  muted: boolean;
}

interface ParsedMIDI {
  tracks: Track[];
  duration: number; // total duration in seconds
  tempoMap: TempoChange[]; // list of tempo changes (time, BPM)
  lowestNote: number; // MIDI pitch of lowest note in entire file
  highestNote: number; // MIDI pitch of highest note in entire file
  notePitches: number[]; // sorted array of unique pitches used
}

interface TempoChange {
  time: number; // seconds
  bpm: number;
}
```

#### PlaybackState
```typescript
interface PlaybackState {
  isPlaying: boolean;
  currentTime: number; // seconds
  file: ParsedMIDI | null;
  volume: number; // 0-1
  trackMuteStates: Record<number, boolean>; // track ID -> muted
}
```

### Performance Targets
- **Rendering**: Target 60fps on modern hardware (2020+)
  - **No automatic degradation** — provide a manual "Performance Mode" toggle in settings
  - Performance Mode disables multi-pass bloom and uses simple additive blending instead

- **Memory**: No hard cap, but monitor Web Audio nodes
  - Voice pooling: reuse oscillators/nodes instead of creating new ones
  - Limit simultaneous Web Audio nodes if browser memory approaches limits

- **Startup Time**: <2s to interactive state after file upload + instrument load

### Timing Synchronization

#### Challenge
Sample-accurate sync with free seeking requires careful state management:
1. Web Audio nodes must be scheduled based on sample clock
2. Visualization must render at 60fps but sync to Web Audio timing
3. Seek operations must atomically stop, reset, and restart both audio and visuals

#### Implementation Strategy
- Use `audioContext.currentTime` as the source of truth for playback position
- **Lookahead window scheduling**: schedule ~200-500ms of notes ahead of current time each frame
  - Only active/upcoming notes are scheduled at any moment
  - Seeking clears the buffer and restarts the scheduling window
- Animation loop: query `audioContext.currentTime` each frame to determine which notes should be visible
- **Seek strategy**: per-track time-sorted index with binary search
  - Pre-build sorted index during MIDI parsing
  - On seek: binary search per track to find notes active at the new position (O(log n) per track)
  - Trigger sustaining notes and restart scheduling window

---

## UI/UX Specification

### Layout (Desktop)
```
┌─────────────────────────────────────────────┐
│  MIDI Visualizer Player                     │
├─────────────────────────────────────────────┤
│  [Upload MIDI]  Play ▶ || Pause ⏸           │
├─────────────────────────────────────────────┤
│  Timeline: [═════●─────────] 1:23 / 3:45    │
├─────────────────────────────────────────────┤
│ ┌─ Track 1: Piano                          │
│ │ ┌───────────────────────────────────┐    │
│ │ │ ░░░ ░░░ ░ ░░░░                    │ ◀─ Track grid with glow
│ │ │ A1   B1  C2   ... C8 (pitch)      │    │
│ │ └───────────────────────────────────┘    │
│ │                                           │
│ ├─ Track 2: Strings                        │
│ │ ┌───────────────────────────────────┐    │
│ │ │ ░░░░░  ░░ ░░░░░░░░               │    │
│ │ │ A1   B1  C2   ... C8 (pitch)      │    │
│ │ └───────────────────────────────────┘    │
│ └─────────────────────────────────────────  │
│                                             │
│ Tracks: [Piano ✓] [Strings ✓] [Drums ✓]   │
│         Mute:  ☐        ☐        ☐        │
│         Solo:  ☐        ☐        ☐        │
└─────────────────────────────────────────────┘
```

### Layout (Mobile)
- Stack controls at top (Play/Pause, Upload)
- Timeline scrubber below controls
- Full-width track visualization below
- Horizontal scroll for tracks if too many
- Touch-friendly button sizing (44px+ min)

### Colors & Styling
- **Pitch Spectrum**:
  - MIDI note 0-42 (low): Red hues
  - MIDI note 42-84 (mid): Yellow/green hues
  - MIDI note 84-127 (high): Blue/cyan hues

- **Glow Effect**:
  - Opacity based on velocity (0-127)
  - Multi-pass bloom via custom GLSL shaders (FBO → gaussian blur → additive composite)
  - Snappy 200-300ms fade-out for rhythmic, responsive feel

- **UI Theme**: Dark background (ease eye strain during playback)
  - Contrasting buttons and controls
  - High contrast timeline/scrubber

### Interaction

#### File Upload
- Drag-and-drop zone in center of screen
- "Click to browse" fallback
- **Sequential loading progress**: "Parsing MIDI... → Loading Piano (1/4)... → Loading Strings (2/4)..." etc.
- Play button disabled until all instruments are loaded
- Display file name and metadata (title, duration, track count) after load

#### Playback
- Scrubbing: Click anywhere on timeline or drag scrubber
  - Shows time preview on hover ("1:23")
  - Instant audio/visual sync on release

- Play/Pause: Single click or spacebar
- Visual feedback: Pulsing outline on play button during playback

#### Track Mute/Solo
- Simple checkboxes per track
- Instant visual feedback (dim muted tracks)
- Audio updates immediately

---

## Browser Support

- **Target**: Modern browsers on desktop and mobile
  - Chrome/Edge 90+
  - Firefox 88+
  - Safari 14+
  - Mobile browsers (iOS Safari, Chrome Mobile)

- **Required APIs**:
  - Web Audio API (full support)
  - Canvas/WebGL 2.0
  - FileReader API
  - Fetch API

- **Not Supported**: IE11, very old mobile browsers
  - Show graceful error message if APIs unavailable

---

## Error Handling & Edge Cases

### MIDI Parsing Errors
- **Invalid header**: Show error "Invalid MIDI file format"
- **Truncated file**: Parse what's valid, skip truncated sections, warn user
- **Empty file**: Show warning "No notes found in MIDI file"
- **Unsupported features**: Silently skip (e.g., SYSEX events, custom meta events)
- **Corrupted note data**: Skip individual corrupt events, continue with valid notes

### Playback Edge Cases
- **No audio output**: Verify browser has Web Audio permission (show permission prompt if needed)
- **SoundFont load fails**: Show error with retry button
- **Browser memory low**: Gracefully reduce polyphony (cut oldest notes if necessary)
- **Multiple rapid seeks**: Cancel previous pending synth updates, process latest seek only

### File Size/Content Edge Cases
- **File >1MB**: Show error "File too large (max 1MB)"
- **50+ tracks**: Allow scrolling, warn if rendering slows down
- **100+ simultaneous notes**: Adaptive degradation or warning

---

## File Structure

```
public/
├── instruments/              # WebAudioFont instrument JS files (loaded on demand)
│   ├── 0000_JCLive_sf2_file.js
│   ├── ...
│   └── (GM instrument files as needed)
src/
├── components/
│   ├── App.tsx               # Root component, layout orchestration
│   ├── FileUpload.tsx        # Drag-and-drop + click to browse
│   ├── Visualizer.tsx        # Canvas element + ref bridge to WebGL engine
│   ├── PlaybackControls.tsx  # Play/Pause button
│   ├── Timeline.tsx          # Scrubber bar with time display
│   ├── TrackList.tsx         # Track names with mute/solo toggles
│   └── LoadingProgress.tsx   # Sequential loading indicator
├── context/
│   └── PlaybackContext.tsx   # Global playback state (React Context)
├── hooks/
│   ├── useMIDIParser.ts      # File upload → parsed MIDI data
│   ├── useAudioEngine.ts     # WebAudioFont scheduling + playback
│   ├── usePlayback.ts        # Playback orchestration (play/pause/seek)
│   └── useVisualizerBridge.ts # Connects React state to WebGL engine via ref
├── engine/
│   ├── VisualizationEngine.ts    # Main WebGL engine class (imperative, no React)
│   ├── ShaderProgram.ts          # Shader compilation + uniform management
│   ├── NoteRenderer.ts           # Instanced/batched note quad rendering
│   ├── BloomPass.ts              # Multi-pass bloom post-processing pipeline
│   ├── shaders/
│   │   ├── note.vert.glsl        # Note quad vertex shader
│   │   ├── note.frag.glsl        # Note quad fragment shader (pitch color + velocity)
│   │   ├── blur.frag.glsl        # Gaussian blur fragment shader
│   │   ├── bloom.frag.glsl       # Brightness extraction shader
│   │   └── composite.frag.glsl   # Final additive composite shader
│   └── WebGLContext.ts           # WebGL2/1 context setup + fallback + context loss recovery
├── audio/
│   ├── AudioEngine.ts            # WebAudioFont integration + voice management
│   ├── InstrumentLoader.ts       # On-demand instrument loading from /public/instruments/
│   └── Scheduler.ts              # Lookahead window note scheduling
├── midi/
│   ├── parser.ts                 # @tonejs/midi wrapper → ParsedMIDI conversion
│   └── seekIndex.ts              # Per-track binary search index for seeking
├── types/
│   └── index.ts                  # TypeScript interfaces (Note, Track, ParsedMIDI, etc.)
└── main.tsx                      # Vite entry point
```

---

## Implementation Phases

### Phase 1 (MVP)
- ✅ MIDI file upload & parsing
- ✅ Basic visualization (WebGL grid with glowing notes)
- ✅ Web Audio synthesis with default SoundFont
- ✅ Play/Pause + timeline scrubbing
- ✅ Pitch spectrum coloring (red-yellow-blue)
- ✅ Velocity-based brightness
- ✅ Multi-track display with scrolling
- ✅ Track mute/solo toggle
- ✅ Mobile responsive layout
- ✅ Error handling & graceful degradation

### Phase 2 (Enhancements)
- Tempo/speed multiplier
- Volume control (global + per-track)
- Note name labels on grid
- Visual timeline with beat/bar markers
- Metadata display (title, composer, duration)
- Multiple visualization modes (switchable)
- Keyboard shortcuts
- Settings/preferences panel

### Phase 3 (Advanced)
- Custom SoundFont upload
- MIDI export/modification
- Recording/export visualization as video
- Playlist support
- Search/filter tracks
- Visualization presets/themes
- A/B comparison tool
- Integration with music production tools

---

## Success Criteria for v1

1. **Functional**:
   - Load and play any valid MIDI file ≤1MB
   - Visualization updates in sync with audio
   - Scrubbing works smoothly without artifacts

2. **Visual**:
   - Grid clearly shows all tracks and notes
   - Glow effect is visually appealing and performant
   - Colors intuitively map pitch (low=red, high=blue)
   - Readable on both desktop and mobile

3. **Responsive**:
   - Loads UI in <2s after file select
   - Maintains 60fps on modern hardware
   - Degrades gracefully on older browsers/devices

4. **Reliable**:
   - Handles corrupt MIDI files gracefully
   - No crashes or memory leaks during playback
   - Clear error messages for issues

---

## Resolved Design Decisions

1. **Visualization Density**: Instanced rendering (single draw call) handles 1000+ notes. Manual "Performance Mode" toggle disables bloom if needed.
2. **Audio Engine**: WebAudioFont with on-demand instrument loading (~200KB-2MB per instrument). No large monolithic SoundFont file.
3. **Mobile Performance**: Manual Performance Mode toggle. No automatic degradation. Test on devices early.
4. **Renderer**: Raw WebGL + custom GLSL shaders. No wrapper library.
5. **Visualization Model**: Live dashboard only (no piano roll). May add piano roll mode in v2.
6. **Glow Implementation**: Multi-pass bloom post-processing (FBO → downsample → gaussian blur → additive composite).
7. **React + WebGL**: Imperative engine via ref. Canvas owned by React, rendering driven by TS class with its own rAF loop.
8. **Seeking**: Per-track binary search index built during parsing.

## Open Questions & Future Considerations

1. **Audio Latency**: Web Audio API has inherent latency (~100ms)
   - Acceptable for visualization, but users should know

2. **Accessibility**: No current plan for screen readers/keyboard nav
   - Could be added in future iteration

3. **WebGL Context Loss**: Browser may kill WebGL context (background tab, GPU crash)
   - Need recovery strategy: detect loss, re-initialize context, restore state

---

## Glossary

- **MIDI**: Musical Instrument Digital Interface - a protocol for music data
- **Note On/Off**: Events that start and stop musical notes
- **Velocity**: How hard a note is played (0-127, affects volume/brightness)
- **Pitch**: The musical frequency of a note (C0-B8, represented as MIDI note 0-127)
- **Track**: A sequence of MIDI events that typically represents one instrument
- **Tempo/BPM**: Speed of playback (beats per minute)
- **Web Audio API**: Browser API for audio processing and synthesis
- **SoundFont**: A file containing instrument sounds (samples) for synthesis
- **WebGL**: Browser API for hardware-accelerated 2D/3D graphics
- **Sample Clock**: The precise timing reference used by Web Audio API

