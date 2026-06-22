import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { tasksApi, workersApi, orgsApi } from '../api/client';
import type { Task, Worker, Org } from '../api/types';
import { useAuthStore } from '../stores/auth';
import TaskModal from '../components/TaskModal';
import MultiPicker from '../components/MultiPicker';
import { ChevronLeft, ChevronRight, RefreshCw, X as XIcon } from 'lucide-react';
import { isCountedDay, weekdaysBetween, addWeekdays } from '../utils/workdays';
import { withTasksSWR, withAuxSWR } from '../utils/tasksCache';

type Scope = 'all' | 'group' | 'team' | 'personal';
type ViewMode = 'month' | 'week';

const DAY_MS = 86_400_000;
const WEEK_LABELS = ['일', '월', '화', '수', '목', '금', '토'];
const MAX_LANES_MONTH = 5;  // 월 보기 일별 lane 수 (더보기는 5 + 1)
const MAX_LANES_WEEK = 25;  // 주 보기 일별 lane 수
const LANE_HEIGHT = 20;     // 월 보기 lane 간격
const LANE_HEIGHT_WEEK = 22; // 주 보기 lane 간격 (조금 더 여유)

function fmtISO(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function parseISO(s?: string | null): Date | null {
  if (!s) return null;
  const d = new Date(s);
  return isNaN(d.getTime()) ? null : new Date(d.getFullYear(), d.getMonth(), d.getDate());
}
function addDays(d: Date, n: number): Date {
  const r = new Date(d); r.setDate(r.getDate() + n); return r;
}
function startOfMonth(d: Date): Date { return new Date(d.getFullYear(), d.getMonth(), 1); }
function startOfWeek(d: Date): Date { const r = new Date(d.getFullYear(), d.getMonth(), d.getDate()); r.setDate(r.getDate() - r.getDay()); return r; }
function isSameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

function effectiveStatus(t: Task, todayMs: number): 'completed' | 'in-progress' | 'overdue' | 'not-started' | 'on-hold' {
  if (t.status === 'completed' || t.progress >= 100) return 'completed';
  const e = parseISO(t.end);
  if (e && e.getTime() < todayMs) return 'overdue';
  if (t.status === 'on-hold') return 'on-hold';
  if (t.progress > 0 || t.status === 'in-progress') return 'in-progress';
  return 'not-started';
}

const STATUS_COLORS: Record<string, { bg: string; fg: string; border: string }> = {
  'completed':   { bg: '#dcfce7', fg: '#15803d', border: '#22c55e' },
  'in-progress': { bg: '#dbeafe', fg: '#1d4ed8', border: '#2563eb' },
  'overdue':     { bg: '#fee2e2', fg: '#b91c1c', border: '#dc2626' },
  'on-hold':     { bg: '#fef3c7', fg: '#92400e', border: '#f59e0b' },
  'not-started': { bg: '#f1f5f9', fg: '#475569', border: '#94a3b8' },
};
const STATUS_LABEL: Record<string, string> = {
  'completed': '완료', 'in-progress': '진행중', 'overdue': '지연',
  'on-hold': '보류', 'not-started': '미시작',
};

export default function CalendarPage() {
  const currentUser = useAuthStore((s) => s.user);
  const [viewMode, setViewMode] = useState<ViewMode>('month');
  const [anchor, setAnchor] = useState<Date>(() => new Date());
  const [tasks, setTasks] = useState<Task[]>([]);
  const [workers, setWorkers] = useState<Worker[]>([]);
  const [orgs, setOrgs] = useState<Org[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  // localStorage 영속화 — 페이지 재진입/로그아웃 후에도 유지
  const LS_PREFIX = 'pmtool.calendar.';
  const lsGet = <T,>(key: string, fallback: T): T => {
    try {
      const v = localStorage.getItem(LS_PREFIX + key);
      if (v == null) return fallback;
      return JSON.parse(v) as T;
    } catch { return fallback; }
  };
  const lsSet = (key: string, value: unknown) => {
    try { localStorage.setItem(LS_PREFIX + key, JSON.stringify(value)); } catch {}
  };
  const [scope, setScope] = useState<Scope>(() => lsGet<Scope>('scope', 'all'));
  // 복수 선택 (체크박스 형) — 기존 단일값 키 마이그레이션
  const _migrateIds = (newKey: string, oldKey: string): number[] => {
    const ids = lsGet<number[]>(newKey, [] as number[]);
    if (ids.length > 0) return ids;
    const old = lsGet<number | null>(oldKey, null);
    if (old != null) {
      try { localStorage.removeItem(LS_PREFIX + oldKey); } catch {}
      return [old];
    }
    return [];
  };
  const [selectedGroupOrgIds, setSelectedGroupOrgIds] = useState<number[]>(() => _migrateIds('groupOrgIds', 'groupOrgId'));
  const [selectedTeamOrgIds, setSelectedTeamOrgIds] = useState<number[]>(() => _migrateIds('teamOrgIds', 'teamOrgId'));
  const [selectedWorkerIds, setSelectedWorkerIds] = useState<number[]>(() => _migrateIds('workerIds', 'workerId'));
  const initialScopeApplied = useRef<boolean>(false);
  useEffect(() => { lsSet('scope', scope); }, [scope]);
  useEffect(() => { lsSet('groupOrgIds', selectedGroupOrgIds); }, [selectedGroupOrgIds]);
  useEffect(() => { lsSet('teamOrgIds', selectedTeamOrgIds); }, [selectedTeamOrgIds]);
  useEffect(() => { lsSet('workerIds', selectedWorkerIds); }, [selectedWorkerIds]);

  const [detailTask, setDetailTask] = useState<Task | null>(null);
  // 잡 chip 을 클릭한 날짜 — 완료처리 시 "그 날까지의 진행률" 계산 기준
  const [detailClickDate, setDetailClickDate] = useState<string | null>(null);
  const [editingTask, setEditingTask] = useState<Partial<Task> | null>(null);
  const [showModal, setShowModal] = useState(false);
  const [moreDay, setMoreDay] = useState<{ date: Date; tasks: Task[]; top: number; left: number } | null>(null);

  const load = useCallback(async () => {
    // [perf v0.9.6_90] aux SWR
    const auxFetch = Promise.all([
      withAuxSWR({ key: 'workers', fetchFn: () => workersApi.list(), onData: (d) => setWorkers(d as Worker[]) }),
      withAuxSWR({ key: 'orgs', fetchFn: () => orgsApi.list(), onData: (d) => setOrgs(d as Org[]) }),
    ]);
    await withTasksSWR({
      filter: { calendar: true }, // calendar 페이지 캐시 키 격리
      userId: currentUser?.id,
      fetchFn: () => tasksApi.listAll({ slim: true } as any),
      onData: (items) => { setTasks(items); setLoading(false); },
      versionFn: () => tasksApi.version().catch(() => null),
    }).catch(() => { /* ignore */ });
    await auxFetch;
    setLoading(false);
  }, [currentUser?.id]);
  useEffect(() => { load(); }, [load]);

  const effectiveRole = useMemo(() => {
    if (!currentUser) return 'member' as const;
    if (currentUser.authRole === 'admin') return 'admin' as const;
    if (currentUser.role === 'Admin' || currentUser.role === '관리자' || currentUser.role === '대표이사') return 'admin' as const;
    if (currentUser.role === '그룹장') return 'group-leader' as const;
    if (currentUser.role === '팀장') return 'team-leader' as const;
    return 'member' as const;
  }, [currentUser]);

  // 권한별 허용 scope 목록 — UI 버튼 필터에 사용
  const allowedScopes = useMemo<Scope[]>(() => {
    if (effectiveRole === 'admin') return ['all', 'group', 'team', 'personal'];
    if (effectiveRole === 'group-leader') return ['group', 'team', 'personal'];
    if (effectiveRole === 'team-leader') return ['team', 'personal'];
    return ['personal'];
  }, [effectiveRole]);

  const orgById = useMemo(() => new Map(orgs.map((o) => [o.id, o] as const)), [orgs]);
  const descendantOrgIds = useCallback((rootId: number): Set<number> => {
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
      for (const child of byParent.get(cur) || []) {
        if (!result.has(child)) { result.add(child); stack.push(child); }
      }
    }
    return result;
  }, [orgs]);

  const groupRootOrgId = useMemo(() => {
    if (!currentUser?.orgId || orgs.length === 0) return null;
    let cur = orgById.get(currentUser.orgId);
    while (cur && cur.parentId != null) {
      const parent = orgById.get(cur.parentId);
      if (!parent || parent.parentId == null) break;
      cur = parent;
    }
    return cur?.id ?? null;
  }, [currentUser, orgs, orgById]);

  // 로그인(또는 첫 진입) 시 역할 기반 기본 scope + 기본 선택 — 1회만
  // 비관리자: 권한 범위 밖 selection (다른 사람 ID 등 stale localStorage) 을 강제로 본인 기준으로 리셋
  useEffect(() => {
    if (initialScopeApplied.current || !currentUser) return;
    // 비관리자: orgs / workers 로드 대기 (cascade 계산 위해)
    if (effectiveRole !== 'admin' && (orgs.length === 0 || workers.length === 0)) return;
    if (effectiveRole === 'admin') {
      // 관리자: localStorage 의 scope 가 없을 때만 'all' 기본값
      if (!localStorage.getItem(LS_PREFIX + 'scope')) setScope('all');
    } else if (effectiveRole === 'group-leader') {
      // 소속 그룹 + 이하 팀/팀원 모두 (본인 포함)
      setScope('group');
      if (groupRootOrgId != null) {
        const groupDesc = descendantOrgIds(groupRootOrgId);
        const teamIds = [...groupDesc].filter((id) => id !== groupRootOrgId);
        const wkIds = workers.filter((w) => w.orgId != null && groupDesc.has(w.orgId)).map((w) => w.id);
        setSelectedGroupOrgIds([groupRootOrgId]);
        setSelectedTeamOrgIds(teamIds);
        setSelectedWorkerIds(wkIds);
      } else {
        setSelectedGroupOrgIds([]); setSelectedTeamOrgIds([]); setSelectedWorkerIds([currentUser.id]);
      }
    } else if (effectiveRole === 'team-leader') {
      // 소속 그룹 + 팀 + 팀원 모두 선택
      setScope('team');
      if (currentUser.orgId != null) {
        const teamDesc = descendantOrgIds(currentUser.orgId);
        const wkIds = workers.filter((w) => w.orgId != null && teamDesc.has(w.orgId)).map((w) => w.id);
        setSelectedGroupOrgIds(groupRootOrgId != null ? [groupRootOrgId] : []);
        setSelectedTeamOrgIds([currentUser.orgId]);
        setSelectedWorkerIds(wkIds);
      } else {
        setSelectedGroupOrgIds(groupRootOrgId != null ? [groupRootOrgId] : []);
        setSelectedTeamOrgIds([]); setSelectedWorkerIds([currentUser.id]);
      }
    } else {
      // 팀원: 소속 그룹 + 팀 + 본인
      setScope('personal');
      setSelectedGroupOrgIds(groupRootOrgId != null ? [groupRootOrgId] : []);
      setSelectedTeamOrgIds(currentUser.orgId != null ? [currentUser.orgId] : []);
      setSelectedWorkerIds([currentUser.id]);
    }
    initialScopeApplied.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser, effectiveRole, groupRootOrgId, orgs, workers, descendantOrgIds]);

  const scopeWorkerIds = useMemo<Set<number> | null>(() => {
    if (scope === 'all') return null;
    if (scope === 'personal') return selectedWorkerIds.length > 0 ? new Set(selectedWorkerIds) : new Set();
    if (scope === 'team') {
      if (selectedTeamOrgIds.length === 0) return new Set();
      const ids = new Set<number>();
      for (const tid of selectedTeamOrgIds) for (const x of descendantOrgIds(tid)) ids.add(x);
      return new Set(workers.filter((w) => w.orgId != null && ids.has(w.orgId)).map((w) => w.id));
    }
    if (scope === 'group') {
      if (selectedGroupOrgIds.length === 0) return new Set();
      const ids = new Set<number>();
      for (const gid of selectedGroupOrgIds) for (const x of descendantOrgIds(gid)) ids.add(x);
      return new Set(workers.filter((w) => w.orgId != null && ids.has(w.orgId)).map((w) => w.id));
    }
    return null;
  }, [scope, selectedWorkerIds, selectedTeamOrgIds, selectedGroupOrgIds, descendantOrgIds, workers]);

  // 부모 id 집합 (자식이 1개라도 있는 task) — leaf 판정용
  const parentIds = useMemo(() => {
    const s = new Set<number>();
    for (const t of tasks) if (t.parentId != null) s.add(t.parentId);
    return s;
  }, [tasks]);

  // [v0.9.7_117] taskId → 최상위 root 작업명 매핑 (cal-bar / cal-pop-item 라벨에 부가 표시)
  const rootNameByTaskId = useMemo(() => {
    const byId = new Map<number, Task>();
    for (const t of tasks) byId.set(t.id, t);
    const out = new Map<number, string>();
    for (const t of tasks) {
      if (t.parentId == null) continue; // 자기 자신이 root → 표시 안 함
      let cur: Task | undefined = t;
      const seen = new Set<number>();
      while (cur && cur.parentId != null) {
        if (seen.has(cur.id)) break;
        seen.add(cur.id);
        const p = byId.get(cur.parentId);
        if (!p) break;
        cur = p;
      }
      if (cur && cur.id !== t.id) out.set(t.id, cur.name);
    }
    return out;
  }, [tasks]);

  const filteredTasks = useMemo(() => {
    return tasks.filter((t) => {
      if (t.isDivider) return false;
      if (!t.start || !t.end) return false;
      // leaf 만 — 자식이 있는(부모) 작업은 캘린더에서 제외
      if (parentIds.has(t.id)) return false;
      if (scopeWorkerIds === null) return true;
      return (t.assignments || []).some((a) => scopeWorkerIds.has(a.workerId));
    });
  }, [tasks, scopeWorkerIds, parentIds]);

  /* ── 그리드 컬럼(일자) 계산 — 월/주 모드 공통 ── */
  const grid = useMemo<Date[]>(() => {
    if (viewMode === 'month') {
      // 5주(35칸) 롤링 윈도우 — 앵커가 속한 주를 가운데(3번째 주)로 배치
      // 앵커가 매월 1일일 때(달 이동 버튼 후): 그 달 1일 주가 가운데 → 자연스럽게 그 달의 대부분이 보임
      // 앵커가 휠로 14일 단위 이동 시: 윈도우도 14일 슬라이딩
      const ws = startOfWeek(anchor);
      const startDate = addDays(ws, -14); // 앵커 주의 2주 전부터
      const cells: Date[] = [];
      for (let i = 0; i < 35; i++) cells.push(addDays(startDate, i));
      return cells;
    }
    // week: 일 ~ 토 (7일)
    const ws = startOfWeek(anchor);
    return Array.from({ length: 7 }, (_, i) => addDays(ws, i));
  }, [anchor, viewMode]);

  const gridStart = grid[0];
  const totalCells = grid.length;
  const weeks = totalCells / 7; // 6 (월) 또는 1 (주)

  const todayMs = useMemo(() => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime(); }, []);

  /* ── 모든 작업을 통일된 bar 로 처리 + 주별 lane 패킹 ── */
  type BarSegment = { task: Task; week: number; startCol: number; endCol: number; lane: number };
  const { barSegments, dayItemsAll, dayHiddenCount } = useMemo(() => {
    const gridStartMs = gridStart.getTime();
    // 화면 범위에 닿는 작업만 (start <= gridEnd && end >= gridStart)
    const gridEndMs = addDays(grid[grid.length - 1], 1).getTime();
    const inRange = filteredTasks.filter((t) => {
      const s = parseISO(t.start)?.getTime() ?? -Infinity;
      const e = parseISO(t.end)?.getTime() ?? Infinity;
      return s < gridEndMs && e >= gridStartMs;
    });

    // 정렬: 시작일 → 더 긴 작업 우선 → id
    const sorted = [...inRange].sort((a, b) => {
      const sa = parseISO(a.start)!.getTime(); const sb = parseISO(b.start)!.getTime();
      if (sa !== sb) return sa - sb;
      const ea = parseISO(a.end)!.getTime(); const eb = parseISO(b.end)!.getTime();
      const da = ea - sa; const db = eb - sb;
      if (db !== da) return db - da;
      return a.id - b.id;
    });

    // 주 단위 lane 할당
    const segments: BarSegment[] = [];
    // dayItemsAll[cellIdx] = 그 날의 모든 작업 (bar lane 무관) — 더보기 팝업용
    const dayItemsAll: Task[][] = Array.from({ length: totalCells }, () => []);
    // dayHiddenCount[cellIdx] = lane >= MAX 인 작업 수
    const dayHiddenCount = new Array<number>(totalCells).fill(0);

    for (let w = 0; w < weeks; w++) {
      const weekStartIdx = w * 7;
      const weekEndIdx = w * 7 + 6;
      const weekStartDate = grid[weekStartIdx];
      const weekEndDate = grid[weekEndIdx];
      const ws = weekStartDate.getTime();
      const we = weekEndDate.getTime();

      const inWeek: { task: Task; startCol: number; endCol: number }[] = [];
      for (const t of sorted) {
        const ts = parseISO(t.start)!.getTime();
        const te = parseISO(t.end)!.getTime();
        if (te < ws || ts > we) continue;
        const startCol = Math.max(0, Math.round((ts - ws) / DAY_MS));
        const endCol = Math.min(6, Math.round((te - ws) / DAY_MS));
        inWeek.push({ task: t, startCol, endCol });
      }

      const maxLanes = viewMode === 'month' ? MAX_LANES_MONTH : MAX_LANES_WEEK;

      // 1차: greedy lane 배정 (multi-day 통째로) — maxLanes 안에 들어가는 것만 segment로
      const lanesNextFree: number[] = [];
      const overflow: { task: Task; startCol: number; endCol: number }[] = [];
      for (const item of inWeek) {
        // 모든 day에 task 추가 (전체 목록 — 더보기 팝업용)
        for (let c = item.startCol; c <= item.endCol; c++) {
          dayItemsAll[w * 7 + c].push(item.task);
        }

        let lane = -1;
        for (let i = 0; i < lanesNextFree.length && i < maxLanes; i++) {
          if (lanesNextFree[i] <= item.startCol) { lane = i; break; }
        }
        if (lane === -1 && lanesNextFree.length < maxLanes) {
          lane = lanesNextFree.length;
          lanesNextFree.push(0);
        }

        if (lane !== -1) {
          lanesNextFree[lane] = item.endCol + 1;
          segments.push({ task: item.task, week: w, startCol: item.startCol, endCol: item.endCol, lane });
        } else {
          overflow.push(item);
        }
      }

      // 2차: overflow 작업을 일별 빈 lane 에 단일 칸 chip 으로 채움
      // 같은 task 라도 일자별로 다른 lane 에 들어갈 수 있음 (빈자리 우선)
      const dayLaneTaken: Set<number>[] = Array.from({ length: 7 }, () => new Set<number>());
      for (const seg of segments) {
        if (seg.week !== w) continue;
        for (let c = seg.startCol; c <= seg.endCol; c++) {
          dayLaneTaken[c].add(seg.lane);
        }
      }
      for (const ov of overflow) {
        for (let c = ov.startCol; c <= ov.endCol; c++) {
          // 주말 처리 — 시작/종료 경계 인접 주말만 표시, 그 외 주말은 제외
          if (!isCountedDay(grid[w * 7 + c], ov.task.start || '', ov.task.end || '')) continue;
          let placedLane = -1;
          for (let l = 0; l < maxLanes; l++) {
            if (!dayLaneTaken[c].has(l)) { placedLane = l; break; }
          }
          if (placedLane !== -1) {
            segments.push({ task: ov.task, week: w, startCol: c, endCol: c, lane: placedLane });
            dayLaneTaken[c].add(placedLane);
          } else {
            dayHiddenCount[w * 7 + c]++;
          }
        }
      }
    }

    return { barSegments: segments, dayItemsAll, dayHiddenCount };
  }, [filteredTasks, grid, gridStart, totalCells, weeks, viewMode]);

  /* ── 드래그 일정 이동 ── */
  const dragRef = useRef<{ taskId: number; startX: number; startY: number; origStart: string; origEnd: string; cellW: number; cellH: number; movedFar: boolean } | null>(null);
  const [dragPreview, setDragPreview] = useState<{ taskId: number; deltaDays: number } | null>(null);
  const gridRef = useRef<HTMLDivElement>(null);

  const onBarMouseDown = (e: React.MouseEvent, t: Task) => {
    e.stopPropagation();
    if (!t.start || !t.end) return;
    const grid = gridRef.current;
    if (!grid) return;
    const rect = grid.getBoundingClientRect();
    dragRef.current = {
      taskId: t.id,
      startX: e.clientX, startY: e.clientY,
      origStart: t.start, origEnd: t.end,
      cellW: rect.width / 7,
      cellH: viewMode === 'month' ? rect.height / 6 : rect.height,
      movedFar: false,
    };
  };

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      const d = dragRef.current; if (!d) return;
      const dx = e.clientX - d.startX;
      const dy = e.clientY - d.startY;
      if (Math.abs(dx) + Math.abs(dy) > 4) d.movedFar = true;
      const dCol = Math.round(dx / d.cellW);
      const dRow = viewMode === 'month' ? Math.round(dy / d.cellH) : 0;
      const deltaDays = dRow * 7 + dCol;
      setDragPreview({ taskId: d.taskId, deltaDays });
    };
    const onUp = async (e: MouseEvent) => {
      const d = dragRef.current; if (!d) return;
      const dx = e.clientX - d.startX;
      const dy = e.clientY - d.startY;
      const dCol = Math.round(dx / d.cellW);
      const dRow = viewMode === 'month' ? Math.round(dy / d.cellH) : 0;
      const deltaDays = dRow * 7 + dCol;
      const wasDrag = d.movedFar;
      dragRef.current = null;
      setDragPreview(null);
      if (!wasDrag || deltaDays === 0) return;
      const newStart = fmtISO(addDays(parseISO(d.origStart)!, deltaDays));
      const newEnd = fmtISO(addDays(parseISO(d.origEnd)!, deltaDays));
      try {
        await tasksApi.patch(d.taskId, { start: newStart, end: newEnd });
        setTasks((prev) => prev.map((t) => t.id === d.taskId ? { ...t, start: newStart, end: newEnd } : t));
      } catch { /* ignore */ }
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => { window.removeEventListener('mousemove', onMove); window.removeEventListener('mouseup', onUp); };
  }, [viewMode]);

  const onDayClick = (d: Date) => {
    if (dragRef.current?.movedFar) return;
    const iso = fmtISO(d);
    setEditingTask({ start: iso, end: iso, status: 'not-started', priority: 'medium', progress: 0 });
    setShowModal(true);
  };

  const workerById = useMemo(() => new Map(workers.map((w) => [w.id, w] as const)), [workers]);
  const taskById = useMemo(() => new Map(tasks.map((t) => [t.id, t] as const)), [tasks]);

  // 부모 체인 (상위 잡명들) — 루트 → 자기 자신
  const ancestorChain = useCallback((t: Task): Task[] => {
    const out: Task[] = [];
    const seen = new Set<number>();
    let cur: Task | undefined = t;
    while (cur && !seen.has(cur.id)) {
      out.unshift(cur);
      seen.add(cur.id);
      if (cur.parentId == null) break;
      cur = taskById.get(cur.parentId);
    }
    return out;
  }, [taskById]);

  // 마우스 오버 툴팁용 — root 잡명 + 작업명 + 기간
  // 진행률(%)을 시작일~종료일 전체 기간(달력일 기준) 의 위치로 환산해 완료된 날짜 계산
  // 예: 1~10일 (10일), progress=20 → 2일이 완료 경계 (1, 2일이 완료 표시)
  const completedThroughDate = useCallback((t: Task): Date | null => {
    if (!t.start || !t.end) return null;
    const prog = t.progress || 0;
    if (prog >= 100 || t.status === 'completed') return parseISO(t.end);
    if (prog <= 0) return null;
    const startD = parseISO(t.start); const endD = parseISO(t.end);
    if (!startD || !endD) return null;
    const totalDays = Math.round((endD.getTime() - startD.getTime()) / DAY_MS) + 1;
    if (totalDays <= 0) return null;
    let done = Math.round(totalDays * prog / 100);
    if (done <= 0) done = 1;
    if (done >= totalDays) done = totalDays - 1;
    return addDays(startD, done - 1);
  }, []);

  const tooltipFor = useCallback((t: Task): string => {
    const chain = ancestorChain(t);
    const root = chain[0];
    const lines: string[] = [];
    if (root && root.id !== t.id) lines.push(`[${root.name}]`);
    lines.push(`${t.milestone ? '◆ ' : ''}${t.name}`);
    lines.push(`${t.start} ~ ${t.end}`);
    const asg = (t.assignments || [])
      .map((a) => {
        const w = workers.find((x) => x.id === a.workerId);
        const name = w?.name ?? `#${a.workerId}`;
        return a.hours ? `${name} (${a.hours}h/일)` : name;
      })
      .join(', ');
    if (asg) lines.push(`담당자: ${asg}`);
    return lines.join('\n');
  }, [ancestorChain, workers]);

  const groupOrgs = useMemo(() => {
    if (orgs.length === 0) return [];
    const top = orgs.find((o) => o.parentId == null);
    if (!top) return orgs;
    return orgs.filter((o) => o.parentId === top.id);
  }, [orgs]);
  // 팀 목록: 그룹이 선택돼 있으면 그 그룹의 하위 팀들, 없으면 (그룹들을 제외한) 모든 팀
  const teamOrgs = useMemo(() => {
    if (selectedGroupOrgIds.length > 0) {
      const ids = new Set<number>();
      for (const gid of selectedGroupOrgIds) {
        for (const x of descendantOrgIds(gid)) ids.add(x);
        ids.delete(gid);
      }
      return orgs.filter((o) => ids.has(o.id));
    }
    // 그룹 미선택: top + 그룹 자체를 제외한 leaf-ish 조직(=팀)
    const top = orgs.find((o) => o.parentId == null);
    const groupSet = new Set(orgs.filter((o) => o.parentId === top?.id).map((o) => o.id));
    return orgs.filter((o) => o.id !== top?.id && !groupSet.has(o.id));
  }, [selectedGroupOrgIds, descendantOrgIds, orgs]);
  // 사용자(개인) 목록: 팀 → 그룹 → 전체 순으로 가장 좁은 범위 적용
  const scopeWorkers = useMemo(() => {
    if (selectedTeamOrgIds.length > 0) {
      const ids = new Set<number>();
      for (const tid of selectedTeamOrgIds) for (const x of descendantOrgIds(tid)) ids.add(x);
      return workers.filter((w) => w.orgId != null && ids.has(w.orgId));
    }
    if (selectedGroupOrgIds.length > 0) {
      const ids = new Set<number>();
      for (const gid of selectedGroupOrgIds) for (const x of descendantOrgIds(gid)) ids.add(x);
      return workers.filter((w) => w.orgId != null && ids.has(w.orgId));
    }
    return workers;
  }, [selectedTeamOrgIds, selectedGroupOrgIds, descendantOrgIds, workers]);

  // 권한별 picker 옵션 — 역할 범위 밖은 선택지 자체에서 제외
  const groupOrgsForRole = useMemo(() => {
    if (effectiveRole === 'admin') return groupOrgs;
    if (effectiveRole === 'group-leader' && groupRootOrgId != null) {
      return groupOrgs.filter((o) => o.id === groupRootOrgId);
    }
    return [] as typeof groupOrgs; // 그 외는 group scope 자체가 막혀 있음
  }, [effectiveRole, groupOrgs, groupRootOrgId]);
  const teamOrgsForRole = useMemo(() => {
    if (effectiveRole === 'admin') return teamOrgs;
    if (effectiveRole === 'group-leader' && groupRootOrgId != null) {
      const ids = descendantOrgIds(groupRootOrgId);
      return teamOrgs.filter((o) => ids.has(o.id));
    }
    if (effectiveRole === 'team-leader' && currentUser?.orgId != null) {
      return teamOrgs.filter((o) => o.id === currentUser.orgId);
    }
    return [] as typeof teamOrgs;
  }, [effectiveRole, teamOrgs, groupRootOrgId, currentUser, descendantOrgIds]);
  const scopeWorkersForRole = useMemo(() => {
    if (effectiveRole === 'admin') return scopeWorkers;
    if (effectiveRole === 'group-leader' && groupRootOrgId != null) {
      const ids = descendantOrgIds(groupRootOrgId);
      return scopeWorkers.filter((w) => w.orgId != null && ids.has(w.orgId));
    }
    if (effectiveRole === 'team-leader' && currentUser?.orgId != null) {
      const ids = descendantOrgIds(currentUser.orgId);
      return scopeWorkers.filter((w) => w.orgId != null && ids.has(w.orgId));
    }
    if (currentUser?.id != null) {
      return scopeWorkers.filter((w) => w.id === currentUser.id);
    }
    return [] as typeof scopeWorkers;
  }, [effectiveRole, scopeWorkers, currentUser, groupRootOrgId, descendantOrgIds]);

  // 계층 cascade: 상위 조직 체크/해제 시 하위 조직 + 멤버 동시 추가/제거
  const handleGroupSelectionChange = useCallback((next: number[]) => {
    const prev = selectedGroupOrgIds;
    const added = next.filter((x) => !prev.includes(x));
    const removed = prev.filter((x) => !next.includes(x));
    const teams = new Set(selectedTeamOrgIds);
    const wkrs = new Set(selectedWorkerIds);
    for (const gid of added) {
      const orgIds = descendantOrgIds(gid);
      for (const oid of orgIds) if (oid !== gid) teams.add(oid);
      for (const w of workers) if (w.orgId != null && orgIds.has(w.orgId)) wkrs.add(w.id);
    }
    for (const gid of removed) {
      const orgIds = descendantOrgIds(gid);
      for (const oid of orgIds) if (oid !== gid) teams.delete(oid);
      for (const w of workers) if (w.orgId != null && orgIds.has(w.orgId)) wkrs.delete(w.id);
    }
    setSelectedGroupOrgIds(next);
    setSelectedTeamOrgIds([...teams]);
    setSelectedWorkerIds([...wkrs]);
  }, [selectedGroupOrgIds, selectedTeamOrgIds, selectedWorkerIds, descendantOrgIds, workers]);
  const handleTeamSelectionChange = useCallback((next: number[]) => {
    const prev = selectedTeamOrgIds;
    const added = next.filter((x) => !prev.includes(x));
    const removed = prev.filter((x) => !next.includes(x));
    const wkrs = new Set(selectedWorkerIds);
    for (const tid of added) {
      const orgIds = descendantOrgIds(tid);
      for (const w of workers) if (w.orgId != null && orgIds.has(w.orgId)) wkrs.add(w.id);
    }
    for (const tid of removed) {
      const orgIds = descendantOrgIds(tid);
      for (const w of workers) if (w.orgId != null && orgIds.has(w.orgId)) wkrs.delete(w.id);
    }
    setSelectedTeamOrgIds(next);
    setSelectedWorkerIds([...wkrs]);
  }, [selectedTeamOrgIds, selectedWorkerIds, descendantOrgIds, workers]);

  const onSubmitTask = useCallback(async (payload: Partial<Task> & { id?: number }) => {
    try {
      // TaskModal 은 onSubmit 페이로드에 id 를 포함하지 않으므로
      // editingTask 의 id 로 신규/수정 여부 판정
      const editId = (editingTask as Partial<Task> | null)?.id ?? payload.id;
      if (editId) {
        await tasksApi.update(editId, payload as any);
      } else {
        await tasksApi.create(payload as any);
      }
      setShowModal(false); setEditingTask(null);
      // 서버에서 최신 상태(부모 날짜 재계산, assignments, 진행률 등) 다시 조회
      await load();
    } catch (e) {
      alert('저장 실패: ' + (e instanceof Error ? e.message : String(e)));
    }
  }, [editingTask, load]);

  const parentCandidatesForModal = useMemo(() => tasks.filter((t) => t.parentId == null && !t.isDivider), [tasks]);

  const headerLabel = useMemo(() => {
    if (viewMode === 'month') return `${anchor.getFullYear()}년 ${anchor.getMonth() + 1}월`;
    const ws = startOfWeek(anchor); const we = addDays(ws, 6);
    return `${ws.getFullYear()}.${String(ws.getMonth() + 1).padStart(2, '0')}.${String(ws.getDate()).padStart(2, '0')} ~ ${String(we.getMonth() + 1).padStart(2, '0')}.${String(we.getDate()).padStart(2, '0')}`;
  }, [anchor, viewMode]);

  const goto = (delta: number) => {
    if (viewMode === 'month') setAnchor((a) => new Date(a.getFullYear(), a.getMonth() + delta, 1));
    else setAnchor((a) => addDays(a, delta * 7));
  };

  // 마우스 휠 — 월/주 보기 네비게이션 (300ms throttle)
  // 주 보기: 위→이전주 / 아래→다음주
  // 월 보기: 위→2주 전 / 아래→2주 후 (앵커 ±14일)
  const wheelLockRef = useRef(0);
  const onGridWheel = (e: React.WheelEvent) => {
    const now = Date.now();
    if (now - wheelLockRef.current < 300) return;
    if (Math.abs(e.deltaY) < 12) return;
    wheelLockRef.current = now;
    const dir = e.deltaY > 0 ? 1 : -1;
    if (viewMode === 'month') {
      setAnchor((a) => addDays(a, dir * 14));
    } else {
      setAnchor((a) => addDays(a, dir * 7));
    }
  };
  const gotoToday = () => setAnchor(new Date());

  const today = new Date(); today.setHours(0, 0, 0, 0);
  const thisMonth = anchor.getMonth();

  // 행 높이 (lane 4개 × 18px + 헤더 22px + "+더보기" 16px)
  // 월 보기: 헤더(22) + 5 lane × 20 + 더보기(20) + 여백
  const rowMinHeight = viewMode === 'month' ? 144 : 'auto';

  return (
    <div className="page calendar-page">
      <div className="cal-toolbar">
        <button className="cal-today-btn" onClick={gotoToday}>오늘</button>
        <button className="cal-nav" onClick={() => goto(-1)} title="이전"><ChevronLeft size={16} /></button>
        <button className="cal-nav" onClick={() => goto(1)} title="다음"><ChevronRight size={16} /></button>
        <div className="cal-month-label">{headerLabel}</div>

        {/* 보기 모드 */}
        <div className="cal-view-toggle">
          <button className={'cal-view-btn' + (viewMode === 'month' ? ' active' : '')} onClick={() => setViewMode('month')}>월</button>
          <button className={'cal-view-btn' + (viewMode === 'week' ? ' active' : '')} onClick={() => setViewMode('week')}>주</button>
        </div>

        {/* Scope */}
        <div className="cal-scope-group">
          {(['all', 'group', 'team', 'personal'] as Scope[]).filter((s) => allowedScopes.includes(s)).map((s) => (
            <button key={s} className={'cal-scope-btn' + (scope === s ? ' active' : '')} onClick={() => setScope(s)}>
              {s === 'all' ? '전체' : s === 'group' ? '그룹' : s === 'team' ? '팀' : '개인'}
            </button>
          ))}
        </div>
        {scope === 'group' && (
          <MultiPicker
            width={100}
            placeholder="그룹 선택"
            showClear={false}
            options={groupOrgsForRole.map((o) => ({ value: o.id, label: o.name }))}
            selected={selectedGroupOrgIds}
            onChange={handleGroupSelectionChange}
          />
        )}
        {scope === 'team' && (
          <MultiPicker
            width={110}
            placeholder="팀 선택"
            showClear={false}
            options={teamOrgsForRole.map((o) => ({ value: o.id, label: o.name }))}
            selected={selectedTeamOrgIds}
            onChange={handleTeamSelectionChange}
          />
        )}
        {scope === 'personal' && (
          <MultiPicker
            width={120}
            placeholder="사용자 선택"
            showClear={false}
            unit="명"
            options={scopeWorkersForRole.map((w) => ({ value: w.id, label: w.name, sub: w.position || '' }))}
            selected={selectedWorkerIds}
            onChange={setSelectedWorkerIds}
          />
        )}

        <div style={{ flex: 1 }} />
        <button className="cal-refresh" onClick={async () => { setRefreshing(true); await load(); setRefreshing(false); }} title="새로고침">
          <RefreshCw size={14} className={refreshing ? 'spin' : ''} />
        </button>
      </div>

      {viewMode === 'month' ? (
        <>
          <div className="cal-weekhead">
            {WEEK_LABELS.map((w, i) => (
              <div key={i} className={`cal-weekhead-cell${i === 0 ? ' sun' : ''}${i === 6 ? ' sat' : ''}`}>{w}</div>
            ))}
          </div>
          <div className="cal-grid" ref={gridRef} onWheel={onGridWheel}>
            {Array.from({ length: weeks }, (_, w) => (
              <div key={w} className="cal-week" style={{ minHeight: rowMinHeight }}>
                {Array.from({ length: 7 }, (_, dCol) => {
                  const idx = w * 7 + dCol;
                  const date = grid[idx];
                  const inThisMonth = date.getMonth() === thisMonth;
                  const isToday = isSameDay(date, today);
                  const hidden = dayHiddenCount[idx];
                  return (
                    <div
                      key={dCol}
                      className={`cal-day${inThisMonth ? '' : ' other-month'}${isToday ? ' today' : ''}${dCol === 0 ? ' sun' : ''}${dCol === 6 ? ' sat' : ''}`}
                      onClick={() => onDayClick(date)}
                    >
                      <div className="cal-day-num">{date.getDate()}</div>
                      {hidden > 0 && (
                        <div
                          className="cal-more"
                          onClick={(e) => {
                            e.stopPropagation();
                            const cellEl = (e.currentTarget as HTMLElement).closest('.cal-day') as HTMLElement | null;
                            const r = cellEl?.getBoundingClientRect();
                            setMoreDay({
                              date, tasks: dayItemsAll[idx],
                              top: r ? r.top : (e.clientY + 4),
                              left: r ? r.left : (e.clientX + 4),
                            });
                          }}
                        >+{hidden}개 더보기</div>
                      )}
                    </div>
                  );
                })}
                {/* per-day chips overlay (주말 제외) */}
                <div className="cal-bars-overlay">
                  {barSegments.filter((s) => s.week === w).flatMap((seg) => {
                    const baseSt = effectiveStatus(seg.task, todayMs);
                    const completedThru = completedThroughDate(seg.task);
                    const dp = dragPreview && dragPreview.taskId === seg.task.id ? dragPreview.deltaDays : 0;
                    const endLabel = (seg.task.end || '').slice(5); // MM-DD
                    const cells = [];
                    for (let c = seg.startCol; c <= seg.endCol; c++) {
                      const dCell = grid[w * 7 + c];
                      if (!isCountedDay(dCell, seg.task.start || '', seg.task.end || '')) continue;
                      const dayCompleted = !!(completedThru && dCell <= completedThru);
                      const dayStatus = dayCompleted ? 'completed' : baseSt;
                      const col = STATUS_COLORS[dayStatus];
                      cells.push(
                        <div
                          key={`${seg.task.id}:${w}:${c}`}
                          className="cal-bar cal-chip"
                          style={{
                            left: `calc(${c + dp} * (100% / 7) + 2px)`,
                            width: `calc((100% / 7) - 4px)`,
                            top: 22 + seg.lane * 20,
                            color: col.fg,
                            borderLeft: `3px solid ${col.border}`,
                            opacity: dp ? 0.7 : 1,
                          }}
                          onClick={(e) => { e.stopPropagation(); if (!dragRef.current?.movedFar) { setDetailTask(seg.task); setDetailClickDate(fmtISO(dCell)); } }}
                          onMouseDown={(e) => onBarMouseDown(e, seg.task)}
                          title={tooltipFor(seg.task)}
                        >
                          <span className="cal-bar-label">
                            <span className={`cal-bar-label-name${dayCompleted ? ' done' : ''}`}>
                              {seg.task.milestone ? '◆ ' : ''}{seg.task.name}
                              {rootNameByTaskId.get(seg.task.id) && <span className="cal-bar-label-root"> · {rootNameByTaskId.get(seg.task.id)}</span>}
                            </span>
                            {endLabel && <span className="cal-chip-end">~{endLabel}</span>}
                          </span>
                        </div>
                      );
                    }
                    return cells;
                  })}
                </div>
              </div>
            ))}
          </div>
        </>
      ) : (
        // ── 주 보기: 일~토 가로 7컬럼, multi-day 가로막대 표시, 일별 20개 + 더보기 ──
        <>
          <div className="cal-weekhead">
            {WEEK_LABELS.map((w, i) => (
              <div key={i} className={`cal-weekhead-cell${i === 0 ? ' sun' : ''}${i === 6 ? ' sat' : ''}`}>{w}</div>
            ))}
          </div>
          <div className="cal-grid cal-grid-week" ref={gridRef} onWheel={onGridWheel}>
            <div className="cal-week cal-week-row" style={{ minHeight: 22 + MAX_LANES_WEEK * LANE_HEIGHT_WEEK + 30 }}>
              {grid.map((date, idx) => {
                const isToday = isSameDay(date, today);
                const hidden = dayHiddenCount[idx];
                return (
                  <div
                    key={idx}
                    className={`cal-day${isToday ? ' today' : ''}${date.getDay() === 0 ? ' sun' : ''}${date.getDay() === 6 ? ' sat' : ''}`}
                    onClick={() => onDayClick(date)}
                  >
                    <div className="cal-day-num">{date.getDate()}</div>
                    {hidden > 0 && (
                      <div
                        className="cal-more cal-more-week"
                        onClick={(e) => {
                          e.stopPropagation();
                          const cellEl = (e.currentTarget as HTMLElement).closest('.cal-day') as HTMLElement | null;
                          const r = cellEl?.getBoundingClientRect();
                          setMoreDay({
                            date, tasks: dayItemsAll[idx],
                            top: r ? r.top : (e.clientY + 4),
                            left: r ? r.left : (e.clientX + 4),
                          });
                        }}
                      >+{hidden}개 더보기</div>
                    )}
                  </div>
                );
              })}
              <div className="cal-bars-overlay">
                {barSegments.filter((s) => s.week === 0).flatMap((seg) => {
                  const baseSt = effectiveStatus(seg.task, todayMs);
                  const completedThru = completedThroughDate(seg.task);
                  const dp = dragPreview && dragPreview.taskId === seg.task.id ? dragPreview.deltaDays : 0;
                  const endLabel = (seg.task.end || '').slice(5);
                  const cells = [];
                  for (let c = seg.startCol; c <= seg.endCol; c++) {
                    const dCell = grid[c];
                    if (!isCountedDay(dCell, seg.task.start || '', seg.task.end || '')) continue;
                    const dayCompleted = !!(completedThru && dCell <= completedThru);
                    const dayStatus = dayCompleted ? 'completed' : baseSt;
                    const col = STATUS_COLORS[dayStatus];
                    cells.push(
                      <div
                        key={`${seg.task.id}:w:${c}`}
                        className="cal-bar cal-chip"
                        style={{
                          left: `calc(${c + dp} * (100% / 7) + 2px)`,
                          width: `calc((100% / 7) - 4px)`,
                          top: 22 + seg.lane * LANE_HEIGHT_WEEK,
                          color: col.fg,
                          borderLeft: `3px solid ${col.border}`,
                          opacity: dp ? 0.7 : 1,
                        }}
                        onClick={(e) => { e.stopPropagation(); if (!dragRef.current?.movedFar) { setDetailTask(seg.task); setDetailClickDate(fmtISO(dCell)); } }}
                        onMouseDown={(e) => onBarMouseDown(e, seg.task)}
                        title={tooltipFor(seg.task)}
                      >
                        <span className="cal-bar-label">
                          <span className={`cal-bar-label-name${dayCompleted ? ' done' : ''}`}>
                            {seg.task.milestone ? '◆ ' : ''}{seg.task.name}
                            {rootNameByTaskId.get(seg.task.id) && <span className="cal-bar-label-root"> · {rootNameByTaskId.get(seg.task.id)}</span>}
                          </span>
                          {endLabel && <span className="cal-chip-end">~{endLabel}</span>}
                        </span>
                      </div>
                    );
                  }
                  return cells;
                })}
              </div>
            </div>
          </div>
        </>
      )}

      {loading && <div className="cal-loading">로딩 중...</div>}

      {/* "+N개 더보기" 팝오버 — 그 날의 잡 목록 (셀 위에 작게 띄움, 구글 캘린더 스타일) */}
      {moreDay && (
        <>
          <div className="cal-popover-backdrop" onClick={() => setMoreDay(null)} />
          <div
            className="cal-more-popover"
            style={(() => {
              const popW = 240;
              const popH = Math.min(360, 60 + moreDay.tasks.length * 26);
              const vw = window.innerWidth, vh = window.innerHeight;
              let left = moreDay.left - 4;
              let top = moreDay.top - 4;
              if (left + popW > vw - 8) left = Math.max(8, vw - popW - 8);
              if (top + popH > vh - 8) top = Math.max(8, vh - popH - 8);
              return { top, left };
            })()}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="cal-pop-head">
              <div className="cal-pop-dow">{WEEK_LABELS[moreDay.date.getDay()]}</div>
              <button className="cal-pop-close" onClick={() => setMoreDay(null)}><XIcon size={14} /></button>
            </div>
            <div className="cal-pop-day">{moreDay.date.getDate()}</div>
            <div className="cal-pop-list">
              {moreDay.tasks.map((t) => {
                const st = effectiveStatus(t, todayMs);
                const c = STATUS_COLORS[st];
                // [v0.9.7_117] 최상위 작업명 — rootNameByTaskId 공유 맵 사용
                const rootName = rootNameByTaskId.get(t.id) || null;
                return (
                  <div
                    key={t.id}
                    className="cal-pop-item"
                    onClick={() => { setDetailTask(t); setDetailClickDate(moreDay ? fmtISO(moreDay.date) : null); setMoreDay(null); }}
                    title={tooltipFor(t)}
                  >
                    <span className="cal-pop-dot" style={{ background: c.border }} />
                    <span className="cal-pop-name">
                      {t.milestone ? '◆ ' : ''}{t.name}
                      {rootName && <span className="cal-pop-root"> · {rootName}</span>}
                    </span>
                    {t.end && <span className="cal-pop-end">~{t.end.slice(5)}</span>}
                  </div>
                );
              })}
            </div>
          </div>
        </>
      )}

      {/* 작업 세부 팝업 */}
      {detailTask && (() => {
        const chain = ancestorChain(detailTask);
        const ancestors = chain.slice(0, -1);
        const st = effectiveStatus(detailTask, todayMs);
        return (
          <div className="cal-detail-overlay" onClick={() => { setDetailTask(null); setDetailClickDate(null); }}>
            <div className="cal-detail-modal" onClick={(e) => e.stopPropagation()}>
              <div className="cal-detail-head">
                <div className="cal-detail-title">
                  {ancestors.length > 0 && (
                    <div className="cal-detail-chain">{ancestors.map((p) => p.name).join(' › ')}</div>
                  )}
                  <div>{detailTask.milestone ? '◆ ' : ''}{detailTask.name}</div>
                </div>
                <button className="cal-detail-close" onClick={() => { setDetailTask(null); setDetailClickDate(null); }}><XIcon size={16} /></button>
              </div>
              <div className="cal-detail-body">
                <dl>
                  <dt>일정</dt>
                  <dd>
                    {detailTask.start} ~ {detailTask.end}
                    {st === 'overdue' && <span className="cal-overdue-badge">지연</span>}
                  </dd>
                  <dt>상태</dt><dd>{STATUS_LABEL[st]} ({detailTask.progress}%)</dd>
                  {detailClickDate && <><dt>선택일</dt><dd>{detailClickDate}</dd></>}
                  <dt>우선순위</dt><dd>{detailTask.priority}</dd>
                  <dt>담당자</dt>
                  <dd>{(detailTask.assignments || []).map((a) => `${workerById.get(a.workerId)?.name ?? '#' + a.workerId} (${a.hours}h/일)`).join(', ') || '-'}</dd>
                  {detailTask.predecessors && (<><dt>연결 작업</dt><dd>{detailTask.predecessors}</dd></>)}
                  {detailTask.desc && (<><dt>설명</dt><dd style={{ whiteSpace: 'pre-wrap' }}>{detailTask.desc}</dd></>)}
                </dl>
              </div>
              <div className="cal-detail-foot">
                <button
                  className="cal-btn-complete"
                  onClick={async () => {
                    if (!detailTask) return;
                    const t = detailTask;
                    if (!t.start || !t.end) { alert('시작/종료일이 없는 작업입니다.'); return; }
                    // 기준 날짜: 클릭한 chip 의 날짜 (없으면 오늘)
                    const refISO = detailClickDate || (() => {
                      const d = new Date(); d.setHours(0, 0, 0, 0);
                      return fmtISO(d);
                    })();
                    // 달력일(calendar day) 기준 위치 / 전체 기간 = 진행률
                    // 예: 1~10일 기간, 클릭=2일 → 2/10=20%, 9일→90%, 10일(=종료)→100%
                    const startD = parseISO(t.start)!;
                    const endD = parseISO(t.end)!;
                    const refD = parseISO(refISO);
                    let progress = 0;
                    if (refD && refD >= endD) {
                      progress = 100;
                    } else if (refD && refD >= startD) {
                      const totalDays = Math.round((endD.getTime() - startD.getTime()) / DAY_MS) + 1;
                      const doneDays = Math.round((refD.getTime() - startD.getTime()) / DAY_MS) + 1;
                      progress = totalDays > 0
                        ? Math.min(100, Math.max(0, Math.round(doneDays / totalDays * 100)))
                        : 0;
                    } else {
                      // 기준일 < 시작일 — 작업 시작 전 시점 → 진행률 0
                      progress = 0;
                    }
                    try {
                      await tasksApi.update(t.id, {
                        progress,
                        status: progress >= 100 ? 'completed' : (progress > 0 ? 'in-progress' : 'not-started'),
                      } as Partial<Task>);
                      setDetailTask(null); setDetailClickDate(null);
                      await load();
                    } catch (e) {
                      alert('완료처리 실패: ' + (e instanceof Error ? e.message : String(e)));
                    }
                  }}
                  title="클릭한 날짜까지의 평일 비율로 진행률 갱신 (그 날 ≥ 종료일이면 100% + 완료)"
                >완료처리</button>
                <button className="cal-btn-edit" onClick={() => { setEditingTask(detailTask); setShowModal(true); setDetailTask(null); setDetailClickDate(null); }}>수정</button>
                <button className="cal-btn-cancel" onClick={() => { setDetailTask(null); setDetailClickDate(null); }}>닫기</button>
              </div>
            </div>
          </div>
        );
      })()}

      {showModal && (() => {
        let maxDescEnd: string | null = null;
        const editId = (editingTask as Task | null | undefined)?.id;
        if (editId) {
          // 자손 수집 (parentId 기반 BFS)
          const childMap = new Map<number, number[]>();
          for (const t of tasks) {
            if (t.parentId) {
              const arr = childMap.get(t.parentId) || [];
              arr.push(t.id); childMap.set(t.parentId, arr);
            }
          }
          const stack = [editId];
          const seen = new Set<number>();
          while (stack.length) {
            const cur = stack.pop()!;
            for (const cid of childMap.get(cur) || []) {
              if (seen.has(cid)) continue;
              seen.add(cid);
              const ct = tasks.find((x) => x.id === cid);
              if (ct?.end && (!maxDescEnd || ct.end > maxDescEnd)) maxDescEnd = ct.end;
              stack.push(cid);
            }
          }
        }
        return (
          <TaskModal
            initial={editingTask || {}}
            workers={workers}
            parents={parentCandidatesForModal}
            maxDescendantEnd={maxDescEnd}
            onClose={() => { setShowModal(false); setEditingTask(null); }}
            onSubmit={onSubmitTask}
          />
        );
      })()}
    </div>
  );
}
