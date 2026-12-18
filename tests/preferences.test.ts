import { describe, it, expect, vi } from 'vitest';
import { defaults, parseSettingValue, readPreferences } from '../src/core/preferences';
import zh from '../src/locales/controls.zh-CN.json';
import en from '../src/locales/controls.en.json';
import { readFileSync } from 'node:fs';
describe('settings and gesture reference', () => {
  it('defaults to integer size five and the new scroll direction', () => {
    expect(defaults()).toMatchObject({ size: 5, reverseScroll: false, autoSnap: false });
  });
  it('restores only one of the four available playback rates', () => {
    vi.stubGlobal('localStorage', { getItem: () => JSON.stringify({ rate: 0.6 }) });
    try {
      expect(readPreferences().rate).toBe(0.5);
    } finally {
      vi.unstubAllGlobals();
    }
  });
  it('rejects malformed and fractional integer inputs, and clamps valid numbers', () => {
    for (const value of ['', 'abc', '2x', '1e3', 'Infinity', 'NaN', '1 2'])
      expect(parseSettingValue(value, 1, 10)).toBeNull();
    expect(parseSettingValue('2.5', 1, 10, true)).toBeNull();
    expect(parseSettingValue('3.25', 1, 8)).toBe(3.25);
    expect(parseSettingValue('99', 1, 10, true)).toBe(10);
    expect(parseSettingValue('-3', 1, 8)).toBe(1);
  });
  it('copies all three Chinese decision tables and matches English table shapes', () => {
    const doc = readFileSync(
      new URL('../docs/decisions/2026-12-03-editor-design.md', import.meta.url),
      'utf8',
    );
    for (const [i, marker] of [
      '| 操作 | 空组',
      '| 工具与按键 |',
      '| 有活动选区时的操作 |',
    ].entries()) {
      const lines = doc
        .slice(doc.indexOf(marker))
        .split(/\r?\n\r?\n/)[0]
        .split(/\r?\n/);
      const cells = (row: string) =>
        row
          .trim()
          .replace(/^\||\|$/g, '')
          .split('|')
          .map((c) => c.trim());
      expect(zh[i].headers).toEqual(cells(lines[0]));
      expect(zh[i].rows).toEqual(lines.slice(2).map(cells));
      expect(en[i].rows.map((row) => row.length)).toEqual(zh[i].rows.map((row) => row.length));
    }
  });
});
