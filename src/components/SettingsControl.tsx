import { useEffect, useRef, useState } from 'react';
import { parseSettingValue } from '../core/preferences';
import type { Translate } from '../i18n';
export function SettingsControl({
  name,
  value,
  max,
  integer = false,
  onChange,
  t,
}: {
  name: 'speed' | 'distance' | 'size';
  value: number;
  max: number;
  integer?: boolean;
  onChange: (value: number) => void;
  t: Translate;
}) {
  const [editing, setEditing] = useState(false),
    [draft, setDraft] = useState('');
  const input = useRef<HTMLInputElement>(null),
    finished = useRef(false);
  useEffect(() => {
    if (editing) {
      input.current?.focus();
      input.current?.select();
    }
  }, [editing]);
  function finish(cancel = false) {
    if (finished.current) return;
    finished.current = true;
    if (!cancel) {
      const parsed = parseSettingValue(draft, 1, max, integer);
      if (parsed !== null) onChange(parsed);
    }
    setEditing(false);
  }
  return (
    <div className="setting-control">
      <div className="setting-heading">
        <label htmlFor={`setting-${name}`}>{t(name)}</label>
        {editing ? (
          <input
            ref={input}
            className="setting-value-input"
            aria-label={t(name) + ' — ' + t('manualValue')}
            value={draft}
            inputMode={integer ? 'numeric' : 'decimal'}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={() => finish()}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === 'Escape') {
                e.preventDefault();
                finish(e.key === 'Escape');
              }
            }}
          />
        ) : (
          <button
            type="button"
            className="setting-value"
            title={t('editValueHint')}
            aria-label={t(name) + ' — ' + t('manualValue')}
            onDoubleClick={() => {
              finished.current = false;
              setDraft(String(value));
              setEditing(true);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                finished.current = false;
                setDraft(String(value));
                setEditing(true);
              }
            }}
          >
            {value}
          </button>
        )}
      </div>
      <input
        id={`setting-${name}`}
        aria-label={t(name)}
        type="range"
        min="1"
        max={max}
        step={integer ? 1 : 'any'}
        value={value}
        onChange={(e) =>
          onChange(integer ? +e.target.value : Number(Number(e.target.value).toFixed(2)))
        }
      />
    </div>
  );
}
