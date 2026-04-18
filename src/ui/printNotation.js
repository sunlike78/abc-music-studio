// Print / export-to-PDF for the rendered ABC notation.
// Opens a dedicated print window with clean typography and @page rules, then
// triggers the browser's print dialog — user picks "Save as PDF" to export.

import { log } from './toast.js';

const PAGE_DIMS = {
  A4:     { w: '210mm', h: '297mm' },
  Letter: { w: '8.5in', h: '11in'  },
  A3:     { w: '297mm', h: '420mm' },
  Legal:  { w: '8.5in', h: '14in'  },
};

function escapeHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// abcjs renders the T: title INSIDE the SVG as a <text> element.
// Our print layout has its own big title, so strip the in-SVG one to avoid duplicates.
function stripInSvgMetadata(svgEl) {
  // abcjs adds classes like "abcjs-title", "abcjs-subtitle", "abcjs-composer",
  // "abcjs-author", "abcjs-tempo". Remove them.
  const selectors = [
    '.abcjs-title', '.abcjs-subtitle', '.abcjs-composer',
    '.abcjs-author', '.abcjs-tempo-note', '.abcjs-tempo',
    '.abcjs-header', '.abcjs-meter',
  ];
  for (const sel of selectors) {
    svgEl.querySelectorAll(sel).forEach(n => n.remove());
  }
  // Also kill any top text element that matches the tune title (fallback
  // in case abcjs didn't add the class).
  const texts = svgEl.querySelectorAll('text');
  for (const t of texts) {
    if (parseFloat(t.getAttribute('y') || '0') < 40) {
      const cls = t.getAttribute('class') || '';
      if (/title|subtitle|composer|author|tempo/i.test(cls)) t.remove();
    }
  }
}

export function printNotationAsPdf({ container, title, composer, pageSize = 'A4', orientation = 'portrait' } = {}) {
  if (!container) {
    log('Print: no notation container', 'error');
    return false;
  }
  const svgs = container.querySelectorAll('svg');
  if (!svgs.length) {
    log('Print: nothing to print — render the score first', 'warn');
    return false;
  }

  const dims = PAGE_DIMS[pageSize] || PAGE_DIMS.A4;
  const cleanTitle = (title || '').trim() || 'Untitled';
  const composerLine = (composer || '').trim()
    ? `<div class="composer">${escapeHtml(composer)}</div>` : '';
  const dateLine = new Date().toLocaleDateString();

  // Serialize all SVGs. Strip any fixed inline widths/heights so they scale,
  // and remove in-SVG title/composer/tempo text to avoid duplicates with our header.
  const serializer = new XMLSerializer();
  const svgHtml = Array.from(svgs).map(svg => {
    const clone = svg.cloneNode(true);
    stripInSvgMetadata(clone);
    clone.removeAttribute('width');
    clone.removeAttribute('height');
    clone.setAttribute('preserveAspectRatio', 'xMidYMin meet');
    clone.style.width = '100%';
    clone.style.height = 'auto';
    // Ensure xmlns is present (required when used outside DOM as standalone string).
    if (!clone.getAttribute('xmlns')) clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    return serializer.serializeToString(clone);
  }).join('\n');

  const css = `
    @page { size: ${pageSize} ${orientation}; margin: 14mm 14mm 16mm 14mm; }
    * { box-sizing: border-box; }
    html, body {
      margin: 0; padding: 0;
      background: #fff; color: #111;
      font-family: 'Palatino Linotype', 'Book Antiqua', Palatino, Georgia, serif;
      -webkit-print-color-adjust: exact; print-color-adjust: exact;
    }
    body { padding: 8mm 0; }
    .sheet-header {
      text-align: center; margin-bottom: 10mm; padding: 0 6mm 4mm 6mm;
      border-bottom: 1px solid #222;
    }
    .title { font-size: 26pt; font-weight: 600; letter-spacing: 0.5px; margin: 0 0 3mm 0; }
    .composer { font-size: 12pt; font-style: italic; color: #333; margin-bottom: 2mm; }
    .meta { font-size: 9pt; color: #666; }
    .score { padding: 0 4mm; }
    .score svg { width: 100%; height: auto; page-break-inside: avoid; display: block; margin: 0 auto 4mm; }
    .score svg text { fill: #111 !important; }
    .score svg path, .score svg line, .score svg rect, .score svg polygon, .score svg polyline {
      stroke: #111 !important; fill: #111 !important;
    }
    @media screen {
      body { max-width: ${dims.w}; margin: 16px auto; padding: 18mm; background: #fff; box-shadow: 0 4px 24px rgba(0,0,0,0.15); }
    }
    .print-toolbar {
      display: none;
      position: sticky; top: 0; background: #1a1a1a; color: #eee;
      padding: 10px; text-align: center; z-index: 10;
    }
    .print-toolbar button { padding: 6px 14px; margin: 0 4px; cursor: pointer; border: 1px solid #555; background: #333; color: #eee; border-radius: 4px; }
    .print-toolbar .hint { display:block; font-size:11px; color:#aaa; margin-top:6px; }
    @media screen { .print-toolbar { display: block; } }
    @media print  { .print-toolbar { display: none !important; } }
  `;

  // Build final HTML. Keep non-ASCII confined to values we control; we pass
  // the document through a UTF-8 Blob so browsers don't misinterpret bytes.
  const html = `<!DOCTYPE html>
<html lang="en"><head>
  <meta charset="utf-8">
  <meta http-equiv="Content-Type" content="text/html; charset=utf-8">
  <title>${escapeHtml(cleanTitle)} - Sheet Music</title>
  <style>${css}</style>
</head><body>
  <div class="print-toolbar">
    <button onclick="window.print()">&#128424; Print / Save as PDF</button>
    <button onclick="window.close()">Close</button>
    <span style="margin-left:12px;opacity:0.7">${escapeHtml(pageSize)} &middot; ${escapeHtml(orientation)}</span>
    <span class="hint">Tip: in the print dialog, turn OFF &ldquo;Headers and footers&rdquo; for a clean page.</span>
  </div>
  <header class="sheet-header">
    <h1 class="title">${escapeHtml(cleanTitle)}</h1>
    ${composerLine}
    <div class="meta">${escapeHtml(dateLine)}</div>
  </header>
  <section class="score">${svgHtml}</section>
  <script>
    window.addEventListener('load', function () {
      setTimeout(function () {
        try { window.focus(); window.print(); } catch (e) {}
      }, 300);
    });
  <\/script>
</body></html>`;

  // Use a Blob URL with explicit UTF-8 so em-dashes, non-Latin titles, etc.
  // don't get corrupted by document.write's encoding guesswork.
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);

  const win = window.open(url, '_blank', 'width=900,height=1100');
  if (!win) {
    URL.revokeObjectURL(url);
    log('Print: popup blocked — allow popups for this site', 'error');
    return false;
  }
  // Revoke the blob URL once the window has loaded the document.
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  log(`Print window opened (${pageSize} ${orientation})`, 'info');
  return true;
}
