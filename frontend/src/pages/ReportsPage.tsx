import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { tasksApi, workersApi, orgsApi } from '../api/client';
import { useAuthStore } from '../stores/auth';
import type { Task, Worker, Org } from '../api/types';
import { fmtN } from '../utils/fmt';
import { withTasksSWR, withAuxSWR } from '../utils/tasksCache';
import { weekdaysBetween } from '../utils/workdays';
import HelpHint from '../components/HelpHint';
import MultiPicker from '../components/MultiPicker';
import { RefreshCw, CalendarDays, Clock, ClipboardList, UserCircle } from 'lucide-react';

type Period = 'week' | 'month' | 'quarter' | 'year';
type Scope = 'all' | 'group' | 'team' | 'personal';

const PERIOD_LABEL: Record<Period, string> = {
  week: '주별',
  month: '월별',
  quarter: '분기별',
  year: '년별',
};

function parseDate(s?: string | null): Date | null {
  if (!s) return null;
  const d = new Date(s + 'T00:00:00');
  return isNaN(d.getTime()) ? null : d;
}
// (v0.9.5_13) 주말 제외 — 공용 weekdaysBetween 사용
function getPeriodKey(d: Date, period: Period): string {
  const y = d.getFullYear();
  if (period === 'year') return `${y}`;
  if (period === 'quarter') return `${y}-Q${Math.floor(d.getMonth() / 3) + 1}`;
  if (period === 'month') return `${y}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  // ISO week
  const target = new Date(d.valueOf());
  const dayNr = (d.getDay() + 6) % 7;
  target.setDate(target.getDate() - dayNr + 3);
  const firstThursday = target.valueOf();
  target.setMonth(0, 1);
  if (target.getDay() !== 4) target.setMonth(0, 1 + ((4 - target.getDay()) + 7) % 7);
  const weekNo = 1 + Math.ceil((firstThursday - target.valueOf()) / 604800000);
  return `${y}-W${String(weekNo).padStart(2, '0')}`;
}

/** Return the start date (inclusive) of the next period after the one containing `d`. */
function getNextPeriodStart(d: Date, period: Period): Date {
  const y = d.getFullYear();
  if (period === 'year') return new Date(y + 1, 0, 1);
  if (period === 'quarter') {
    const q = Math.floor(d.getMonth() / 3);
    return new Date(y, (q + 1) * 3, 1);
  }
  if (period === 'month') return new Date(y, d.getMonth() + 1, 1);
  // week: Monday after current week
  const dayNr = (d.getDay() + 6) % 7; // 0=Mon
  const next = new Date(d.valueOf());
  next.setDate(next.getDate() + (7 - dayNr));
  next.setHours(0, 0, 0, 0);
  return next;
}

/** Enumerate periods a date range [start, end] spans, with the calendar-day count in each. */
function periodsInRange(
  start: Date,
  end: Date,
  period: Period,
): { key: string; days: number }[] {
  const result: { key: string; days: number }[] = [];
  const endMs = end.getTime();
  let cursor = new Date(start.valueOf());
  while (cursor.getTime() <= endMs) {
    const key = getPeriodKey(cursor, period);
    const nextStart = getNextPeriodStart(cursor, period);
    const segEnd = Math.min(nextStart.getTime() - 86400000, endMs); // last day of this segment
    const days = Math.round((segEnd - cursor.getTime()) / 86400000) + 1;
    result.push({ key, days });
    cursor = nextStart;
  }
  return result;
}

/** 주 키(2026-W09)를 날짜 범위 [MM.DD, MM.DD] 로 변환 */
function weekRangeLabel(key: string): [string, string] {
  const m = key.match(/^(\d{4})-W(\d{2})$/);
  if (!m) return [key, ''];
  const year = parseInt(m[1]);
  const week = parseInt(m[2]);
  const jan4 = new Date(year, 0, 4);
  const dow = (jan4.getDay() + 6) % 7; // 0=Mon
  const mon = new Date(jan4.getTime() + (-dow + (week - 1) * 7) * 86400000);
  const sun = new Date(mon.getTime() + 6 * 86400000);
  const fmt = (d: Date) =>
    `${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`;
  return [fmt(mon), fmt(sun)];
}

/** Generate fixed periods regardless of task date ranges */
function generateFixedPeriods(period: Period): string[] {
  const y = new Date().getFullYear();
  if (period === 'year') {
    return Array.from({ length: 5 }, (_, i) => `${y - 4 + i}`);
  }
  if (period === 'quarter') {
    return [1, 2, 3, 4].map(q => `${y}-Q${q}`);
  }
  if (period === 'month') {
    return Array.from({ length: 12 }, (_, i) => `${y}-${String(i + 1).padStart(2, '0')}`);
  }
  // week: exactly 52 weeks
  const weeks: string[] = [];
  const jan1 = new Date(y, 0, 1);
  for (let d = new Date(jan1); weeks.length < 52; ) {
    const key = getPeriodKey(d, 'week');
    if (key.startsWith(`${y}-`) && !weeks.includes(key)) weeks.push(key);
    d.setDate(d.getDate() + 7);
    if (d.getFullYear() > y && weeks.length >= 52) break;
  }
  return weeks.slice(0, 52);
}

interface PeriodStats {
  started: number;
  completed: number;
  active: number;
  hours: number;
  progressSum: number;
  count: number;
  workerIds: Set<number>;
}

export default function ReportsPage() {
  const currentUser = useAuthStore((s) => s.user);
  const [period, setPeriod] = useState<Period>('week');
  const [allTasks, setAllTasks] = useState<Task[]>([]);
  const [allWorkers, setAllWorkers] = useState<Worker[]>([]);
  const [orgs, setOrgs] = useState<Org[]>([]);
  const [loading, setLoading] = useState(true);

  // localStorage 영속화 — Analytics 와 동일 정책 (별도 prefix)
  const LS_PREFIX = 'pmtool.reports.';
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
  const [selectedGroupOrgIds, setSelectedGroupOrgIds] = useState<number[]>(() => lsGet<number[]>('groupOrgIds', [] as number[]));
  const [selectedTeamOrgIds, setSelectedTeamOrgIds] = useState<number[]>(() => lsGet<number[]>('teamOrgIds', [] as number[]));
  const [selectedWorkerIds, setSelectedWorkerIds] = useState<number[]>(() => lsGet<number[]>('workerIds', [] as number[]));
  const initialScopeApplied = useRef<boolean>(false);
  useEffect(() => { lsSet('scope', scope); }, [scope]);
  useEffect(() => { lsSet('groupOrgIds', selectedGroupOrgIds); }, [selectedGroupOrgIds]);
  useEffect(() => { lsSet('teamOrgIds', selectedTeamOrgIds); }, [selectedTeamOrgIds]);
  useEffect(() => { lsSet('workerIds', selectedWorkerIds); }, [selectedWorkerIds]);

  // 기간 필터 — Analytics 와 동일: 기본 3개월 전 ~ 미지정
  const defaultStartFrom = useMemo(() => {
    const d = new Date(); d.setMonth(d.getMonth() - 3);
    return d.toISOString().slice(0, 10);
  }, []);
  const [taskStartFrom, setTaskStartFrom] = useState(defaultStartFrom);
  const [taskStartTo, setTaskStartTo] = useState('');

  const loadData = useCallback(async () => {
    const taskFilter: Record<string, unknown> = {
      limit: 5000,
      include_ancestors: true,
      include_incomplete: true,
    };
    if (taskStartFrom) taskFilter.start_from = taskStartFrom;
    if (taskStartTo) taskFilter.start_to = taskStartTo;
    // [perf v0.9.6_90] aux SWR
    const auxFetch = Promise.all([
      withAuxSWR({ key: 'workers', fetchFn: () => workersApi.list(), onData: (d) => setAllWorkers(d as Worker[]) }),
      withAuxSWR({ key: 'orgs', fetchFn: () => orgsApi.list(), onData: (d) => setOrgs(d as Org[]) }),
    ]);
    await withTasksSWR({
      filter: taskFilter,
      userId: currentUser?.id,
      fetchFn: () => tasksApi.listAll({ ...(taskFilter as any), slim: true }),
      onData: (items) => { setAllTasks(items); setLoading(false); },
      versionFn: () => tasksApi.version().catch(() => null),
    }).catch(() => { /* ignore */ });
    await auxFetch;
    setLoading(false);
  }, [taskStartFrom, taskStartTo, currentUser?.id]);

  useEffect(() => { loadData(); }, [loadData]);
  const [refreshing, setRefreshing] = useState(false);
  const manualRefresh = async () => {
    setRefreshing(true);
    try { await loadData(); } finally { setRefreshing(false); }
  };

  /* ── 역할별 필터링 ── */
  const effectiveRole = useMemo(() => {
    if (!currentUser) return 'member' as const;
    if (currentUser.authRole === 'admin') return 'admin' as const;
    if (currentUser.role === 'Admin' || currentUser.role === '관리자' || currentUser.role === '대표이사') return 'admin' as const;
    if (currentUser.role === '그룹장') return 'group-leader' as const;
    if (currentUser.role === '팀장') return 'team-leader' as const;
    return 'member' as const;
  }, [currentUser]);

  // 권한별 허용 scope
  const allowedScopes = useMemo<Scope[]>(() => {
    if (effectiveRole === 'admin') return ['all', 'group', 'team', 'personal'];
    if (effectiveRole === 'group-leader') return ['group', 'team', 'personal'];
    if (effectiveRole === 'team-leader') return ['team', 'personal'];
    return ['personal'];
  }, [effectiveRole]);

  // org_id → 하위 org_ids 전체 수집 (재귀)
  const descendantOrgIds = useCallback((rootOrgId: number): Set<number> => {
    const result = new Set<number>([rootOrgId]);
    const byParent = new Map<number, number[]>();
    for (const o of orgs) {
      if (o.parentId != null) {
        const arr = byParent.get(o.parentId) || [];
        arr.push(o.id);
        byParent.set(o.parentId, arr);
      }
    }
    const stack = [rootOrgId];
    while (stack.length) {
      const cur = stack.pop()!;
      for (const child of byParent.get(cur) || []) {
        if (!result.has(child)) { result.add(child); stack.push(child); }
      }
    }
    return result;
  }, [orgs]);

  // 사용자의 "그룹 레벨 조상" — 최상위 바로 아래 레벨
  const groupRootOrgId = useMemo(() => {
    if (!currentUser?.orgId || orgs.length === 0) return null;
    const byId = new Map(orgs.map((o) => [o.id, o] as const));
    let cur = byId.get(currentUser.orgId);
    while (cur && cur.parentId != null) {
      const parent = byId.get(cur.parentId);
      if (!parent || parent.parentId == null) break;
      cur = parent;
    }
    return cur?.id ?? null;
  }, [currentUser, orgs]);

  // 역할 기반 초기 scope + 초기 선택 (1회) — Analytics 와 동일 정책
  useEffect(() => {
    if (initialScopeApplied.current) return;
    if (!currentUser) return;
    if (effectiveRole !== 'admin' && (orgs.length === 0 || allWorkers.length === 0)) return;
    if (effectiveRole === 'admin') {
      if (!localStorage.getItem(LS_PREFIX + 'scope')) setScope('all');
    } else if (effectiveRole === 'group-leader') {
      setScope('group');
      if (groupRootOrgId != null) {
        const groupDesc = descendantOrgIds(groupRootOrgId);
        const teamIds = [...groupDesc].filter((id) => id !== groupRootOrgId);
        const wkIds = allWorkers.filter((w) => w.orgId != null && groupDesc.has(w.orgId)).map((w) => w.id);
        setSelectedGroupOrgIds([groupRootOrgId]);
        setSelectedTeamOrgIds(teamIds);
        setSelectedWorkerIds(wkIds);
      } else {
        setSelectedGroupOrgIds([]); setSelectedTeamOrgIds([]); setSelectedWorkerIds([currentUser.id]);
      }
    } else if (effectiveRole === 'team-leader') {
      setScope('team');
      if (currentUser.orgId != null) {
        const teamDesc = descendantOrgIds(currentUser.orgId);
        const wkIds = allWorkers.filter((w) => w.orgId != null && teamDesc.has(w.orgId)).map((w) => w.id);
        setSelectedGroupOrgIds(groupRootOrgId != null ? [groupRootOrgId] : []);
        setSelectedTeamOrgIds([currentUser.orgId]);
        setSelectedWorkerIds(wkIds);
      } else {
        setSelectedGroupOrgIds(groupRootOrgId != null ? [groupRootOrgId] : []);
        setSelectedTeamOrgIds([]); setSelectedWorkerIds([currentUser.id]);
      }
    } else {
      setScope('personal');
      setSelectedGroupOrgIds(groupRootOrgId != null ? [groupRootOrgId] : []);
      setSelectedTeamOrgIds(currentUser.orgId != null ? [currentUser.orgId] : []);
      setSelectedWorkerIds([currentUser.id]);
    }
    initialScopeApplied.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser, effectiveRole, orgs, allWorkers, groupRootOrgId, descendantOrgIds]);

  // 조직 계층
  const topOrgId = useMemo(() => orgs.find((o) => o.parentId == null)?.id ?? null, [orgs]);
  const groupOrgs = useMemo(() => {
    if (topOrgId == null) return [] as Org[];
    return orgs.filter((o) => o.parentId === topOrgId).sort((a, b) => a.name.localeCompare(b.name, 'ko'));
  }, [orgs, topOrgId]);
  const teamOrgs = useMemo(() => {
    if (groupOrgs.length === 0) return [] as Org[];
    if (selectedGroupOrgIds.length > 0) {
      const ids = new Set<number>();
      for (const gid of selectedGroupOrgIds) {
        for (const x of descendantOrgIds(gid)) ids.add(x);
        ids.delete(gid);
      }
      return orgs.filter((o) => ids.has(o.id)).sort((a, b) => a.name.localeCompare(b.name, 'ko'));
    }
    const groupIds = new Set(groupOrgs.map((g) => g.id));
    const teams = orgs.filter((o) => o.parentId != null && groupIds.has(o.parentId));
    return teams.sort((a, b) => a.name.localeCompare(b.name, 'ko'));
  }, [orgs, groupOrgs, selectedGroupOrgIds, descendantOrgIds]);
  const filteredWorkers = useMemo(() => {
    if (selectedTeamOrgIds.length > 0) {
      const ids = new Set<number>();
      for (const tid of selectedTeamOrgIds) for (const x of descendantOrgIds(tid)) ids.add(x);
      return allWorkers.filter((w) => w.orgId != null && ids.has(w.orgId));
    }
    if (selectedGroupOrgIds.length > 0) {
      const ids = new Set<number>();
      for (const gid of selectedGroupOrgIds) for (const x of descendantOrgIds(gid)) ids.add(x);
      return allWorkers.filter((w) => w.orgId != null && ids.has(w.orgId));
    }
    return allWorkers;
  }, [allWorkers, selectedTeamOrgIds, selectedGroupOrgIds, descendantOrgIds]);

  // 권한별 picker 옵션
  const groupOrgsForRole = useMemo(() => {
    if (effectiveRole === 'admin') return groupOrgs;
    if (effectiveRole === 'group-leader' && groupRootOrgId != null) {
      return groupOrgs.filter((o) => o.id === groupRootOrgId);
    }
    return [] as typeof groupOrgs;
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
  const filteredWorkersForRole = useMemo(() => {
    if (effectiveRole === 'admin') return filteredWorkers;
    if (effectiveRole === 'group-leader' && groupRootOrgId != null) {
      const ids = descendantOrgIds(groupRootOrgId);
      return filteredWorkers.filter((w) => w.orgId != null && ids.has(w.orgId));
    }
    if (effectiveRole === 'team-leader' && currentUser?.orgId != null) {
      const ids = descendantOrgIds(currentUser.orgId);
      return filteredWorkers.filter((w) => w.orgId != null && ids.has(w.orgId));
    }
    if (currentUser?.id != null) {
      return filteredWorkers.filter((w) => w.id === currentUser.id);
    }
    return [] as typeof filteredWorkers;
  }, [effectiveRole, filteredWorkers, currentUser, groupRootOrgId, descendantOrgIds]);

  // [v0.9.7_11] 방어적 cascade — selectedGroupOrgIds / selectedTeamOrgIds 변경 시
  // selectedWorkerIds 에 더이상 유효하지 않은 (선택 조직 밖) 워커 제거.
  // 핸들러 cascade 가 못 잡는 edge case 보완 (예: 초기 init 후 변경).
  useEffect(() => {
    if (selectedTeamOrgIds.length === 0 && selectedGroupOrgIds.length === 0) return;
    const allowedOrgs = new Set<number>();
    const seeds = selectedTeamOrgIds.length > 0 ? selectedTeamOrgIds : selectedGroupOrgIds;
    for (const oid of seeds) for (const x of descendantOrgIds(oid)) allowedOrgs.add(x);
    const workerOrgById = new Map<number, number | null>();
    for (const w of allWorkers) workerOrgById.set(w.id, w.orgId ?? null);
    setSelectedWorkerIds((prev) => {
      const pruned = prev.filter((wid) => {
        const oid = workerOrgById.get(wid);
        if (oid == null) return true; // 알 수 없는 워커는 보존
        return allowedOrgs.has(oid);
      });
      return pruned.length === prev.length ? prev : pruned;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedTeamOrgIds, selectedGroupOrgIds, allWorkers]);

  // 계층 cascade — Analytics 와 동일
  const handleGroupSelectionChange = useCallback((next: number[]) => {
    const prev = selectedGroupOrgIds;
    const added = next.filter((x) => !prev.includes(x));
    const removed = prev.filter((x) => !next.includes(x));
    const teams = new Set(selectedTeamOrgIds);
    const wkrs = new Set(selectedWorkerIds);
    for (const gid of added) {
      const orgIds = descendantOrgIds(gid);
      for (const oid of orgIds) if (oid !== gid) teams.add(oid);
      for (const w of allWorkers) if (w.orgId != null && orgIds.has(w.orgId)) wkrs.add(w.id);
    }
    for (const gid of removed) {
      const orgIds = descendantOrgIds(gid);
      for (const oid of orgIds) if (oid !== gid) teams.delete(oid);
      for (const w of allWorkers) if (w.orgId != null && orgIds.has(w.orgId)) wkrs.delete(w.id);
    }
    setSelectedGroupOrgIds(next);
    setSelectedTeamOrgIds([...teams]);
    setSelectedWorkerIds([...wkrs]);
  }, [selectedGroupOrgIds, selectedTeamOrgIds, selectedWorkerIds, descendantOrgIds, allWorkers]);
  const handleTeamSelectionChange = useCallback((next: number[]) => {
    const prev = selectedTeamOrgIds;
    const added = next.filter((x) => !prev.includes(x));
    const removed = prev.filter((x) => !next.includes(x));
    const wkrs = new Set(selectedWorkerIds);
    for (const tid of added) {
      const orgIds = descendantOrgIds(tid);
      for (const w of allWorkers) if (w.orgId != null && orgIds.has(w.orgId)) wkrs.add(w.id);
    }
    for (const tid of removed) {
      const orgIds = descendantOrgIds(tid);
      for (const w of allWorkers) if (w.orgId != null && orgIds.has(w.orgId)) wkrs.delete(w.id);
    }
    setSelectedTeamOrgIds(next);
    setSelectedWorkerIds([...wkrs]);
  }, [selectedTeamOrgIds, selectedWorkerIds, descendantOrgIds, allWorkers]);

  // scope+대상 기준 담당자 ID 집합 (null = 전체) — Analytics 와 동일
  const visibleWorkerIds = useMemo<Set<number> | null>(() => {
    if (scope === 'all') return null;
    if (scope === 'personal') {
      if (selectedWorkerIds.length > 0) return new Set<number>(selectedWorkerIds);
      return new Set<number>(currentUser?.id ? [currentUser.id] : []);
    }
    if (scope === 'team') {
      const teamIds = selectedTeamOrgIds.length > 0 ? selectedTeamOrgIds : (currentUser?.orgId ? [currentUser.orgId] : []);
      if (teamIds.length === 0) return new Set<number>();
      const orgSet = new Set<number>();
      for (const tid of teamIds) for (const x of descendantOrgIds(tid)) orgSet.add(x);
      const ids = new Set<number>();
      for (const w of allWorkers) if (w.orgId != null && orgSet.has(w.orgId)) ids.add(w.id);
      return ids;
    }
    if (scope === 'group') {
      const groupIds = selectedGroupOrgIds.length > 0 ? selectedGroupOrgIds : (groupRootOrgId ? [groupRootOrgId] : []);
      if (groupIds.length === 0) return new Set<number>();
      const orgSet = new Set<number>();
      for (const gid of groupIds) for (const x of descendantOrgIds(gid)) orgSet.add(x);
      const ids = new Set<number>();
      for (const w of allWorkers) if (w.orgId != null && orgSet.has(w.orgId)) ids.add(w.id);
      return ids;
    }
    return new Set<number>(currentUser ? [currentUser.id] : []);
  }, [scope, selectedGroupOrgIds, selectedTeamOrgIds, selectedWorkerIds,
      currentUser, allWorkers, descendantOrgIds, groupRootOrgId]);

  const tasks = useMemo(() => {
    if (!visibleWorkerIds) return allTasks;
    return allTasks.filter(t =>
      (t.assignments || []).some(a => visibleWorkerIds.has(a.workerId))
    );
  }, [allTasks, visibleWorkerIds]);

  const workers = useMemo(() => {
    if (!visibleWorkerIds) return allWorkers;
    return allWorkers.filter(w => visibleWorkerIds.has(w.id));
  }, [allWorkers, visibleWorkerIds]);

  // [perf v0.9.6_86] useDeferredValue + computing flag (placeholder flash 회피)
  const deferredTasks = useDeferredValue(tasks);
  const isComputing = tasks.length > 0 && tasks !== deferredTasks;

  const data = useMemo(() => {
    // 마일스톤은 리포트 집계에서 제외
    // 마일스톤·구분선은 리포트 집계 대상에서 제외
    const effTasks = deferredTasks.filter((t) => !t.milestone && !t.isDivider);
    const childCount = new Map<number, number>();
    for (const t of effTasks) {
      if (t.parentId != null) childCount.set(t.parentId, (childCount.get(t.parentId) || 0) + 1);
    }
    const leaf = effTasks.filter((t) => !childCount.get(t.id));

    const periods = generateFixedPeriods(period);
    const stats: Record<string, PeriodStats> = {};
    for (const p of periods) {
      stats[p] = { started: 0, completed: 0, active: 0, hours: 0, progressSum: 0, count: 0, workerIds: new Set() };
    }

    if (leaf.length === 0) {
      return { leaf, periods, stats, maxVal: 1, maxHours: 1 };
    }

    for (const t of leaf) {
      const ts = parseDate(t.start);
      const te = parseDate(t.end);
      if (!ts || !te) continue;
      const startKey = getPeriodKey(ts, period);
      const endKey = getPeriodKey(te, period);
      // 개인/팀/그룹 필터 시 — 공동담당자 중 범위 밖 인원의 시간은 제외 (50h × 범위 내 인원 임계값에 맞도록)
      const assigns = (t.assignments || []).filter((a) => !visibleWorkerIds || visibleWorkerIds.has(a.workerId));
      const hoursPerDay = assigns.reduce((s, a) => s + (Number(a.hours) || 0), 0);
      const segments = periodsInRange(ts, te, period);
      // v0.9.6_75: 작업당 1버킷 (분석 unique 카운트와 일치) — 우선순위 완료 > 작업중 > 시작
      //   - 종료 주차 & status=completed → 완료
      //   - 시작 주차 & status=not-started → 시작
      //   - 그 외 overlap 주차 → 작업중
      for (const { key: k, days } of segments) {
        if (!stats[k]) continue;
        stats[k].hours += hoursPerDay * days;
        stats[k].progressSum += t.progress || 0;
        stats[k].count++;
        for (const a of assigns) stats[k].workerIds.add(a.workerId);
        if (k === endKey && t.status === 'completed') {
          stats[k].completed++;
        } else if (k === startKey && t.status === 'not-started') {
          stats[k].started++;
        } else {
          stats[k].active++;
        }
      }
    }
    const maxVal = Math.max(1, ...periods.map((p) => Math.max(stats[p].started, stats[p].completed, stats[p].active)));
    const maxHours = Math.max(1, ...periods.map((p) => stats[p].hours));
    return { leaf, periods, stats, maxVal, maxHours };
  }, [deferredTasks, period, visibleWorkerIds]);

  const workerStats = useMemo(() => {
    // 역인덱스: workerId → Task[] 1회 O(n)로 선계산
    const byWorker = new Map<number, Task[]>();
    for (const t of data.leaf) {
      for (const a of (t.assignments || [])) {
        let arr = byWorker.get(a.workerId);
        if (!arr) { arr = []; byWorker.set(a.workerId, arr); }
        arr.push(t);
      }
    }
    return workers.map((w) => {
      const myTasks = byWorker.get(w.id) || [];
      const done = myTasks.filter((t) => t.status === 'completed').length;
      const inprog = myTasks.filter((t) => t.status === 'in-progress').length;
      let totalH = 0, sumP = 0;
      // 주별 투입시간 집계 (초과근무 계산용)
      const weeklyH = new Map<string, number>();
      for (const t of myTasks) {
        const a = (t.assignments || []).find((x) => x.workerId === w.id);
        const hpd = a?.hours || 0;
        const days = weekdaysBetween(t.start, t.end);
        totalH += days * hpd;
        sumP += t.progress || 0;
        // 주별 분배
        const ts = parseDate(t.start);
        const te = parseDate(t.end);
        if (ts && te) {
          const segs = periodsInRange(ts, te, 'week');
          for (const { key, days: d } of segs) {
            weeklyH.set(key, (weeklyH.get(key) || 0) + hpd * d);
          }
        }
      }
      // 초과근무: 주당 50h 초과분 합산
      let overtimeH = 0;
      for (const h of weeklyH.values()) {
        if (h > 50) overtimeH += h - 50;
      }
      const avg = myTasks.length ? Math.round(sumP / myTasks.length) : 0;
      return { w, count: myTasks.length, done, inprog, totalH, overtimeH: Math.round(overtimeH), avg };
    });
  }, [workers, data.leaf, tasks]);


  if (loading || isComputing) return <div className="page"><div className="empty">로딩 중...</div></div>;
  const isEmpty = data.leaf.length === 0;

  const { periods, stats, maxVal, maxHours } = data;

  // 초과근무 기준: 주 50h/인, 기간별 주 수에 비례
  const OT_PER_WEEK = 50;
  const WEEKS_PER: Record<Period, number> = { week: 1, month: 4.33, quarter: 13, year: 52 };
  const otPerPerson = Math.round(OT_PER_WEEK * WEEKS_PER[period]);
  /**
   * [v0.9.7_14] 초과근무 기준 — 조직(그룹/팀/개인) 선택 시 그 조직 전체 인원 기준.
   * - 전체(all): 실제 투입된 인원수 (stats[p].workerIds.size) — 기존 동작
   * - 그룹/팀/개인 선택: visibleWorkerIds.size (선택 범위 전체 멤버 수) — 업무 투입 여부 무관
   *   사유: 조직 정상 capacity 는 멤버 수 × 50h, 일부만 일했어도 capacity 는 동일.
   */
  const otThresholdFor = (p: string) => {
    const orgScopeSize = visibleWorkerIds?.size;
    const headcount = orgScopeSize && orgScopeSize > 0
      ? orgScopeSize
      : (stats[p]?.workerIds.size || 1);
    return otPerPerson * headcount;
  };

  // Y축 틱 생성 헬퍼
  const yTicks = (max: number, suffix = '') => {
    const ticks = [4, 3, 2, 1, 0];
    return (
      <div className="y-axis" style={{ height: 120 }}>
        {ticks.map((i) => (
          <div key={i} className="y-tick">{fmtN(Math.round(max * i / 4))}{suffix}</div>
        ))}
      </div>
    );
  };

  // 기간 라벨 헬퍼
  const pLabel = (p: string) =>
    period === 'week' ? (() => { const [s, e] = weekRangeLabel(p); return <>{s}<br/>~{e}</>; })() : p;
  const pLabelText = (p: string) =>
    period === 'week' ? (() => { const [s, e] = weekRangeLabel(p); return `${s}~${e}`; })() : p;

  return (
    <div className="page reports-page">
      {/* [v0.9.7_3] 분석 페이지와 동일한 inline 툴바 — .toolbar 클래스의 button override 제거하여 scope-btn 색상 통일 */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 11, color: '#555' }}>
          <span>조회 기간:</span>
          <input type="date" value={taskStartFrom} onChange={(e) => setTaskStartFrom(e.target.value)}
            style={{ fontSize: 11, padding: '2px 4px', border: '1px solid #ccc', borderRadius: 3, width: 120 }} />
          <span>~</span>
          <input type="date" value={taskStartTo} onChange={(e) => setTaskStartTo(e.target.value)}
            style={{ fontSize: 11, padding: '2px 4px', border: '1px solid #ccc', borderRadius: 3, width: 120 }} />
        </div>
        <div className="scope-group" role="group" aria-label="분석 범위">
          {(['all','group','team','personal'] as Scope[]).filter((v) => allowedScopes.includes(v)).map((v) => (
            <button
              key={v}
              className={`scope-btn${scope===v?' active':''}`}
              onClick={() => setScope(v)}
              type="button"
            >
              {v==='all'?'전체':v==='group'?'그룹':v==='team'?'팀':'개인'}
            </button>
          ))}
        </div>
        {scope === 'group' && (
          <MultiPicker
            width={200}
            placeholder="그룹 선택"
            showClear={false}
            options={groupOrgsForRole.map((g) => ({ value: g.id, label: g.name }))}
            selected={selectedGroupOrgIds}
            onChange={handleGroupSelectionChange}
          />
        )}
        {scope === 'team' && (
          <MultiPicker
            width={240}
            placeholder="팀 선택"
            showClear={false}
            options={teamOrgsForRole.map((t) => {
              const parent = orgs.find((o) => o.id === t.parentId);
              return { value: t.id, label: t.name, sub: parent?.name };
            })}
            selected={selectedTeamOrgIds}
            onChange={handleTeamSelectionChange}
          />
        )}
        {scope === 'personal' && (
          <MultiPicker
            width={260}
            placeholder="사용자 선택"
            showClear={false}
            unit="명"
            options={[...filteredWorkersForRole]
              .sort((a, b) => a.name.localeCompare(b.name, 'ko'))
              .map((w) => {
                const org = orgs.find((o) => o.id === w.orgId);
                const sub = [w.position, org?.name].filter(Boolean).join(' · ');
                return { value: w.id, label: w.name, sub };
              })}
            selected={selectedWorkerIds}
            onChange={setSelectedWorkerIds}
          />
        )}
        <div style={{ flex: 1 }} />
        <label style={{ fontSize: 12, fontWeight: 600 }}>분석 단위:</label>
        <select value={period} onChange={(e) => setPeriod(e.target.value as Period)}>
          <option value="week">주별</option>
          <option value="month">월별</option>
          <option value="quarter">분기별</option>
          <option value="year">년별</option>
        </select>
        <button
          className="btn-refresh"
          onClick={manualRefresh}
          disabled={refreshing}
          title="새로고침"
        ><RefreshCw size={13} className={refreshing ? 'spin' : ''} /></button>
      </div>

      {isEmpty ? (
        <div className="empty"><h3>분석할 작업이 없습니다</h3></div>
      ) : (<>
      {/* Card 1: Task counts by period */}
      <div className="report-card">
        <h3><CalendarDays size={14} style={{ verticalAlign: -2 }} /> {PERIOD_LABEL[period]} 작업 현황<HelpHint title={`${PERIOD_LABEL[period]} 작업 현황 산출 방식`}><p>선택 분석 단위(주/월/분기/년)별로 세부업무를 집계합니다. <strong>작업당 1버킷</strong>(중복 없음, 우선순위 완료 &gt; 작업중 &gt; 시작):</p><ul><li><strong>완료</strong>: 종료일이 해당 기간에 있고 status=완료</li><li><strong>작업중</strong>: 해당 기간 overlap 이며 위 완료 조건 미해당</li><li><strong>시작</strong>: 시작일이 해당 기간에 있고 status=시작전</li></ul><p className="hh-note">막대 위 숫자 = 해당 기간 overlap 작업 총수 (분석 페이지 "이번 주/달 업무" 카운트와 일치).</p></HelpHint></h3>
        <div className="chart-area">
          {yTicks(maxVal)}
          <div className="bar-chart" style={{ display: 'flex', flex: 1 }}>
            {periods.map((p) => {
              const s = stats[p];
              const H = 110;
              const activeH = (s.active / maxVal) * H;
              const startedH = (s.started / maxVal) * H;
              const completedH = (s.completed / maxVal) * H;
              return (
                <div className="bar-group" key={p} style={{ flex: 1 }}>
                  <div className="bar-stack" style={{ height: 120, justifyContent: 'flex-end', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                    <div className="bar-value" title={`총 ${fmtN(s.active + s.started + s.completed)}건 = 시작 ${fmtN(s.started)} + 작업중 ${fmtN(s.active)} + 완료 ${fmtN(s.completed)} (작업당 1버킷, 중복 없음)`}>{fmtN(s.active + s.started + s.completed)}</div>
                    <div className="bar" style={{ background: '#3498db', height: activeH, width: '100%', maxWidth: 50 }} title={`활성: ${fmtN(s.active)}`} />
                    <div className="bar" style={{ background: '#f39c12', height: startedH, width: '100%', maxWidth: 50 }} title={`시작: ${fmtN(s.started)}`} />
                    <div className="bar" style={{ background: '#27ae60', height: completedH, width: '100%', maxWidth: 50, borderRadius: '0 0 0 0' }} title={`완료: ${fmtN(s.completed)}`} />
                  </div>
                  <div className="bar-label bar-label-fixed">{pLabel(p)}</div>
                </div>
              );
            })}
          </div>
        </div>
        <div className="legend">
          <div className="legend-item"><div className="legend-color" style={{ background: '#3498db' }} />작업중</div>
          <div className="legend-item"><div className="legend-color" style={{ background: '#f39c12' }} />시작</div>
          <div className="legend-item"><div className="legend-color" style={{ background: '#27ae60' }} />완료</div>
        </div>
      </div>

      {/* Card 2: Person-hours */}
      <div className="report-card">
        <h3><Clock size={14} style={{ verticalAlign: -2 }} /> {PERIOD_LABEL[period]} 투입 공수 (Person-hours)<HelpHint title={`${PERIOD_LABEL[period]} 투입 공수 산출 방식`}><p>세부업무의 할당 시간(assignments.hours)을 기간별로 분배 합산합니다.</p><p>공식: <code>Σ(일 공수 × 해당 기간 일수)</code></p><ul><li>작업의 일 공수 = 모든 담당자의 시간 합 (h/일)</li><li>기간 일수 = 작업 기간이 해당 집계 기간과 겹치는 일수</li></ul><p><strong>초과근무 기준</strong>: 주당 50h × 기간 주수 × 투입 인원수</p><ul><li>주: 50h, 월: 216.5h(50×4.33), 분기: 650h, 년: 2,600h (1인 기준)</li><li>임계값 이상이면 빨간 막대(초과분)로 표시</li></ul><p className="hh-note">※ 이 초과근무는 <strong>팀 전체 평균</strong> 기준이므로, 사용자별 업무 내역의 <strong>개인별 주 50h 초과</strong> 기준과 다를 수 있습니다.</p></HelpHint></h3>
        <div className="chart-area">
          {yTicks(maxHours, 'h')}
          <div className="bar-chart" style={{ display: 'flex', flex: 1 }}>
            {periods.map((p) => {
              const s = stats[p];
              const ot = otThresholdFor(p);
              const normal = Math.min(s.hours, ot);
              const overtime = Math.max(0, s.hours - ot);
              const H = 110;
              const normalH = (normal / maxHours) * H;
              const otH = (overtime / maxHours) * H;
              return (
                <div className="bar-group" key={p} style={{ flex: 1 }}>
                  <div className="bar-stack" style={{ height: 120, justifyContent: 'flex-end', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                    <div className="bar-value">{fmtN(Math.round(s.hours))}h</div>
                    {overtime > 0 && (
                      <div
                        className="bar"
                        style={{ background: 'linear-gradient(180deg, #c0392b, #e74c3c)', height: otH, borderRadius: '3px 3px 0 0', width: '100%', maxWidth: 50 }}
                        title={`초과: ${Math.round(overtime)}h`}
                      />
                    )}
                    <div
                      className="bar"
                      style={{
                        background: 'linear-gradient(180deg, #8e44ad, #6c3483)',
                        height: normalH,
                        borderRadius: overtime > 0 ? '0' : '3px 3px 0 0',
                        width: '100%', maxWidth: 50,
                      }}
                      title={`정상: ${Math.round(normal)}h`}
                    />
                  </div>
                  <div className="bar-label bar-label-fixed">{pLabel(p)}</div>
                </div>
              );
            })}
          </div>
        </div>
        <div className="legend">
          <div className="legend-item"><div className="legend-color" style={{ background: '#6c3483' }} />정상 투입</div>
          <div className="legend-item"><div className="legend-color" style={{ background: '#e74c3c' }} />초과근무 (주 50h/인 초과)</div>
        </div>
      </div>

      {/* Card 3: Detail table */}
      <div className="report-card">
        <h3><ClipboardList size={14} style={{ verticalAlign: -2 }} /> {PERIOD_LABEL[period]} 상세 분석<HelpHint title={`${PERIOD_LABEL[period]} 상세 분석 산출 방식`}><p>분석 단위별 통계 테이블입니다.</p><ul><li><strong>시작/완료/진행</strong>: 위 "작업 현황" 그래프와 동일한 집계</li><li><strong>투입인원</strong>: 해당 기간에 활성 상태인 작업의 고유 담당자 수</li><li><strong>총 투입(h)</strong>: 해당 기간 세부업무 공수 합계</li><li><strong>초과근무(h)</strong>: max(0, 총투입 - 50h × 기간주수 × 투입인원)</li><li><strong>평균 진행률</strong>: 해당 기간 활성 세부업무의 진행률 평균</li></ul><p className="hh-note">초과근무는 팀 전체 평균 기준이므로, 특정 개인의 과부하는 감지하지 못합니다.</p></HelpHint></h3>
        {/* [v0.9.7_9] 단일 8컬럼 테이블 → 좌우 1/2 폭 2개 테이블 분할 (세로 공간 절반) */}
        {(() => {
          const mid = Math.ceil(periods.length / 2);
          const halves = [periods.slice(0, mid), periods.slice(mid)];
          const renderTable = (rows: string[], keyPrefix: string) => (
            <table className="data-table period-half-table" style={{ boxShadow: 'none' }}>
              <thead>
                <tr>
                  <th style={{ whiteSpace: 'nowrap' }}>기간</th>
                  <th style={{ textAlign: 'right' }}>활성</th>
                  <th style={{ textAlign: 'right' }}>시작</th>
                  <th style={{ textAlign: 'right' }}>완료</th>
                  <th style={{ textAlign: 'right' }}>인원</th>
                  <th style={{ textAlign: 'right' }}>총h</th>
                  <th style={{ textAlign: 'right' }}>초과h</th>
                  <th style={{ textAlign: 'right' }}>평균 진행률</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((p) => {
                  const s = stats[p];
                  const avgP = s.count ? Math.round(s.progressSum / s.count) : 0;
                  const overtime = Math.max(0, s.hours - otThresholdFor(p));
                  return (
                    <tr key={keyPrefix + p}>
                      <td style={{ whiteSpace: 'nowrap' }}><strong>{pLabelText(p)}</strong></td>
                      <td style={{ textAlign: 'right' }}>{fmtN(s.active)}</td>
                      <td style={{ textAlign: 'right' }}>{fmtN(s.started)}</td>
                      <td style={{ textAlign: 'right' }}>{fmtN(s.completed)}</td>
                      <td style={{ textAlign: 'right' }}>{fmtN(s.workerIds.size)}</td>
                      <td style={{ textAlign: 'right' }}>{fmtN(Math.round(s.hours))}h</td>
                      <td style={{ textAlign: 'right', color: overtime > 0 ? '#e74c3c' : '#95a5a6', fontWeight: overtime > 0 ? 600 : 400 }}>
                        {overtime > 0 ? `+${fmtN(Math.round(overtime))}h` : '-'}
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, justifyContent: 'flex-end' }}>
                          <div className="progress-bar" style={{ width: 60 }}>
                            <div className="progress-fill" style={{ width: `${avgP}%`, ['--p' as never]: avgP }} />
                          </div>
                          <span style={{ display: 'inline-block', minWidth: 34, textAlign: 'right' }}>{avgP}%</span>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          );
          return (
            <div className="period-detail-split">
              {renderTable(halves[0], 'L')}
              {renderTable(halves[1], 'R')}
            </div>
          );
        })()}
      </div>

      {/* Card 4: Per-person summary */}
      <div className="report-card">
        <h3><UserCircle size={14} style={{ verticalAlign: -2 }} /> 사용자별 업무 수행 내역<HelpHint title="사용자별 업무 수행 내역 산출 방식"><p>조회 기간 내 각 사용자의 개인별 통계입니다.</p><ul><li><strong>담당 작업</strong>: 해당 사용자가 배정된 세부업무 건수</li><li><strong>완료/진행중</strong>: 담당 작업 중 해당 상태 건수</li><li><strong>총 공수</strong>: Σ(일 할당 시간 × 작업 일수)</li><li><strong>초과근무(h)</strong>: <strong>개인별 주당 50h 초과분</strong> 합산
<ul><li>각 작업의 공수를 주 단위로 분배 누적</li><li>주별 누적 공수가 50h를 넘으면 초과분만 합계</li></ul></li><li><strong>평균 진행률</strong>: 담당 작업 진행률의 단순 평균</li></ul><p className="hh-note">※ <strong>개인별 주 50h 기준</strong>이므로, 월별 상세의 <strong>팀 전체 평균</strong> 기준과 숫자가 다를 수 있습니다. 실제 노무 규제와 가까운 지표입니다.</p></HelpHint></h3>
        {/* [v0.9.7_10] 사용자별 — 좌우 1/2 폭 테이블 2개 분할 */}
        {(() => {
          const mid = Math.ceil(workerStats.length / 2);
          const halves = [workerStats.slice(0, mid), workerStats.slice(mid)];
          const renderTable = (rows: typeof workerStats, keyPrefix: string) => (
            <table className="data-table period-half-table" style={{ boxShadow: 'none' }}>
              <thead>
                <tr>
                  <th>이름</th>
                  <th>역할</th>
                  <th style={{ textAlign: 'right' }}>작업</th>
                  <th style={{ textAlign: 'right' }}>완료</th>
                  <th style={{ textAlign: 'right' }}>진행</th>
                  <th style={{ textAlign: 'right' }}>총h</th>
                  <th style={{ textAlign: 'right' }}>초과h</th>
                  <th style={{ textAlign: 'right' }}>평균 진행률</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ w, count, done, inprog, totalH, overtimeH, avg }) => (
                  <tr key={keyPrefix + w.id}>
                    <td><strong>{w.name}</strong></td>
                    <td>{w.role || '-'}</td>
                    <td style={{ textAlign: 'right' }}>{fmtN(count)}</td>
                    <td style={{ textAlign: 'right' }}>{fmtN(done)}</td>
                    <td style={{ textAlign: 'right' }}>{fmtN(inprog)}</td>
                    <td style={{ textAlign: 'right' }}>{fmtN(Math.round(totalH))}h</td>
                    <td style={{ textAlign: 'right', color: overtimeH > 0 ? '#e74c3c' : '#95a5a6', fontWeight: overtimeH > 0 ? 600 : 400 }}>
                      {overtimeH > 0 ? `+${fmtN(overtimeH)}h` : '-'}
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, justifyContent: 'flex-end' }}>
                        <div className="progress-bar" style={{ width: 60 }}>
                          <div className="progress-fill" style={{ width: `${avg}%`, ['--p' as never]: avg }} />
                        </div>
                        <span style={{ display: 'inline-block', minWidth: 34, textAlign: 'right' }}>{avg}%</span>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          );
          return (
            <div className="period-detail-split">
              {renderTable(halves[0], 'L')}
              {renderTable(halves[1], 'R')}
            </div>
          );
        })()}
      </div>
      </>)}
    </div>
  );
}
