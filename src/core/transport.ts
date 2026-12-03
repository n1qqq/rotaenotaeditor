export class Transport {
  private context: AudioContext | null = null;
  private source: AudioBufferSourceNode | null = null;
  private gain: GainNode | null = null;
  buffer: AudioBuffer | null = null;
  name = '';
  playing = false;
  position = 0;
  rate = 1;
  volume = 0.7;
  offset = 0;
  reverseScroll = false;
  duration = 60;
  min = -2;
  private anchor = 0;
  private version = 0;
  private listeners = new Set<() => void>();
  private ticker: ReturnType<typeof setInterval> | null = null;
  private playRequest = 0;
  private starting = false;
  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  };
  getVersion = () => this.version;
  private emit() {
    this.version++;
    this.listeners.forEach((f) => f());
  }
  private clock() {
    return this.context?.currentTime ?? 0;
  }
  current = () =>
    this.playing
      ? Math.min(this.duration, this.position + (this.clock() - this.anchor) * this.rate)
      : this.position;
  private ensure() {
    if (!this.context) {
      this.context = new AudioContext();
      this.gain = this.context.createGain();
      this.gain.connect(this.context.destination);
    }
    return this.context;
  }
  async load(file: File) {
    const context = this.ensure();
    const buffer = await context.decodeAudioData(await file.arrayBuffer());
    this.pause();
    this.buffer = buffer;
    this.name = file.name;
    this.emit();
  }
  private stopSource() {
    if (this.source) {
      try {
        this.source.stop();
      } catch {
        /* already stopped */
      }
      this.source.disconnect();
      this.source = null;
    }
  }
  private schedule() {
    this.stopSource();
    if (!this.buffer || !this.context || !this.gain) return;
    const audioTime = this.position - this.offset / 1000;
    if (audioTime >= this.buffer.duration) return;
    const source = this.context.createBufferSource();
    source.buffer = this.buffer;
    source.playbackRate.value = this.rate;
    source.connect(this.gain);
    this.gain.gain.value = this.volume;
    source.start(this.clock() + Math.max(0, -audioTime) / this.rate, Math.max(0, audioTime));
    this.source = source;
  }
  async play() {
    if (this.playing || this.starting) return;
    const request = ++this.playRequest;
    this.starting = true;
    try {
      const context = this.ensure();
      await context.resume();
      if (request !== this.playRequest) return;
      if (this.position >= this.duration) this.position = 0;
      this.anchor = this.clock();
      this.playing = true;
      this.schedule();
      this.ticker = setInterval(() => {
        if (this.current() >= this.duration) this.pause();
        else this.emit();
      }, 33);
      this.emit();
    } finally {
      if (request === this.playRequest) this.starting = false;
    }
  }
  pause() {
    this.playRequest++;
    this.starting = false;
    if (!this.playing) return;
    this.position = this.current();
    this.playing = false;
    this.stopSource();
    if (this.ticker) clearInterval(this.ticker);
    this.ticker = null;
    this.emit();
  }
  toggle() {
    if (this.playing || this.starting) this.pause();
    else void this.play();
  }
  seek(seconds: number) {
    this.position = Math.min(this.duration, Math.max(this.min, seconds));
    this.anchor = this.clock();
    if (this.playing) this.schedule();
    this.emit();
  }
  setRange(min: number, duration: number) {
    // Keep the current viewport stable while deleting or moving its last note.
    const position = this.current();
    min = Math.min(min, position);
    duration = Math.max(duration, position);
    if (this.min === min && this.duration === duration) return;
    this.min = min;
    this.duration = duration;
    this.emit();
  }
  wheel(delta: number, scale: number) {
    if (!this.playing) this.seek(this.current() + delta * scale * (this.reverseScroll ? 1 : -1));
  }
  configure(rate: number, volume: number, offset: number) {
    const pos = this.current();
    const changed = rate !== this.rate || offset !== this.offset;
    this.rate = rate;
    this.volume = volume;
    this.offset = offset;
    if (this.gain) this.gain.gain.value = volume;
    if (changed) this.seek(pos);
  }
  async beep() {
    try {
      const context = this.ensure();
      await context.resume();
      const osc = context.createOscillator(),
        g = context.createGain();
      osc.frequency.value = 440;
      g.gain.setValueAtTime(0.08, context.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, context.currentTime + 0.1);
      osc.connect(g);
      g.connect(context.destination);
      osc.start();
      osc.stop(context.currentTime + 0.12);
      osc.onended = () => {
        osc.disconnect();
        g.disconnect();
      };
    } catch {
      /* Visual error feedback remains available. */
    }
  }
}
export function formatTime(seconds: number) {
  const sign = seconds < 0 ? '-' : '';
  const ms = Math.round(Math.abs(seconds) * 1000);
  return `${sign}${Math.floor(ms / 60000)
    .toString()
    .padStart(2, '0')}:${Math.floor((ms / 1000) % 60)
    .toString()
    .padStart(2, '0')}.${(ms % 1000).toString().padStart(3, '0')}`;
}
