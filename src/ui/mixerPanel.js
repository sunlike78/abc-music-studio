import { state, setState } from '../state/store.js';
import { buildGMInstrumentOptions, TRACK_COLORS } from '../utils/midiUtils.js';
import { toast } from './toast.js';
import { playbackEngine } from '../audio/playbackEngine.js';

const instrOptions = buildGMInstrumentOptions();

export function renderMixerPanel(tracks) {
  const body = document.getElementById('mixer-tracks-body');
  if (!body) return;

  if (!tracks || tracks.length === 0) {
    body.innerHTML = '<div style="color:var(--text-muted);font-size:12px;text-align:center;padding:40px 0">No tracks loaded</div>';
    return;
  }

  body.innerHTML = tracks.map(track => `
    <div class="track-row" data-track-id="${track.id}">
      <div class="track-color-dot" style="background:${track.color}"></div>
      <input class="track-name-input" value="${track.name}" data-field="name" data-id="${track.id}" />
      <div class="track-controls">
        <button class="track-btn mute ${track.mute ? 'active' : ''}" data-action="mute" data-id="${track.id}">M</button>
        <button class="track-btn solo ${track.solo ? 'active' : ''}" data-action="solo" data-id="${track.id}">S</button>
        <span style="font-size:10px;color:var(--text-muted)">Vol</span>
        <input type="range" class="track-slider" min="0" max="100" value="${Math.round(track.volume * 100)}"
          data-field="volume" data-id="${track.id}" />
        <span style="font-size:10px;color:var(--text-muted)">Pan</span>
        <input type="range" class="track-slider" min="-100" max="100" value="${Math.round(track.pan * 100)}"
          data-field="pan" data-id="${track.id}" />
        <span style="font-size:10px;color:var(--text-muted)">Oct</span>
        <input type="number" style="width:40px;background:var(--bg-input);border:1px solid var(--border);border-radius:3px;color:var(--text-primary);padding:1px 4px;font-size:11px"
          min="-3" max="3" value="${track.octaveShift}" data-field="octaveShift" data-id="${track.id}" />
        <span style="font-size:10px;color:var(--text-muted)">Instr</span>
        <select class="track-instrument" data-field="program" data-id="${track.id}">
          ${instrOptions}
        </select>
        <button class="btn sm" style="font-size:10px;padding:2px 6px" data-action="duplicate" data-id="${track.id}" title="Duplicate as layer">+Layer</button>
        <span style="font-size:10px;color:var(--text-muted);font-family:var(--font-mono)">${track.events.length} notes</span>
      </div>
    </div>
  `).join('');

  // Set instrument selects
  for (const track of tracks) {
    const sel = body.querySelector(`select[data-id="${track.id}"]`);
    if (sel) sel.value = track.isDrum ? '128' : String(track.program);
  }

  // Bind events
  body.addEventListener('click', handleMixerClick);
  body.addEventListener('input', handleMixerInput);
  body.addEventListener('change', handleMixerChange);
}

function handleMixerClick(e) {
  const btn = e.target.closest('[data-action]');
  if (!btn) return;
  const id = parseInt(btn.dataset.id);
  const tracks = [...state.tracks];
  const idx = tracks.findIndex(t => t.id === id);
  if (idx === -1) return;

  if (btn.dataset.action === 'mute') {
    tracks[idx] = { ...tracks[idx], mute: !tracks[idx].mute };
    setState({ tracks });
    renderMixerPanel(tracks);
  } else if (btn.dataset.action === 'solo') {
    tracks[idx] = { ...tracks[idx], solo: !tracks[idx].solo };
    setState({ tracks });
    renderMixerPanel(tracks);
  } else if (btn.dataset.action === 'duplicate') {
    const src = tracks[idx];
    const newId = Date.now();
    const layerNames = ['Strings', 'Pad', 'Choir', 'Synth'];
    const newProgram = [48, 89, 52, 90][Math.floor(Math.random() * 4)];
    const newTrack = {
      ...src,
      id: newId,
      name: `${src.name} (Layer)`,
      program: newProgram,
      isDrum: false,
      color: TRACK_COLORS[(idx + 4) % TRACK_COLORS.length],
      volume: 0.4,
      layerOf: id,
    };
    tracks.splice(idx + 1, 0, newTrack);
    setState({ tracks });
    renderMixerPanel(tracks);
    toast(`Layer added: ${newTrack.name}`, 'success');
  }
}

function handleMixerInput(e) {
  const el = e.target;
  if (!el.dataset.field || !el.dataset.id) return;
  if (el.type === 'range' || el.type === 'number') {
    updateTrackField(parseInt(el.dataset.id), el.dataset.field, parseFloat(el.value));
  }
}

function handleMixerChange(e) {
  const el = e.target;
  if (!el.dataset.field || !el.dataset.id) return;
  if (el.tagName === 'INPUT' && el.type === 'text') {
    updateTrackField(parseInt(el.dataset.id), el.dataset.field, el.value);
  }
  if (el.tagName === 'SELECT' && el.dataset.field === 'program') {
    const val = parseInt(el.value);
    const isDrum = val === 128;
    const tracks = [...state.tracks];
    const idx = tracks.findIndex(t => t.id === parseInt(el.dataset.id));
    if (idx !== -1) {
      tracks[idx] = { ...tracks[idx], program: isDrum ? 0 : val, isDrum };
      setState({ tracks });
    }
  }
}

function updateTrackField(id, field, value) {
  const tracks = [...state.tracks];
  const idx = tracks.findIndex(t => t.id === id);
  if (idx === -1) return;
  const update = {};
  if (field === 'volume') update.volume = value / 100;
  else if (field === 'pan') update.pan = value / 100;
  else if (field === 'octaveShift') update.octaveShift = Math.round(value);
  else update[field] = value;
  tracks[idx] = { ...tracks[idx], ...update };
  setState({ tracks });
}
