import { test, expect, type Page } from '@playwright/test';
import { Buffer } from 'node:buffer';
import { readFile } from 'node:fs/promises';
async function setup(page: Page, notes: unknown[] = []) {
  await page.addInitScript((notes) => {
    if (!localStorage.getItem('rotaenota.project'))
      localStorage.setItem(
        'rotaenota.project',
        JSON.stringify({
          version: 1,
          chart: {
            title: 'Browser test',
            author: '',
            difficulty: '',
            tempos: [{ beat: '0', bpm: 120 }],
            notes,
            preserved: [],
          },
        }),
      );
    localStorage.setItem(
      'rotaenota.preferences',
      JSON.stringify({ language: 'en', autoReveal: true }),
    );
  }, notes);
  await page.goto('/#mapping');
  await expect(page.getByTestId('timeline')).toBeVisible();
}
async function position(page: Page, lane: number, beat: number) {
  const r = (await page.getByTestId('timeline').boundingBox())!;
  return { x: r.x + 60 + ((lane + 1.5) * (r.width - 112)) / 6, y: r.y + r.height - 56 - beat * 84 };
}
async function clickAt(page: Page, lane: number, beat: number) {
  const p = await position(page, lane, beat);
  await page.mouse.click(p.x, p.y);
  await page.waitForTimeout(420);
}
async function chart(page: Page) {
  return page.evaluate(() => JSON.parse(localStorage.getItem('rotaenota.project')!).chart);
}
const note = (id: string, kind: string, beat: string, order: number) => ({
  id,
  kind,
  beat,
  order,
  angle: 0,
});
test('add by selected note tool, double-click existing notes, undo and persist', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await setup(page);
  await page.keyboard.press('3');
  await clickAt(page, 1, 2);
  expect((await chart(page)).notes[0]).toMatchObject({ kind: 'tap', beat: '2' });
  const p = await position(page, 0, 2);
  await page.mouse.dblclick(p.x, p.y, { delay: 80 });
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.getByRole('dialog').getByText('Tap', { exact: true })).toHaveCount(1);
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  expect((await chart(page)).notes).toHaveLength(1);
  await page.keyboard.press('Control+z');
  expect((await chart(page)).notes).toHaveLength(0);
  await page.keyboard.press('Control+y');
  await page.reload();
  expect((await chart(page)).notes).toHaveLength(1);
  expect(errors).toEqual([]);
});
test('cross-lane note clicks use the active tool for empty, single, stacked and selected targets', async ({
  page,
}) => {
  await setup(page, [
    note('a', 'flick', '1', 0),
    note('b', 'flick', '2', 1),
    note('c', 'flick', '2', 2),
    note('selected', 'tap', '3', 3),
  ]);
  await clickAt(page, 0, 3);
  await expect(page.getByTestId('selected-count')).toHaveText('1');
  await page.keyboard.press('3');
  for (const beat of [1, 2, 0]) {
    await clickAt(page, 1, beat);
    expect((await chart(page)).notes.at(-1)).toMatchObject({ kind: 'tap', beat: String(beat) });
    await expect(page.getByTestId('selected-count')).toHaveText('0');
  }
  expect(
    (await chart(page)).notes.filter((n: { kind: string }) => n.kind === 'flick'),
  ).toHaveLength(3);
  await page.keyboard.press('1');
  await clickAt(page, 0, 3);
  await expect(page.getByTestId('selected-count')).toHaveText('1');
  await page.keyboard.press('4');
  await clickAt(page, 0, 3);
  expect((await chart(page)).notes.at(-1)).toMatchObject({ kind: 'flick', beat: '3' });
  await expect(page.getByTestId('selected-count')).toHaveText('0');
  await clickAt(page, 2, 0);
  expect((await chart(page)).notes.at(-1)).toMatchObject({ kind: 'flick', beat: '0' });
  await page.keyboard.press('3');
  await clickAt(page, -1, 0);
  expect((await chart(page)).notes.at(-1)).toMatchObject({ kind: 'tap', beat: '0' });
  expect((await chart(page)).lines).toHaveLength(0);
});
test('empty double-click adds one note and opens its properties; None seeks before hit', async ({
  page,
}) => {
  await setup(page);
  await page.keyboard.press('5');
  const p = await position(page, 1, 3);
  await page.mouse.dblclick(p.x, p.y, { delay: 70 });
  expect((await chart(page)).notes).toHaveLength(1);
  expect((await chart(page)).notes.every((n: { kind: string }) => n.kind === 'slide')).toBe(true);
  await expect(page.getByRole('dialog').getByText('Slide / Drag', { exact: true })).toHaveCount(1);
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await page.keyboard.press('Control+z');
  expect((await chart(page)).notes).toHaveLength(0);
  await page.keyboard.press('1');
  await page.mouse.dblclick(p.x, p.y, { delay: 70 });
  await expect(page.getByTestId('current-time')).toHaveText('00:01.490');
});
test('double-clicking a stacked group edits its original members without adding notes', async ({
  page,
}) => {
  await setup(page, [note('a', 'flick', '2', 0), note('b', 'flick', '2', 1)]);
  await page.keyboard.press('3');
  const p = await position(page, 1, 2);
  await page.mouse.dblclick(p.x, p.y, { delay: 70 });
  await expect(page.getByRole('dialog').getByText('Flick', { exact: true })).toHaveCount(2);
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  expect((await chart(page)).notes).toHaveLength(2);
});
for (const [tool, kind, label] of [
  ['3', 'tap', 'Tap'],
  ['4', 'flick', 'Flick'],
  ['5', 'slide', 'Slide / Drag'],
  ['6', 'catch', 'Catch'],
  ['7', 'rotate', 'Rotate'],
]) {
  test(`tool ${tool} double-clicks an empty other lane into one editable ${kind}`, async ({
    page,
  }) => {
    await setup(page);
    await page.keyboard.press(tool);
    const p = await position(page, tool === '3' ? 1 : 0, 2);
    await page.mouse.dblclick(p.x, p.y, { delay: 70 });
    expect((await chart(page)).notes).toHaveLength(1);
    expect((await chart(page)).notes[0]).toMatchObject({ kind, beat: '2' });
    await expect(page.getByRole('dialog').getByText(label, { exact: true })).toHaveCount(1);
  });
}
test('an empty pointed lane opens the newly added note even when its tool lane already has a group', async ({
  page,
}) => {
  await setup(page, [note('original', 'tap', '2', 0)]);
  await page.keyboard.press('3');
  const p = await position(page, 1, 2);
  await page.mouse.dblclick(p.x, p.y, { delay: 70 });
  expect((await chart(page)).notes).toHaveLength(2);
  await expect(page.getByRole('dialog').getByText('Tap', { exact: true })).toHaveCount(1);
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await page.keyboard.press('Control+z');
  expect((await chart(page)).notes.map((n: { id: string }) => n.id)).toEqual(['original']);
});
test('Line tool double-clicks empty space in every lane into one editable Line', async ({
  page,
}) => {
  await setup(page);
  await page.keyboard.press('2');
  await page.getByRole('button', { name: 'Mapping tools', exact: true }).hover();
  await page.getByLabel('New path count').fill('3');
  const line = await position(page, -1, 1);
  await page.mouse.dblclick(line.x, line.y, { delay: 70 });
  expect((await chart(page)).lines).toHaveLength(1);
  await expect(page.getByRole('dialog').locator('.line-row')).toHaveCount(1);
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await page.keyboard.press('Control+z');
  expect((await chart(page)).lines).toHaveLength(0);

  for (let lane = 0; lane < 5; lane++) {
    const point = await position(page, lane, lane + 2);
    await page.mouse.dblclick(point.x, point.y, { delay: 70 });
    expect((await chart(page)).notes).toHaveLength(0);
    expect((await chart(page)).lines).toHaveLength(1);
    expect((await chart(page)).lines[0].nodes[0].beat).toBe(String(lane + 2));
    await expect(page.getByRole('dialog').locator('.line-row')).toHaveCount(1);
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();
    await page.getByRole('button', { name: 'Mapping tools', exact: true }).hover();
    await expect(page.locator('.tool-list button').nth(1)).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('Control+z');
    expect((await chart(page)).lines).toHaveLength(0);
  }
  await clickAt(page, 0, 1);
  expect((await chart(page)).notes).toHaveLength(0);
  expect((await chart(page)).lines).toHaveLength(3);
  expect(
    (await chart(page)).lines.map((line: { nodes: { beat: string }[] }) => line.nodes[0].beat),
  ).toEqual(['1', '1', '1']);
  await page.getByRole('button', { name: 'Mapping tools', exact: true }).hover();
  await expect(page.locator('.tool-list button').nth(1)).toHaveAttribute('aria-pressed', 'true');
});
test('rapid Line tool double-click in a note lane creates one editable path', async ({ page }) => {
  await setup(page);
  await page.keyboard.press('2');
  const tap = await position(page, 0, 2);
  await page.mouse.dblclick(tap.x, tap.y);
  expect((await chart(page)).notes).toHaveLength(0);
  expect((await chart(page)).lines).toHaveLength(1);
  await expect(page.getByRole('dialog').locator('.line-row')).toHaveCount(1);
});
test('Line tool single-click uses its own type over empty, single, stacked and selected notes', async ({
  page,
}) => {
  await setup(page, [
    note('one', 'tap', '1', 0),
    note('stack-a', 'flick', '2', 1),
    note('stack-b', 'flick', '2', 2),
    note('selected', 'catch', '3', 3),
  ]);
  await clickAt(page, 3, 3);
  await expect(page.getByTestId('selected-count')).toHaveText('1');
  await page.keyboard.press('2');
  await page.getByRole('button', { name: 'Mapping tools', exact: true }).hover();
  await page.getByLabel('New path count').fill('2');
  for (const [lane, beat] of [
    [3, 3],
    [1, 2],
    [0, 1],
    [4, 0],
  ] as const) {
    await clickAt(page, lane, beat);
    await expect(page.getByTestId('selected-count')).toHaveText('0');
    await page.getByRole('button', { name: 'Mapping tools', exact: true }).hover();
    await expect(page.locator('.tool-list button').nth(1)).toHaveAttribute('aria-pressed', 'true');
  }
  const saved = await chart(page);
  expect(saved.notes.map((n: { id: string }) => n.id)).toEqual([
    'one',
    'stack-a',
    'stack-b',
    'selected',
  ]);
  expect(saved.lines.map((line: { nodes: { beat: string }[] }) => line.nodes[0].beat)).toEqual([
    '3',
    '3',
    '2',
    '2',
    '1',
    '1',
    '0',
    '0',
  ]);
});
test('direct drag never adds, copy retains lane, occupied paste is atomic', async ({ page }) => {
  await setup(page, [note('a', 'tap', '1', 0), note('b', 'tap', '3', 1)]);
  await page.keyboard.press('7');
  let p = await position(page, 0, 1),
    end = await position(page, 4, 2);
  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
  await page.mouse.move(end.x, end.y, { steps: 5 });
  await page.mouse.up();
  expect((await chart(page)).notes.find((n: { id: string }) => n.id === 'a')).toMatchObject({
    kind: 'tap',
    beat: '2',
  });
  expect((await chart(page)).notes).toHaveLength(2);
  await page.keyboard.press('Control+c');
  p = await position(page, 3, 3);
  await page.mouse.move(p.x, p.y);
  await page.keyboard.press('Control+v');
  expect((await chart(page)).notes).toHaveLength(2);
  p = await position(page, 3, 4);
  await page.mouse.move(p.x, p.y);
  await page.keyboard.press('Control+v');
  expect((await chart(page)).notes).toHaveLength(3);
  expect((await chart(page)).notes[2]).toMatchObject({ kind: 'tap', beat: '4' });
});
test('fine grid placement ignores nearby notes and cursor readout survives leaving tracks', async ({
  page,
}) => {
  await setup(page, [note('a', 'tap', '1/2', 0)]);
  await expect(page.getByTestId('cursor-time')).toHaveText('00:00.000');
  await expect(page.getByTestId('cursor-beat')).toHaveText('0/1');
  const toggle = page.getByRole('button', { name: 'Mapping tools', exact: true });
  await toggle.hover();
  await page.getByLabel('Automatically reveal toolbar').uncheck();
  const grid = page.getByLabel(/^Grid subdivision/);
  await expect(grid.locator('option')).toHaveText([
    '1 / 1',
    '1 / 2',
    '1 / 3',
    '1 / 4',
    '1 / 6',
    '1 / 8',
    '1 / 12',
    '1 / 16',
    '1 / 18',
    '1 / 24',
    '1 / 32',
    '1 / 48',
  ]);
  await grid.selectOption('48');
  await toggle.click();
  const near = await position(page, 0, 9 / 16);
  await page.mouse.move(near.x, near.y);
  await expect(page.getByTestId('cursor-beat')).toHaveText('24/48');
  await page.keyboard.press('0');
  await expect(page.getByTestId('cursor-beat')).toHaveText('24/48');
  await page.keyboard.press('3');
  await expect(page.getByTestId('cursor-beat')).toHaveText('27/48');
  await expect(page.getByTestId('cursor-time')).toHaveText('00:00.281');
  await clickAt(page, 0, 9 / 16);
  expect((await chart(page)).notes.map((n: { beat: string }) => n.beat)).toEqual(['1/2', '9/16']);
  const threeQuarters = await position(page, 2, 0.75);
  await page.mouse.move(threeQuarters.x, threeQuarters.y);
  await expect(page.getByTestId('cursor-beat')).toHaveText('36/48');
  await expect(page.getByTestId('cursor-time')).toHaveText('00:00.375');
  await toggle.click();
  await grid.selectOption('18');
  await expect(page.getByTestId('cursor-beat')).toHaveText('36/48');
  await toggle.click();
  await clickAt(page, 1, 5 / 18);
  expect((await chart(page)).notes.at(-1)).toMatchObject({ kind: 'tap', beat: '5/18' });
  await expect(page.getByTestId('cursor-beat')).toHaveText('5/18');
  await page.getByTestId('device').hover();
  await expect(page.getByTestId('cursor-beat')).toHaveText('5/18');
});

test('optional absolute grid snapping preserves group spacing and clipboard rhythm', async ({
  page,
}) => {
  await setup(page, [note('a', 'tap', '1/2', 0), note('b', 'flick', '3/4', 1)]);
  const toggle = page.getByRole('button', { name: 'Mapping tools', exact: true });
  await toggle.hover();
  await page.getByLabel('Automatically reveal toolbar').uncheck();
  await page.getByLabel(/^Grid subdivision/).selectOption('3');
  await expect(page.getByLabel('Auto-snap to grid', { exact: true })).not.toBeChecked();
  await toggle.click();
  async function dragHalfBeat() {
    const start = await position(page, 0, 0.5),
      end = await position(page, 0, 5 / 6);
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(end.x, end.y, { steps: 4 });
    await page.mouse.up();
  }
  const at = async (id: string) =>
    (await chart(page)).notes.find((n: { id: string }) => n.id === id).beat;
  await dragHalfBeat();
  expect(await at('a')).toBe('5/6');
  await page.keyboard.press('Control+z');
  expect(await at('a')).toBe('1/2');

  await toggle.click();
  await page.getByLabel('Auto-snap to grid', { exact: true }).check();
  expect(await at('a')).toBe('1/2');
  await toggle.click();
  await dragHalfBeat();
  expect(await at('a')).toBe('1');
  expect(await at('b')).toBe('3/4');
  await page.keyboard.press('Control+z');
  await page.keyboard.press('Control+a');
  await dragHalfBeat();
  expect(await at('a')).toBe('1');
  expect(await at('b')).toBe('5/4');
  await page.keyboard.press('Control+c');
  const paste = await position(page, 2, 2);
  await page.mouse.move(paste.x, paste.y);
  await page.keyboard.press('Control+v');
  expect((await chart(page)).notes.slice(2).map((n: { beat: string }) => n.beat)).toEqual([
    '2',
    '9/4',
  ]);
  await page.keyboard.press('Control+z');
  await page.keyboard.press('Control+z');
  expect(await at('a')).toBe('1/2');
  expect(await at('b')).toBe('3/4');

  // A new tab restores preferences without this test page's seeding script.
  const restored = await page.context().newPage();
  await restored.goto('/#mapping');
  await restored.getByRole('button', { name: 'Mapping tools', exact: true }).click();
  await expect(restored.getByLabel('Auto-snap to grid', { exact: true })).toBeChecked();
  await restored.close();
});

for (const tool of [1, 2, 3, 0]) {
  test(`double-click targets selected notes or the hit group with tool ${tool}`, async ({
    page,
  }) => {
    await setup(page, [
      note('a', 'tap', '1', 0),
      note('b', 'flick', '2', 1),
      note('c', 'catch', '3', 2),
    ]);
    await clickAt(page, 0, 1);
    await page.keyboard.down('Control');
    await clickAt(page, 1, 2);
    await page.keyboard.up('Control');
    await page.keyboard.press(String(tool));
    const selected = await position(page, 0, 1);
    await page.mouse.dblclick(selected.x, selected.y, { delay: 70 });
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByText('Tap', { exact: true })).toHaveCount(1);
    await expect(dialog.getByText('Flick', { exact: true })).toHaveCount(1);
    await expect(dialog.getByText('Catch', { exact: true })).toHaveCount(0);
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();
    const outside = await position(page, 3, 3);
    await page.mouse.dblclick(outside.x, outside.y, { delay: 70 });
    await expect(dialog.getByText('Catch', { exact: true })).toHaveCount(1);
    await expect(dialog.getByText('Tap', { exact: true })).toHaveCount(0);
    await expect(dialog.getByText('Flick', { exact: true })).toHaveCount(0);
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect(page.getByTestId('selected-count')).toHaveText('0');
    expect((await chart(page)).notes).toHaveLength(3);
    await page.keyboard.press('1');
    await clickAt(page, 0, 1);
    await page.keyboard.press(String(tool));
    const empty = await position(page, 2, 4);
    await page.mouse.dblclick(empty.x, empty.y, { delay: 70 });
    if (tool === 2 || tool === 3) {
      if (tool === 2) await expect(dialog.locator('.line-row')).toHaveCount(1);
      else await expect(dialog.getByText('Tap', { exact: true })).toHaveCount(1);
      await page.getByRole('button', { name: 'Cancel', exact: true }).click();
    } else await expect(dialog).toHaveCount(0);
    expect((await chart(page)).notes).toHaveLength(tool === 3 ? 4 : 3);
    expect((await chart(page)).lines ?? []).toHaveLength(tool === 2 ? 1 : 0);
    if (tool === 1) await expect(page.getByTestId('current-time')).toHaveText('00:01.990');
    if (tool === 2 || tool === 3) await page.keyboard.press('Control+z');
    else await expect(page.getByTestId('selected-count')).toHaveText('0');
    expect((await chart(page)).notes).toHaveLength(3);
    expect((await chart(page)).lines ?? []).toHaveLength(0);
  });
}

test('delete double-click restores temporary deletion without damaging redo', async ({ page }) => {
  await setup(page, [note('a', 'tap', '1', 0)]);
  await page.keyboard.press('4');
  await clickAt(page, 1, 2);
  await page.keyboard.press('Control+z');
  await page.keyboard.press('0');
  const p = await position(page, 0, 1);
  await page.mouse.dblclick(p.x, p.y, { delay: 80 });
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  expect((await chart(page)).notes).toHaveLength(1);
  await page.keyboard.press('Control+y');
  expect((await chart(page)).notes).toHaveLength(2);
});
test('Ctrl boxes toggle whole groups and right-drag deletes only the box', async ({ page }) => {
  await setup(page, [
    note('a', 'tap', '1', 0),
    note('b', 'tap', '1', 1),
    note('c', 'flick', '2', 2),
  ]);
  await clickAt(page, 0, 1);
  await expect(page.getByTestId('selected-count')).toHaveText('2');
  const p = await position(page, 1, 2);
  await page.keyboard.down('Control');
  await page.mouse.move(p.x - 15, p.y - 20);
  await page.mouse.down();
  await page.mouse.move(p.x + 15, p.y + 20, { steps: 4 });
  await page.mouse.up();
  await page.keyboard.up('Control');
  await expect(page.getByTestId('selected-count')).toHaveText('3');
  await page.mouse.move(p.x - 15, p.y - 20);
  await page.mouse.down({ button: 'right' });
  await page.mouse.move(p.x + 15, p.y + 20, { steps: 4 });
  await page.mouse.up({ button: 'right' });
  expect((await chart(page)).notes.map((n: { id: string }) => n.id)).toEqual(['a', 'b']);
  await page.keyboard.press('Control+z');
  expect((await chart(page)).notes).toHaveLength(3);
});
test('toolbar auto/manual behavior, language, ratio, simulation and paused wheel', async ({
  page,
}) => {
  await setup(page, [note('a', 'tap', '2', 0)]);
  const toggle = page.getByRole('button', { name: 'Mapping tools', exact: true });
  await toggle.hover();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await page.getByLabel('Automatically reveal toolbar').uncheck();
  await page.getByTestId('device').hover();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await page.getByTestId('timeline').hover();
  await page.mouse.wheel(0, -100);
  await expect(page.getByTestId('current-time')).toHaveText('00:00.200');
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByLabel('Preview aspect ratio').selectOption('4:3');
  await page.getByLabel('Language').selectOption('zh-CN');
  await page.getByRole('button', { name: '观赏', exact: true }).click();
  const r = (await page.getByTestId('device').boundingBox())!;
  expect(r.width / r.height).toBeCloseTo(4 / 3, 2);
  await expect(page.getByLabel('分数', { exact: true })).toHaveText('0000000');
  await page.keyboard.press('Space');
  await page.getByTestId('player').hover();
  await page.mouse.wheel(0, 10000);
  await page.waitForTimeout(100);
  const pos = await page.getByTestId('current-time').textContent();
  expect(pos!.startsWith('00:00.')).toBe(true);
  await page.keyboard.press('Space');
  await expect(page.getByRole('button', { name: '播放', exact: true })).toBeVisible();
});

test('merge selects old members; multi-type properties and deletion are reversible', async ({
  page,
}) => {
  await setup(page, [
    note('a', 'tap', '1', 0),
    note('b', 'tap', '2', 1),
    note('c', 'flick', '1', 2),
  ]);
  await clickAt(page, 0, 1);
  await page.keyboard.press('Control+c');
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByLabel('Merge groups when a target is occupied', { exact: true }).check();
  await page.getByRole('button', { name: 'Mapping', exact: true }).click();
  const p = await position(page, 0, 2);
  await page.mouse.move(p.x, p.y);
  await page.keyboard.press('Control+v');
  expect((await chart(page)).notes).toHaveLength(4);
  await expect(page.getByTestId('selected-count')).toHaveText('2');
  await page.keyboard.press('Control+a');
  const q = await position(page, 1, 1);
  await page.mouse.dblclick(q.x, q.y, { delay: 60 });
  await expect(page.getByRole('dialog').locator('.note-row')).toHaveCount(4);
  const angles = page.getByRole('dialog').getByRole('spinbutton');
  await angles.first().fill('180');
  await page.getByRole('button', { name: 'Apply', exact: true }).click();
  expect((await chart(page)).notes[0].angle).toBe(180);
  await page.mouse.click(p.x, p.y, { button: 'right' });
  expect((await chart(page)).notes).toHaveLength(0);
  await page.keyboard.press('Control+z');
  expect((await chart(page)).notes).toHaveLength(4);
});

for (const route of ['Mapping', 'Tools']) {
  test(`${route} properties confirm with Enter and discard with Escape in and out of inputs`, async ({
    page,
  }) => {
    await setup(page, [note('a', 'tap', '2', 0)]);
    const dialog = page.getByRole('dialog'),
      angle = dialog.getByRole('spinbutton');
    async function open() {
      await page.getByRole('button', { name: route, exact: true }).click();
      if (route === 'Mapping') {
        await page.keyboard.press('1');
        const p = await position(page, 0, 2);
        await page.mouse.dblclick(p.x, p.y, { delay: 60 });
      } else {
        await page.getByRole('button', { name: 'Select all', exact: true }).click();
        await page.getByRole('button', { name: 'Note properties', exact: true }).click();
      }
      await expect(dialog).toBeVisible();
    }
    await open();
    await angle.fill('90');
    await angle.press('Enter');
    await expect(dialog).toHaveCount(0);
    expect((await chart(page)).notes[0].angle).toBe(90);

    await open();
    await angle.fill('180');
    await dialog.focus();
    await expect(dialog).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(dialog).toHaveCount(0);
    expect((await chart(page)).notes[0].angle).toBe(180);
    await page.keyboard.press('Control+z');
    expect((await chart(page)).notes[0].angle).toBe(90);

    await open();
    await angle.fill('270');
    await angle.press('Escape');
    await expect(dialog).toHaveCount(0);
    expect((await chart(page)).notes[0].angle).toBe(90);

    await open();
    await angle.fill('');
    await angle.press('Enter');
    await expect(dialog.getByRole('alert')).toBeVisible();
    expect((await chart(page)).notes[0].angle).toBe(90);
    await angle.fill('45');
    await angle.dispatchEvent('keydown', { key: 'Enter', code: 'Enter', isComposing: true });
    await expect(dialog).toBeVisible();
    await dialog.focus();
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await page.keyboard.press('Control+z');
    expect((await chart(page)).notes[0].angle).toBe(0);
  });
}

test('chart import/export, tempo editing and real WAV decode', async ({ page }) => {
  await setup(page);
  await page.getByRole('button', { name: 'General', exact: true }).click();
  await page.getByLabel('Import chart / project', { exact: true }).setInputFiles({
    name: 'crt.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from(
      'm | bpm : 120 | 0\nn | t : 90 | 1.25\nn | s | L : 0 | 2\nfuture : untouched',
    ),
  });
  await expect(page.getByText('Chart imported', { exact: true })).toBeVisible();
  expect((await chart(page)).notes).toHaveLength(2);
  const wave = Buffer.alloc(44 + 4410 * 2);
  wave.write('RIFF');
  wave.writeUInt32LE(wave.length - 8, 4);
  wave.write('WAVEfmt ', 8);
  wave.writeUInt32LE(16, 16);
  wave.writeUInt16LE(1, 20);
  wave.writeUInt16LE(1, 22);
  wave.writeUInt32LE(22050, 24);
  wave.writeUInt32LE(44100, 28);
  wave.writeUInt16LE(2, 32);
  wave.writeUInt16LE(16, 34);
  wave.write('data', 36);
  wave.writeUInt32LE(wave.length - 44, 40);
  await page
    .getByLabel('Load audio', { exact: true })
    .setInputFiles({ name: 'test.wav', mimeType: 'audio/wav', buffer: wave });
  await expect(page.getByText('test.wav', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Timing', exact: true }).click();
  await page.getByRole('button', { name: 'Add tempo', exact: true }).click();
  await page.getByLabel('Beat', { exact: true }).last().fill('8');
  await page.getByLabel('BPM', { exact: true }).last().fill('180');
  await page.getByRole('button', { name: 'Apply', exact: true }).click();
  expect((await chart(page)).tempos).toEqual([
    { beat: '0', bpm: 120 },
    { beat: '8', bpm: 180 },
  ]);
  await page.getByRole('button', { name: 'General', exact: true }).click();
  const downloading = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export chart', exact: true }).click();
  const exported = await downloading;
  const text = await readFile((await exported.path())!, 'utf8');
  expect(text).toContain('n | t : 90 | 1.25');
  expect(text).toContain('future : untouched');
  expect(text).not.toMatch(/offset/i);
  await page.getByRole('button', { name: 'Simulation', exact: true }).click();
  await page.getByLabel('Playback position', { exact: true }).fill('5');
  await expect(page.getByLabel('Score', { exact: true })).toHaveText('1010000');
  await expect(page.getByLabel('Combo', { exact: true })).toHaveText('2');
  await page.getByLabel('Playback position', { exact: true }).fill('0');
  await expect(page.getByLabel('Combo', { exact: true })).toHaveText('0');
});

test('visual inspection at desktop and compact desktop sizes', async ({ page }) => {
  await setup(page, [
    note('a', 'tap', '1', 0),
    { ...note('b', 'tap', '1', 1), angle: 180 },
    note('c', 'flick', '2', 2),
    { ...note('d', 'slide', '3', 3), size: 'small' },
    { ...note('e', 'catch', '4', 4), angle: 180 },
    { id: 'f', kind: 'rotate', beat: '5', order: 5, direction: 'cw' },
  ]);
  await page.getByRole('button', { name: 'Mapping tools', exact: true }).hover();
  await page.waitForTimeout(500);
  await page.screenshot({ path: '.local/mapping.png' });
  await page.setViewportSize({ width: 1024, height: 768 });
  await expect(page.getByTestId('device')).toBeVisible();
  const preview = (await page.getByTestId('device').boundingBox())!;
  const sidebar = (await page.locator('.toolbar').boundingBox())!;
  expect(sidebar.x).toBeGreaterThanOrEqual(preview.x + preview.width);
  await page.screenshot({ path: '.local/mapping-compact.png' });
  await page.getByRole('button', { name: 'Simulation', exact: true }).click();
  await page.waitForTimeout(150);
  await page.screenshot({ path: '.local/simulation.png' });
});

test('Rotate rendering ignores note size and respects all three viewport ratios', async ({
  page,
}) => {
  await setup(page, [{ id: 'r', kind: 'rotate', beat: '2', order: 0, direction: 'cw' }]);
  await page.getByLabel('Playback position', { exact: true }).fill('0.5');
  await page.getByRole('button', { name: 'Simulation', exact: true }).click();
  await page.waitForTimeout(300);
  const pixels = () =>
    page
      .getByTestId('device')
      .locator('canvas')
      .evaluate((el) => (el as HTMLCanvasElement).toDataURL());
  const original = await pixels();
  for (const size of ['1', '10']) {
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    await page.getByRole('slider', { name: 'Note size', exact: true }).fill(size);
    await page.getByRole('button', { name: 'Simulation', exact: true }).click();
    await page.waitForTimeout(100);
    expect(await pixels()).toBe(original);
  }
  for (const ratio of ['20:9', '16:10', '4:3']) {
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    await page.getByLabel('Preview aspect ratio').selectOption(ratio);
    await page.getByRole('button', { name: 'Simulation', exact: true }).click();
    const box = (await page.getByTestId('device').boundingBox())!,
      [w, h] = ratio.split(':').map(Number);
    expect(box.width / box.height).toBeCloseTo(w / h, 2);
  }
});

test('distance reveals earlier notes without changing their shared visible trajectory', async ({
  page,
}) => {
  await setup(page, [
    note('tap', 'tap', '4', 0),
    { ...note('flick', 'flick', '4', 1), angle: 180 },
    { ...note('slide', 'slide', '4', 2), angle: 30, size: 'small' },
    { ...note('catch', 'catch', '4', 3), angle: 150 },
    { id: 'rotate', kind: 'rotate', beat: '4', order: 4, direction: 'cw' },
  ]);
  const pixels = () =>
    page
      .getByTestId('device')
      .locator('canvas')
      .evaluate((el) => (el as HTMLCanvasElement).toDataURL());
  for (const route of ['Mapping', 'Simulation']) {
    const samples: string[][] = [];
    for (const distance of ['1', '5', '10']) {
      await page.getByRole('button', { name: 'Settings', exact: true }).click();
      await page.getByRole('slider', { name: 'Note speed', exact: true }).fill('2');
      await page
        .getByRole('slider', { name: 'Note visibility distance', exact: true })
        .fill(distance);
      await page.getByRole('button', { name: route, exact: true }).click();
      const frames: string[] = [];
      for (const time of ['0', '1.6', '1.8']) {
        await page.getByLabel('Playback position', { exact: true }).fill(time);
        await expect(page.getByLabel('Playback position', { exact: true })).toHaveValue(time);
        await page.waitForTimeout(150);
        frames.push(await pixels());
      }
      samples.push(frames);
    }
    // At zero only the longer distance reveals the notes; afterwards all paths match.
    expect(samples[0][0] === samples[1][0]).toBe(false);
    expect(samples[1][0] === samples[2][0]).toBe(true);
    for (const frame of [1, 2]) {
      expect(samples[0][frame] === samples[1][frame]).toBe(true);
      expect(samples[0][frame] === samples[2][frame]).toBe(true);
    }
    expect(samples[0][1] === samples[0][2]).toBe(false);
  }
});

test('drag cancellation preserves document and wheel seeking is disabled in every playback area', async ({
  page,
}) => {
  await setup(page, [note('a', 'tap', '1', 0)]);
  const start = await position(page, 0, 1),
    end = await position(page, 0, 3);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(end.x, end.y, { steps: 4 });
  await page.keyboard.press('Escape');
  await page.mouse.up();
  expect((await chart(page)).notes[0].beat).toBe('1');
  await page.getByTestId('timeline').hover();
  await page.mouse.wheel(0, -100);
  await expect(page.getByTestId('current-time')).toHaveText('00:00.200');
  await page.getByTestId('player').hover();
  await page.mouse.wheel(0, -100);
  await expect(page.getByTestId('current-time')).toHaveText('00:01.200');
  await page.getByTestId('minimap').hover();
  await page.mouse.wheel(0, -100);
  await expect(page.getByTestId('current-time')).toHaveText('00:05.200');
  await page.getByLabel('Playback position', { exact: true }).fill('0');
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  for (const area of ['timeline', 'minimap', 'player']) {
    await page.getByTestId(area).hover();
    await page.mouse.wheel(0, 10000);
  }
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  const time = await page.getByTestId('current-time').textContent();
  expect(time!.startsWith('00:00.') || time!.startsWith('00:01.')).toBe(true);
});
