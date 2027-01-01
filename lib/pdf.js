'use strict';
/* ============================================================
   Keepsake PDF builder — no dependencies.
   Writes a valid PDF 1.4 file (A4, warm ivory paper, pink floral
   border, botanical corners, footer "Written in the Enchanted Garden").
   Text uses the built-in Times family with WinAnsi encoding, so
   only Latin-1 characters are shown; other characters are mapped or
   replaced with "?".
   ============================================================ */

const PAGE_W = 595.28;   // A4 width in points
const PAGE_H = 841.89;   // A4 height in points
const MARGIN = 68;
const TEXT_W = PAGE_W - MARGIN * 2;
const TOP_Y = PAGE_H - 110;
const BOTTOM_Y = 100;

const C = {
  ivory: [1, 0.973, 0.925],
  pink: [0.91, 0.62, 0.70],
  pinkDeep: [0.74, 0.38, 0.52],
  blush: [0.97, 0.80, 0.85],
  petal: [0.96, 0.70, 0.79],
  sage: [0.63, 0.78, 0.63],
  gold: [0.91, 0.76, 0.48],
  ink: [0.36, 0.27, 0.38],
  soft: [0.56, 0.46, 0.58],
};

const SMART = {
  '\u2018': "'", '\u2019': "'", '\u201C': '"', '\u201D': '"',
  '\u2013': '-', '\u2014': '-', '\u2026': '...', '\u00A0': ' ',
  '\u2022': '*', '\u2122': 'TM',
};

// Keep Latin-1 characters, map the common typographic ones, drop the rest.
function sanitize(text) {
  let out = '';
  for (const ch of String(text || '')) {
    if (ch === '\r') continue;
    if (ch === '\n' || ch === '\t') { out += ch === '\t' ? ' ' : ch; continue; }
    if (SMART[ch]) { out += SMART[ch]; continue; }
    const code = ch.codePointAt(0);
    if (code >= 0x20 && code <= 0x7E) out += ch;
    else if (code >= 0xA0 && code <= 0xFF) out += ch;
    else out += '?';
  }
  return out;
}

// PDF string literal, escaping the characters that have meaning in PDF.
function pdfString(text) {
  return '(' + sanitize(text).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)') + ')';
}

const num = (n) => Number(n).toFixed(2);
const rgbFill = (c) => `${num(c[0])} ${num(c[1])} ${num(c[2])} rg`;
const rgbStroke = (c) => `${num(c[0])} ${num(c[1])} ${num(c[2])} RG`;

// Rough width estimate for Times (average character ~0.47em), used for wrapping and centring.
const measure = (text, size) => text.length * size * 0.47;

function wrap(text, size, maxWidth) {
  const lines = [];
  for (const paragraph of sanitize(text).split('\n')) {
    if (!paragraph.trim()) { lines.push(''); continue; }
    let line = '';
    for (const word of paragraph.split(/\s+/)) {
      const candidate = line ? `${line} ${word}` : word;
      if (measure(candidate, size) <= maxWidth) { line = candidate; continue; }
      if (line) lines.push(line);
      // very long words are split across lines
      let rest = word;
      while (measure(rest, size) > maxWidth) {
        const fit = Math.max(1, Math.floor(maxWidth / (size * 0.47)));
        lines.push(rest.slice(0, fit));
        rest = rest.slice(fit);
      }
      line = rest;
    }
    if (line) lines.push(line);
  }
  return lines;
}

/* ---------- drawing helpers (PDF content-stream operators) ---------- */

function ellipsePath(cx, cy, rx, ry) {
  const k = 0.5523;
  return [
    `${num(cx)} ${num(cy + ry)} m`,
    `${num(cx + rx * k)} ${num(cy + ry)} ${num(cx + rx)} ${num(cy + ry * k)} ${num(cx + rx)} ${num(cy)} c`,
    `${num(cx + rx)} ${num(cy - ry * k)} ${num(cx + rx * k)} ${num(cy - ry)} ${num(cx)} ${num(cy - ry)} c`,
    `${num(cx - rx * k)} ${num(cy - ry)} ${num(cx - rx)} ${num(cy - ry * k)} ${num(cx - rx)} ${num(cy)} c`,
    `${num(cx - rx)} ${num(cy + ry * k)} ${num(cx - rx * k)} ${num(cy + ry)} ${num(cx)} ${num(cy + ry)} c h`,
  ].join('\n');
}

// A petal or leaf from base (x,y) pointing along `angle` (radians), length `len`.
function petalOps(x, y, angle, len, width) {
  const ca = Math.cos(angle), sa = Math.sin(angle);
  const P = (u, v) => [x + u * ca - v * sa, y + u * sa + v * ca];
  const pts = [
    P(0, 0),
    P(width, len * 0.3), P(width * 0.9, len * 0.9), P(0, len),
    P(-width * 0.9, len * 0.9), P(-width, len * 0.3), P(0, 0),
  ];
  return [
    `${num(pts[0][0])} ${num(pts[0][1])} m`,
    `${num(pts[1][0])} ${num(pts[1][1])} ${num(pts[2][0])} ${num(pts[2][1])} ${num(pts[3][0])} ${num(pts[3][1])} c`,
    `${num(pts[4][0])} ${num(pts[4][1])} ${num(pts[5][0])} ${num(pts[5][1])} ${num(pts[6][0])} ${num(pts[6][1])} c h`,
  ].join('\n');
}

function drawFlower(x, y, r, petalColor, centreColor) {
  const ops = [];
  for (let i = 0; i < 6; i++) {
    ops.push(rgbFill(petalColor), petalOps(x, y, (Math.PI * 2 * i) / 6, r, r * 0.42), 'f');
  }
  ops.push(rgbFill(centreColor), ellipsePath(x, y, r * 0.26, r * 0.26), 'f');
  return ops;
}

function drawLeaf(x, y, angle, len) {
  return [rgbFill(C.sage), petalOps(x, y, angle, len, len * 0.22), 'f'];
}

function drawSprig(x, y, angle, len, direction) {
  // a curved-looking stem drawn as a line, with paired leaves and a bloom at the tip
  const tipX = x + Math.cos(angle) * len;
  const tipY = y + Math.sin(angle) * len;
  const ops = [rgbStroke(C.sage), '1.1 w', `${num(x)} ${num(y)} m ${num(tipX)} ${num(tipY)} l S`];
  for (let i = 1; i <= 3; i++) {
    const t = i / 4;
    const sx = x + (tipX - x) * t;
    const sy = y + (tipY - y) * t;
    ops.push(...drawLeaf(sx, sy, angle + direction * 0.9, len * 0.22));
    ops.push(...drawLeaf(sx, sy, angle - direction * 0.9, len * 0.2));
  }
  ops.push(...drawFlower(tipX, tipY, len * 0.2, C.petal, C.gold));
  return ops;
}

function drawFrame() {
  const ops = [];
  // double pink border with rounded-looking corners
  ops.push(rgbStroke(C.pink), '1.4 w', `${num(30)} ${num(30)} ${num(PAGE_W - 60)} ${num(PAGE_H - 60)} re S`);
  ops.push(rgbStroke(C.blush), '0.6 w', `${num(36)} ${num(36)} ${num(PAGE_W - 72)} ${num(PAGE_H - 72)} re S`);

  // flowers and sprigs in the four corners
  const corners = [
    { x: 46, y: PAGE_H - 46, a: -Math.PI / 4 },
    { x: PAGE_W - 46, y: PAGE_H - 46, a: -3 * Math.PI / 4 },
    { x: 46, y: 46, a: Math.PI / 4 },
    { x: PAGE_W - 46, y: 46, a: 3 * Math.PI / 4 },
  ];
  for (const c of corners) {
    ops.push(...drawSprig(c.x, c.y, c.a, 58, c.a > -Math.PI / 2 && c.a < Math.PI / 2 ? 1 : -1));
    ops.push(...drawFlower(c.x, c.y, 13, C.petal, C.gold));
  }
  return ops;
}

function drawFooter() {
  const text = 'Written in the Enchanted Garden';
  const size = 10;
  const x = (PAGE_W - measure(text, size)) / 2;
  return [
    rgbFill(C.soft),
    `BT /F2 ${size} Tf 1 0 0 1 ${num(x)} ${num(56)} Tm ${pdfString(text)} Tj ET`,
  ];
}

/* ---------- layout ---------- */

function buildLetterPdf({ recipient = '', title = '', content = '', sender = '' }) {
  const pages = [];
  let ops = [];
  let y = TOP_Y;

  function newPage() {
    if (ops.length) pages.push(ops);
    ops = [];
    ops.push(rgbFill(C.ivory), `0 0 ${num(PAGE_W)} ${num(PAGE_H)} re f`);
    ops.push(...drawFrame());
    ops.push(...drawFooter());
    y = TOP_Y;
  }

  function ensureSpace(lineHeight) {
    if (y - lineHeight < BOTTOM_Y) newPage();
  }

  function text(line, { font = 'F1', size = 12, color = C.ink, align = 'left', lineHeight = size * 1.55 } = {}) {
    ensureSpace(lineHeight);
    let x = MARGIN;
    if (align === 'center') x = (PAGE_W - measure(line, size)) / 2;
    if (align === 'right') x = PAGE_W - MARGIN - measure(line, size);
    ops.push(rgbFill(color), `BT /${font} ${num(size)} Tf 1 0 0 1 ${num(x)} ${num(y)} Tm ${pdfString(line)} Tj ET`);
    y -= lineHeight;
  }

  function paragraph(body, options) {
    for (const line of wrap(body, options.size || 12, TEXT_W)) text(line, options);
  }

  function ornamentRule() {
    ensureSpace(34);
    const cx = PAGE_W / 2;
    ops.push(rgbStroke(C.blush), '0.8 w', `${num(cx - 120)} ${num(y)} m ${num(cx - 16)} ${num(y)} l S`);
    ops.push(rgbStroke(C.blush), `${num(cx + 16)} ${num(y)} m ${num(cx + 120)} ${num(y)} l S`);
    ops.push(...drawFlower(cx, y, 6, C.petal, C.gold));
    y -= 30;
  }

  newPage();

  // Title and ornament
  const headline = (title || 'A little letter').trim();
  for (const line of wrap(headline, 26, TEXT_W - 40)) {
    text(line, { font: 'F2', size: 26, color: C.pinkDeep, align: 'center', lineHeight: 34 });
  }
  ornamentRule();

  // Greeting
  const to = (recipient || '').trim();
  text(to ? `Dear ${to},` : 'Dear friend,', { font: 'F2', size: 15, color: C.pinkDeep, lineHeight: 26 });
  y -= 6;

  // Body: keep the writer's own paragraphs and spacing
  for (const block of sanitize(content).split(/\n+/)) {
    if (!block.trim()) continue;
    paragraph(block, { size: 12.5, lineHeight: 20 });
    y -= 6;
  }

  // Sign-off
  y -= 14;
  const from = (sender || '').trim();
  ensureSpace(60);
  text('With love,', { font: 'F2', size: 14, color: C.ink, lineHeight: 22 });
  if (from) text(from, { font: 'F2', size: 16, color: C.pinkDeep, lineHeight: 22 });

  pages.push(ops);
  return serialize(pages, headline);
}

/* ---------- PDF serialisation ---------- */

function serialize(pages, title) {
  const bodies = [];
  const put = (body) => { bodies.push(body); return bodies.length; };

  const catalogId = put('');
  const pagesId = put('');
  const f1 = put('<< /Type /Font /Subtype /Type1 /BaseFont /Times-Roman /Encoding /WinAnsiEncoding >>');
  const f2 = put('<< /Type /Font /Subtype /Type1 /BaseFont /Times-Italic /Encoding /WinAnsiEncoding >>');
  const infoId = put(`<< /Title ${pdfString(title)} /Producer (Enchanted Letter Garden) /Creator (Enchanted Letter Garden) >>`);

  const kids = [];
  for (const pageOps of pages) {
    const stream = pageOps.join('\n');
    const contentId = put(`<< /Length ${Buffer.byteLength(stream, 'latin1')} >>\nstream\n${stream}\nendstream`);
    const pageId = put(
      `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${num(PAGE_W)} ${num(PAGE_H)}] ` +
      `/Resources << /Font << /F1 ${f1} 0 R /F2 ${f2} 0 R >> >> /Contents ${contentId} 0 R >>`
    );
    kids.push(`${pageId} 0 R`);
  }
  bodies[catalogId - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`;
  bodies[pagesId - 1] = `<< /Type /Pages /Kids [${kids.join(' ')}] /Count ${kids.length} >>`;

  // Everything is Latin-1, so string length equals byte length and offsets are exact.
  let out = '%PDF-1.4\n%\u00E2\u00E3\u00CF\u00D3\n';
  const offsets = [];
  bodies.forEach((body, i) => {
    offsets.push(out.length);
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xrefAt = out.length;
  out += `xref\n0 ${bodies.length + 1}\n0000000000 65535 f \n`;
  for (const off of offsets) out += `${String(off).padStart(10, '0')} 00000 n \n`;
  out += `trailer\n<< /Size ${bodies.length + 1} /Root ${catalogId} 0 R /Info ${infoId} 0 R >>\n`;
  out += `startxref\n${xrefAt}\n%%EOF\n`;

  return Buffer.from(out, 'latin1');
}

module.exports = { buildLetterPdf, sanitize, wrap };
