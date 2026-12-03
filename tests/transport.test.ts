import { afterEach, describe, expect, it, vi } from 'vitest';
import { Transport } from '../src/core/transport';
class AudioClock {
  currentTime = 100;
  destination = {};
  sources: {
    start: ReturnType<typeof vi.fn>;
    playbackRate: { value: number };
    stop: ReturnType<typeof vi.fn>;
    connect: () => void;
    disconnect: () => void;
    buffer: unknown;
  }[] = [];
  resume = vi.fn(async () => {});
  createGain() {
    return { gain: { value: 0 }, connect: () => {} };
  }
  createBufferSource() {
    const source = {
      start: vi.fn(),
      stop: vi.fn(),
      connect: () => {},
      disconnect: () => {},
      playbackRate: { value: 1 },
      buffer: null as unknown,
    };
    this.sources.push(source);
    return source;
  }
}
afterEach(() => {
  vi.unstubAllGlobals();
});
describe('audio clock and offsets', () => {
  it('schedules silence before the audio offset, seeks independently of BPM and changes rate continuously', async () => {
    const clock = new AudioClock();
    vi.stubGlobal('AudioContext', function () {
      return clock;
    });
    const t = new Transport();
    t.buffer = { duration: 20 } as AudioBuffer;
    t.configure(0.5, 0.7, 1000);
    await t.play();
    expect(clock.sources[0].start).toHaveBeenCalledWith(102, 0);
    clock.currentTime = 104;
    expect(t.current()).toBe(2);
    t.wheel(10000, 1);
    expect(t.current()).toBe(2);
    t.seek(5);
    expect(clock.sources.at(-1)!.start).toHaveBeenCalledWith(104, 4);
    t.configure(1, 0.5, 1000);
    clock.currentTime = 105;
    expect(t.current()).toBe(6);
    t.pause();
    clock.currentTime = 110;
    expect(t.current()).toBe(6);
    t.wheel(-100, 0.01);
    expect(t.current()).toBe(5);
  });
  it('does not start playback after a pending resume has been cancelled', async () => {
    const clock = new AudioClock();
    let resume: () => void = () => {};
    clock.resume = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          resume = resolve;
        }),
    );
    vi.stubGlobal('AudioContext', function () {
      return clock;
    });
    const t = new Transport();
    const starting = t.play();
    t.pause();
    resume();
    await starting;
    expect(t.playing).toBe(false);
    expect(clock.sources).toHaveLength(0);
  });
});
