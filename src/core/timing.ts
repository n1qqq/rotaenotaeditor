import { numeric } from './beat';
import { normalizeTempos, type Chart, type Tempo } from './chart';
import { noteLeadBeats } from './projection';
export class Timing {
  segments: { beat: number; bpm: number; time: number }[];
  constructor(tempos: Tempo[]) {
    let time = 0;
    const sorted = normalizeTempos(tempos);
    this.segments = sorted.map((t, i) => {
      if (i) time += ((numeric(t.beat) - numeric(sorted[i - 1].beat)) * 60) / sorted[i - 1].bpm;
      return { beat: numeric(t.beat), bpm: t.bpm, time };
    });
  }
  seconds(beat: number) {
    const s = [...this.segments].reverse().find((s) => s.beat <= beat) || this.segments[0];
    return s.time + ((beat - s.beat) * 60) / s.bpm;
  }
  beat(time: number) {
    const s = [...this.segments].reverse().find((s) => s.time <= time) || this.segments[0];
    return s.beat + ((time - s.time) * s.bpm) / 60;
  }
}
export function totals(chart: Chart, time: number, judgementOffset: number) {
  const timing = new Timing(chart.tempos);
  let total = 0,
    hit = 0,
    combo = 0;
  for (const n of chart.notes) {
    const weight = n.kind === 'slide' ? 1 : 4;
    total += weight;
    if (timing.seconds(numeric(n.beat)) + judgementOffset / 1000 <= time) {
      hit += weight;
      combo++;
    }
  }
  return { score: total ? Math.floor((hit * 1010000) / total) : 0, combo };
}
export function spawnTime(hitBeat: number, timing: Timing, speed: number, distance: number) {
  return Math.min(
    timing.seconds(hitBeat - noteLeadBeats(speed, distance)),
    timing.seconds(hitBeat) - 0.16,
  );
}
