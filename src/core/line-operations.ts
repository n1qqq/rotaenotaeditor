import { add, beat, compare, fraction, numeric, sub, type Beat } from './beat';
import {
  lineAngle,
  segments,
  validateLines,
  type Coefficient,
  type Curve,
  type LineNode,
  type LinePath,
} from './lines';

export type NodeAction = 'insert' | 'append';

/** Insert or append a node while preserving a valid same-beat chord by default. */
export function addLineNode(
  paths: LinePath[],
  segmentId: string,
  action: NodeAction,
  requestedBeat: string | undefined,
  requestedAngle: string | undefined,
  curve: Curve,
  coefficient: Coefficient,
  sameBeat = false,
): { paths: LinePath[]; segmentId: string } {
  const draft = validateLines(paths);
  const segment = segments(draft).find((s) => s.id === segmentId);
  if (!segment) throw new Error('line segment');
  const path = segment.path;
  const last = path.nodes.at(-1)!;
  const midpointSum = add(segment.start.beat, segment.end.beat).split('/');
  const midpoint = fraction(BigInt(midpointSum[0]), BigInt(midpointSum[1] ?? '1') * 2n);
  const fallbackBeat: Beat =
    action === 'append'
      ? sameBeat
        ? last.beat
        : add(last.beat, '1')
      : sameBeat
        ? segment.start.beat
        : midpoint;
  const at = beat(sameBeat ? fallbackBeat : requestedBeat?.trim() || fallbackBeat);
  const before = segment.start;
  const after = action === 'append' ? last : segment.end;
  if (
    action === 'append'
      ? compare(at, last.beat) < 0
      : compare(at, before.beat) < 0 || compare(at, after.beat) > 0
  ) {
    throw new Error('line beat');
  }

  let defaultAngle: number;
  if (action === 'append') {
    defaultAngle = compare(at, last.beat) === 0 ? last.angle + 90 : last.angle;
  } else if (compare(at, before.beat) === 0 && compare(at, after.beat) === 0) {
    defaultAngle = (before.angle + after.angle) / 2;
  } else if (compare(at, before.beat) === 0) {
    defaultAngle = before.angle + 90;
  } else if (compare(at, after.beat) === 0) {
    defaultAngle = after.angle - 90;
  } else {
    defaultAngle = lineAngle(
      before,
      after,
      numeric(sub(at, before.beat)) / numeric(sub(after.beat, before.beat)),
    );
  }
  const angle = requestedAngle?.trim() ? Number(requestedAngle) : defaultAngle;
  if (!Number.isFinite(angle)) throw new Error('line angle');

  if (action === 'append') {
    last.curve = curve;
    last.coefficient = coefficient;
    const node: LineNode = {
      id: crypto.randomUUID(),
      beat: at,
      angle,
      curve: 'end',
      coefficient: '1',
    };
    path.nodes.push(node);
    validateLines(draft);
    return { paths: draft, segmentId: last.id };
  }

  const node: LineNode = {
    id: crypto.randomUUID(),
    beat: at,
    angle,
    curve: before.curve,
    coefficient: before.coefficient,
  };
  path.nodes.splice(segment.index + 1, 0, node);
  validateLines(draft);
  return { paths: draft, segmentId: node.id };
}
