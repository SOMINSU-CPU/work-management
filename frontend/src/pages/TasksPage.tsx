import React, { useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useSearchParams } from 'react-router-dom';
import { tasksApi, workersApi, orgsApi } from '../api/client';
import type { Task, TaskFilter, TaskPriority, TaskStatus, Worker, Org } from '../api/types';
import { fmtN, fmtDateTime } from '../utils/fmt';
import { useAutoRefresh } from '../hooks/useAutoRefresh';
import TaskModal from '../components/TaskModal';
import MultiPicker from '../components/MultiPicker';
import { snapshotsApi, type Snapshot } from '../api/client';
import PromptDialog from '../components/PromptDialog';
import AlertDialog from '../components/AlertDialog';
import DateCell from '../components/DateCell';
import { weekdaysBetween, addWeekdays } from '../utils/workdays';
import ConfirmDialog, { type ConfirmOptions } from '../components/ConfirmDialog';
// import AttachmentsModal from '../components/AttachmentsModal'; // v0.9.4_48: 기술자료로 대체 — 사용 안 함
import { exportToExcel, importFromExcel } from '../utils/excelIo';
import { loadCache, saveCache, makeCacheKey } from '../utils/tasksCache';
import { useAuthStore } from '../stores/auth';
import { usePresence, type PresenceEntry } from '../hooks/usePresence';
import { useViewStore } from '../stores/view';
import { Plus, ChevronLeft, ChevronRight, ChevronDown, ChevronUp, ChevronsDownUp, ChevronsUpDown, Eye, EyeOff, GanttChart, RefreshCw, MapPin, Link2, Pencil, Trash2, Lock, Columns3, Target, MoreHorizontal, BookOpen, Copy as CopyIcon, X } from 'lucide-react';
import { kbApi } from '../api/kb';
import { useNavigate } from 'react-router-dom';

type GanttZoom = 'day' | 'week' | 'month' | 'quarter';

const STATUS_LABEL: Record<TaskStatus, string> = {
  'not-started': '시작전',
  'in-progress': '진행중',
  completed: '완료',
  'on-hold': '보류',
};
const PRIORITY_LABEL: Record<TaskPriority, string> = { low: '낮음', medium: '보통', high: '높음' };
const STATUS_OPTIONS: TaskStatus[] = ['not-started', 'in-progress', 'completed', 'on-hold'];
const PRIORITY_OPTIONS: TaskPriority[] = ['low', 'medium', 'high'];

const ZOOM_CELL_PX: Record<GanttZoom, number> = {
  day: 22,
  week: 50,
  month: 70,
  quarter: 100,
};

const DEFAULT_COL_WIDTHS: Record<string, number> = {
  'col-id': 48,
  'col-name': 260,
  'col-asgn': 150,
  'col-dur': 60,
  'col-date-s': 110,
  'col-date-e': 110,
  'col-tags': 120,
  'col-prog': 110,
  'col-stat': 90,
  'col-prio': 80,
  'col-pred': 70,
  'col-att': 48,
};
const COL_WIDTH_KEY = 'pm_tool_col_widths_v1';
const PANE_WIDTH_KEY = 'pm_tool_left_pane_width_v1';
const SHOW_ARROWS_KEY = 'pm_tool_show_arrows_v1';
const ZOOM_KEY = 'pm_tool_gantt_zoom_v1';
const HIDDEN_COLS_KEY = 'pm_tool_hidden_cols_v1';
const COL_ORDER_KEY = 'pm_tool_col_order_v1';

/**
 * [v0.9.7_143] 모듈 레벨 collapsed 캐시 — TasksPage 가 unmount/remount(다른 페이지 ↔ 작업표) 되어도 유지.
 *   JS 모듈은 페이지 새로고침/로그인 시 재로드되어 null 로 초기화 → 그때 "모두 접기" 자동 적용.
 *   외부에서 set: auth store 의 logout 등에서 명시적 리셋 가능.
 */
export let sessionCollapsedCache: Set<number> | null = null;
export function setSessionCollapsedCache(v: Set<number> | null) { sessionCollapsedCache = v; }
/** 항상 표시되어야 하는 컬럼 (숨기기 불가, 항목 메뉴에서 제외) */
const ALWAYS_VISIBLE_COLS = new Set(['col-id', 'col-att', 'col-name']);
/** 위치 고정 컬럼 (드래그 이동 불가, 항상 맨 앞) */
const FIXED_POS_COLS = new Set(['col-id', 'col-att', 'col-name']);


const DAY_MS = 86400000;
const ROW_H = 26;
const GANTT_HEADER_H = 26;

const parseISO = (s?: string | null): Date | null => {
  if (!s) return null;
  const d = new Date(s + 'T00:00:00');
  return isNaN(d.getTime()) ? null : d;
};
const fmtISO = (d: Date): string => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${dd}`;
};
const diffDays = (a: Date, b: Date) => Math.round((b.getTime() - a.getTime()) / DAY_MS);
const addDays = (d: Date, n: number) => {
  const r = new Date(d);
  r.setDate(r.getDate() + n);
  return r;
};
const todayStr = () => fmtISO(new Date());
const notifyChanged = () => window.dispatchEvent(new CustomEvent('pm:tasks-changed'));

interface TreeNode { task: Task; depth: number; hasChildren: boolean; }

function buildTree(tasks: Task[], collapsed: Set<number>, hiddenRoots?: Set<number>): TreeNode[] {
  const byParent = new Map<number | null, Task[]>();
  for (const t of tasks) {
    const k = t.parentId ?? null;
    const arr = byParent.get(k) || [];
    arr.push(t);
    byParent.set(k, arr);
  }
  for (const arr of byParent.values()) {
    arr.sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id);
  }
  const out: TreeNode[] = [];
  const visited = new Set<number>();
  const walk = (pid: number | null, depth: number) => {
    for (const t of byParent.get(pid) || []) {
      if (visited.has(t.id)) continue; // 순환 참조 방지
      visited.add(t.id);
      // 최상위 숨김 처리
      if (depth === 0 && hiddenRoots?.has(t.id)) continue;
      const children = byParent.get(t.id) || [];
      out.push({ task: t, depth, hasChildren: children.length > 0 });
      if (!collapsed.has(t.id)) walk(t.id, depth + 1);
    }
  };
  walk(null, 0);
  return out;
}

interface CellDef { label: string; start: Date; end: Date; weekend?: boolean; firstOfMonth?: boolean; isToday?: boolean }

function buildCells(minD: Date, maxD: Date, zoom: GanttZoom): CellDef[] {
  const cells: CellDef[] = [];
  const todayDate = new Date();
  // 자정 정규화 숫자 비교로 문자열 포매팅 제거
  const todayMs = new Date(todayDate.getFullYear(), todayDate.getMonth(), todayDate.getDate()).getTime();
  if (zoom === 'day') {
    let cur = new Date(minD);
    while (cur <= maxD) {
      const dow = cur.getDay();
      const curMs = new Date(cur.getFullYear(), cur.getMonth(), cur.getDate()).getTime();
      cells.push({
        label: cur.getDate() === 1 ? `${cur.getMonth() + 1}/${cur.getDate()}` : `${cur.getDate()}`,
        start: new Date(cur),
        end: new Date(cur),
        weekend: dow === 0 || dow === 6,
        firstOfMonth: cur.getDate() === 1,
        isToday: curMs === todayMs,
      });
      cur = addDays(cur, 1);
    }
  } else if (zoom === 'week') {
    let cur = new Date(minD);
    cur = addDays(cur, -cur.getDay()); // align to Sunday
    while (cur <= maxD) {
      const end = addDays(cur, 6);
      cells.push({
        label: `${cur.getMonth() + 1}/${cur.getDate()}`,
        start: new Date(cur),
        end,
        isToday: todayDate >= cur && todayDate <= end,
      });
      cur = addDays(cur, 7);
    }
  } else if (zoom === 'month') {
    let cur = new Date(minD.getFullYear(), minD.getMonth(), 1);
    while (cur <= maxD) {
      const end = new Date(cur.getFullYear(), cur.getMonth() + 1, 0);
      cells.push({
        label: `${cur.getFullYear()}.${String(cur.getMonth() + 1).padStart(2, '0')}`,
        start: new Date(cur),
        end,
        isToday: todayDate >= cur && todayDate <= end,
      });
      cur = new Date(cur.getFullYear(), cur.getMonth() + 1, 1);
    }
  } else {
    let cur = new Date(minD.getFullYear(), Math.floor(minD.getMonth() / 3) * 3, 1);
    while (cur <= maxD) {
      const end = new Date(cur.getFullYear(), cur.getMonth() + 3, 0);
      const q = Math.floor(cur.getMonth() / 3) + 1;
      cells.push({
        label: `${cur.getFullYear()} Q${q}`,
        start: new Date(cur),
        end,
        isToday: todayDate >= cur && todayDate <= end,
      });
      cur = new Date(cur.getFullYear(), cur.getMonth() + 3, 1);
    }
  }
  return cells;
}

function loadColWidths(): Record<string, number> {
  try {
    const s = localStorage.getItem(COL_WIDTH_KEY);
    if (s) return { ...DEFAULT_COL_WIDTHS, ...JSON.parse(s) };
  } catch {}
  return { ...DEFAULT_COL_WIDTHS };
}

const COLS = [
  { key: 'col-id', label: '#' },
  { key: 'col-att', label: '⋯' },
  { key: 'col-name', label: '작업명' },
  { key: 'col-asgn', label: '담당자' },
  { key: 'col-dur', label: '기간' },
  { key: 'col-date-s', label: '시작일' },
  { key: 'col-date-e', label: '종료일' },
  { key: 'col-tags', label: '태그' },
  { key: 'col-prog', label: '진행률' },
  { key: 'col-stat', label: '상태' },
  { key: 'col-prio', label: '우선순위' },
  { key: 'col-pred', label: '연결' },
];

/** 고정 열 (좌우 스크롤 시 sticky) — # + 자료 + 작업명 */
const STICKY_COLS = new Set(['col-id', 'col-att', 'col-name']);

export default function TasksPage() {
  const user = useAuthStore((s) => s.user);
  const { entries: presenceEntries, publish: publishPresence } = usePresence({
    userId: user?.id ?? null, userName: user?.name ?? null,
  });
  // taskId → 이 작업을 현재 보고/편집 중인 다른 사용자 목록
  const presenceByTask = useMemo(() => {
    const m = new Map<number, PresenceEntry[]>();
    for (const p of presenceEntries) {
      if (p.taskId == null) continue;
      if (user?.id != null && p.userId === user.id) continue; // 자기 자신 제외
      const arr = m.get(p.taskId);
      if (arr) arr.push(p); else m.set(p.taskId, [p]);
    }
    return m;
  }, [presenceEntries, user?.id]);

  /* ── 역할 판별 ── */
  const effectiveRole = useMemo(() => {
    if (!user) return 'member' as const;
    if (user.authRole === 'admin') return 'admin' as const;
    if (user.role === 'Admin' || user.role === '관리자' || user.role === '대표이사') return 'admin' as const;
    if (user.role === '그룹장') return 'group-leader' as const;
    if (user.role === '팀장') return 'team-leader' as const;
    return 'member' as const;
  }, [user]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [workers, setWorkers] = useState<Worker[]>([]);
  const [orgs, setOrgs] = useState<Org[]>([]);
  // v0.9.4_48: 파일 첨부 기능 제거됨
  const [loading, setLoading] = useState(false);
  // 스냅샷(보관) 모드 — 선택 시 읽기 전용 + 스냅샷 시점 데이터 표시
  const [snapshots, setSnapshots] = useState<Snapshot[]>([]);
  const [activeSnapshotId, setActiveSnapshotId] = useState<number | null>(null);
  const [snapshotTasks, setSnapshotTasks] = useState<Task[] | null>(null);
  const [snapshotMenuOpen, setSnapshotMenuOpen] = useState(false);
  const [snapshotPromptOpen, setSnapshotPromptOpen] = useState(false);
  const [snapshotAlert, setSnapshotAlert] = useState<{ message: string; variant?: 'info' | 'danger' } | null>(null);
  const [snapshotConfirmDelete, setSnapshotConfirmDelete] = useState<number | null>(null);
  // [v0.9.7_143] 로그인 시점에만 "모두 접기" 적용, 그 이후 페이지 이동/재진입은 현재 상태 유지.
  //   모듈 레벨 캐시(sessionCollapsedCache)가 TasksPage remount 를 가로질러 살아남고,
  //   JS 모듈 재로드(페이지 새로고침=auto-login 포함) 시에는 null → 첫 tasks 로드에서 collapseAll.
  const [collapsed, setCollapsed] = useState<Set<number>>(() => sessionCollapsedCache ?? new Set());
  const initialCollapseAppliedRef = useRef(sessionCollapsedCache !== null);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  // 선택된 작업 변경 시 presence heartbeat 발행
  useEffect(() => {
    publishPresence(selectedId ?? null, 'view');
  }, [selectedId, publishPresence]);
  // 페이지 언마운트 시 taskId 명시적 해제 (다른 사용자 화면에서 이 행의 아바타 제거)
  useEffect(() => {
    return () => { publishPresence(null, 'view'); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // 기본 시작일: 3개월 전
  const defaultStartFrom = useMemo(() => {
    const d = new Date(); d.setMonth(d.getMonth() - 3); return fmtISO(d);
  }, []);
  // 프로젝트 표시/숨김: 수동 관리
  const [hiddenRoots, setHiddenRoots] = useState<Set<number>>(() => {
    try { const s = localStorage.getItem('pm_tool_hidden_roots_v1'); return s ? new Set(JSON.parse(s)) : new Set(); }
    catch { return new Set(); }
  });
  const [showHiddenPanel, setShowHiddenPanel] = useState(false);
  // 기술자료 링크가 있는 task ID 집합 — ⋯ 메뉴의 "자료 보기" 활성화 판정용
  const [linkedTaskIds, setLinkedTaskIds] = useState<Set<number>>(new Set());
  useEffect(() => {
    let cancel = false;
    const load = () => kbApi.linkedTaskIds().then((ids) => { if (!cancel) setLinkedTaskIds(new Set(ids)); }).catch(() => {});
    load();
    const onChanged = () => load();
    window.addEventListener('pm:tasks-changed', onChanged);
    return () => { cancel = true; window.removeEventListener('pm:tasks-changed', onChanged); };
  }, []);
  // 패널용: 전체 루트 프로젝트 목록 (서버에서 roots_only로 별도 조회)
  const [allRootProjects, setAllRootProjects] = useState<Task[]>([]);
  // 패널용: 루트 프로젝트 상태 캐시 (숨김 처리 후에도 정확한 상태 유지)
  const rootStatusCache = useRef<Map<number, TaskStatus>>(new Map());
  const selfTriggered = useRef(false);

  const [zoom, setZoom] = useState<GanttZoom>(
    () => (localStorage.getItem(ZOOM_KEY) as GanttZoom) || 'week',
  );
  // [v0.9.7_126] 간트 헤더 셀 클릭 시 해당 기간 세로 하이라이트 (left, end 픽셀 좌표)
  const [hlRange, setHlRange] = useState<{ start: number; end: number } | null>(null);
  // zoom 변경 시 하이라이트 해제 (cellPx 변하면서 좌표 불일치)
  useEffect(() => { setHlRange(null); }, [zoom]);
  const [showArrows, setShowArrows] = useState<boolean>(
    () => localStorage.getItem(SHOW_ARROWS_KEY) !== '0',
  );
  const [showGantt, setShowGantt] = useState(true);
  const [colWidths, setColWidths] = useState<Record<string, number>>(loadColWidths);
  const [hiddenCols, setHiddenCols] = useState<Set<string>>(() => {
    try {
      const v = JSON.parse(localStorage.getItem(HIDDEN_COLS_KEY) || '[]');
      return new Set(Array.isArray(v) ? v : []);
    } catch { return new Set(); }
  });
  const [colMenuOpen, setColMenuOpen] = useState(false);
  const [colOrder, setColOrder] = useState<string[]>(() => {
    try {
      const v = JSON.parse(localStorage.getItem(COL_ORDER_KEY) || 'null');
      if (Array.isArray(v) && v.length === COLS.length && COLS.every((c) => v.includes(c.key))) return v;
    } catch {}
    return COLS.map((c) => c.key);
  });

  const visibleCols = useMemo(() => {
    const colMap = new Map(COLS.map((c) => [c.key, c]));
    return colOrder.filter((k) => !hiddenCols.has(k) && colMap.has(k)).map((k) => colMap.get(k)!);
  }, [hiddenCols, colOrder]);
  // 테이블 전체 너비 메모화
  const tableTotalWidth = useMemo(
    () => visibleCols.reduce((s, c) => s + (colWidths[c.key] || DEFAULT_COL_WIDTHS[c.key] || 100), 0),
    [visibleCols, colWidths]
  );

  useEffect(() => {
    localStorage.setItem(HIDDEN_COLS_KEY, JSON.stringify([...hiddenCols]));
  }, [hiddenCols]);

  useEffect(() => {
    localStorage.setItem(COL_ORDER_KEY, JSON.stringify(colOrder));
  }, [colOrder]);

  /* ── 컬럼 드래그 순서 변경 ── */
  const [dragColKey, setDragColKey] = useState<string | null>(null);
  const [dragOverColKey, setDragOverColKey] = useState<string | null>(null);

  const onColDragStart = useCallback((e: React.DragEvent, key: string) => {
    if (FIXED_POS_COLS.has(key)) { e.preventDefault(); return; }
    setDragColKey(key);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', key);
  }, []);
  const onColDragOver = useCallback((e: React.DragEvent, key: string) => {
    e.preventDefault();
    if (FIXED_POS_COLS.has(key)) return;
    setDragOverColKey(key);
  }, []);
  const onColDrop = useCallback((e: React.DragEvent, targetKey: string) => {
    e.preventDefault();
    const srcKey = dragColKey;
    if (!srcKey || srcKey === targetKey || FIXED_POS_COLS.has(targetKey)) { setDragColKey(null); setDragOverColKey(null); return; }
    setColOrder((prev) => {
      const arr = [...prev];
      const from = arr.indexOf(srcKey);
      const to = arr.indexOf(targetKey);
      if (from < 0 || to < 0) return prev;
      arr.splice(from, 1);
      arr.splice(to, 0, srcKey);
      return arr;
    });
    setDragColKey(null);
    setDragOverColKey(null);
  }, [dragColKey]);
  const onColDragEnd = useCallback(() => { setDragColKey(null); setDragOverColKey(null); }, []);

  const toggleColVisibility = useCallback((key: string) => {
    setHiddenCols((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key); else next.add(key);
      return next;
    });
  }, []);

  /** 고정 열 left offset 계산 (sticky) */
  const stickyLeft = useMemo(() => {
    const offsets: Record<string, number> = {};
    let left = 0;
    for (const c of visibleCols) {
      if (!STICKY_COLS.has(c.key)) break;
      offsets[c.key] = left;
      left += colWidths[c.key] || DEFAULT_COL_WIDTHS[c.key] || 100;
    }
    return offsets;
  }, [colWidths, visibleCols]);

  // sticky 열 style 사전 계산 (행 × 열마다 신규 객체 생성 방지)
  const stickyStyleByKey = useMemo(() => {
    const m: Record<string, React.CSSProperties> = {};
    for (const c of visibleCols) {
      if (STICKY_COLS.has(c.key)) {
        m[c.key] = { position: 'sticky', left: stickyLeft[c.key], zIndex: 2 };
      }
    }
    return m;
  }, [visibleCols, stickyLeft]);

  const [leftPaneW, setLeftPaneW] = useState<number>(() => {
    const v = parseInt(localStorage.getItem(PANE_WIDTH_KEY) || '', 10);
    return v >= 300 && v <= 2000 ? v : 820;
  });

  // 차트 scope 필터 (localStorage 영속화)
  type ChartScope = 'all' | 'group' | 'team' | 'personal';
  const CSP = 'pmtool.tasks.';
  const csGet = <T,>(k: string, fb: T): T => {
    try { const v = localStorage.getItem(CSP + k); return v == null ? fb : JSON.parse(v) as T; } catch { return fb; }
  };
  const csSet = (k: string, v: unknown) => {
    try { localStorage.setItem(CSP + k, JSON.stringify(v)); } catch {}
  };
  const [chartScope, setChartScope] = useState<ChartScope>(() => csGet<ChartScope>('chartScope', 'all'));
  // 복수 선택 (체크박스 형) — 기존 단일값 키와 호환을 위해 마이그레이션 처리
  const _migrateIds = (newKey: string, oldKey: string): number[] => {
    const ids = csGet<number[]>(newKey, [] as number[]);
    if (ids.length > 0) return ids;
    const old = csGet<number | null>(oldKey, null);
    if (old != null) {
      try { localStorage.removeItem(CSP + oldKey); } catch {}
      return [old];
    }
    return [];
  };
  const [chartScopeGroupIds, setChartScopeGroupIds] = useState<number[]>(() => _migrateIds('chartGroupIds', 'chartGroupId'));
  const [chartScopeTeamIds, setChartScopeTeamIds] = useState<number[]>(() => _migrateIds('chartTeamIds', 'chartTeamId'));
  const [chartScopeWorkerIds, setChartScopeWorkerIds] = useState<number[]>(() => _migrateIds('chartWorkerIds', 'chartWorkerId'));
  useEffect(() => { csSet('chartScope', chartScope); }, [chartScope]);
  useEffect(() => { csSet('chartGroupIds', chartScopeGroupIds); }, [chartScopeGroupIds]);
  useEffect(() => { csSet('chartTeamIds', chartScopeTeamIds); }, [chartScopeTeamIds]);
  useEffect(() => { csSet('chartWorkerIds', chartScopeWorkerIds); }, [chartScopeWorkerIds]);

  // 필터 — [v0.9.7_95] 모든 2행 툴바 필터를 localStorage 에 영속 저장
  const [search, setSearch] = useState<string>(() => csGet<string>('fSearch', ''));
  const ALL_STATUSES: TaskStatus[] = ['not-started', 'in-progress', 'completed', 'on-hold'];
  const [fStatuses, setFStatuses] = useState<TaskStatus[]>(() => csGet<TaskStatus[]>('fStatuses', ALL_STATUSES));
  const [fPriority, setFPriority] = useState<string>(() => csGet<string>('fPriority', ''));
  const [fAssignee, setFAssignee] = useState<string>(() => csGet<string>('fAssignee', ''));
  const [fStartFrom, setFStartFrom] = useState<string>(() => csGet<string>('fStartFrom', defaultStartFrom));
  const [fStartTo, setFStartTo] = useState<string>(() => csGet<string>('fStartTo', ''));
  const [fEndFrom, setFEndFrom] = useState<string>(() => csGet<string>('fEndFrom', ''));
  const [fEndTo, setFEndTo] = useState<string>(() => csGet<string>('fEndTo', ''));
  const [fHideParents, setFHideParents] = useState<boolean>(() => csGet<boolean>('hideParents', false));
  // [v0.9.8_5] 툴바 2줄 각각 접기/펴기 — localStorage 키 별도, 페이지 한정
  const [toolbar1Collapsed, setToolbar1Collapsed] = useState<boolean>(() => csGet<boolean>('hideToolbar1', false));
  const [toolbar2Collapsed, setToolbar2Collapsed] = useState<boolean>(() => csGet<boolean>('hideToolbar2', false));
  useEffect(() => { csSet('hideToolbar1', toolbar1Collapsed); }, [toolbar1Collapsed]);
  useEffect(() => { csSet('hideToolbar2', toolbar2Collapsed); }, [toolbar2Collapsed]);
  // "내 업무가 포함된 프로젝트의 모든 항목 보기" — 본인이 어디든 담당으로 들어간 root 프로젝트 + 그 자손 모두 노출
  const [showMyProjects, setShowMyProjects] = useState<boolean>(() => csGet<boolean>('showMyProjects', false));
  const [fOverdueOnly, setFOverdueOnly] = useState<boolean>(() => csGet<boolean>('fOverdueOnly', false));
  const [fMilestone, setFMilestone] = useState<boolean>(() => csGet<boolean>('fMilestone', false));
  useEffect(() => { csSet('fSearch', search); }, [search]);
  useEffect(() => { csSet('fStatuses', fStatuses); }, [fStatuses]);
  useEffect(() => { csSet('fPriority', fPriority); }, [fPriority]);
  useEffect(() => { csSet('fAssignee', fAssignee); }, [fAssignee]);
  useEffect(() => { csSet('fStartFrom', fStartFrom); }, [fStartFrom]);
  useEffect(() => { csSet('fStartTo', fStartTo); }, [fStartTo]);
  useEffect(() => { csSet('fEndFrom', fEndFrom); }, [fEndFrom]);
  useEffect(() => { csSet('fEndTo', fEndTo); }, [fEndTo]);
  useEffect(() => { csSet('hideParents', fHideParents); }, [fHideParents]);
  useEffect(() => { csSet('showMyProjects', showMyProjects); }, [showMyProjects]);
  useEffect(() => { csSet('fOverdueOnly', fOverdueOnly); }, [fOverdueOnly]);
  useEffect(() => { csSet('fMilestone', fMilestone); }, [fMilestone]);

  // URL 쿼리 파라미터로 프리셋 진입 (상단 요약 카드 클릭 대응)
  //   ?view=inprogress → 진행중만
  //   ?view=overdue    → 지연만
  // 이미 /tasks 에 있는 상태에서 재클릭 시에도 매번 반응하도록 view 값이 "있을 때마다" 적용 후 URL 정리
  const [searchParams, setSearchParams] = useSearchParams();
  const currentView = useViewStore((s) => s.view);
  useEffect(() => {
    const view = searchParams.get('view');
    if (!view) return;
    if (view === 'all') {
      // 전체 작업 → 모든 필터 리셋 (기본 상태=전체 상태 선택)
      setSearch(''); setFStatuses(ALL_STATUSES); setFPriority(''); setFAssignee('');
      setFStartFrom(defaultStartFrom); setFStartTo(''); setFEndFrom(''); setFEndTo('');
      setFOverdueOnly(false); setFMilestone(false);
    } else if (view === 'inprogress') {
      setSearch(''); setFPriority(''); setFAssignee('');
      setFStatuses(['in-progress']);
      setFOverdueOnly(false);
      setFMilestone(false);
      setFStartFrom(''); setFStartTo(''); setFEndFrom(''); setFEndTo('');
    } else if (view === 'overdue') {
      setSearch(''); setFPriority(''); setFAssignee('');
      setFOverdueOnly(true);
      setFStatuses(ALL_STATUSES);
      setFMilestone(false);
      setFStartFrom(''); setFStartTo(''); setFEndFrom(''); setFEndTo('');
    } else if (view === 'completed') {
      setSearch(''); setFPriority(''); setFAssignee('');
      setFStatuses(['completed']);
      setFOverdueOnly(false);
      setFMilestone(false);
      setFStartFrom(''); setFStartTo(''); setFEndFrom(''); setFEndTo('');
    }
    // URL 쿼리 즉시 정리 (동일 view 로 재진입 가능하도록)
    setSearchParams({}, { replace: true });
  }, [searchParams, setSearchParams, defaultStartFrom]);

  // ?edit=<id> 로 진입한 경우 해당 작업 수정 모달 자동 오픈
  // (tasks 가 로드된 후에 시도, 루트 컬럼 생성 전이면 한 번 더 시도됨)
  const editParam = searchParams.get('edit');
  useEffect(() => {
    if (!editParam) return;
    const id = Number(editParam);
    if (!Number.isFinite(id)) { setSearchParams({}, { replace: true }); return; }
    // tasks 가 아직 비어있으면 로드 완료를 기다림
    if (tasks.length === 0) return;
    const target = tasks.find((t) => t.id === id);
    if (target) {
      setSelectedId(id);
      setEditingTask(target);
      setShowModal(true);
    }
    // 한 번 처리 후 URL 정리
    setSearchParams({}, { replace: true });
  }, [editParam, tasks, setSearchParams]);

  // ?id=<id> 로 진입한 경우 해당 작업 선택 (수정 모달은 열지 않음)
  const idParam = searchParams.get('id');
  useEffect(() => {
    if (!idParam) return;
    const id = Number(idParam);
    if (!Number.isFinite(id)) { setSearchParams({}, { replace: true }); return; }
    if (tasks.length === 0) return;
    if (tasks.find((t) => t.id === id)) {
      setSelectedId(id);
    }
    setSearchParams({}, { replace: true });
  }, [idParam, tasks, setSearchParams]);

  // 모달
  const [editingTask, setEditingTask] = useState<Partial<Task> | null>(null);
  const [showModal, setShowModal] = useState(false);
  // v0.9.4_48: 파일 첨부 모달 제거됨
  // 공용 확인 대화상자 상태
  const [confirmOpts, setConfirmOpts] = useState<ConfirmOptions | null>(null);

  // 담당자 드롭다운 팝업
  const [asgnDD, setAsgnDD] = useState<{
    taskId: number;
    top: number;
    left: number;
    maxH?: number;
    draft: { workerId: number; hours: number; checked: boolean }[];
    search: string;
  } | null>(null);

  // 태그 드롭다운 팝업
  const [tagsDD, setTagsDD] = useState<{
    taskId: number;
    top: number;
    left: number;
    draft: string[];
    newTag: string;
  } | null>(null);

  // 진행률 인라인 편집
  const [progEdit, setProgEdit] = useState<{ taskId: number; value: string } | null>(null);
  // 인라인 작업명 편집 (새 행 추가 시)
  const [inlineEditId, setInlineEditId] = useState<number | null>(null);
  // [v0.9.7_177] 인라인 편집 중인 task ID 를 ref 로도 보관 — load() useCallback 클로저 안에서 최신 값 참조
  const inlineEditIdRef = useRef<number | null>(null);
  useEffect(() => { inlineEditIdRef.current = inlineEditId; }, [inlineEditId]);
  // 인라인 이름 편집 로컬 상태 (keystroke마다 전체 리렌더 방지)
  const [nameEdit, setNameEdit] = useState<{ taskId: number; value: string } | null>(null);
  // [v0.9.7_177] 인라인 작업명 편집 중인 task ID 도 ref 추적 — load() 가 그 task 를 제거하지 않도록 보호
  const nameEditRef = useRef<{ taskId: number; value: string } | null>(null);
  useEffect(() => { nameEditRef.current = nameEdit; }, [nameEdit]);
  // [v0.9.7_182] 빠른 + 클릭으로 인한 sortOrder 충돌 방지 — 단조증가 보장 ref
  //   stale state 로 같은 sortOrder 가 산출되어도 이 ref 가 더 큰 값을 강제 → 생성 순서대로 ASC 정렬 유지.
  const lastAssignedSortOrderRef = useRef<number>(0);
  // 인라인 선행작업 편집 로컬 상태
  const [predEdit, setPredEdit] = useState<{ taskId: number; value: string } | null>(null);

  // 행 드래그 이동
  const [dragState, setDragState] = useState<{ dragIdx: number; overIdx: number; overHalf: 'top' | 'bottom' } | null>(null);
  const dragRef = useRef<{ taskId: number; startY: number; treeIdx: number } | null>(null);

  // 오늘 날짜 — 렌더링당 1회만 계산 (행마다 new Date() 방지)
  const today = useMemo(() => fmtISO(new Date()), []);

  // 가상화: 보이는 행 범위만 렌더
  const [vRange, setVRange] = useState<[number, number]>([0, 60]);
  const vRangeRef = useRef<[number, number]>([0, 60]);
  const viewportHRef = useRef(800);
  // [v0.9.7_171] 신규 작업 생성 시 자동 포커스/플래시 — pending 으로 두면 effect 가 tree 갱신을 기다렸다가 스크롤
  const [pendingScrollTaskId, setPendingScrollTaskId] = useState<number | null>(null);
  const [flashTaskId, setFlashTaskId] = useState<number | null>(null);
  // [v0.9.7_176] recentlyCreatedRef 제거 — 브라우저 임시 보존으로 사용자간 sync 깨지는 문제 방지.
  //   create 후 load() 응답(DB 단일 진실원)이 setTasks 의 최종값. 필터 누락 시 토스트로 안내.

  // Refs
  const splitContainerRef = useRef<HTMLDivElement>(null);
  const leftPaneRef = useRef<HTMLDivElement>(null);
  const rightPaneRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const colResize = useRef<{ key: string; startX: number; startW: number } | null>(null);
  const paneDrag = useRef<{ startX: number; startW: number } | null>(null);
  const importInputRef = useRef<HTMLInputElement>(null);
  // [v0.9.7_87] 엑셀 내보내기 진행 중 로딩 오버레이
  const [exporting, setExporting] = useState(false);

  const handleExport = useCallback(async () => {
    setExporting(true);
    try {
      const all = await tasksApi.listAll().then((r) => r.items);
      const ws = await workersApi.list();
      exportToExcel(all, ws);
    } catch (e) {
      console.error(e);
      alert('엑셀 내보내기에 실패했습니다.');
    } finally {
      // 파일 저장 다이얼로그가 뜬 직후 약간의 여유를 둔 뒤 닫기 (즉시 닫으면 클릭 전 깜빡)
      setTimeout(() => setExporting(false), 300);
    }
  }, []);

  // [v0.9.7_85] 좌측 사이드바의 내보내기/가져오기 버튼 이벤트 수신
  useEffect(() => {
    const onExport = () => { if (activeSnapshotId == null) handleExport(); };
    const onImport = () => { if (activeSnapshotId == null) importInputRef.current?.click(); };
    window.addEventListener('pm:tasks-export', onExport);
    window.addEventListener('pm:tasks-import', onImport);
    return () => {
      window.removeEventListener('pm:tasks-export', onExport);
      window.removeEventListener('pm:tasks-import', onImport);
    };
  }, [handleExport, activeSnapshotId]);

  // [v0.9.7_107] 좌측 작업표/우측 간트 행 동기 hover — DOM 직접 토글 (React re-render 회피)
  const hoverRowSync = useCallback((id: number, on: boolean) => {
    if (typeof document === 'undefined') return;
    document.querySelectorAll(`[data-task-id="${id}"]`).forEach((el) => {
      if (on) el.classList.add('row-hover-sync');
      else el.classList.remove('row-hover-sync');
    });
  }, []);
  useEffect(() => {
    // 안전 — 컴포넌트 언마운트 시 잔재 클래스 제거
    return () => {
      document.querySelectorAll('.row-hover-sync').forEach((el) => el.classList.remove('row-hover-sync'));
    };
  }, []);

  const totalRef = useRef(0);

  // Persist settings
  useEffect(() => { localStorage.setItem(ZOOM_KEY, zoom); }, [zoom]);
  useEffect(() => { localStorage.setItem(SHOW_ARROWS_KEY, showArrows ? '1' : '0'); }, [showArrows]);
  useEffect(() => { localStorage.setItem(PANE_WIDTH_KEY, String(leftPaneW)); }, [leftPaneW]);
  useEffect(() => { localStorage.setItem(COL_WIDTH_KEY, JSON.stringify(colWidths)); }, [colWidths]);
  useEffect(() => { localStorage.setItem('pm_tool_hidden_roots_v1', JSON.stringify([...hiddenRoots])); }, [hiddenRoots]);
  // [v0.9.7_143] 로그인 후 첫 tasks 로드 시 1회만 자동 모두 접기 (sessionCollapsedCache===null 인 경우).
  //   페이지 이동 후 재진입 시에는 캐시된 상태 그대로 유지.
  useEffect(() => {
    if (initialCollapseAppliedRef.current) return;
    if (tasks.length === 0) return;
    const parents = new Set<number>();
    for (const t of tasks) if (t.parentId != null) parents.add(t.parentId);
    setCollapsed(parents);
    setSessionCollapsedCache(parents);
    initialCollapseAppliedRef.current = true;
  }, [tasks]);
  // collapsed 가 변할 때마다 모듈 캐시 갱신 — TasksPage 재마운트 시 복원됨
  useEffect(() => { setSessionCollapsedCache(collapsed); }, [collapsed]);

  // 좌우 패널 세로 스크롤 동기화 + 가상화 범위 갱신
  const syncingRef = useRef(false);
  const treeLenRef = useRef(0);
  useEffect(() => {
    const lp = leftPaneRef.current;
    const rp = rightPaneRef.current;
    if (!lp) return;

    // 가상화: 뷰포트 높이 추적
    const obs = new ResizeObserver((entries) => {
      viewportHRef.current = entries[0].contentRect.height;
      updateVRange(lp.scrollTop);
    });
    obs.observe(lp);

    const OVERSCAN = 30; // [perf v0.9.6_93] D. 15→30 — 스크롤 시 새 행 그리는 빈도 ↓
    const updateVRange = (st: number) => {
      const vh = viewportHRef.current;
      const treeLen = treeLenRef.current;
      const newStart = Math.max(0, Math.floor(st / ROW_H) - OVERSCAN);
      const newEnd = Math.min(treeLen, Math.ceil((st + vh) / ROW_H) + OVERSCAN);
      if (newStart !== vRangeRef.current[0] || newEnd !== vRangeRef.current[1]) {
        vRangeRef.current = [newStart, newEnd];
        setVRange([newStart, newEnd]);
      }
    };

    let rafPending = false;
    const onScroll = (src: HTMLElement, dst: HTMLElement | null) => () => {
      // 스크롤 동기화
      if (dst && !syncingRef.current) {
        syncingRef.current = true;
        dst.scrollTop = src.scrollTop;
        syncingRef.current = false;
      }
      // 가상화 범위 갱신 (rAF 디바운스)
      if (!rafPending) {
        rafPending = true;
        requestAnimationFrame(() => {
          rafPending = false;
          updateVRange(lp.scrollTop);
        });
      }
    };

    const lSync = onScroll(lp, rp);
    const rSync = rp ? onScroll(rp, lp) : null;
    lp.addEventListener('scroll', lSync, { passive: true });
    if (rp && rSync) rp.addEventListener('scroll', rSync, { passive: true });

    // 초기 범위 계산
    updateVRange(lp.scrollTop);

    return () => {
      lp.removeEventListener('scroll', lSync);
      if (rp && rSync) rp.removeEventListener('scroll', rSync);
      obs.disconnect();
    };
  }, [loading, tasks.length, showGantt]);

  const buildFilter = useCallback((): TaskFilter => {
    // 상단 카드 프리셋 뷰(진행중/지연/완료) 에서는 include_descendants 를 끔
    // — 완료된 형제 등 불필요 노출 방지, 카드 요약 숫자와 근접 매칭
    const isPreset = currentView === 'inprogress' || currentView === 'overdue' || currentView === 'completed';
    return {
      search: search.trim() || undefined,
      // status 는 클라이언트 후처리(dateScopedTasks) 에서 leaf 기준으로 적용
      priority: fPriority || undefined,
      assignee: fAssignee || undefined,
      start_from: fStartFrom || undefined,
      start_to: fStartTo || undefined,
      end_from: fEndFrom || undefined,
      end_to: fEndTo || undefined,
      // hide_completed / overdue / milestone 은 클라이언트 측 후처리(finalTasks) 에서 적용
      // — 노출된 트리에 일관성 있게 작용시키기 위함
      include_ancestors: true,
      include_descendants: !isPreset,
      exclude_roots: hiddenRoots.size > 0 ? [...hiddenRoots].join(',') : undefined,
      include_incomplete: true,
      // limit: listAll 내부 페이징 사용 → 별도 limit 불필요
    };
  }, [search, fPriority, fAssignee, fStartFrom, fStartTo, fEndFrom, fEndTo, hiddenRoots, currentView]);

  const initialLoaded = useRef(false);
  // [v0.9.7_181] load() race 해결용 monotonic 카운터 — 최신 요청 응답만 setTasks 적용
  const loadReqIdRef = useRef(0);
  const load = useCallback(async () => {
    // 스냅샷 모드에서는 라이브 reload 차단 (스냅샷 데이터 보존)
    if (activeSnapshotId != null) return;
    const myReqId = ++loadReqIdRef.current;
    const mainFilter = buildFilter();
    const cacheKey = makeCacheKey(mainFilter, user?.id);

    // [perf v0.9.6_82/88] SWR + version 단축: 캐시 version 동일 시 fetch skip
    let cached: Awaited<ReturnType<typeof loadCache>> = null;
    if (!initialLoaded.current) {
      cached = await loadCache(cacheKey);
      if (cached && cached.items.length > 0) {
        setTasks(cached.items);
        setAllRootProjects(cached.items.filter((t) => t.parentId == null));
        totalRef.current = cached.total;
        initialLoaded.current = true;
        setLoading(false);
      } else {
        setLoading(true);
      }
    }

    // version 먼저 체크 — 캐시와 동일하면 fetch skip
    if (cached) {
      try {
        const currentVer = await tasksApi.version();
        if (currentVer && cached.version === currentVer) {
          setLoading(false);
          return;
        }
      } catch { /* version 실패 → fetch 진행 */ }
    }

    try {
      const [r, ver] = await Promise.all([
        tasksApi.listAll({ ...mainFilter, slim: true }),
        tasksApi.version().catch(() => null),
      ]);
      // [v0.9.7_131] 이전: id 만 비교하던 sameAsCached 가 nameColor 등 중간 row 의 필드 변경을 무시 → 화면 미반영 버그
      //   이제 fetch 가 일어났다는 것은 server version 이 바뀌었다는 뜻이므로 항상 setTasks 적용 (skip 제거)
      // [v0.9.7_176] 브라우저 임시 보존(merge) 로직 제거 — DB(r.items) 가 단일 진실원, 사용자간 sync 보장
      // [v0.9.7_181] race 가드 — 이 응답이 가장 최신 load 가 아니면 stale 로 판단해 setTasks 스킵.
      //   여러 create/delete 의 fire-and-forget load 가 race 할 때 더 오래된 응답이 화면을 잠시 되돌리는 현상 방지.
      if (myReqId !== loadReqIdRef.current) {
        setLoading(false);
        return;
      }
      // [v0.9.7_177] 인라인 편집 중인 task 만 예외 — 현재 편집중인 row 가 r.items 에 없으면 unmount 로 입력 손실 발생 →
      //   편집 중 한정으로 그 task 만 현재 state 에서 유지 (blur/Enter 후 patchTask 가 DB 저장하면 다음 load 부터 정상 sync).
      setTasks((cur) => {
        // 인라인 편집 중인 task ID 모음 (inlineEditId 또는 작업명 input 포커스 중)
        const editIds = new Set<number>();
        if (inlineEditIdRef.current != null) editIds.add(inlineEditIdRef.current);
        if (nameEditRef.current?.taskId != null) editIds.add(nameEditRef.current.taskId);
        if (editIds.size === 0) return r.items;
        const apiIds = new Set(r.items.map((t) => t.id));
        const protectedItems: Task[] = [];
        for (const eid of editIds) {
          if (!apiIds.has(eid)) {
            const pt = cur.find((t) => t.id === eid);
            if (pt) protectedItems.push(pt);
          }
        }
        if (protectedItems.length === 0) return r.items;
        return [...protectedItems, ...r.items];
      });
      const roots = r.items.filter((t) => t.parentId == null);
      setAllRootProjects(roots);
      totalRef.current = r.total;
      initialLoaded.current = true;
      void saveCache(cacheKey, ver ?? '', r);
    } finally {
      setLoading(false);
    }
  }, [buildFilter, activeSnapshotId, user?.id]);

  useEffect(() => {
    workersApi.list().then(setWorkers).catch(() => setWorkers([]));
    orgsApi.list().then(setOrgs).catch(() => setOrgs([]));
    snapshotsApi.list().then(setSnapshots).catch(() => setSnapshots([]));
    // v0.9.4_48: 파일 첨부 기능 제거 — attCounts 로더 비활성
  }, []);

  // 차트 toolbar scope picker — 비관리자 첫 로그인 시 권한·소속 기반 cascade 초기 선택
  // 그룹장: 그룹만 / 팀장: 그룹+팀 / 팀원: 그룹+팀+본인
  const chartScopeRoleApplied = useRef(false);
  useEffect(() => {
    if (chartScopeRoleApplied.current || !user) return;
    if (effectiveRole === 'admin') {
      chartScopeRoleApplied.current = true;
      return;
    }
    if (orgs.length === 0 || workers.length === 0) return; // orgs / workers 로드 대기
    // 자기 그룹 root 찾기 (root 직전 노드)
    const orgMap = new Map(orgs.map((o) => [o.id, o] as const));
    let groupRootId: number | null = null;
    if (user.orgId) {
      let cur = orgMap.get(user.orgId);
      const seen = new Set<number>();
      while (cur && !seen.has(cur.id)) {
        seen.add(cur.id);
        const parent = cur.parentId ? orgMap.get(cur.parentId) : undefined;
        if (!parent || parent.parentId == null) { groupRootId = cur.id; break; }
        cur = parent;
      }
    }
    // group root 의 자손 org/worker 미리 계산용 헬퍼 (loose: 함수형 inline)
    const collectDesc = (rootId: number): Set<number> => {
      const result = new Set<number>([rootId]);
      const byParent = new Map<number, number[]>();
      for (const o of orgs) {
        if (o.parentId != null) {
          const arr = byParent.get(o.parentId) || [];
          arr.push(o.id); byParent.set(o.parentId, arr);
        }
      }
      const stack = [rootId];
      while (stack.length) {
        const cur = stack.pop()!;
        for (const c of byParent.get(cur) || []) {
          if (!result.has(c)) { result.add(c); stack.push(c); }
        }
      }
      return result;
    };
    if (effectiveRole === 'group-leader') {
      // 소속 그룹 + 이하 팀/팀원 모두 (본인 포함)
      if (groupRootId != null) {
        const groupDesc = collectDesc(groupRootId);
        const teamIds = [...groupDesc].filter((id) => id !== groupRootId);
        const wkIds = workers.filter((w) => w.orgId != null && groupDesc.has(w.orgId)).map((w) => w.id);
        setChartScopeGroupIds([groupRootId]);
        setChartScopeTeamIds(teamIds);
        setChartScopeWorkerIds(wkIds);
      } else {
        setChartScopeGroupIds([]); setChartScopeTeamIds([]); setChartScopeWorkerIds([user.id]);
      }
    } else if (effectiveRole === 'team-leader') {
      // 소속 그룹/팀 + 팀원 모두
      if (user.orgId != null) {
        const teamDesc = collectDesc(user.orgId);
        const wkIds = workers.filter((w) => w.orgId != null && teamDesc.has(w.orgId)).map((w) => w.id);
        setChartScopeGroupIds(groupRootId != null ? [groupRootId] : []);
        setChartScopeTeamIds([user.orgId]);
        setChartScopeWorkerIds(wkIds);
      } else {
        setChartScopeGroupIds(groupRootId != null ? [groupRootId] : []);
        setChartScopeTeamIds([]); setChartScopeWorkerIds([user.id]);
      }
    } else {
      // 팀원: 소속 그룹/팀/본인
      setChartScopeGroupIds(groupRootId != null ? [groupRootId] : []);
      setChartScopeTeamIds(user.orgId != null ? [user.orgId] : []);
      setChartScopeWorkerIds([user.id]);
    }
    chartScopeRoleApplied.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, effectiveRole, orgs, workers]);

  // 스냅샷 액션
  const reloadSnapshots = useCallback(() => {
    snapshotsApi.list().then(setSnapshots).catch(() => {});
  }, []);
  const openCreateSnapshot = useCallback(() => setSnapshotPromptOpen(true), []);
  const submitCreateSnapshot = useCallback(async (name: string) => {
    setSnapshotPromptOpen(false);
    if (!name || !name.trim()) return;
    try {
      await snapshotsApi.create({ name: name.trim(), createdBy: user?.name || user?.loginId || '' });
      reloadSnapshots();
      setSnapshotAlert({ message: '스냅샷 보관 완료' });
    } catch (e) {
      setSnapshotAlert({ message: '보관 실패: ' + (e instanceof Error ? e.message : String(e)), variant: 'danger' });
    }
  }, [user, reloadSnapshots]);
  const exitSnapshot = useCallback(() => {
    setActiveSnapshotId(null);
    setSnapshotTasks(null);
    initialLoaded.current = false; // 라이브 데이터 재로드 트리거
  }, []);
  const enterSnapshot = useCallback(async (id: number) => {
    try {
      const data = await snapshotsApi.getTasks(id);
      setSnapshotTasks(data.items as unknown as Task[]);
      setActiveSnapshotId(id);
      setTasks(data.items as unknown as Task[]);
    } catch (e) {
      setSnapshotAlert({ message: '스냅샷 로드 실패: ' + (e instanceof Error ? e.message : String(e)), variant: 'danger' });
    }
  }, []);
  const confirmDeleteSnapshot = useCallback((id: number) => setSnapshotConfirmDelete(id), []);
  const doDeleteSnapshot = useCallback(async () => {
    const id = snapshotConfirmDelete;
    setSnapshotConfirmDelete(null);
    if (id == null) return;
    try {
      await snapshotsApi.remove(id);
      if (activeSnapshotId === id) exitSnapshot();
      reloadSnapshots();
    } catch (e) {
      setSnapshotAlert({ message: '삭제 실패: ' + (e instanceof Error ? e.message : String(e)), variant: 'danger' });
    }
  }, [snapshotConfirmDelete, activeSnapshotId, exitSnapshot, reloadSnapshots]);

  useEffect(() => {
    const t = setTimeout(() => load(), 250);
    return () => clearTimeout(t);
  }, [load]);

  const { refresh: manualRefresh, refreshing } = useAutoRefresh(load, 10000, tasksApi.version);

  const handleImportFile = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    const ok = confirm(
      '⚠ 엑셀 가져오기 주의사항\n\n'
      + '1. 기존 모든 작업 및 사용자 데이터가 삭제되고\n'
      + '   엑셀 파일 내용으로 완전히 대체됩니다.\n\n'
      + '2. 엑셀 파일은 내보내기와 동일한 구조여야 합니다.\n'
      + '   · 시트: "작업", "사용자"\n'
      + '   · 상태: not-started / in-progress / completed / on-hold\n'
      + '   · 우선순위: low / medium / high\n'
      + '   · 담당자: 이름(시간h) 형식 (예: 홍길동(4h), 김철수(8h))\n\n'
      + '3. 이 작업은 되돌릴 수 없습니다.\n'
      + '   필요 시 먼저 "내보내기"로 백업하세요.\n\n'
      + '계속하시겠습니까?'
    );
    if (!ok) return;
    try {
      const res = await importFromExcel(f);
      alert(`엑셀 가져오기 완료\n\n사용자: ${res.workersCreated}명\n작업: ${res.tasksCreated}건`);
      window.dispatchEvent(new CustomEvent('pm:tasks-changed'));
      await load();
    } catch (err) {
      console.error(err);
      alert('엑셀 가져오기 실패\n\n파일 형식이 올바르지 않거나 시트명이 다릅니다.\n내보내기한 파일과 동일한 구조인지 확인해 주세요.');
    }
  }, [load]);

  // 불러오기 이벤트
  useEffect(() => {
    const onImport = () => importInputRef.current?.click();
    window.addEventListener('pm:import', onImport);
    return () => { window.removeEventListener('pm:import', onImport); };
  }, []);

  useEffect(() => {
    let skip = false;
    const onChange = () => {
      if (selfTriggered.current) { selfTriggered.current = false; return; }
      if (!skip) { skip = true; load().finally(() => { skip = false; }); }
    };
    window.addEventListener('pm:tasks-changed', onChange);
    return () => window.removeEventListener('pm:tasks-changed', onChange);
  }, [load]);

  // Pane drag + col resize — ref-based to avoid re-render per mousemove
  const rafId = useRef(0);
  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      if (!paneDrag.current && !colResize.current) return;
      cancelAnimationFrame(rafId.current);
      rafId.current = requestAnimationFrame(() => {
        if (paneDrag.current) {
          const dx = e.clientX - paneDrag.current.startX;
          const w = Math.max(300, Math.min(2000, paneDrag.current.startW + dx));
          setLeftPaneW(w);
        } else if (colResize.current) {
          const dx = e.clientX - colResize.current.startX;
          const w = Math.max(30, colResize.current.startW + dx);
          setColWidths((cw) => ({ ...cw, [colResize.current!.key]: w }));
        }
      });
    };
    const onUp = () => {
      cancelAnimationFrame(rafId.current);
      if (paneDrag.current) {
        paneDrag.current = null;
        document.body.classList.remove('col-resizing');
        document.body.style.cursor = '';
      }
      if (colResize.current) {
        colResize.current = null;
        document.body.classList.remove('col-resizing');
        document.body.style.cursor = '';
      }
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      cancelAnimationFrame(rafId.current);
    };
  }, []);

  const startPaneDrag = (e: React.MouseEvent) => {
    paneDrag.current = { startX: e.clientX, startW: leftPaneW };
    document.body.style.cursor = 'col-resize';
    e.preventDefault();
  };
  const startColResize = (e: React.MouseEvent, key: string) => {
    e.stopPropagation();
    e.preventDefault();
    colResize.current = {
      key,
      startX: e.clientX,
      startW: colWidths[key] || DEFAULT_COL_WIDTHS[key] || 100,
    };
    document.body.style.cursor = 'col-resize';
  };

  const taskById = useMemo(() => {
    const m = new Map<number, Task>();
    for (const t of tasks) m.set(t.id, t);
    return m;
  }, [tasks]);
  // [v0.9.7_189] 작업ID → 최상위(root) 작업명 — 상위 숨기기 모드에서 "작업명 / 최상위작업명" 표시용.
  //   원본 tasks 의 parentId 체인을 사용해 root 까지 탐색 (메모이즈, 순환 방지).
  const rootNameByTaskId = useMemo(() => {
    const m = new Map<number, string>();
    const byId = new Map<number, Task>();
    for (const t of tasks) byId.set(t.id, t);
    for (const t of tasks) {
      let cur: Task | undefined = t;
      const seen = new Set<number>();
      while (cur && cur.parentId != null && !seen.has(cur.id)) {
        seen.add(cur.id);
        const p = byId.get(cur.parentId);
        if (!p) break;
        cur = p;
      }
      if (cur) m.set(t.id, cur.name);
    }
    return m;
  }, [tasks]);
  const workerById = useMemo(() => {
    const m = new Map<number, Worker>();
    for (const w of workers) m.set(w.id, w);
    return m;
  }, [workers]);

  /* ── 역할 기반 조회 필터링 ── "같은 그룹(GenAMS개발그룹 등) 하위 전체" 범위 적용 */
  const visibleWorkerIds = useMemo<Set<number> | null>(() => {
    if (!user) return new Set();
    if (user.authRole === 'admin' || user.role === '관리자' || user.role === '대표이사' || user.role === 'Admin') return null;
    // 1) 사용자의 "그룹 레벨" 조직 찾기 (경영진 바로 아래 = 그룹)
    const orgMap = new Map(orgs.map((o) => [o.id, o] as const));
    let groupOrgId: number | null = null;
    if (user.orgId) {
      let cur = orgMap.get(user.orgId);
      const seen = new Set<number>();
      while (cur && !seen.has(cur.id)) {
        seen.add(cur.id);
        const parent = cur.parentId ? orgMap.get(cur.parentId) : undefined;
        // 부모가 없거나 부모가 루트(경영진)면 cur 이 그룹 레벨
        if (!parent || parent.parentId == null) { groupOrgId = cur.id; break; }
        cur = parent;
      }
    }
    // 2) 그룹 + 모든 자손 조직 ids
    const orgIds = new Set<number>();
    if (groupOrgId != null) {
      orgIds.add(groupOrgId);
      let changed = true;
      while (changed) {
        changed = false;
        for (const o of orgs) if (o.parentId && orgIds.has(o.parentId) && !orgIds.has(o.id)) { orgIds.add(o.id); changed = true; }
      }
    }
    // 3) 해당 조직 소속 워커
    const ids = new Set<number>();
    for (const w of workers) if (w.orgId && orgIds.has(w.orgId)) ids.add(w.id);
    ids.add(user.id);
    return ids;
  }, [user, workers, orgs]);

  /** 수정 가능한 사용자 ID 집합 (null = 모두 수정 가능) — 권한 정책
   *   - admin / 그룹장 / 팀장 → null (모든 업무 수정 가능)
   *   - 그 외(팀원) → 본인만. (root 또는 조상 체인 내 본인 담당 작업은 자손까지 자동으로 편집 허용 — editableTaskIds 의 ancestor 체크로 처리)
   */
  const editableWorkerIds = useMemo<Set<number> | null>(() => {
    if (!user) return new Set();
    if (effectiveRole === 'admin' || effectiveRole === 'group-leader' || effectiveRole === 'team-leader') return null;
    return new Set<number>([user.id]);
  }, [user, effectiveRole]);

  /** 수정 가능한 작업 ID 집합 (pre-computed) */
  const editableTaskIds = useMemo(() => {
    // 스냅샷(보관) 모드: 모두 read-only
    if (activeSnapshotId != null) return new Set<number>();
    if (!editableWorkerIds) return null; // null = admin, 모두 편집 가능
    const result = new Set<number>();
    // editableWorkerIds.size === 0 이어도(=조직 미지정) 담당자 없는 작업은 편집 가능하게 계속 진행
    for (const t of tasks) {
      const assigns = t.assignments || [];
      // 담당자 없는 작업: 누구나(로그인 사용자) 편집 가능 — 작업 효율을 위해 공용 권한
      if (assigns.length === 0) {
        result.add(t.id);
        continue;
      }
      // 본인/같은 그룹 담당자가 직접 배정된 경우
      if (assigns.some(a => editableWorkerIds.has(a.workerId))) {
        result.add(t.id);
        continue;
      }
      // 조상 체인에 같은 그룹 담당자가 있는 경우 (= 최상위 담당자가 같은 그룹 소속이면 하위 전체 편집 가능)
      let parentId = t.parentId;
      const seen = new Set<number>();
      while (parentId != null) {
        if (seen.has(parentId)) break;
        seen.add(parentId);
        const parent = taskById.get(parentId);
        if (!parent) break;
        const pAssigns = parent.assignments || [];
        if (pAssigns.some(a => editableWorkerIds.has(a.workerId))) {
          result.add(t.id);
          break;
        }
        parentId = parent.parentId;
      }
    }
    return result;
  }, [editableWorkerIds, tasks, taskById, activeSnapshotId]);

  /* ── 공유 부모→자식 맵 (filteredTasks + computedProgress 공용) ── */
  const childrenOfMap = useMemo(() => {
    const m = new Map<number | null, Task[]>();
    for (const t of tasks) {
      const pid = t.parentId ?? null;
      const arr = m.get(pid) || [];
      arr.push(t);
      m.set(pid, arr);
    }
    return m;
  }, [tasks]);

  /* [v0.9.7_102] task id → 최상위 root id + 그룹 색 인덱스 (간트 박스 묶음) */
  const { rootIdByTaskId, rootGroupIdxByTaskId } = useMemo(() => {
    const rootCache = new Map<number, number>();
    const taskMap = new Map<number, Task>();
    for (const t of tasks) taskMap.set(t.id, t);
    const getRoot = (id: number): number => {
      const c = rootCache.get(id);
      if (c != null) return c;
      let cur = taskMap.get(id);
      let last = id;
      const seen = new Set<number>();
      while (cur && cur.parentId != null) {
        if (seen.has(cur.id)) break;
        seen.add(cur.id);
        last = cur.parentId;
        cur = taskMap.get(cur.parentId);
      }
      rootCache.set(id, last);
      return last;
    };
    const roots = tasks.filter((t) => (t.parentId ?? null) === null)
      .sort((a, b) => a.sortOrder - b.sortOrder);
    const rootIdxMap = new Map<number, number>();
    roots.forEach((r, i) => rootIdxMap.set(r.id, i));
    const rootIdByTaskId = new Map<number, number>();
    const rootGroupIdxByTaskId = new Map<number, number>();
    for (const t of tasks) {
      const rid = getRoot(t.id);
      rootIdByTaskId.set(t.id, rid);
      const gi = rootIdxMap.get(rid);
      if (gi != null) rootGroupIdxByTaskId.set(t.id, gi % 6);
    }
    return { rootIdByTaskId, rootGroupIdxByTaskId };
  }, [tasks]);

  const filteredTasks = useMemo(() => {
    if (!visibleWorkerIds) return tasks; // admin 등 전체 표시
    // 루트 탐색 경로 전체를 캐싱하여 중복 조상 순회 제거 (O(n) 가까이 수렴)
    const rootIdCache = new Map<number, number>();
    const getRootId = (id: number): number => {
      const hit = rootIdCache.get(id);
      if (hit != null) return hit;
      let cur = taskById.get(id);
      const path: number[] = [];
      const seen = new Set<number>();
      while (cur && cur.parentId != null) {
        if (seen.has(cur.id)) break; // 순환 참조 방지
        seen.add(cur.id);
        path.push(cur.id);
        cur = taskById.get(cur.parentId);
      }
      const rid = cur?.id ?? id;
      rootIdCache.set(id, rid);
      for (const pid of path) rootIdCache.set(pid, rid);
      return rid;
    };
    // 매칭되는 작업이 속한 루트 프로젝트 찾기
    //  - 같은 그룹 소속 담당자가 배정된 경우
    //  - 담당자가 전혀 없는 작업(공용) — 모든 로그인 사용자가 볼 수 있도록
    const visibleRootIds = new Set<number>();
    // 루트별 "조상 체인 중 어떤 담당자라도 있는지" 캐시
    const hasAnyAssignmentInChain = new Map<number, boolean>();
    const chainHasAssign = (id: number): boolean => {
      if (hasAnyAssignmentInChain.has(id)) return hasAnyAssignmentInChain.get(id)!;
      let cur = taskById.get(id);
      const seen = new Set<number>();
      while (cur) {
        if (seen.has(cur.id)) break;
        seen.add(cur.id);
        if ((cur.assignments || []).length > 0) { hasAnyAssignmentInChain.set(id, true); return true; }
        if (cur.parentId == null) break;
        cur = taskById.get(cur.parentId);
      }
      hasAnyAssignmentInChain.set(id, false);
      return false;
    };
    for (const t of tasks) {
      const assigns = t.assignments || [];
      if (assigns.some((a) => visibleWorkerIds.has(a.workerId))) {
        visibleRootIds.add(getRootId(t.id));
      } else if (assigns.length === 0 && !chainHasAssign(t.id)) {
        // 본인·조상 모두 담당자 없음 → 공용 작업
        visibleRootIds.add(getRootId(t.id));
      }
    }
    // 해당 루트 프로젝트의 모든 하위 포함
    const result = new Set<number>();
    const collect = (id: number) => {
      if (result.has(id)) return; // 순환 참조 방지
      result.add(id);
      for (const child of childrenOfMap.get(id) || []) collect(child.id);
    };
    for (const rootId of visibleRootIds) collect(rootId);
    return tasks.filter((t) => result.has(t.id));
  }, [tasks, visibleWorkerIds, taskById, childrenOfMap]);

  /* ── 상위 카테고리 진행률 자동 집계 (공유 childrenOfMap 사용) ── */
  const computedProgress = useMemo(() => {
    const cp = new Map<number, number>();
    const visiting = new Set<number>(); // 순환 참조 방지
    const calc = (id: number): number => {
      if (cp.has(id)) return cp.get(id)!;
      if (visiting.has(id)) return 0; // 순환 감지 시 0 반환
      visiting.add(id);
      const children = childrenOfMap.get(id) || [];
      if (children.length === 0) {
        const t = taskById.get(id);
        const p = t?.progress ?? 0;
        cp.set(id, p);
        visiting.delete(id);
        return p;
      }
      let totalW = 0, wSum = 0;
      for (const child of children) {
        if (child.isDivider) continue; // 구분선은 진행률 집계 제외
        const childProg = calc(child.id);
        const s = parseISO(child.start);
        const e = parseISO(child.end);
        const days = s && e ? Math.max(1, diffDays(s, e) + 1) : 1;
        totalW += days;
        wSum += days * childProg;
      }
      const result = totalW > 0 ? Math.round(wSum / totalW) : 0;
      cp.set(id, result);
      visiting.delete(id);
      return result;
    };
    for (const t of tasks) calc(t.id);
    return cp;
  }, [tasks, taskById, childrenOfMap]);

  // [v0.9.7_152] 정책 B — effectiveStatus 를 자식 status 기반으로 산출 (가중평균/반올림 무관)
  //   모든 비-구분선 자식의 status === 'completed' 일 때만 부모 completed.
  //   하나라도 미완료면 progress 값이 99.x 로 반올림되어 100% 가 되어도 'in-progress' 유지.
  //   재귀 (메모이즈) + 순환 방지.
  const effectiveStatusMap = useMemo(() => {
    const m = new Map<number, TaskStatus>();
    const visiting = new Set<number>();
    const calc = (id: number): TaskStatus => {
      if (m.has(id)) return m.get(id)!;
      if (visiting.has(id)) return 'not-started';
      visiting.add(id);
      const t = taskById.get(id);
      if (!t) { visiting.delete(id); return 'not-started'; }
      const kids = (childrenOfMap.get(id) || []).filter((c) => !c.isDivider);
      if (kids.length === 0) {
        m.set(id, t.status as TaskStatus);
        visiting.delete(id);
        return t.status as TaskStatus;
      }
      let allCompleted = true;
      let anyTouched = false;
      for (const ch of kids) {
        const cs = calc(ch.id);
        if (cs !== 'completed') allCompleted = false;
        if (cs !== 'not-started') anyTouched = true;
        // progress > 0 도 진행중으로 간주 — leaf 가 progress 만 입력된 케이스
        if ((ch.progress ?? 0) > 0) anyTouched = true;
      }
      const result: TaskStatus = allCompleted
        ? 'completed'
        : (anyTouched ? 'in-progress' : (t.status as TaskStatus));
      m.set(id, result);
      visiting.delete(id);
      return result;
    };
    for (const t of tasks) calc(t.id);
    return m;
  }, [tasks, taskById, childrenOfMap]);

  // 루트 프로젝트 상태 캐시 업데이트: 자식 데이터가 있는 (숨기지 않은) 프로젝트만 갱신
  useEffect(() => {
    for (const t of allRootProjects) {
      const kids = childrenOfMap.get(t.id);
      if (kids && kids.length > 0) {
        // [v0.9.7_152] effectiveStatusMap 사용 (status 기반 판정)
        const next = effectiveStatusMap.get(t.id) ?? (t.status as TaskStatus);
        if (rootStatusCache.current.get(t.id) !== next) {
          rootStatusCache.current.set(t.id, next);
        }
      } else if (!rootStatusCache.current.has(t.id)) {
        // 캐시에 없으면 raw status 저장
        rootStatusCache.current.set(t.id, t.status as TaskStatus);
      }
      // 캐시에 이미 있고 자식 데이터가 없으면 → 기존 캐시값 유지 (숨김된 프로젝트)
    }
  }, [allRootProjects, effectiveStatusMap, childrenOfMap]);

  // 프리셋 뷰 추가 클라이언트 필터 — 카드 요약 숫자와 정확히 일치시키기 위함
  //  - 진행중: root 의 computedProgress ∈ (0, 100) 인 root 만 허용 (요약 정의와 동일)
  //  - 지연/완료: include_descendants=false 로 이미 축소됨
  const presetFilteredTasks = useMemo(() => {
    if (currentView !== 'inprogress') return filteredTasks;
    const inProgressRootIds = new Set<number>();
    for (const t of filteredTasks) {
      if (t.parentId == null) {
        // [v0.9.7_152] 진행중 = effectiveStatus 가 'in-progress' 인 root
        const es = effectiveStatusMap.get(t.id) ?? (t.status as TaskStatus);
        if (es === 'in-progress') inProgressRootIds.add(t.id);
      }
    }
    // root + leaf 도 함께 — leaf 는 이미 필터로 in-progress 만 남아있고, 그 조상들
    return filteredTasks.filter((t) => {
      if (t.parentId == null) return inProgressRootIds.has(t.id);
      // 비-루트: 루트가 허용된 경우에만 남김 (tree 일관성 보장)
      // 루트 조상 찾기
      let cur: typeof t | undefined = t;
      const seen = new Set<number>();
      while (cur && cur.parentId != null) {
        if (seen.has(cur.id)) break;
        seen.add(cur.id);
        cur = taskById.get(cur.parentId);
      }
      return cur ? inProgressRootIds.has(cur.id) : false;
    });
  }, [filteredTasks, currentView, effectiveStatusMap, taskById]);

  // (페이지네이션 제거 — v0.9.5_9) 가상 스크롤(vRange)로 전체 트리를 직접 렌더

  // 차트 scope 필터 — 'all' 외에는 매칭 작업 + 그 root 만 (중간 부모는 숨김)
  const chartDescOrgIds = useCallback((rootId: number): Set<number> => {
    const result = new Set<number>([rootId]);
    const byParent = new Map<number, number[]>();
    for (const o of orgs) {
      if (o.parentId != null) {
        const arr = byParent.get(o.parentId) || [];
        arr.push(o.id); byParent.set(o.parentId, arr);
      }
    }
    const stack = [rootId];
    while (stack.length) {
      const cur = stack.pop()!;
      for (const c of byParent.get(cur) || []) {
        if (!result.has(c)) { result.add(c); stack.push(c); }
      }
    }
    return result;
  }, [orgs]);

  // 그룹/팀 옵션 (toolbar 드롭다운)
  const chartGroupOrgs = useMemo(() => {
    const top = orgs.find((o) => o.parentId == null);
    if (!top) return orgs;
    return orgs.filter((o) => o.parentId === top.id);
  }, [orgs]);
  const chartTeamOrgs = useMemo(() => {
    if (chartScopeGroupIds.length > 0) {
      const ids = new Set<number>();
      for (const gid of chartScopeGroupIds) {
        for (const x of chartDescOrgIds(gid)) ids.add(x);
        ids.delete(gid);
      }
      return orgs.filter((o) => ids.has(o.id));
    }
    const top = orgs.find((o) => o.parentId == null);
    const groupSet = new Set(orgs.filter((o) => o.parentId === top?.id).map((o) => o.id));
    return orgs.filter((o) => o.id !== top?.id && !groupSet.has(o.id));
  }, [orgs, chartScopeGroupIds, chartDescOrgIds]);
  const chartScopeWorkerOptions = useMemo(() => {
    if (chartScopeTeamIds.length > 0) {
      const ids = new Set<number>();
      for (const tid of chartScopeTeamIds) for (const x of chartDescOrgIds(tid)) ids.add(x);
      return workers.filter((w) => w.orgId != null && ids.has(w.orgId));
    }
    if (chartScopeGroupIds.length > 0) {
      const ids = new Set<number>();
      for (const gid of chartScopeGroupIds) for (const x of chartDescOrgIds(gid)) ids.add(x);
      return workers.filter((w) => w.orgId != null && ids.has(w.orgId));
    }
    return workers;
  }, [workers, chartScopeGroupIds, chartScopeTeamIds, chartDescOrgIds]);

  // 계층 cascade: 상위 조직(체크) → 하위 조직 + 멤버 모두 추가, (해제) → 모두 제거
  const handleGroupSelectionChange = useCallback((next: number[]) => {
    const prev = chartScopeGroupIds;
    const added = next.filter((x) => !prev.includes(x));
    const removed = prev.filter((x) => !next.includes(x));
    const teams = new Set(chartScopeTeamIds);
    const wkrs = new Set(chartScopeWorkerIds);
    for (const gid of added) {
      const orgIds = chartDescOrgIds(gid);
      for (const oid of orgIds) if (oid !== gid) teams.add(oid);
      for (const w of workers) if (w.orgId != null && orgIds.has(w.orgId)) wkrs.add(w.id);
    }
    for (const gid of removed) {
      const orgIds = chartDescOrgIds(gid);
      for (const oid of orgIds) if (oid !== gid) teams.delete(oid);
      for (const w of workers) if (w.orgId != null && orgIds.has(w.orgId)) wkrs.delete(w.id);
    }
    setChartScopeGroupIds(next);
    setChartScopeTeamIds([...teams]);
    setChartScopeWorkerIds([...wkrs]);
  }, [chartScopeGroupIds, chartScopeTeamIds, chartScopeWorkerIds, chartDescOrgIds, workers]);
  const handleTeamSelectionChange = useCallback((next: number[]) => {
    const prev = chartScopeTeamIds;
    const added = next.filter((x) => !prev.includes(x));
    const removed = prev.filter((x) => !next.includes(x));
    const wkrs = new Set(chartScopeWorkerIds);
    for (const tid of added) {
      const orgIds = chartDescOrgIds(tid);
      for (const w of workers) if (w.orgId != null && orgIds.has(w.orgId)) wkrs.add(w.id);
    }
    for (const tid of removed) {
      const orgIds = chartDescOrgIds(tid);
      for (const w of workers) if (w.orgId != null && orgIds.has(w.orgId)) wkrs.delete(w.id);
    }
    setChartScopeTeamIds(next);
    setChartScopeWorkerIds([...wkrs]);
  }, [chartScopeTeamIds, chartScopeWorkerIds, chartDescOrgIds, workers]);

  const scopedTasks = useMemo(() => {
    // "더보기" — 툴바의 scope picker 에서 선택된 모든 인원이 포함된 프로젝트(root + 모든 자손) 노출
    // 우선순위: 더보기 ON → chartScope 무시하고 selected 사용
    if (showMyProjects) {
      // 선택 인원 집합 — chartScope 별 cascade 결과로부터
      let targetIds = new Set<number>();
      if (chartScope === 'personal' && chartScopeWorkerIds.length > 0) {
        targetIds = new Set(chartScopeWorkerIds);
      } else if (chartScope === 'team' && chartScopeTeamIds.length > 0) {
        const orgIds = new Set<number>();
        for (const id of chartScopeTeamIds) for (const x of chartDescOrgIds(id)) orgIds.add(x);
        targetIds = new Set(workers.filter((w) => w.orgId != null && orgIds.has(w.orgId)).map((w) => w.id));
      } else if (chartScope === 'group' && chartScopeGroupIds.length > 0) {
        const orgIds = new Set<number>();
        for (const id of chartScopeGroupIds) for (const x of chartDescOrgIds(id)) orgIds.add(x);
        targetIds = new Set(workers.filter((w) => w.orgId != null && orgIds.has(w.orgId)).map((w) => w.id));
      } else if (user) {
        // 'all' 또는 선택 비어있음 → 로그인 본인
        targetIds = new Set([user.id]);
      }
      if (targetIds.size === 0) return [] as typeof presetFilteredTasks;

      const matched = new Set<number>();
      for (const t of presetFilteredTasks) {
        if (t.milestone || t.isDivider) continue;
        if ((t.assignments || []).some((a) => targetIds.has(a.workerId))) matched.add(t.id);
      }
      if (matched.size === 0) return [] as typeof presetFilteredTasks;
      const taskMap = new Map(presetFilteredTasks.map((t) => [t.id, t] as const));
      const rootIds = new Set<number>();
      for (const id of matched) {
        let cur = taskMap.get(id);
        const seen = new Set<number>();
        while (cur && cur.parentId != null) {
          if (seen.has(cur.id)) break; seen.add(cur.id);
          const p = taskMap.get(cur.parentId);
          if (!p) break;
          cur = p;
        }
        if (cur) rootIds.add(cur.id);
      }
      // root + 모든 자손 keep
      const keep = new Set<number>(rootIds);
      let changed = true;
      while (changed) {
        changed = false;
        for (const t of presetFilteredTasks) {
          if (t.parentId != null && keep.has(t.parentId) && !keep.has(t.id)) {
            keep.add(t.id); changed = true;
          }
        }
      }
      return presetFilteredTasks.filter((t) => keep.has(t.id));
    }
    if (chartScope === 'all') return presetFilteredTasks;
    // 적용 대상 worker ID 집합 결정 (복수 선택 지원)
    // 선택값이 비어있으면 빈 결과 반환 — 사용자가 모두 해제했으면 차트도 비어 있어야 함
    let targetWorkerIds: Set<number> | null = null;
    if (chartScope === 'personal') {
      // [v0.9.7_156] picker UI 가 실제 표시하는 사람들에 한해 매칭 (옵션 A).
      //   chartScopeWorkerIds 에 picker 옵션(chartScopeWorkerOptions) 에 없는 stale ID 가 남아있어도
      //   사용자 인지 가능한 selection(=picker label) 과 동작이 일치하도록 교집합으로 좁힘.
      //   원인: 이전 'group' scope cascade 로 추가된 worker ID 들이 'personal' 전환 후에도 잔류하면
      //         picker 가 옵션 영역 밖의 ID 는 표시/해제 불가 → 화면과 필터 결과가 불일치.
      const visibleOptionIds = new Set(chartScopeWorkerOptions.map((w) => w.id));
      const visibleSelected = chartScopeWorkerIds.filter((id) => visibleOptionIds.has(id));
      if (visibleSelected.length === 0) return [] as typeof presetFilteredTasks;
      targetWorkerIds = new Set(visibleSelected);
    } else if (chartScope === 'team') {
      if (chartScopeTeamIds.length === 0) return [] as typeof presetFilteredTasks;
      const orgIds = new Set<number>();
      for (const id of chartScopeTeamIds) for (const x of chartDescOrgIds(id)) orgIds.add(x);
      targetWorkerIds = new Set(workers.filter((w) => w.orgId != null && orgIds.has(w.orgId)).map((w) => w.id));
    } else if (chartScope === 'group') {
      if (chartScopeGroupIds.length === 0) return [] as typeof presetFilteredTasks;
      const orgIds = new Set<number>();
      for (const id of chartScopeGroupIds) for (const x of chartDescOrgIds(id)) orgIds.add(x);
      targetWorkerIds = new Set(workers.filter((w) => w.orgId != null && orgIds.has(w.orgId)).map((w) => w.id));
    }
    if (!targetWorkerIds || targetWorkerIds.size === 0) return [] as typeof presetFilteredTasks;
    // 매칭 작업 (담당자가 targetWorkerIds 에 포함)
    const matched = new Set<number>();
    for (const t of presetFilteredTasks) {
      if (t.milestone || t.isDivider) continue;
      if ((t.assignments || []).some((a) => targetWorkerIds!.has(a.workerId))) {
        matched.add(t.id);
      }
    }
    // 매칭 작업 + 그 모든 조상(중간 부모 + root) 을 keep — 트리 구조 보존
    const taskByIdLocal = new Map<number, typeof presetFilteredTasks[number]>();
    for (const t of presetFilteredTasks) taskByIdLocal.set(t.id, t);
    const keep = new Set<number>(matched);
    for (const id of matched) {
      let cur = taskByIdLocal.get(id);
      const seen = new Set<number>();
      while (cur && cur.parentId != null) {
        if (seen.has(cur.id)) break; seen.add(cur.id);
        const parent = taskByIdLocal.get(cur.parentId);
        if (!parent) break;
        keep.add(parent.id);
        cur = parent;
      }
    }
    // [v0.9.7_147] 정책 B — root-level 구분선은 scope 무관하게 항상 표시 (시각 구분 역할 보존).
    //   matched.size === 0 이어도 구분선만이라도 보이도록 early-return 위로 이동된 위치에 둠.
    for (const t of presetFilteredTasks) {
      if (t.isDivider && t.parentId == null) keep.add(t.id);
    }
    if (keep.size === 0) return [] as typeof presetFilteredTasks;
    return presetFilteredTasks.filter((t) => keep.has(t.id));
  }, [presetFilteredTasks, chartScope, chartScopeGroupIds, chartScopeTeamIds, chartScopeWorkerIds, chartScopeWorkerOptions, workers, chartDescOrgIds, showMyProjects, user]);

  // chartScope 또는 그 하위 선택이 변경되는 시점에만 1회 자동 펼침
  // (이후 사용자의 수동 접기/펼치기와 충돌하지 않도록 의존성에 scopedTasks 미포함)
  // [v0.9.7_145] mount 시점에는 fire 하지 않도록 chartScopeFirstRunRef 로 1회 skip.
  //   이전: remount 시(다른 페이지 복귀) chartScope!=='all' AND prev.size>0 이면 모두 펼쳐지는 버그.
  const chartScopeFirstRunRef = useRef(true);
  useEffect(() => {
    if (chartScopeFirstRunRef.current) { chartScopeFirstRunRef.current = false; return; }
    if (chartScope === 'all') return;
    setCollapsed((prev) => {
      if (prev.size === 0) return prev;
      // 매칭 작업의 조상 체인을 모두 펼침
      const taskMap = new Map<number, Task>();
      for (const t of tasks) taskMap.set(t.id, t);
      const expanded = new Set(prev);
      // tasks 에서 chartScope 매칭은 다시 계산 — 단순화 위해 모든 collapsed 를 펼침
      // (사용자는 scope 변경 직후엔 펼쳐진 상태를 기대)
      expanded.clear();
      return expanded;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chartScope, chartScopeGroupIds, chartScopeTeamIds, chartScopeWorkerIds]);

  // 시작/종료 검색 범위 + 상태 필터 — leaf 자체 기준으로 매칭. 매칭 leaf 의 조상(root + 중간) 만 동반 노출
  const dateScopedTasks = useMemo(() => {
    const hasStart = !!(fStartFrom || fStartTo);
    const hasEnd = !!(fEndFrom || fEndTo);
    // 상태 필터는 항상 적용. 전체 4개 = 전체 통과 / 일부 = 그것만 / [] = 모두 차단
    const hasStatus = true;
    void hasStatus;
    if (!hasStart && !hasEnd && !hasStatus) return scopedTasks;
    const childCount = new Map<number, number>();
    for (const t of scopedTasks) {
      if (t.parentId != null) childCount.set(t.parentId, (childCount.get(t.parentId) || 0) + 1);
    }
    const isLeaf = (id: number) => !childCount.has(id);
    const matched = new Set<number>();
    for (const t of scopedTasks) {
      if (!isLeaf(t.id)) continue;
      if (t.milestone || t.isDivider) { matched.add(t.id); continue; }
      let ok = true;
      if (fStartFrom && (!t.start || t.start < fStartFrom)) ok = false;
      if (fStartTo && (!t.start || t.start > fStartTo)) ok = false;
      if (fEndFrom && (!t.end || t.end < fEndFrom)) ok = false;
      if (fEndTo && (!t.end || t.end > fEndTo)) ok = false;
      if (!fStatuses.includes(t.status)) ok = false;
      if (ok) matched.add(t.id);
    }
    const taskMap = new Map<number, Task>();
    for (const t of scopedTasks) taskMap.set(t.id, t);
    const keep = new Set<number>(matched);
    for (const id of matched) {
      let cur = taskMap.get(id);
      const seen = new Set<number>();
      while (cur && cur.parentId != null) {
        if (seen.has(cur.id)) break; seen.add(cur.id);
        const p = taskMap.get(cur.parentId);
        if (!p) break;
        keep.add(p.id);
        cur = p;
      }
    }
    return scopedTasks.filter((t) => keep.has(t.id));
  }, [scopedTasks, fStartFrom, fStartTo, fEndFrom, fEndTo, fStatuses]);

  // 클라이언트 측 후처리 필터 — 툴바 체크박스(완료/지연/마일스톤/상위숨기기) 는 노출 결과에 적용
  const finalTasks = useMemo(() => {
    let arr: Task[] = dateScopedTasks;
    const today = todayStr();
    // 마일스톤만
    if (fMilestone) {
      arr = arr.filter((t) => t.milestone);
    }
    // 지연만 — end < today AND status !== 'completed'
    if (fOverdueOnly) {
      arr = arr.filter((t) => !!t.end && t.end < today && t.status !== 'completed');
    }
    // 상위 숨기기 — 자식이 있는 작업(=parent) 제외 → leaf 만 평면화
    // ※ leaf 판정은 "원본 tasks(API 전체 응답)" 의 부모 관계를 사용해야 정확
    //   (필터 후 `arr` 의 자식 카운트를 보면 일시적으로 자식이 빠진 parent 가 leaf 로 오판됨)
    // 정렬: "상위 숨기기 미적용 시 트리 DFS 펼침" 의 leaf 순서를 그대로 유지
    //  (sortOrder 를 인덱스로 부여해 평면화된 buildTree 정렬 결과가 동일 순서가 되도록)
    if (fHideParents) {
      const realParentIds = new Set<number>();
      for (const t of tasks) {
        if (t.parentId != null) realParentIds.add(t.parentId);
      }
      const dfs = buildTree(arr, new Set<number>(), undefined);
      arr = dfs
        .filter(({ task }) => !realParentIds.has(task.id) && !task.isDivider)
        .map(({ task }, idx) => ({ ...task, parentId: null as any, sortOrder: idx }));
    }
    return arr;
  }, [dateScopedTasks, fMilestone, fOverdueOnly, fHideParents, computedProgress, tasks]);

  // [perf v0.9.6_81] useDeferredValue — 대량 tree 빌드를 idle 프레임으로 미뤄
  // toolbar/filter 입력 등 UI 반응성 유지. 첫 paint 시 이전 finalTasks 가 잠시 보일 수 있음.
  const deferredFinalTasks = useDeferredValue(finalTasks);
  const tree = useMemo(
    () => buildTree(deferredFinalTasks, collapsed, hiddenRoots),
    [deferredFinalTasks, collapsed, hiddenRoots]
  );

  // [v0.9.7_171] 신규 작업 추가 후 그 row 가 tree 에 등장하는 시점에 자동 스크롤 + 플래시 강조
  useEffect(() => {
    if (pendingScrollTaskId == null) return;
    const idx = tree.findIndex((r) => r.task.id === pendingScrollTaskId);
    if (idx < 0) return; // tree 에 아직 안 들어옴 (조상 collapsed 또는 필터로 가림)
    const lp = leftPaneRef.current;
    if (lp) {
      const ROW_H = 26;
      const targetTop = Math.max(0, idx * ROW_H - lp.clientHeight / 2 + ROW_H / 2);
      lp.scrollTo({ top: targetTop, behavior: 'smooth' });
    }
    setFlashTaskId(pendingScrollTaskId);
    setPendingScrollTaskId(null);
  }, [pendingScrollTaskId, tree]);
  useEffect(() => {
    if (flashTaskId == null) return;
    const t = setTimeout(() => setFlashTaskId(null), 1600);
    return () => clearTimeout(t);
  }, [flashTaskId]);

  // 행별 파생값(진행률/실효상태/지연여부) 사전 계산 — 테이블/간트 양쪽에서 공유, 렌더마다 재계산 방지
  // [v0.9.7_152] prog 는 task.progress (DB 값) 그대로 사용 — 모달과 일치 (정책 C).
  //             effectiveStatus 는 effectiveStatusMap (자식 status 기반) 사용 (정책 B).
  const rowMeta = useMemo(() => {
    const m = new Map<number, { prog: number; effectiveStatus: TaskStatus; overdue: boolean }>();
    for (const { task, hasChildren } of tree) {
      const prog = task.progress;
      const effectiveStatus = hasChildren
        ? (effectiveStatusMap.get(task.id) ?? (task.status as TaskStatus))
        : task.status;
      // 마일스톤·구분선은 상태 개념이 없으므로 지연 표시에서 제외
      const overdue = !!task.end && !task.milestone && !task.isDivider && effectiveStatus !== 'completed' && task.end < today;
      m.set(task.id, { prog, effectiveStatus, overdue });
    }
    return m;
  }, [tree, effectiveStatusMap, today]);

  // 상위(부모/루트) 작업의 "지연 자손 수" 맵 — 좌측 세로 붉은 바 개수로 사용 (최대 5)
  // `presetFilteredTasks`(접힘 무관 전체) 기준으로 계산
  const overdueDescendantCount = useMemo(() => {
    const m = new Map<number, number>();
    const byId = new Map<number, Task>();
    for (const t of presetFilteredTasks) byId.set(t.id, t);
    const isTaskOverdue = (t: Task): boolean => {
      if (!t.end || t.milestone || t.isDivider) return false;
      // [v0.9.7_152] effectiveStatus 는 자식 status 기반 (정책 B)
      const hasChildren = (childrenOfMap.get(t.id)?.length ?? 0) > 0;
      const effectiveStatus: TaskStatus = hasChildren
        ? (effectiveStatusMap.get(t.id) ?? (t.status as TaskStatus))
        : (t.status as TaskStatus);
      return effectiveStatus !== 'completed' && t.end < today;
    };
    for (const t of presetFilteredTasks) {
      if (!isTaskOverdue(t)) continue;
      // 자기 자신은 집계하지 않음 — 조상 체인에만 +1
      let cur: Task | undefined = byId.get(t.parentId ?? -1);
      while (cur) {
        m.set(cur.id, (m.get(cur.id) ?? 0) + 1);
        cur = cur.parentId != null ? byId.get(cur.parentId) : undefined;
      }
    }
    return m;
  }, [presetFilteredTasks, childrenOfMap, effectiveStatusMap, today]);

  // 행별 담당자 표시 문자열 사전 계산 (names, detail) — 행당 3회 map/join 실행 방지
  const assignmentsDisplay = useMemo(() => {
    const m = new Map<number, { names: string; detail: string }>();
    for (const { task } of tree) {
      const assigns = task.assignments || [];
      if (assigns.length === 0) continue;
      const names: string[] = [];
      const details: string[] = [];
      for (const a of assigns) {
        const w = workerById.get(a.workerId);
        const n = w?.name || '?';
        names.push(n);
        details.push(`${n} ${a.hours}h/일`);
      }
      m.set(task.id, { names: names.join(', '), detail: details.join(', ') });
    }
    return m;
  }, [tree, workerById]);

  // tree 길이 변경 시 ref 갱신 + 범위 재계산
  useEffect(() => {
    treeLenRef.current = tree.length;
    const lp = leftPaneRef.current;
    if (lp) {
      const vh = viewportHRef.current;
      const st = lp.scrollTop;
      const OVERSCAN = 30; // [perf v0.9.6_93] D. 15→30 — 스크롤 시 새 행 그리는 빈도 ↓
      const newStart = Math.max(0, Math.floor(st / ROW_H) - OVERSCAN);
      const newEnd = Math.min(tree.length, Math.ceil((st + vh) / ROW_H) + OVERSCAN);
      vRangeRef.current = [newStart, newEnd];
      setVRange([newStart, newEnd]);
    }
  }, [tree.length]);

  // Gantt 범위 계산
  const ganttRange = useMemo(() => {
    let min: Date | null = null;
    let max: Date | null = null;
    // 작업차트에 표시되는 작업 기준으로 범위 산출
    for (const t of filteredTasks) {
      const s = parseISO(t.start);
      const e = parseISO(t.end);
      if (s && (!min || s < min)) min = s;
      if (e && (!max || e > max)) max = e;
    }
    const now = new Date();
    if (!min || !max) {
      min = addDays(now, -14);
      max = addDays(now, 30);
    }
    const oneYearLater = new Date(now.getFullYear() + 1, now.getMonth(), now.getDate());
    if (max < oneYearLater) max = oneYearLater;
    return { min: addDays(min, -7), max: addDays(max, 7) };
  }, [filteredTasks]);

  const cells = useMemo(
    () => buildCells(ganttRange.min, ganttRange.max, zoom),
    [ganttRange, zoom],
  );
  const cellPx = ZOOM_CELL_PX[zoom];
  const ganttWidth = cells.length * cellPx;

  // Bar 위치 계산
  const barLayout = useMemo(() => {
    const m = new Map<number, { left: number; width: number }>();
    if (cells.length === 0) return m;
    const rangeStart = cells[0].start;
    const rangeEnd = cells[cells.length - 1].end;
    const totalDays = diffDays(rangeStart, rangeEnd) + 1;
    if (totalDays <= 0) return m;
    for (const t of filteredTasks) {
      const s = parseISO(t.start);
      const e = parseISO(t.end);
      if (!s || !e) continue;
      const startDays = Math.max(0, diffDays(rangeStart, s));
      const endDays = Math.min(totalDays - 1, diffDays(rangeStart, e));
      const span = Math.max(1, endDays - startDays + 1);
      const left = (startDays / totalDays) * ganttWidth;
      const width = (span / totalDays) * ganttWidth;
      m.set(t.id, { left, width });
    }
    return m;
  }, [filteredTasks, cells, ganttWidth]);

  // [v0.9.7_102/_103] 간트 — 최상위 root 별 그룹 박스 (root + 자손의 bbox)
  //   root 가 접혀있어 자손이 tree 에 없으면 (rowCount == 1) 박스 생략
  const ROW_H_LOCAL = 26; // ROW_H — 동일 값 사용 (간트 한 행 높이)
  const ganttGroupBoxes = useMemo(() => {
    type Box = { rootId: number; colorIdx: number; top: number; height: number; left: number; width: number; rowCount: number };
    const acc = new Map<number, Box>();
    for (let i = 0; i < tree.length; i++) {
      const node = tree[i];
      const rid = rootIdByTaskId.get(node.task.id);
      if (rid == null) continue;
      const ci = rootGroupIdxByTaskId.get(node.task.id) ?? 0;
      const lay = barLayout.get(node.task.id);
      const rowTop = i * ROW_H_LOCAL;
      const rowBottom = rowTop + ROW_H_LOCAL;
      const lLeft = lay?.left ?? 0;
      const lRight = lay ? (lay.left + lay.width) : 0;
      const prev = acc.get(rid);
      if (!prev) {
        acc.set(rid, {
          rootId: rid, colorIdx: ci, top: rowTop, height: ROW_H_LOCAL,
          left: lay ? lLeft : 0, width: lay ? Math.max(0, lRight - lLeft) : 0,
          rowCount: 1,
        });
      } else {
        prev.height = rowBottom - prev.top;
        prev.rowCount += 1;
        if (lay) {
          const newLeft = prev.width > 0 ? Math.min(prev.left, lLeft) : lLeft;
          const newRight = prev.width > 0 ? Math.max(prev.left + prev.width, lRight) : lRight;
          prev.left = newLeft;
          prev.width = Math.max(0, newRight - newLeft);
        }
      }
    }
    // [v0.9.7_104] 박스 생략 조건:
    //  - root 자체가 자식이 없는 단위 작업 (childrenOfMap 에 자식 없음)
    //  - root 가 접혀 tree 에 자손이 안 보이는 경우 (rowCount = 1)
    //  - bar 폭이 0
    //  - root 가 구분선(divider) 항목
    const taskByIdLocal = new Map<number, Task>();
    for (const t of tasks) taskByIdLocal.set(t.id, t);
    return Array.from(acc.values()).filter((b) => {
      if (b.height <= 0) return false;
      if (b.rowCount <= 1) return false;
      const rootTask = taskByIdLocal.get(b.rootId);
      if (rootTask?.isDivider) return false;
      const rootChildren = childrenOfMap.get(b.rootId) || [];
      if (rootChildren.length === 0) return false;
      return true;
    });
  }, [tree, barLayout, rootIdByTaskId, rootGroupIdxByTaskId, childrenOfMap, tasks]);

  // 간트 차트 "오늘" 위치(−7일)로 스크롤
  // 오늘을 간트 뷰포트 가로 중앙으로 스크롤
  const scrollToToday = useCallback(() => {
    const rp = rightPaneRef.current;
    if (!rp || cells.length === 0) return;
    const rangeStart = cells[0].start;
    const today = new Date();
    const dayOffset = diffDays(rangeStart, today);
    const rangeEnd = cells[cells.length - 1].end;
    const totalDays = diffDays(rangeStart, rangeEnd) + 1;
    if (totalDays <= 0) return;
    const todayX = (dayOffset / totalDays) * ganttWidth;
    const scrollX = Math.max(0, todayX - rp.clientWidth / 2);
    rp.scrollLeft = scrollX;
  }, [cells, ganttWidth]);

  // 초기 로딩 시 오늘 위치로 자동 스크롤 (페인트 직전 실행 → 깜빡임 제거)
  const initialScrollDone = useRef(false);
  useLayoutEffect(() => {
    if (initialScrollDone.current) return;
    if (!(cells.length > 0 && tree.length > 0 && showGantt)) return;
    const rp = rightPaneRef.current;
    if (!rp || rp.clientWidth === 0) return;
    initialScrollDone.current = true;
    scrollToToday();
  }, [cells.length, tree.length, showGantt, scrollToToday, ganttWidth]);

  // 의존선(Bezier) 그리기
  useEffect(() => {
    if (!svgRef.current) return;
    const svg = svgRef.current;
    while (svg.firstChild) svg.removeChild(svg.firstChild);
    if (!showArrows) return;
    svg.setAttribute('width', String(ganttWidth));
    svg.setAttribute('height', String(tree.length * ROW_H));
    const SVG_NS = 'http://www.w3.org/2000/svg';
    const defs = document.createElementNS(SVG_NS, 'defs');
    const marker = document.createElementNS(SVG_NS, 'marker');
    marker.setAttribute('id', 'pm-arrow');
    marker.setAttribute('markerWidth', '5');
    marker.setAttribute('markerHeight', '5');
    marker.setAttribute('refX', '4');
    marker.setAttribute('refY', '2.5');
    marker.setAttribute('orient', 'auto');
    const mp = document.createElementNS(SVG_NS, 'path');
    mp.setAttribute('d', 'M0,0.5 L0,4.5 L4,2.5 z');
    mp.setAttribute('fill', '#f59e0b');
    marker.appendChild(mp);
    defs.appendChild(marker);
    svg.appendChild(defs);
    const rowMap = new Map<number, number>();
    tree.forEach((r, i) => rowMap.set(r.task.id, i));
    // [perf v0.9.6_93] G. viewport culling — 화살표 양 끝 row 가 모두 가시 범위 밖이면 skip.
    // 큰 여유 (±50 row) 두어 스크롤 직후 자연스럽게 보이도록.
    const cullStart = Math.max(0, vRange[0] - 50);
    const cullEnd = vRange[1] + 50;
    for (const r of tree) {
      if (!r.task.predecessors) continue;
      const ids = r.task.predecessors.split(',').map((s) => parseInt(s.trim(), 10)).filter((n) => !isNaN(n));
      const targetLay = barLayout.get(r.task.id);
      const targetRow = rowMap.get(r.task.id);
      if (!targetLay || targetRow == null) continue;
      const x2 = targetLay.left;
      const y2 = targetRow * ROW_H + ROW_H / 2;
      for (const pid of ids) {
        const pLay = barLayout.get(pid);
        const pRow = rowMap.get(pid);
        if (!pLay || pRow == null) continue;
        // viewport culling: 양 끝 row 가 모두 가시범위 밖이면 화살표 생략
        if ((targetRow < cullStart || targetRow > cullEnd) && (pRow < cullStart || pRow > cullEnd)) continue;
        const x1 = pLay.left + pLay.width;
        const y1 = pRow * ROW_H + ROW_H / 2;
        const cx1 = x1 + 30;
        const cx2 = x2 - 30;
        const path = document.createElementNS(SVG_NS, 'path');
        path.setAttribute('d', `M${x1},${y1} C${cx1},${y1} ${cx2},${y2} ${x2},${y2}`);
        path.setAttribute('stroke', '#f59e0b');
        path.setAttribute('stroke-width', '1');
        path.setAttribute('fill', 'none');
        path.setAttribute('marker-end', 'url(#pm-arrow)');
        svg.appendChild(path);
      }
    }
  }, [tree, barLayout, ganttWidth, showArrows, vRange]);

  // ----- handlers (안정 reference — 향후 React.memo 행 컴포넌트가 prop 비교에서 활용) -----
  const toggleCollapse = (id: number) => {
    setCollapsed((prev) => {
      const n = new Set(prev);
      if (n.has(id)) n.delete(id); else n.add(id);
      return n;
    });
  };
  const expandAll = () => setCollapsed(new Set());
  const collapseAll = () => {
    const parents = new Set<number>();
    for (const t of tasks) if (t.parentId != null) parents.add(t.parentId);
    setCollapsed(parents);
  };
  // [v0.9.7_172] 신규 작업 위치 결정용 anchor — 모달 저장 시 sortOrder 계산에 사용
  const newTaskAnchorRef = useRef<{ parentId: number | null; afterId: number | null }>({ parentId: null, afterId: null });
  const openNewTask = (parentId: number | null = null) => {
    // [v0.9.7_19] 시작일 기본값:
    //  - 최상위 (parentId=null) → 오늘
    //  - 상위 있음 → max(오늘, 상위.start)
    //    · 상위.start < 오늘 → 오늘
    //    · 상위.start == 오늘 → 오늘
    //    · 상위.start > 오늘 → 상위.start
    // 종료일은 시작일 +1
    // [v0.9.7_172] 스마트 포지셔닝 — parentId 가 null 일 때 (Ctrl+N / "새 작업" 버튼) 선택된 작업 기준 자동 결정:
    //   · 선택된 작업이 자식이 있는 부모 → 그 작업의 자식으로 (parentId = selected.id)
    //   · 선택된 작업이 리프 → 같은 부모의 다음 형제 (parentId = selected.parentId)
    //   · 선택 없음 → root
    let resolvedParentId = parentId;
    let resolvedAfterId: number | null = null;
    if (resolvedParentId == null && selectedId != null) {
      const sel = taskById.get(selectedId);
      if (sel) {
        const hasKids = (childrenOfMap.get(sel.id)?.length ?? 0) > 0;
        if (hasKids) {
          // 부모로 선택된 작업 → 자식으로 (마지막 자식 다음에)
          resolvedParentId = sel.id;
          const kids = childrenOfMap.get(sel.id) ?? [];
          resolvedAfterId = kids.length > 0 ? kids[kids.length - 1].id : null;
        } else {
          // 리프 → 같은 부모의 다음 형제
          resolvedParentId = sel.parentId ?? null;
          resolvedAfterId = sel.id;
        }
      }
    }
    newTaskAnchorRef.current = { parentId: resolvedParentId, afterId: resolvedAfterId };
    const todayStr0 = fmtISO(new Date());
    let startStr: string = todayStr0;
    if (resolvedParentId != null) {
      const parent = taskById.get(resolvedParentId);
      if (parent?.start && parent.start > todayStr0) startStr = parent.start;
    }
    const startDate = parseISO(startStr) ?? new Date();
    const endDate = addDays(startDate, 1);
    setEditingTask({
      parentId: resolvedParentId,
      status: 'not-started',
      priority: 'medium',
      progress: 0,
      milestone: false,
      start: startStr,
      end: fmtISO(endDate),
    });
    setShowModal(true);
  };

  const addInlineTask = async (parentId: number | null, afterId: number | null) => {
    try {
      let siblings = tasks
        .filter((t) => (t.parentId ?? null) === parentId)
        .sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id);
      // sortOrder 동률 감지 → 재배열 (엑셀 import 등으로 동률 상태일 때 midpoint 계산 무력화 방지)
      const hasDup = siblings.some((_s, i) => i > 0 && siblings[i].sortOrder === siblings[i - 1].sortOrder);
      if (hasDup && siblings.length > 0) {
        const ops = siblings.map((s, i) => ({ id: s.id, parentId, sortOrder: i * 10 }));
        try {
          await tasksApi.reorder(ops);
          const soMap = new Map(ops.map((o) => [o.id, o.sortOrder]));
          siblings = siblings.map((s) => ({ ...s, sortOrder: soMap.get(s.id) ?? s.sortOrder }));
          setTasks((cur) => cur.map((t) => (soMap.has(t.id) ? { ...t, sortOrder: soMap.get(t.id) as number } : t)));
        } catch (err) {
          console.warn('동률 재배열 실패 (계속 진행):', err);
        }
      }
      const afterIdx = afterId ? siblings.findIndex((s) => s.id === afterId) : -1;
      let sortOrder: number;
      if (afterIdx >= 0 && afterIdx < siblings.length - 1) {
        // 중간 삽입: 현재와 다음 형제 사이 중간값
        const cur = siblings[afterIdx].sortOrder;
        const nxt = siblings[afterIdx + 1].sortOrder;
        const mid = (cur + nxt) / 2;
        // 방어: 정수 간격이 너무 좁아 mid 가 cur/nxt 와 같아지는 극단적 경우 → 재배열 후 재계산
        if (mid === cur || mid === nxt) {
          const ops = siblings.map((s, i) => ({ id: s.id, parentId, sortOrder: i * 10 }));
          await tasksApi.reorder(ops);
          const soMap = new Map(ops.map((o) => [o.id, o.sortOrder]));
          siblings = siblings.map((s) => ({ ...s, sortOrder: soMap.get(s.id) ?? s.sortOrder }));
          setTasks((curTasks) => curTasks.map((t) => (soMap.has(t.id) ? { ...t, sortOrder: soMap.get(t.id) as number } : t)));
          sortOrder = (siblings[afterIdx].sortOrder + siblings[afterIdx + 1].sortOrder) / 2;
        } else {
          sortOrder = mid;
        }
      } else {
        // 마지막에 추가 — 여유 간격 확보 위해 +10
        sortOrder = siblings.length > 0 ? siblings[siblings.length - 1].sortOrder + 10 : 0;
        // [v0.9.7_182] 빠른 연속 클릭 시 stale state 로 같은 sortOrder 가 반복되는 것 방지 — 단조증가 강제
        if (sortOrder <= lastAssignedSortOrderRef.current) {
          sortOrder = lastAssignedSortOrderRef.current + 10;
        }
        lastAssignedSortOrderRef.current = sortOrder;
      }
      // [v0.9.7_19] 시작일: 최상위 → 오늘 / 상위 있음 → max(오늘, 상위.start)
      const today0 = todayStr();
      let startStr: string = today0;
      if (parentId != null) {
        const parent = taskById.get(parentId);
        if (parent?.start && parent.start > today0) startStr = parent.start;
      }
      const startDate = parseISO(startStr) ?? new Date();
      const endStr = fmtISO(addDays(startDate, 1));
      const newTask: Partial<Task> = {
        name: '',
        parentId,
        sortOrder,
        status: 'not-started' as TaskStatus,
        priority: 'medium' as TaskPriority,
        progress: 0,
        milestone: false,
        start: startStr,
        end: endStr,
      };
      const created = await tasksApi.create({ ...newTask, changedBy: user?.name, changedById: user?.id } as any);
      if (created?.id) {
        // 본인을 기본 담당자로 지정
        const uid = Number(user?.id);
        const selfAssignment = uid > 0 ? [{ workerId: uid, hours: 8 }] : [];
        let assignOk = false;
        if (selfAssignment.length > 0) {
          try {
            await tasksApi.setAssignments(created.id, selfAssignment);
            assignOk = true;
          } catch (e) {
            console.error('자동 담당자 지정 실패:', e);
          }
        }
        // 로컬 상태에 직접 추가 (전체 리로드 없음)
        const full: Task = {
          id: created.id,
          name: '',
          parentId: parentId ?? undefined,
          sortOrder,
          status: 'not-started',
          priority: 'medium',
          progress: 0,
          milestone: false,
          start: startStr,
          end: endStr,
          assignments: assignOk ? selfAssignment.map((a) => ({ workerId: a.workerId, hours: a.hours, workerName: user?.name || '' })) : [],
        } as Task;
        setTasks((cur) => {
          const idx = afterId ? cur.findIndex((t) => t.id === afterId) : -1;
          const next = [...cur];
          next.splice(idx >= 0 ? idx + 1 : next.length, 0, full);
          return next;
        });
        // 조상이 collapsed 면 펼쳐 row 가 tree 에 보이도록
        if (parentId != null) {
          const ancestors: number[] = [];
          let cur = taskById.get(parentId);
          while (cur) {
            ancestors.push(cur.id);
            if (cur.parentId == null) break;
            cur = taskById.get(cur.parentId);
          }
          if (ancestors.length > 0) {
            setCollapsed((s) => {
              const n = new Set(s);
              for (const aid of ancestors) n.delete(aid);
              return n;
            });
          }
        }
        setSelectedId(created.id);
        setInlineEditId(created.id);
        // [v0.9.7_171] 신규 row 로 자동 스크롤 + 플래시 강조
        setPendingScrollTaskId(created.id);
        selfTriggered.current = true;
        notifyChanged();
      }
    } catch (e: any) {
      console.error('인라인 작업 추가 실패', e);
      const status = e?.response?.status;
      const serverMsg = e?.response?.data?.message || e?.message || '알 수 없는 오류';
      alert(`작업 추가 실패${status ? ` (HTTP ${status})` : ''}\n${serverMsg}`);
    }
  };
  const openEditTask = (t: Task) => { setEditingTask(t); setShowModal(true); publishPresence(t.id, 'edit'); };
  const handleSubmitTask = async (data: Partial<Task>) => {
    const withUser: Partial<Task> & { changedBy?: string; changedById?: number } = {
      ...data, changedBy: user?.name, changedById: user?.id,
    };
    if (editingTask?.id) {
      // === Reverse cascade 사전 확인 (모달 저장 경로) ===
      // 새 start 또는 새 predecessors 가 위반을 만들면 팝업 표시; 취소 시 저장 abort.
      const id = editingTask.id;
      const newStart = (data.start as string | undefined) ?? taskById.get(id)?.start;
      const newPreds = (data.predecessors as string | undefined);
      if (newStart) {
        const predOverride = newPreds !== undefined ? newPreds : undefined;
        const plan = computeReverseCascadePlan(id, newStart, predOverride);
        if (plan.length > 0) {
          const ok = await confirmReverseCascade(plan);
          if (!ok) return; // 취소 — 모달 저장 자체를 취소
        }
        await tasksApi.update(id, withUser);
        if (plan.length > 0) {
          await applyReverseCascadePlan(plan);
        }
      } else {
        await tasksApi.update(id, withUser);
      }
      // [v0.9.7_131] 저장 직후 optimistic local update — load() 완료 전 즉시 UI 반영 (체감 속도 향상)
      setTasks((cur) => cur.map((t) => t.id === id ? { ...t, ...data } as Task : t));
      // [v0.9.8_47] 저장 직후 해당 row 자동 선택 + 스크롤 복원 (편집 경로) — 신규 생성과 동일 UX
      setSelectedId(id);
      setPendingScrollTaskId(id);
    } else {
      // [v0.9.7_172] anchor.afterId 가 있으면 그 작업 바로 다음에 삽입 (mid sortOrder)
      const anchor = newTaskAnchorRef.current;
      const targetParentId = (data.parentId as number | null) ?? null;
      if (anchor.afterId != null && withUser.sortOrder == null) {
        // 같은 부모의 형제들 정렬해 anchor.afterId 위치 찾기
        const siblings = tasks
          .filter((t) => (t.parentId ?? null) === targetParentId)
          .sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id);
        const idx = siblings.findIndex((s) => s.id === anchor.afterId);
        if (idx >= 0 && idx < siblings.length - 1) {
          withUser.sortOrder = (siblings[idx].sortOrder + siblings[idx + 1].sortOrder) / 2;
        } else if (idx === siblings.length - 1) {
          withUser.sortOrder = siblings[idx].sortOrder + 10;
        }
      }
      // 신규 root 작업 (anchor 없음 = 선택 미존재): 최상단 배치 — 기존 root 중 최소 sortOrder 보다 작게
      const isRoot = targetParentId == null;
      if (isRoot && withUser.sortOrder == null) {
        let minRootSort = Infinity;
        for (const t of tasks) {
          if ((t.parentId ?? null) === null && t.sortOrder < minRootSort) minRootSort = t.sortOrder;
        }
        withUser.sortOrder = Number.isFinite(minRootSort) ? minRootSort - 10 : 0;
      }
      // [v0.9.7_97] 신규 작업 생성 시 선행작업이 지정되어 있고 start <= max(선행.end) 이면
      //             FS+1 규칙에 따라 start 를 (max(선행.end) + 1) 로 보정, 기간 유지
      const predStr = (withUser.predecessors as string | undefined) || '';
      if (predStr && withUser.start) {
        const predIds = predStr.split(',').map((s) => parseInt(s.trim(), 10)).filter((n) => !isNaN(n));
        let maxPredEnd: Date | null = null;
        for (const pid of predIds) {
          const pred = taskById.get(pid);
          if (pred?.end) {
            const d = parseISO(pred.end);
            if (d && (!maxPredEnd || d > maxPredEnd)) maxPredEnd = d;
          }
        }
        if (maxPredEnd) {
          const curStart = parseISO(withUser.start as string);
          if (curStart && curStart <= maxPredEnd) {
            const newStart = addDays(maxPredEnd, 1);
            const curEnd = withUser.end ? parseISO(withUser.end as string) : null;
            const duration = (curStart && curEnd) ? diffDays(curStart, curEnd) : 0;
            withUser.start = fmtISO(newStart);
            withUser.end = fmtISO(addDays(newStart, Math.max(0, duration)));
          }
        }
      }
      const created = await tasksApi.create(withUser);
      if (created?.id) {
        // [v0.9.7_171] optimistic add — 새 task 를 즉시 로컬 state 에 삽입 → load() 대기 없이 화면 노출
        const explicitAssignsInit = (data as any).assignments as { workerId: number; hours: number }[] | undefined;
        const uidInit = Number(user?.id);
        const initialAssigns = (explicitAssignsInit && explicitAssignsInit.length > 0)
          ? explicitAssignsInit.map((a) => ({ workerId: a.workerId, hours: a.hours, workerName: workers.find((w) => w.id === a.workerId)?.name || '' }))
          : (uidInit > 0 ? [{ workerId: uidInit, hours: 8, workerName: user?.name || '' }] : []);
        const fullNew: Task = {
          id: created.id,
          name: (data.name as string) || '',
          desc: (data.desc as string) || '',
          parentId: (data.parentId as number | null) ?? null,
          sortOrder: (withUser.sortOrder as number) ?? 0,
          start: data.start as string,
          end: data.end as string,
          plannedStart: data.start as string,
          plannedEnd: data.end as string,
          progress: (data.progress as number) ?? 0,
          status: (data.status as TaskStatus) ?? 'not-started',
          priority: (data.priority as TaskPriority) ?? 'medium',
          predecessors: (data.predecessors as string) ?? '',
          milestone: (data.milestone as boolean) ?? false,
          isDivider: (data.isDivider as boolean) ?? false,
          nameColor: ((data as { nameColor?: string | null }).nameColor) ?? null,
          assignments: initialAssigns,
          tags: (data.tags as string[]) ?? [],
        } as Task;
        setTasks((cur) => {
          // [v0.9.7_172] anchor.afterId 있으면 그 작업 바로 다음 위치에 삽입
          const anc = newTaskAnchorRef.current;
          if (anc.afterId != null) {
            const idx = cur.findIndex((t) => t.id === anc.afterId);
            if (idx >= 0) {
              const next = [...cur];
              next.splice(idx + 1, 0, fullNew);
              return next;
            }
          }
          // root 면 맨 위, child 면 부모 다음
          if (fullNew.parentId == null) return [fullNew, ...cur];
          const pidx = cur.findIndex((t) => t.id === fullNew.parentId);
          if (pidx < 0) return [fullNew, ...cur];
          const next = [...cur];
          next.splice(pidx + 1, 0, fullNew);
          return next;
        });
        // 조상이 collapsed 면 펼쳐 row 가 tree 에 보이도록
        if (fullNew.parentId != null) {
          const ancestors: number[] = [];
          let cur = taskById.get(fullNew.parentId);
          while (cur) {
            ancestors.push(cur.id);
            if (cur.parentId == null) break;
            cur = taskById.get(cur.parentId);
          }
          if (ancestors.length > 0) {
            setCollapsed((s) => {
              const n = new Set(s);
              for (const aid of ancestors) n.delete(aid);
              return n;
            });
          }
        }
        setSelectedId(created.id);
        setPendingScrollTaskId(created.id);
        // 사용자가 담당자를 명시적으로 지정하지 않은 경우에만 본인을 기본 담당자로
        const explicitAssigns = (data as any).assignments as { workerId: number; hours: number }[] | undefined;
        const uid = Number(user?.id);
        if ((!explicitAssigns || explicitAssigns.length === 0) && uid > 0) {
          try {
            await tasksApi.setAssignments(created.id, [{ workerId: uid, hours: 8 }]);
          } catch (e) {
            console.error('자동 담당자 지정 실패:', e);
          }
        } else if (explicitAssigns && explicitAssigns.length > 0) {
          // 명시적 담당자 저장 (create API 가 assignments 를 처리하지 않을 수 있으므로 명시 호출)
          try {
            await tasksApi.setAssignments(created.id, explicitAssigns);
          } catch (e) {
            console.error('담당자 저장 실패:', e);
          }
        }
      }
    }
    // [v0.9.7_131] load() 를 await 하지 않음 — 모달이 즉시 닫히도록.
    //   optimistic update 가 위에서 이미 적용되었으므로 화면은 즉시 갱신됨.
    //   백엔드 캐스케이드 결과(parent 일정 재계산 등)는 백그라운드 load() 가 반영.
    load().catch(() => { /* ignore */ });
    selfTriggered.current = true;
    notifyChanged();
  };
  const handleDelete = (t: Task) => {
    const { all: descIds } = collectDescendantsAndLeaves(t.id);
    const descCount = descIds.length;
    const msg =
      `작업: "${t.name}" (#${t.id})\n` +
      (descCount > 0 ? `하위 작업 ${descCount}건도 함께 삭제됩니다.\n` : '') +
      `\n이 작업은 되돌릴 수 없습니다.`;
    setConfirmOpts({
      title: '작업 삭제',
      message: msg,
      okLabel: '삭제',
      cancelLabel: '취소',
      danger: true,
      onOk: async () => {
        // [v0.9.7_178] 삭제 optimistic — 즉시 local state 에서 제거 후 DB 삭제, load() 는 백그라운드
        //   이전: await load() 로 인해 2-3초 UI 멈춤. 이제 클릭 → 즉시 사라짐.
        const removeIds = new Set<number>([t.id, ...descIds]);
        setTasks((cur) => cur.filter((x) => !removeIds.has(x.id)));
        if (selectedId === t.id) setSelectedId(null);
        try {
          await tasksApi.remove(t.id, user?.name, user?.id);
        } catch (e) {
          console.error('삭제 실패, 복원 시도:', e);
          // 실패 시 load() 로 서버 상태 복원
          await load();
          return;
        }
        // 백그라운드 sync (parent date 캐스케이드 등) — UI 는 이미 반영됨
        load().catch(() => { /* ignore */ });
        selfTriggered.current = true;
        notifyChanged();
      },
    });
  };
  const handleResetBaseline = async (t: Task) => {
    if (effectiveRole !== 'admin') return;
    const { all: descIds } = collectDescendantsAndLeaves(t.id);
    const descCount = descIds.length;
    const msg =
      `📌 베이스라인(계획 일정)을 재설정합니다.\n\n` +
      `  작업: "${t.name}" (#${t.id})\n` +
      (descCount > 0 ? `  하위 작업 ${descCount}건도 함께 재설정됩니다.\n` : '') +
      `\n현재 시작일/종료일이 "최초 계획"으로 기록됩니다.\n` +
      `이후 납기 준수율·일정 편차 지표의 기준이 됩니다.\n\n진행할까요?`;
    if (!confirm(msg)) return;
    try {
      const r = await tasksApi.resetBaseline(t.id, user?.authRole || '', true);
      alert(`✅ 베이스라인 재설정 완료 (${r.affected}건)`);
      await load();
    } catch (e: unknown) {
      const err = e as { response?: { data?: { message?: string } } };
      alert('❌ 재설정 실패: ' + (err?.response?.data?.message || String(e)));
    }
  };
  const adjustStartForPredecessors = (taskId: number, predecessorsStr: string): Partial<Task> | null => {
    if (!predecessorsStr) return null;
    const predIds = predecessorsStr.split(',').map((s) => parseInt(s.trim(), 10)).filter((n) => !isNaN(n));
    if (predIds.length === 0) return null;
    let maxEnd: Date | null = null;
    for (const pid of predIds) {
      const pred = taskById.get(pid);
      if (pred?.end) {
        const d = parseISO(pred.end);
        if (d && (!maxEnd || d > maxEnd)) maxEnd = d;
      }
    }
    if (!maxEnd) return null;
    const task = taskById.get(taskId);
    const taskStart = task?.start ? parseISO(task.start) : null;
    if (taskStart && taskStart <= maxEnd) {
      // FS+1: 후속.시작 = 선행.종료 + 1 (1일 간격 유지)
      const newStart = addDays(maxEnd, 1);
      const taskEnd = task?.end ? parseISO(task.end) : null;
      const duration = taskStart && taskEnd ? diffDays(taskStart, taskEnd) : 0;
      return { start: fmtISO(newStart), end: fmtISO(addDays(newStart, Math.max(0, duration))) };
    }
    return null;
  };

  /**
   * patch 응답의 parentUpdates 를 즉시 setTasks 에 반영 — 부모 작업 바가 load() 없이 갱신됨.
   * leaf patch / cascade patch 모두에서 사용.
   */
  const applyParentUpdates = (res: any) => {
    if (!res?.parentUpdates || res.parentUpdates.length === 0) return;
    const puMap = new Map<number, { start?: string; end?: string }>();
    for (const p of res.parentUpdates as any[]) puMap.set(p.id, p);
    setTasks((cur) => cur.map((t) => {
      const pu = puMap.get(t.id);
      if (!pu) return t;
      return { ...t, start: pu.start ?? t.start, end: pu.end ?? t.end };
    }));
  };

  /**
   * 선행작업(predecessor)의 시작/종료 변경 시 후속 작업(dependent)을 직렬로 forward cascade.
   * - FS+1 규칙: 후속.시작 = 선행.종료 + 1 (1일 간격 유지)
   * - 이미 조건을 만족하면 변경 없음 (불필요한 patch 회피)
   * - duration 유지 (newEnd = newStart + duration)
   * - transitive: 후속의 후속까지 BFS 로 처리
   * - **R5 #1/#2 회피**: 직렬 await 로 진행 (병렬 시 backend recalculateParentDates race)
   */
  const cascadeDependentsByEndChange = async (rootId: number, rootNewEnd: string) => {
    if (!rootNewEnd) return;
    // dependents 인덱스: predId -> dependent task[]
    const depsBy = new Map<number, Task[]>();
    for (const t of tasks) {
      if (!t.predecessors) continue;
      const ids = t.predecessors.split(',').map((s) => parseInt(s.trim(), 10)).filter((n) => !isNaN(n));
      for (const pid of ids) {
        if (!depsBy.has(pid)) depsBy.set(pid, []);
        depsBy.get(pid)!.push(t);
      }
    }
    if (depsBy.size === 0) return;
    // 작업별 현재(working) 날짜 — 첫 root 의 end 는 새 값으로 override
    const workEnd = new Map<number, string>();
    const workStart = new Map<number, string>();
    for (const t of tasks) {
      if (t.start) workStart.set(t.id, t.start);
      if (t.end) workEnd.set(t.id, t.end);
    }
    workEnd.set(rootId, rootNewEnd);
    const visited = new Set<number>();
    const queue: number[] = [rootId];
    while (queue.length > 0) {
      const cid = queue.shift()!;
      if (visited.has(cid)) continue;
      visited.add(cid);
      const curEnd = workEnd.get(cid);
      if (!curEnd) continue;
      const predEnd = parseISO(curEnd);
      if (!predEnd) continue;
      const dependents = depsBy.get(cid) ?? [];
      for (const dep of dependents) {
        const ws = workStart.get(dep.id);
        const we = workEnd.get(dep.id);
        if (!ws || !we) continue;
        const ds = parseISO(ws); const de = parseISO(we);
        if (!ds || !de) continue;
        const minStart = addDays(predEnd, 1); // FS+1: 후속.시작 = 선행.종료 + 1
        if (ds >= minStart) continue; // 이미 1일 이상 간격 — skip
        const duration = diffDays(ds, de);
        const ns = fmtISO(minStart);
        const ne = fmtISO(addDays(minStart, Math.max(0, duration)));
        workStart.set(dep.id, ns);
        workEnd.set(dep.id, ne);
        // 직렬 patch (R5 #1/#2 회피) — patchTask 재호출 X (재귀 무한루프 방지) → 직접 API
        setTasks((cur) => cur.map((t) => (t.id === dep.id ? { ...t, start: ns, end: ne } : t)));
        try {
          const res: any = await tasksApi.patch(dep.id, { start: ns, end: ne, changedBy: user?.name, changedById: user?.id } as any);
          applyParentUpdates(res); // 부모 작업 바 즉시 갱신
        } catch (e) {
          console.error('cascade dependent shift 실패:', dep.id, e);
        }
        queue.push(dep.id); // 후속의 후속 처리
      }
    }
  };

  type ReverseCascadeStep = {
    predId: number;
    isParent: boolean;
    origStart: string;
    origEnd: string;
    newStart: string;
    newEnd: string;
    leafShifts: Array<{ leafId: number; newStart: string; newEnd: string }>;
  };

  /**
   * Dry-run: 후속.시작 변경 시 영향받는 선행 cascade plan 계산 (patch 없음).
   * @returns 빈 배열이면 위반 없음 (cascade 불필요)
   */
  const computeReverseCascadePlan = (rootId: number, rootNewStart: string, rootPredecessorsOverride?: string): ReverseCascadeStep[] => {
    const plan: ReverseCascadeStep[] = [];
    if (!rootNewStart) return plan;
    const workEnd = new Map<number, string>();
    const workStart = new Map<number, string>();
    for (const t of tasks) {
      if (t.start) workStart.set(t.id, t.start);
      if (t.end) workEnd.set(t.id, t.end);
    }
    workStart.set(rootId, rootNewStart);
    const visited = new Set<number>();
    const queue: number[] = [rootId];
    while (queue.length > 0) {
      const cid = queue.shift()!;
      if (visited.has(cid)) continue;
      visited.add(cid);
      const predString = (cid === rootId && rootPredecessorsOverride !== undefined)
        ? rootPredecessorsOverride
        : taskById.get(cid)?.predecessors;
      if (!predString) continue;
      const predIds = predString.split(',').map((s) => parseInt(s.trim(), 10)).filter((n) => !isNaN(n));
      if (predIds.length === 0) continue;
      const sucStartStr = workStart.get(cid);
      if (!sucStartStr) continue;
      const sucStart = parseISO(sucStartStr);
      if (!sucStart) continue;
      const maxAllowedPE = addDays(sucStart, -1);
      for (const pid of predIds) {
        const peStr = workEnd.get(pid);
        const psStr = workStart.get(pid);
        if (!peStr || !psStr) continue;
        const pe = parseISO(peStr); const ps = parseISO(psStr);
        if (!pe || !ps) continue;
        if (pe <= maxAllowedPE) continue;
        const shiftDays = -diffDays(maxAllowedPE, pe);
        const newPS = fmtISO(addDays(ps, shiftDays));
        const newPE = fmtISO(maxAllowedPE);
        const predChildren = childrenOfMap.get(pid) || [];
        const isParent = predChildren.length > 0;
        const leafShifts: Array<{ leafId: number; newStart: string; newEnd: string }> = [];
        if (isParent) {
          const { all: descIds, leaves: predLeaves } = collectDescendantsAndLeaves(pid);
          // working map 업데이트 (자손 포함)
          for (const did of descIds) {
            const dt = taskById.get(did);
            if (!dt?.start || !dt?.end) continue;
            const ds = parseISO(dt.start); const de = parseISO(dt.end);
            if (!ds || !de) continue;
            workStart.set(did, fmtISO(addDays(ds, shiftDays)));
            workEnd.set(did, fmtISO(addDays(de, shiftDays)));
          }
          for (const lid of predLeaves) {
            const dt = taskById.get(lid);
            if (!dt?.start || !dt?.end) continue;
            const ls = parseISO(dt.start); const le = parseISO(dt.end);
            if (!ls || !le) continue;
            leafShifts.push({
              leafId: lid,
              newStart: fmtISO(addDays(ls, shiftDays)),
              newEnd: fmtISO(addDays(le, shiftDays)),
            });
          }
        }
        workStart.set(pid, newPS);
        workEnd.set(pid, newPE);
        plan.push({ predId: pid, isParent, origStart: psStr, origEnd: peStr, newStart: newPS, newEnd: newPE, leafShifts });
        queue.push(pid);
      }
    }
    return plan;
  };

  /** plan 적용 — leaf 직렬 patch (R5 #1/#2 회피) */
  const applyReverseCascadePlan = async (plan: ReverseCascadeStep[]) => {
    for (const step of plan) {
      // 로컬 즉시 반영
      setTasks((cur) => cur.map((t) => {
        if (t.id === step.predId) return { ...t, start: step.newStart, end: step.newEnd };
        if (step.isParent) {
          const ls = step.leafShifts.find((x) => x.leafId === t.id);
          if (ls) return { ...t, start: ls.newStart, end: ls.newEnd };
        }
        return t;
      }));
      if (!step.isParent) {
        // leaf predecessor — 직접 patch
        try {
          const res: any = await tasksApi.patch(step.predId, { start: step.newStart, end: step.newEnd, changedBy: user?.name, changedById: user?.id } as any);
          applyParentUpdates(res);
        } catch (e) {
          console.error('reverse cascade predecessor shift 실패:', step.predId, e);
        }
      } else {
        // parent — leaf 자손만 직렬 patch
        for (const ls of step.leafShifts) {
          try {
            const res: any = await tasksApi.patch(ls.leafId, { start: ls.newStart, end: ls.newEnd, changedBy: user?.name, changedById: user?.id } as any);
            applyParentUpdates(res);
          } catch (e) {
            console.error('reverse cascade parent-leaf shift 실패:', ls.leafId, e);
          }
        }
      }
    }
    selfTriggered.current = true;
    notifyChanged();
  };

  /**
   * Reverse cascade plan 확인 팝업 — 사용자 변경 적용 **이전**에 호출.
   * @returns true 면 진행, false 면 사용자 변경 자체를 abort 해야 함.
   */
  const confirmReverseCascade = async (plan: ReverseCascadeStep[]): Promise<boolean> => {
    if (plan.length === 0) return true;
    const lines = plan.map((s) => {
      const t = taskById.get(s.predId);
      const name = t?.name ?? `#${s.predId}`;
      return `  · "${name}" : ${s.origStart} ~ ${s.origEnd}  →  ${s.newStart} ~ ${s.newEnd}`;
    });
    const msg =
      `후속작업의 시작일이 선행작업 종료일 이전으로 조정됩니다.\n` +
      `다음 선행작업의 일정도 함께 앞당겨집니다 (기간 유지):\n\n` +
      lines.join('\n') +
      `\n\n진행하시겠습니까? (취소 시 모든 변경이 적용되지 않습니다)`;
    return await new Promise<boolean>((resolve) => {
      setConfirmOpts({
        title: '선행작업 일정 자동 조정',
        message: msg,
        okLabel: '조정',
        cancelLabel: '취소',
        onOk: () => resolve(true),
        onCancel: () => resolve(false),
      });
    });
  };

  const patchTask = async (id: number, patch: Partial<Task>) => {
    let finalPatch = { ...patch };
    // 진행률↔상태 자동 동기화
    if ('progress' in finalPatch && finalPatch.progress === 100) {
      finalPatch.status = 'completed';
    } else if ('progress' in finalPatch && finalPatch.progress !== undefined && finalPatch.progress < 100) {
      const cur = taskById.get(id);
      if (cur?.status === 'completed') finalPatch.status = 'in-progress';
    }
    if ('status' in finalPatch && finalPatch.status === 'completed') {
      finalPatch.progress = 100;
    } else if ('status' in finalPatch && finalPatch.status !== 'completed') {
      const cur = taskById.get(id);
      if (cur?.progress === 100) finalPatch.progress = 0;
    }

    // [v0.9.7_98/_99] 선행작업만 변경되고 사용자가 start 를 변경하지 않은 경우:
    //   → 선행작업을 앞으로 당기지 말고, **편집 중인 작업의 start 를 max(선행.end)+1 로 자동 이동** (기간 유지).
    //   하위가 있는 부모 작업이면 → shiftTaskDates 로 위임해 자손까지 함께 이동 (R5 #1 직렬 patch 규칙 준수).
    //   그 후 predecessors 만 별도 patch 하고 patchTask 종료.
    if ('predecessors' in patch && !('start' in patch)) {
      const predStr = String(patch.predecessors ?? '');
      if (predStr) {
        const predIds = predStr.split(',').map((s) => parseInt(s.trim(), 10)).filter((n) => !isNaN(n));
        let maxPredEnd: Date | null = null;
        for (const pid of predIds) {
          if (pid === id) continue; // 자기 자신 무시
          const pred = taskById.get(pid);
          if (pred?.end) {
            const d = parseISO(pred.end);
            if (d && (!maxPredEnd || d > maxPredEnd)) maxPredEnd = d;
          }
        }
        if (maxPredEnd) {
          const cur = taskById.get(id);
          const curStart = cur?.start ? parseISO(cur.start) : null;
          if (curStart && curStart <= maxPredEnd) {
            const newStartIso = fmtISO(addDays(maxPredEnd, 1));
            const hasChildren = (childrenOfMap.get(id) || []).length > 0;
            if (hasChildren) {
              // 자손 포함 일괄 이동 — shiftTaskDates 가 leaf 직렬 patch 처리
              await shiftTaskDates(id, newStartIso, 'start');
              // predecessors 만 별도 patch (start/end 는 위에서 이미 처리됨)
              try {
                const res: any = await tasksApi.patch(id, { predecessors: finalPatch.predecessors, changedBy: user?.name, changedById: user?.id } as any);
                applyParentUpdates(res);
                selfTriggered.current = true;
                notifyChanged();
              } catch (e) {
                console.error('predecessors only patch 실패:', id, e);
              }
              return; // patchTask 종료 — 아래 reverse cascade / cascadeFromPredEnd 는 shiftTaskDates 가 이미 처리
            } else {
              // leaf 작업: finalPatch 에 start/end 채워 기존 흐름으로 처리
              const curEnd = cur?.end ? parseISO(cur.end) : null;
              const duration = (curStart && curEnd) ? diffDays(curStart, curEnd) : 0;
              const newStart = addDays(maxPredEnd, 1);
              finalPatch.start = fmtISO(newStart);
              finalPatch.end = fmtISO(addDays(newStart, Math.max(0, duration)));
            }
          }
        }
      }
    }

    // === Reverse cascade 사전 확인 ===
    // 사용자 변경 적용 **이전**에 plan 계산 + 팝업.
    // 취소 시 patch/setTasks/cascade 모두 abort — 어떠한 변경도 적용되지 않음.
    let reversePlan: ReverseCascadeStep[] = [];
    // [v0.9.7_98] 위에서 이미 successor를 앞으로 당겨 정책을 만족시켰으면 reverse cascade 불필요
    const successorAutoShifted = ('predecessors' in patch && !('start' in patch) && 'start' in finalPatch);
    const startForReverse = successorAutoShifted
      ? undefined
      : (finalPatch.start as string | undefined)
        ?? ('predecessors' in patch ? taskById.get(id)?.start : undefined);
    if (startForReverse) {
      const predOverride = 'predecessors' in patch ? String(patch.predecessors ?? '') : undefined;
      reversePlan = computeReverseCascadePlan(id, startForReverse, predOverride);
    }
    if (reversePlan.length > 0) {
      const ok = await confirmReverseCascade(reversePlan);
      if (!ok) return; // 취소 — 후속 변경도 적용하지 않음
    }

    // === 사용자 변경 적용 ===
    setTasks((cur) => cur.map((t) => (t.id === id ? { ...t, ...finalPatch } : t)));
    const newEndForCascade = (finalPatch.end as string | undefined) ?? undefined;
    try {
      const res: any = await tasksApi.patch(id, { ...finalPatch, changedBy: user?.name, changedById: user?.id } as any);
      // 서버에서 갱신된 상위 작업 날짜를 즉시 로컬에 반영
      if (res.parentUpdates && res.parentUpdates.length > 0) {
        const puMap = new Map<number, { start?: string; end?: string }>();
        for (const p of res.parentUpdates as any[]) puMap.set(p.id, p);
        setTasks((cur) => cur.map((t) => {
          const pu = puMap.get(t.id);
          if (!pu) return t;
          return { ...t, start: pu.start ?? t.start, end: pu.end ?? t.end };
        }));
      }
      selfTriggered.current = true;
      notifyChanged();
      // 1) Forward cascade (선행 종료 변경 → 후속 push)
      if (newEndForCascade) {
        await cascadeDependentsByEndChange(id, newEndForCascade);
      } else if ('start' in finalPatch && finalPatch.start) {
        const cur = taskById.get(id);
        if (cur?.end) await cascadeDependentsByEndChange(id, cur.end);
      }
      // 2) Reverse cascade — 위에서 사전 확인 완료된 plan 만 적용
      if (reversePlan.length > 0) {
        await applyReverseCascadePlan(reversePlan);
      }
    } catch (e) {
      console.error(e);
      load();
    }
  };

  // 레벨 조정 (Tab: 하위로, Shift+Tab: 상위로) — 레거시 index.html indentTask/outdentTask 포팅
  const indentTask = async (id: number) => {
    const t = taskById.get(id);
    if (!t) {
      alert('작업 정보를 찾을 수 없습니다. 새로고침 후 다시 시도해주세요.');
      return;
    }
    // id 기반 비교로 참조 미스매치 방지
    const targetParent = t.parentId ?? null;
    const siblings = tasks
      .filter((x) => (x.parentId ?? null) === targetParent)
      .sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id);
    const idx = siblings.findIndex((s) => s.id === id);
    if (idx < 0) {
      // 극히 드문 케이스: taskById 에는 있지만 tasks 배열에 없음 → 강제 새로고침
      alert('현재 작업이 목록과 동기화되지 않았습니다. 새로고침 후 다시 시도해주세요.');
      return;
    }
    if (idx === 0) {
      alert('이전 형제 작업이 없어 하위로 이동할 수 없습니다.');
      return;
    }
    const newParent = siblings[idx - 1];
    setCollapsed((s) => { const n = new Set(s); n.delete(newParent.id); return n; });
    try {
      await patchTask(id, { parentId: newParent.id });
    } catch (e: any) {
      alert(`하위로 이동 실패: ${e?.response?.data?.message || e?.message || '알 수 없는 오류'}`);
    }
  };
  const outdentTask = async (id: number) => {
    const t = taskById.get(id);
    if (!t) {
      alert('작업 정보를 찾을 수 없습니다. 새로고침 후 다시 시도해주세요.');
      return;
    }
    if (t.parentId == null) {
      alert('이미 최상위 레벨입니다.');
      return;
    }
    const parent = t.parentId != null ? taskById.get(t.parentId) : undefined;
    const newParentId = parent ? (parent.parentId ?? null) : null;
    try {
      await patchTask(id, { parentId: newParentId });
    } catch (e: any) {
      alert(`상위로 이동 실패: ${e?.response?.data?.message || e?.message || '알 수 없는 오류'}`);
    }
  };

  // Assignee dropdown
  const openAsgnDD = (e: React.MouseEvent, t: Task) => {
    e.stopPropagation();
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const ddW = 310;
    // 하단 경계: 작업표 좌측 패널(leftPaneRef) 의 바닥 — 가로 스크롤바/Windows 작업표시줄 아래 숨김 방지
    const lp = leftPaneRef.current;
    const lpRect = lp?.getBoundingClientRect();
    const bottomLimit = lpRect ? lpRect.bottom - 4 : (window.innerHeight - 8);
    const topLimit = lpRect ? lpRect.top + 4 : 8;
    const vw = window.innerWidth;

    // 위치: 클릭한 셀의 오른쪽 옆(이름 옆)에 배치 — 기본
    let left = rect.right + 6;
    // 우측 공간 부족하면 좌측으로 플립
    if (left + ddW > vw - 8) left = Math.max(8, rect.left - ddW - 6);
    // 그래도 넘치면 8px 마진 내로
    if (left < 8) left = 8;

    // 세로: 셀 상단과 맞추되, bottomLimit 를 넘지 않게 끌어올림
    const desiredH = 440; // 일반적인 팝업 필요 높이
    let top = rect.top;
    if (top + desiredH > bottomLimit) top = Math.max(topLimit, bottomLimit - desiredH);
    if (top < topLimit) top = topLimit;

    // CSS max-height 로도 bottomLimit 제한: 실제 사용 가능 높이 전달
    const maxH = Math.max(120, bottomLimit - top);
    const map = new Map<number, number>();
    for (const a of t.assignments || []) map.set(a.workerId, a.hours);
    // 본인 소속 범위 사용자만 + 기존 배정된 사용자는 범위 밖이더라도 표시
    const scopedSet = visibleWorkerIds;
    const baseList = scopedSet ? workers.filter((w) => scopedSet.has(w.id) || map.has(w.id)) : workers;
    setAsgnDD({
      taskId: t.id,
      top,
      left,
      maxH,
      search: '',
      draft: baseList.map((w) => ({
        workerId: w.id,
        hours: map.get(w.id) ?? 8,
        checked: map.has(w.id),
      })),
    });
  };
  const closeAsgnDD = () => setAsgnDD(null);
  const saveAsgnDD = async () => {
    if (!asgnDD) return;
    const assignments = asgnDD.draft
      .filter((d) => d.checked)
      .map((d) => ({ workerId: d.workerId, hours: d.hours }));
    try {
      await tasksApi.setAssignments(asgnDD.taskId, assignments);
      setTasks((cur) => cur.map((t) => (t.id === asgnDD.taskId ? { ...t, assignments } : t)));
      selfTriggered.current = true;
      notifyChanged();
    } catch (e) {
      console.error(e);
    }
    setAsgnDD(null);
  };

  // Tags

  const openTagsDD = useCallback((e: React.MouseEvent, t: Task) => {
    e.stopPropagation();
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const ddH = 280, ddW = 240;
    let top = rect.bottom + 4, left = rect.left;
    if (top + ddH > window.innerHeight) top = Math.max(8, rect.top - ddH - 4);
    if (left + ddW > window.innerWidth) left = window.innerWidth - ddW - 8;
    setTagsDD({
      taskId: t.id, top, left,
      draft: [...(t.tags || [])],
      newTag: '',
    });
  }, []);

  const saveTagsDD = useCallback(async () => {
    if (!tagsDD) return;
    try {
      await tasksApi.setTags(tagsDD.taskId, tagsDD.draft);
      setTasks((cur) => cur.map((t) => t.id === tagsDD.taskId ? { ...t, tags: [...tagsDD.draft] } : t));
      selfTriggered.current = true;
      notifyChanged();
    } catch {}
    setTagsDD(null);
  }, [tagsDD]);

  // 키보드 단축키
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (showModal || asgnDD || tagsDD) return;
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        openNewTask(null);
      } else if (e.key === 'Delete' && selectedId) {
        const t = taskById.get(selectedId);
        if (t) handleDelete(t);
      } else if (e.key === 'F2' && selectedId) {
        const t = taskById.get(selectedId);
        if (t) openEditTask(t);
      } else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && tree.length > 0) {
        e.preventDefault();
        const idx = tree.findIndex((r) => r.task.id === selectedId);
        const next = e.key === 'ArrowDown'
          ? Math.min(tree.length - 1, idx + 1)
          : Math.max(0, idx - 1);
        setSelectedId(tree[next < 0 ? 0 : next].task.id);
      } else if (e.key === 'Tab' && selectedId) {
        e.preventDefault();
        if (e.shiftKey) outdentTask(selectedId);
        else indentTask(selectedId);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showModal, asgnDD, selectedId, taskById, tree]);

  // ── 행 드래그 이동 핸들러 ──
  const onDragStart = (e: React.MouseEvent, treeIdx: number, taskId: number) => {
    e.preventDefault();
    e.stopPropagation();
    dragRef.current = { taskId, startY: e.clientY, treeIdx };
    setDragState({ dragIdx: treeIdx, overIdx: treeIdx, overHalf: 'top' });
    document.body.style.cursor = 'grabbing';
    document.body.classList.add('col-resizing'); // prevent text selection
  };
  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      if (!dragRef.current) return;
      const lp = leftPaneRef.current;
      if (!lp) return;
      const tableRect = lp.getBoundingClientRect();
      // 스크롤 오프셋 반영한 행 인덱스 계산
      const relY = e.clientY - tableRect.top + lp.scrollTop - GANTT_HEADER_H;
      const rowF = relY / ROW_H;
      const overIdx = Math.max(0, Math.min(tree.length - 1, Math.floor(rowF)));
      // 행 내 상/하반부 구분 — 드롭 위치 의도 판정 (top = 해당 행 앞에 삽입, bottom = 뒤에 삽입)
      const overHalf: 'top' | 'bottom' = (rowF - overIdx) < 0.5 ? 'top' : 'bottom';
      setDragState((prev) => prev ? { ...prev, overIdx, overHalf } : null);

      // 자동 스크롤 (상하 가장자리 근접 시)
      const edgeZone = 30;
      if (e.clientY - tableRect.top < edgeZone) {
        lp.scrollTop -= 6;
      } else if (tableRect.bottom - e.clientY < edgeZone) {
        lp.scrollTop += 6;
      }
    };
    const onUp = async () => {
      if (!dragRef.current || !dragState) {
        dragRef.current = null;
        setDragState(null);
        return;
      }
      document.body.style.cursor = '';
      document.body.classList.remove('col-resizing');

      const fromIdx = dragState.dragIdx;
      const toIdx = dragState.overIdx;
      dragRef.current = null;
      setDragState(null);

      if (fromIdx === toIdx) return;

      const movedNode = tree[fromIdx];
      if (!movedNode) return;
      const movedTask = movedNode.task;
      const targetNode = tree[toIdx];
      if (!targetNode) return;

      // 같은 부모 내에서 이동하는 경우: sortOrder 재계산
      // 다른 부모로 이동하는 경우: parentId + sortOrder 변경
      const targetParentId = targetNode.task.parentId ?? null;
      const movedParentId = movedTask.parentId ?? null;

      // 대상 위치 기준 같은 부모의 형제들
      const siblings = tasks
        .filter((t) => (t.parentId ?? null) === targetParentId && t.id !== movedTask.id)
        .sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id);

      // 대상의 형제 내 위치 찾기
      const targetSibIdx = siblings.findIndex((t) => t.id === targetNode.task.id);
      let newSortOrder: number;
      // 커서 위치(상/하반부) 기반 삽입 지점 결정 — 사용자 의도 그대로 반영
      const insertBefore = dragState.overHalf === 'top';
      if (targetSibIdx < 0) {
        newSortOrder = 0;
      } else if (insertBefore) {
        // 대상 앞에 삽입
        newSortOrder = targetSibIdx > 0
          ? (siblings[targetSibIdx - 1].sortOrder + siblings[targetSibIdx].sortOrder) / 2
          : siblings[targetSibIdx].sortOrder - 1;
      } else {
        // 대상 뒤에 삽입
        newSortOrder = targetSibIdx < siblings.length - 1
          ? (siblings[targetSibIdx].sortOrder + siblings[targetSibIdx + 1].sortOrder) / 2
          : siblings[targetSibIdx].sortOrder + 1;
      }

      const patch: Partial<Task> = { sortOrder: newSortOrder };
      if (targetParentId !== movedParentId) {
        patch.parentId = targetParentId as any;
      }
      await patchTask(movedTask.id, patch);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => { window.removeEventListener('mousemove', onMove); window.removeEventListener('mouseup', onUp); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dragState, tree, tasks]);

  /* ── 간트 바 드래그 (이동 / 리사이즈) ── */
  /** 특정 taskId의 모든 자손 ID를 수집 */
  const collectDescendants = useCallback((rootId: number): number[] => {
    const result: number[] = [];
    const stack = [rootId];
    const seen = new Set<number>();
    while (stack.length > 0) {
      const pid = stack.pop()!;
      if (seen.has(pid)) continue;
      seen.add(pid);
      const children = childrenOfMap.get(pid) || [];
      for (const c of children) {
        result.push(c.id);
        stack.push(c.id);
      }
    }
    return result;
  }, [childrenOfMap]);

  /** 특정 taskId의 모든 자손 + 리프 자손을 한 번의 DFS로 수집 */
  const collectDescendantsAndLeaves = useCallback((rootId: number): { all: number[]; leaves: number[] } => {
    const all: number[] = [];
    const leaves: number[] = [];
    const stack = [rootId];
    const seen = new Set<number>();
    while (stack.length > 0) {
      const pid = stack.pop()!;
      if (seen.has(pid)) continue;
      seen.add(pid);
      const children = childrenOfMap.get(pid) || [];
      if (pid !== rootId) {
        all.push(pid);
        if (children.length === 0) leaves.push(pid);
      }
      for (const c of children) stack.push(c.id);
    }
    return { all, leaves };
  }, [childrenOfMap]);


  const ganttDragRef = useRef<{
    taskId: number; mode: 'move' | 'resize-left' | 'resize-right';
    startX: number; origStart: string; origEnd: string;
    /** 상위 작업 이동 시 자손들의 원래 날짜 (id → {start, end}) */
    descendants: Map<number, { start: string; end: string }>;
    /** 리프 자손 ID 목록 (서버 patch 대상) */
    leafIds: number[];
  } | null>(null);
  /** 간트 드래그 미리보기 (taskId → {start, end}), 상위 이동 시 자손 포함 */
  const [ganttDragPreview, setGanttDragPreview] = useState<Map<number, { start: string; end: string }> | null>(null);
  // [v0.9.8_50] 드래그한 바(클릭한 작업) id — 날짜 라벨을 이 작업에만 표시 (parent/root 이동 시 하위는 숨김)
  const [ganttDragRootId, setGanttDragRootId] = useState<number | null>(null);
  /** stale closure 방지를 위한 ref */
  const ganttPreviewRef = useRef<Map<number, { start: string; end: string }> | null>(null);
  ganttPreviewRef.current = ganttDragPreview;

  const onGanttBarMouseDown = useCallback((e: React.MouseEvent, taskId: number, mode: 'move' | 'resize-left' | 'resize-right') => {
    e.preventDefault();
    e.stopPropagation();
    const t = taskById.get(taskId);
    if (!t?.start || !t?.end) return;
    // 이동 시 자손 날짜 수집
    const descendants = new Map<number, { start: string; end: string }>();
    let leafIds: number[] = [];
    if (mode === 'move') {
      const { all: descIds, leaves } = collectDescendantsAndLeaves(taskId);
      for (const did of descIds) {
        const dt = taskById.get(did);
        if (dt?.start && dt?.end) descendants.set(did, { start: dt.start, end: dt.end });
      }
      leafIds = leaves;
    }
    ganttDragRef.current = { taskId, mode, startX: e.clientX, origStart: t.start, origEnd: t.end, descendants, leafIds };
    // [v0.9.8_40] 클릭 즉시 현재 시작/종료일 라벨 표시 — 이동 전부터 날짜 가시화
    const initPreview = new Map<number, { start: string; end: string }>();
    initPreview.set(taskId, { start: t.start, end: t.end });
    if (mode === 'move') {
      for (const [did, orig] of descendants) initPreview.set(did, { start: orig.start, end: orig.end });
    }
    setGanttDragPreview(initPreview);
    setGanttDragRootId(taskId); // [v0.9.8_50] 라벨은 클릭한 이 작업에만 표시
    document.body.style.cursor = mode === 'move' ? 'grabbing' : 'col-resize';
    document.body.classList.add('col-resizing');
  }, [taskById, collectDescendantsAndLeaves]);

  /**
   * 상위(부모) 작업의 시작일/종료일 변경을 처리하는 shift 로직.
   *  - 변경 delta 만큼 자기 자신 + 모든 자손의 시작일/종료일을 함께 이동
   *  - 기간은 유지 (shift 방식, resize 아님)
   *  - 서버 patch는 리프만 (중간 부모는 recalculateParentDates 가 자동 반영)
   */
  const shiftTaskDates = useCallback(async (taskId: number, newDate: string, anchor: 'start' | 'end') => {
    const t = taskById.get(taskId);
    if (!t?.start || !t?.end || !newDate) return;
    const origAnchor = parseISO(anchor === 'start' ? t.start : t.end);
    const newAnchor = parseISO(newDate);
    if (!origAnchor || !newAnchor) return;
    const deltaDays = diffDays(origAnchor, newAnchor);
    if (deltaDays === 0) return;

    const origS = parseISO(t.start)!;
    const origE = parseISO(t.end)!;
    const { all: descIds, leaves: leafIds } = collectDescendantsAndLeaves(taskId);

    const preview = new Map<number, { start: string; end: string }>();
    preview.set(taskId, { start: fmtISO(addDays(origS, deltaDays)), end: fmtISO(addDays(origE, deltaDays)) });
    for (const did of descIds) {
      const dt = taskById.get(did);
      if (dt?.start && dt?.end) {
        const ds = parseISO(dt.start);
        const de = parseISO(dt.end);
        if (ds && de) preview.set(did, { start: fmtISO(addDays(ds, deltaDays)), end: fmtISO(addDays(de, deltaDays)) });
      }
    }

    // === Reverse cascade 사전 확인 ===
    // setTasks/patch 적용 **이전**에 plan 계산 + 팝업.
    // 취소 시 모든 변경 abort.
    const movedSelf = preview.get(taskId);
    let reversePlan: ReverseCascadeStep[] = [];
    if (movedSelf?.start) {
      reversePlan = computeReverseCascadePlan(taskId, movedSelf.start);
    }
    if (reversePlan.length > 0) {
      const ok = await confirmReverseCascade(reversePlan);
      if (!ok) return; // 취소 — shift 자체를 적용하지 않음
    }

    // 로컬 즉시 반영
    setTasks((cur) => cur.map((tt) => {
      const p = preview.get(tt.id);
      return p ? { ...tt, start: p.start, end: p.end } : tt;
    }));

    // 리프를 직렬 patch (병렬 시 backend recalculateParentDates 레이스로 부모 MIN/MAX가 구값으로 덮어쓰는 버그 방지)
    if (leafIds.length === 0) {
      const selfDates = preview.get(taskId);
      if (selfDates) {
        try {
          const res: any = await tasksApi.patch(taskId, { start: selfDates.start, end: selfDates.end, changedBy: user?.name, changedById: user?.id } as any);
          applyParentUpdates(res);
        } catch (e) { console.error('self shift patch 실패:', taskId, e); }
      }
    } else {
      for (const lid of leafIds) {
        const dates = preview.get(lid);
        if (!dates) continue;
        try {
          const res: any = await tasksApi.patch(lid, { start: dates.start, end: dates.end, changedBy: user?.name, changedById: user?.id } as any);
          applyParentUpdates(res);
        } catch (e) { console.error('상위 shift patch 실패:', lid, e); }
      }
    }
    selfTriggered.current = true;
    notifyChanged();
    // Forward cascade (선행 종료 변경 → 후속 push)
    if (movedSelf?.end) {
      await cascadeDependentsByEndChange(taskId, movedSelf.end);
    }
    // Reverse cascade — 위에서 사전 확인 완료된 plan 만 적용
    if (reversePlan.length > 0) {
      await applyReverseCascadePlan(reversePlan);
    }
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [taskById, collectDescendantsAndLeaves, user]);

  /** 상위(부모) 작업의 종료일 단순 변경 — 시작일/하위 불변, 하위 최대 종료일 검증 */
  const changeParentEnd = useCallback((taskId: number, newEnd: string) => {
    if (!newEnd) return;
    const t = taskById.get(taskId);
    if (!t) return;
    const descIds = collectDescendants(taskId);
    let maxDescEnd = '';
    for (const did of descIds) {
      const dt = taskById.get(did);
      if (dt?.end && dt.end > maxDescEnd) maxDescEnd = dt.end;
    }
    if (maxDescEnd && newEnd < maxDescEnd) {
      alert(`하위 작업의 최대 종료일(${maxDescEnd}) 이전으로는 설정할 수 없습니다.`);
      return;
    }
    if (t.start && newEnd < t.start) {
      alert('종료일은 시작일보다 빠를 수 없습니다.');
      return;
    }
    patchTask(taskId, { end: newEnd });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [taskById, collectDescendants]);

  useEffect(() => {
    const pxToDay = () => {
      if (cells.length === 0) return 0;
      const rangeStart = cells[0].start;
      const rangeEnd = cells[cells.length - 1].end;
      const totalDays = diffDays(rangeStart, rangeEnd) + 1;
      return totalDays > 0 ? totalDays / ganttWidth : 0;
    };
    const onMove = (e: MouseEvent) => {
      const d = ganttDragRef.current;
      if (!d) return;
      const dx = e.clientX - d.startX;
      const daysPer = pxToDay();
      const deltaDays = Math.round(dx * daysPer);
      if (deltaDays === 0 && !ganttPreviewRef.current) return;
      const origS = parseISO(d.origStart)!;
      const origE = parseISO(d.origEnd)!;
      let newStart: Date, newEnd: Date;
      if (d.mode === 'move') {
        newStart = addDays(origS, deltaDays);
        newEnd = addDays(origE, deltaDays);
      } else if (d.mode === 'resize-left') {
        newStart = addDays(origS, deltaDays);
        newEnd = origE;
        if (newStart > newEnd) newStart = newEnd;
      } else {
        newStart = origS;
        newEnd = addDays(origE, deltaDays);
        if (newEnd < newStart) newEnd = newStart;
      }
      const preview = new Map<number, { start: string; end: string }>();
      preview.set(d.taskId, { start: fmtISO(newStart), end: fmtISO(newEnd) });
      // 이동 시 자손도 동일한 delta 적용
      if (d.mode === 'move' && d.descendants.size > 0) {
        for (const [did, orig] of d.descendants) {
          const ds = parseISO(orig.start);
          const de = parseISO(orig.end);
          if (ds && de) {
            preview.set(did, { start: fmtISO(addDays(ds, deltaDays)), end: fmtISO(addDays(de, deltaDays)) });
          }
        }
      }
      setGanttDragPreview(preview);
    };
    const onUp = async () => {
      const d = ganttDragRef.current;
      const preview = ganttPreviewRef.current; // ref에서 최신값 읽기
      ganttDragRef.current = null;
      setGanttDragPreview(null);
      setGanttDragRootId(null);
      document.body.style.cursor = '';
      document.body.classList.remove('col-resizing');

      if (!d || !preview || preview.size === 0) return;
      const main = preview.get(d.taskId);
      if (!main || (main.start === d.origStart && main.end === d.origEnd)) return;

      const hasDesc = d.descendants.size > 0;
      if (hasDesc) {
        // 로컬 상태 즉시 반영 (전체 미리보기)
        setTasks((cur) => cur.map((t) => {
          const p = preview.get(t.id);
          return p ? { ...t, start: p.start, end: p.end } : t;
        }));
        // 리프 작업만 순차적으로 서버 patch (중간 부모는 서버 recalculate에 위임)
        const leafIds = d.leafIds || [];
        // 리프 직렬 patch (backend recalculateParentDates 레이스 방지)
        for (const lid of leafIds) {
          const dates = preview.get(lid);
          if (!dates) continue;
          try {
            await tasksApi.patch(lid, { start: dates.start, end: dates.end, changedBy: user?.name, changedById: user?.id } as any);
          } catch (e) { console.error('간트 이동 patch 실패:', lid, e); }
        }
        selfTriggered.current = true;
        notifyChanged();
        await load();
      } else {
        // 하위(리프) 작업: 직접 patchTask
        patchTask(d.taskId, { start: main.start, end: main.end });
      }
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => { window.removeEventListener('mousemove', onMove); window.removeEventListener('mouseup', onUp); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cells, ganttWidth]);

  const parentCandidates = useMemo(() => {
    // 상위 작업 선택 드롭다운: 최상위(root) 작업만 표시
    // ※ tasks 는 화면 필터(start_from 등)에 의해 일부 root 가 빠질 수 있으므로
    //   roots_only API 결과인 `allRootProjects` 를 우선 사용해 누락 방지
    const dedup = new Map<number, Task>();
    for (const t of allRootProjects) dedup.set(t.id, t);
    for (const t of tasks) if (t.parentId == null) dedup.set(t.id, t);
    const roots = Array.from(dedup.values());
    if (!editingTask?.id) return roots; // 새 작업
    // 수정 시:
    //  - 자기 자신 제외
    //  - 현재 parentId 가 root 가 아니어도 목록에 포함 (현재 상위 작업이 보이도록)
    const result = roots.filter((t) => t.id !== editingTask.id);
    const pid = editingTask.parentId;
    if (pid != null && !result.some((t) => t.id === pid)) {
      const parent = tasks.find((t) => t.id === pid) || allRootProjects.find((t) => t.id === pid);
      if (parent && parent.id !== editingTask.id) result.unshift(parent);
    }
    return result;
  }, [tasks, allRootProjects, editingTask]);

  // 담당자 필터 드롭다운에 표시할 사용자 (역할 범위 내)
  const scopedWorkers = useMemo(() => {
    if (!visibleWorkerIds) return workers;
    return workers.filter((w) => visibleWorkerIds.has(w.id));
  }, [workers, visibleWorkerIds]);

  const [asgnSortAsc, setAsgnSortAsc] = useState(true);
  // org_id → 팀명(말단 leaf) 맵 — 사용자 department NULL 인 경우 대체 표시
  const orgLeafNameById = useMemo(() => {
    const m = new Map<number, string>();
    for (const o of orgs) m.set(o.id, o.name);
    return m;
  }, [orgs]);
  const workerTeamName = useCallback((w: Worker): string => {
    if (w.orgId && orgLeafNameById.has(w.orgId)) return orgLeafNameById.get(w.orgId) || '';
    return w.department || '';
  }, [orgLeafNameById]);
  const filteredWorkersForDD = useMemo(() => {
    if (!asgnDD) return [] as Worker[];
    // 드래프트에 담긴 사용자만 보여줌 (openAsgnDD 에서 scope + 기존 배정 포함하여 구성됨)
    const draftIds = new Set(asgnDD.draft.map((d) => d.workerId));
    const base = workers.filter((w) => draftIds.has(w.id));
    const q = asgnDD.search.toLowerCase();
    let list = q
      ? base.filter((w) =>
          w.name.toLowerCase().includes(q) ||
          workerTeamName(w).toLowerCase().includes(q) ||
          (w.role || '').toLowerCase().includes(q) ||
          (w.position || '').toLowerCase().includes(q),
        )
      : base;
    list = [...list].sort((a, b) => {
      const cmp = a.name.localeCompare(b.name, 'ko');
      return asgnSortAsc ? cmp : -cmp;
    });
    return list;
  }, [workers, asgnDD, asgnSortAsc, workerTeamName]);

  // [v0.9.7_173] 표 상단 노출 건수 = 모든 필터(scope/preset/날짜/상태/지연/마일스톤/상위숨기기) 적용 후 finalTasks 수.
  //   기존: filteredTasks(권한 필터만) 기준 → 차트 scope/preset 적용 시 실제 표시 수와 불일치.
  const filterCount = `${fmtN(finalTasks.length)}${tasks.length !== finalTasks.length ? ` / ${fmtN(tasks.length)}` : ''} 건`;

  return (
    <div className="page tasks-page">
      <div className="sticky-tools">
        {/* [v0.9.8_5] 1행 접힘 상태 — 얇은 스트립 + ▼ */}
        {toolbar1Collapsed && (
          <div className="row-collapsed-strip" onClick={() => setToolbar1Collapsed(false)} title="툴바 1 펼치기">
            <ChevronDown size={14} />
          </div>
        )}
        {/* 1행: 작업 편집 + 보기/간트 컨트롤 */}
        <div className="toolbar" style={toolbar1Collapsed ? { display: 'none' } : undefined}>
          <h2>작업 / 간트</h2>
          <span className="divider" />
          {/* ── 작업 CRUD ── */}
          <button className="primary" onClick={() => openNewTask(null)} title="Ctrl+N" disabled={activeSnapshotId != null}><Plus size={13} style={{ verticalAlign: -2 }} /> 새 작업</button>
          <button
            className="primary"
            onClick={() => {
              if (!selectedId) return;
              const cur = taskById.get(selectedId);
              addInlineTask(cur?.parentId ?? null, selectedId);
            }}
            disabled={!selectedId}
          ><Plus size={13} style={{ verticalAlign: -2 }} /> 아래에</button>
          <button
            className="primary"
            onClick={() => selectedId && addInlineTask(selectedId, null)}
            disabled={!selectedId}
          ><Plus size={13} style={{ verticalAlign: -2 }} /> 하위로</button>
          <button
            onClick={() => {
              if (!selectedId) return;
              const t = taskById.get(selectedId);
              if (t) openEditTask(t);
            }}
            disabled={!selectedId}
            title="선택 작업 수정 (F2)"
          ><Pencil size={13} style={{ verticalAlign: -2 }} /> 수정</button>
          <button
            className="danger"
            onClick={() => {
              if (!selectedId) return;
              const t = taskById.get(selectedId);
              if (t) handleDelete(t);
            }}
            disabled={!selectedId}
            title="Del"
          ><Trash2 size={13} style={{ verticalAlign: -2 }} /> 삭제</button>
          <span className="divider" />
          {/* ── 구조 조정 ── */}
          <button onClick={() => selectedId && outdentTask(selectedId)} disabled={!selectedId} title="Shift+Tab"><ChevronLeft size={13} style={{ verticalAlign: -2 }} /> 상위</button>
          <button onClick={() => selectedId && indentTask(selectedId)} disabled={!selectedId} title="Tab">하위 <ChevronRight size={13} style={{ verticalAlign: -2 }} /></button>
          <button
            onClick={() => collapsed.size > 0 ? expandAll() : collapseAll()}
            disabled={fHideParents}
            title={fHideParents ? '상위 숨기기 활성 — 접기/펼치기 비활성' : (collapsed.size > 0 ? '펼치기' : '접기')}
          >
            {collapsed.size > 0 ? <><ChevronsUpDown size={13} style={{ verticalAlign: -2 }} /> 펼치기</> : <><ChevronsDownUp size={13} style={{ verticalAlign: -2 }} /> 접기</>}
          </button>
          <div style={{ position: 'relative', display: 'inline-block' }}>
            <button onClick={() => setColMenuOpen((v) => !v)} title="컬럼 표시/숨기기">
              <Columns3 size={13} style={{ verticalAlign: -2 }} /> 항목
            </button>
            {colMenuOpen && (
              <>
                <div className="col-menu-backdrop" onClick={() => setColMenuOpen(false)} />
                <div className="col-menu">
                  {COLS.filter((c) => !ALWAYS_VISIBLE_COLS.has(c.key) && c.label).map((c) => (
                    <label key={c.key} className="col-menu-item">
                      <input
                        type="checkbox"
                        checked={!hiddenCols.has(c.key)}
                        onChange={() => toggleColVisibility(c.key)}
                      />
                      {c.label || c.key}
                    </label>
                  ))}
                  <div style={{ borderTop: '1px solid #eaecef', margin: '4px 0' }} />
                  <div className="col-menu-item" onClick={() => { setColOrder(COLS.map((c) => c.key)); setColMenuOpen(false); }}>
                    ↺ 컬럼 순서 초기화
                  </div>
                </div>
              </>
            )}
          </div>
          <span className="divider" />
          {/* ── 프로젝트 / 간트 보기 ── */}
          <div className="hidden-roots-wrap" style={{ position: 'relative' }}>
            <button
              onClick={() => setShowHiddenPanel((v) => !v)}
              title="프로젝트 숨기기/표시"
              className={hiddenRoots.size > 0 ? 'warn' : ''}
            >
              {hiddenRoots.size > 0 ? <><EyeOff size={13} style={{ verticalAlign: -2 }} /> {hiddenRoots.size}개 숨김</> : <><Eye size={13} style={{ verticalAlign: -2 }} /> 프로젝트</>}
            </button>
            {showHiddenPanel && (
              <>
                <div className="asgn-dd-backdrop" onClick={() => setShowHiddenPanel(false)} style={{ position: 'fixed', inset: 0, zIndex: 999 }} />
                <div className="hidden-roots-panel" style={{ position: 'absolute', top: '100%', left: 0, zIndex: 1000 }}>
                  <div className="hrp-title">최상위 프로젝트 표시/숨김<button className="hrp-close" onClick={() => setShowHiddenPanel(false)}>&times;</button></div>
                  <div className="hrp-list">
                    {allRootProjects.length === 0 && <div className="hrp-empty">프로젝트가 없습니다</div>}
                    {allRootProjects.map((t) => {
                      const cachedStatus = rootStatusCache.current.get(t.id) || t.status as TaskStatus;
                      return (
                        <label key={t.id} className={`hrp-row${hiddenRoots.has(t.id) ? ' hidden' : ''}`}>
                          <input
                            type="checkbox"
                            checked={!hiddenRoots.has(t.id)}
                            onChange={() => setHiddenRoots((prev) => {
                              const n = new Set(prev);
                              if (n.has(t.id)) n.delete(t.id); else n.add(t.id);
                              return n;
                            })}
                          />
                          <span className="hrp-name">{t.name || `(작업 #${t.id})`}</span>
                          <span className={`hrp-status status-${cachedStatus}`}>{STATUS_LABEL[cachedStatus] || cachedStatus}</span>
                        </label>
                      );
                    })}
                  </div>
                  <div className="hrp-foot">
                    <button onClick={() => {
                      const allIds = allRootProjects.map((t) => t.id);
                      setHiddenRoots(new Set(allIds));
                    }} title="모든 프로젝트 체크 해제 (전체 숨기기)">전체 해제</button>
                    <button onClick={() => { setHiddenRoots(new Set()); setShowHiddenPanel(false); }}>전체 표시</button>
                    <button onClick={() => {
                      const completedIds = allRootProjects
                        .filter((t) => (rootStatusCache.current.get(t.id) || t.status) === 'completed')
                        .map((t) => t.id);
                      setHiddenRoots(new Set(completedIds));
                    }}>완료 숨기기</button>
                  </div>
                </div>
              </>
            )}
          </div>
          <button onClick={() => setShowGantt((v) => !v)} title="간트 차트 표시/숨김">
            <GanttChart size={13} style={{ verticalAlign: -2 }} /> {showGantt ? '간트 숨기기' : '간트 표시'}
          </button>
          {showGantt && <>
            <button onClick={() => setShowArrows((v) => !v)} title="의존성 화살표">
              <Link2 size={13} style={{ verticalAlign: -2 }} /> {showArrows ? '화살표 숨기기' : '화살표'}
            </button>
            <label style={{ display: 'flex', alignItems: 'center', gap: 2, fontSize: 11 }}>
              <select value={zoom} onChange={(e) => setZoom(e.target.value as GanttZoom)}>
                <option value="day">일별</option>
                <option value="week">주별</option>
                <option value="month">월별</option>
                <option value="quarter">분기별</option>
              </select>
            </label>
            <button onClick={scrollToToday} title="오늘을 간트 차트 중앙으로 이동"><MapPin size={13} style={{ verticalAlign: -2 }} /> 오늘</button>
          </>}
          {effectiveRole === 'admin' && <>
          <span className="divider" />
          {/* Snapshot — 관리자 전용. 버튼명은 영문, 그 외 한글 */}
          <button onClick={openCreateSnapshot} title="현재 데이터를 스냅샷으로 보관">
            <Lock size={13} style={{ verticalAlign: -2 }} /> Save Snapshot
          </button>
          <div style={{ position: 'relative', display: 'inline-block' }}>
            <button
              onClick={() => setSnapshotMenuOpen((v) => !v)}
              title="저장된 스냅샷 보기"
              className={activeSnapshotId != null ? 'warn' : ''}
            >
              {activeSnapshotId != null
                ? `Snapshot: ${snapshots.find((s) => s.id === activeSnapshotId)?.name || activeSnapshotId}`
                : `Snapshots (${snapshots.length})`}
            </button>
            {snapshotMenuOpen && (
              <>
                <div className="asgn-dd-backdrop" onClick={() => setSnapshotMenuOpen(false)} style={{ position: 'fixed', inset: 0, zIndex: 999 }} />
                <div className="hidden-roots-panel" style={{ position: 'absolute', top: '100%', right: 0, zIndex: 1000, minWidth: 320 }}>
                  <div className="hrp-title">스냅샷 목록<button className="hrp-close" onClick={() => setSnapshotMenuOpen(false)}>&times;</button></div>
                  <div className="hrp-list" style={{ maxHeight: 320, overflowY: 'auto' }}>
                    <div
                      className={`hrp-row${activeSnapshotId == null ? ' selected' : ''}`}
                      onClick={() => { exitSnapshot(); setSnapshotMenuOpen(false); }}
                      style={{ cursor: 'pointer', fontWeight: 600 }}
                    >
                      <span className="hrp-name">▶ 라이브 (현재)</span>
                    </div>
                    {snapshots.length === 0 && <div className="hrp-empty">저장된 스냅샷이 없습니다</div>}
                    {snapshots.map((s) => (
                      <div
                        key={s.id}
                        className={`hrp-row${activeSnapshotId === s.id ? ' selected' : ''}`}
                        style={{ cursor: 'pointer' }}
                      >
                        <span
                          className="hrp-name"
                          onClick={() => { enterSnapshot(s.id); setSnapshotMenuOpen(false); }}
                          title={`작업 ${s.taskCount}건 · ${s.createdAt}`}
                        >
                          {s.name}
                          <span style={{ fontSize: 10, color: '#94a3b8', marginLeft: 6 }}>
                            {fmtDateTime(s.createdAt, false)} · {s.taskCount}건
                          </span>
                        </span>
                        <button
                          onClick={(e) => { e.stopPropagation(); confirmDeleteSnapshot(s.id); }}
                          style={{ marginLeft: 'auto', fontSize: 10 }}
                          title="삭제"
                        >🗑</button>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            )}
          </div>
          {activeSnapshotId != null && (
            <span className="role-scope-badge" title="스냅샷 보기 — 읽기 전용">
              <Lock size={11} style={{ verticalAlign: -1 }} /> 스냅샷
            </span>
          )}
          </>}
          {/* [v0.9.7_85] 내보내기/가져오기 버튼은 좌측 사이드바로 이동 — 이벤트 리스너로 호출됨 */}
          <button className="btn-refresh" onClick={manualRefresh} disabled={refreshing} title="새로고침 (자동 10초)" style={{ marginLeft: 'auto' }}>
            <RefreshCw size={13} className={refreshing ? 'spin' : ''} style={{ verticalAlign: -2 }} />
          </button>
          <input
            ref={importInputRef}
            type="file"
            accept=".xlsx,.xls"
            style={{ display: 'none' }}
            onChange={handleImportFile}
          />
          {/* [v0.9.8_6] 1행 접기 버튼 — 우측 끝 (절대위치, 행 전체 높이) */}
          <button
            className="row-collapse-btn"
            onClick={() => setToolbar1Collapsed(true)}
            title="툴바 1 숨기기"
            type="button"
          ><ChevronUp size={12} strokeWidth={2.5} /></button>
        </div>

        {/* [v0.9.8_5] 2행 접힘 상태 */}
        {toolbar2Collapsed && (
          <div className="row-collapsed-strip" onClick={() => setToolbar2Collapsed(false)} title="툴바 2 펼치기">
            <ChevronDown size={14} />
          </div>
        )}
        {/* 2행: 검색/필터 통합 */}
        <div className="filter-bar" style={toolbar2Collapsed ? { display: 'none' } : undefined}>
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="검색..."
            className="filter-search"
          />
          <span className="filter-sep" />
          {/* 차트 scope (전체/그룹/팀/개인) — 분석 페이지와 동일 정책 */}
          <div className="cal-scope-group">
            {(['all', 'group', 'team', 'personal'] as ChartScope[]).map((s) => (
              <button
                key={s}
                type="button"
                className={'cal-scope-btn' + (chartScope === s ? ' active' : '')}
                onClick={() => setChartScope(s)}
              >{s === 'all' ? '전체' : s === 'group' ? '그룹' : s === 'team' ? '팀' : '개인'}</button>
            ))}
          </div>
          {chartScope === 'group' && (
            <MultiPicker
              width={110}
              placeholder="그룹 선택"
              showClear={false}
              options={chartGroupOrgs.map((o) => ({ value: o.id, label: o.name }))}
              selected={chartScopeGroupIds}
              onChange={handleGroupSelectionChange}
            />
          )}
          {chartScope === 'team' && (
            <MultiPicker
              width={120}
              placeholder="팀 선택"
              showClear={false}
              options={chartTeamOrgs.map((o) => ({ value: o.id, label: o.name }))}
              selected={chartScopeTeamIds}
              onChange={handleTeamSelectionChange}
            />
          )}
          {chartScope === 'personal' && (
            <MultiPicker
              width={130}
              placeholder="사용자 선택"
              showClear={false}
              unit="명"
              options={chartScopeWorkerOptions.map((w) => ({ value: w.id, label: w.name, sub: w.position || '' }))}
              selected={chartScopeWorkerIds}
              onChange={setChartScopeWorkerIds}
            />
          )}
          <span className="filter-sep" />
          <MultiPicker<TaskStatus>
            width={75}
            placeholder="상태"
            emptyLabel="상태"
            searchable={false}
            showClear={false}
            popoverWidth={120}
            options={STATUS_OPTIONS.map((s) => ({ value: s, label: STATUS_LABEL[s] }))}
            selected={fStatuses}
            onChange={setFStatuses}
          />
          <span className="filter-sep" />
          <label>시작:
            <input type="date" value={fStartFrom} onChange={(e) => setFStartFrom(e.target.value)} />
            <span>~</span>
            <input type="date" value={fStartTo} onChange={(e) => setFStartTo(e.target.value)} />
          </label>
          <label>종료:
            <input type="date" value={fEndFrom} onChange={(e) => setFEndFrom(e.target.value)} />
            <span>~</span>
            <input type="date" value={fEndTo} onChange={(e) => setFEndTo(e.target.value)} />
          </label>
          <span className="filter-sep" />
          <label title="root + 중간 부모 작업을 숨기고 leaf 만 평면 리스트로 표시"><input type="checkbox" checked={fHideParents} onChange={(e) => setFHideParents(e.target.checked)} />상위 숨기기</label>
          <label title="툴바에서 선택된 인원(전체/그룹/팀/개인)이 root 또는 leaf 로 포함된 프로젝트의 모든 항목 보기"><input type="checkbox" checked={showMyProjects} onChange={(e) => setShowMyProjects(e.target.checked)} />더보기</label>
          <label><input type="checkbox" checked={fOverdueOnly} onChange={(e) => setFOverdueOnly(e.target.checked)} />지연만</label>
          <label><input type="checkbox" checked={fMilestone} onChange={(e) => setFMilestone(e.target.checked)} />마일스톤만</label>
          <span className="filter-count">{filterCount}</span>
          {visibleWorkerIds && <span className="role-scope-badge" title="역할 기반 필터 적용 중"><Lock size={11} style={{ verticalAlign: -1 }} /> {user?.role || '제한됨'}</span>}
          {/* [v0.9.8_6] 2행 접기 버튼 — 우측 끝 (절대위치, 행 전체 높이) */}
          <button
            className="row-collapse-btn"
            onClick={() => setToolbar2Collapsed(true)}
            title="툴바 2 숨기기"
            type="button"
          ><ChevronUp size={12} strokeWidth={2.5} /></button>
        </div>

      </div>

      <div className="split-panes" ref={splitContainerRef}>
        {/* 좌측: Task Table */}
        <div
          className="left-pane"
          ref={leftPaneRef}
          style={showGantt ? { width: leftPaneW, minWidth: 300, flex: `0 0 ${leftPaneW}px` } : { flex: '1 1 auto' }}
        >
          {loading && <div className="empty">로딩 중...</div>}
          {!loading && tree.length === 0 && <div className="empty">표시할 작업이 없습니다.</div>}
          {!loading && tree.length > 0 && (
            <table className="task-table" style={{ tableLayout: 'fixed', width: tableTotalWidth }}>
              <colgroup>
                {visibleCols.map((c) => (
                  <col key={c.key} style={{ width: colWidths[c.key] || 100 }} />
                ))}
              </colgroup>
              <thead>
                <tr>
                  {visibleCols.map((c) => {
                    const isSticky = STICKY_COLS.has(c.key);
                    const isFixed = FIXED_POS_COLS.has(c.key);
                    return (
                    <th
                      key={c.key}
                      className={`${c.key}${dragColKey === c.key ? ' col-dragging' : ''}${dragOverColKey === c.key ? ' col-drag-over' : ''}`}
                      draggable={!isFixed}
                      onDragStart={(e) => onColDragStart(e, c.key)}
                      onDragOver={(e) => onColDragOver(e, c.key)}
                      onDrop={(e) => onColDrop(e, c.key)}
                      onDragEnd={onColDragEnd}
                      style={{
                        ...(isSticky ? { position: 'sticky', left: stickyLeft[c.key], top: 0, zIndex: 6, background: '#f1f3f5' } : {}),
                        cursor: isFixed ? 'default' : 'grab',
                      }}
                    >
                      {c.label}
                      <span
                        className="col-resizer"
                        onMouseDown={(e) => startColResize(e, c.key)}
                      />
                    </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {vRange[0] > 0 && <tr key="spacer-top" style={{ height: vRange[0] * ROW_H }} />}
                {tree.slice(vRange[0], vRange[1]).map(({ task, depth, hasChildren }, sliceIdx) => {
                  const treeIdx = vRange[0] + sliceIdx;
                  const meta = rowMeta.get(task.id);
                  const prog = meta?.prog ?? task.progress;
                  const effectiveStatus = meta?.effectiveStatus ?? task.status;
                  const overdue = meta?.overdue ?? false;
                  const editable = editableTaskIds === null || editableTaskIds.has(task.id);
                  const isSel = selectedId === task.id;
                  const isCol = collapsed.has(task.id);
                  const isDragging = dragState?.dragIdx === treeIdx;
                  const isDropTarget = dragState && !isDragging && dragState.overIdx === treeIdx;
                  // 구분선: 전용 행으로 렌더 — 이름 칸에 구분선 라벨만 표시
                  if (task.isDivider) {
                    return (
                      <tr
                        key={task.id}
                        className={`divider-row${isSel ? ' selected' : ''}${isDragging ? ' dragging' : ''}${isDropTarget ? ' drop-target' : ''}${flashTaskId === task.id ? ' flash-new' : ''}`}
                        onClick={() => setSelectedId(task.id)}
                      >
                        {visibleCols.map((c) => {
                          const isSticky = STICKY_COLS.has(c.key);
                          const stickyStyle = isSticky ? stickyStyleByKey[c.key] : undefined;
                          const stickyClass = isSticky ? ' col-sticky' : '';
                          if (c.key === 'col-id') {
                            return <td key={c.key} className={"col-id drag-handle" + stickyClass} onMouseDown={(e) => onDragStart(e, treeIdx, task.id)} title="드래그하여 순서 변경" style={stickyStyle}>{task.id}</td>;
                          }
                          if (c.key === 'col-name') {
                            const label = (task.name != null && task.name.length > 0) ? task.name : '━━━━━━━━━━━━━';
                            return (
                              <td key={c.key} className={"col-name divider-name" + stickyClass} style={stickyStyle}>
                                <div className="divider-cell" style={{ paddingLeft: depth * 12 }}>
                                  <span className="divider-label">{label}</span>
                                </div>
                              </td>
                            );
                          }
                          // 구분선 담당자 컬럼: 표시/수정 허용 (그룹 노출 기준용)
                          if (c.key === 'col-asgn') {
                            const ad = assignmentsDisplay.get(task.id);
                            return (
                              <td key={c.key} className={"col-asgn" + stickyClass} style={stickyStyle} onClick={(e) => e.stopPropagation()}>
                                <div className="asgn-cell" onClick={(e) => editable && openAsgnDD(e, task)}>
                                  {ad?.names || (editable ? <span className="asgn-empty">+ 담당자</span> : '-')}
                                </div>
                              </td>
                            );
                          }
                          // 그 외 컬럼: 공백 셀 (폭 유지)
                          return <td key={c.key} className={"divider-empty" + stickyClass} style={stickyStyle} />;
                        })}
                      </tr>
                    );
                  }
                  return (
                    <tr
                      key={task.id}
                      data-task-id={task.id}
                      className={`${isSel ? 'selected' : ''} ${overdue ? 'overdue' : ''}${(() => { const c = overdueDescendantCount.get(task.id) ?? 0; return c > 0 ? ` has-overdue-descendant ovc-${Math.min(c, 5)}` : ''; })()} ${hasChildren ? 'parent-row' : ''}${isDragging ? ' dragging' : ''}${isDropTarget ? ' drop-target' : ''}${flashTaskId === task.id ? ' flash-new' : ''}`}
                      onClick={() => setSelectedId(task.id)}
                      onMouseEnter={() => hoverRowSync(task.id, true)}
                      onMouseLeave={() => hoverRowSync(task.id, false)}
                    >
                      {visibleCols.map((c) => {
                        const isSticky = STICKY_COLS.has(c.key);
                        const stickyStyle = isSticky ? stickyStyleByKey[c.key] : undefined;
                        const stickyClass = isSticky ? ' col-sticky' : '';
                        switch (c.key) {
                          case 'col-id':
                            return <td key={c.key} className={"col-id drag-handle" + stickyClass} onMouseDown={(e) => onDragStart(e, treeIdx, task.id)} title="드래그하여 순서 변경" style={stickyStyle}>{task.id}</td>;
                          case 'col-att':
                            return (
                              <td key={c.key} className={"col-att" + stickyClass} style={stickyStyle} onClick={(e) => e.stopPropagation()}>
                                <TaskRowMenu
                                  task={task}
                                  depth={depth}
                                  editable={editable}
                                  isAdmin={effectiveRole === 'admin'}
                                  hasKbLinks={linkedTaskIds.has(task.id)}
                                  hasDesc={!!task.hasDesc || !!(task.desc && task.desc.trim().length > 0)}
                                  onEdit={() => openEditTask(task)}
                                  onDelete={() => handleDelete(task)}
                                  onResetBaseline={() => handleResetBaseline(task)}
                                  onHideRoot={() => setHiddenRoots((prev) => { const n = new Set(prev); n.add(task.id); return n; })}
                                />
                              </td>
                            );
                          case 'col-name':
                            return (
                              <td key={c.key} className={"col-name" + stickyClass} style={stickyStyle}>
                                <div className={`name-cell${fHideParents ? ' hide-parents-mode' : ''}`} style={{ paddingLeft: depth * 12 }}>
                                  {hasChildren ? (
                                    <span className="toggle" onClick={(e) => { e.stopPropagation(); toggleCollapse(task.id); }} title={isCol ? '펼치기' : '접기'}>
                                      {isCol ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
                                    </span>
                                  ) : (
                                    <span className="leaf-spacer" />
                                  )}
                                  {task.milestone && <span className="ms-marker" title="마일스톤">◆</span>}
                                  <PresenceBadges users={presenceByTask.get(task.id)} />
                                  <input
                                    className={(() => {
                                      // [v0.9.7_137] 색 적용을 CSS 클래스 방식으로 — 테마별 색 분기 가능
                                      const manual = (task as { nameColor?: string | null }).nameColor;
                                      if (manual && ['yellow','blue','gray','red'].includes(manual)) return `name-input tn-${manual}`;
                                      if (!manual && overdue) return 'name-input tn-auto-overdue';
                                      if (!manual && effectiveStatus === 'completed') return 'name-input tn-auto-completed';
                                      return 'name-input';
                                    })()}
                                    readOnly={!editable}
                                    value={nameEdit?.taskId === task.id ? nameEdit.value : task.name}
                                    onFocus={() => editable && setNameEdit({ taskId: task.id, value: task.name })}
                                    onChange={(e) => editable && setNameEdit({ taskId: task.id, value: e.target.value })}
                                    onBlur={(e) => { if (!editable) return; const v = e.target.value; setNameEdit(null); patchTask(task.id, { name: v }); if (inlineEditId === task.id) setInlineEditId(null); }}
                                    onKeyDown={(e) => { if (e.key === 'Enter') { (e.target as HTMLInputElement).blur(); } if (e.key === 'Escape') { setNameEdit(null); setInlineEditId(null); } }}
                                    onClick={(e) => e.stopPropagation()}
                                    ref={(el) => { if (el && inlineEditId === task.id) { el.focus(); } }}
                                    /* [v0.9.7_137] 색은 className tn-* 로 처리 (CSS 가 테마별 분기) — inline style 제거 */
                                  />
                                  {/* [v0.9.7_189] 상위 숨기기 모드일 때 "/ 최상위작업명" 회색 small 텍스트로 표시 */}
                                  {fHideParents && (() => {
                                    const rootName = rootNameByTaskId.get(task.id);
                                    if (!rootName || rootName === task.name) return null;
                                    return <span className="root-name-suffix" title={`최상위: ${rootName}`}>/ {rootName}</span>;
                                  })()}
                                  {/* [v0.9.7_191] 인라인 버튼을 hover 오버레이로 배치 — 작업명 공간 전부 확보 */}
                                  <span className="name-cell-actions">
                                    {editable && (
                                      <>
                                        <button
                                          className="inline-level-btn"
                                          title="상위 레벨로 (Shift+Tab)"
                                          onClick={(e) => { e.stopPropagation(); outdentTask(task.id); }}
                                        ><ChevronLeft size={11} /></button>
                                        <button
                                          className="inline-level-btn"
                                          title="하위 레벨로 (Tab)"
                                          onClick={(e) => { e.stopPropagation(); indentTask(task.id); }}
                                        ><ChevronRight size={11} /></button>
                                      </>
                                    )}
                                    <button
                                      className="inline-add-btn"
                                      title="아래에 작업 추가"
                                      onClick={(e) => { e.stopPropagation(); addInlineTask(task.parentId ?? null, task.id); }}
                                    ><Plus size={12} /></button>
                                  </span>
                                </div>
                              </td>
                            );
                          case 'col-asgn':
                            return (
                              <td key={c.key} className={"col-asgn" + stickyClass} style={stickyStyle} onClick={(e) => e.stopPropagation()}>
                                <div className="asgn-cell" onClick={(e) => editable && openAsgnDD(e, task)}>
                                  {(task.assignments?.length || 0) === 0 ? (
                                    <span className="asgn-empty">{editable ? '+ 담당자' : '-'}</span>
                                  ) : (
                                    <span className="asgn-names" title={assignmentsDisplay.get(task.id)?.detail || ''}>
                                      {assignmentsDisplay.get(task.id)?.names || ''}
                                    </span>
                                  )}
                                </div>
                              </td>
                            );
                          case 'col-dur': {
                            const wd = weekdaysBetween(task.start, task.end);
                            const durDisabled = !editable || task.milestone || !task.start;
                            return (
                              <td key={c.key} className={"col-dur" + stickyClass} style={stickyStyle} onClick={(e) => e.stopPropagation()} title="평일 기준(주말 제외) 기간 — 변경 시 시작일 기준 종료일 재계산">
                                <input
                                  type="text"
                                  inputMode="numeric"
                                  className="col-dur-input"
                                  key={`${task.id}-${task.start}-${task.end}`}
                                  defaultValue={wd > 0 ? String(wd) : ''}
                                  disabled={durDisabled}
                                  onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
                                  onBlur={(e) => {
                                    const raw = e.target.value.replace(/[^0-9]/g, '');
                                    if (!raw || !task.start) { e.target.value = wd > 0 ? String(wd) : ''; return; }
                                    const n = Math.max(1, Math.min(999, parseInt(raw, 10)));
                                    if (n === wd) { e.target.value = String(n); return; }
                                    const newEnd = addWeekdays(task.start, n);
                                    if (!newEnd) { e.target.value = wd > 0 ? String(wd) : ''; return; }
                                    if (hasChildren) {
                                      // root/parent: leaf 최대 종료일 검증
                                      const descIds = collectDescendants(task.id);
                                      let maxDescEnd = '';
                                      for (const did of descIds) {
                                        const dt = taskById.get(did);
                                        if (dt?.end && dt.end > maxDescEnd) maxDescEnd = dt.end;
                                      }
                                      if (maxDescEnd && newEnd < maxDescEnd) {
                                        alert(`하위 작업의 최대 종료일(${maxDescEnd}) 이전으로는 설정할 수 없습니다.`);
                                        e.target.value = wd > 0 ? String(wd) : '';
                                        return;
                                      }
                                      patchTask(task.id, { end: newEnd });
                                    } else {
                                      patchTask(task.id, { end: newEnd });
                                    }
                                  }}
                                />
                                <span className="col-dur-suffix">일</span>
                              </td>
                            );
                          }
                          case 'col-date-s':
                            return (
                              <td key={c.key} className={"col-date-s" + stickyClass} style={stickyStyle} onClick={(e) => e.stopPropagation()}>
                                <DateCell
                                  value={task.start}
                                  disabled={!editable}
                                  rangeStart={task.start}
                                  rangeEnd={task.end}
                                  title={hasChildren ? '시작일 변경 시 기간 유지한 채 하위도 함께 이동' : '시작일 변경 시 종료일도 함께 이동 (기간 유지)'}
                                  onChange={(v) => {
                                    if (!v) return;
                                    if (hasChildren) { shiftTaskDates(task.id, v, 'start'); return; }
                                    if (task.milestone) { patchTask(task.id, { start: v, end: v }); return; }
                                    const origS = parseISO(task.start || '');
                                    const origE = parseISO(task.end || '');
                                    const newS = parseISO(v);
                                    if (!origS || !origE || !newS) { patchTask(task.id, { start: v }); return; }
                                    const delta = diffDays(origS, newS);
                                    const newE = fmtISO(addDays(origE, delta));
                                    patchTask(task.id, { start: v, end: newE });
                                  }}
                                />
                              </td>
                            );
                          case 'col-date-e':
                            return (
                              <td key={c.key} className={"col-date-e" + stickyClass} style={stickyStyle} onClick={(e) => e.stopPropagation()}>
                                <DateCell
                                  value={task.end}
                                  disabled={!editable}
                                  rangeStart={task.start}
                                  rangeEnd={task.end}
                                  title={hasChildren ? '상위 종료일 변경 — 시작일/하위 불변' : undefined}
                                  onChange={(v) => {
                                    if (!v) return;
                                    if (hasChildren) { changeParentEnd(task.id, v); return; }
                                    if (task.milestone) { patchTask(task.id, { start: v, end: v }); return; }
                                    if (task.start && v < task.start) {
                                      alert('종료일은 시작일보다 빠를 수 없습니다.');
                                      return;
                                    }
                                    patchTask(task.id, { end: v });
                                  }}
                                />
                              </td>
                            );
                          case 'col-tags':
                            return (
                              <td key={c.key} className={"col-tags" + stickyClass} style={stickyStyle} onClick={(e) => e.stopPropagation()}>
                                <div className="tags-cell" onClick={(e) => editable && openTagsDD(e, task)}
                                     title={(task.tags || []).join('\n')}>
                                  {(task.tags?.length || 0) === 0 ? (
                                    <span className="tags-empty">{editable ? '+ 태그' : '-'}</span>
                                  ) : (
                                    <>
                                      <span className="tags-text">{task.tags![0]}</span>
                                      {task.tags!.length > 1 && <span className="tags-more">+{task.tags!.length - 1}</span>}
                                    </>
                                  )}
                                </div>
                              </td>
                            );
                          case 'col-prog':
                            return (
                              <td key={c.key} className={"col-prog" + stickyClass} style={stickyStyle} onClick={(e) => e.stopPropagation()}>
                                {progEdit?.taskId === task.id ? (
                                  <input type="number" min={0} max={100} autoFocus value={progEdit.value}
                                    onChange={(e) => setProgEdit({ taskId: task.id, value: e.target.value })}
                                    onBlur={() => { const v = Math.max(0, Math.min(100, parseInt(progEdit.value, 10) || 0)); patchTask(task.id, { progress: v }); setProgEdit(null); }}
                                    onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); else if (e.key === 'Escape') setProgEdit(null); }}
                                  />
                                ) : (
                                  <div className={`progress-cell${effectiveStatus === 'completed' ? ' completed' : ''}${overdue ? ' overdue' : ''}${hasChildren && depth === 0 ? ' top-parent' : ''}`} onClick={() => !hasChildren && editable && setProgEdit({ taskId: task.id, value: String(task.progress) })} title={`${prog}%`}>
                                    <div className="progress-bar"><div className="progress-fill" style={{ width: `${prog}%`, ['--p' as never]: prog }} /></div>
                                    <span className="progress-text">{prog}%</span>
                                  </div>
                                )}
                              </td>
                            );
                          case 'col-stat':
                            return (
                              <td key={c.key} className={"col-stat" + stickyClass} style={stickyStyle} onClick={(e) => e.stopPropagation()}>
                                {hasChildren || !editable ? (
                                  <span className={`status-pill status-${effectiveStatus}`}><span className="status-dot" />{STATUS_LABEL[effectiveStatus]}</span>
                                ) : (
                                  <div className={`status-pill-wrap status-${task.status}`}>
                                    <span className="status-dot" />
                                    <select className="status-pill-select" value={task.status} onChange={(e) => patchTask(task.id, { status: e.target.value as TaskStatus })}>
                                      {STATUS_OPTIONS.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
                                    </select>
                                  </div>
                                )}
                              </td>
                            );
                          case 'col-prio':
                            return (
                              <td key={c.key} className={"col-prio" + stickyClass} style={stickyStyle} onClick={(e) => e.stopPropagation()}>
                                {!editable ? (
                                  <span className={`prio-pill prio-${task.priority}`}>{PRIORITY_LABEL[task.priority]}</span>
                                ) : (
                                  <select className={`prio-pill-select prio-${task.priority}`} value={task.priority} onChange={(e) => patchTask(task.id, { priority: e.target.value as TaskPriority })}>
                                    {PRIORITY_OPTIONS.map((p) => <option key={p} value={p}>{PRIORITY_LABEL[p]}</option>)}
                                  </select>
                                )}
                              </td>
                            );
                          case 'col-pred':
                            return (
                              <td key={c.key} className={"col-pred" + stickyClass} style={stickyStyle} onClick={(e) => e.stopPropagation()}>
                                <input type="text" className="pred-input" readOnly={!editable}
                                  value={predEdit?.taskId === task.id ? predEdit.value : (task.predecessors || '')}
                                  placeholder={editable ? '예: 3,7' : ''}
                                  onFocus={() => editable && setPredEdit({ taskId: task.id, value: task.predecessors || '' })}
                                  onChange={(e) => editable && setPredEdit({ taskId: task.id, value: e.target.value })}
                                  onBlur={(e) => { if (!editable) return; const v = e.target.value; setPredEdit(null); patchTask(task.id, { predecessors: v }); }}
                                  onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') setPredEdit(null); }}
                                />
                              </td>
                            );
                          default: return null;
                        }
                      })}
                    </tr>
                  );
                })}
                {vRange[1] < tree.length && <tr key="spacer-bottom" style={{ height: (tree.length - vRange[1]) * ROW_H }} />}
                {/* [v0.9.7_191] 빈 placeholder 행 — 1개만 유지, "+ 새 작업 추가" 힌트 표시 */}
                <tr
                  key="empty-ph-0"
                  className="empty-placeholder-row"
                  title="클릭하여 새 작업 추가"
                  onClick={() => {
                    const rootSibs = tasks.filter((t) => (t.parentId ?? null) === null)
                      .sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id);
                    const last = rootSibs.length > 0 ? rootSibs[rootSibs.length - 1].id : null;
                    addInlineTask(null, last);
                  }}
                >
                  {visibleCols.map((c) => (
                    <td key={c.key} className={c.key + (STICKY_COLS.has(c.key) ? ' col-sticky' : '')}>
                      {c.key === 'col-name' ? <span className="empty-placeholder-hint">+ 새 작업 추가 (클릭)</span> : <span>&nbsp;</span>}
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          )}
        </div>

        {/* 패널 스플리터 */}
        {showGantt && <div className="pane-splitter" onMouseDown={startPaneDrag} title="드래그하여 패널 크기 조정" />}

        {/* 우측: Gantt */}
        {showGantt && (
        <div className="right-pane" ref={rightPaneRef}>
          {!loading && tree.length > 0 && (
            <div className="gantt-only" style={{ position: 'relative', width: ganttWidth }}>
              {/* 헤더 */}
              <div className="gantt-header" style={{ width: ganttWidth }}>
                {cells.map((c, i) => {
                  const left = i * cellPx;
                  const isHl = hlRange && hlRange.start === left && hlRange.end === left + cellPx;
                  return (
                    <div
                      key={`h${i}`}
                      className={`gantt-hcell${c.weekend ? ' weekend' : ''}${c.firstOfMonth ? ' first-of-month' : ''}${c.isToday ? ' is-today' : ''}${isHl ? ' hl-active' : ''}`}
                      style={{ width: cellPx, minWidth: cellPx, cursor: 'pointer' }}
                      onClick={() => {
                        // [v0.9.7_126] 헤더 셀 클릭 → 해당 기간 세로 하이라이트 박스 토글
                        if (isHl) setHlRange(null);
                        else setHlRange({ start: left, end: left + cellPx });
                      }}
                      title={`${c.label} — 클릭하여 강조${isHl ? ' 해제' : ''}`}
                    >{c.label}</div>
                  );
                })}
              </div>
              {/* 바디: 가벼운 div 기반 */}
              <div className="gantt-body" style={{ position: 'relative', width: ganttWidth, height: (tree.length + 1) * ROW_H, '--cell-px': `${cellPx}px` } as React.CSSProperties}>
                {/* [v0.9.7_126] 헤더 셀 클릭 시 해당 기간 세로 하이라이트 박스 */}
                {hlRange && (
                  <div
                    className="gantt-highlight-band"
                    style={{ left: hlRange.start, width: hlRange.end - hlRange.start }}
                  />
                )}
                {/* [v0.9.7_102] 최상위 프로젝트 단위 그룹 박스 — bar 뒤(z-index 1) */}
                {ganttGroupBoxes.map((b) => (
                  b.width > 0 ? (
                    <div
                      key={`gbx-${b.rootId}`}
                      className={`gantt-group-box g-${b.colorIdx}`}
                      style={{
                        top: Math.max(0, b.top - 2),
                        height: b.height + 4,
                        left: Math.max(0, b.left - 4),
                        width: b.width + 8,
                      }}
                    />
                  ) : null
                ))}
                {/* 세로 그리드: 주말/월초/오늘만 렌더 (투명 셀 스킵으로 DOM 감소) */}
                {cells.map((c, i) => (
                  (c.weekend || c.firstOfMonth || c.isToday) ? (
                    <div
                      key={`g${i}`}
                      className={`gantt-grid-col${c.weekend ? ' weekend' : ''}${c.firstOfMonth ? ' first-of-month' : ''}${c.isToday ? ' is-today' : ''}`}
                      style={{ left: i * cellPx, width: cellPx }}
                    />
                  ) : null
                ))}
                {/* 가로 줄 + 바 (가상화) */}
                {tree.slice(vRange[0], vRange[1]).map(({ task, hasChildren, depth }, i) => {
                  const rowIdx = vRange[0] + i;
                  let lay = barLayout.get(task.id);
                  // 간트 드래그 미리보기 반영
                  const gPreview = ganttDragPreview?.get(task.id) || null;
                  if (gPreview && cells.length > 0) {
                    const rangeStart = cells[0].start;
                    const rangeEnd = cells[cells.length - 1].end;
                    const totalDays = diffDays(rangeStart, rangeEnd) + 1;
                    if (totalDays > 0) {
                      const ps = parseISO(gPreview.start);
                      const pe = parseISO(gPreview.end);
                      if (ps && pe) {
                        const sd = Math.max(0, diffDays(rangeStart, ps));
                        const ed = Math.min(totalDays - 1, diffDays(rangeStart, pe));
                        const sp = Math.max(1, ed - sd + 1);
                        lay = { left: (sd / totalDays) * ganttWidth, width: (sp / totalDays) * ganttWidth };
                      }
                    }
                  }
                  const isSel = selectedId === task.id;
                  const gMeta = rowMeta.get(task.id);
                  const gProg = gMeta?.prog ?? task.progress;
                  const gStatus = gMeta?.effectiveStatus ?? task.status;
                  const isCompleted = gStatus === 'completed';
                  const gOverdue = gMeta?.overdue ?? false;
                  const isTopParent = hasChildren && depth === 0;
                  const barLeafEditable = !hasChildren && (editableTaskIds === null || editableTaskIds.has(task.id)) && !task.milestone;
                  const barMovable = (editableTaskIds === null || editableTaskIds.has(task.id)); // 상위 작업/마일스톤도 이동 가능
                  const displayStart = gPreview?.start || task.start;
                  const displayEnd = gPreview?.end || task.end;
                  return (
                    <div
                      key={task.id}
                      data-task-id={task.id}
                      className={`gantt-row${isSel ? ' selected' : ''}${gOverdue ? ' overdue' : ''}${overdueDescendantCount.has(task.id) ? ' has-overdue-descendant' : ''}${flashTaskId === task.id ? ' flash-new' : ''}`}
                      style={{ top: rowIdx * ROW_H }}
                      onClick={() => setSelectedId(task.id)}
                      onMouseEnter={() => hoverRowSync(task.id, true)}
                      onMouseLeave={() => hoverRowSync(task.id, false)}
                    >
                      {lay && !task.isDivider && (
                        <div
                          className={
                            'gantt-bar'
                            + (isCompleted ? ' completed' : '')
                            + (gOverdue ? ' overdue' : '')
                            + (task.milestone ? ' milestone' : '')
                            + (isTopParent ? ' top-parent' : hasChildren ? ' parent' : ' leaf')
                            + (gPreview ? ' dragging' : '')
                          }
                          style={
                            task.milestone
                              ? { left: lay.left, cursor: barMovable ? 'grab' : undefined }
                              : { left: lay.left + 1, width: Math.max(4, lay.width - 2), cursor: barMovable ? 'grab' : undefined }
                          }
                          title={`${task.name} (${gProg}%)\n시작: ${displayStart || '-'}  종료: ${displayEnd || '-'}\n담당: ${assignmentsDisplay.get(task.id)?.names || '-'}`}
                          onMouseDown={barMovable ? (e) => onGanttBarMouseDown(e, task.id, 'move') : undefined}
                        >
                          {barLeafEditable && <div className="gantt-bar-handle left" onMouseDown={(e) => { e.stopPropagation(); onGanttBarMouseDown(e, task.id, 'resize-left'); }} />}
                          {!task.milestone && (
                            <div className="gantt-bar-progress" style={{ width: `${gProg}%` }} />
                          )}
                          {!task.milestone && (
                            <span className="gantt-pct">
                              {gProg}%
                              {(() => {
                                const names = assignmentsDisplay.get(task.id)?.names;
                                return names ? <span className="gantt-assignee">· {names}</span> : null;
                              })()}
                            </span>
                          )}
                          {isTopParent && (
                            <span
                              className={(() => {
                                // [v0.9.7_140] 최상위 작업의 수동 글자색을 간트 파랑 박스 레이블에도 반영
                                const manual = (task as { nameColor?: string | null }).nameColor;
                                if (manual && ['yellow','blue','gray','red'].includes(manual)) return `gantt-parent-label tn-${manual}`;
                                return 'gantt-parent-label';
                              })()}
                            >{task.name}</span>
                          )}
                          {barLeafEditable && <div className="gantt-bar-handle right" onMouseDown={(e) => { e.stopPropagation(); onGanttBarMouseDown(e, task.id, 'resize-right'); }} />}
                          {/* [v0.9.8_39] 드래그 중 변경되는 시작/종료일 라벨 — 원하는 날짜에 드롭하도록 가시화
                              [v0.9.8_50] 클릭한 바(드래그 루트)에만 표시 — parent/root 이동 시 하위 라벨 숨김 */}
                          {gPreview && ganttDragRootId === task.id && !task.milestone && (
                            <span className="gantt-drag-dates">{displayStart || '-'} ~ {displayEnd || '-'}</span>
                          )}
                          {gPreview && ganttDragRootId === task.id && task.milestone && (
                            <span className="gantt-drag-dates">{displayStart || '-'}</span>
                          )}
                        </div>
                      )}
                      {/* 간트 행 오른쪽 끝에 현재 이 작업을 보고 있는 다른 사용자 아바타 */}
                      <div className="gantt-row-presence"><PresenceBadges users={presenceByTask.get(task.id)} compact /></div>
                    </div>
                  );
                })}
                {/* [v0.9.7_191] 좌측 placeholder 1개와 동기화 */}
                <div
                  key="gantt-empty-0"
                  className="gantt-row empty-placeholder-row"
                  style={{ top: tree.length * ROW_H, width: ganttWidth, height: ROW_H }}
                />
              </div>
              <svg
                ref={svgRef}
                className="gantt-svg-overlay"
                style={{
                  position: 'absolute',
                  top: GANTT_HEADER_H,
                  left: 0,
                  pointerEvents: 'none',
                }}
              />
            </div>
          )}
        </div>
        )}
      </div>

      {/* (페이지네이션 UI 제거 — v0.9.5_9: 가상 스크롤로 전체 목록 직접 표시) */}

      {/* 담당자 팝업 */}
      {asgnDD && (
        <>
          <div
            className="asgn-dd-backdrop"
            onClick={closeAsgnDD}
            style={{ position: 'fixed', inset: 0, zIndex: 999 }}
          />
          <div
            className="asgn-dropdown"
            style={{ position: 'fixed', top: asgnDD.top, left: asgnDD.left, zIndex: 1000, maxHeight: asgnDD.maxH ?? undefined }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="asgn-dd-search">
              <input
                type="text"
                autoFocus
                value={asgnDD.search}
                onChange={(e) => setAsgnDD({ ...asgnDD, search: e.target.value })}
                placeholder="사용자 검색..."
              />
              <button className="asgn-sort-btn" onClick={() => setAsgnSortAsc((v) => !v)} title={asgnSortAsc ? '이름 내림차순' : '이름 오름차순'}>
                {asgnSortAsc ? '▲' : '▼'}
              </button>
            </div>
            <div className="asgn-dd-list">
              {(() => {
                // draft를 Map으로 1회 변환하여 O(1) 조회
                const draftMap = new Map(asgnDD.draft.map((x) => [x.workerId, x]));
                const updateDraft = (wid: number, patch: Partial<typeof asgnDD.draft[0]>) => {
                  const idx = asgnDD.draft.findIndex((x) => x.workerId === wid);
                  if (idx < 0) return;
                  const next = asgnDD.draft.slice();
                  next[idx] = { ...next[idx], ...patch };
                  setAsgnDD({ ...asgnDD, draft: next });
                };
                return filteredWorkersForDD.map((w) => {
                  const d = draftMap.get(w.id);
                  if (!d) return null;
                  return (
                    <label key={w.id} className={`asgn-dd-row${d.checked ? ' checked' : ''}`}>
                      <input
                        type="checkbox"
                        checked={d.checked}
                        onChange={(e) => updateDraft(w.id, { checked: e.target.checked })}
                      />
                      <span className="asgn-name">{w.name}{w.position ? ` ${w.position}` : ''}</span>
                      <span className="asgn-role">({workerTeamName(w) || w.role || '-'})</span>
                      <input
                        type="text"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        className="asgn-hours-in no-spin"
                        value={d.hours}
                        onChange={(e) => {
                          const raw = e.target.value.replace(/[^0-9]/g, '');
                          if (raw === '') { updateDraft(w.id, { hours: 0 }); return; }
                          let n = parseInt(raw, 10);
                          if (isNaN(n)) return;
                          if (n < 1) n = 1;
                          if (n > 24) n = 24;
                          updateDraft(w.id, { hours: n });
                        }}
                        onBlur={(e) => {
                          // 포커스 아웃 시 1~24 범위 보정
                          const n = Math.max(1, Math.min(24, Number(e.target.value) || 1));
                          updateDraft(w.id, { hours: n });
                        }}
                        onClick={(e) => e.stopPropagation()}
                      />
                    </label>
                  );
                });
              })()}
            </div>
            <div className="asgn-dd-foot">
              <button className="asgn-cancel" onClick={closeAsgnDD}>취소</button>
              <button className="asgn-apply" onClick={saveAsgnDD}>적용</button>
            </div>
          </div>
        </>
      )}

      {/* 태그 팝업 */}
      {tagsDD && (
        <>
          <div className="asgn-backdrop" onClick={() => setTagsDD(null)} style={{ position: 'fixed', inset: 0, zIndex: 9998 }} />
          <div className="tags-dropdown" style={{ position: 'fixed', top: tagsDD.top, left: tagsDD.left, zIndex: 9999 }}>
            <div className="tags-dd-header">태그 관리</div>
            <div className="tags-dd-input-row">
              <input
                type="text"
                placeholder="새 태그 입력..."
                value={tagsDD.newTag}
                onChange={(e) => setTagsDD(prev => prev ? { ...prev, newTag: e.target.value } : prev)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && tagsDD.newTag.trim()) {
                    const v = tagsDD.newTag.trim();
                    if (!tagsDD.draft.includes(v)) {
                      setTagsDD(prev => prev ? { ...prev, draft: [...prev.draft, v], newTag: '' } : prev);
                    }
                  }
                }}
                autoFocus
              />
              <button onClick={() => {
                const v = tagsDD.newTag.trim();
                if (v && !tagsDD.draft.includes(v)) {
                  setTagsDD(prev => prev ? { ...prev, draft: [...prev.draft, v], newTag: '' } : prev);
                }
              }}>추가</button>
            </div>
            <div className="tags-dd-list">
              {tagsDD.draft.map((tag, i) => (
                <div key={tag} className="tags-dd-item">
                  <span>{tag}</span>
                  <button onClick={() => setTagsDD(prev => prev ? { ...prev, draft: prev.draft.filter((_, j) => j !== i) } : prev)} title="삭제">×</button>
                </div>
              ))}
              {tagsDD.draft.length === 0 && <div className="tags-dd-empty">태그 없음</div>}
            </div>
            <div className="tags-dd-footer">
              <button onClick={() => setTagsDD(null)}>취소</button>
              <button className="tags-dd-apply" onClick={saveTagsDD}>적용</button>
            </div>
          </div>
        </>
      )}

      <ConfirmDialog open={!!confirmOpts} options={confirmOpts} onClose={() => setConfirmOpts(null)} />

      {showModal && (() => {
        let maxDescEnd: string | null = null;
        const editId = editingTask?.id;
        if (editId) {
          const descIds = collectDescendants(editId);
          for (const did of descIds) {
            const dt = taskById.get(did);
            if (dt?.end && (!maxDescEnd || dt.end > maxDescEnd)) maxDescEnd = dt.end;
          }
        }
        return (
          <TaskModal
            initial={editingTask}
            workers={workers}
            parents={parentCandidates}
            maxDescendantEnd={maxDescEnd}
            onClose={() => { setShowModal(false); setEditingTask(null); publishPresence(selectedId ?? null, 'view'); }}
            onSubmit={handleSubmitTask}
          />
        );
      })()}
      {/* 파일 첨부 모달 제거됨 (v0.9.4_48) — 기술자료로 대체 */}

      {/* [v0.9.7_87] 엑셀 내보내기 진행 중 로딩 오버레이 */}
      {exporting && (
        <div className="export-loading-overlay">
          <div className="export-loading-modal">
            <div className="export-loading-spinner" />
            <div className="export-loading-title">엑셀 내보내기 준비 중...</div>
            <div className="export-loading-sub">잠시만 기다려주세요. 파일이 준비되면 저장 다이얼로그가 열립니다.</div>
          </div>
        </div>
      )}

      {/* Snapshot 모달들 */}
      <PromptDialog
        open={snapshotPromptOpen}
        title="스냅샷 보관"
        message="보관할 스냅샷 이름을 입력하세요."
        defaultValue={`Snapshot ${new Date().toLocaleString('ko-KR')}`}
        placeholder="스냅샷 이름"
        okText="저장"
        cancelText="취소"
        onOk={submitCreateSnapshot}
        onCancel={() => setSnapshotPromptOpen(false)}
      />
      <AlertDialog
        open={snapshotConfirmDelete != null}
        title="스냅샷 삭제"
        message="이 스냅샷을 삭제하시겠습니까?"
        okText="삭제"
        cancelText="취소"
        confirm
        variant="danger"
        onOk={doDeleteSnapshot}
        onCancel={() => setSnapshotConfirmDelete(null)}
      />
      <AlertDialog
        open={snapshotAlert != null}
        title={snapshotAlert?.variant === 'danger' ? '오류' : '알림'}
        message={snapshotAlert?.message || ''}
        variant={snapshotAlert?.variant}
        onOk={() => setSnapshotAlert(null)}
      />
    </div>
  );
}



/* ============================================================
 * 작업 행 ⋯ 드롭다운 메뉴
 * ============================================================ */
interface TRMProps {
  task: Task;
  depth: number;
  editable: boolean;
  isAdmin: boolean;
  hasKbLinks: boolean;
  hasDesc: boolean;
  onEdit: () => void;
  onDelete: () => void;
  onResetBaseline: () => void;
  onHideRoot: () => void;
}

function TaskRowMenu({ task, depth, editable, isAdmin, hasKbLinks, hasDesc, onEdit, onDelete, onResetBaseline, onHideRoot }: TRMProps) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number; maxH?: number } | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const popRef = useRef<HTMLDivElement | null>(null);
  const closeTimerRef = useRef<number | null>(null);
  const navigate = useNavigate();
  const cancelCloseTimer = () => {
    if (closeTimerRef.current != null) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  };
  useEffect(() => () => cancelCloseTimer(), []);
  const openMenu = () => {
    const btn = wrapRef.current?.querySelector('.task-rowmenu-btn') as HTMLElement | null;
    if (!btn) { setOpen(true); return; }
    const r = btn.getBoundingClientRect();
    const estWidth = 220;
    const vpW = window.innerWidth;
    const vpH = window.innerHeight;

    // 가로: 버튼 오른쪽 기본, 공간 부족하면 왼쪽
    let left = r.right + 6;
    if (left + estWidth > vpW - 8) {
      left = r.left - estWidth - 6;
      if (left < 8) left = 8;
    }

    // 세로: 클릭한 ⋯ 버튼과 항상 동일한 Y (바로 옆)
    // 아래쪽 공간이 부족하면 메뉴를 끌어올리지 않고, 메뉴 자체 높이를 제한해 내부 스크롤로 처리
    const top = r.top;
    const availH = Math.max(80, vpH - top - 8);
    setPos({ top, left, maxH: availH });
    setOpen(true);
  };
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (wrapRef.current && wrapRef.current.contains(t)) return;
      if (popRef.current && popRef.current.contains(t)) return;
      setOpen(false);
    };
    // 팝업 내부 스크롤 이벤트는 무시 — 팝업 자체 스크롤 조작 시 닫히지 않도록
    const onScroll = (e: Event) => {
      const t = e.target as Node | null;
      if (popRef.current && t && (popRef.current === t || popRef.current.contains(t))) return;
      setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    // perf: passive=true → 브라우저가 스크롤 차단 없이 즉시 처리 (스크롤 jank 감소)
    window.addEventListener("scroll", onScroll, { capture: true, passive: true });
    return () => {
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("scroll", onScroll, { capture: true } as any);
    };
  }, [open]);
  const showToast = (msg: string) => { setToast(msg); setTimeout(() => setToast(null), 1600); };
  const copyTaskLink = () => {
    // 작업 수정 모달을 바로 열 수 있는 링크 (edit=<id>)
    const url = `${window.location.origin}/tasks?edit=${task.id}`;
    navigator.clipboard.writeText(url).then(() => showToast("작업 수정 링크가 복사되었습니다")).catch(() => {});
    setOpen(false);
  };
  const openFirstArticle = async () => {
    setOpen(false);
    try {
      const links = await kbApi.taskLinks(task.id);
      if (!links || links.length === 0) { showToast("연결된 기술 자료가 없습니다"); return; }
      const first = links[0];
      navigate(`/articles?id=${first.articleId}`);
    } catch { showToast("기술 자료 조회 실패"); }
  };
  return (
    <div
      className="task-rowmenu"
      ref={wrapRef}
    >
      <button
        className={`icon-btn task-rowmenu-btn${hasKbLinks ? ' has-kb' : ''}${hasDesc ? ' has-desc' : ''}`}
        title={[
          hasKbLinks ? '자료 연결됨' : null,
          // [v0.9.7_125] hasDesc 시 실제 설명 내용 노출 (slim payload 의 desc preview)
          hasDesc ? (task.desc && task.desc.trim().length > 0 ? task.desc.trim() : '설명 있음') : null,
        ].filter(Boolean).join('\n\n') || '메뉴'}
        onClick={(e) => { e.stopPropagation(); if (open) setOpen(false); else openMenu(); }}
        style={{ position: "relative" }}
      >
        <MoreHorizontal size={14} />
        {hasKbLinks && <span className="task-rowmenu-kbdot" aria-hidden />}
        {hasDesc && <span className="task-rowmenu-descdot" aria-hidden />}
      </button>
      {open && pos && createPortal(
        <div
          ref={popRef}
          className="task-rowmenu-pop"
          style={{ position: 'fixed', top: pos.top, left: pos.left, maxHeight: pos.maxH, overflowY: 'auto' }}
          onClick={(e) => e.stopPropagation()}
        >
          {/* [v0.9.8_51] 팝업 닫기(x) 버튼 */}
          <div className="trm-header">
            <button className="trm-close" onClick={() => setOpen(false)} title="닫기" type="button" aria-label="닫기"><X size={13} /></button>
          </div>
          <button className="trm-item" onClick={copyTaskLink}><CopyIcon size={12} /> 링크 복사</button>
          <button
            className="trm-item"
            onClick={hasKbLinks ? openFirstArticle : undefined}
            disabled={!hasKbLinks}
            title={hasKbLinks ? '' : '연결된 기술 자료가 없습니다'}
          ><BookOpen size={12} /> 자료 보기</button>
          {editable && <div className="trm-sep" />}
          {editable && <button className="trm-item" onClick={() => { setOpen(false); onEdit(); }}><Pencil size={12} /> 수정</button>}
          {editable && <button className="trm-item danger" onClick={() => { setOpen(false); onDelete(); }}><Trash2 size={12} /> 삭제</button>}
          {isAdmin && <button className="trm-item" onClick={() => { setOpen(false); onResetBaseline(); }}><Target size={12} /> 베이스라인 재설정</button>}
          {depth === 0 && <button className="trm-item" onClick={() => { setOpen(false); onHideRoot(); }}><EyeOff size={12} /> 이 프로젝트 숨기기</button>}
        </div>,
        document.body
      )}
      {toast && <div className="task-rowmenu-toast">{toast}</div>}
    </div>
  );
}

/* ============================================================
 * Presence 아바타 배지 — 다른 로그인 사용자 표시
 * ============================================================ */
function PresenceBadges({ users, compact }: { users?: PresenceEntry[]; compact?: boolean }) {
  if (!users || users.length === 0) return null;
  const max = compact ? 2 : 3;
  const visible = users.slice(0, max);
  const more = users.length - visible.length;
  const initial = (name: string) => (name?.trim()?.[0] ?? '?');
  return (
    <span className={`presence-badges${compact ? ' compact' : ''}`} onClick={(e) => e.stopPropagation()}>
      {visible.map((u) => (
        <span
          key={u.userId}
          className={`presence-chip${u.mode === 'edit' ? ' edit' : ''}`}
          title={`${u.userName} · ${u.mode === 'edit' ? '편집 중' : '보는 중'}`}
        >{initial(u.userName)}</span>
      ))}
      {more > 0 && <span className="presence-more" title={`외 ${more}명`}>+{more}</span>}
    </span>
  );
}
