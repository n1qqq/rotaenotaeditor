import { useEffect, useRef, useSyncExternalStore } from 'react';
import { asset, noteAsset, simultaneousSpriteBeats, sprite } from '../core/assets';
import { numeric } from '../core/beat';
import type { Chart } from '../core/chart';
import type { Preferences } from '../core/preferences';
import { noteOpacity, noteProjection, noteSizeScale } from '../core/projection';
import { spawnTime, Timing, totals } from '../core/timing';
import type { Transport } from '../core/transport';
import type { Translate } from '../i18n';
import { drawLines } from '../core/line-render';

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
    const surround = document.createElement('canvas'),
      mask = document.createElement('canvas');
    let surroundKey = '';
    let previous: Chart | undefined,
      timing = new Timing(chart.tempos),
      ordered = chart.notes,
      pairedBeats = simultaneousSpriteBeats(chart.notes);
    function draw() {
      const { chart, prefs, background } = current.current;
      if (previous !== chart) {
        previous = chart;
        timing = new Timing(chart.tempos);
        pairedBeats = simultaneousSpriteBeats(chart.notes);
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
      const panel = sprite(asset('Panel')),
        panelBg = sprite(asset('Panel_bg')),
        art = background ? sprite(background) : undefined;
      if (panel?.w && panelBg?.w && (!background || art?.w)) {
        const key = `${el.width}:${el.height}:${background ?? ''}`;
        if (key !== surroundKey) {
          surroundKey = key;
          surround.width = mask.width = el.width;
          surround.height = mask.height = el.height;
          const outer = surround.getContext('2d')!,
            cutout = mask.getContext('2d')!;
          outer.setTransform(dpr, 0, 0, dpr, 0, 0);
          cutout.setTransform(dpr, 0, 0, dpr, 0, 0);
          // Match the central disc to Panel, not the wider PNG's outer bounds.
          const scale = w / panel.image.width,
            bw = panelBg.image.width * scale,
            bh = panelBg.image.height * scale,
            x = (w - bw) / 2,
            y = (h - bh) / 2;
          cutout.fillStyle = '#000';
          cutout.fillRect(0, 0, w, h);
          // Continue the circular opening beyond the PNG's cropped top/bottom in 4:3.
          cutout.globalCompositeOperation = 'destination-out';
          cutout.beginPath();
          cutout.arc(w / 2, h / 2, w * 0.476, 0, Math.PI * 2);
          cutout.fill();
          cutout.globalCompositeOperation = 'source-over';
          cutout.drawImage(panelBg.image, x, y, bw, bh);
          outer.fillStyle = '#101723';
          outer.fillRect(0, 0, w, h);
          if (art?.w) {
            const blur = Math.max(4, w * 0.012),
              scale = Math.max((w + blur * 6) / art.image.width, (h + blur * 6) / art.image.height);
            outer.filter = `blur(${blur}px)`;
            outer.drawImage(
              art.image,
              (w - art.image.width * scale) / 2,
              (h - art.image.height * scale) / 2,
              art.image.width * scale,
              art.image.height * scale,
            );
            outer.filter = 'none';
          }
          outer.fillStyle = '#080e1bcc';
          outer.fillRect(0, 0, w, h);
          outer.globalCompositeOperation = 'screen';
          outer.fillStyle = '#23384a66';
          outer.fillRect(0, 0, w, h);
          outer.globalCompositeOperation = 'destination-in';
          outer.filter = `blur(${Math.max(1, w * 0.002)}px)`;
          outer.drawImage(mask, 0, 0, w, h);
          outer.filter = 'none';
          outer.globalCompositeOperation = 'source-over';
        }
        ctx.drawImage(surround, 0, 0, w, h);
      }
      if (panel?.w) {
        const dh = (w * panel.image.height) / panel.image.width;
        ctx.save();
        ctx.globalCompositeOperation = 'screen';
        ctx.globalAlpha = 0.5;
        ctx.drawImage(panel.image, 0, (h - dh) / 2, w, dh);
        ctx.restore();
      }
      const time = transport.current(),
        currentBeat = timing.beat(time),
        radius = w * 0.476;
      drawLines(ctx, chart.lines, timing, time, prefs, w, h);
      for (const n of ordered) {
        const hit = timing.seconds(numeric(n.beat)),
          start = spawnTime(numeric(n.beat), timing, prefs.speed, prefs.distance);
        if (time < start || time >= hit + prefs.judgementOffset / 1000) continue;
        const { scale: q, radialStretch } = noteProjection(
          numeric(n.beat),
          currentBeat,
          prefs.speed,
        );
        const s = sprite(noteAsset(n, pairedBeats.has(n.beat), time >= hit - 0.12));
        if (!s?.w) continue;
        ctx.save();
        ctx.globalCompositeOperation = 'screen';
        ctx.globalAlpha = noteOpacity(time, start);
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
              noteSizeScale(prefs.size) *
              q *
              (n.kind === 'catch'
                ? 0.65
                : n.kind === 'slide'
                  ? n.size === 'large'
                    ? 1.4 * 0.75 * (2 / 3) * 1.2
                    : 0.5 * 1.2
                  : 1);
          // Cropping transparent margins must not normalize the new art's authored size.
          const reference =
              n.kind === 'catch'
                ? sprite(asset('notes/Catch'))
                : n.kind === 'tap' || n.kind === 'flick'
                  ? sprite(asset('notes/Tap'))
                  : undefined,
            visualBase = reference?.w ? (base * s.w) / reference.w : base;
          ctx.translate(w / 2 + Math.cos(angle) * radius * q, h / 2 + Math.sin(angle) * radius * q);
          ctx.rotate(angle);
          ctx.scale(radialStretch, 1);
          ctx.drawImage(
            s.image,
            s.x,
            s.y,
            s.w,
            s.h,
            -visualBase / 2,
            (-visualBase * s.h) / s.w / 2,
            visualBase,
            (visualBase * s.h) / s.w,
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
        width: `min(100%, ${(100 * rw) / rh}cqh)`,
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
