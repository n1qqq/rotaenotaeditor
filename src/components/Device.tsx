import { useEffect, useRef, useSyncExternalStore } from 'react';
import { asset, noteAsset, sprite } from '../core/assets';
import { numeric } from '../core/beat';
import type { Chart } from '../core/chart';
import type { Preferences } from '../core/preferences';
import { spawnTime, Timing, totals } from '../core/timing';
import type { Transport } from '../core/transport';
import type { Translate } from '../i18n';

const layers = { rotate: 0, slide: 1, flick: 2, tap: 3, catch: 4 };
export function Device({
  chart,
  transport,
  prefs,
  simulation = false,
  background,
  t,
}: {
  chart: Chart;
  transport: Transport;
  prefs: Preferences;
  simulation?: boolean;
  background?: string;
  t: Translate;
}) {
  const canvas = useRef<HTMLCanvasElement>(null),
    current = useRef({ chart, prefs, background });
  current.current = { chart, prefs, background };
  useEffect(() => {
    const el = canvas.current!,
      ctx = el.getContext('2d')!;
    let frame = 0;
    let previous: Chart | undefined,
      timing = new Timing(chart.tempos),
      ordered = chart.notes;
    function draw() {
      const { chart, prefs, background } = current.current;
      if (previous !== chart) {
        previous = chart;
        timing = new Timing(chart.tempos);
        ordered = [...chart.notes].sort(
          (a, b) =>
            numeric(b.beat) - numeric(a.beat) ||
            layers[a.kind] - layers[b.kind] ||
            a.order - b.order,
        );
      }
      const rect = el.getBoundingClientRect(),
        w = rect.width,
        h = rect.height,
        dpr = window.devicePixelRatio || 1;
      if (el.width !== Math.round(w * dpr) || el.height !== Math.round(h * dpr)) {
        el.width = Math.round(w * dpr);
        el.height = Math.round(h * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = '#101723';
      ctx.fillRect(0, 0, w, h);
      if (background) {
        const s = sprite(background);
        if (s?.w) {
          const scale = Math.max(w / s.image.width, h / s.image.height);
          ctx.drawImage(
            s.image,
            (w - s.image.width * scale) / 2,
            (h - s.image.height * scale) / 2,
            s.image.width * scale,
            s.image.height * scale,
          );
          ctx.fillStyle = '#080e1b99';
          ctx.fillRect(0, 0, w, h);
        }
      }
      for (const name of ['Panel_bg', 'Panel']) {
        const s = sprite(asset(name));
        if (s?.w) {
          const dh = (w * s.image.height) / s.image.width;
          ctx.drawImage(s.image, 0, (h - dh) / 2, w, dh);
        }
      }
      const time = transport.current(),
        radius = w * 0.476;
      for (const n of ordered) {
        const hit = timing.seconds(numeric(n.beat)),
          start = spawnTime(numeric(n.beat), timing, prefs.speed, prefs.distance);
        if (time < start || time >= hit + prefs.judgementOffset / 1000) continue;
        const p = Math.max(0, Math.min(1, (time - start) / (hit - start))),
          q = 1 / (1 + 3 * (1 - p));
        const s = sprite(noteAsset(n));
        if (!s?.w) continue;
        ctx.save();
        if (n.kind === 'rotate') {
          const scale = (radius * q) / 735;
          ctx.drawImage(
            s.image,
            w / 2 - (s.image.width * scale) / 2,
            h / 2 - (s.image.height * scale) / 2,
            s.image.width * scale,
            s.image.height * scale,
          );
        } else {
          const angle = (-n.angle * Math.PI) / 180,
            base =
              w *
              0.045 *
              prefs.size *
              q *
              (n.kind === 'catch' ? 0.65 : n.kind === 'slide' && n.size === 'large' ? 1.4 : 1);
          ctx.translate(w / 2 + Math.cos(angle) * radius * q, h / 2 + Math.sin(angle) * radius * q);
          ctx.rotate(angle);
          ctx.scale(1 + 0.5 * p, 1);
          ctx.drawImage(
            s.image,
            s.x,
            s.y,
            s.w,
            s.h,
            -base / 2,
            (-base * s.h) / s.w / 2,
            base,
            (base * s.h) / s.w,
          );
        }
        ctx.restore();
      }
      frame = requestAnimationFrame(draw);
    }
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [transport]);
  const [rw, rh] = prefs.ratio.split(':').map(Number);
  return (
    <div
      className={'device ' + (simulation ? 'device-simulation' : '')}
      style={{
        aspectRatio: `${rw} / ${rh}`,
        ...(simulation
          ? {
              width: `min(100%, calc((100dvh - 193px) * ${rw / rh}))`,
              height: 'auto',
              flexShrink: 0,
            }
          : {}),
      }}
      data-testid="device"
    >
      <canvas ref={canvas} aria-label={t('device')} />
      {simulation && <Score chart={chart} transport={transport} prefs={prefs} t={t} />}
    </div>
  );
}
function Score({
  chart,
  transport,
  prefs,
  t,
}: {
  chart: Chart;
  transport: Transport;
  prefs: Preferences;
  t: Translate;
}) {
  useSyncExternalStore(transport.subscribe, transport.getVersion);
  const result = totals(chart, transport.current(), prefs.judgementOffset);
  return (
    <>
      <div className="score" aria-label={t('score')}>
        {String(result.score).padStart(7, '0')}
      </div>
      <div className="combo">
        <strong aria-label={t('combo')}>{result.combo}</strong>
        <span>{t('allPerfect')}</span>
      </div>
    </>
  );
}
