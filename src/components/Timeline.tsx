import { useEffect, useRef, type MutableRefObject } from 'react';
import {
  drawSymbol,
  mappingSymbolWidth,
  noteColours,
  simultaneousSpriteBeats,
} from '../core/assets';
import {
  dragDelta,
  fraction,
  gridFraction,
  numeric,
  snap,
  visibleDivision,
  type Beat,
} from '../core/beat';
import { groups, kinds, type Note } from '../core/chart';
import { Editor, relocateObjects, toggleSelection, type Snapshot } from '../core/editor';
import { makeLine, segments, type Side, type LineSegment } from '../core/lines';
import { drawLineThumbnail } from '../core/line-render';
import { Timing } from '../core/timing';
import { formatTime, Transport } from '../core/transport';
import type { Translate } from '../i18n';
export type Tool = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;
const laneTools: Tool[] = [2, 3, 4, 5, 6, 7];
export interface Hover {
  lane: number;
  beat: Beat;
}
interface Props {
  editor: Editor;
  transport: Transport;
  tool: Tool;
  setTool: (tool: Tool) => void;
  division: number;
  autoSnap: boolean;
  zoom: number;
  merge: boolean;
  hover: MutableRefObject<Hover | null>;
  cursor: (time: string, beat: string) => void;
  edit: (ids: string[]) => void;
  remove: (ids: string[]) => void;
  pick: (ids: string[]) => void;
  fail: () => void;
  t: Translate;
}
interface Point {
  x: number;
  y: number;
}
interface Gesture {
  start: Point;
  end: Point;
  button: number;
  ctrl: boolean;
  tool: Tool;
  base: Snapshot;
  hit: { id: string; beat: Beat }[];
  at: Beat;
  lane: number;
  drag: boolean;
  double: boolean;
  stage: number;
  origin: number;
  invalid: boolean;
  brushSide: Side | null;
  brush: boolean;
  stopped: boolean;
  painted: Map<Beat, Note>;
  lastGrid: number | null;
  zoom: number;
  division: number;
  height: number;
  width: number;
  brushPoint: Point;
  badge: boolean;
  firstClick: Snapshot | null;
}
interface Pending {
  time: number;
  point: Point;
  sourceTool: Tool;
  tool: Tool;
  stage: number;
  timer: ReturnType<typeof setTimeout>;
}
export function Timeline(props: Props) {
  const ref = useRef<HTMLCanvasElement>(null),
    latest = useRef(props);
  latest.current = props;
  useEffect(() => {
    const el = ref.current!,
      ctx = el.getContext('2d')!;
    let frame = 0,
      gesture: Gesture | null = null,
      pending: Pending | null = null,
      mouse: Point | null = null;
    let width = 0,
      height = 0;
    const geometry = () => {
      const rect = el.getBoundingClientRect();
      return { width: rect.width, height: rect.height, lane: (rect.width - 112) / 6 };
    };
    const point = (event: PointerEvent) => {
      const r = el.getBoundingClientRect();
      return { x: event.clientX - r.left, y: event.clientY - r.top };
    };
    const timing = () => new Timing(latest.current.editor.chart.tempos);
    const origin = () => timing().beat(latest.current.transport.current());
    const pos = (at: Beat, lane: number, base = origin()): Point => {
      const g = geometry();
      return {
        x: 60 + (lane + 0.5) * g.lane,
        y: g.height - 56 - (numeric(at) - base) * latest.current.zoom,
      };
    };
    const lineX = (s: LineSegment, paths = latest.current.editor.chart.lines) => {
      const index = paths.findIndex((p) => p.id === s.path.id);
      return 60 + geometry().lane * (0.2 + 0.6 * ((index % 7) / 6));
    };
    function target(p: Point) {
      const g = geometry(),
        lane = Math.floor((p.x - 60) / g.lane);
      if (lane < 0 || lane > 5 || p.y < 0 || p.y > g.height || g.lane <= 0) return null;
      const at = snap(
        Math.max(0, origin() + (g.height - 56 - p.y) / latest.current.zoom),
        latest.current.division,
      );
      if (lane === 0) {
        const all = segments(latest.current.editor.chart.lines);
        const starts = all
          .filter((s) => Math.abs(pos(s.start.beat, 0).y - p.y) < 14)
          .sort(
            (a, b) =>
              Math.abs(pos(a.start.beat, 0).y - p.y) - Math.abs(pos(b.start.beat, 0).y - p.y),
          );
        const stack = starts.filter((s) => s.start.beat === starts[0]?.start.beat);
        const band = all
          .filter(
            (s) =>
              p.y >= Math.min(pos(s.start.beat, 0).y, pos(s.end.beat, 0).y) - 6 &&
              p.y <= Math.max(pos(s.start.beat, 0).y, pos(s.end.beat, 0).y) + 6 &&
              Math.abs(p.x - lineX(s)) < 8,
          )
          .sort((a, b) => Math.abs(p.x - lineX(a)) - Math.abs(p.x - lineX(b)))[0];
        const hit = (stack.length ? stack : band ? [band] : []).map((s) => ({
          id: s.id,
          beat: s.start.beat,
        }));
        return {
          lane,
          at: stack[0]?.start.beat ?? at,
          hit,
          badge: stack.length > 1 && p.x > 60 + g.lane - 20,
        };
      }
      const hit =
        groups(latest.current.editor.chart.notes)
          .filter(
            (group) =>
              kinds.indexOf(group[0].kind) + 1 === lane &&
              (latest.current.tool === 0 || latest.current.tool === 1
                ? Math.abs(pos(group[0].beat, lane).y - p.y) < 14
                : group[0].beat === at),
          )
          .sort(
            (a, b) =>
              Math.abs(pos(a[0].beat, lane).y - p.y) - Math.abs(pos(b[0].beat, lane).y - p.y),
          )[0] || [];
      return { lane, at: hit[0]?.beat ?? at, hit, badge: false };
    }
    function reportCursor(tg: ReturnType<typeof target>) {
      if (tg)
        latest.current.cursor(
          formatTime(timing().seconds(numeric(tg.at))),
          gridFraction(tg.at, latest.current.division),
        );
    }
    function settle() {
      if (pending) {
        clearTimeout(pending.timer);
        pending = null;
      }
      latest.current.editor.flush();
    }
    function cancel() {
      if (gesture) {
        latest.current.editor.rollback();
        gesture = null;
      }
      latest.current.editor.gestureActive = false;
      mouse = null;
      latest.current.hover.current = null;
    }
    function down(e: PointerEvent) {
      if (e.button !== 0 && e.button !== 2) return;
      e.preventDefault();
      const p = point(e),
        pr = latest.current,
        ed = pr.editor;
      const double =
        !!pending &&
        e.button === 0 &&
        pending.tool === pr.tool &&
        ed.stageId === pending.stage &&
        performance.now() - pending.time < 360 &&
        Math.hypot(p.x - pending.point.x, p.y - pending.point.y) < 8 &&
        !e.ctrlKey &&
        !e.metaKey;
      const firstClick = double ? ed.snapshot() : null,
        gestureTool = double ? pending!.sourceTool : pr.tool;
      if (double) {
        clearTimeout(pending!.timer);
        pending = null;
        ed.rollback();
      } else settle();
      const tg = target(p);
      if (!tg) return;
      const base = ed.snapshot(),
        stage = ed.begin();
      gesture = {
        start: p,
        end: p,
        button: e.button,
        ctrl: e.ctrlKey || e.metaKey,
        tool: gestureTool,
        base,
        hit: tg.hit,
        at: tg.at,
        lane: tg.lane,
        drag: false,
        double,
        stage,
        origin: origin(),
        invalid: false,
        brushSide:
          e.button === 0 && !e.ctrlKey && !e.metaKey && gestureTool >= 3 ? ed.heldSide : null,
        brush: false,
        stopped: false,
        painted: new Map(),
        lastGrid: null,
        zoom: pr.zoom,
        division: pr.division,
        height: geometry().height,
        width: geometry().width,
        brushPoint: p,
        badge: tg.badge,
        firstClick,
      };
      ed.gestureActive = true;
      el.setPointerCapture(e.pointerId);
    }
    function hits(g: Gesture) {
      const notes = groups(g.base.chart.notes)
        .filter((group) => {
          const p = pos(group[0].beat, kinds.indexOf(group[0].kind) + 1, g.origin);
          return (
            p.x >= Math.min(g.start.x, g.end.x) &&
            p.x <= Math.max(g.start.x, g.end.x) &&
            p.y >= Math.min(g.start.y, g.end.y) &&
            p.y <= Math.max(g.start.y, g.end.y)
          );
        })
        .flat()
        .map((n) => n.id);
      const lineHits = segments(g.base.chart.lines)
        .filter((s) => {
          const x = lineX(s, g.base.chart.lines),
            a = pos(s.start.beat, 0, g.origin).y,
            b = pos(s.end.beat, 0, g.origin).y;
          return (
            x + 4 >= Math.min(g.start.x, g.end.x) &&
            x - 4 <= Math.max(g.start.x, g.end.x) &&
            Math.max(a, b) + 4 >= Math.min(g.start.y, g.end.y) &&
            Math.min(a, b) - 4 <= Math.max(g.start.y, g.end.y)
          );
        })
        .map((s) => s.id);
      return [...notes, ...lineHits];
    }
    function paintAt(g: Gesture, p: Point) {
      if (g.stopped || !g.brushSide) return;
      const geometryNow = geometry();
      if (p.x < 60 || p.x >= geometryNow.width - 52 || p.y < 0 || p.y > g.height) {
        g.lastGrid = null;
        return;
      }
      const grid = Math.round(Math.max(0, g.origin + (g.height - 56 - p.y) / g.zoom) * g.division);
      const previous = g.lastGrid ?? grid;
      const kind = kinds[g.tool - 3],
        ed = latest.current.editor;
      const occupied = new Set(
        g.base.chart.notes.filter((n) => n.kind === kind).map((n) => n.beat),
      );
      const order = Math.max(-1, ...g.base.chart.notes.map((n) => n.order)) + 1;
      for (let i = Math.min(previous, grid); i <= Math.max(previous, grid); i++) {
        const at = fraction(BigInt(i), BigInt(g.division));
        if (!occupied.has(at) && !g.painted.has(at))
          g.painted.set(at, ed.placedNote(kind, at, order + g.painted.size, g.brushSide));
      }
      g.lastGrid = grid;
      ed.preview({ ...g.base.chart, notes: [...g.base.chart.notes, ...g.painted.values()] }, []);
    }
    function paint(g: Gesture, p: Point) {
      const previous = g.brushPoint;
      g.brushPoint = p;
      let from = 0,
        to = 1;
      for (const [a, d, low, high] of [
        [previous.x, p.x - previous.x, 60, g.width - 52 - 0.001],
        [previous.y, p.y - previous.y, 0, g.height],
      ]) {
        if (d === 0) {
          if (a < low || a > high) {
            g.lastGrid = null;
            return;
          }
        } else {
          const enter = (low - a) / d,
            leave = (high - a) / d;
          from = Math.max(from, Math.min(enter, leave));
          to = Math.min(to, Math.max(enter, leave));
        }
      }
      if (from > to) {
        g.lastGrid = null;
        return;
      }
      const at = (u: number) => ({
        x: previous.x + (p.x - previous.x) * u,
        y: previous.y + (p.y - previous.y) * u,
      });
      if (from > 0) g.lastGrid = null;
      paintAt(g, at(from));
      paintAt(g, at(to));
      if (to < 1) g.lastGrid = null;
    }
    function move(e: PointerEvent) {
      mouse = point(e);
      const pr = latest.current,
        tg = target(mouse);
      pr.hover.current = tg ? { lane: tg.lane, beat: tg.at } : null;
      reportCursor(tg);
      if (!gesture) return;
      const g = gesture;
      g.end = mouse;
      if (!g.drag && Math.hypot(g.end.x - g.start.x, g.end.y - g.start.y) < 5) return;
      g.drag = true;
      if (g.brushSide && !g.stopped) {
        if (!g.brush) {
          // A second press that turns into a brush stroke must retain the first click.
          if (g.firstClick) {
            pr.editor.rollback();
            pr.editor.commit(g.firstClick.chart, g.firstClick.selected);
            g.base = pr.editor.snapshot();
            g.stage = pr.editor.begin();
            g.double = false;
            g.firstClick = null;
          }
          g.brush = true;
          paint(g, g.start);
        }
        paint(g, mouse);
        return;
      }
      if (g.brush) return;
      if (g.button === 2 || g.tool === 0) return;
      if (g.ctrl) {
        pr.editor.select(toggleSelection(g.base.selected, hits(g)));
        return;
      }
      if (!g.hit.length) {
        pr.editor.select(hits(g));
        return;
      }
      const ids = g.hit.some((n) => g.base.selected.includes(n.id))
        ? g.base.selected
        : g.hit.map((n) => n.id);
      const delta = dragDelta(
        g.hit[0].beat,
        (g.start.y - g.end.y) / pr.zoom,
        pr.division,
        pr.autoSnap,
      );
      if (delta === '0') {
        pr.editor.preview(g.base.chart, ids);
        g.invalid = false;
        return;
      }
      const result = relocateObjects(g.base.chart, ids, delta, pr.merge);
      g.invalid = !result;
      pr.editor.preview(result?.chart ?? g.base.chart, result?.selected ?? ids);
    }
    function up(e: PointerEvent) {
      if (!gesture) return;
      const g = gesture,
        pr = latest.current,
        ed = pr.editor;
      gesture = null;
      ed.gestureActive = false;
      if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId);
      if (g.drag) {
        if (g.button === 2 || g.tool === 0) {
          ed.delete(hits(g), true);
          ed.flush();
        } else if (g.invalid) {
          ed.rollback();
          pr.fail();
        } else ed.flush();
        return;
      }
      if (g.badge && g.button === 0 && !g.ctrl) {
        ed.rollback();
        pr.pick(g.hit.map((n) => n.id));
        return;
      }
      if (g.ctrl && g.button === 0 && g.tool !== 0) {
        ed.select(
          toggleSelection(
            g.base.selected,
            g.hit.map((n) => n.id),
          ),
        );
        ed.flush();
        return;
      }
      if (g.double) {
        ed.rollback();
        if (g.tool === 2 && pr.tool !== 2) pr.setTool(2);
        const insideSelection = g.hit.some((n) => g.base.selected.includes(n.id));
        const ids = insideSelection ? g.base.selected : g.hit.map((n) => n.id);
        if (!insideSelection) ed.select([]);
        if (ids.length) {
          if (g.tool === 0) pr.remove(ids);
          else pr.edit(ids);
        } else if (g.tool === 1) pr.transport.seek(timing().seconds(numeric(g.at)) - 0.01);
        else if (g.tool !== 0) {
          if (g.tool === 2) {
            ed.addLine(g.at, 1);
            pr.edit([ed.chart.lines.at(-1)!.nodes[0].id]);
          } else {
            ed.add(kinds[g.tool - 3], g.at);
            pr.edit([ed.chart.notes.at(-1)!.id]);
          }
        }
        return;
      }
      let deferred: (() => void) | undefined;
      if (g.button === 2 || g.tool === 0) {
        if (g.hit.length) {
          if (g.hit.some((n) => g.base.selected.includes(n.id))) ed.delete(g.base.selected, true);
          else {
            ed.select([]);
            if (g.hit.length === 1) ed.delete([g.hit[0].id], true);
            else deferred = () => pr.remove(g.hit.map((n) => n.id));
          }
        }
      } else if (g.tool === 1) {
        if (g.hit.length) {
          if (!g.hit.some((n) => g.base.selected.includes(n.id))) ed.select(g.hit.map((n) => n.id));
        } else ed.select([]);
      } else {
        ed.select([]);
        if (g.tool === 2) {
          pr.setTool(laneTools[g.lane]);
          if (g.lane === 0) ed.addLine(g.at, ed.lineCount, true);
          else ed.add(kinds[g.lane - 1], g.at, 1, true);
        } else ed.add(kinds[g.tool - 3], g.at, 1, true);
      }
      if (g.button === 2) {
        ed.flush();
        deferred?.();
        return;
      }
      const stage = g.stage;
      pending = {
        time: performance.now(),
        point: g.start,
        sourceTool: g.tool,
        tool: g.tool === 2 ? laneTools[g.lane] : g.tool,
        stage,
        timer: setTimeout(() => {
          if (ed.stageId === stage) {
            ed.flush();
            deferred?.();
          }
          pending = null;
        }, 360),
      };
    }
    function leave() {
      if (!gesture) {
        mouse = null;
        latest.current.hover.current = null;
      }
    }
    function context(e: Event) {
      e.preventDefault();
    }
    function wheel(e: WheelEvent) {
      e.preventDefault();
      e.stopPropagation();
      if (!gesture) {
        settle();
        latest.current.transport.wheel(
          e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? window.innerHeight : 1),
          0.002,
        );
      }
    }
    function key(e: KeyboardEvent) {
      if (e.key === 'Escape') cancel();
    }
    function release(e: KeyboardEvent) {
      if (gesture?.brushSide === e.key.toUpperCase()) {
        if (gesture.brush) gesture.stopped = true;
        else gesture.brushSide = null;
      }
    }
    function draw() {
      const pr = latest.current,
        ed = pr.editor,
        g = geometry();
      width = g.width;
      height = g.height;
      const dpr = devicePixelRatio || 1;
      if (el.width !== Math.round(width * dpr) || el.height !== Math.round(height * dpr)) {
        el.width = Math.round(width * dpr);
        el.height = Math.round(height * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);
      ctx.fillStyle = '#10151f';
      ctx.fillRect(0, 0, width, height);
      if (g.lane > 0) {
        const time = pr.transport.current(),
          clock = timing(),
          base = gesture?.origin ?? clock.beat(time),
          bottom = base - 56 / pr.zoom,
          top = base + (height - 56) / pr.zoom;
        const displayedDivision = visibleDivision(pr.division),
          step = 1 / displayedDivision;
        for (let i = Math.ceil(Math.max(0, bottom) / step); i <= Math.floor(top / step); i++) {
          const b = i * step,
            y = height - 56 - (b - base) * pr.zoom,
            whole = Math.abs(b - Math.round(b)) < 1e-7;
          ctx.strokeStyle = whole ? '#354151' : '#1d2837';
          ctx.beginPath();
          ctx.moveTo(60, y);
          ctx.lineTo(width - 52, y);
          ctx.stroke();
          if (whole || pr.zoom / displayedDivision >= 25) {
            ctx.font = '10px ui-monospace, monospace';
            ctx.fillStyle = whole ? '#a6b6ca' : '#62748b';
            ctx.textAlign = 'right';
            ctx.fillText(formatTime(clock.seconds(b)).slice(0, -1), 54, y - 5);
            ctx.textAlign = 'left';
            ctx.fillText(Number(b.toFixed(3)).toString(), width - 46, y - 5);
          }
        }
        for (let i = 0; i <= 6; i++) {
          ctx.strokeStyle = '#293342';
          ctx.beginPath();
          ctx.moveTo(60 + i * g.lane, 0);
          ctx.lineTo(60 + i * g.lane, height);
          ctx.stroke();
        }
        const selected = new Set(ed.selected),
          all = groups(ed.chart.notes),
          pairedBeats = simultaneousSpriteBeats(ed.chart.notes);
        let minX = Infinity,
          minY = Infinity,
          maxX = -Infinity,
          maxY = -Infinity;
        const deletion =
          gesture && (gesture.button === 2 || gesture.tool === 0) ? new Set(hits(gesture)) : null;
        const hover = mouse && !gesture ? target(mouse) : null;
        if (!gesture) {
          pr.hover.current = hover ? { lane: hover.lane, beat: hover.at } : null;
          reportCursor(hover);
        }
        const drawNotes = () => {
          for (const group of all) {
            const lane = kinds.indexOf(group[0].kind) + 1,
              p = pos(group[0].beat, lane, base),
              isSelected = selected.has(group[0].id),
              isDelete =
                deletion?.has(group[0].id) || (pr.tool === 0 && hover?.hit[0]?.id === group[0].id);
            if (isSelected) {
              minX = Math.min(minX, p.x);
              maxX = Math.max(maxX, p.x);
              minY = Math.min(minY, p.y);
              maxY = Math.max(maxY, p.y);
            }
            if (p.y < -35 || p.y > height + 35) continue;
            const size = Math.min(30, g.lane * 0.45),
              count = Math.min(2, group.length);
            if (isSelected || isDelete) {
              ctx.fillStyle = isDelete ? '#ff6d7d35' : '#54daca25';
              ctx.strokeStyle = isDelete ? '#ff6d7d' : '#68e5d6';
              ctx.fillRect(60 + lane * g.lane + 3, p.y - 17, g.lane - 6, 34);
              ctx.strokeRect(60 + lane * g.lane + 3, p.y - 17, g.lane - 6, 34);
            }
            const paired = pairedBeats.has(group[0].beat),
              widths = group.slice(0, count).map((n) => mappingSymbolWidth(n, size, paired)),
              gap = widths[0] * 0.75,
              offsets = widths.map((_, i) => (i - (count - 1) / 2) * gap),
              left = Math.min(...widths.map((w, i) => offsets[i] - w / 2)),
              right = Math.max(...widths.map((w, i) => offsets[i] + w / 2)),
              centre = (left + right) / 2,
              fit = right > left ? Math.min(1, (g.lane - 6) / (right - left)) : 1;
            for (let i = count - 1; i >= 0; i--)
              drawSymbol(
                ctx,
                group[i],
                p.x + (offsets[i] - centre) * fit,
                p.y,
                widths[i] * fit,
                1,
                paired,
              );
            if (group.length > 2) {
              ctx.save();
              ctx.fillStyle = '#a9b8ca';
              ctx.font = '9px ui-monospace, monospace';
              ctx.textAlign = 'right';
              ctx.textBaseline = 'middle';
              ctx.fillText(String(group.length), 60 + (lane + 1) * g.lane - 5, p.y);
              ctx.restore();
            }
          }
        };
        const stacks = new Map<Beat, LineSegment[]>();
        for (const s of segments(ed.chart.lines)) {
          const p = pos(s.start.beat, 0, base),
            q = pos(s.end.beat, 0, base),
            x = lineX(s);
          const active = selected.has(s.id),
            deleting =
              deletion?.has(s.id) || (pr.tool === 0 && hover?.hit.some((n) => n.id === s.id));
          if (active) {
            minX = Math.min(minX, x);
            maxX = Math.max(maxX, x);
            minY = Math.min(minY, p.y, q.y);
            maxY = Math.max(maxY, p.y, q.y);
          }
          if (Math.max(p.y, q.y) >= -30 && Math.min(p.y, q.y) <= height + 30) {
            ctx.strokeStyle = deleting ? '#ff6d7d' : active ? '#68e5d6' : '#80a8b4';
            ctx.lineWidth = active ? 4 : 2;
            ctx.beginPath();
            ctx.moveTo(x, p.y);
            ctx.lineTo(x, q.y);
            if (p.y === q.y) {
              ctx.moveTo(x - 6, p.y);
              ctx.lineTo(x + 6, p.y);
            }
            ctx.stroke();
            ctx.lineWidth = 1;
            ctx.fillStyle = ctx.strokeStyle;
            ctx.fillRect(x - 3, q.y - 3, 6, 6);
          }
          if (p.y >= -30 && p.y <= height + 30)
            stacks.set(s.start.beat, [...(stacks.get(s.start.beat) ?? []), s]);
        }
        for (const [at, stack] of stacks) {
          const p = pos(at, 0, base),
            paths = [...new Set(stack.map((s) => s.path.id))];
          const shown = paths.slice(0, 2),
            cell = Math.max(12, (g.lane - 20) / shown.length);
          shown.forEach((id, i) => {
            for (const s of stack.filter((s) => s.path.id === id))
              drawLineThumbnail(
                ctx,
                s.start,
                s.end,
                60 + cell * (i + 0.5),
                p.y,
                Math.min(42, cell),
                30,
              );
          });
          if (stack.length > 1) {
            ctx.fillStyle = '#10151f';
            ctx.fillRect(60 + g.lane - 20, p.y - 11, 19, 22);
            ctx.fillStyle = '#c9fff5';
            ctx.textAlign = 'right';
            ctx.font = '10px monospace';
            ctx.fillText(
              paths.length > 1
                ? String(paths.length)
                : `·${stack[0].path.nodes.filter((n) => n.beat === at).length}`,
              60 + g.lane - 3,
              p.y + 4,
            );
          }
        }
        if (hover && pr.tool === 2) {
          const p = pos(hover.at, 0, base);
          const ghost = makeLine(hover.at, ed.lineCurve, ed.lineCoefficient);
          ctx.save();
          ctx.globalAlpha = 0.4;
          drawLineThumbnail(
            ctx,
            ghost.nodes[0],
            ghost.nodes[1],
            p.x,
            p.y,
            Math.min(42, g.lane - 6),
            30,
          );
          ctx.restore();
          ctx.strokeStyle = '#c9fff577';
          ctx.strokeRect(63, p.y - 15, g.lane - 6, 30);
          ctx.fillStyle = '#c9fff5';
          ctx.font = '10px monospace';
          ctx.textAlign = 'left';
          ctx.fillText(
            `${new Set((stacks.get(hover.at) ?? []).map((s) => s.path.id)).size} +${ed.lineCount}`,
            65,
            p.y - 18,
          );
        }
        drawNotes();
        if (selected.size && minX < Infinity) {
          ctx.strokeStyle = '#68e5d677';
          ctx.setLineDash([4, 4]);
          ctx.strokeRect(
            minX - g.lane * 0.43,
            minY - 22,
            maxX - minX + g.lane * 0.86,
            maxY - minY + 44,
          );
          ctx.setLineDash([]);
        }
        if (hover && pr.tool >= 3) {
          const lane = laneTools.indexOf(pr.tool),
            p = pos(hover.at, lane, base),
            size = Math.min(30, g.lane * 0.45),
            existing = all.find((a) => a[0].kind === kinds[lane - 1] && a[0].beat === hover.at);
          const ghost = {
            id: 'ghost',
            kind: kinds[lane - 1],
            beat: hover.at,
            order: 0,
            angle:
              lane > 0
                ? ((ed.placedNote(kinds[lane - 1], hover.at, 0) as { angle?: number }).angle ?? 0)
                : 0,
            size: 'small',
            direction: 'cw',
          } as Note;
          if (lane > 0) {
            const ghostPaired = simultaneousSpriteBeats([...ed.chart.notes, ghost]).has(ghost.beat),
              ghostWidth = mappingSymbolWidth(ghost, size, ghostPaired);
            drawSymbol(
              ctx,
              ghost,
              p.x +
                (existing
                  ? mappingSymbolWidth(existing[0], size, pairedBeats.has(existing[0].beat)) * 0.375
                  : 0),
              p.y,
              ghostWidth,
              0.35,
              ghostPaired,
            );
          }
        }
        ctx.strokeStyle = '#61dfd2';
        ctx.beginPath();
        ctx.moveTo(60, height - 56);
        ctx.lineTo(width - 52, height - 56);
        ctx.stroke();
        if (
          gesture?.drag &&
          !gesture.brush &&
          (gesture.ctrl || !gesture.hit.length || gesture.tool === 0 || gesture.button === 2)
        ) {
          const deleting = gesture.tool === 0 || gesture.button === 2;
          ctx.fillStyle = deleting ? '#ff6d7d22' : '#61dfd222';
          ctx.strokeStyle = deleting ? '#ff6d7d' : '#61dfd2';
          const { start, end } = gesture;
          ctx.fillRect(start.x, start.y, end.x - start.x, end.y - start.y);
          ctx.strokeRect(start.x, start.y, end.x - start.x, end.y - start.y);
        }
      }
      frame = requestAnimationFrame(draw);
    }
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', cancel);
    el.addEventListener('pointerleave', leave);
    el.addEventListener('contextmenu', context);
    el.addEventListener('wheel', wheel, { passive: false });
    window.addEventListener('keydown', key);
    window.addEventListener('keyup', release);
    window.addEventListener('blur', cancel);
    window.addEventListener('pagehide', cancel);
    window.addEventListener('resize', cancel);
    frame = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(frame);
      cancel();
      settle();
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', cancel);
      el.removeEventListener('pointerleave', leave);
      el.removeEventListener('contextmenu', context);
      el.removeEventListener('wheel', wheel);
      window.removeEventListener('keydown', key);
      window.removeEventListener('keyup', release);
      window.removeEventListener('blur', cancel);
      window.removeEventListener('pagehide', cancel);
      window.removeEventListener('resize', cancel);
    };
  }, []);
  return (
    <section className="timeline">
      <div className="track-labels">
        <span>{props.t('seconds')}</span>
        <span>
          Line<small>2</small>
        </span>
        {kinds.map((kind, i) => (
          <span key={kind} style={{ color: noteColours[i] }}>
            {props.t(kind)}
            <small>{i + 3}</small>
          </span>
        ))}
        <span>{props.t('beat')}</span>
      </div>
      <canvas ref={ref} data-testid="timeline" aria-label={props.t('tracks')} />
    </section>
  );
}

export function Minimap({
  editor,
  transport,
  span,
  t,
}: {
  editor: Editor;
  transport: Transport;
  span: number;
  t: Translate;
}) {
  const ref = useRef<HTMLCanvasElement>(null),
    latest = useRef({ editor, transport, span });
  latest.current = { editor, transport, span };
  useEffect(() => {
    const el = ref.current!,
      ctx = el.getContext('2d')!;
    let frame = 0,
      anchor: number | null = null;
    const base = () =>
      new Timing(latest.current.editor.chart.tempos).beat(transport.current()) -
      latest.current.span * 0.18;
    function seek(e: PointerEvent) {
      const r = el.getBoundingClientRect(),
        beat = (anchor ?? base()) + (1 - (e.clientY - r.top) / r.height) * latest.current.span;
      editor.flush();
      transport.seek(new Timing(editor.chart.tempos).seconds(beat));
    }
    function down(e: PointerEvent) {
      if (e.button !== 0) return;
      anchor = base();
      el.setPointerCapture(e.pointerId);
      seek(e);
    }
    function move(e: PointerEvent) {
      if (anchor !== null) seek(e);
    }
    function up() {
      anchor = null;
    }
    function wheel(e: WheelEvent) {
      e.preventDefault();
      if (editor.gestureActive) return;
      editor.flush();
      transport.wheel(
        e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? window.innerHeight : 1),
        0.04,
      );
    }
    function draw() {
      const r = el.getBoundingClientRect(),
        w = r.width,
        h = r.height,
        dpr = devicePixelRatio || 1;
      if (el.width !== Math.round(w * dpr) || el.height !== Math.round(h * dpr)) {
        el.width = Math.round(w * dpr);
        el.height = Math.round(h * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = '#0a1019';
      ctx.fillRect(0, 0, w, h);
      const { span, editor } = latest.current,
        start = anchor ?? base(),
        clock = new Timing(editor.chart.tempos),
        pairedBeats = simultaneousSpriteBeats(editor.chart.notes);
      for (let beat = Math.ceil(Math.max(0, start) / 8) * 8; beat < start + span; beat += 8) {
        const y = h - ((beat - start) / span) * h;
        ctx.strokeStyle = '#273141';
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
        ctx.fillStyle = '#7e91ab';
        ctx.font = '9px monospace';
        ctx.fillText(formatTime(clock.seconds(beat)).slice(0, 5), 4, y - 3);
      }
      const drawNotes = () => {
        for (const group of groups(editor.chart.notes)) {
          const n = group[0],
            y = h - ((numeric(n.beat) - start) / span) * h;
          if (y < 0 || y > h) continue;
          const x = 12 + ((kinds.indexOf(n.kind) + 1) * (w - 24)) / 5;
          for (let i = Math.min(2, group.length) - 1; i >= 0; i--)
            drawSymbol(
              ctx,
              group[i],
              x + (i - (Math.min(2, group.length) - 1) / 2) * 7 * 0.75,
              y,
              7,
              1,
              pairedBeats.has(n.beat),
            );
        }
      };
      ctx.strokeStyle = '#c9fff5';
      const lineCounts = new Map<Beat, Set<string>>();
      for (const s of segments(editor.chart.lines)) {
        const a = h - ((numeric(s.start.beat) - start) / span) * h,
          b = h - ((numeric(s.end.beat) - start) / span) * h;
        ctx.beginPath();
        ctx.moveTo(12, a);
        ctx.lineTo(12, b);
        ctx.stroke();
        ctx.fillStyle = '#c9fff5';
        ctx.fillRect(9, a - 1, 6, 2);
        ctx.fillRect(9, b - 1, 6, 2);
        const paths = lineCounts.get(s.start.beat) ?? new Set();
        paths.add(s.path.id);
        lineCounts.set(s.start.beat, paths);
      }
      ctx.font = '8px monospace';
      ctx.textAlign = 'left';
      for (const [at, paths] of lineCounts)
        if (paths.size > 1)
          ctx.fillText(String(paths.size), 16, h - ((numeric(at) - start) / span) * h);
      drawNotes();
      const y = h - ((clock.beat(transport.current()) - start) / span) * h;
      ctx.fillStyle = '#61dfd21a';
      ctx.fillRect(0, y - (h * 8) / span, w, (h * 8) / span);
      ctx.strokeStyle = '#61dfd2';
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
      frame = requestAnimationFrame(draw);
    }
    frame = requestAnimationFrame(draw);
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('wheel', wheel, { passive: false });
    return () => {
      cancelAnimationFrame(frame);
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      el.removeEventListener('wheel', wheel);
    };
  }, [editor, transport]);
  return (
    <aside className="minimap">
      <div>{t('navigation')}</div>
      <canvas ref={ref} data-testid="minimap" aria-label={t('navigation')} />
    </aside>
  );
}
