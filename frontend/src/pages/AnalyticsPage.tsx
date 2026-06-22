import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { tasksApi, workersApi, analyticsApi, orgsApi, analyticsDashboardApi, type AnalyticsDashboard } from '../api/client';
import { useAuthStore } from '../stores/auth';
import type { Task, Worker, AnalyticsSummary, Org } from '../api/types';
import { weekdaysBetween } from '../utils/workdays';
import { useNavigate } from 'react-router-dom';

type Scope = 'all' | 'group' | 'team' | 'personal';
import { fmtN } from '../utils/fmt';
import { withTasksSWR, withAuxSWR } from '../utils/tasksCache';
import LazyMount from '../components/LazyMount';
import HelpHint from '../components/HelpHint';
import MultiPicker from '../components/MultiPicker';
import { RefreshCw, TrendingUp, AlertTriangle, BarChart3, ClipboardList, CheckCircle2, Circle, PauseCircle, MinusCircle, ArrowUpCircle, ArrowRightCircle, ArrowDownCircle } from 'lucide-react';

const DAY_MS = 86400000;

function parseDate(s?: string | null): Date | null {
  if (!s) return null;
  const d = new Date(s + 'T00:00:00');
  return isNaN(d.getTime()) ? null : d;
}
// (v0.9.5_13) 통계/분석 전반에서 주말 제외 — 공용 weekdaysBetween 사용
function isOverdue(t: Task, todayMs: number): boolean {
  if (!t.end || t.status === 'completed') return false;
  const e = parseDate(t.end);
  return !!e && e.getTime() < todayMs;
}
function escapeName(s: string): string { return s; }

export default function AnalyticsPage() {
  const currentUser = useAuthStore((s) => s.user);
  const navigate = useNavigate();
  const goToTask = useCallback((taskId: number) => navigate(`/tasks?id=${taskId}`), [navigate]);
  const [allTasks, setAllTasks] = useState<Task[]>([]);
  const [allWorkers, setAllWorkers] = useState<Worker[]>([]);
  const [orgs, setOrgs] = useState<Org[]>([]);
  // 상단 대시보드와 동일한 전역 요약 (기간 필터 무관) — 전체/진행률/지연 카드의 일관성 확보
  const [summary, setSummary] = useState<AnalyticsSummary | null>(null);
  // [perf v0.9.6_91] Option E: 서버 집계 대시보드 (KPI / 마감 list 빠른 표시)
  const [dashboard, setDashboard] = useState<AnalyticsDashboard | null>(null);
  const [loading, setLoading] = useState(true);
  // localStorage 영속화 — 페이지 재진입/로그아웃 후에도 유지
  const LS_PREFIX = 'pmtool.analytics.';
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
  // 복수 선택 (체크박스) — 기존 단일값 키 마이그레이션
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
  // 진입 시 역할 기반 기본 scope 결정 (1회만) — 단, localStorage 에 값이 있으면 그것을 우선
  const initialScopeApplied = useRef<boolean>(false);
  useEffect(() => { lsSet('scope', scope); }, [scope]);
  useEffect(() => { lsSet('groupOrgIds', selectedGroupOrgIds); }, [selectedGroupOrgIds]);
  useEffect(() => { lsSet('teamOrgIds', selectedTeamOrgIds); }, [selectedTeamOrgIds]);
  useEffect(() => { lsSet('workerIds', selectedWorkerIds); }, [selectedWorkerIds]);

  // 기간 필터 (작업차트와 동일 기준: 3개월 전 ~ , 미완료 포함)
  const defaultStartFrom = useMemo(() => {
    const d = new Date(); d.setMonth(d.getMonth() - 3);
    return d.toISOString().slice(0, 10);
  }, []);
  const [taskStartFrom, setTaskStartFrom] = useState(defaultStartFrom);
  const [taskStartTo, setTaskStartTo] = useState('');

  // 이번 주/달 카드 네비게이션 (0 = 이번, -1 = 지난, +1 = 다음)
  const [weekOffset, setWeekOffset] = useState(0);
  const [monthOffset, setMonthOffset] = useState(0);

  const loadData = useCallback(async () => {
    const taskFilter: Record<string, unknown> = {
      limit: 5000,
      include_ancestors: true,
      include_incomplete: true,
    };
    if (taskStartFrom) taskFilter.start_from = taskStartFrom;
    if (taskStartTo) taskFilter.start_to = taskStartTo;
    // [perf v0.9.6_90] aux 데이터(workers/summary/orgs) 도 SWR 캐싱 → 두 번째 로딩 깜빡임 제거
    const auxFetch = Promise.all([
      withAuxSWR({
        key: 'workers',
        fetchFn: () => workersApi.list(),
        onData: (data) => setAllWorkers(data as Worker[]),
      }),
      withAuxSWR({
        key: 'analytics:summary',
        fetchFn: () => analyticsApi.summary(),
        onData: (data) => setSummary(data as any),
      }),
      withAuxSWR({
        key: 'orgs',
        fetchFn: () => orgsApi.list(),
        onData: (data) => setOrgs(data as Org[]),
      }),
    ]);
    await withTasksSWR({
      filter: taskFilter,
      userId: currentUser?.id,
      fetchFn: () => tasksApi.listAll({ ...(taskFilter as any), slim: true }),
      // cache hit 또는 fresh 모두 setLoading(false) → 로딩 화면 즉시 사라짐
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

  // 사용자의 "그룹 레벨 조상" 탐색 — 최상위(인텔리빅스) 바로 아래 레벨
  const groupRootOrgId = useMemo(() => {
    if (!currentUser?.orgId || orgs.length === 0) return null;
    const byId = new Map(orgs.map((o) => [o.id, o] as const));
    let cur = byId.get(currentUser.orgId);
    // parentId === null or parentId points to top-level (intellivix)
    while (cur && cur.parentId != null) {
      const parent = byId.get(cur.parentId);
      if (!parent || parent.parentId == null) break; // parent is top-level → cur is group-level
      cur = parent;
    }
    return cur?.id ?? null;
  }, [currentUser, orgs]);

  // 역할 기반 초기 scope + 초기 선택 (1회) — 캘린더와 동일 정책. 비관리자는 strict reset
  useEffect(() => {
    if (initialScopeApplied.current) return;
    if (!currentUser) return;
    // 비관리자: orgs / workers 로드 대기 (cascade 계산 필요)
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

  // 조직 계층 구분: 최상위(인텔리빅스) / 그룹(depth 1) / 팀(depth 2+)
  const topOrgId = useMemo(() => {
    const root = orgs.find((o) => o.parentId == null);
    return root?.id ?? null;
  }, [orgs]);
  const groupOrgs = useMemo(() => {
    if (topOrgId == null) return [] as Org[];
    return orgs.filter((o) => o.parentId === topOrgId).sort((a, b) => a.name.localeCompare(b.name, 'ko'));
  }, [orgs, topOrgId]);
  // 특정 그룹의 하위 팀들 (선택된 그룹에 따라 팀 목록 변동). 그룹 미선택 시 모든 팀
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

  // 선택된 scope+대상 기준 담당자 ID 집합 (null = 전체)
  const scopeWorkerIds = useMemo<Set<number> | null>(() => {
    if (scope === 'all') {
      // 사용자가 명시적으로 "전체"를 선택한 경우 — 역할 무관, 전 범위 노출 (상단 summary 와 일관)
      return null;
    }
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
      effectiveRole, currentUser, allWorkers, descendantOrgIds, groupRootOrgId]);

  // [perf v0.9.6_91] Option E — dashboard fetch (scope/offset 변경 시 재호출)
  // SWR 캐싱으로 첫 진입 즉시 표시, 변경 시에만 갱신.
  useEffect(() => {
    const workerIds = scopeWorkerIds ? Array.from(scopeWorkerIds) : undefined;
    let cancel = false;
    const cacheKey = `dashboard:${JSON.stringify({ workerIds: workerIds?.sort(), weekOffset, monthOffset })}`;
    withAuxSWR<AnalyticsDashboard>({
      key: cacheKey,
      fetchFn: () => analyticsDashboardApi.get({ workerIds, weekOffset, monthOffset, listLimit: 50 }),
      onData: (d) => { if (!cancel) setDashboard(d); },
    }).catch(() => { /* ignore */ });
    return () => { cancel = true; };
  }, [scopeWorkerIds, weekOffset, monthOffset]);

  // 차트 기준: scope picker 자동 채움 제거. localStorage 영속분만 살리고, 사용자가 직접 선택/해제.
  // (이전: 빈 selection 으로 만들면 즉시 본인 조직/계정으로 재채워져 "전체 해제" 가 불가능)

  // 분석 대상 tasks (scope 로 담당자 필터)
  const tasks = useMemo(() => {
    if (!scopeWorkerIds) return allTasks; // 전체
    return allTasks.filter(t =>
      (t.assignments || []).some(a => scopeWorkerIds.has(a.workerId))
    );
  }, [allTasks, scopeWorkerIds]);

  // [perf v0.9.6_86] useDeferredValue + computing flag
  // tasks 가 업데이트되면 deferredTasks 가 lag → 그 동안 loading 화면 유지 (placeholder flash 회피)
  // 결과: loading 화면 → 다음 프레임에서 실제 stats 한 번에 표시 (깔끔한 전환)
  const deferredTasks = useDeferredValue(tasks);
  const isComputing = tasks.length > 0 && tasks !== deferredTasks;

  const data = useMemo(() => {
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const todayMs = today.getTime();
    const in7 = todayMs + 7 * DAY_MS;
    const in30 = todayMs + 30 * DAY_MS;

    // [perf v0.9.6_85] deferred tasks 사용 (cache hit 시 첫 paint 빠르게)
    // 마일스톤·구분선은 통계/분석에서 제외
    const effTasks = deferredTasks.filter((t) => !t.milestone && !t.isDivider);

    // 리프 작업
    const childIds = new Set<number>();
    const childMap = new Map<number, number>();
    for (const t of effTasks) {
      if (t.parentId != null) {
        childMap.set(t.parentId, (childMap.get(t.parentId) || 0) + 1);
      }
    }
    const hasChildren = (id: number) => (childMap.get(id) || 0) > 0;
    const leaf = effTasks.filter((t) => !hasChildren(t.id));
    const rootsAll = effTasks.filter((t) => t.parentId == null);
    void childIds;

    const totalRoot = rootsAll.length;
    const totalLeaf = leaf.length;
    const total = leaf.length;
    const byStatus = { 'not-started': 0, 'in-progress': 0, completed: 0, 'on-hold': 0 } as Record<string, number>;
    const byPriority = { high: 0, medium: 0, low: 0 } as Record<string, number>;
    for (const t of leaf) {
      byStatus[t.status] = (byStatus[t.status] || 0) + 1;
      byPriority[t.priority] = (byPriority[t.priority] || 0) + 1;
    }

    let totalDays = 0, weightedProg = 0;
    for (const t of leaf) {
      const d = weekdaysBetween(t.start, t.end);
      totalDays += d;
      weightedProg += d * (t.progress || 0);
    }
    const overallProgress = totalDays ? Math.round(weightedProg / totalDays) : 0;

    const overdueList = leaf.filter((t) => isOverdue(t, todayMs));
    const overdueCount = overdueList.length;
    // 백엔드 정의(AnalyticsService.summary)와 동일하게 맞춤:
    //   root 종료일 < 오늘 AND 하위 leaf 중 미완료(status<>'completed')가 하나 이상 존재
    //   (leaf 가 없는 단일 root 는 root 자신의 status 로 판정)
    const _byId = new Map<number, Task>();
    effTasks.forEach((t) => _byId.set(t.id, t));
    const _rootIdOf = (t: Task): number | null => {
      let cur: Task | undefined = t;
      while (cur && cur.parentId != null) {
        const p = _byId.get(cur.parentId);
        if (!p) break;
        cur = p;
      }
      return cur ? cur.id : null;
    };
    const _leavesByRoot = new Map<number, Task[]>();
    for (const l of leaf) {
      const rid = _rootIdOf(l);
      if (rid == null) continue;
      const arr = _leavesByRoot.get(rid);
      if (arr) arr.push(l); else _leavesByRoot.set(rid, [l]);
    }
    const overdueRoot = rootsAll.filter((r) => {
      const e = parseDate(r.end);
      if (!e || e.getTime() >= todayMs) return false;
      const ls = _leavesByRoot.get(r.id) || [];
      if (ls.length === 0) return r.status !== 'completed';
      return ls.some((l) => l.status !== 'completed');
    }).length;
    const overdueLeaf = overdueList.length;

    // 이번 주/달 범위 (KPI 카드 = 종료일 in 범위, 리스트 카드 = 수행기간 overlap)
    // KPI 카드는 항상 "이번" 기준 / 리스트 카드는 weekOffset, monthOffset 으로 네비게이션 가능
    const wkStartKpi = new Date(today); wkStartKpi.setDate(today.getDate() - today.getDay()); // 이번 주 일요일
    const wkEndKpi = new Date(wkStartKpi); wkEndKpi.setDate(wkStartKpi.getDate() + 6); wkEndKpi.setHours(23, 59, 59, 999);
    const wkStartMs = wkStartKpi.getTime(); const wkEndMs = wkEndKpi.getTime();
    const mStartKpi = new Date(today.getFullYear(), today.getMonth(), 1);
    const mEndKpi = new Date(today.getFullYear(), today.getMonth() + 1, 0); mEndKpi.setHours(23, 59, 59, 999);
    const mStartMs = mStartKpi.getTime(); const mEndMs = mEndKpi.getTime();
    // 리스트 카드용 — offset 적용
    const wkStart = new Date(wkStartKpi); wkStart.setDate(wkStartKpi.getDate() + weekOffset * 7);
    const wkEnd = new Date(wkStart); wkEnd.setDate(wkStart.getDate() + 6); wkEnd.setHours(23, 59, 59, 999);
    const wkStartMsList = wkStart.getTime(); const wkEndMsList = wkEnd.getTime();
    const mStart = new Date(today.getFullYear(), today.getMonth() + monthOffset, 1);
    const mEnd = new Date(today.getFullYear(), today.getMonth() + monthOffset + 1, 0); mEnd.setHours(23, 59, 59, 999);
    const mStartMsList = mStart.getTime(); const mEndMsList = mEnd.getTime();
    const overlaps = (t: Task, sMs: number, eMs: number) => {
      const ts = parseDate(t.start)?.getTime();
      const te = parseDate(t.end)?.getTime();
      if (ts == null || te == null) return false;
      return ts <= eMs && te >= sMs;
    };
    // KPI 카드용: 종료일이 해당 주/달 범위 내 (= 그 기간 안에 마감해야 하는 작업)
    const endsInRange = (t: Task, sMs: number, eMs: number) => {
      const te = parseDate(t.end)?.getTime();
      return te != null && te >= sMs && te <= eMs;
    };
    const dueWeekKpi = leaf.filter((t) => endsInRange(t, wkStartMs, wkEndMs));
    const dueWeekKpiRoot = rootsAll.filter((t) => endsInRange(t, wkStartMs, wkEndMs)).length;
    const dueWeekKpiDone = dueWeekKpi.filter((t) => t.status === 'completed').length;
    const dueMonthKpi = leaf.filter((t) => endsInRange(t, mStartMs, mEndMs));
    const dueMonthKpiRoot = rootsAll.filter((t) => endsInRange(t, mStartMs, mEndMs)).length;
    const dueMonthKpiDone = dueMonthKpi.filter((t) => t.status === 'completed').length;
    // 리스트 카드용 (overlap 기준 — 선택 주/달 진행되는 모든 작업, offset 반영)
    const dueThisWeek = leaf.filter((t) => overlaps(t, wkStartMsList, wkEndMsList));
    const dueThisWeekRoot = rootsAll.filter((t) => overlaps(t, wkStartMsList, wkEndMsList)).length;
    const dueThisWeekDone = dueThisWeek.filter((t) => t.status === 'completed').length;
    const dueThisMonth = leaf.filter((t) => overlaps(t, mStartMsList, mEndMsList));
    const dueThisMonthRoot = rootsAll.filter((t) => overlaps(t, mStartMsList, mEndMsList)).length;
    const dueThisMonthDone = dueThisMonth.filter((t) => t.status === 'completed').length;
    void in7; void in30;

    // 마감 임박 위험 (미완료 + 진행률 낮은 순) — 기존 섹션용 별도 계산 유지
    const riskTasks = leaf
      .filter((t) => {
        const e = parseDate(t.end);
        return t.status !== 'completed' && e && e.getTime() >= todayMs && e.getTime() <= in7;
      })
      .sort((a, b) => (a.progress || 0) - (b.progress || 0)).slice(0, 8);

    // 프로젝트 기간 / SPI
    const startsMs = leaf.map((t) => parseDate(t.start)?.getTime()).filter((x): x is number => !!x);
    const endsMs = leaf.map((t) => parseDate(t.end)?.getTime()).filter((x): x is number => !!x);
    const projStart = startsMs.length ? Math.min(...startsMs) : null;
    const projEnd = endsMs.length ? Math.max(...endsMs) : null;
    let elapsedPct = 0;
    if (projStart != null && projEnd != null) {
      const totalSpan = (projEnd - projStart) / DAY_MS + 1;
      const elapsed = Math.max(0, Math.min(totalSpan, (todayMs - projStart) / DAY_MS + 1));
      elapsedPct = Math.round((elapsed / totalSpan) * 100);
    }
    const spi = elapsedPct ? overallProgress / elapsedPct : 1;
    let spiCls = 'success', spiMsg = '정상';
    if (spi < 0.8) { spiCls = 'danger'; spiMsg = '지연 위험'; }
    else if (spi < 0.95) { spiCls = 'warning'; spiMsg = '약간 지연'; }
    else if (spi > 1.1) { spiCls = 'success'; spiMsg = '일정 선행'; }

    // 일별 부하 — sweep-line approach (avoids O(total_days) Date allocations per task)
    const dailyActive: Record<string, number> = {};
    const dailyHours: Record<string, number> = {};
    {
      // Collect start/end events
      const events: { ms: number; active: number; hours: number }[] = [];
      for (const t of leaf) {
        if (t.status === 'completed') continue;
        const sumH = (t.assignments || []).reduce((s, a) => s + (Number(a.hours) || 0), 0);
        const s = parseDate(t.start);
        const e = parseDate(t.end);
        if (!s || !e) continue;
        const sMs = s.getTime();
        const eMs = e.getTime() + DAY_MS; // exclusive end
        events.push({ ms: sMs, active: 1, hours: sumH });
        events.push({ ms: eMs, active: -1, hours: -sumH });
      }
      events.sort((a, b) => a.ms - b.ms);

      // Walk through events and fill daily counts
      let curActive = 0;
      let curHours = 0;
      for (let i = 0; i < events.length; ) {
        // Process all events at the same timestamp
        const thisMs = events[i].ms;
        while (i < events.length && events[i].ms === thisMs) {
          curActive += events[i].active;
          curHours += events[i].hours;
          i++;
        }
        // Fill days from thisMs to nextMs (or just thisMs if last event)
        const nextMs = i < events.length ? events[i].ms : thisMs;
        if (curActive > 0) {
          // Generate day keys for the range [thisMs, nextMs)
          // Use arithmetic to step day-by-day only over the compressed range
          const endMs = Math.min(nextMs, thisMs + 366 * DAY_MS); // safety cap
          for (let dMs = thisMs; dMs < endMs; dMs += DAY_MS) {
            const dt = new Date(dMs);
            const k = dt.getFullYear() + '-' +
              String(dt.getMonth() + 1).padStart(2, '0') + '-' +
              String(dt.getDate()).padStart(2, '0');
            dailyActive[k] = curActive;
            dailyHours[k] = curHours;
          }
        }
      }
    }
    const activeDayKeys = Object.keys(dailyActive);
    const peakActive = activeDayKeys.length ? Math.max(...Object.values(dailyActive)) : 0;
    const avgActive = activeDayKeys.length ? Object.values(dailyActive).reduce((a, b) => a + b, 0) / activeDayKeys.length : 0;
    const peakHours = activeDayKeys.length ? Math.max(...Object.values(dailyHours)) : 0;
    const avgHours = activeDayKeys.length ? Object.values(dailyHours).reduce((a, b) => a + b, 0) / activeDayKeys.length : 0;
    const peakDays = Object.entries(dailyActive)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5);

    return {
      total, totalRoot, totalLeaf, byStatus, byPriority, overallProgress,
      overdueCount, overdueRoot, overdueLeaf, overdueList,
      dueWeekKpi, dueWeekKpiRoot, dueWeekKpiDone,
      dueMonthKpi, dueMonthKpiRoot, dueMonthKpiDone,
      dueThisWeek, dueThisWeekRoot, dueThisWeekDone,
      dueThisMonth, dueThisMonthRoot, dueThisMonthDone, riskTasks,
      elapsedPct, spi, spiCls, spiMsg,
      peakActive, avgActive, peakHours, avgHours, peakDays, dailyHours,
      effTasks, leaf,
      // 카드 헤더 표시용 범위
      wkRangeStart: wkStart, wkRangeEnd: wkEnd,
      mRangeStart: mStart, mRangeEnd: mEnd,
    };
  }, [deferredTasks, weekOffset, monthOffset]);

  // [perf v0.9.6_87] WBS rootStats — 무거운 섹션 (1000+ 루트 순회) — 별도 useMemo 로 분리.
  // LazyMount 로 화면 진입 전까지 호출 안 됨 (lazyRootStatsReady=false 면 빈 배열 사용).
  const [rootStatsReady, setRootStatsReady] = useState(false);
  const rootStats = useMemo(() => {
    if (!rootStatsReady) return [] as Array<{
      id: number; name: string; progress: number;
      start: string; end: string; totalKids: number;
      inProg: number; done: number; over: number;
    }>;
    const { effTasks, leaf } = data;
    const todayMs = new Date().setHours(0, 0, 0, 0);
    const taskById = new Map<number, Task>();
    for (const t of effTasks) taskById.set(t.id, t);
    const rootAncestorId = new Map<number, number>();
    const getRootAncestor = (id: number): number => {
      const cached = rootAncestorId.get(id);
      if (cached !== undefined) return cached;
      const t = taskById.get(id);
      if (!t || t.parentId == null) {
        rootAncestorId.set(id, id);
        return id;
      }
      const root = getRootAncestor(t.parentId);
      rootAncestorId.set(id, root);
      return root;
    };
    for (const t of effTasks) getRootAncestor(t.id);
    const rootTasks = effTasks.filter((t) => t.parentId == null);
    const leafByRoot = new Map<number, Task[]>();
    for (const t of leaf) {
      const rid = rootAncestorId.get(t.id)!;
      let arr = leafByRoot.get(rid);
      if (!arr) { arr = []; leafByRoot.set(rid, arr); }
      arr.push(t);
    }
    return rootTasks.map((r) => {
      const kids = leafByRoot.get(r.id) || [];
      let inProg = 0, done = 0, over = 0, progSum = 0;
      for (const t of kids) {
        if (t.status === 'in-progress') inProg++;
        if (t.status === 'completed') done++;
        if (isOverdue(t, todayMs)) over++;
        progSum += (t.progress || 0);
      }
      const prog = kids.length > 0 ? Math.round(progSum / kids.length) : (r.progress || 0);
      return {
        id: r.id, name: r.name, progress: prog,
        start: r.start || (kids[0]?.start || ''),
        end: r.end || (kids[kids.length - 1]?.end || ''),
        totalKids: kids.length, inProg, done, over,
      };
    });
  }, [data, rootStatsReady]);

  if (loading || isComputing) return <div className="page"><div className="empty">로딩 중...</div></div>;
  // 전체 DB 에 작업 자체가 없을 때만 빈 상태 표시.
  // scope 필터로 0건이 되는 경우는 각 카드가 0/— 으로 표시되도록 아래 정상 렌더 진행 (일관성).
  if (allTasks.length === 0) return <div className="page"><div className="empty"><h3>등록된 작업이 없습니다</h3></div></div>;

  const { total, totalRoot: _totalRoot, totalLeaf: _totalLeaf, byStatus, byPriority,
    overallProgress: _overallProgress,
    overdueCount: _overdueCount, overdueRoot: _overdueRoot, overdueLeaf: _overdueLeaf,
    overdueList,
    dueWeekKpi, dueWeekKpiRoot, dueWeekKpiDone,
    dueMonthKpi, dueMonthKpiRoot, dueMonthKpiDone,
    dueThisWeek, dueThisWeekRoot, dueThisWeekDone,
    dueThisMonth, dueThisMonthRoot, dueThisMonthDone,
    riskTasks, elapsedPct, peakActive, avgActive, peakHours, avgHours,
    peakDays, dailyHours,
    wkRangeStart, wkRangeEnd, mRangeStart, mRangeEnd } = data;
  // rootStats 는 상단 별도 useMemo 에서 (rootStatsReady=true 시에만)
  // 범위 표시 문자열 (MM/DD)
  const fmtMD = (d: Date) => `${d.getMonth() + 1}/${d.getDate()}`;
  const fmtYMD = (d: Date) => `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2,'0')}.${String(d.getDate()).padStart(2,'0')}`;
  const wkRangeLabel = `${fmtMD(wkRangeStart)} ~ ${fmtMD(wkRangeEnd)}`;
  const mRangeLabel = `${wkRangeStart.getFullYear() !== mRangeStart.getFullYear() ? mRangeStart.getFullYear() + '.' : ''}${String(mRangeStart.getMonth() + 1).padStart(2,'0')}월`;
  const weekHeaderLabel = weekOffset === 0 ? '이번 주' : weekOffset === -1 ? '지난 주' : weekOffset === 1 ? '다음 주' : `${Math.abs(weekOffset)}주 ${weekOffset < 0 ? '전' : '후'}`;
  const monthHeaderLabel = monthOffset === 0 ? '이번 달' : monthOffset === -1 ? '지난 달' : monthOffset === 1 ? '다음 달' : `${Math.abs(monthOffset)}개월 ${monthOffset < 0 ? '전' : '후'}`;
  void fmtYMD;

  // root 조상 이름 조회 헬퍼 — 전체 allTasks 기준으로 조상 추적
  // (effTasks/scope 필터에 상위가 빠져있을 수 있으므로 unfiltered allTasks 사용)
  const allTaskById = new Map<number, Task>();
  for (const t of allTasks) allTaskById.set(t.id, t);
  const getRootName = (leafId: number): string => {
    let cur = allTaskById.get(leafId);
    if (!cur) return '-';
    const seen = new Set<number>();
    while (cur && cur.parentId != null) {
      if (seen.has(cur.id)) break; seen.add(cur.id);
      const p = allTaskById.get(cur.parentId);
      if (!p) break;
      cur = p;
    }
    // cur 가 leaf 자신이면 '-' (자신이 곧 루트), 아니면 조상 이름 반환
    return cur && cur.id !== leafId ? (cur.name || '-') : '-';
  };
  // 공간 절약: 2026-04-04 → 26.04.04
  const shortDate = (s?: string | null): string => {
    if (!s) return '-';
    const m = /^(\d{2})(\d{2})-(\d{2})-(\d{2})$/.exec(s);
    return m ? `${m[2]}.${m[3]}.${m[4]}` : s;
  };
  const rangeStr = (s?: string | null, e?: string | null) => {
    if (!s && !e) return '-';
    return `${shortDate(s)} ~ ${shortDate(e)}`;
  };
  const daysLeftOf = (end?: string | null): number | null => {
    if (!end) return null;
    const e = parseDate(end);
    return e ? Math.ceil((e.getTime() - (new Date()).setHours(0,0,0,0)) / DAY_MS) : null;
  };
  const remainStr = (days: number | null): string => {
    if (days == null) return '-';
    if (days < 0) return `${-days}일 초과`;
    if (days === 0) return '오늘';
    return `${days}일 남음`;
  };

  // ── Option C: scope='all' 일 때만 상단 헤더(Layout) 와 동일한 전역 summary 사용.
  //    scope 가 그룹/팀/개인이면 로컬 필터링된 값 사용 (해당 범위 스냅샷).
  const useGlobalSummary = scope === 'all' && !!summary;
  const totalRoot = useGlobalSummary ? summary!.total_root : _totalRoot;
  const totalLeaf = useGlobalSummary ? summary!.total_leaf : _totalLeaf;
  const overallProgress = useGlobalSummary ? summary!.avg_progress : _overallProgress;
  const overdueRoot = useGlobalSummary ? summary!.overdue_root : _overdueRoot;
  const overdueLeaf = useGlobalSummary ? summary!.overdue_leaf : _overdueLeaf;
  const overdueCount = overdueLeaf + overdueRoot > 0 ? (overdueLeaf || overdueRoot) : 0;
  // SPI 는 기간 기반 지표이므로 로컬 elapsedPct 와 summary.avg_progress 를 조합하여 재계산
  const spi = elapsedPct > 0 ? overallProgress / elapsedPct : 1;
  let spiCls = ''; let spiMsg = '정상';
  if (spi >= 1.1) { spiCls = 'success'; spiMsg = '일정 선행'; }
  else if (spi >= 0.95) { spiCls = ''; spiMsg = '정상'; }
  else if (spi >= 0.8) { spiCls = 'warning'; spiMsg = '약간 지연'; }
  else { spiCls = 'danger'; spiMsg = '지연 위험'; }


  // [perf v0.9.6_91] dashboard 가 있으면 우선 사용 (분포 카운트)
  const effByStatus = dashboard?.byStatus ?? byStatus;
  const effByPriority = dashboard?.byPriority ?? byPriority;
  const t = (dashboard?.totalLeaf ?? total) || 1;
  const pctH = ((effByPriority.high || 0) / t) * 100;
  const pctM = ((effByPriority.medium || 0) / t) * 100;
  const pctL = ((effByPriority.low || 0) / t) * 100;
  const pctC = ((effByStatus.completed || 0) / t) * 100;
  const pctIp = ((effByStatus['in-progress'] || 0) / t) * 100;
  const pctOh = ((effByStatus['on-hold'] || 0) / t) * 100;
  const pctNs = ((effByStatus['not-started'] || 0) / t) * 100;

  const today = new Date(); today.setHours(0, 0, 0, 0);
  const todayMs = today.getTime();

  return (
    <div className="page workloadContainer pa-page">
      <div className="pa-sticky-head">
        {/* 툴바 */}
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
          <button className="btn-refresh" onClick={manualRefresh} disabled={refreshing} title="새로고침" style={{ marginLeft: 'auto' }}><RefreshCw size={13} className={refreshing ? 'spin' : ''} /></button>
        </div>
        {/* 핵심 KPI */}
        <div className="pa-grid" style={{ gridTemplateColumns: 'repeat(7, 1fr)' }}>
        <div className="pa-kpi">
          <div className="k-label">전체 작업<HelpHint title="전체 작업 산출 방식"><p><strong>프로젝트</strong>: 최상위 작업 수 (parent_id가 없는 root 작업)</p><p><strong>세부업무</strong>: 자식이 없는 leaf 작업 수</p><p>마일스톤·구분선은 제외됩니다.</p><p className="hh-note">상단 대시보드와 동일한 <strong>전역 기준</strong>(기간 무관) 집계입니다.</p></HelpHint></div>
          <div className="k-row k-split">
            <div className="k-split-item"><span className="k-value">{fmtN(totalRoot)}</span><span className="k-sub">프로젝트</span></div>
            <span className="k-split-sep">·</span>
            <div className="k-split-item"><span className="k-value">{fmtN(totalLeaf)}</span><span className="k-sub">세부업무</span></div>
          </div>
        </div>
        <div className="pa-kpi success">
          <div className="k-label">전체 진행률<HelpHint title="전체 진행률 산출 방식"><p>상단 대시보드와 동일한 <strong>프로젝트(root) 기준 평균</strong>.</p><ul><li>각 root 의 진행률은 하위 leaf 들의 단순 평균</li><li>그 값을 root 간 다시 평균</li></ul><p className="hh-note">마일스톤·구분선은 제외. 기간 필터 무관(전역 기준).</p></HelpHint></div>
          <div className="k-row"><div className="k-value">{fmtN(overallProgress)}%</div><div className="k-sub">프로젝트 기준</div></div>
        </div>
        <div className={`pa-kpi ${spiCls}`}>
          <div className="k-label">일정 대비 ({spiMsg})<HelpHint title="일정 대비 (SPI) 산출 방식"><p><strong>SPI (Schedule Performance Index)</strong>: 진행률과 경과율의 비율</p><p>공식: <code>진행률 / 경과율 × 100</code></p><ul><li><strong>경과율</strong>: (오늘 - 전체 시작일) / (전체 종료일 - 전체 시작일)</li><li>100% 기준: 일정대로 진행</li><li>80% 미만: 지연 위험, 95% 미만: 약간 지연, 110% 초과: 일정 선행</li></ul><p className="hh-note">전체 기간은 모든 세부업무의 min(시작일) ~ max(종료일)입니다.</p></HelpHint></div>
          <div className="k-row"><div className="k-value">{fmtN(Math.round(spi * 100))}%</div><div className="k-sub">경과 {fmtN(elapsedPct)}% · 진행 {fmtN(overallProgress)}%</div></div>
        </div>
        <div className={`pa-kpi ${overdueCount ? 'danger' : 'success'}`}>
          <div className="k-label">지연 작업<HelpHint title="지연 작업 산출 방식"><p>상단 대시보드와 동일 기준 (서버 집계).</p><p>조건: <code>end_date &lt; 오늘 AND status ≠ 'completed'</code></p><ul><li><strong>프로젝트</strong>: 하위 leaf 중 지연이 하나라도 있는 root 수</li><li><strong>세부업무</strong>: 지연된 leaf 수</li><li>마일스톤·구분선 제외, 기간 필터 무관</li></ul></HelpHint></div>
          <div className="k-row k-split">
            <div className={`k-split-item${overdueRoot > 0 ? ' k-has-danger' : ''}`}><span className="k-value">{fmtN(overdueRoot)}</span><span className="k-sub">프로젝트</span></div>
            <span className="k-split-sep">·</span>
            <div className={`k-split-item${overdueLeaf > 0 ? ' k-has-danger' : ''}`}><span className="k-value">{fmtN(overdueLeaf)}</span><span className="k-sub">세부업무</span></div>
          </div>
        </div>
        <div className="pa-kpi warning">
          <div className="k-label">이번 주 마감<HelpHint title="이번 주 마감 산출 방식"><p>이번 주(일~토) 안에 <strong>종료해야 하는</strong> 작업 — 종료일이 이번 주 범위 내인 모든 작업 (완료 포함)</p><p>조건: <code>일요일 00:00 ≤ end_date ≤ 토요일 23:59</code></p><ul><li><strong>프로젝트</strong>: 해당 조건의 root 작업 수</li><li><strong>세부업무</strong>: <code>완료/전체</code> 형식. 예: <code>1/6</code> — 6개 중 1개 완료</li></ul></HelpHint></div>
          <div className="k-row k-split">
            {/* [perf v0.9.6_91] dashboard 우선 사용, 없으면 로컬 fallback */}
            {(() => {
              const w = dashboard?.dueWeekKpi;
              const root = w?.rootCount ?? dueWeekKpiRoot;
              const total = w?.totalCount ?? dueWeekKpi.length;
              const done = w?.doneCount ?? dueWeekKpiDone;
              return (<>
                <div className={`k-split-item${root > 0 ? ' k-has-warn' : ''}`}><span className="k-value">{fmtN(root)}</span><span className="k-sub">프로젝트</span></div>
                <span className="k-split-sep">·</span>
                <div className={`k-split-item${total > 0 ? ' k-has-warn' : ''}`}>
                  <span className="k-value">{fmtN(done)}/{fmtN(total)}</span>
                  <span className="k-sub">완료/세부업무</span>
                </div>
              </>);
            })()}
          </div>
        </div>
        <div className="pa-kpi">
          <div className="k-label">이번 달 마감<HelpHint title="이번 달 마감 산출 방식"><p>이번 달(1일~말일) 안에 <strong>종료해야 하는</strong> 작업 — 종료일이 이번 달 범위 내인 모든 작업 (완료 포함)</p><p>조건: <code>이번 달 1일 ≤ end_date ≤ 이번 달 마지막 날</code></p><ul><li><strong>프로젝트</strong>: 해당 조건의 root 작업 수</li><li><strong>세부업무</strong>: <code>완료/전체</code> 형식. 예: <code>1/6</code> — 6개 중 1개 완료</li></ul></HelpHint></div>
          <div className="k-row k-split">
            {(() => {
              const m = dashboard?.dueMonthKpi;
              const root = m?.rootCount ?? dueMonthKpiRoot;
              const total = m?.totalCount ?? dueMonthKpi.length;
              const done = m?.doneCount ?? dueMonthKpiDone;
              return (<>
                <div className="k-split-item"><span className="k-value">{fmtN(root)}</span><span className="k-sub">프로젝트</span></div>
                <span className="k-split-sep">·</span>
                <div className="k-split-item">
                  <span className="k-value">{fmtN(done)}/{fmtN(total)}</span>
                  <span className="k-sub">완료/세부업무</span>
                </div>
              </>);
            })()}
          </div>
        </div>
        <div className="pa-kpi">
          <div className="k-label">피크 동시 작업<HelpHint title="피크 동시 작업 산출 방식"><p>하루에 동시에 진행되는 세부업무가 가장 많았던 날의 건수</p><ul><li>세부업무(leaf)만 대상, 완료 작업 제외</li><li>각 작업의 시작일~종료일 범위 내 모든 날짜에 "진행 중"으로 카운트</li><li>일자별 진행 건수 중 <strong>최댓값</strong>이 피크</li></ul><p><strong>평균 X건/일</strong>: 활성 일자들의 평균 동시 작업 수</p></HelpHint></div>
          <div className="k-row"><div className="k-value">{fmtN(peakActive)}</div><div className="k-sub">세부업무 기준 · 평균 {avgActive.toFixed(1)}건/일</div></div>
        </div>
        </div>
      </div>
      <div className="pa-scroll-body">
      {/* 상태 / 우선순위 분포 */}
      <div className="pa-row">
        <div className="pa-card">
          <h4><TrendingUp size={15} style={{ verticalAlign: -3 }} /> 작업 상태 분포<HelpHint title="작업 상태 분포 산출 방식"><p>전체 <strong>세부업무(leaf)</strong>를 상태별로 집계합니다.</p><ul><li><strong>완료</strong>: status = 'completed'</li><li><strong>진행중</strong>: status = 'in-progress'</li><li><strong>보류</strong>: status = 'on-hold'</li><li><strong>미시작</strong>: status = 'not-started'</li></ul><p>막대그래프는 전체 대비 각 상태의 비율을 시각화합니다.</p></HelpHint></h4>
          <div className="pa-bar" style={{ height: 16 }}>
            <div style={{ display: 'flex', height: '100%' }}>
              <div style={{ width: `${pctC}%`, background: '#27ae60' }} title={`완료 ${effByStatus.completed || 0}`} />
              <div style={{ width: `${pctIp}%`, background: '#3498db' }} title={`진행중 ${effByStatus['in-progress'] || 0}`} />
              <div style={{ width: `${pctOh}%`, background: '#f39c12' }} title={`보류 ${effByStatus['on-hold'] || 0}`} />
              <div style={{ width: `${pctNs}%`, background: '#95a5a6' }} title={`미시작 ${effByStatus['not-started'] || 0}`} />
            </div>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: '#7f8c8d', flexWrap: 'wrap', gap: 6 }}>
            <span><CheckCircle2 size={12} style={{ color: '#27ae60', verticalAlign: -2 }} /> 완료 {fmtN(effByStatus.completed || 0)}</span>
            <span><Circle size={12} style={{ color: '#3498db', verticalAlign: -2 }} /> 진행중 {fmtN(effByStatus['in-progress'] || 0)}</span>
            <span><PauseCircle size={12} style={{ color: '#f39c12', verticalAlign: -2 }} /> 보류 {fmtN(effByStatus['on-hold'] || 0)}</span>
            <span><MinusCircle size={12} style={{ color: '#95a5a6', verticalAlign: -2 }} /> 미시작 {fmtN(effByStatus['not-started'] || 0)}</span>
          </div>
        </div>
        <div className="pa-card">
          <h4>⚡ 우선순위 분포<HelpHint title="우선순위 분포 산출 방식"><p>전체 <strong>세부업무(leaf)</strong>를 우선순위별로 집계합니다.</p><ul><li><strong>높음</strong>: priority = 'high'</li><li><strong>보통</strong>: priority = 'medium'</li><li><strong>낮음</strong>: priority = 'low'</li></ul></HelpHint></h4>
          <div className="pa-bar" style={{ height: 16 }}>
            <div style={{ display: 'flex', height: '100%' }}>
              <div style={{ width: `${pctH}%`, background: '#e74c3c' }} />
              <div style={{ width: `${pctM}%`, background: '#f39c12' }} />
              <div style={{ width: `${pctL}%`, background: '#27ae60' }} />
            </div>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: '#7f8c8d' }}>
            <span><ArrowUpCircle size={12} style={{ color: '#e74c3c', verticalAlign: -2 }} /> 높음 {fmtN(effByPriority.high || 0)}</span>
            <span><ArrowRightCircle size={12} style={{ color: '#f39c12', verticalAlign: -2 }} /> 보통 {fmtN(effByPriority.medium || 0)}</span>
            <span><ArrowDownCircle size={12} style={{ color: '#27ae60', verticalAlign: -2 }} /> 낮음 {fmtN(effByPriority.low || 0)}</span>
          </div>
        </div>
      </div>

      {/* 지연 / 이번 주 / 이번 달 마감 리스트 — 가로 3등분 */}
      <div className="pa-row pa-row-3">
        {([
          {
            key: 'overdue',
            label: '지연 작업',
            icon: <AlertTriangle size={15} style={{ color: '#e74c3c', verticalAlign: -3 }} />,
            // [perf v0.9.6_91] dashboard list 우선 사용 (TaskMini), 없으면 로컬 Task[] fallback
            list: dashboard?.overdueList ?? [...overdueList].sort((a, b) => (a.end || '').localeCompare(b.end || '')),
            // [v0.9.7_123] 리스트가 leaf-only 인데 overdueCount 는 root+leaf 합산이라 헤더 (8) ≠ 리스트(5건) 불일치
            //              실제 리스트는 leaf 만 표시되므로 overdueLeaf 를 헤더 카운트로 사용 (정합성 맞춤)
            totalCount: dashboard?.overdueLeaf ?? dashboard?.overdueCount,
            doneCount: undefined as number | undefined,
            help: '종료일이 오늘 이전이고 완료되지 않은 세부업무. 오래 지연된 순.',
            empty: '지연된 작업이 없습니다',
            redRemain: true,
            showDoneRatio: false,
            navOffset: undefined as number | undefined,
            setNavOffset: undefined as ((o: number | ((prev: number) => number)) => void) | undefined,
            rangeLabel: undefined as string | undefined,
          },
          {
            key: 'week',
            label: `${weekHeaderLabel} 업무`,
            icon: <AlertTriangle size={15} style={{ color: '#f59e0b', verticalAlign: -3 }} />,
            list: dashboard?.dueThisWeek.list ?? [...dueThisWeek].sort((a, b) => (a.end || '').localeCompare(b.end || '')),
            totalCount: dashboard?.dueThisWeek.totalCount,
            doneCount: dashboard?.dueThisWeek.doneCount,
            help: `선택 주(${wkRangeLabel}) 와 작업 수행 기간(start ~ end) 이 겹치는 업무 전체 (완료 포함). 마감 임박 순.`,
            empty: `${weekHeaderLabel} 업무가 없습니다`,
            redRemain: false,
            showDoneRatio: true,
            navOffset: weekOffset,
            setNavOffset: setWeekOffset,
            rangeLabel: wkRangeLabel,
          },
          {
            key: 'month',
            label: `${monthHeaderLabel} 업무`,
            icon: <AlertTriangle size={15} style={{ color: '#3b82f6', verticalAlign: -3 }} />,
            list: dashboard?.dueThisMonth.list ?? [...dueThisMonth].sort((a, b) => (a.end || '').localeCompare(b.end || '')),
            totalCount: dashboard?.dueThisMonth.totalCount,
            doneCount: dashboard?.dueThisMonth.doneCount,
            help: `선택 달(${mRangeLabel}) 과 작업 수행 기간(start ~ end) 이 겹치는 업무 전체 (완료 포함). 마감 임박 순.`,
            empty: `${monthHeaderLabel} 업무가 없습니다`,
            redRemain: false,
            showDoneRatio: true,
            navOffset: monthOffset,
            setNavOffset: setMonthOffset,
            rangeLabel: mRangeLabel,
          },
        ]).map((sec) => {
          // totalCount/doneCount 가 있으면 (dashboard 우선) 사용, 없으면 list 에서 계산
          const total = sec.totalCount ?? sec.list.length;
          const done = sec.doneCount ?? (sec.list as Array<{ status: string }>).filter((t) => t.status === 'completed').length;
          const countLabel = sec.showDoneRatio
            ? `${fmtN(done)}/${fmtN(total)}`
            : fmtN(total);
          return (
          <div className="pa-card pa-due-card" key={sec.key}>
            <h4 style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <span>{sec.icon} {sec.label} ({countLabel})</span>
              {sec.rangeLabel && (sec.key === 'week' || sec.key === 'month') && (() => {
                const isWeek = sec.key === 'week';
                const shift = (delta: number) => {
                  if (isWeek) setWeekOffset((o) => o + delta);
                  else setMonthOffset((o) => o + delta);
                };
                const reset = () => {
                  if (isWeek) setWeekOffset(0);
                  else setMonthOffset(0);
                };
                return (
                  <span className="pa-range-nav" style={{ display: 'inline-flex', alignItems: 'center', gap: 2, fontSize: 11, color: '#475569', fontWeight: 500 }}>
                    <button
                      type="button"
                      onClick={(e) => { e.stopPropagation(); shift(-1); }}
                      title="이전"
                      style={{ border: '1px solid #cbd5e1', background: '#fff', color: '#1e293b', cursor: 'pointer', width: 20, height: 20, padding: 0, borderRadius: 4, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', lineHeight: 1, fontSize: 14, fontWeight: 600 }}
                    >‹</button>
                    <span style={{ minWidth: 78, textAlign: 'center', padding: '0 4px' }}>{sec.rangeLabel}</span>
                    <button
                      type="button"
                      onClick={(e) => { e.stopPropagation(); shift(1); }}
                      title="다음"
                      style={{ border: '1px solid #cbd5e1', background: '#fff', color: '#1e293b', cursor: 'pointer', width: 20, height: 20, padding: 0, borderRadius: 4, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', lineHeight: 1, fontSize: 14, fontWeight: 600 }}
                    >›</button>
                    {sec.navOffset !== 0 && sec.navOffset !== undefined && (
                      <button
                        type="button"
                        onClick={(e) => { e.stopPropagation(); reset(); }}
                        title="이번 기간으로"
                        style={{ border: '1px solid #cbd5e1', background: '#f8fafc', color: '#1e293b', cursor: 'pointer', height: 20, padding: '0 6px', borderRadius: 4, fontSize: 10, marginLeft: 2 }}
                      >이번</button>
                    )}
                  </span>
                );
              })()}
              <HelpHint title={`${sec.label} 산출 방식`}><p>{sec.help}</p>{sec.showDoneRatio && <p>제목의 <code>(완료/전체)</code> 형식.</p>}<p>마일스톤·구분선은 제외됩니다.</p></HelpHint>
            </h4>
            <div className="pa-due-scroll">
              <table className="pa-tbl">
                <thead>
                  <tr>
                    <th style={{ width: '18%' }}>프로젝트</th>
                    <th>작업명</th>
                    <th style={{ width: 118 }}>기간</th>
                    <th style={{ width: 66, textAlign: 'right' }}>잔여</th>
                    <th style={{ width: 88 }}>진행률</th>
                  </tr>
                </thead>
                <tbody>
                  {sec.list.length === 0 ? (
                    <tr><td colSpan={5} style={{ textAlign: 'center', color: '#95a5a6', padding: 12 }}>{sec.empty}</td></tr>
                  ) : (
                    sec.list.map((tkAny) => {
                      const tk = tkAny as { id: number; name: string; start: string | null; end: string | null; progress: number; status: string; rootName?: string };
                      const d = daysLeftOf(tk.end);
                      const fillCls = (tk.progress || 0) < 50 ? 'red' : (tk.progress || 0) < 80 ? 'orange' : 'green';
                      // dashboard 데이터는 rootName 을 직접 제공; 로컬 Task 는 getRootName 호출
                      const proj = tk.rootName ?? getRootName(tk.id);
                      return (
                        <tr key={tk.id}>
                          <td className="col-ellipsis" title={proj}>{proj}</td>
                          <td className="col-ellipsis" title={tk.name}>
                            <a className="task-link" onClick={() => goToTask(tk.id)}>{escapeName(tk.name)}</a>
                          </td>
                          <td className="col-ellipsis">{rangeStr(tk.start ?? '', tk.end ?? '')}</td>
                          <td className={`col-remain${sec.redRemain ? ' col-remain-red' : ''}`}>
                            {remainStr(d)}
                          </td>
                          <td className="col-progress">
                            <div className="pa-bar"><div className={`fill ${fillCls}`} style={{ width: `${tk.progress || 0}%` }} /></div>
                            <span className="pa-pct">{tk.progress || 0}%</span>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
          );
        })}
      </div>

      {/* 일정 부하 / 마감 임박 */}
      <div className="pa-row">
        <div className="pa-card">
          <h4><AlertTriangle size={15} style={{ color: '#e74c3c', verticalAlign: -3 }} /> 마감 임박 위험 작업 (7일)<HelpHint title="마감 임박 위험 작업 산출 방식"><p>7일 이내 마감 예정인 세부업무 중 <strong>진행률이 낮은 순</strong>으로 Top 8 표시</p><p>조건:</p><ul><li>세부업무(leaf) 작업</li><li>오늘 ≤ end_date ≤ 오늘+7일</li><li>상태 ≠ 완료</li></ul><p>정렬: 진행률 오름차순 (가장 지연 위험 높은 것부터)</p></HelpHint></h4>
          <table className="pa-tbl">
            <thead>
              <tr>
                <th>작업</th>
                <th>마감</th>
                <th style={{ textAlign: 'right' }}>잔여</th>
                <th>진행률</th>
              </tr>
            </thead>
            <tbody>
              {riskTasks.length === 0 ? (
                <tr><td colSpan={4} style={{ textAlign: 'center', color: '#95a5a6', padding: 12 }}>7일 내 마감 작업이 없습니다</td></tr>
              ) : (
                riskTasks.map((tk) => {
                  const e = parseDate(tk.end);
                  const daysLeft = e ? Math.ceil((e.getTime() - todayMs) / DAY_MS) : 0;
                  const cls = isOverdue(tk, todayMs) ? 'over' : '';
                  const fillCls = (tk.progress || 0) < 50 ? 'red' : 'orange';
                  return (
                    <tr key={tk.id} className={cls}>
                      <td>{escapeName(tk.name)}</td>
                      <td>{shortDate(tk.end)}</td>
                      <td style={{ textAlign: 'right' }}>{daysLeft}일</td>
                      <td>
                        <div className="pa-bar" style={{ width: 80, display: 'inline-block', verticalAlign: 'middle' }}>
                          <div className={`fill ${fillCls}`} style={{ width: `${tk.progress}%` }} />
                        </div>{' '}
                        {tk.progress}%
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        <div className="pa-card">
          <h4><BarChart3 size={15} style={{ verticalAlign: -3 }} /> 피크 부하 구간 (동시 작업 Top 5)<HelpHint title="피크 부하 구간 산출 방식"><p>일자별 동시 진행 세부업무 수가 가장 많았던 상위 5일</p><ul><li>세부업무(leaf)만 대상, 완료 제외</li><li>각 날짜에 시작일~종료일이 포함되는 작업을 "활성"으로 카운트</li><li>동시 건수가 많은 순으로 Top 5</li></ul><p><strong>공수(h)</strong>: 해당 날짜 활성 작업들의 일 할당 시간 합계</p></HelpHint></h4>
          <div className="stat-row">
            <span className="label">일평균 투입</span>
            <span className="val">{avgHours.toFixed(1)}h</span>
          </div>
          <div className="stat-row">
            <span className="label">피크일 투입</span>
            <span className="val">{peakHours.toFixed(1)}h</span>
          </div>
          <table className="pa-tbl" style={{ marginTop: 8 }}>
            <thead>
              <tr>
                <th>날짜</th>
                <th style={{ textAlign: 'right' }}>작업 수</th>
                <th style={{ textAlign: 'right' }}>투입(h)</th>
              </tr>
            </thead>
            <tbody>
              {peakDays.length === 0 ? (
                <tr><td colSpan={3} style={{ textAlign: 'center', color: '#95a5a6', padding: 12 }}>데이터 없음</td></tr>
              ) : (
                peakDays.map(([d, n]) => (
                  <tr key={d}>
                    <td>{shortDate(d)}</td>
                    <td style={{ textAlign: 'right' }}>{fmtN(n)}건</td>
                    <td style={{ textAlign: 'right' }}>{(dailyHours[d] || 0).toFixed(1)}h</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* [perf v0.9.6_87] WBS 최상위 진행 현황 — LazyMount: 화면 진입 시 계산 */}
      <LazyMount minHeight={300} rootMargin="200px">
        <RootStatsReadyTrigger onReady={() => setRootStatsReady(true)} />
        <div className="pa-card">
        <h4><ClipboardList size={15} style={{ verticalAlign: -3 }} /> 최상위 작업별 진행 현황<HelpHint title="최상위 작업별 진행 현황 산출 방식"><p>각 최상위(root) 프로젝트별로 <strong>하위 세부업무</strong> 통계를 집계합니다.</p><ul><li><strong>하위</strong>: 해당 root의 모든 leaf 작업 수</li><li><strong>진행중/완료/지연</strong>: leaf 중 해당 상태 건수</li><li><strong>진행률</strong>: leaf 진행률의 단순 평균 (하위 없으면 root 자체 값)</li><li><strong>기간</strong>: root의 시작일~종료일 (없으면 하위 범위)</li></ul></HelpHint></h4>
        <table className="pa-tbl">
          <thead>
            <tr>
              <th>작업명</th>
              <th>기간</th>
              <th style={{ textAlign: 'right' }}>하위</th>
              <th style={{ textAlign: 'right' }}>진행중</th>
              <th style={{ textAlign: 'right' }}>완료</th>
              <th style={{ textAlign: 'right' }}>지연</th>
              <th>진행률</th>
            </tr>
          </thead>
          <tbody>
            {!rootStatsReady ? (
              <tr><td colSpan={7} style={{ textAlign: 'center', color: '#94a3b8', padding: 12 }}>계산 중...</td></tr>
            ) : rootStats.length === 0 ? (
              <tr><td colSpan={7} style={{ textAlign: 'center', color: '#95a5a6', padding: 12 }}>최상위 작업 없음</td></tr>
            ) : (
              rootStats.map((r) => (
                <tr key={r.id}>
                  <td><a className="task-link" onClick={() => goToTask(r.id)}><strong>{r.name}</strong></a></td>
                  <td>{r.start} ~ {r.end}</td>
                  <td style={{ textAlign: 'right' }}>{fmtN(r.totalKids)}</td>
                  <td style={{ textAlign: 'right', color: '#3498db' }}>{fmtN(r.inProg)}</td>
                  <td style={{ textAlign: 'right', color: '#27ae60' }}>{fmtN(r.done)}</td>
                  <td style={{ textAlign: 'right', color: '#e74c3c' }}>{fmtN(r.over)}</td>
                  <td>
                    <div className="pa-bar" style={{ width: 100, display: 'inline-block', verticalAlign: 'middle' }}>
                      <div className="fill blue" style={{ width: `${r.progress}%` }} />
                    </div>{' '}
                    {r.progress}%
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
        </div>
      </LazyMount>
      </div>
    </div>
  );
}

/** LazyMount 내부에서 한 번 마운트되면 부모에게 알림 — useEffect 로 ready 트리거 */
function RootStatsReadyTrigger({ onReady }: { onReady: () => void }) {
  useEffect(() => { onReady(); }, [onReady]);
  return null;
}
