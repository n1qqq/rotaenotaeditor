import { expect, it } from 'vitest';
import { noteAsset, simultaneousSpriteBeats } from '../src/core/assets';
import { beat } from '../src/core/beat';
import { makeNote } from '../src/core/chart';

it('pairs only eligible notes at the exact same canonical beat', () => {
  const tap = makeNote('tap', beat('0.5'));
  const flick = makeNote('flick', beat('1/2'));
  const small = makeNote('slide', beat('1'));
  const catchNote = makeNote('catch', beat('1'));
  const rotate = makeNote('rotate', beat('1'));
  const large = makeNote('slide', beat('2'));
  if (large.kind === 'slide') large.size = 'large';
  const laterTap = makeNote('tap', beat('2'));
  expect(simultaneousSpriteBeats([tap, flick, small, catchNote, rotate, large, laterTap])).toEqual(
    new Set(['1/2', '2']),
  );
  expect(noteAsset(flick)).toContain('Flick_1.png');
  expect(noteAsset(flick, true)).toContain('Flick_2.png');
  expect(noteAsset(tap, true)).toContain('Tap_2.png');
  expect(noteAsset(catchNote)).toContain('Catch_0.png');
  expect(noteAsset(catchNote, false, true)).toContain('Catch.png');
});
