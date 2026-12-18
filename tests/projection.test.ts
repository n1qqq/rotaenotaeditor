import { describe, expect, it } from 'vitest';
import {
  effectiveNoteSpeed,
  noteLeadBeats,
  noteOpacity,
  noteProjection,
  noteSizeScale,
} from '../src/core/projection';
import { spawnTime, Timing } from '../src/core/timing';

describe('device projection calibration', () => {
  const timing = new Timing([{ beat: '0', bpm: 120 }]);

  it('expands the speed endpoints smoothly while preserving speed four', () => {
    expect(effectiveNoteSpeed(1)).toBe(4 / 4);
    expect(effectiveNoteSpeed(8)).toBe(32 * 2);
    expect(effectiveNoteSpeed(4)).toBe(16);
    expect(effectiveNoteSpeed(3.5)).toBe(12.25);
    for (let speed = 1; speed < 8; speed += 0.25)
      expect(effectiveNoteSpeed(speed + 0.25)).toBeGreaterThan(effectiveNoteSpeed(speed));
  });

  it('fades from transparent to opaque over 150 ms of chart time, including seeks', () => {
    expect(noteOpacity(-2, -1.75)).toBe(0);
    expect(noteOpacity(-1.75, -1.75)).toBe(0);
    expect(noteOpacity(-1.675, -1.75)).toBeCloseTo(0.5);
    expect(noteOpacity(-1.6, -1.75)).toBeCloseTo(1);
    expect(noteOpacity(20, -1.75)).toBe(1);
    expect(noteOpacity(-1.675, -1.75)).toBeCloseTo(0.5);
  });

  it('reveals farther parts of the same path when distance increases', () => {
    const near = spawnTime(8, timing, 4, 1),
      far = spawnTime(8, timing, 4, 10);
    expect(far).toBeLessThan(near);
    expect(noteProjection(8, timing.beat(far), 4).scale).toBeLessThan(
      noteProjection(8, timing.beat(near), 4).scale,
    );
    expect(noteProjection(8, timing.beat(far), 4).radialStretch).toBe(0.75);
    expect(noteProjection(8, 8, 4)).toEqual({ scale: 1, radialStretch: 1.5 });
    expect(noteProjection(8, 9, 4)).toEqual({ scale: 1, radialStretch: 1.5 });
  });

  it('preserves the calibrated speed-four trajectory and extended visibility horizon', () => {
    const hit = timing.seconds(8),
      oldLeadSeconds = ((5 * 4) / (4 * 2)) * 0.5;
    for (const oldProgress of [0, 0.25, 0.5, 0.75, 1]) {
      const now = hit - (oldLeadSeconds / 2) * (1 - oldProgress),
        projected = noteProjection(8, timing.beat(now), 4);
      expect(projected.scale).toBeCloseTo(1 / (1 + 3 * (1 - oldProgress)));
      expect(projected.radialStretch).toBeCloseTo(0.75 + 0.75 * oldProgress);
    }
    expect(noteLeadBeats(4, 5)).toBe(1.875);
    // Speed 4 and its existing extended visibility horizon remain unchanged.
    const previousLeadAtEight = (10 * 4) / (8 * 2);
    expect(noteLeadBeats(4, 10)).toBe(previousLeadAtEight * 1.5);
  });

  it('crosses BPM changes continuously and retains the minimum visibility lead', () => {
    const changing = new Timing([
      { beat: '0', bpm: 120 },
      { beat: '8', bpm: 180 },
    ]);
    const before = noteProjection(9, changing.beat(4 - 1e-8), 4).scale,
      after = noteProjection(9, changing.beat(4 + 1e-8), 4).scale;
    expect(before).toBeCloseTo(after, 6);
    expect(after).toBeGreaterThan(before);
    const fast = new Timing([{ beat: '0', bpm: 300 }]);
    expect(spawnTime(8, fast, 8, 1)).toBeCloseTo(fast.seconds(8) - 0.16);
  });

  it('maps the new integer size endpoints to old sizes 2 and 7 linearly', () => {
    expect(noteSizeScale(1)).toBe(2);
    expect(noteSizeScale(10)).toBe(7);
    expect(noteSizeScale(5)).toBeCloseTo(38 / 9);
    for (let size = 2; size <= 10; size++)
      expect(noteSizeScale(size) - noteSizeScale(size - 1)).toBeCloseTo(5 / 9);
  });
});
