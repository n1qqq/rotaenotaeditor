import { test, expect, type Locator } from '@playwright/test';

type DrawCall = {
  name: string;
  width: number;
  height: number;
  sourceWidth: number;
  alpha: number;
  blend: string;
};
const calls = (canvas: Locator) =>
  canvas.evaluate(
    (el) => (el as HTMLCanvasElement & { renderCalls: DrawCall[] }).renderCalls ?? [],
  );

test('source icon proportions stay local to Mapping; devices fade and blend their own layers', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.addInitScript(() => {
    localStorage.setItem('rotaenota.preferences', JSON.stringify({ language: 'en', speed: 2 }));
    localStorage.setItem(
      'rotaenota.project',
      JSON.stringify({
        version: 1,
        chart: {
          title: 'Rendering',
          author: '',
          difficulty: '',
          preserved: [],
          tempos: [{ beat: '0', bpm: 120 }],
          notes: [
            { id: 't', kind: 'tap', angle: 0, beat: '4', order: 0 },
            { id: 'f', kind: 'flick', angle: 180, beat: '4', order: 1 },
            { id: 's', kind: 'slide', size: 'small', angle: 30, beat: '4', order: 2 },
            { id: 'l', kind: 'slide', size: 'large', angle: 150, beat: '4', order: 3 },
            { id: 'c', kind: 'catch', angle: 45, beat: '4', order: 4 },
            { id: 'r', kind: 'rotate', direction: 'cw', beat: '4', order: 5 },
          ],
        },
      }),
    );
    // Inspect the real canvas draw commands, retaining only each canvas's latest frame.
    const clear = CanvasRenderingContext2D.prototype.clearRect,
      draw = CanvasRenderingContext2D.prototype.drawImage;
    CanvasRenderingContext2D.prototype.clearRect = function (...args) {
      (this.canvas as HTMLCanvasElement & { renderCalls: DrawCall[] }).renderCalls = [];
      return clear.apply(this, args);
    };
    CanvasRenderingContext2D.prototype.drawImage = function (
      this: CanvasRenderingContext2D,
      ...args: unknown[]
    ) {
      const image = args[0],
        canvas = this.canvas as HTMLCanvasElement & { renderCalls?: DrawCall[] };
      if (image instanceof HTMLImageElement) {
        (canvas.renderCalls ??= []).push({
          name: image.src.split('/').pop()!.split('?')[0],
          width: Number(args[args.length === 9 ? 7 : 3]),
          height: Number(args[args.length === 9 ? 8 : 4]),
          sourceWidth: args.length === 9 ? Number(args[3]) : image.width,
          alpha: this.globalAlpha,
          blend: this.globalCompositeOperation,
        });
      }
      Reflect.apply(draw, this, args);
    } as typeof draw;
  });
  await page.goto('/#mapping');
  const timeline = page.getByTestId('timeline'),
    minimap = page.getByTestId('minimap');
  await expect.poll(async () => (await calls(timeline)).length).toBe(6);
  const track = await calls(timeline),
    tap = track.find((c) => c.name === 'Tap_2.png')!,
    rotate = track.find((c) => c.name === 'Rotate_Red.png')!;
  expect(track.map((c) => c.name)).toEqual(
    expect.arrayContaining(['Tap_2.png', 'Flick_2.png', 'Catch_0.png', 'Slide_Large.png']),
  );
  for (const icon of track.filter((c) => !c.name.startsWith('Rotate')))
    expect(icon.width / icon.sourceWidth).toBeCloseTo(tap.width / tap.sourceWidth);
  expect(rotate.height).toBeCloseTo(45);
  await expect.poll(async () => (await calls(minimap)).length).toBe(6);
  expect((await calls(minimap)).map((c) => c.name)).toEqual(
    expect.arrayContaining(['Tap_2.png', 'Flick_2.png', 'Catch_0.png']),
  );
  for (const icon of await calls(minimap)) expect(icon.height).toBeCloseTo(7);
  await page.screenshot({ path: '.local/proportional-mapping.png' });

  for (const route of ['Mapping', 'Simulation']) {
    await page.getByRole('button', { name: route, exact: true }).click();
    const device = page.getByTestId('device').locator('canvas');
    // Beat 4 at 120 BPM, speed 2 and distance 5: the shared spawn time is -1.75 s.
    for (const [time, alpha] of [
      [-1.75, 0],
      [-1.675, 0.5],
      [-1.6, 1],
      [-1.675, 0.5],
    ]) {
      await page.getByLabel('Playback position', { exact: true }).fill(String(time));
      await expect
        .poll(async () => {
          const notes = (await calls(device)).filter((c) => c.name !== 'Panel.png');
          return notes.length === 6 && notes.every((c) => Math.abs(c.alpha - alpha) < 0.001);
        })
        .toBe(true);
    }
    const frame = await calls(device),
      panel = frame.find((c) => c.name === 'Panel.png')!,
      small = frame.find((c) => c.name === 'Slide_Small.png')!,
      large = frame.find((c) => c.name === 'Slide_Large.png')!;
    expect(frame.map((c) => c.name)).toEqual(
      expect.arrayContaining(['Tap_2.png', 'Flick_2.png', 'Catch_0.png']),
    );
    expect(panel).toMatchObject({ alpha: 0.5, blend: 'screen' });
    expect(large.width / small.width).toBeCloseTo(0.84 / 0.6);
    for (const note of frame.filter((c) => c.name !== 'Panel.png'))
      expect(note.blend).toBe('screen');
    const position = page.getByLabel('Playback position', { exact: true });
    await position.fill('1.879');
    await expect
      .poll(async () => (await calls(device)).some((c) => c.name === 'Catch_0.png'))
      .toBe(true);
    const untriggered = (await calls(device)).find((c) => c.name === 'Catch_0.png')!;
    await position.fill('1.88');
    await expect
      .poll(async () => (await calls(device)).some((c) => c.name === 'Catch.png'))
      .toBe(true);
    const triggered = (await calls(device)).find((c) => c.name === 'Catch.png')!;
    expect(untriggered.width).toBeLessThan(triggered.width);
    await position.fill('1.879');
    await expect
      .poll(async () => (await calls(device)).some((c) => c.name === 'Catch_0.png'))
      .toBe(true);
  }
  const styles = await page
    .locator('.score, .combo, .combo strong, .combo span')
    .evaluateAll((els) =>
      els.map((el) => {
        const s = getComputedStyle(el);
        return { size: s.fontSize, blend: s.mixBlendMode, opacity: s.opacity };
      }),
    );
  expect(styles[0]).toEqual({ size: '36px', blend: 'screen', opacity: '0.75' });
  expect(styles[1]).toMatchObject({ blend: 'screen', opacity: '0.75' });
  expect(styles[2].size).toBe('66px');
  expect(styles[3].size).toBe('18.75px');
  await page.getByLabel('Playback position', { exact: true }).fill('1.5');
  await page.screenshot({ path: '.local/proportional-simulation.png' });
});
