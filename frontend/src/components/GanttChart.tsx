import { useMemo, useRef, useState, useEffect, useLayoutEffect } from 'react';
import type { Task } from '../api/types';

export type GanttZoom = 'day' | 'week' | 'month' | 'quarter';

interface TreeRow {
  task: Task;
  depth: number;
  hasChildren: boolean;
}

interface Props {
  rows: TreeRow[];
  zoom: GanttZoom;
  selectedId: number | null;
  onSelect: (id: number) => void;
  onChangeDates?: (id: number, start: string, end: string) => void;
}

const DAY_MS = 86400000;

/** column width per day at each zoom level */
const COL_WIDTH: Record<GanttZoom, number> = {
  day: 32,
  week: 14,
  month: 6,
  quarter: 3,
};

const ROW_HEIGHT = 36;
const HEADER_HEIGHT = 48;

function parseDate(s?: string): Date | null {
  if (!s) return null;
  const d = new Date(s + 'T00:00:00');
  return isNaN(d.getTime()) ? null : d;
}
function fmtDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}
function diffDays(a: Date, b: Date): number {
  return Math.round((b.getTime() - a.getTime()) / DAY_MS);
}
function addDays(d: Date, n: number): Date {
  const r = new Date(d);
  r.setDate(r.getDate() + n);
  return r;
}
function startOfWeek(d: Date): Date {
  const r = new Date(d);
  const day = r.getDay(); // 0=Sun
  r.setDate(r.getDate() - day);
  return r;
}
function startOfMonth(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), 1);
}
function startOfQuarter(d: Date): Date {
  const q = Math.floor(d.getMonth() / 3) * 3;
  return new Date(d.getFullYear(), q, 1);
}

interface AxisTick {
  offset: number; // days from chart start
  label: string;
  major: boolean;
}

function buildAxis(start: Date, end: Date, zoom: GanttZoom): { ticks: AxisTick[]; majors: AxisTick[] } {
  const ticks: AxisTick[] = [];
  const majors: AxisTick[] = [];
  const totalDays = diffDays(start, end);

  if (zoom === 'day') {
    for (let i = 0; i <= totalDays; i++) {
      const d = addDays(start, i);
      ticks.push({ offset: i, label: String(d.getDate()), major: d.getDay() === 1 });
      if (d.getDate() === 1 || i === 0) {
        majors.push({ offset: i, label: `${d.getFullYear()}.${d.getMonth() + 1}`, major: true });
      }
    }
  } else if (zoom === 'week') {
    let cur = startOfWeek(start);
    while (cur <= end) {
      const off = diffDays(start, cur);
      ticks.push({ offset: off, label: `${cur.getMonth() + 1}/${cur.getDate()}`, major: false });
      cur = addDays(cur, 7);
    }
    let m = startOfMonth(start);
    while (m <= end) {
      majors.push({ offset: diffDays(start, m), label: `${m.getFullYear()}.${m.getMonth() + 1}`, major: true });
      m = new Date(m.getFullYear(), m.getMonth() + 1, 1);
    }
  } else if (zoom === 'month') {
    let m = startOfMonth(start);
    while (m <= end) {
      ticks.push({ offset: diffDays(start, m), label: `${m.getMonth() + 1}월`, major: false });
      m = new Date(m.getFullYear(), m.getMonth() + 1, 1);
    }
    let y = new Date(start.getFullYear(), 0, 1);
    while (y <= end) {
      majors.push({ offset: diffDays(start, y), label: String(y.getFullYear()), major: true });
      y = new Date(y.getFullYear() + 1, 0, 1);
    }
  } else {
    let q = startOfQuarter(start);
    while (q <= end) {
      const qn = Math.floor(q.getMonth() / 3) + 1;
      ticks.push({ offset: diffDays(start, q), label: `Q${qn}`, major: false });
      q = new Date(q.getFullYear(), q.getMonth() + 3, 1);
    }
    let y = new Date(start.getFullYear(), 0, 1);
    while (y <= end) {
      majors.push({ offset: diffDays(start, y), label: String(y.getFullYear()), major: true });
      y = new Date(y.getFullYear() + 1, 0, 1);
    }
  }
  return { ticks, majors };
}

export default function GanttChart({ rows, zoom, selectedId, onSelect, onChangeDates }: Props) {
  const colW = COL_WIDTH[zoom];

  // 차트 범위: 모든 task의 start/end + 패딩
  const range = useMemo(() => {
    let min: Date | null = null;
    let max: Date | null = null;
    for (const { task } of rows) {
      const s = parseDate(task.start);
      const e = parseDate(task.end);
      if (s && (!min || s < min)) min = s;
      if (e && (!max || e > max)) max = e;
      if (s && (!max || s > max)) max = s;
      if (e && (!min || e < min)) min = e;
    }
    if (!min || !max) {
      const today = new Date();
      min = addDays(today, -7);
      max = addDays(today, 30);
    }
    // 패딩
    min = addDays(min, -3);
    max = addDays(max, 7);
    // 정렬
    if (zoom === 'week') min = startOfWeek(min);
    if (zoom === 'month' || zoom === 'quarter') min = startOfMonth(min);
    return { start: min, end: max };
  }, [rows, zoom]);

  const totalDays = diffDays(range.start, range.end) + 1;
  const totalWidth = totalDays * colW;

  const axis = useMemo(() => buildAxis(range.start, range.end, zoom), [range, zoom]);

  const taskById = useMemo(() => {
    const m = new Map<number, { row: number; task: Task }>();
    rows.forEach((r, i) => m.set(r.task.id, { row: i, task: r.task }));
    return m;
  }, [rows]);

  // 오늘 라인
  const todayOffset = useMemo(() => {
    const t = new Date();
    t.setHours(0, 0, 0, 0);
    if (t < range.start || t > range.end) return null;
    return diffDays(range.start, t);
  }, [range]);

  // 최초 렌더 / zoom 변경 시 오늘 위치를 뷰포트 중앙으로 스크롤
  // useLayoutEffect 로 페인트 직전에 스크롤 위치를 적용 → 깜빡임 방지
  const didCenterRef = useRef(false);
  useLayoutEffect(() => {
    if (todayOffset == null) return;
    const el = wrapRef.current;
    if (!el) return;
    if (didCenterRef.current) return;
    if (rows.length === 0) return;
    const target = Math.max(0, todayOffset * colW - el.clientWidth / 2);
    // instant 스크롤 — smooth 는 애니메이션이 보이므로 제외
    el.scrollLeft = target;
    didCenterRef.current = true;
  }, [todayOffset, colW, rows.length]);
  // zoom 변경 시에는 다시 센터링
  useEffect(() => { didCenterRef.current = false; }, [zoom]);

  // 의존선 계산 (predecessors: "3,7" 형식)
  const arrows = useMemo(() => {
    const out: { x1: number; y1: number; x2: number; y2: number }[] = [];
    rows.forEach((r, idx) => {
      if (!r.task.predecessors) return;
      const ids = r.task.predecessors
        .split(',')
        .map((s) => parseInt(s.trim(), 10))
        .filter((n) => !isNaN(n));
      const targetStart = parseDate(r.task.start);
      if (!targetStart) return;
      const x2 = diffDays(range.start, targetStart) * colW;
      const y2 = HEADER_HEIGHT + idx * ROW_HEIGHT + ROW_HEIGHT / 2;
      for (const pid of ids) {
        const pred = taskById.get(pid);
        if (!pred) continue;
        const predEnd = parseDate(pred.task.end);
        if (!predEnd) continue;
        const x1 = (diffDays(range.start, predEnd) + 1) * colW;
        const y1 = HEADER_HEIGHT + pred.row * ROW_HEIGHT + ROW_HEIGHT / 2;
        out.push({ x1, y1, x2, y2 });
      }
    });
    return out;
  }, [rows, taskById, range, colW]);

  // 드래그 상태
  const [drag, setDrag] = useState<
    | null
    | { id: number; mode: 'move' | 'resize-l' | 'resize-r'; startX: number; origStart: Date; origEnd: Date }
  >(null);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!drag) return;
    const onMove = (e: MouseEvent) => {
      const dx = e.clientX - drag.startX;
      const dDays = Math.round(dx / colW);
      let ns = drag.origStart;
      let ne = drag.origEnd;
      if (drag.mode === 'move') {
        ns = addDays(drag.origStart, dDays);
        ne = addDays(drag.origEnd, dDays);
      } else if (drag.mode === 'resize-l') {
        ns = addDays(drag.origStart, dDays);
        if (ns > ne) ns = ne;
      } else {
        ne = addDays(drag.origEnd, dDays);
        if (ne < ns) ne = ns;
      }
      // 라이브 미리보기를 위해 DOM 직접 조작
      const el = wrapRef.current?.querySelector<HTMLElement>(`[data-bar="${drag.id}"]`);
      if (el) {
        const left = diffDays(range.start, ns) * colW;
        const width = Math.max(colW, (diffDays(ns, ne) + 1) * colW);
        el.style.left = `${left}px`;
        el.style.width = `${width}px`;
      }
    };
    const onUp = (e: MouseEvent) => {
      const dx = e.clientX - drag.startX;
      const dDays = Math.round(dx / colW);
      let ns = drag.origStart;
      let ne = drag.origEnd;
      if (drag.mode === 'move') {
        ns = addDays(drag.origStart, dDays);
        ne = addDays(drag.origEnd, dDays);
      } else if (drag.mode === 'resize-l') {
        ns = addDays(drag.origStart, dDays);
        if (ns > ne) ns = ne;
      } else {
        ne = addDays(drag.origEnd, dDays);
        if (ne < ns) ne = ns;
      }
      if (dDays !== 0 && onChangeDates) {
        onChangeDates(drag.id, fmtDate(ns), fmtDate(ne));
      }
      setDrag(null);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [drag, colW, range, onChangeDates]);

  const startDrag = (
    e: React.MouseEvent,
    id: number,
    mode: 'move' | 'resize-l' | 'resize-r',
    s: Date,
    en: Date
  ) => {
    e.stopPropagation();
    e.preventDefault();
    setDrag({ id, mode, startX: e.clientX, origStart: s, origEnd: en });
  };

  return (
    <div className="gantt-wrap" ref={wrapRef}>
      <div className="gantt-canvas" style={{ width: totalWidth, height: HEADER_HEIGHT + rows.length * ROW_HEIGHT }}>
        {/* 헤더: 상단 majors */}
        <div className="gantt-header" style={{ width: totalWidth, height: HEADER_HEIGHT }}>
          <div className="gantt-header-row major">
            {axis.majors.map((m, i) => {
              const next = axis.majors[i + 1];
              const w = ((next ? next.offset : totalDays) - m.offset) * colW;
              return (
                <div key={i} className="gantt-tick major" style={{ left: m.offset * colW, width: w }}>
                  {m.label}
                </div>
              );
            })}
          </div>
          <div className="gantt-header-row minor">
            {axis.ticks.map((t, i) => (
              <div key={i} className="gantt-tick" style={{ left: t.offset * colW, width: colW }}>
                {t.label}
              </div>
            ))}
          </div>
        </div>

        {/* 그리드 라인 (세로) */}
        <div className="gantt-grid" style={{ top: HEADER_HEIGHT, height: rows.length * ROW_HEIGHT, width: totalWidth }}>
          {axis.ticks.map((t, i) => (
            <div key={i} className="gantt-grid-col" style={{ left: t.offset * colW }} />
          ))}
          {/* 행 줄무늬 */}
          {rows.map((r, i) => (
            <div
              key={r.task.id}
              className={`gantt-row ${selectedId === r.task.id ? 'selected' : ''}`}
              style={{ top: i * ROW_HEIGHT, height: ROW_HEIGHT, width: totalWidth }}
              onClick={() => onSelect(r.task.id)}
            />
          ))}
          {/* 오늘 라인 */}
          {todayOffset != null && (
            <div className="gantt-today" style={{ left: todayOffset * colW }} />
          )}
        </div>

        {/* 의존선 (SVG) */}
        <svg
          className="gantt-arrows"
          width={totalWidth}
          height={HEADER_HEIGHT + rows.length * ROW_HEIGHT}
          style={{ position: 'absolute', top: 0, left: 0, pointerEvents: 'none' }}
        >
          <defs>
            <marker id="gantt-arrow" markerWidth="8" markerHeight="8" refX="6" refY="4" orient="auto">
              <path d="M0,0 L0,8 L6,4 z" fill="#64748b" />
            </marker>
          </defs>
          {arrows.map((a, i) => {
            const midX = a.x1 + 8;
            const d = `M${a.x1},${a.y1} L${midX},${a.y1} L${midX},${a.y2} L${a.x2 - 4},${a.y2}`;
            return <path key={i} d={d} stroke="#64748b" strokeWidth={1.5} fill="none" markerEnd="url(#gantt-arrow)" />;
          })}
        </svg>

        {/* Bars */}
        <div className="gantt-bars" style={{ top: HEADER_HEIGHT, position: 'absolute', left: 0 }}>
          {rows.map((r, i) => {
            const t = r.task;
            const s = parseDate(t.start);
            const en = parseDate(t.end);
            if (!s || !en) return null;
            const left = diffDays(range.start, s) * colW;
            const width = Math.max(colW, (diffDays(s, en) + 1) * colW);
            const top = i * ROW_HEIGHT + 6;
            const h = ROW_HEIGHT - 12;
            if (t.milestone) {
              return (
                <div
                  key={t.id}
                  className="gantt-milestone"
                  data-bar={t.id}
                  style={{ left: left + colW / 2 - h / 2, top, width: h, height: h }}
                  onClick={(e) => { e.stopPropagation(); onSelect(t.id); }}
                  title={`${t.name} (${t.start})`}
                />
              );
            }
            return (
              <div
                key={t.id}
                className={`gantt-bar status-${t.status} priority-${t.priority}`}
                data-bar={t.id}
                style={{ left, top, width, height: h }}
                onClick={(e) => { e.stopPropagation(); onSelect(t.id); }}
                onMouseDown={(e) => startDrag(e, t.id, 'move', s, en)}
                title={`${t.name}\n${t.start} ~ ${t.end}\n진행률 ${t.progress}%`}
              >
                <div className="gantt-bar-fill" style={{ width: `${t.progress}%` }} />
                <div
                  className="gantt-bar-handle left"
                  onMouseDown={(e) => startDrag(e, t.id, 'resize-l', s, en)}
                />
                <div className="gantt-bar-label">{t.name}</div>
                <div
                  className="gantt-bar-handle right"
                  onMouseDown={(e) => startDrag(e, t.id, 'resize-r', s, en)}
                />
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
