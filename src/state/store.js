// Central application state

export const state = {
  // Source
  abcSource: '',
  parsedAbc: null,
  midiData: null,   // @tonejs/midi Midi object
  midiBlob: null,   // raw MIDI Uint8Array from abcjs

  // Tracks
  tracks: [],       // NormalizedTrack[]

  // Playback
  isPlaying: false,
  isPaused: false,
  currentTime: 0,
  totalDuration: 0,
  isLooping: false,

  // Transport params
  bpm: 118,
  speedMultiplier: 1.0,
  transpose: 0,
  masterVolume: 0.8,
  quality: 'balanced',

  // Soundfont
  activeSoundFont: 'synth',  // 'synth' | 'soundfont'
  loadedInstruments: new Map(),

  // FX
  fx: {
    reverb: { enabled: true, mix: 0.2, decay: 2.0 },
    compressor: { enabled: true, threshold: -18, ratio: 4 },
    loCut: { enabled: true, freq: 80 },
    hiShelf: { enabled: true, gain: 1 },
    stereoWidth: { enabled: false, width: 1.0 },
  },

  // Humanization
  humanize: {
    enabled: false,
    timingMs: 8,
    velocity: 10,
    velCurve: 'natural',
    beatAccent: true,
  },

  // Project meta
  projectTitle: 'Untitled Project',
  lastSaved: null,
};

// Simple reactive listeners
const listeners = new Map();

export function subscribe(key, fn) {
  if (!listeners.has(key)) listeners.set(key, new Set());
  listeners.get(key).add(fn);
  return () => listeners.get(key).delete(fn);
}

export function setState(updates) {
  Object.assign(state, updates);
  for (const [key, value] of Object.entries(updates)) {
    if (listeners.has(key)) listeners.get(key).forEach(fn => fn(value));
  }
  if (listeners.has('*')) listeners.get('*').forEach(fn => fn(state));
}

export function getState() { return state; }
