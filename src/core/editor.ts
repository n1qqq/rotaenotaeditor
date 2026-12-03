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
    this.selected = expandSelection(chart.notes, selected);
    this.record(before);
  }
  select(ids: string[]) {
    this.selected = expandSelection(this.chart.notes, ids);
    this.emit();
  }
  replace(chart: Chart) {
    this.rollback();
    this.chart = clone(chart);
    this.selected = [];
    this.undoStack = [];
    this.redoStack = [];
    this.onCommit?.(this.chart);
    this.emit();
  }
  add(kind: Kind, at: Beat, count = 1, temporary = false) {
    const order = Math.max(-1, ...this.chart.notes.map((n) => n.order)) + 1;
    const notes = Array.from({ length: count }, (_, i) => makeNote(kind, at, order + i));
    const chart = { ...this.chart, notes: [...this.chart.notes, ...notes] };
    if (temporary) this.preview(chart, []);
    else this.commit(chart, []);
  }
  delete(ids: string[], temporary = false) {
    const chart = { ...this.chart, notes: this.chart.notes.filter((n) => !ids.includes(n.id)) };
    const selected = this.selected.filter((id) => !ids.includes(id));
    if (temporary) this.preview(chart, selected);
    else this.commit(chart, selected);
  }
  copy() {
    this.flush();
    const notes = this.chart.notes.filter((n) => this.selected.includes(n.id));
    if (notes.length) this.clipboard = clone(notes);
  }
  paste(at: Beat, merge: boolean) {
    this.flush();
    if (!this.clipboard.length) return true;
    const first = this.clipboard.reduce(
      (a, n) => (compare(n.beat, a) < 0 ? n.beat : a),
      this.clipboard[0].beat,
    );
    const result = relocate(this.chart, this.clipboard, sub(at, first), true, merge);
    if (!result) return false;
    this.commit(result.chart, result.selected);
    return true;
  }
  undo() {
    this.flush();
    const entry = this.undoStack.pop();
    if (!entry) return;
    this.redoStack.push(entry);
    this.chart = clone(entry.before.chart);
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
    this.selected = [...entry.after.selected];
    this.onCommit?.(this.chart);
    this.emit();
  }
}
