import { useEffect, useRef, useState, type ReactNode } from 'react';
import { noteAsset, simultaneousSpriteBeats } from '../core/assets';
import type { Note } from '../core/chart';
import type { Editor } from '../core/editor';
import type { Translate } from '../i18n';
import { validateLines } from '../core/lines';
import { LineRows } from './LineControls';
export function Dialog({
  title,
  close,
  confirm,
  children,
}: {
  title: string;
  close: () => void;
  confirm?: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      ref={ref}
      onKeyDownCapture={(e) => {
        if (e.nativeEvent.isComposing || e.keyCode === 229) return;
        if (e.key === 'Escape' || (e.key === 'Enter' && confirm)) {
          e.preventDefault();
          e.stopPropagation();
          if (!e.repeat) {
            if (e.key === 'Escape') close();
            else confirm?.();
          }
        }
      }}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <div className="dialog-title">
        <h2>{title}</h2>
        <button onClick={close} aria-label={title}>
          ×
        </button>
      </div>
      {children}
    </dialog>
  );
}
export function NoteDialog({
  editor,
  ids,
  mode,
  t,
  close,
}: {
  editor: Editor;
  ids: string[];
  mode: 'edit' | 'delete' | 'select';
  t: Translate;
  close: () => void;
}) {
  const [rows, setRows] = useState(() =>
      structuredClone(
        editor.chart.notes.filter((n) => ids.includes(n.id)).sort((a, b) => a.order - b.order),
      ),
    ),
    [checked, setChecked] = useState(ids),
    [error, setError] = useState(false);
  const [lines, setLines] = useState(() => structuredClone(editor.chart.lines));
  const [main, setMain] = useState(() => ({ ...editor.mainLines }));
  const [auxiliary, setAuxiliary] = useState(() => [...editor.auxiliaryLines]);
  function update(id: string, values: Partial<Note>) {
    setRows(rows.map((n) => (n.id === id ? ({ ...n, ...values } as Note) : n)));
  }
  function apply() {
    if (rows.some((n) => n.kind !== 'rotate' && !Number.isFinite(n.angle))) {
      setError(true);
      return;
    }
    if (mode === 'select') {
      editor.select(checked);
      close();
      return;
    }
    if (mode === 'delete') editor.delete(checked);
    else {
      let validated;
      try {
        validated = validateLines(lines, new Set(editor.chart.notes.map((n) => n.id)));
      } catch {
        setError(true);
        return;
      }
      editor.commit({
        ...editor.chart,
        lines: validated,
        notes: editor.chart.notes.map((n) => rows.find((row) => row.id === n.id) ?? n),
      });
      editor.mainLines = main;
      editor.auxiliaryLines = auxiliary.filter((id) => validated.some((p) => p.id === id));
      editor.emit();
    }
    close();
  }
  const edited = new Map(rows.map((n) => [n.id, n]));
  const pairedBeats = simultaneousSpriteBeats(editor.chart.notes.map((n) => edited.get(n.id) ?? n));
  return (
    <Dialog
      title={t(mode === 'edit' ? 'properties' : mode === 'select' ? 'linePick' : 'deletePicker')}
      close={close}
      confirm={mode === 'edit' ? apply : undefined}
    >
      <p className="muted">{t(mode === 'delete' ? 'deleteHint' : 'selectionHint')}</p>
      <div className="note-rows">
        {rows.map((n) => (
          <div className="note-row" key={n.id}>
            {mode === 'delete' && (
              <input
                type="checkbox"
                aria-label={`${t('delete')} ${t(n.kind)} ${n.beat}`}
                checked={checked.includes(n.id)}
                onChange={(e) =>
                  setChecked(
                    e.target.checked ? [...checked, n.id] : checked.filter((id) => id !== n.id),
                  )
                }
              />
            )}
            <img
              className="note-icon"
              src={noteAsset(n, pairedBeats.has(n.beat))}
              alt={t(n.kind)}
              style={{ transform: `rotate(${n.kind === 'rotate' ? 90 : -n.angle}deg)` }}
            />
            <div className="note-identity">
              <strong>{t(n.kind)}</strong>
              <small>
                {t('beat')} {n.beat}
              </small>
            </div>
            {n.kind !== 'rotate' && (
              <label>
                {t('angle')}
                <input
                  type="number"
                  aria-label={`${t('angle')} ${n.id}`}
                  value={Number.isFinite(n.angle) ? n.angle : ''}
                  disabled={mode === 'delete'}
                  onChange={(e) =>
                    update(n.id, { angle: e.target.value === '' ? NaN : Number(e.target.value) })
                  }
                />
              </label>
            )}
            {n.kind === 'slide' && (
              <label>
                {t('subtype')}
                <select
                  value={n.size}
                  disabled={mode === 'delete'}
                  onChange={(e) => update(n.id, { size: e.target.value as 'small' | 'large' })}
                >
                  <option value="small">{t('small')}</option>
                  <option value="large">{t('large')}</option>
                </select>
              </label>
            )}
            {n.kind === 'rotate' && (
              <label>
                {t('subtype')}
                <select
                  value={n.direction}
                  disabled={mode === 'delete'}
                  onChange={(e) => update(n.id, { direction: e.target.value as 'cw' | 'ccw' })}
                >
                  <option value="cw">{t('cw')}</option>
                  <option value="ccw">{t('ccw')}</option>
                </select>
              </label>
            )}
          </div>
        ))}
      </div>
      <LineRows
        paths={lines}
        setPaths={setLines}
        ids={ids}
        checked={checked}
        setChecked={setChecked}
        mode={mode}
        main={main}
        setMain={setMain}
        auxiliary={auxiliary}
        setAuxiliary={setAuxiliary}
        newCurve={editor.lineCurve}
        newCoefficient={editor.lineCoefficient}
        t={t}
      />
      {error && <p role="alert">{t('invalid')}</p>}
      <div className="dialog-actions">
        <button onClick={close}>{t('cancel')}</button>
        <button className={mode === 'delete' ? 'danger' : 'primary'} onClick={apply}>
          {t(mode === 'delete' ? 'delete' : mode === 'select' ? 'select' : 'save')}
        </button>
      </div>
    </Dialog>
  );
}
