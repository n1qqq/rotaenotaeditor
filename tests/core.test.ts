import { describe, it, expect } from 'vitest';
import {
  add,
  beat,
  compare,
  decimal,
  dragDelta,
  gridFraction,
  snap,
  visibleDivision,
} from '../src/core/beat';
import {
  emptyChart,
  groups,
  makeNote,
  parseChart,
  serializeChart,
  validateProject,
} from '../src/core/chart';
import { Editor, relocate, toggleSelection } from '../src/core/editor';
import { spawnTime, Timing, totals } from '../src/core/timing';
import en from '../src/locales/en.json';
import zh from '../src/locales/zh-CN.json';
describe('exact beats and game format', () => {
  it('limits visible lines without reducing editing precision or cursor fractions', () => {
    expect([1, 2, 3, 4, 6, 8, 12, 16, 18, 24, 32, 48].map(visibleDivision)).toEqual([
      1, 2, 3, 4, 6, 8, 6, 8, 6, 8, 8, 8,
    ]);
    expect(gridFraction(snap(0.75, 48), 48)).toBe('36/48');
    expect(gridFraction(snap(1.75, 48), 48)).toBe('36/48');
    expect(gridFraction('4/3', 6)).toBe('2/6');
    expect(gridFraction('8', 6)).toBe('0/6');
    expect(gridFraction(snap(0, 48), 48)).toBe('0/48');
    expect(gridFraction('1/2', 3)).toBe('3/6');
    expect(snap(13 / 24, 24)).toBe('13/24');
  });
  it('optionally snaps the absolute drag destination instead of the movement increment', () => {
    expect(add('1/2', dragDelta('1/2', 1 / 3, 3, false))).toBe('5/6');
    expect(add('1/2', dragDelta('1/2', 1 / 3, 3, true))).toBe('1');
    expect(add('1/2', dragDelta('1/2', -0.1, 3, true))).toBe('1/3');
    expect(add('1/2', dragDelta('1/2', 0.1, 3, true))).toBe('2/3');
    expect(add('1/2', dragDelta('1/2', -0.1, 3, false))).toBe('1/2');
  });
  it('canonicalizes decimals, exponents and triplets without merging distinct beats', () => {
    expect(beat('8.25')).toBe('33/4');
    expect(add(beat('1/3'), beat('2/3'))).toBe('1');
    expect(snap(1 / 3, 3)).toBe('1/3');
    expect(beat('1.25e-2')).toBe('1/80');
    expect(compare('1/3', '333333/1000000')).toBe(1);
    expect(decimal('1/80')).toBe('0.0125');
    expect(() => beat('1/0')).toThrow();
  });
  it('imports aliases, variants and duplicate BPM while retaining unknown commands', () => {
    const c = parseChart(
      'meta | b : 150 | 4\nm | bpm : 180 | 4\nn | d | L : 180 | 2.5\nn | s | l : 0 | 2.5\nn | r | blue : 3\nfuture : data',
    );
    expect(c.tempos).toEqual([
      { beat: '0', bpm: 120 },
      { beat: '4', bpm: 180 },
    ]);
    expect(c.notes.map((n) => n.kind)).toEqual(['slide', 'slide', 'rotate']);
    expect(c.notes[0]).toMatchObject({ size: 'large', beat: '5/2' });
    expect(c.notes[1]).toMatchObject({ size: 'small' });
    expect(c.notes[2]).toMatchObject({ direction: 'ccw' });
    expect(c.preserved).toHaveLength(1);
    const roundtrip = parseChart(serializeChart(c));
    expect(roundtrip.notes.map(({ id, ...n }) => n)).toEqual(c.notes.map(({ id, ...n }) => n));
    expect(roundtrip.preserved).toEqual(c.preserved);
  });
  it('rejects malformed supported parameters instead of dropping them', () => {
    for (const text of [
      'm | bpm : 0 | 0',
      'n | tap : 0 | -1',
      'n | rotate : 0 | 1',
      'n | tap : NaN | 2',
      'm | line : anything',
    ])
      expect(() => parseChart(text)).toThrow();
    expect(() =>
      validateProject({ ...emptyChart(), notes: [{ ...makeNote('tap', '0'), angle: Infinity }] }),
    ).toThrow();
  });
  it('has complete Chinese and English key coverage', () => {
    expect(Object.keys(zh).sort()).toEqual(Object.keys(en).sort());
  });
});
describe('timing and simulation', () => {
  const clock = new Timing([
    { beat: '0', bpm: 120 },
    { beat: '8', bpm: 180 },
  ]);
  it('maps across BPM segments and extrapolates negative time', () => {
    expect(clock.seconds(11)).toBe(5);
    expect(clock.beat(5)).toBe(11);
    expect(clock.seconds(-2)).toBe(-1);
    expect(clock.beat(-1)).toBe(-2);
    expect(spawnTime(9, clock, 4, 5)).toBe(3.5625);
  });
  it('reconstructs score on seek, counts members and applies judgement offset', () => {
    const c = {
      ...emptyChart(),
      notes: [makeNote('tap', '1'), makeNote('slide', '1'), makeNote('rotate', '2')],
    };
    expect(totals(c, 0.49, 0)).toEqual({ score: 0, combo: 0 });
    expect(totals(c, 0.49, -20).combo).toBe(2);
    expect(totals(c, 10, 0)).toEqual({ score: 1010000, combo: 3 });
    expect(totals(c, 0, 0)).toEqual({ score: 0, combo: 0 });
  });
});
describe('transactional editing', () => {
  it('rejects an entire occupied move or paste; merging selects old and new members', () => {
    const a = makeNote('tap', '1', 0),
      b = makeNote('tap', '2', 1),
      c = makeNote('catch', '2', 2),
      chart = { ...emptyChart(), notes: [a, b, c] };
    expect(relocate(chart, [a, c], '1', false, false)).toBeNull();
    expect(chart.notes.map((n) => n.beat)).toEqual(['1', '2', '2']);
    const merged = relocate(chart, [a], '1', false, true)!;
    expect(merged.selected).toEqual(expect.arrayContaining([a.id, b.id]));
    expect(merged.selected).toHaveLength(2);
    expect(
      groups(merged.chart.notes)
        .find((g) => g.length === 2)
        ?.map((n) => n.id),
    ).toEqual([b.id, a.id]);
  });
  it('permits duplicate members in the copied batch and preserves exact beat gaps', () => {
    const a = makeNote('slide', '1/3', 0),
      b = makeNote('slide', '1/3', 1),
      c = makeNote('flick', '4/3', 2),
      ed = new Editor({ ...emptyChart(), notes: [a, b, c] });
    ed.select([a.id, c.id]);
    expect(ed.selected).toHaveLength(3);
    ed.copy();
    ed.select([]);
    expect(ed.paste('8', false)).toBe(true);
    expect(ed.chart.notes.slice(3).map((n) => n.beat)).toEqual(['8', '8', '9']);
    expect(ed.selected).toHaveLength(3);
    ed.undo();
    expect(ed.chart.notes).toHaveLength(3);
    ed.redo();
    expect(ed.chart.notes).toHaveLength(6);
  });
  it('keeps provisional deletion out of history, persistence and the redo stack', () => {
    const ed = new Editor();
    let saves = 0;
    ed.onCommit = () => saves++;
    ed.add('tap', '1');
    ed.add('flick', '2');
    ed.undo();
    const history = ed.undoStack.length,
      redo = ed.redoStack.length,
      before = saves;
    ed.begin();
    ed.delete([ed.chart.notes[0].id], true);
    expect(ed.chart.notes).toHaveLength(0);
    expect(saves).toBe(before);
    ed.rollback();
    expect(ed.chart.notes).toHaveLength(1);
    expect(ed.undoStack).toHaveLength(history);
    expect(ed.redoStack).toHaveLength(redo);
    expect(saves).toBe(before);
    ed.redo();
    expect(ed.chart.notes).toHaveLength(2);
  });
  it('records a settled deletion once and restores complete selection on undo', () => {
    const ed = new Editor();
    ed.add('tap', '1', 2);
    ed.select([ed.chart.notes[0].id]);
    ed.begin();
    ed.delete(ed.selected, true);
    ed.flush();
    expect(ed.undoStack).toHaveLength(2);
    ed.undo();
    expect(ed.selected).toHaveLength(2);
  });
  it('toggles box hits against the original selection, not each mousemove', () => {
    expect(toggleSelection(['a', 'b'], ['b', 'c'])).toEqual(['a', 'c']);
    expect(toggleSelection(['a', 'b'], ['b'])).toEqual(['a']);
  });
});
