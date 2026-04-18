// MIDI utility helpers

export const GM_INSTRUMENTS = [
  // Piano
  { id: 0, name: 'Acoustic Grand Piano', group: 'Piano' },
  { id: 1, name: 'Bright Acoustic Piano', group: 'Piano' },
  { id: 4, name: 'Electric Piano 1 (Rhodes)', group: 'Piano' },
  { id: 5, name: 'Electric Piano 2', group: 'Piano' },
  // Chromatic Perc
  { id: 9, name: 'Glockenspiel', group: 'Chromatic Perc' },
  { id: 11, name: 'Vibraphone', group: 'Chromatic Perc' },
  { id: 12, name: 'Marimba', group: 'Chromatic Perc' },
  // Organ
  { id: 16, name: 'Drawbar Organ', group: 'Organ' },
  { id: 19, name: 'Church Organ', group: 'Organ' },
  // Guitar
  { id: 24, name: 'Acoustic Guitar (Nylon)', group: 'Guitar' },
  { id: 25, name: 'Acoustic Guitar (Steel)', group: 'Guitar' },
  { id: 27, name: 'Electric Guitar (Clean)', group: 'Guitar' },
  { id: 29, name: 'Electric Guitar (Muted)', group: 'Guitar' },
  { id: 30, name: 'Overdriven Guitar', group: 'Guitar' },
  { id: 31, name: 'Distortion Guitar', group: 'Guitar' },
  // Bass
  { id: 32, name: 'Acoustic Bass', group: 'Bass' },
  { id: 33, name: 'Electric Bass (Finger)', group: 'Bass' },
  { id: 34, name: 'Electric Bass (Pick)', group: 'Bass' },
  { id: 38, name: 'Synth Bass 1', group: 'Bass' },
  { id: 39, name: 'Synth Bass 2', group: 'Bass' },
  // Strings
  { id: 40, name: 'Violin', group: 'Strings' },
  { id: 42, name: 'Cello', group: 'Strings' },
  { id: 44, name: 'Tremolo Strings', group: 'Strings' },
  { id: 45, name: 'Pizzicato Strings', group: 'Strings' },
  { id: 46, name: 'Orchestral Harp', group: 'Strings' },
  { id: 48, name: 'String Ensemble 1', group: 'Strings' },
  { id: 49, name: 'String Ensemble 2', group: 'Strings' },
  { id: 50, name: 'Synth Strings 1', group: 'Strings' },
  // Choir/Vocal
  { id: 52, name: 'Choir Aahs', group: 'Choir' },
  { id: 53, name: 'Voice Oohs', group: 'Choir' },
  { id: 54, name: 'Synth Voice', group: 'Choir' },
  // Brass
  { id: 56, name: 'Trumpet', group: 'Brass' },
  { id: 57, name: 'Trombone', group: 'Brass' },
  { id: 58, name: 'Tuba', group: 'Brass' },
  { id: 60, name: 'French Horn', group: 'Brass' },
  { id: 61, name: 'Brass Section', group: 'Brass' },
  { id: 62, name: 'Synth Brass 1', group: 'Brass' },
  // Reed
  { id: 64, name: 'Soprano Sax', group: 'Reed' },
  { id: 65, name: 'Alto Sax', group: 'Reed' },
  { id: 66, name: 'Tenor Sax', group: 'Reed' },
  { id: 68, name: 'Oboe', group: 'Reed' },
  { id: 71, name: 'Clarinet', group: 'Reed' },
  // Pipe
  { id: 73, name: 'Flute', group: 'Pipe' },
  { id: 74, name: 'Recorder', group: 'Pipe' },
  // Synth Lead
  { id: 80, name: 'Lead 1 (Square)', group: 'Synth Lead' },
  { id: 81, name: 'Lead 2 (Sawtooth)', group: 'Synth Lead' },
  { id: 84, name: 'Lead 5 (Charang)', group: 'Synth Lead' },
  // Synth Pad
  { id: 88, name: 'Pad 1 (New Age)', group: 'Synth Pad' },
  { id: 89, name: 'Pad 2 (Warm)', group: 'Synth Pad' },
  { id: 90, name: 'Pad 3 (Polysynth)', group: 'Synth Pad' },
  { id: 91, name: 'Pad 4 (Choir)', group: 'Synth Pad' },
  { id: 95, name: 'Pad 8 (Sweep)', group: 'Synth Pad' },
  // Ethnic
  { id: 104, name: 'Sitar', group: 'Ethnic' },
  { id: 105, name: 'Banjo', group: 'Ethnic' },
  // Percussive
  { id: 112, name: 'Tinkle Bell', group: 'Percussive' },
  { id: 116, name: 'Taiko Drum', group: 'Percussive' },
  { id: 118, name: 'Synth Drum', group: 'Percussive' },
  // Sound Effects
  { id: 127, name: 'Gunshot', group: 'Sound Effects' },
];

export const GM_DRUM_MAP = {
  35: 'Acoustic Bass Drum',
  36: 'Bass Drum 1',
  38: 'Acoustic Snare',
  39: 'Hand Clap',
  40: 'Electric Snare',
  41: 'Low Floor Tom',
  42: 'Closed Hi-Hat',
  43: 'High Floor Tom',
  44: 'Pedal Hi-Hat',
  45: 'Low Tom',
  46: 'Open Hi-Hat',
  47: 'Low-Mid Tom',
  48: 'Hi-Mid Tom',
  49: 'Crash Cymbal 1',
  50: 'High Tom',
  51: 'Ride Cymbal 1',
  52: 'Chinese Cymbal',
  57: 'Crash Cymbal 2',
};

export const TRACK_COLORS = [
  '#e05252', '#f5a623', '#3ecf8e', '#4f8ef7',
  '#a855f7', '#ec4899', '#14b8a6', '#f97316',
  '#84cc16', '#06b6d4', '#8b5cf6', '#f43f5e',
];

export function noteNumberToName(n) {
  const names = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const octave = Math.floor(n / 12) - 1;
  return names[n % 12] + octave;
}

export function buildGMInstrumentOptions() {
  const groups = {};
  for (const inst of GM_INSTRUMENTS) {
    if (!groups[inst.group]) groups[inst.group] = [];
    groups[inst.group].push(inst);
  }
  let html = '<option value="128">Drums (Channel 10)</option>';
  for (const [group, instruments] of Object.entries(groups)) {
    html += `<optgroup label="${group}">`;
    for (const inst of instruments) {
      html += `<option value="${inst.id}">${inst.name}</option>`;
    }
    html += '</optgroup>';
  }
  return html;
}

export function getInstrumentName(program, isDrum = false) {
  if (isDrum) return 'Drums';
  const inst = GM_INSTRUMENTS.find(i => i.id === program);
  return inst ? inst.name : `Program ${program}`;
}

export function formatTime(seconds) {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

export function midiNoteToFreq(note) {
  return 440 * Math.pow(2, (note - 69) / 12);
}

// Build normalized event from MIDI note
export function buildNormalizedEvent({
  trackId, channel, program, isDrum,
  noteNumber, velocity, startTime, duration,
  articulation = 'normal', pan = 0, gain = 1,
  humanize = null, sourceOrigin = 'midi'
}) {
  return {
    trackId, channel, program, isDrum,
    noteNumber, velocity, startTime, duration,
    articulation, pan, gain,
    humanize, sourceOrigin,
  };
}
