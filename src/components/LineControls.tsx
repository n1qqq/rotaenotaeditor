import { useState } from 'react';
import { add, beat, compare, fraction, numeric, sub } from '../core/beat';
import {
  coefficients,
  curves,
  defaultCoefficient,
  lineAngle,
  segments,
  validCombination,
  validateLines as validateDraft,
  type Coefficient,
  type Curve,
  type LineNode,
  type LinePath,
  type MainLines,
} from '../core/lines';
import { thumbnailPoints } from '../core/line-render';
import type { Translate } from '../i18n';

export function LineThumbnail({ start, end }: { start: LineNode; end: LineNode }) {
  try {
    if (![start.angle, end.angle].every(Number.isFinite)) return null;
    const points = thumbnailPoints(
      { ...start, beat: beat(start.beat) },
      { ...end, beat: beat(end.beat) },
    );
    return (
      <svg className="line-thumbnail" viewBox="0 0 64 60" aria-hidden="true">
        <polyline
          points={points.map((p) => `${p.x},${p.y}`).join(' ')}
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinejoin="round"
        />
      </svg>
    );
  } catch {
    return null;
  }
}
export function CurvePicker({
  curve,
  coefficient,
  change,
  t,
}: {
  curve: Curve;
  coefficient: Coefficient;
  change: (curve: Curve, coefficient: Coefficient) => void;
  t: Translate;
}) {
  const start: LineNode = { id: '', beat: '0', angle: -45, curve, coefficient };
  const end: LineNode = { ...start, beat: '1', angle: 45, curve: 'end', coefficient: '1' };
  return (
    <div className="curve-picker">
      <label>
        {t('lineFunction')}
        <select
          value={curve}
          onChange={(e) => {
            const c = e.target.value as Curve;
            change(c, defaultCoefficient(c));
          }}
        >
          {curves.map((c) => (
            <option value={c} key={c}>
              {t(c)}
            </option>
          ))}
        </select>
      </label>
      <label>
        {t(curve.startsWith('power_') ? 'linePower' : 'lineFrequency')}
        <select
          value={coefficient}
          disabled={curve === 'linear'}
          onChange={(e) => change(curve, e.target.value as Coefficient)}
        >
          {coefficients
            .filter((c) => validCombination(curve, c))
            .map((c) => (
              <option key={c}>{c}</option>
            ))}
        </select>
      </label>
      <div className="coefficient-presets">
        {coefficients
          .filter((c) => validCombination(curve, c))
          .map((c) => (
            <button
              type="button"
              key={c}
              aria-pressed={coefficient === c}
              onClick={() => change(curve, c)}
            >
              <LineThumbnail start={{ ...start, coefficient: c }} end={end} />
              <small>{c}</small>
            </button>
          ))}
      </div>
    </div>
  );
}

export function LineRows({
  paths,
  setPaths,
  ids,
  checked,
  setChecked,
  mode,
  main,
  setMain,
  auxiliary,
  setAuxiliary,
  newCurve,
  newCoefficient,
  t,
}: {
  paths: LinePath[];
  setPaths: (paths: LinePath[]) => void;
  ids: string[];
  checked: string[];
  setChecked: (ids: string[]) => void;
  mode: 'edit' | 'delete' | 'select';
  main: MainLines;
  setMain: (main: MainLines) => void;
  t: Translate;
  auxiliary: string[];
  setAuxiliary: (ids: string[]) => void;
  newCurve: Curve;
  newCoefficient: Coefficient;
}) {
  const [error, setError] = useState(false);
  const [insertBeats, setInsertBeats] = useState<Record<string, string>>({});
  const [insertAngles, setInsertAngles] = useState<Record<string, string>>({});
  const [extraIds, setExtraIds] = useState<string[]>([]);
  const visible = segments(paths).filter((s) => [...ids, ...extraIds].includes(s.id));
  const selected = visible.filter((s) => checked.includes(s.id));
  const curveSet = new Set(selected.map((s) => s.start.curve));
  const coefficientSet = new Set(selected.map((s) => s.start.coefficient));
  function updateNode(id: string, values: Partial<LineNode>) {
    setPaths(
      paths.map((p) => ({
        ...p,
        nodes: p.nodes.map((n) => (n.id === id ? { ...n, ...values } : n)),
      })),
    );
  }
  function batch(curve?: Curve, coefficient?: Coefficient) {
    setPaths(
      paths.map((p) => ({
        ...p,
        nodes: p.nodes.map((n) =>
          checked.includes(n.id) && n.curve !== 'end'
            ? {
                ...n,
                curve: curve ?? n.curve,
                coefficient: coefficient ?? (curve ? defaultCoefficient(curve) : n.coefficient),
              }
            : n,
        ),
      })),
    );
  }
  function operation(id: string, action: 'append' | 'insert' | 'split') {
    try {
      const draft = validateDraft(paths),
        s = segments(draft).find((s) => s.id === id)!;
      const p = s.path;
      let addedId: string;
      if (action === 'split') {
        if (s.index === p.nodes.length - 2) throw new Error();
        const tail = p.nodes.slice(s.index + 1);
        tail[0] = { ...tail[0], id: crypto.randomUUID() };
        p.nodes = p.nodes.slice(0, s.index + 2);
        p.nodes[p.nodes.length - 1] = { ...s.end, curve: 'end', coefficient: '1' };
        draft.splice(draft.indexOf(p) + 1, 0, { id: crypto.randomUUID(), nodes: tail });
        addedId = tail[0].id;
      } else {
        const [numerator, denominator = '1'] = add(beat(s.start.beat), beat(s.end.beat)).split('/');
        const midpoint = fraction(BigInt(numerator), BigInt(denominator) * 2n);
        const at = beat(
          insertBeats[id]?.trim() ||
            (action === 'append' ? add(beat(p.nodes.at(-1)!.beat), '1') : midpoint),
        );
        const angleText = insertAngles[id];
        const angle = angleText?.trim()
          ? Number(angleText)
          : action === 'append'
            ? p.nodes.at(-1)!.angle
            : compare(s.start.beat, s.end.beat) === 0
              ? NaN
              : lineAngle(
                  s.start,
                  s.end,
                  numeric(sub(at, s.start.beat)) / numeric(sub(s.end.beat, s.start.beat)),
                );
        if (!Number.isFinite(angle)) throw new Error();
        const node: LineNode = { ...s.start, id: crypto.randomUUID(), beat: at, angle };
        if (action === 'append') {
          const end = p.nodes.at(-1)!;
          if (compare(at, end.beat) < 0) throw new Error();
          end.curve = newCurve;
          end.coefficient = newCoefficient;
          p.nodes.push({ ...node, curve: 'end', coefficient: '1' });
          addedId = end.id;
        } else {
          if (compare(at, s.start.beat) < 0 || compare(at, s.end.beat) > 0) throw new Error();
          p.nodes.splice(s.index + 1, 0, node);
          addedId = node.id;
        }
      }
      // Validation also catches coincident same-beat endpoints before changing the draft.
      validateDraft(draft);
      setExtraIds([...extraIds, addedId]);
      setPaths(draft);
      setError(false);
    } catch {
      setError(true);
    }
  }
  return visible.length ? (
    <section className="line-properties">
      <h3>Line · {visible.length}</h3>
      {mode === 'edit' && (
        <>
          <p className="muted">{t('lineSharedHint')}</p>
          <div className="button-row">
            <label>
              {t('lineBatchFunction')}
              <select
                value={curveSet.size === 1 ? selected[0].start.curve : ''}
                disabled={!selected.length}
                onChange={(e) => batch(e.target.value as Curve)}
              >
                <option value="" disabled>
                  {t('mixed')}
                </option>
                {curves.map((c) => (
                  <option key={c} value={c}>
                    {t(c)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t('lineBatchCoefficient')}
              <select
                value={coefficientSet.size === 1 ? selected[0].start.coefficient : ''}
                disabled={!selected.length}
                onChange={(e) => batch(undefined, e.target.value as Coefficient)}
              >
                <option value="" disabled>
                  {t('mixed')}
                </option>
                {coefficients.map((c) => (
                  <option
                    key={c}
                    disabled={selected.some((s) => !validCombination(s.start.curve, c))}
                  >
                    {c}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <p className="muted tiny">{t('lineBatchHint')}</p>
        </>
      )}
      {visible.map((s) => (
        <div className="line-row" key={s.id}>
          <label className="check">
            <input
              type="checkbox"
              checked={checked.includes(s.id)}
              onChange={(e) =>
                setChecked(
                  e.target.checked ? [...checked, s.id] : checked.filter((id) => id !== s.id),
                )
              }
            />
            Line {paths.indexOf(s.path) + 1} · {s.index} · {s.start.beat} → {s.end.beat}
          </label>
          <LineThumbnail start={s.start} end={s.end} />
          {mode === 'edit' ? (
            <>
              <CurvePicker
                curve={s.start.curve as Curve}
                coefficient={s.start.coefficient}
                t={t}
                change={(curve, coefficient) => updateNode(s.id, { curve, coefficient })}
              />
              {s.start.beat === s.end.beat && <p className="muted">{t('lineSameBeatHint')}</p>}
              <div className="line-endpoints">
                {[s.start, s.end].map((n, i) => (
                  <div key={n.id}>
                    <label>
                      {t(i ? 'lineEnd' : 'lineStart')} · {t('beat')}
                      <input
                        value={n.beat}
                        onChange={(e) => updateNode(n.id, { beat: e.target.value })}
                      />
                    </label>
                    <label>
                      {t('angle')}
                      <input
                        type="number"
                        value={Number.isFinite(n.angle) ? n.angle : ''}
                        onChange={(e) =>
                          updateNode(n.id, {
                            angle: e.target.value === '' ? NaN : Number(e.target.value),
                          })
                        }
                      />
                    </label>
                  </div>
                ))}
              </div>
              <label>
                {t('lineRole')}
                <select
                  value={
                    main.L === s.path.id
                      ? 'L'
                      : main.R === s.path.id
                        ? 'R'
                        : auxiliary.includes(s.path.id)
                          ? 'aux'
                          : ''
                  }
                  onChange={(e) => {
                    const next = { ...main };
                    for (const side of ['L', 'R'] as const)
                      if (next[side] === s.path.id) delete next[side];
                    if (e.target.value === 'L' || e.target.value === 'R')
                      next[e.target.value] = s.path.id;
                    setMain(next);
                    setAuxiliary([
                      ...auxiliary.filter((id) => id !== s.path.id),
                      ...(e.target.value === 'aux' ? [s.path.id] : []),
                    ]);
                  }}
                >
                  <option value="">{t('lineAuto')}</option>
                  <option value="L">{t('lineMainLeft')}</option>
                  <option value="R">{t('lineMainRight')}</option>
                  <option value="aux">{t('lineAuxiliary')}</option>
                </select>
              </label>
              <details>
                <summary>{t('lineStructure')}</summary>
                <p className="muted tiny">{t('lineStructureHint')}</p>
                <label>
                  {t('beat')}
                  <input
                    value={insertBeats[s.id] ?? ''}
                    onChange={(e) => setInsertBeats({ ...insertBeats, [s.id]: e.target.value })}
                  />
                </label>
                <label>
                  {t('angle')}
                  <input
                    type="number"
                    placeholder={t('lineAutoAngle')}
                    value={insertAngles[s.id] ?? ''}
                    onChange={(e) => setInsertAngles({ ...insertAngles, [s.id]: e.target.value })}
                  />
                </label>
                <div className="button-row">
                  <button onClick={() => operation(s.id, 'insert')}>{t('lineInsert')}</button>
                  <button onClick={() => operation(s.id, 'append')}>{t('lineAppend')}</button>
                  <button
                    disabled={s.index === s.path.nodes.length - 2}
                    onClick={() => operation(s.id, 'split')}
                  >
                    {t('lineSplit')}
                  </button>
                </div>
              </details>
            </>
          ) : (
            <span>
              {t(s.start.curve as Curve)} · {s.start.coefficient}
            </span>
          )}
        </div>
      ))}
      {error && <p role="alert">{t('invalid')}</p>}
    </section>
  ) : null;
}
