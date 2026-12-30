import { beat, compare, decimal, numeric, type Beat } from './beat';
import { validCombination, validateLines, type LinePath, type LineNode } from './lines';
export const kinds = ['tap', 'flick', 'slide', 'catch', 'rotate'] as const;
export type Kind = (typeof kinds)[number];
const kindCode = Object.freeze({
  tap: 't',
  flick: 'f',
  slide: 's',
  catch: 'c',
  rotate: 'r',
} as const satisfies Record<Kind, string>);
const directionCode = Object.freeze({
  cw: 'c',
  ccw: 'cc',
} as const);
const sizeCode = Object.freeze({
  small: 's',
  large: 'b',
} as const);
const curveCode = Object.freeze({
  linear: 'l',
  power_in: 'pi',
  power_out: 'po',
  sine_in_out: 's',
  arc_plus: 'ap',
  arc_minus: 'am',
  wave: 'w',
  end: 'end',
} as const satisfies Record<LineNode['curve'], string>);
const curveAliases: Record<string, LineNode['curve']> = {
  linear: 'linear',
  l: 'linear',
  power_in: 'power_in',
  pi: 'power_in',
  power_out: 'power_out',
  po: 'power_out',
  sine_in_out: 'sine_in_out',
  s: 'sine_in_out',
  arc_plus: 'arc_plus',
  ap: 'arc_plus',
  arc_minus: 'arc_minus',
  am: 'arc_minus',
  wave: 'wave',
  w: 'wave',
  end: 'end',
};
export type Note = { id: string; kind: Kind; beat: Beat; order: number } & (
  | { kind: 'rotate'; direction: 'cw' | 'ccw' }
  | { kind: 'slide'; angle: number; size: 'small' | 'large' }
  | { kind: 'tap' | 'flick' | 'catch'; angle: number }
);
export interface Tempo {
  beat: Beat;
  bpm: number;
}
export interface Chart {
  title: string;
  author: string;
  difficulty: string;
  notes: Note[];
  lines: LinePath[];
  tempos: Tempo[];
  preserved: string[];
}
export const emptyChart = (): Chart => ({
  title: '',
  author: '',
  difficulty: '',
  notes: [],
  lines: [],
  tempos: [{ beat: '0', bpm: 120 }],
  preserved: [],
});
export function makeNote(kind: Kind, at: Beat, order = 0): Note {
  const base = { id: crypto.randomUUID(), kind, beat: at, order };
  if (kind === 'rotate') return { ...base, kind, direction: 'cw' };
  if (kind === 'slide') return { ...base, kind, angle: 0, size: 'small' };
  return { ...base, kind, angle: 0 };
}
export const groupKey = (n: Pick<Note, 'kind' | 'beat'>) => `${n.kind}:${n.beat}`;
export function groups(notes: Note[]): Note[][] {
  const map = new Map<string, Note[]>();
  for (const n of notes) {
    const key = groupKey(n);
    if (!map.has(key)) map.set(key, []);
    map.get(key)!.push(n);
  }
  return [...map.values()].map((g) => g.sort((a, b) => a.order - b.order));
}
export function expandSelection(notes: Note[], ids: string[]): string[] {
  const keys = new Set(notes.filter((n) => ids.includes(n.id)).map(groupKey));
  return notes.filter((n) => keys.has(groupKey(n))).map((n) => n.id);
}
export class ChartError extends Error {
  constructor(
    public line: number,
    public reason: string,
  ) {
    super(`${line}: ${reason}`);
  }
}
const aliases: Record<string, Kind> = {
  t: 'tap',
  tap: 'tap',
  f: 'flick',
  flick: 'flick',
  s: 'slide',
  slide: 'slide',
  d: 'slide',
  drag: 'slide',
  c: 'catch',
  catch: 'catch',
  r: 'rotate',
  rotate: 'rotate',
};
export function parseChart(text: string): Chart {
  const chart = emptyChart();
  const lineRows = new Map<number, Map<number, { node: LineNode; line: number }>>();
  chart.tempos = [];
  text
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .forEach((raw, i) => {
      const marker = raw.includes('//') ? raw.indexOf('//') : raw.indexOf('#');
      const line = (marker < 0 ? raw : raw.slice(0, marker)).trim();
      if (!line) return;
      const colon = line.indexOf(':');
      if (colon < 0) {
        if (/^(?:m|meta)\s*\|\s*(?:l|line)\b/.test(line))
          throw new ChartError(i + 1, 'line parameters');
        chart.preserved.push(raw);
        return;
      }
      const cmd = line
        .slice(0, colon)
        .split('|')
        .map((s) => s.trim());
      const args = line
        .slice(colon + 1)
        .split('|')
        .map((s) => s.trim());
      try {
        if (['m', 'meta'].includes(cmd[0]) && ['l', 'line'].includes(cmd[1])) {
          if (
            cmd.length !== 2 ||
            args.length !== 6 ||
            !/^\d+$/.test(args[0]) ||
            !/^\d+$/.test(args[1]) ||
            !Number.isSafeInteger(+args[0]) ||
            !Number.isSafeInteger(+args[1]) ||
            !/^[+]?\d+(?:\.\d+)?$/.test(args[2]) ||
            !/^[+-]?\d+(?:\.\d+)?$/.test(args[3])
          )
            throw new Error('line parameters');
          const nodes = lineRows.get(+args[0]) ?? new Map();
          if (nodes.has(+args[1])) throw new Error('line duplicate');
          nodes.set(+args[1], {
            line: i + 1,
            node: {
              id: crypto.randomUUID(),
              beat: beat(args[2]),
              angle: +args[3],
              curve: curveAliases[args[4]],
              coefficient: args[5] as LineNode['coefficient'],
            },
          });
          lineRows.set(+args[0], nodes);
        } else if (['m', 'meta'].includes(cmd[0]) && ['b', 'bpm'].includes(cmd[1])) {
          if (args.length !== 2 || !args[0] || !Number.isFinite(+args[0]) || +args[0] <= 0)
            throw new Error('bpm');
          const at = beat(args[1]);
          if (numeric(at) < 0) throw new Error('beat');
          chart.tempos.push({ beat: at, bpm: +args[0] });
        } else if (['n', 'note'].includes(cmd[0]) && aliases[cmd[1]]) {
          const kind = aliases[cmd[1]],
            rotating = kind === 'rotate';
          if (args.length !== (rotating ? 1 : 2)) throw new Error('parameters');
          const at = beat(args[rotating ? 0 : 1]);
          if (numeric(at) < 0) throw new Error('beat');
          const n = makeNote(kind, at, chart.notes.length);
          if (n.kind !== 'rotate') {
            if (!args[0] || !Number.isFinite(+args[0])) throw new Error('angle');
            n.angle = +args[0];
          }
          if (n.kind === 'slide') {
            if (
              cmd[2] &&
              !['s', 'small', 'l', 'little', 'b', 'big', 'L', 'Large'].includes(cmd[2])
            ) {
              chart.preserved.push(raw);
              return;
            }
            n.size = ['b', 'big', 'L', 'Large'].includes(cmd[2]) ? 'large' : 'small';
          } else if (n.kind === 'rotate') {
            if (
              cmd[2] &&
              ![
                'c',
                'cw',
                'clockwise',
                'r',
                'red',
                'cc',
                'ccw',
                'counterclockwise',
                'b',
                'blue',
              ].includes(cmd[2])
            ) {
              chart.preserved.push(raw);
              return;
            }
            n.direction = ['cc', 'ccw', 'counterclockwise', 'b', 'blue'].includes(cmd[2])
              ? 'ccw'
              : 'cw';
          }
          if (cmd.length > (['slide', 'rotate'].includes(kind) ? 3 : 2)) {
            chart.preserved.push(raw);
            return;
          }
          chart.notes.push(n);
        } else chart.preserved.push(raw);
      } catch (e) {
        throw new ChartError(i + 1, e instanceof Error ? e.message : 'invalid');
      }
    });
  chart.tempos = normalizeTempos(chart.tempos);
  for (const [, rows] of [...lineRows].sort((a, b) => a[0] - b[0])) {
    const ordered = [...rows].sort((a, b) => a[0] - b[0]);
    try {
      if (ordered.some(([index], i) => index !== i)) throw new Error('line sequence');
      ordered.forEach(([, row], i) => {
        const n = row.node,
          previous = ordered[i - 1]?.[1].node;
        if (
          !Number.isFinite(n.angle) ||
          !Number.isFinite(numeric(n.beat)) ||
          !validCombination(n.curve, n.coefficient) ||
          (n.curve === 'end') !== (i === ordered.length - 1) ||
          (previous &&
            (compare(previous.beat, n.beat) > 0 ||
              (compare(previous.beat, n.beat) === 0 && (n.angle - previous.angle) % 360 === 0)))
        )
          throw new ChartError(row.line, 'line node');
      });
      chart.lines.push(
        ...validateLines([{ id: crypto.randomUUID(), nodes: ordered.map(([, row]) => row.node) }]),
      );
    } catch (error) {
      if (error instanceof ChartError) throw error;
      throw new ChartError(ordered[0][1].line, error instanceof Error ? error.message : 'line');
    }
  }
  return chart;
}
export function normalizeTempos(tempos: Tempo[]): Tempo[] {
  const map = new Map<Beat, Tempo>();
  map.set('0', { beat: '0', bpm: 120 });
  tempos.forEach((t) => map.set(beat(t.beat), { ...t, beat: beat(t.beat) }));
  return [...map.values()].sort((a, b) => compare(a.beat, b.beat));
}
export function serializeChart(chart: Chart): string {
  const lines = validateLines(chart.lines).flatMap((path, p) =>
    path.nodes.map((n, i) => {
      if (
        i &&
        compare(path.nodes[i - 1].beat, n.beat) < 0 &&
        compare(beat(decimal(path.nodes[i - 1].beat)), beat(decimal(n.beat))) >= 0
      )
        throw new Error('Line beats collapse on export; save .rota.json');
      return `m | l : ${p} | ${i} | ${decimal(n.beat)} | ${decimal(beat(n.angle))} | ${curveCode[n.curve]} | ${n.coefficient}`;
    }),
  );
  const tempos = normalizeTempos(chart.tempos).map(
    (t) => `m | bpm : ${t.bpm} | ${decimal(t.beat)}`,
  );
  const notes = [...chart.notes]
    .sort((a, b) => compare(a.beat, b.beat) || a.order - b.order)
    .map((n) =>
      n.kind === 'rotate'
        ? `n | ${kindCode[n.kind]} | ${directionCode[n.direction]} : ${decimal(n.beat)}`
        : `n | ${kindCode[n.kind]}${n.kind === 'slide' ? ` | ${sizeCode[n.size]}` : ''} : ${n.angle} | ${decimal(n.beat)}`,
    );
  return (
    [
      ...tempos,
      ...lines,
      '',
      ...notes,
      ...(chart.preserved.length ? ['', ...chart.preserved] : []),
    ].join('\n') + '\n'
  );
}
export function validateProject(value: unknown, version = 2): Chart {
  const c = structuredClone(value) as Chart;
  if (version !== 1 && version !== 2) throw new Error('version');
  if (
    !c ||
    !Array.isArray(c.notes) ||
    !Array.isArray(c.tempos) ||
    !Array.isArray(c.preserved) ||
    !c.preserved.every((x) => typeof x === 'string')
  )
    throw new Error('project');
  if (!['title', 'author', 'difficulty'].every((k) => typeof c[k as keyof Chart] === 'string'))
    throw new Error('project');
  const ids = new Set<string>();
  for (const n of c.notes) {
    if (
      !kinds.includes(n.kind) ||
      typeof n.id !== 'string' ||
      ids.has(n.id) ||
      !Number.isFinite(n.order) ||
      numeric(beat(n.beat)) < 0
    )
      throw new Error('note');
    ids.add(n.id);
    n.beat = beat(n.beat);
    if (n.kind === 'rotate') {
      if (!['cw', 'ccw'].includes(n.direction)) throw new Error('direction');
    } else {
      if (!Number.isFinite(n.angle)) throw new Error('angle');
      if (n.kind === 'slide' && !['small', 'large'].includes(n.size)) throw new Error('size');
    }
  }
  for (const t of c.tempos)
    if (!Number.isFinite(t.bpm) || t.bpm <= 0 || numeric(beat(t.beat)) < 0)
      throw new Error('tempo');
  c.tempos = normalizeTempos(c.tempos);
  c.lines = validateLines(version === 1 ? [] : c.lines, ids);
  return c;
}
