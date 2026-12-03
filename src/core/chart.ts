import { beat, compare, decimal, numeric, type Beat } from './beat';
export const kinds = ['tap', 'flick', 'slide', 'catch', 'rotate'] as const;
export type Kind = (typeof kinds)[number];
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
  tempos: Tempo[];
  preserved: string[];
}
export const emptyChart = (): Chart => ({
  title: '',
  author: '',
  difficulty: '',
  notes: [],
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
        if (['m', 'meta'].includes(cmd[0]) && ['b', 'bpm'].includes(cmd[1])) {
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
  return chart;
}
export function normalizeTempos(tempos: Tempo[]): Tempo[] {
  const map = new Map<Beat, Tempo>();
  map.set('0', { beat: '0', bpm: 120 });
  tempos.forEach((t) => map.set(beat(t.beat), { ...t, beat: beat(t.beat) }));
  return [...map.values()].sort((a, b) => compare(a.beat, b.beat));
}
export function serializeChart(chart: Chart): string {
  const tempos = normalizeTempos(chart.tempos).map(
    (t) => `m | bpm : ${t.bpm} | ${decimal(t.beat)}`,
  );
  const notes = [...chart.notes]
    .sort((a, b) => compare(a.beat, b.beat) || a.order - b.order)
    .map((n) =>
      n.kind === 'rotate'
        ? `n | rotate | ${n.direction} : ${decimal(n.beat)}`
        : `n | ${n.kind}${n.kind === 'slide' ? ` | ${n.size === 'large' ? 'big' : 'small'}` : ''} : ${n.angle} | ${decimal(n.beat)}`,
    );
  return (
    [...tempos, '', ...notes, ...(chart.preserved.length ? ['', ...chart.preserved] : [])].join(
      '\n',
    ) + '\n'
  );
}
export function validateProject(value: unknown): Chart {
  const c = value as Chart;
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
  return c;
}
