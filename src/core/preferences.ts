export interface Preferences {
  language: 'en' | 'zh-CN';
  audioOffset: number;
  judgementOffset: number;
  speed: number;
  distance: number;
  size: number;
  ratio: '20:9' | '16:10' | '4:3';
  autoReveal: boolean;
  merge: boolean;
  volume: number;
  rate: number;
}
export function defaults(): Preferences {
  return {
    language:
      typeof navigator !== 'undefined' && navigator.language.startsWith('zh') ? 'zh-CN' : 'en',
    audioOffset: 0,
    judgementOffset: 0,
    speed: 4,
    distance: 5,
    size: 1,
    ratio: '16:10',
    autoReveal: true,
    merge: false,
    volume: 0.7,
    rate: 1,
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
    if (typeof stored.merge === 'boolean') result.merge = stored.merge;
  } catch {
    /* Storage may be unavailable; the app can still run. */
  }
  return result;
}
