#!/usr/bin/env node
// Draws the .excalidraw files of docs/diagrams as .svg beside them, because GitHub does not draw the
// source. Run it after editing a diagram: node tools/excalidraw-svg.mjs
// It knows the shapes these diagrams use (rectangle, ellipse, diamond, line, arrow, text), draws them
// with straight strokes, and refuses any other so nothing disappears in silence.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const folder = join(dirname(fileURLToPath(import.meta.url)), '..', 'docs', 'diagrams');
const escape = (s) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const n = (v) => Math.round(v * 10) / 10;

function bounds(e) {
  if (!e.points) return [e.x, e.y, e.x + e.width, e.y + e.height];
  const xs = e.points.map((p) => e.x + p[0]);
  const ys = e.points.map((p) => e.y + p[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

function stroke(e) {
  const dash = e.strokeStyle === 'dashed' ? ' stroke-dasharray="8 6"' : e.strokeStyle === 'dotted' ? ' stroke-dasharray="2 5"' : '';
  return `stroke="${e.strokeColor}" stroke-width="${e.strokeWidth}"${dash}`;
}

function head(from, to, colour) {
  const angle = Math.atan2(to[1] - from[1], to[0] - from[0]);
  const side = (turn) => `${n(to[0] - 11 * Math.cos(angle + turn))},${n(to[1] - 11 * Math.sin(angle + turn))}`;
  return `<polygon points="${n(to[0])},${n(to[1])} ${side(0.42)} ${side(-0.42)}" fill="${colour}"/>`;
}

function text(e, onLine) {
  const lines = e.text.split('\n');
  const height = e.fontSize * e.lineHeight;
  const anchor = { left: 'start', center: 'middle', right: 'end' }[e.textAlign];
  const x = e.textAlign === 'center' ? e.x + e.width / 2 : e.textAlign === 'right' ? e.x + e.width : e.x;
  // A label on an arrow covers the line under it, or the two are read over each other.
  const cover = onLine
    ? `<rect x="${n(e.x - 4)}" y="${n(e.y)}" width="${n(e.width + 8)}" height="${n(e.height)}" fill="#ffffff"/>`
    : '';
  return cover + lines.map((line, i) =>
    `<text x="${n(x)}" y="${n(e.y + height * i + e.fontSize)}" font-size="${e.fontSize}" text-anchor="${anchor}" fill="${e.strokeColor}">${escape(line)}</text>`).join('');
}

function shape(e, byId) {
  const fill = e.backgroundColor === 'transparent' ? 'none' : e.backgroundColor;
  if (e.type === 'rectangle') {
    return `<rect x="${n(e.x)}" y="${n(e.y)}" width="${n(e.width)}" height="${n(e.height)}" rx="${e.roundness ? 8 : 0}" fill="${fill}" ${stroke(e)}/>`;
  }
  if (e.type === 'ellipse') {
    return `<ellipse cx="${n(e.x + e.width / 2)}" cy="${n(e.y + e.height / 2)}" rx="${n(e.width / 2)}" ry="${n(e.height / 2)}" fill="${fill}" ${stroke(e)}/>`;
  }
  if (e.type === 'diamond') {
    const points = [[e.width / 2, 0], [e.width, e.height / 2], [e.width / 2, e.height], [0, e.height / 2]];
    return `<polygon points="${points.map((p) => `${n(e.x + p[0])},${n(e.y + p[1])}`).join(' ')}" fill="${fill}" ${stroke(e)}/>`;
  }
  if (e.type === 'arrow' || e.type === 'line') {
    const points = e.points.map((p) => [e.x + p[0], e.y + p[1]]);
    let drawn = `<polyline points="${points.map((p) => p.map(n).join(',')).join(' ')}" fill="none" ${stroke(e)}/>`;
    if (e.endArrowhead) drawn += head(points.at(-2), points.at(-1), e.strokeColor);
    if (e.startArrowhead) drawn += head(points[1], points[0], e.strokeColor);
    return drawn;
  }
  if (e.type === 'text') return text(e, byId.get(e.containerId)?.type === 'arrow');
  throw new Error(`cannot draw a ${e.type}`);
}

for (const name of readdirSync(folder).filter((f) => f.endsWith('.excalidraw'))) {
  const elements = JSON.parse(readFileSync(join(folder, name), 'utf8')).elements.filter((e) => !e.isDeleted);
  const byId = new Map(elements.map((e) => [e.id, e]));
  const boxes = elements.map(bounds);
  const left = Math.min(...boxes.map((b) => b[0])) - 20;
  const top = Math.min(...boxes.map((b) => b[1])) - 20;
  const width = Math.max(...boxes.map((b) => b[2])) + 20 - left;
  const height = Math.max(...boxes.map((b) => b[3])) + 20 - top;
  // Shapes and lines first, then every text, so that no line crosses a word.
  const ordered = [...elements.filter((e) => e.type !== 'text'), ...elements.filter((e) => e.type === 'text')];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${n(width)}" height="${n(height)}" viewBox="${n(left)} ${n(top)} ${n(width)} ${n(height)}" font-family="Helvetica, Arial, sans-serif">
<rect x="${n(left)}" y="${n(top)}" width="${n(width)}" height="${n(height)}" fill="#ffffff"/>
${ordered.map((e) => shape(e, byId)).join('\n')}
</svg>
`;
  writeFileSync(join(folder, name.replace(/\.excalidraw$/, '.svg')), svg);
  console.log(`${name} -> ${elements.length} elements`);
}
