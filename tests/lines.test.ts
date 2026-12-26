import { describe, expect, it } from 'vitest';
import { emptyChart, parseChart, serializeChart } from '../src/core/chart';
import { addLineNode } from '../src/core/line-operations';
import { makeLine, validateLines } from '../src/core/lines';

describe('same-beat Line editing', () => {
  it('appends repeated same-beat nodes with distinct default angles', () => {
    const initial = makeLine('4');
    const first = addLineNode([initial], initial.nodes[0].id, 'append', '5', '', 'linear', '1');
    const second = addLineNode(
      first.paths,
      first.segmentId,
      'append',
      undefined,
      '',
      'linear',
      '1',
      true,
    );
    expect(second.paths[0].nodes.map(({ beat, angle }) => [beat, angle])).toEqual([
      ['4', 0],
      ['5', 0],
      ['5', 90],
      ['5', 180],
    ]);
    expect(validateLines(second.paths)).toHaveLength(1);
    const restored = parseChart(serializeChart({ ...emptyChart(), lines: second.paths }));
    expect(restored.lines[0].nodes.map(({ beat, angle }) => [beat, angle])).toEqual([
      ['4', 0],
      ['5', 0],
      ['5', 90],
      ['5', 180],
    ]);
  });

  it('inserts repeated same-beat nodes before a segment and between chords', () => {
    const initial = makeLine('4');
    const first = addLineNode(
      [initial],
      initial.nodes[0].id,
      'insert',
      undefined,
      '',
      'linear',
      '1',
      true,
    );
    const second = addLineNode(
      first.paths,
      initial.nodes[0].id,
      'insert',
      undefined,
      '',
      'linear',
      '1',
      true,
    );
    expect(second.paths[0].nodes.map(({ beat, angle }) => [beat, angle])).toEqual([
      ['4', 0],
      ['4', 45],
      ['4', 90],
      ['5', 0],
    ]);
    expect(validateLines(second.paths)).toHaveLength(1);
  });

  it('honours a custom same-beat angle and rejects coincident endpoints', () => {
    const path = makeLine('4');
    const changed = addLineNode([path], path.nodes[0].id, 'append', '5', '135', 'linear', '1');
    expect(changed.paths[0].nodes.at(-1)?.angle).toBe(135);
    expect(() =>
      addLineNode([path], path.nodes[0].id, 'append', '5', '360', 'linear', '1'),
    ).toThrow();
  });
});
