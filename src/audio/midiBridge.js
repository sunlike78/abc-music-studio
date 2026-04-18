import { Midi } from '@tonejs/midi';
import { buildNormalizedEvent, getInstrumentName, TRACK_COLORS } from '../utils/midiUtils.js';
import { log } from '../ui/toast.js';

// Parse raw MIDI bytes into @tonejs/midi object
export function parseMidiBytes(bytes) {
  if (!bytes) return null;
  try {
    const midi = new Midi(bytes);
    return midi;
  } catch (e) {
    log(`MIDI parse error: ${e.message}`, 'error');
    return null;
  }
}

// Build normalized NormalizedTrack[] from @tonejs/midi object
export function buildNormalizedTracks(midi) {
  if (!midi) return [];
  const tracks = [];
  let colorIdx = 0;

  log(`MIDI structure: ${midi.tracks.length} track(s), duration=${midi.duration?.toFixed(2)}s`, 'info');
  for (let ti = 0; ti < midi.tracks.length; ti++) {
    const t = midi.tracks[ti];
    log(`  Track ${ti}: notes=${t.notes.length} ch=${t.channel} name="${t.name}"`, 'info');
  }

  for (let ti = 0; ti < midi.tracks.length; ti++) {
    const midiTrack = midi.tracks[ti];
    if (midiTrack.notes.length === 0) continue;

    const isDrum = midiTrack.channel === 9;
    const program = midiTrack.instrument?.number ?? 0;
    const events = [];

    for (const note of midiTrack.notes) {
      events.push(buildNormalizedEvent({
        trackId: ti,
        channel: midiTrack.channel,
        program,
        isDrum,
        noteNumber: note.midi,
        velocity: Math.round(note.velocity * 127),
        startTime: note.time,
        duration: note.duration,
        sourceOrigin: 'midi',
      }));
    }

    tracks.push({
      id: ti,
      name: midiTrack.name || (isDrum ? 'Drums' : getInstrumentName(program)),
      channel: midiTrack.channel,
      program,
      isDrum,
      mute: false,
      solo: false,
      volume: 0.8,
      pan: 0,
      octaveShift: 0,
      transpose: 0,
      color: TRACK_COLORS[colorIdx % TRACK_COLORS.length],
      events,
      layerOf: null, // id of track this duplicates
    });
    colorIdx++;
  }

  return tracks;
}

// Re-export MIDI with current instrument assignments
export function buildExportMidi(tracks, bpm = 120, title = 'export') {
  const midi = new Midi();
  midi.name = title;
  midi.header.setTempo(bpm);

  for (const track of tracks) {
    if (track.mute) continue;
    const midiTrack = midi.addTrack();
    midiTrack.name = track.name;
    midiTrack.channel = track.isDrum ? 9 : track.channel;
    if (!track.isDrum) {
      midiTrack.instrument.number = track.program;
    }

    for (const ev of track.events) {
      const noteNum = Math.max(0, Math.min(127,
        ev.noteNumber + (track.octaveShift * 12) + track.transpose
      ));
      midiTrack.addNote({
        midi: noteNum,
        time: ev.startTime,
        duration: ev.duration,
        velocity: (ev.velocity / 127) * track.volume,
      });
    }
  }

  return midi.toArray();
}

// Calculate total duration in seconds from tracks
export function calcDuration(tracks) {
  let max = 0;
  for (const track of tracks) {
    for (const ev of track.events) {
      const end = ev.startTime + ev.duration;
      if (end > max) max = end;
    }
  }
  return max;
}

// Count total notes
export function countNotes(tracks) {
  return tracks.reduce((sum, t) => sum + t.events.length, 0);
}
