export interface Preferences {
  language: 'en' | 'zh-CN';
  audioOffset: number;
  judgementOffset: number;
  speed: number;
  distance: number;
  size: number;
  ratio: '20:9' | '16:10' | '4:3';
  autoReveal: boolean;
  autoSnap: boolean;
  merge: boolean;
  volume: number;
  rate: number;
  reverseScroll: boolean;
}
export function defaults(): Preferences {
  return {
    language:
      typeof navigator !== 'undefined' && navigator.language.startsWith('zh') ? 'zh-CN' : 'en',
    audioOffset: 0,
    judgementOffset: 0,
    speed: 4,
    distance: 5,
    size: 5,
    ratio: '16:10',
    autoReveal: true,
    autoSnap: false,
    merge: false,
    volume: 0.7,
    rate: 1,
    reverseScroll: false,
  };
}
export function readPreferences(): Preferences {
  const result = defaults();
  try {
    const stored = JSON.parse(localStorage.getItem('rotaenota.preferences') || '{}');
    const ranges = {
      audioOffset: [-2000, 2000],
      judgementOffset: [-2000, 2000],
      speed: [1, 8],
      distance: [1, 10],
      size: [1, 10],
      volume: [0, 1],
      rate: [0.25, 1],
    };
    for (const [key, [min, max]] of Object.entries(ranges)) {
      const v = stored[key];
      if (typeof v === 'number' && Number.isFinite(v))
        (result as unknown as Record<string, unknown>)[key] = Math.min(max, Math.max(min, v));
    }
    if (['en', 'zh-CN'].includes(stored.language)) result.language = stored.language;
    if (['20:9', '16:10', '4:3'].includes(stored.ratio)) result.ratio = stored.ratio;
    if (typeof stored.autoReveal === 'boolean') result.autoReveal = stored.autoReveal;
    if (typeof stored.autoSnap === 'boolean') result.autoSnap = stored.autoSnap;
    if (typeof stored.merge === 'boolean') result.merge = stored.merge;
    if (typeof stored.reverseScroll === 'boolean') result.reverseScroll = stored.reverseScroll;
    result.size = Math.round(result.size);
    result.rate = Math.round(result.rate * 4) / 4;
  } catch {
    /* Storage may be unavailable; the app can still run. */
  }
  return result;
}
export function parseSettingValue(
  text: string,
  min: number,
  max: number,
  integer = false,
): number | null {
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(text.trim())) return null;
  const value = Number(text);
  if (!Number.isFinite(value) || (integer && !Number.isInteger(value))) return null;
  return Math.min(max, Math.max(min, value));
}
