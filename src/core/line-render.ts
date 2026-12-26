import { numeric, sub } from './beat';
import { sampleLine, segments, type LineNode, type LinePath } from './lines';
import { noteLeadBeats, noteOpacity, noteProjection } from './projection';
import { spawnTime, type Timing } from './timing';
import type { Preferences } from './preferences';

export function thumbnailPoints(a: LineNode, b: LineNode) {
  return sampleLine(a, b, (angle, u) => {
    const r =
      a.beat === b.beat
        ? 24
        : 28 * noteProjection(Math.max(0, numeric(sub(b.beat, a.beat))) * u, 0, 4).scale;
    return {
      x: 32 + r * Math.cos((angle * Math.PI) / 180),
      y: 30 - r * Math.sin((angle * Math.PI) / 180),
    };
  });
}
export function drawLineThumbnail(
  ctx: CanvasRenderingContext2D,
  a: LineNode,
  b: LineNode,
  x: number,
  y: number,
  width: number,
  height: number,
) {
  ctx.save();
  ctx.translate(x - width / 2, y - height / 2);
  ctx.scale(width / 64, height / 60);
  ctx.strokeStyle = '#c9fff5';
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  thumbnailPoints(a, b).forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
  ctx.stroke();
  ctx.restore();
}
export function drawLines(
  ctx: CanvasRenderingContext2D,
  paths: LinePath[],
  timing: Timing,
  time: number,
  prefs: Preferences,
  width: number,
  height: number,
) {
  const current = timing.beat(time);
  const visibleEnd = Math.max(
    current + noteLeadBeats(prefs.speed, prefs.distance),
    timing.beat(time + 0.16),
  );
  ctx.save();
  ctx.strokeStyle = '#d0fff7';
  ctx.lineWidth = 0.015 * Math.max(width, height);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const { start: a, end: b } of segments(paths)) {
    const first = numeric(a.beat),
      last = numeric(b.beat);
    if (last <= current || first > visibleEnd) continue;
    const length = last - first;
    const from = length ? Math.max(0, (current - first) / length) : 0;
    const to = length ? Math.min(1, (visibleEnd - first) / length) : 1;
    const points = sampleLine(
      a,
      b,
      (angle, u) => {
        const r = width * 0.476 * noteProjection(first + length * u, current, prefs.speed).scale;
        return {
          x: width / 2 + r * Math.cos((angle * Math.PI) / 180),
          y: height / 2 - r * Math.sin((angle * Math.PI) / 180),
        };
      },
      from,
      to,
    );
    for (let i = 1; i < points.length; i++) {
      const p = points[i - 1],
        q = points[i];
      const at = first + (length * (p.u + q.u)) / 2;
      ctx.globalAlpha = noteOpacity(time, spawnTime(at, timing, prefs.speed, prefs.distance));
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(q.x, q.y);
      ctx.stroke();
    }
  }
  ctx.restore();
}
