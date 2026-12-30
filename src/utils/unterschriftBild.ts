import type { Unterschrift } from './unterschrift';

/** Bild (PNG) einer hinterlegten Unterschrift, für Stellen, die neben den Linienzügen ein Bild speichern. */
export function unterschriftAlsPng(u: Unterschrift, breite = 600): string {
  const canvas = document.createElement('canvas');
  canvas.width = breite;
  canvas.height = Math.max(1, Math.round(breite / u.aspect));
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#0f172a';
  for (const zug of u.strokes) {
    if (zug.length === 0) continue;
    ctx.beginPath();
    ctx.moveTo(zug[0][0] * canvas.width, zug[0][1] * canvas.height);
    for (const [x, y] of zug.slice(1)) ctx.lineTo(x * canvas.width, y * canvas.height);
    if (zug.length === 1) ctx.lineTo(zug[0][0] * canvas.width + 0.1, zug[0][1] * canvas.height);
    ctx.stroke();
  }
  return canvas.toDataURL('image/png');
}
