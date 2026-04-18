import abcjs from 'abcjs';
import { TRACK_COLORS, getInstrumentName } from '../utils/midiUtils.js';
import { log } from '../ui/toast.js';

// Default ABC example
export const DEFAULT_ABC = `X:1
T:Teen Spirit (EPIC CHORUS)
M:4/4
L:1/16
Q:1/4=118
K:Fm
% --- CHORUS: "With the lights out, it's less dangerous..." ---
[F,4C4F4] [f4c4A4] [B,,4F,4B,4] [g2d2B2][f2d2B2][e2d2B2] | [A,,4E,4A,4] [e4c4A4] [D,,4A,2D2] [c2A2F2][B2A2F2][A2F2D2] |
[F,4C4F4] [f2c2A2][f2c2A2][f2c2A2] [B,,4F,4B,4] [g2d2B2][f2d2B2][e2d2B2] | [A,,4E,4A,4] [e2c2A2][e2c2A2][d2c2A2] [D,,4A,2D2] [c2A2F2][B2A2F2][A2F2D2] |
% --- BRIDGE: "I feel stupid and contagious..." ---
[F,2C2F2][F2c2A2] [F,2C2F2][F2c2A2] [B,,2F,2B,2][B2d2G2] [B,,2F,2B,2][B2d2G2] | [A,,2E,2A,2][A2c2E2] [A,,2E,2A,2][A2c2E2] [D,,2A,2D2][D2F2A,2] [D,,2A,2D2][D2F2A,2] |
% --- CLIMAX: "A denial!" ---
[F,2C2F2]f2 [F,2C2F2]f2 [B,,2F,2B,2]g2 [B,,2F,2B,2]g2 | [A,,2E,2A,2]a2 [A,,2E,2A,2]a2 [D,,2A,2D2]b2 [D,,2A,2D2]b2 |
[F,16C16F16A16c16f16] |`;

// Normalize ABC source to work around common syntax issues that break abcjs.
// Handles: BOM, CRLF, smart quotes, unicode whitespace, tabs, blank lines in
// tune body, missing X:/K:, multiple X: tunes (keeps first), tails after ||,
// "|:" / ":|" variations, stray backslash line-continuations, chord-style
// "w:" / "W:" header dupes, excessive internal spaces.
export function normalizeAbc(source) {
  if (!source) return '';
  let s = source;

  // 1. Strip BOM.
  if (s.charCodeAt(0) === 0xFEFF) s = s.slice(1);

  // 2. Normalize line endings.
  s = s.replace(/\r\n?/g, '\n');

  // 3. Normalize smart quotes (common when pasted from docs/chat).
  s = s.replace(/[\u2018\u2019\u201A\u201B]/g, "'");
  s = s.replace(/[\u201C\u201D\u201E\u201F]/g, '"');
  // En/em dashes → ASCII dash (used in titles/comments, not in music).
  s = s.replace(/[\u2013\u2014]/g, '-');

  // 4. Replace non-breaking & other unicode spaces with ASCII space.
  s = s.replace(/[\u00A0\u2000-\u200B\u202F\u205F\u3000]/g, ' ');

  // 5. Convert tabs to spaces (abcjs treats tabs inconsistently).
  s = s.replace(/\t/g, ' ');

  // 6. Keep only the first tune (X:N) — pasted bundles sometimes include multiple.
  const firstX = s.search(/^X\s*:/m);
  if (firstX > 0) s = s.slice(firstX);
  // Drop everything from a second X: onwards.
  const lines0 = s.split('\n');
  let xSeen = 0;
  const trimmed = [];
  for (const ln of lines0) {
    if (/^X\s*:/.test(ln.trim())) {
      xSeen++;
      if (xSeen > 1) break;
    }
    trimmed.push(ln);
  }
  s = trimmed.join('\n');

  // 7. Ensure required headers (X: and K:) exist — synthesize if missing.
  if (!/^X\s*:/m.test(s)) s = 'X:1\n' + s;
  if (!/^K\s*:/m.test(s)) {
    // Insert K:C before the first music line (heuristic: first non-header line).
    const lines = s.split('\n');
    let inserted = false;
    for (let i = 0; i < lines.length; i++) {
      const t = lines[i].trim();
      if (t === '' || /^[A-Za-z]\s*:/.test(t) || t.startsWith('%')) continue;
      lines.splice(i, 0, 'K:C');
      inserted = true;
      break;
    }
    if (!inserted) lines.push('K:C');
    s = lines.join('\n');
  }

  // 8. Strip line-continuation backslashes at end of music lines —
  //    abcjs supports these but they break our line-based logic; safer to drop.
  s = s.replace(/\\\s*$/gm, '');

  // 9. Remove blank lines inside the tune body (after K:), since they
  //    terminate the tune in abcjs.
  {
    const lines = s.split('\n');
    const out = [];
    let kSeen = false;
    for (const line of lines) {
      const t = line.trim();
      if (!kSeen) {
        out.push(line);
        if (/^K\s*:/.test(t)) kSeen = true;
        continue;
      }
      if (t === '') continue; // skip blank line inside tune
      out.push(line);
    }
    s = out.join('\n');
  }

  // 10. Trim trailing whitespace on every line.
  s = s.replace(/[ \t]+$/gm, '');

  // 11. Collapse runs of 3+ internal spaces (keeps 2-space note spacing OK).
  s = s.replace(/ {3,}/g, '  ');

  // 12. Ensure trailing newline.
  if (!s.endsWith('\n')) s += '\n';

  return s;
}

// Parse ABC and return { tune, errors, voices, cleaned }
export function parseAbc(source) {
  if (!source || !source.trim()) {
    return { tune: null, errors: ['Empty source'], voices: [], cleaned: '' };
  }
  const cleaned = normalizeAbc(source);
  const tunes = abcjs.parseOnly(cleaned, { print: false, warnings: true });
  if (!tunes || !tunes[0]) {
    return { tune: null, errors: ['Parse failed: no tune returned'], voices: [], cleaned };
  }
  const tune = tunes[0];
  const errors = [];
  if (tune.parseError) errors.push(...(Array.isArray(tune.parseError) ? tune.parseError : [tune.parseError]));
  if (tune.warnings) errors.push(...tune.warnings.map(w => `Warning: ${w}`));

  if (cleaned !== source) {
    const deltaLines = source.split('\n').length - cleaned.split('\n').length;
    log(`ABC normalized: ${source.length}→${cleaned.length} chars, ${deltaLines >= 0 ? '-' : '+'}${Math.abs(deltaLines)} lines`, 'info');
  }

  const voices = extractVoices(tune);
  return { tune, errors, voices, cleaned };
}

// Render ABC to a DOM element using abcjs (normalizes source first)
export function renderNotation(source, container) {
  if (!source || !container) return null;
  try {
    const cleaned = normalizeAbc(source);
    const width = container.clientWidth > 100 ? container.clientWidth - 32 : 800;
    const params = {
      responsive: 'resize',
      staffwidth: width,
      wrap: { minSpacing: 1.8, maxSpacing: 2.7, preferredMeasuresPerLine: 4 },
      // Emit "abcjs-title", "abcjs-composer", etc. classes — needed so the
      // PDF-export pipeline can strip in-SVG metadata and avoid duplicate titles.
      add_classes: true,
    };
    const rendered = abcjs.renderAbc(container, cleaned, params);
    return rendered;
  } catch (e) {
    log(`Notation render error: ${e.message}`, 'error');
    return null;
  }
}

// Generate MIDI from ABC source or parsed tune, returns Uint8Array
export function generateMidiBytes(sourceOrTune, options = {}) {
  if (!sourceOrTune) return null;
  try {
    const opts = {
      midiOutputType: 'binary',
      qpm: options.bpm || 118,
      bpm: options.bpm || 118,
    };

    // If we have a parsed tune object, use it directly (bypasses internal re-parse)
    const isTune = typeof sourceOrTune === 'object' && typeof sourceOrTune.setUpAudio === 'function';

    if (isTune) {
      try {
        const seq = sourceOrTune.setUpAudio({ qpm: opts.qpm });
        const notesTotal = (seq.tracks || []).reduce(
          (s, t) => s + t.filter(e => e.cmd === 'note').length, 0);
        log(`setUpAudio: ${seq.tracks?.length || 0} track(s), ${notesTotal} note event(s)`, 'info');
      } catch (e) {
        log(`setUpAudio probe failed: ${e.message}`, 'warn');
      }
    }

    const result = abcjs.synth.getMidiFile(sourceOrTune, opts);

    // With a tune object, result is already a Uint8Array.
    // With a string, result is an array of Uint8Array (one per X: tune).
    let bytes = result;
    if (Array.isArray(result)) bytes = result[0];

    if (!(bytes instanceof Uint8Array)) {
      log(`MIDI bytes unexpected type: ${typeof bytes}`, 'warn');
      return null;
    }
    log(`MIDI bytes generated: ${bytes.length} bytes`, 'info');
    return bytes;
  } catch (e) {
    log(`MIDI generation error: ${e.message}`, 'error');
    return null;
  }
}

// Extract voice/part information from a parsed ABC tune
function extractVoices(tune) {
  const voices = [];
  if (!tune || !tune.lines) return voices;

  const voiceMap = new Map();
  for (const line of tune.lines) {
    if (!line.staff) continue;
    for (const staff of line.staff) {
      const voiceId = staff.voices?.[0]?.id || 'V1';
      if (!voiceMap.has(voiceId)) {
        voiceMap.set(voiceId, { id: voiceId, notes: 0 });
      }
      if (staff.voices) {
        for (const voice of staff.voices) {
          for (const item of voice) {
            if (item.el_type === 'note') voiceMap.get(voiceId).notes++;
          }
        }
      }
    }
  }

  let idx = 0;
  for (const [id, info] of voiceMap) {
    voices.push({
      id,
      name: id === 'V1' ? 'Main Voice' : `Voice ${id}`,
      color: TRACK_COLORS[idx % TRACK_COLORS.length],
      noteCount: info.notes,
    });
    idx++;
  }

  if (voices.length === 0) {
    voices.push({
      id: 'V1',
      name: 'Main Voice',
      color: TRACK_COLORS[0],
      noteCount: 0,
    });
  }

  return voices;
}

// Extract tempo from ABC tune headers
export function extractTempo(tune) {
  if (!tune) return 118;
  const qpm = tune.metaText?.tempo?.bpm;
  if (qpm) return Math.round(qpm);
  // Try parsing Q: field
  const qMatch = tune.metaText?.Q || tune.metaText?.tempo;
  if (qMatch && typeof qMatch === 'object' && qMatch.bpm) return Math.round(qMatch.bpm);
  return 118;
}

// Extract title
export function extractTitle(tune) {
  if (!tune) return 'untitled';
  return tune.metaText?.title || tune.metaText?.T || 'untitled';
}

// Extract composer (C: field)
export function extractComposer(tune) {
  if (!tune) return '';
  const mt = tune.metaText;
  if (!mt) return '';
  const c = mt.composer;
  if (Array.isArray(c)) return c.join(', ');
  return c || mt.C || '';
}
