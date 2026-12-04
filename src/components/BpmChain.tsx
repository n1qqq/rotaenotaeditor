import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Tempo } from '../core/chart';
import { compare } from '../core/beat';
export function BpmChain({ tempos }: { tempos: Tempo[] }) {
  const values = useMemo(
    () =>
      [...tempos]
        .sort((a, b) => compare(a.beat, b.beat))
        .map((t) => String(Number(t.bpm.toFixed(2)))),
    [tempos],
  );
  const full = values.join(' → ') + ' BPM',
    ref = useRef<HTMLDivElement>(null),
    measure = useRef<HTMLSpanElement>(null),
    measureValues = useRef<HTMLSpanElement>(null),
    [text, setText] = useState(full);
  useLayoutEffect(() => {
    const fit = () => {
      const el = measure.current!;
      const limit = parseFloat(getComputedStyle(el).lineHeight) * 2 + 0.5;
      measureValues.current!.textContent = full.slice(0, -4);
      if (el.getBoundingClientRect().height <= limit) {
        setText(full);
        return;
      }
      let lo = 0,
        hi = values.length;
      while (lo < hi) {
        const mid = Math.ceil((lo + hi) / 2);
        measureValues.current!.textContent = values.slice(0, mid).join(' → ') + ' → …';
        if (el.getBoundingClientRect().height <= limit) lo = mid;
        else hi = mid - 1;
      }
      setText(values.slice(0, lo).join(' → ') + ' → … BPM');
    };
    const observer = new ResizeObserver(fit);
    observer.observe(ref.current!);
    fit();
    return () => observer.disconnect();
  }, [full, values]);
  return (
    <div
      ref={ref}
      className="bpm-chain"
      data-testid="bpm-chain"
      title={text !== full ? full : undefined}
    >
      <span>
        <span className="bpm-values">{text.slice(0, -4)}</span>
        <span className="bpm-unit"> BPM</span>
      </span>
      <span ref={measure} aria-hidden="true" className="bpm-measure">
        <span ref={measureValues} className="bpm-values" />
        <span className="bpm-unit"> BPM</span>
      </span>
    </div>
  );
}
