# ABC Music Studio

Local-first HTML music generator, player, and exporter.
Parses ABC notation → renders sheet music → plays back with synthesis → exports MIDI, WAV, MP3.

## Quick Start

### Dev mode (recommended)
```
npm install
npm run dev
```
Open: http://localhost:5173

### Production build
```
npm run build
npm run preview
```

### Without Node.js
Open `dist/index.html` — but you need a local web server (CORS restrictions).
Simplest: `npx serve dist` or Python `python -m http.server` inside `/dist`.

## Features

- **ABC Input**: Paste or drop .abc/.txt files; debounced auto-parse
- **Notation**: Real sheet music rendering via abcjs (SVG)
- **Playback**: Tone.js with oscillator-based synths (instant) or SoundFont sampler (HQ)
- **Mixer**: Per-track volume, pan, octave, transpose, instrument select, mute/solo, layer duplication
- **FX Chain**: Reverb, Compressor, Lo-cut EQ, Hi-shelf EQ (all adjustable)
- **Humanization**: Timing jitter, velocity variation, beat accent
- **Export MIDI**: Real .mid file with current instrument assignments
- **Export WAV**: Offline render → 16-bit or 24-bit PCM WAV
- **Export MP3**: Offline render → lamejs MP3 encoder, 128/192/256/320 kbps
- **Project Save/Load**: JSON format with all settings

## Soundfonts

### Built-in Synthesizer (default)
Oscillator-based synths — works instantly, no downloads.
Different waveforms per instrument family (piano, bass, strings, brass, etc.).

### GM SoundFont (HQ)
Loads real audio samples from musyngkite CDN.
Requires internet on first load; browser caches after that.
Switch in the **Soundfonts** tab.

### Local soundfonts
Place MP3 sample files in `/public/assets/soundfonts/`.
Format: MIDI.js compatible (individual note files per instrument).

## Exporting MP3

1. Parse your ABC notation
2. Go to **Export** tab
3. Select bitrate (192 kbps recommended)
4. Click **Export MP3**
5. Progress bar shows render (offline, no real-time playback needed)
6. File downloads automatically

MP3 encoding uses **lamejs** — 100% local, no cloud, no server.

## Browser Support

- Chrome 90+ ✅ (recommended)
- Firefox 88+ ✅
- Edge 90+ ✅
- Safari 15+ ⚠️ (AudioContext may need user gesture)

## Project Format (JSON)

Saved project includes:
- ABC source
- BPM, speed, transpose
- Track instrument assignments
- Mixer settings (volume, pan, mute, solo)
- FX chain settings
- Humanization settings
- Soundfont preference

## Limitations

- SoundFont HQ mode requires internet for initial sample download
- MP3 export uses oscillator-based rendering (same as playback synth)
- Very long compositions (>5 min) may be slow to export
- Safari: click somewhere before pressing Play to unlock AudioContext
- abcjs MIDI generation may drop very complex chords silently

## Extending Instruments

Add GM program numbers in `src/utils/midiUtils.js → GM_INSTRUMENTS[]`.
Add synth characteristics in `src/audio/soundfontManager.js → _buildMelodicSynth()`.

## Architecture

```
src/audio/
  abcBridge.js       — ABC parsing and notation render (abcjs)
  midiBridge.js      — MIDI ↔ normalized event model (@tonejs/midi)
  playbackEngine.js  — Tone.js transport and scheduling
  soundfontManager.js — Synth/Sampler instrument factory
  fxChain.js         — Reverb, compressor, EQ (Tone.js)
  offlineRenderer.js — OfflineAudioContext render pipeline
  mp3Exporter.js     — lamejs MP3 encoding
  wavExporter.js     — PCM WAV encoding

src/ui/
  mixerPanel.js      — Track/instrument UI
  diagnosticsPanel.js — Browser capability checks
  toast.js           — Notifications and logging

src/state/store.js   — Central reactive state
src/utils/           — MIDI utils, file utils
```
