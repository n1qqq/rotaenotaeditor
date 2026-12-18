import { test, expect, type Page } from '@playwright/test';
import { Buffer } from 'node:buffer';
async function fresh(page: Page) {
  await page.addInitScript(() => {
    if (!localStorage.getItem('rotaenota.preferences'))
      localStorage.setItem('rotaenota.preferences', JSON.stringify({ language: 'en' }));
  });
  await page.goto('/');
}

test('player seeking and mutually exclusive rate buttons leave Space available', async ({
  page,
}) => {
  await fresh(page);
  const slider = page.getByRole('slider', { name: 'Playback position' });
  const rates = page.getByRole('group', { name: 'Playback rate' });
  const buttons = rates.getByRole('button');
  await expect(buttons).toHaveText(['25%', '50%', '75%', '100%']);
  await expect(rates.getByRole('button', { name: '100%' })).toHaveAttribute('aria-pressed', 'true');

  const rect = (await slider.boundingBox())!;
  await page.mouse.click(rect.x + rect.width * 0.4, rect.y + rect.height / 2);
  const afterClick = await page.getByTestId('current-time').textContent();
  expect(afterClick).not.toBe('00:00.000');
  await expect
    .poll(async () => page.evaluate(() => document.activeElement?.tagName))
    .not.toBe('INPUT');
  await page.keyboard.press('Space');
  await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible();
  await page.keyboard.press('Space');
  await expect(page.getByRole('button', { name: 'Play' })).toBeVisible();

  await page.mouse.move(rect.x + rect.width * 0.3, rect.y + rect.height / 2);
  await page.mouse.down();
  await page.mouse.move(rect.x + rect.width * 0.65, rect.y + rect.height / 2, { steps: 5 });
  await page.mouse.up();
  expect(await page.getByTestId('current-time').textContent()).not.toBe(afterClick);
  await expect
    .poll(async () => page.evaluate(() => document.activeElement?.tagName))
    .not.toBe('INPUT');
  await page.keyboard.press('Space');
  await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible();
  await page.keyboard.press('Space');

  await rates.getByRole('button', { name: '50%' }).click();
  await expect(rates.getByRole('button', { name: '50%' })).toHaveAttribute('aria-pressed', 'true');
  await expect(rates.getByRole('button', { name: '100%' })).toHaveAttribute(
    'aria-pressed',
    'false',
  );
  await expect(page.getByTestId('player')).toContainText('50%');
  await expect
    .poll(async () => page.evaluate(() => document.activeElement?.tagName))
    .not.toBe('BUTTON');
  await page.keyboard.press('Space');
  await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible();
  await expect(slider).toHaveCSS('appearance', 'none');
  const volume = page.getByRole('slider', { name: 'Volume' });
  await volume.focus();
  const beforeVolume = Number(await volume.inputValue());
  await page.keyboard.press('ArrowRight');
  expect(Number(await volume.inputValue())).toBeGreaterThan(beforeVolume);
  await expect(volume).toBeFocused();
});

test('compact tools fit the viewport and Mapping owns context menus across the route', async ({
  page,
}) => {
  await fresh(page);
  await page.getByRole('button', { name: 'Tools', exact: true }).click();
  for (const viewport of [
    { width: 1920, height: 864 },
    { width: 1366, height: 768 },
  ]) {
    await page.setViewportSize(viewport);
    const main = await page
      .locator('main')
      .evaluate((el) => ({ height: el.clientHeight, scroll: el.scrollHeight }));
    expect(main.scroll).toBe(main.height);
    for (const card of await page.locator('.tools-page .card').all())
      expect((await card.boundingBox())!.height).toBeLessThanOrEqual(358);
    expect(
      await page.locator('.help-scroll').evaluate((el) => el.scrollHeight > el.clientHeight),
    ).toBe(true);
  }
  const contextAllowed = (el: Element) =>
    el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2 }));
  expect(await page.locator('.tools-page').evaluate(contextAllowed)).toBe(true);
  await page.getByRole('button', { name: 'Mapping', exact: true }).click();
  for (const area of [
    page.getByTestId('timeline'),
    page.getByTestId('device'),
    page.getByTestId('minimap'),
    page.getByTestId('player'),
    page.locator('.toolbar'),
    page.locator('.app-header'),
  ])
    expect(await area.evaluate(contextAllowed)).toBe(false);
});
test('new and restored launch routes, export affordances, timing layout and acknowledgement', async ({
  page,
}) => {
  await fresh(page);
  await expect(page.getByRole('heading', { name: 'Start creating', exact: true })).toBeVisible();
  await expect(page.locator('nav button')).toHaveText([
    'General',
    'Timing',
    'Mapping',
    'Tools',
    'Controls',
    'Simulation',
    'Settings',
  ]);
  const buttons = ['Load audio', 'Import chart / project', 'Export project'];
  const heights = [];
  for (const name of buttons)
    heights.push(
      (await page.getByRole('button', { name, exact: true }).last().boundingBox())!.height,
    );
  expect(Math.max(...heights) - Math.min(...heights)).toBeLessThan(1);
  await expect(
    page.getByRole('button', { name: 'Export project', exact: true }).last(),
  ).toHaveAttribute('title', 'Export in chart editor format');
  await expect(page.locator('.header-actions svg')).toHaveCount(1);
  await page.getByRole('link', { name: 'Rotaenota Editor' }).click();
  await expect(page.getByTestId('timeline')).toBeVisible();
  await page.getByRole('button', { name: 'Timing', exact: true }).click();
  await page.getByLabel('BPM', { exact: true }).fill('123.456');
  await page.getByRole('button', { name: 'Add tempo', exact: true }).click();
  const first = (await page.getByLabel('Beat', { exact: true }).first().boundingBox())!,
    second = (await page.getByLabel('BPM', { exact: true }).first().boundingBox())!;
  expect(first.y).toBe(second.y);
  await page.getByRole('button', { name: 'Apply', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Applied', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Apply', exact: true })).toBeVisible({
    timeout: 1800,
  });
  await page.getByRole('button', { name: 'General', exact: true }).click();
  await expect(page.getByTestId('bpm-chain')).toContainText('123.46 → 123.46 BPM');
  await page.goto('/');
  await expect(page.getByTestId('timeline')).toBeVisible();
  await page.getByRole('link', { name: 'Rotaenota Editor' }).click();
  await expect(page.getByTestId('timeline')).toBeVisible();
});
test('manual settings reject invalid edits, clamp values and persist reversal', async ({
  page,
}) => {
  await fresh(page);
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await expect(page.getByRole('slider', { name: 'Note size', exact: true })).toHaveValue('5');
  await expect(page.getByLabel('Reverse scroll direction', { exact: true })).not.toBeChecked();
  const name = 'Note size — Manual value';
  for (const invalid of ['2.5', 'hello']) {
    await page.getByRole('button', { name, exact: true }).dblclick();
    const input = page.getByRole('textbox', { name, exact: true });
    await expect(input).toBeFocused();
    expect(await input.evaluate((el) => (el as HTMLInputElement).selectionEnd)).toBe(1);
    await input.fill(invalid);
    await input.press('Enter');
    await expect(page.getByRole('slider', { name: 'Note size', exact: true })).toHaveValue('5');
  }
  await page.getByRole('button', { name, exact: true }).dblclick();
  await page.getByRole('textbox', { name, exact: true }).fill('99');
  await page.getByRole('textbox', { name, exact: true }).press('Tab');
  await expect(page.getByRole('slider', { name: 'Note size', exact: true })).toHaveValue('10');
  const speed = 'Note speed — Manual value';
  await page.getByRole('button', { name: speed, exact: true }).dblclick();
  await page.getByRole('textbox', { name: speed, exact: true }).fill('3.25');
  await page.getByRole('textbox', { name: speed, exact: true }).press('Enter');
  await expect(page.getByRole('slider', { name: 'Note speed', exact: true })).toHaveValue('3.25');
  await page.getByRole('button', { name: speed, exact: true }).dblclick();
  await page.getByRole('textbox', { name: speed, exact: true }).fill('7');
  await page.getByRole('textbox', { name: speed, exact: true }).press('Escape');
  await expect(page.getByRole('slider', { name: 'Note speed', exact: true })).toHaveValue('3.25');
  await page.getByRole('button', { name: 'Mapping', exact: true }).click();
  await page.getByTestId('timeline').hover();
  await page.mouse.wheel(0, -100);
  await expect(page.getByTestId('current-time')).toHaveText('00:00.200');
  await page.getByTestId('player').hover();
  await page.mouse.wheel(0, -100);
  await expect(page.getByTestId('current-time')).toHaveText('00:01.200');
  await page.getByTestId('minimap').hover();
  await page.mouse.wheel(0, -100);
  await expect(page.getByTestId('current-time')).toHaveText('00:05.200');
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByLabel('Reverse scroll direction', { exact: true }).check();
  await page.getByRole('button', { name: 'Mapping', exact: true }).click();
  await page.getByTestId('timeline').hover();
  await page.mouse.wheel(0, 100);
  await expect(page.getByTestId('current-time')).toHaveText('00:05.400');
  await page.getByTestId('player').hover();
  await page.mouse.wheel(0, 100);
  await expect(page.getByTestId('current-time')).toHaveText('00:06.400');
  await page.getByTestId('minimap').hover();
  await page.mouse.wheel(0, -100);
  await expect(page.getByTestId('current-time')).toHaveText('00:02.400');
  await page.goto('/#settings');
  await expect(page.getByLabel('Reverse scroll direction', { exact: true })).toBeChecked();
  await expect(page.getByRole('slider', { name: 'Note size', exact: true })).toHaveValue('10');
});
test('BPM chain truncates to two lines and help tables render in both languages', async ({
  page,
}) => {
  await fresh(page);
  const chart = {
    title: 'Long BPM chain',
    author: '',
    difficulty: '',
    notes: [],
    preserved: [],
    tempos: Array.from({ length: 40 }, (_, i) => ({ beat: String(i * 4), bpm: 120 + i / 3 })),
  };
  await page.getByLabel('Import chart / project', { exact: true }).setInputFiles({
    name: 'chain.rota.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ version: 1, chart })),
  });
  const chain = page.getByTestId('bpm-chain');
  await expect(chain.locator('.bpm-values').first()).toHaveCSS('font-size', '27px');
  await expect(chain.locator('.bpm-unit').first()).toHaveCSS('font-size', '17px');
  await expect(chain.locator('span').first()).toHaveText(/ → … BPM$/);
  expect((await chain.boundingBox())!.height).toBeLessThanOrEqual(56);
  await expect(chain).toHaveAttribute('title', / → 133 BPM$/);
  await page.screenshot({ path: '.local/refined-general.png' });
  await page.getByRole('button', { name: 'Tools', exact: true }).click();
  await expect(page.locator('.help-scroll')).toContainText('Navigator > player > editor');
  expect(
    await page.locator('.help-scroll').evaluate((el) => el.scrollHeight > el.clientHeight),
  ).toBe(true);
  expect(await page.locator('.help-scroll').textContent()).not.toContain('·');
  await page.getByRole('button', { name: 'Controls', exact: true }).click();
  await expect(page.getByRole('table')).toHaveCount(3);
  await expect(page.locator('tbody tr')).toHaveCount(28);
  await page.screenshot({ path: '.local/refined-controls.png' });
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByLabel('Language', { exact: true }).selectOption('zh-CN');
  await page.getByRole('button', { name: '参考', exact: true }).click();
  await expect(page.getByRole('heading', { name: '鼠标操作', exact: true })).toBeVisible();
  await expect(page.getByRole('table')).toHaveCount(3);
});
test('shared masked background fills all aspect ratios without blurring panel strokes', async ({
  page,
}) => {
  await fresh(page);
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="900"><defs><pattern id="p" width="24" height="24" patternUnits="userSpaceOnUse"><rect width="24" height="24" fill="#efb86e"/><rect width="12" height="12" fill="#719de5"/><rect x="12" y="12" width="12" height="12" fill="#719de5"/></pattern></defs><rect width="1200" height="900" fill="url(#p)"/></svg>';
  await page
    .getByLabel('Choose image', { exact: true })
    .setInputFiles({ name: 'background.svg', mimeType: 'image/svg+xml', buffer: Buffer.from(svg) });
  for (const ratio of ['20:9', '16:10', '4:3']) {
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    await page.getByLabel('Preview aspect ratio').selectOption(ratio);
    await page.getByRole('button', { name: 'Simulation', exact: true }).click();
    await page.waitForTimeout(250);
    await page.screenshot({
      path: '.local/refined-simulation-' + ratio.replace(':', '-') + '.png',
    });
    const samples = await page
      .getByTestId('device')
      .locator('canvas')
      .evaluate((el) => {
        const canvas = el as HTMLCanvasElement,
          ctx = canvas.getContext('2d')!,
          w = canvas.width,
          h = canvas.height;
        const sample = (x: number, y: number) => {
          const p = ctx.getImageData(Math.floor(x * w), Math.floor(y * h), 1, 1).data;
          return p[0] + p[1] + p[2];
        };
        return { outside: sample(0.03, 0.1), inside: sample(0.5, 0.25) };
      });
    expect(samples.outside).toBeLessThan(samples.inside);
  }
  await page.getByRole('button', { name: 'Mapping', exact: true }).click();
  await page.waitForTimeout(100);
  await page.screenshot({ path: '.local/refined-mapping.png' });
});
