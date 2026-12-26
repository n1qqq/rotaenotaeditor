import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type RefObject,
} from 'react';
import { beat, numeric } from './core/beat';
import {
  ChartError,
  emptyChart,
  kinds,
  normalizeTempos,
  parseChart,
  serializeChart,
  validateProject,
  type Chart,
} from './core/chart';
import { noteAsset, noteColours } from './core/assets';
import { Editor, allIds } from './core/editor';
import { placement, segments } from './core/lines';
import { CurvePicker } from './components/LineControls';
import { readPreferences, type Preferences } from './core/preferences';
import { Timing, spawnTime } from './core/timing';
import { Transport, formatTime } from './core/transport';
import { translator, type Translate, type Message } from './i18n';
import { SettingsControl } from './components/SettingsControl';
import { BpmChain } from './components/BpmChain';
import { ControlsPage } from './components/ControlsPage';
import { Device } from './components/Device';
import { Minimap, Timeline, type Hover, type Tool } from './components/Timeline';
import { Dialog, NoteDialog } from './components/Dialog';

const storageKey = 'rotaenota.project';
const routes = [
  'general',
  'timing',
  'mapping',
  'tools',
  'controls',
  'simulation',
  'settings',
] as const;
type Route = (typeof routes)[number];
function initial() {
  try {
    const raw = localStorage.getItem(storageKey);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (![1, 2].includes(parsed.version)) throw new Error('version');
      return {
        editor: new Editor(validateProject(parsed.chart, parsed.version)),
        notice: 'restored' as Message,
      };
    }
  } catch {
    return { editor: new Editor(), notice: 'restoreError' as Message };
  }
  return { editor: new Editor(), notice: null };
}
function download(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type })),
    link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function normalizedWheel(e: WheelEvent) {
  return e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? window.innerHeight : 1);
}
function useWheel(
  ref: RefObject<HTMLElement | null>,
  transport: Transport,
  scale: number,
  editor: Editor,
) {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const handler = (e: WheelEvent) => {
      e.preventDefault();
      if (editor.gestureActive) return;
      editor.flush();
      transport.wheel(normalizedWheel(e), scale);
    };
    el.addEventListener('wheel', handler, { passive: false });
    return () => el.removeEventListener('wheel', handler);
  }, [transport, scale, editor, ref]);
}
export default function App() {
  const [boot] = useState(initial),
    editor = boot.editor,
    [transport] = useState(() => new Transport());
  useSyncExternalStore(editor.subscribe, editor.getVersion);
  const [prefs, setPrefs] = useState(readPreferences),
    [route, setRoute] = useState<Route>(() =>
      routes.includes(location.hash.slice(1) as Route)
        ? (location.hash.slice(1) as Route)
        : boot.notice === 'restored'
          ? 'mapping'
          : 'general',
    );
  const [tool, setTool] = useState<Tool>(1),
    [division, setDivision] = useState(4),
    [zoom, setZoom] = useState(84),
    [span, setSpan] = useState(64),
    [open, setOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(
      boot.notice ? translator(prefs.language)(boot.notice) : null,
    ),
    [modal, setModal] = useState<{ mode: 'edit' | 'delete' | 'select'; ids: string[] } | null>(
      null,
    ),
    [confirmNew, setConfirmNew] = useState(false),
    [background, setBackground] = useState<string>(),
    [audioName, setAudioName] = useState('');
  const [audioRevision, setAudioRevision] = useState(0);
  const [cursor, setCursor] = useState({ time: '00:00.000', beat: '0/1' });
  const hover = useRef<Hover | null>(null),
    t = translator(prefs.language),
    chart = editor.chart;
  const held = useRef(new Set<'L' | 'R'>());
  const clock = useMemo(() => new Timing(chart.tempos), [chart.tempos]);
  const notify = (key: Message) => setNotice(t(key));
  const fail = () => {
    notify('occupied');
    void transport.beep();
  };
  const pref = <K extends keyof Preferences>(key: K, value: Preferences[K]) =>
    setPrefs((previous) => ({ ...previous, [key]: value }));
  function go(next: Route) {
    if (editor.gestureActive) editor.rollback();
    else editor.flush();
    hover.current = null;
    setRoute(next);
    location.hash = next;
  }
  function chooseTool(next: Tool) {
    editor.flush();
    setTool(next);
  }
  function openNotes(mode: 'edit' | 'delete' | 'select', ids: string[]) {
    editor.flush();
    held.current.clear();
    editor.heldSide = null;
    if (ids.length) setModal({ mode, ids });
  }
  useEffect(() => {
    editor.onCommit = (c) => {
      try {
        localStorage.setItem(storageKey, JSON.stringify({ version: 2, chart: c }));
      } catch {
        setNotice(translator(prefs.language)('storageError'));
      }
    };
    return () => {
      editor.onCommit = null;
    };
  }, [editor, prefs.language]);
  useEffect(() => {
    try {
      localStorage.setItem('rotaenota.preferences', JSON.stringify(prefs));
    } catch {
      notify('storageError');
    }
    document.documentElement.lang = prefs.language;
    transport.reverseScroll = prefs.reverseScroll;
    transport.configure(prefs.rate, prefs.volume, prefs.audioOffset);
  }, [prefs]);
  useEffect(() => {
    const end = Math.max(
      0,
      ...chart.notes.map((n) => clock.seconds(numeric(n.beat)) + prefs.judgementOffset / 1000),
      ...chart.lines.map((p) => clock.seconds(numeric(p.nodes.at(-1)!.beat))),
    );
    const duration = Math.max(
      10,
      end + 3,
      (transport.buffer?.duration ?? 0) + prefs.audioOffset / 1000,
    );
    const min = Math.min(
      -0.01,
      ...chart.notes.map((n) => spawnTime(numeric(n.beat), clock, prefs.speed, prefs.distance)),
      ...chart.lines.map((p) =>
        spawnTime(numeric(p.nodes[0].beat), clock, prefs.speed, prefs.distance),
      ),
      ...chart.notes.map((n) => clock.seconds(numeric(n.beat)) + prefs.judgementOffset / 1000),
      prefs.audioOffset / 1000,
    );
    transport.setRange(min, duration);
  }, [chart, clock, prefs, audioRevision]);
  useEffect(() => {
    const onHash = () => {
      const next = location.hash.slice(1) as Route;
      if (routes.includes(next)) {
        if (editor.gestureActive) editor.rollback();
        else editor.flush();
        setRoute(next);
      }
    };
    window.addEventListener('hashchange', onHash);
    const save = () => {
      if (editor.gestureActive) editor.rollback();
      else editor.flush();
    };
    window.addEventListener('pagehide', save);
    return () => {
      window.removeEventListener('hashchange', onHash);
      window.removeEventListener('pagehide', save);
    };
  }, [editor]);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 7000);
    return () => clearTimeout(timer);
  }, [notice]);
  useEffect(
    () => () => {
      if (background) URL.revokeObjectURL(background);
    },
    [background],
  );
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (
        e.isComposing ||
        modal ||
        confirmNew ||
        (e.target instanceof HTMLElement &&
          e.target.closest('input,textarea,select,[contenteditable=true]'))
      )
        return;
      const ctrl = e.ctrlKey || e.metaKey,
        k = e.key.toLowerCase();
      if (route === 'mapping' && !ctrl && !e.altKey && (k === 'l' || k === 'r')) {
        e.preventDefault();
        if (!e.repeat) {
          const side = k.toUpperCase() as 'L' | 'R';
          held.current.delete(side);
          held.current.add(side);
          editor.side = side;
          editor.heldSide = side;
          editor.emit();
        }
        return;
      }
      if (editor.gestureActive) return;
      if (e.code === 'Space') {
        e.preventDefault();
        if (!e.repeat) {
          editor.flush();
          transport.toggle();
        }
        return;
      }
      if (ctrl && ['z', 'y', 'c', 'v', 'a'].includes(k)) {
        e.preventDefault();
        if (k === 'z') {
          e.shiftKey ? editor.redo() : editor.undo();
        }
        if (k === 'y') editor.redo();
        if (k === 'c') editor.copy();
        if (
          k === 'v' &&
          route === 'mapping' &&
          hover.current &&
          !editor.paste(hover.current.beat, prefs.merge)
        )
          fail();
        if (k === 'a' && route === 'mapping') editor.select(allIds(editor.chart));
        return;
      }
      if (
        route === 'mapping' &&
        e.key === 'Delete' &&
        !ctrl &&
        !e.altKey &&
        !e.shiftKey &&
        editor.selected.length
      ) {
        e.preventDefault();
        if (!e.repeat) editor.delete([...editor.selected]);
        return;
      }
      if (
        route === 'mapping' &&
        !ctrl &&
        !e.altKey &&
        ['0', '1', '2', '3', '4', '5', '6', '7'].includes(k)
      ) {
        e.preventDefault();
        chooseTool(Number(k) as Tool);
      }
    };
    const release = (e: KeyboardEvent) => {
      const side = e.key.toUpperCase() as 'L' | 'R';
      if (held.current.delete(side)) {
        editor.heldSide = [...held.current].at(-1) ?? null;
        editor.emit();
      }
    };
    const clear = () => {
      held.current.clear();
      editor.heldSide = null;
      editor.emit();
    };
    window.addEventListener('keydown', key);
    window.addEventListener('keyup', release);
    window.addEventListener('blur', clear);
    return () => {
      window.removeEventListener('keydown', key);
      window.removeEventListener('keyup', release);
      window.removeEventListener('blur', clear);
      held.current.clear();
      editor.heldSide = null;
    };
  }, [route, prefs.merge, prefs.language, modal, confirmNew]);
  async function importFile(file: File) {
    try {
      const text = await file.text();
      const parsed =
        file.name.toLowerCase().endsWith('.json') || text.trimStart().startsWith('{')
          ? JSON.parse(text)
          : null;
      if (parsed && ![1, 2].includes(parsed.version)) throw new Error('version');
      const result = parsed ? validateProject(parsed.chart, parsed.version) : parseChart(text);
      transport.pause();
      editor.replace(result);
      transport.seek(0);
      notify('imported');
    } catch (error) {
      setNotice(
        `${t('importError')}${error instanceof ChartError ? ` · ${t('importLine')} ${error.line}` : ''}. ${t('invalid')}`,
      );
    }
  }
  async function loadAudio(file: File) {
    try {
      await transport.load(file);
      setAudioName(file.name);
      setAudioRevision((value) => value + 1);
      notify('audioLoaded');
    } catch {
      notify('audioError');
    }
  }
  function exportFile(project: boolean) {
    editor.flush();
    const name = chart.title.trim() || 'chart';
    try {
      download(
        name + (project ? '.rota.json' : '.txt'),
        project
          ? JSON.stringify({ version: 2, chart: editor.chart }, null, 2)
          : serializeChart(editor.chart),
        project ? 'application/json' : 'text/plain',
      );
    } catch {
      notify('lineExportError');
    }
  }
  return (
    <div
      className="app"
      onContextMenuCapture={(e) => {
        if (route === 'mapping') e.preventDefault();
      }}
      onPointerDownCapture={(e) => {
        if (route === 'mapping' && e.button === 2) e.preventDefault();
      }}
    >
      <header className="app-header">
        <a className="brand" href="#mapping" aria-label="Rotaenota Editor">
          <span className="brand-mark">◒</span>
          <span>
            Rotaenota<small>EDITOR</small>
          </span>
        </a>
        <nav>
          {routes.map((r) => (
            <button key={r} className={route === r ? 'active' : ''} onClick={() => go(r)}>
              {t(r)}
            </button>
          ))}
        </nav>
        <div className="header-actions">
          <button
            aria-label={t('undo')}
            title={`${t('undo')} · Ctrl+Z`}
            disabled={!editor.undoStack.length && editor.stageId === undefined}
            onClick={() => editor.undo()}
          >
            ↶
          </button>
          <button
            aria-label={t('redo')}
            title={`${t('redo')} · Ctrl+Y`}
            disabled={!editor.redoStack.length}
            onClick={() => editor.redo()}
          >
            ↷
          </button>
          <button
            title={t('exportProject')}
            aria-label={t('exportProject')}
            onClick={() => exportFile(true)}
          >
            <svg
              width="22"
              height="22"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5" />
            </svg>
          </button>
        </div>
      </header>
      <main>
        {route === 'mapping' && (
          <div className="mapping-layout">
            <Preview
              cursor={cursor}
              editor={editor}
              transport={transport}
              prefs={prefs}
              background={background}
              t={t}
              placementBeat={hover.current?.beat ?? '0'}
            />
            <div className="editing-space">
              <Timeline
                editor={editor}
                transport={transport}
                tool={tool}
                setTool={setTool}
                division={division}
                autoSnap={prefs.autoSnap}
                zoom={zoom}
                merge={prefs.merge}
                hover={hover}
                cursor={(time, beat) =>
                  setCursor((previous) =>
                    previous.time === time && previous.beat === beat ? previous : { time, beat },
                  )
                }
                edit={(ids) => openNotes('edit', ids)}
                remove={(ids) => openNotes('delete', ids)}
                pick={(ids) => openNotes('select', ids)}
                fail={fail}
                t={t}
              />
              <Minimap editor={editor} transport={transport} span={span} t={t} />
              <aside
                className={'toolbar ' + (open ? 'is-open' : '')}
                onPointerLeave={() => {
                  if (prefs.autoReveal) setOpen(false);
                }}
              >
                <button
                  className="toolbar-toggle"
                  aria-label={t('toolbar')}
                  aria-expanded={open}
                  onPointerEnter={() => {
                    if (prefs.autoReveal) setOpen(true);
                  }}
                  onClick={() => {
                    if (!prefs.autoReveal) setOpen(!open);
                  }}
                >
                  ☰
                </button>
                {open && (
                  <div className="toolbar-content">
                    <h2>{t('toolbar')}</h2>
                    <div className="tool-list">
                      {([1, 2, 3, 4, 5, 6, 7, 0] as Tool[]).map((value) => (
                        <button
                          key={value}
                          className={tool === value ? 'chosen' : ''}
                          onClick={() => chooseTool(value)}
                          aria-pressed={tool === value}
                        >
                          <kbd>{value}</kbd>
                          {value >= 3 ? (
                            <img src={noteAsset({ kind: kinds[value - 3] })} alt="" />
                          ) : (
                            <span className="tool-symbol">
                              {value === 0 ? '×' : value === 2 ? '∿' : '↖'}
                            </span>
                          )}
                          <span style={{ color: value >= 3 ? noteColours[value - 3] : undefined }}>
                            {value === 2
                              ? 'Line'
                              : t(value === 0 ? 'delete' : value === 1 ? 'none' : kinds[value - 3])}
                          </span>
                        </button>
                      ))}
                    </div>
                    <div className="placement-controls">
                      <span>{t('placementSide')}</span>
                      <div className="button-row">
                        {(['L', 'R'] as const).map((side) => (
                          <button
                            key={side}
                            aria-pressed={editor.side === side}
                            onClick={() => {
                              editor.side = side;
                              editor.emit();
                            }}
                          >
                            {side}
                          </button>
                        ))}
                      </div>
                      <PlacementStatus editor={editor} at={hover.current?.beat ?? '0'} t={t} />
                    </div>
                    {tool === 2 && (
                      <>
                        <CurvePicker
                          curve={editor.lineCurve}
                          coefficient={editor.lineCoefficient}
                          change={(curve, coefficient) => {
                            editor.lineCurve = curve;
                            editor.lineCoefficient = coefficient;
                            editor.emit();
                          }}
                          t={t}
                        />
                        <label>
                          {t('lineCount')}
                          <input
                            type="number"
                            min="1"
                            max="64"
                            value={editor.lineCount}
                            onChange={(e) => {
                              editor.lineCount = Math.max(
                                1,
                                Math.min(64, Math.floor(Number(e.target.value) || 1)),
                              );
                              editor.emit();
                            }}
                          />
                        </label>
                      </>
                    )}
                    <label>
                      {t('grid')}
                      <select value={division} onChange={(e) => setDivision(+e.target.value)}>
                        {[1, 2, 3, 4, 6, 8, 12, 16, 18, 24, 32, 48].map((n) => (
                          <option key={n} value={n}>
                            1 / {n}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="check" title={t('autoSnapHint')}>
                      <input
                        type="checkbox"
                        checked={prefs.autoSnap}
                        onChange={(e) => pref('autoSnap', e.target.checked)}
                      />
                      {t('autoSnap')}
                    </label>
                    <label>
                      {t('zoom')}
                      <input
                        type="range"
                        min="36"
                        max="200"
                        step="4"
                        value={zoom}
                        onChange={(e) => setZoom(+e.target.value)}
                      />
                    </label>
                    <label>
                      {t('navZoom')}
                      <select value={span} onChange={(e) => setSpan(+e.target.value)}>
                        {[16, 32, 64, 128, 256].map((n) => (
                          <option key={n}>{n}</option>
                        ))}
                      </select>
                    </label>
                    <label className="check auto-reveal">
                      <input
                        type="checkbox"
                        checked={prefs.autoReveal}
                        onChange={(e) => pref('autoReveal', e.target.checked)}
                      />
                      {t('autoReveal')}
                    </label>
                  </div>
                )}
              </aside>
            </div>
          </div>
        )}
        {route === 'simulation' && (
          <div className="simulation-page">
            <Device
              chart={chart}
              transport={transport}
              prefs={prefs}
              background={background}
              simulation
              t={t}
            />
            <div className="simulation-controls">
              <span>{t('simulationHint')}</span>
              <button
                onClick={() => {
                  transport.seek(Math.min(0, transport.min));
                  void transport.play();
                }}
              >
                {t('restart')}
              </button>
            </div>
          </div>
        )}
        {route === 'general' && (
          <div className="page general-page">
            <div className="page-heading">
              <div>
                <span className="eyebrow">ROTAENOTA</span>
                <h1>{t('project')}</h1>
              </div>
              <span className="badge">{t('projectOnly')}</span>
            </div>
            <div className="two-columns">
              <section className="card">
                <h2>{t('general')}</h2>
                {(['title', 'author', 'difficulty'] as const).map((key) => (
                  <label key={key}>
                    {t(key)}
                    <input
                      key={chart[key]}
                      defaultValue={chart[key]}
                      onBlur={(e) => {
                        if (e.target.value !== chart[key])
                          editor.commit({ ...editor.chart, [key]: e.target.value });
                      }}
                    />
                  </label>
                ))}
                <p className="muted">{t('generalHint')}</p>
                <div className="button-row">
                  <FileButton
                    label={t('loadChart')}
                    accept=".txt,.text,.json"
                    onFile={importFile}
                  />
                  <button onClick={() => exportFile(false)}>{t('exportChart')}</button>
                  <button
                    className="primary"
                    title={t('exportProjectHint')}
                    onClick={() => exportFile(true)}
                  >
                    {t('exportProject')}
                  </button>
                </div>
                <p className="muted tiny">{t('exportHint')}</p>
                <button className="text-danger" onClick={() => setConfirmNew(true)}>
                  {t('newChart')}
                </button>
              </section>
              <section className="card">
                <h2>{t('audio')}</h2>
                <div className="file-status">
                  <span>♫</span>
                  <strong>{audioName || t('noAudio')}</strong>
                </div>
                <FileButton label={t('loadAudio')} accept="audio/*" onFile={loadAudio} />
                <hr />
                <h2>{t('background')}</h2>
                <div className="button-row">
                  <FileButton
                    label={t('loadBackground')}
                    accept="image/*"
                    onFile={async (file) => {
                      const url = URL.createObjectURL(file),
                        img = new Image();
                      img.onload = () => setBackground(url);
                      img.onerror = () => {
                        URL.revokeObjectURL(url);
                        notify('backgroundError');
                      };
                      img.src = url;
                    }}
                  />
                  {background && (
                    <button onClick={() => setBackground(undefined)}>{t('clearBackground')}</button>
                  )}
                </div>
                <p className="muted">{t('backgroundHint')}</p>
                <div className="project-stats">
                  <strong>{chart.notes.length}</strong>
                  <span>{t('notes')}</span>
                </div>
                <BpmChain tempos={chart.tempos} />
                {chart.preserved.length > 0 && (
                  <p className="muted">
                    {t('preserved')}: {chart.preserved.length}
                  </p>
                )}
              </section>
            </div>
          </div>
        )}
        {route === 'timing' && (
          <TimingPage editor={editor} t={t} invalid={() => notify('invalid')} />
        )}
        {route === 'settings' && (
          <div className="page">
            <div className="page-heading">
              <h1>{t('settings')}</h1>
            </div>
            <div className="two-columns">
              <section className="card">
                <label>
                  {t('language')}
                  <select
                    aria-label={t('language')}
                    value={prefs.language}
                    onChange={(e) => pref('language', e.target.value as Preferences['language'])}
                  >
                    <option value="en">English</option>
                    <option value="zh-CN">中文</option>
                  </select>
                </label>
                <label>
                  {t('ratio')}
                  <select
                    value={prefs.ratio}
                    onChange={(e) => pref('ratio', e.target.value as Preferences['ratio'])}
                  >
                    {['20:9', '16:10', '4:3'].map((r) => (
                      <option key={r}>{r}</option>
                    ))}
                  </select>
                </label>
                {(['audioOffset', 'judgementOffset'] as const).map((key) => (
                  <label key={key} title={t(key === 'audioOffset' ? 'audioDelay' : 'visualDelay')}>
                    {t(key === 'audioOffset' ? 'audioOffset' : 'judgeOffset')}
                    <input
                      type="number"
                      min={-2000}
                      max={2000}
                      value={prefs[key]}
                      onChange={(e) =>
                        pref(key, Math.max(-2000, Math.min(2000, Number(e.target.value))))
                      }
                    />
                  </label>
                ))}
                <p className="muted">{t('offsetHint')}</p>
              </section>
              <section className="card">
                {(['speed', 'distance', 'size'] as const).map((key) => (
                  <SettingsControl
                    key={key}
                    name={key}
                    value={prefs[key]}
                    max={key === 'speed' ? 8 : 10}
                    integer={key === 'size'}
                    onChange={(value) => pref(key, value)}
                    t={t}
                  />
                ))}
                <p className="muted">{t('renderHint')}</p>
                <hr />
                <label className="check">
                  <input
                    type="checkbox"
                    checked={prefs.merge}
                    onChange={(e) => pref('merge', e.target.checked)}
                  />
                  {t('merge')}
                </label>
                <p className="muted">{t('mergeHint')}</p>
                <label className="check" title={t('reverseScrollHint')}>
                  <input
                    type="checkbox"
                    checked={prefs.reverseScroll}
                    onChange={(e) => pref('reverseScroll', e.target.checked)}
                  />
                  {t('reverseScroll')}
                </label>
              </section>
            </div>
          </div>
        )}
        {route === 'controls' && <ControlsPage language={prefs.language} t={t} />}
        {route === 'tools' && (
          <div className="page tools-page">
            <div className="page-heading">
              <h1>{t('tools')}</h1>
            </div>
            <div className="two-columns">
              <section className="card">
                <h2>
                  {t('selected')} · {editor.selected.length}
                </h2>
                <div className="button-row">
                  <button onClick={() => editor.select(allIds(chart))}>{t('selectAll')}</button>
                  <button disabled={!editor.selected.length} onClick={() => editor.copy()}>
                    {t('copy')}
                  </button>
                  <button
                    disabled={!editor.selected.length}
                    onClick={() => openNotes('edit', editor.selected)}
                  >
                    {t('properties')}
                  </button>
                  <button
                    disabled={!editor.selected.length}
                    onClick={() => openNotes('delete', editor.selected)}
                  >
                    {t('deleteSelection')}
                  </button>
                </div>
                <p className="muted">{t('emptySelection')}</p>
              </section>
              <section className="card">
                <h2>{t('help')}</h2>
                <div className="help-scroll" tabIndex={0} aria-label={t('help')}>
                  <p className="help-text">
                    <strong>{t('helpKeys')}：</strong>
                    <br />
                    {t('helpShortcuts')}
                  </p>
                  {(['Selection', 'Double', 'Paste', 'Wheel', 'Brush', 'Line'] as const).map(
                    (key) => (
                      <p key={key}>
                        <strong>{t(`help${key}`)}：</strong>
                        {t(`help${key}Body`)}
                      </p>
                    ),
                  )}
                </div>
              </section>
            </div>
          </div>
        )}
      </main>
      <Player
        transport={transport}
        editor={editor}
        prefs={prefs}
        pref={pref}
        t={t}
        title={chart.title || t('untitled')}
      />
      {notice && (
        <div className="toast" role="status">
          <span>{notice}</span>
          <button aria-label={t('close')} onClick={() => setNotice(null)}>
            ×
          </button>
        </div>
      )}
      {modal && (
        <NoteDialog
          key={modal.ids.join() + modal.mode}
          editor={editor}
          ids={modal.ids}
          mode={modal.mode}
          t={t}
          close={() => setModal(null)}
        />
      )}
      {confirmNew && (
        <Dialog title={t('newChart')} close={() => setConfirmNew(false)}>
          <p>{t('newConfirm')}</p>
          <div className="dialog-actions">
            <button onClick={() => setConfirmNew(false)}>{t('cancel')}</button>
            <button
              className="danger"
              onClick={() => {
                transport.pause();
                editor.replace(emptyChart());
                go('general');
                transport.seek(0);
                setConfirmNew(false);
              }}
            >
              {t('confirm')}
            </button>
          </div>
        </Dialog>
      )}
    </div>
  );
}
function FileButton({
  label,
  accept,
  onFile,
}: {
  label: string;
  accept: string;
  onFile: (file: File) => void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <>
      <button onClick={() => ref.current?.click()}>{label}</button>
      <input
        className="hidden"
        ref={ref}
        type="file"
        accept={accept}
        aria-label={label}
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) onFile(file);
          e.target.value = '';
        }}
      />
    </>
  );
}
function PlacementStatus({ editor, at, t }: { editor: Editor; at: string; t: Translate }) {
  const value = placement(
    editor.chart.lines,
    at,
    editor.side,
    editor.mainLines,
    editor.auxiliaryLines,
  );
  const index = editor.chart.lines.findIndex((p) => p.id === value.path);
  return (
    <small className="placement-status">
      {editor.side} · {Number(value.angle.toFixed(2))}° ·{' '}
      {index >= 0 ? `Line ${index + 1}` : t(value.ambiguous ? 'lineAmbiguous' : 'lineFallback')}
    </small>
  );
}
function Preview({
  cursor,
  editor,
  transport,
  prefs,
  background,
  t,
  placementBeat,
}: {
  cursor: { time: string; beat: string };
  editor: Editor;
  transport: Transport;
  prefs: Preferences;
  background?: string;
  t: Translate;
  placementBeat: string;
}) {
  const ref = useRef<HTMLElement>(null);
  useWheel(ref, transport, 0.002, editor);
  return (
    <section
      ref={ref}
      className="preview-pane"
      onClick={() => {
        editor.flush();
        editor.select([]);
      }}
    >
      <div className="section-title">
        <span>{t('device')}</span>
        <span>{prefs.ratio}</span>
      </div>
      <div className="preview-center">
        <Device
          chart={editor.chart}
          transport={transport}
          prefs={prefs}
          background={background}
          t={t}
        />
      </div>
      <div className="preview-status">
        <div className="preview-counts">
          <span>
            {t('selected')}{' '}
            <strong data-testid="selected-count">
              {editor.chart.notes.filter((n) => editor.selected.includes(n.id)).length}
            </strong>{' '}
            {t('notes')} ·{' '}
            <strong data-testid="selected-line-count">
              {segments(editor.chart.lines).filter((s) => editor.selected.includes(s.id)).length}
            </strong>{' '}
            {t('lineSegments')}
          </span>
          <span>
            {editor.chart.notes.length} {t('notes')}
          </span>
        </div>
        <span className="spacer" />
        <div className="preview-readout">
          <PlacementStatus editor={editor} at={placementBeat} t={t} />
          <div className="cursor-position">
            <span data-testid="cursor-time">{cursor.time}</span>
            <span data-testid="cursor-beat">{cursor.beat}</span>
          </div>
        </div>
      </div>
    </section>
  );
}
function Player({
  transport,
  editor,
  prefs,
  pref,
  t,
  title,
}: {
  transport: Transport;
  editor: Editor;
  prefs: Preferences;
  pref: <K extends keyof Preferences>(key: K, value: Preferences[K]) => void;
  t: Translate;
  title: string;
}) {
  useSyncExternalStore(transport.subscribe, transport.getVersion);
  const ref = useRef<HTMLElement>(null);
  useWheel(ref, transport, 0.01, editor);
  const minimum = Math.floor(transport.min * 1000) / 1000;
  const seekProgress = Math.max(
    0,
    Math.min(
      100,
      ((transport.current() - minimum) / Math.max(0.001, transport.duration - minimum)) * 100,
    ),
  );
  return (
    <footer className="player" ref={ref} data-testid="player">
      <button
        className="play-button"
        aria-label={t(transport.playing ? 'pause' : 'play')}
        onClick={() => {
          editor.flush();
          transport.toggle();
        }}
      >
        {transport.playing ? 'Ⅱ' : '▶'}
      </button>
      <div className="player-info">
        <strong>{title}</strong>
        <span>
          {t(transport.playing ? 'playing' : 'paused')} · {prefs.rate * 100}%
        </span>
      </div>
      <time data-testid="current-time">{formatTime(transport.current())}</time>
      <input
        className="scrubber"
        aria-label={t('position')}
        type="range"
        style={{ '--seek-progress': `${seekProgress}%` } as CSSProperties}
        min={minimum}
        max={transport.duration}
        step="0.001"
        value={transport.current()}
        onPointerUp={(e) => e.currentTarget.blur()}
        onPointerCancel={(e) => e.currentTarget.blur()}
        onClick={(e) => e.currentTarget.blur()}
        onChange={(e) => {
          editor.flush();
          transport.seek(+e.target.value);
        }}
      />
      <time>{formatTime(transport.duration)}</time>
      <div className="rate-options" role="group" aria-label={t('rate')}>
        {[0.25, 0.5, 0.75, 1].map((n) => (
          <button
            type="button"
            key={n}
            aria-pressed={prefs.rate === n}
            onMouseDown={(e) => e.preventDefault()}
            onClick={(e) => {
              pref('rate', n);
              e.currentTarget.blur();
            }}
          >
            {n * 100}%
          </button>
        ))}
      </div>
      <label className="volume">
        ♪
        <input
          aria-label={t('volume')}
          type="range"
          min="0"
          max="1"
          step=".01"
          value={prefs.volume}
          onChange={(e) => pref('volume', +e.target.value)}
        />
      </label>
    </footer>
  );
}
function TimingPage({ editor, t, invalid }: { editor: Editor; t: Translate; invalid: () => void }) {
  const [applied, setApplied] = useState(false);
  const feedback = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (feedback.current) clearTimeout(feedback.current);
    },
    [],
  );
  const [rows, setRows] = useState(() =>
    editor.chart.tempos.map((n) => ({ beat: n.beat, bpm: String(n.bpm) })),
  );
  useEffect(
    () => setRows(editor.chart.tempos.map((n) => ({ beat: n.beat, bpm: String(n.bpm) }))),
    [editor.chart.tempos],
  );
  function apply() {
    try {
      const tempos = rows.map((n) => ({ beat: beat(n.beat), bpm: Number(n.bpm) }));
      if (
        tempos.some((n) => numeric(n.beat) < 0 || !Number.isFinite(n.bpm) || n.bpm <= 0) ||
        new Set(tempos.map((n) => n.beat)).size !== tempos.length
      )
        throw new Error();
      editor.commit({ ...editor.chart, tempos: normalizeTempos(tempos) });
      setApplied(true);
      if (feedback.current) clearTimeout(feedback.current);
      feedback.current = setTimeout(() => setApplied(false), 1000);
    } catch {
      setApplied(false);
      invalid();
    }
  }
  return (
    <div className="page narrow">
      <div className="page-heading">
        <h1>{t('timing')}</h1>
        <button className="primary" title={t('applyHint')} onClick={apply} aria-live="polite">
          {t(applied ? 'applied' : 'save')}
        </button>
      </div>
      <p className="muted">
        {t('tempoHint')} {t('fractionHint')}
      </p>
      <section className="card tempo-list">
        {rows.map((row, i) => (
          <div className="tempo-row" key={i}>
            <label>
              {t('beat')}
              <input
                value={row.beat}
                disabled={i === 0 && row.beat === '0'}
                onChange={(e) =>
                  setRows(rows.map((n, j) => (i === j ? { ...n, beat: e.target.value } : n)))
                }
              />
            </label>
            <label>
              {t('bpm')}
              <input
                type="number"
                min="0.001"
                value={row.bpm}
                onChange={(e) =>
                  setRows(rows.map((n, j) => (i === j ? { ...n, bpm: e.target.value } : n)))
                }
              />
            </label>
            <button
              disabled={row.beat === '0'}
              onClick={() => setRows(rows.filter((_, j) => j !== i))}
            >
              {t('delete')}
            </button>
          </div>
        ))}
        <button
          onClick={() =>
            setRows([
              ...rows,
              {
                beat: String(Math.max(...rows.map((n) => Number(n.beat) || 0)) + 4),
                bpm: rows.at(-1)?.bpm ?? '120',
              },
            ])
          }
        >
          {t('addTempo')}
        </button>
      </section>
    </div>
  );
}
