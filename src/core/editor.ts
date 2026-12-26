import { add, compare, sub, type Beat } from './beat';
import {
  emptyChart,
  expandSelection,
  groupKey,
  makeNote,
  type Chart,
  type Kind,
  type Note,
} from './chart';
import {
  deleteSegments,
  makeLine,
  placement,
  segments,
  type LinePath,
  type Curve,
  type Coefficient,
  type Side,
  type MainLines,
} from './lines';
export const selectionIds = (chart: Chart, ids: string[]) => [
  ...expandSelection(chart.notes, ids),
  ...segments(chart.lines)
    .filter((s) => ids.includes(s.id))
    .map((s) => s.id),
];
export const allIds = (chart: Chart) => [
  ...chart.notes.map((n) => n.id),
  ...segments(chart.lines).map((s) => s.id),
];
export function relocateObjects(chart: Chart, ids: string[], delta: Beat, merge: boolean) {
  const moved = relocate(
    chart,
    chart.notes.filter((n) => ids.includes(n.id)),
    delta,
    false,
    merge,
  );
  if (!moved) return null;
  const lines = chart.lines.map((path) =>
    path.nodes.slice(0, -1).some((n) => ids.includes(n.id))
      ? { ...path, nodes: path.nodes.map((n) => ({ ...n, beat: add(n.beat, delta) })) }
      : path,
  );
  if (lines.some((p) => compare(p.nodes[0].beat, '0') < 0)) return null;
  return {
    chart: { ...moved.chart, lines },
    selected: selectionIds({ ...moved.chart, lines }, [...moved.selected, ...ids]),
  };
}
export interface Snapshot {
  chart: Chart;
  selected: string[];
}
interface Entry {
  before: Snapshot;
  after: Snapshot;
}
const clone = <T>(v: T): T => structuredClone(v);
export function toggleSelection(base: string[], hits: string[]): string[] {
  const next = new Set(base);
  for (const id of hits) next.has(id) ? next.delete(id) : next.add(id);
  return [...next];
}
export function relocate(
  chart: Chart,
  notes: Note[],
  delta: Beat,
  copy: boolean,
  merge: boolean,
): { chart: Chart; selected: string[] } | null {
  const moving = new Set(copy ? [] : notes.map((n) => n.id));
  const existing = chart.notes.filter((n) => !moving.has(n.id));
  const occupied = new Set(existing.map(groupKey));
  let order = Math.max(-1, ...chart.notes.map((n) => n.order)) + 1;
  const candidates = [...notes]
    .sort((a, b) => a.order - b.order)
    .map((n) => ({
      ...clone(n),
      id: copy ? crypto.randomUUID() : n.id,
      beat: add(n.beat, delta),
      order: order++,
    }));
  if (candidates.some((n) => compare(n.beat, '0') < 0 || (!merge && occupied.has(groupKey(n)))))
    return null;
  const result = { ...chart, notes: [...existing, ...candidates] };
  return {
    chart: result,
    selected: expandSelection(
      result.notes,
      candidates.map((n) => n.id),
    ),
  };
}
/** Temporary gestures never enter history or persistence until settled. */
export class Editor {
  gestureActive = false;
  chart: Chart;
  selected: string[] = [];
  clipboard: Note[] = [];
  clipboardLines: LinePath[] = [];
  side: Side = 'R';
  heldSide: Side | null = null;
  mainLines: MainLines = {};
  auxiliaryLines: string[] = [];
  lineCurve: Curve = 'linear';
  lineCoefficient: Coefficient = '1';
  lineCount = 1;
  undoStack: Entry[] = [];
  redoStack: Entry[] = [];
  private listeners = new Set<() => void>();
  private version = 0;
  private staged: { base: Snapshot; id: number } | null = null;
  private serial = 0;
  onCommit: ((chart: Chart) => void) | null = null;
  constructor(chart = emptyChart()) {
    this.chart = clone(chart);
  }
  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  };
  getVersion = () => this.version;
  emit() {
    this.version++;
    this.listeners.forEach((f) => f());
  }
  snapshot(): Snapshot {
    return clone({ chart: this.chart, selected: this.selected });
  }
  get stageId() {
    return this.staged?.id;
  }
  begin() {
    this.flush();
    const id = ++this.serial;
    this.staged = { base: this.snapshot(), id };
    return id;
  }
  preview(chart: Chart, selected = this.selected) {
    this.chart = chart;
    this.selected = selected;
    this.emit();
  }
  rollback() {
    if (!this.staged) return;
    const base = this.staged.base;
    this.staged = null;
    this.chart = base.chart;
    this.selected = base.selected;
    this.emit();
  }
  flush() {
    if (!this.staged) return;
    const base = this.staged.base;
    this.staged = null;
    this.record(base);
  }
  private record(before: Snapshot) {
    if (JSON.stringify(before.chart) !== JSON.stringify(this.chart)) {
      this.pruneLineRoles();
      this.undoStack.push({ before, after: this.snapshot() });
      if (this.undoStack.length > 300) this.undoStack.shift();
      this.redoStack = [];
      this.onCommit?.(this.chart);
    }
    this.emit();
  }
  commit(chart: Chart, selected = this.selected) {
    this.flush();
    const before = this.snapshot();
    this.chart = chart;
    this.selected = selectionIds(chart, selected);
    this.record(before);
  }
  select(ids: string[]) {
    this.selected = selectionIds(this.chart, ids);
    this.emit();
  }
  replace(chart: Chart) {
    this.rollback();
    this.chart = clone(chart);
    this.mainLines = {};
    this.auxiliaryLines = [];
    this.side = 'R';
    this.heldSide = null;
    this.selected = [];
    this.undoStack = [];
    this.redoStack = [];
    this.onCommit?.(this.chart);
    this.emit();
  }
  add(kind: Kind, at: Beat, count = 1, temporary = false) {
    const order = Math.max(-1, ...this.chart.notes.map((n) => n.order)) + 1;
    const notes = Array.from({ length: count }, (_, i) => this.placedNote(kind, at, order + i));
    const chart = { ...this.chart, notes: [...this.chart.notes, ...notes] };
    if (temporary) this.preview(chart, []);
    else this.commit(chart, []);
  }
  delete(ids: string[], temporary = false) {
    const chart = {
      ...this.chart,
      notes: this.chart.notes.filter((n) => !ids.includes(n.id)),
      lines: deleteSegments(this.chart.lines, ids),
    };
    const selected = this.selected.filter((id) => !ids.includes(id));
    if (temporary) this.preview(chart, selected);
    else this.commit(chart, selected);
  }
  copy() {
    this.flush();
    const notes = this.chart.notes.filter((n) => this.selected.includes(n.id));
    const lines = this.chart.lines.filter((p) =>
      p.nodes.slice(0, -1).some((n) => this.selected.includes(n.id)),
    );
    if (notes.length || lines.length) {
      this.clipboard = clone(notes);
      this.clipboardLines = clone(lines);
    }
  }
  paste(at: Beat, merge: boolean) {
    this.flush();
    const beats = [
      ...this.clipboard.map((n) => n.beat),
      ...this.clipboardLines.map((p) => p.nodes[0].beat),
    ];
    if (!beats.length) return true;
    const first = beats.reduce((a, b) => (compare(a, b) < 0 ? a : b));
    const delta = sub(at, first);
    const result = relocate(this.chart, this.clipboard, delta, true, merge);
    if (!result) return false;
    const lines = this.clipboardLines.map((p) => ({
      id: crypto.randomUUID(),
      nodes: p.nodes.map((n) => ({ ...n, id: crypto.randomUUID(), beat: add(n.beat, delta) })),
    }));
    if (lines.some((p) => compare(p.nodes[0].beat, '0') < 0)) return false;
    result.chart.lines = [...this.chart.lines, ...lines];
    result.selected.push(...segments(lines).map((s) => s.id));
    this.commit(result.chart, result.selected);
    return true;
  }
  placedNote(kind: Kind, at: Beat, order: number, side = this.side): Note {
    const n = makeNote(kind, at, order);
    if (n.kind !== 'rotate')
      n.angle = placement(this.chart.lines, at, side, this.mainLines, this.auxiliaryLines).angle;
    return n;
  }
  addLine(at: Beat, count = this.lineCount, temporary = false) {
    const lines = Array.from({ length: count }, () =>
      makeLine(at, this.lineCurve, this.lineCoefficient),
    );
    const chart = { ...this.chart, lines: [...this.chart.lines, ...lines] };
    if (temporary) this.preview(chart, []);
    else this.commit(chart, []);
  }
  private pruneLineRoles() {
    for (const side of ['L', 'R'] as const)
      if (this.mainLines[side] && !this.chart.lines.some((p) => p.id === this.mainLines[side]))
        delete this.mainLines[side];
    this.auxiliaryLines = this.auxiliaryLines.filter((id) =>
      this.chart.lines.some((p) => p.id === id),
    );
  }
  undo() {
    this.flush();
    const entry = this.undoStack.pop();
    if (!entry) return;
    this.redoStack.push(entry);
    this.chart = clone(entry.before.chart);
    this.pruneLineRoles();
    this.selected = [...entry.before.selected];
    this.onCommit?.(this.chart);
    this.emit();
  }
  redo() {
    this.flush();
    const entry = this.redoStack.pop();
    if (!entry) return;
    this.undoStack.push(entry);
    this.chart = clone(entry.after.chart);
    this.pruneLineRoles();
    this.selected = [...entry.after.selected];
    this.onCommit?.(this.chart);
    this.emit();
  }
}
