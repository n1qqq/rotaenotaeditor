import { add, beat, compare, numeric, sub, type Beat } from './beat';

export const curves = [
  'linear',
  'power_in',
  'power_out',
  'sine_in_out',
  'arc_plus',
  'arc_minus',
  'wave',
] as const;
export type Curve = (typeof curves)[number];
export const coefficients = ['1/3', '1/2', '1', '2', '3'] as const;
export type Coefficient = (typeof coefficients)[number];
const coefficientValues: Record<Coefficient, number> = {
  '1/3': 1 / 3,
  '1/2': 0.5,
  '1': 1,
  '2': 2,
  '3': 3,
};
export interface LineNode {
  id: string;
  beat: Beat;
  angle: number;
  curve: Curve | 'end';
  coefficient: Coefficient;
}
export interface LinePath {
  id: string;
  nodes: LineNode[];
}
export interface LineSegment {
  id: string;
  path: LinePath;
  index: number;
  start: LineNode;
  end: LineNode;
}
export type Side = 'L' | 'R';
export type MainLines = Partial<Record<Side, string>>;
export const defaultCoefficient = (curve: Curve): Coefficient =>
  curve.startsWith('power_') ? '2' : '1';
export const validCombination = (curve: string, coefficient: string) =>
  ([...curves, 'end'] as string[]).includes(curve) &&
  (coefficients as readonly string[]).includes(coefficient) &&
  (!['linear', 'end'].includes(curve) || coefficient === '1');
export function segments(paths: LinePath[]): LineSegment[] {
  return paths.flatMap((path) =>
    path.nodes.slice(0, -1).map((start, index) => ({
      id: start.id,
      path,
      index,
      start,
      end: path.nodes[index + 1],
    })),
  );
}
export function validateLines(value: unknown, ids = new Set<string>()): LinePath[] {
  if (!Array.isArray(value)) throw new Error('lines');
  const unique = (id: unknown) => {
    if (typeof id !== 'string' || !id || ids.has(id)) throw new Error('line id');
    ids.add(id);
  };
  return value.map((path: LinePath) => {
    if (!path || !Array.isArray(path.nodes) || path.nodes.length < 2) throw new Error('line nodes');
    unique(path.id);
    const nodes = path.nodes.map((n, i) => {
      if (!n) throw new Error('line node');
      unique(n.id);
      const at = beat(n.beat);
      if (
        compare(at, '0') < 0 ||
        !Number.isFinite(numeric(at)) ||
        !Number.isFinite(n.angle) ||
        !validCombination(n.curve, n.coefficient) ||
        (n.curve === 'end') !== (i === path.nodes.length - 1)
      )
        throw new Error('line node');
      return { id: n.id, beat: at, angle: n.angle, curve: n.curve, coefficient: n.coefficient };
    });
    for (let i = 1; i < nodes.length; i++) {
      const a = nodes[i - 1],
        b = nodes[i],
        order = compare(a.beat, b.beat);
      if (order > 0 || (order === 0 && (b.angle - a.angle) % 360 === 0))
        throw new Error('line segment');
    }
    return { id: path.id, nodes };
  });
}
export function makeLine(
  at: Beat,
  curve: Curve = 'linear',
  coefficient: Coefficient = '1',
): LinePath {
  return {
    id: crypto.randomUUID(),
    nodes: [
      { id: crypto.randomUUID(), beat: at, angle: 0, curve, coefficient },
      { id: crypto.randomUUID(), beat: add(at, '1'), angle: 0, curve: 'end', coefficient: '1' },
    ],
  };
}
/** Normalized segment evaluator shared by geometry, thumbnails and placement. */
export function lineAngle(a: LineNode, b: LineNode, u: number): number {
  if (u <= 0) return a.angle;
  if (u >= 1) return b.angle;
  const k = coefficientValues[a.coefficient];
  const s = (c: number) => Math.sin(k * c * u) - u * Math.sin(k * c);
  let progress = u,
    offset = 0;
  switch (a.curve) {
    case 'power_in':
      progress = u ** k;
      break;
    case 'power_out':
      progress = 1 - (1 - u) ** k;
      break;
    case 'sine_in_out':
      progress = (1 - Math.cos(k * Math.PI * u)) / 2 + (u * (1 + Math.cos(k * Math.PI))) / 2;
      break;
    case 'arc_plus':
      offset = 30 * s(Math.PI);
      break;
    case 'arc_minus':
      offset = -30 * s(Math.PI);
      break;
    case 'wave':
      offset = 15 * s(4 * Math.PI);
      break;
  }
  return a.angle + (b.angle - a.angle) * progress + offset;
}
export function pathAngle(path: LinePath, at: Beat): number | undefined {
  if (compare(at, path.nodes[0].beat) < 0 || compare(at, path.nodes.at(-1)!.beat) > 0) return;
  const exact = path.nodes.filter((n) => compare(n.beat, at) === 0).at(-1);
  if (exact) return exact.angle;
  for (let i = 0; i < path.nodes.length - 1; i++) {
    const a = path.nodes[i],
      b = path.nodes[i + 1];
    if (compare(a.beat, at) < 0 && compare(at, b.beat) < 0)
      return lineAngle(a, b, numeric(sub(at, a.beat)) / numeric(sub(b.beat, a.beat)));
  }
}
export function placement(
  paths: LinePath[],
  at: Beat,
  side: Side,
  main: MainLines,
  auxiliary: string[] = [],
) {
  const fallback = side === 'L' ? 180 : 0;
  const candidates = paths.flatMap((path) => {
    const angle = pathAngle(path, at);
    return angle === undefined ? [] : [{ path, angle }];
  });
  const explicit = candidates.find((c) => c.path.id === main[side]);
  if (explicit) return { angle: explicit.angle, path: explicit.path.id, ambiguous: false };
  if (candidates.length >= 3) return { angle: fallback, path: undefined, ambiguous: true };
  const circularDistance = (angle: number) =>
    Math.abs(((((angle - fallback) % 360) + 540) % 360) - 180);
  const found = candidates
    .filter((c) => {
      if (auxiliary.includes(c.path.id)) return false;
      if (c.path.id === main[side === 'L' ? 'R' : 'L']) return false;
      const angle = ((c.path.nodes[0].angle % 360) + 360) % 360;
      return (angle >= 90 && angle < 270 ? 'L' : 'R') === side;
    })
    .sort((a, b) => circularDistance(a.angle) - circularDistance(b.angle))[0];
  return { angle: found?.angle ?? fallback, path: found?.path.id, ambiguous: false };
}
export function deleteSegments(paths: LinePath[], ids: string[]): LinePath[] {
  const deleted = new Set(ids);
  return paths.flatMap((path) => {
    if (!path.nodes.some((n) => deleted.has(n.id))) return [path];
    const result: LinePath[] = [];
    let run: LineNode[] = [];
    const finish = () => {
      if (run.length >= 2)
        result.push({
          id: result.length ? crypto.randomUUID() : path.id,
          nodes: run.map((n, i) =>
            i === run.length - 1 ? { ...n, curve: 'end', coefficient: '1' } : { ...n },
          ),
        });
      run = [];
    };
    for (let i = 0; i < path.nodes.length - 1; i++) {
      if (deleted.has(path.nodes[i].id)) finish();
      else {
        if (!run.length) run.push(path.nodes[i]);
        run.push(path.nodes[i + 1]);
      }
    }
    finish();
    return result;
  });
}

export interface LinePoint {
  x: number;
  y: number;
  u: number;
}
/** Seed by angular travel before subdivision so complete waves cannot alias to a chord. */
export function sampleLine(
  a: LineNode,
  b: LineNode,
  project: (angle: number, u: number) => { x: number; y: number },
  from = 0,
  to = 1,
): LinePoint[] {
  const point = (u: number) => ({ ...project(lineAngle(a, b, u), u), u });
  if (compare(a.beat, b.beat) === 0) return [point(0), point(1)];
  const seeds = Math.min(512, Math.max(48, Math.ceil(Math.abs(b.angle - a.angle) / 10)));
  const output = [point(from)];
  let budget = 4096;
  const split = (p: LinePoint, q: LinePoint, depth: number) => {
    const m = point((p.u + q.u) / 2);
    if (
      depth < 12 &&
      budget > 0 &&
      Math.hypot(m.x - (p.x + q.x) / 2, m.y - (p.y + q.y) / 2) > 0.75
    ) {
      budget--;
      split(p, m, depth + 1);
      split(m, q, depth + 1);
    } else output.push(q);
  };
  for (let i = 1; i <= seeds; i++)
    split(output.at(-1)!, point(from + ((to - from) * i) / seeds), 0);
  return output;
}
