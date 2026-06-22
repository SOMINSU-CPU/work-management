import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { analyticsApi, orgsApi, tasksApi, workersApi } from '../api/client';
import { useAuthStore } from '../stores/auth';
import type { AuthRole, Org, Task, Worker, WorkloadRow } from '../api/types';
import { fmtN } from '../utils/fmt';
import { withTasksSWR, withAuxSWR } from '../utils/tasksCache';
import { weekdaysBetween } from '../utils/workdays';
import { useDraggable } from '../hooks/useDraggable';
import { Users, RefreshCw, Building2, ClipboardList, UserCircle, Pencil, Plus, FolderOpen, Folder, List, FolderTree, ChevronDown, ChevronRight } from 'lucide-react';

const AUTH_ROLES: { value: AuthRole; label: string }[] = [
  { value: 'member', label: '일반 사용자 (본인 프로젝트만)' },
  { value: 'leader', label: '팀장 (같은 소속 팀원 프로젝트)' },
  { value: 'admin', label: '최상위 권한 (모든 프로젝트)' },
];

const ROLE_OPTIONS = ['대표이사', '그룹장', '팀장', '팀원'] as const;

// 정렬용 직급 랭크 (모듈 상수: 렌더마다 재생성 방지)
const POS_RANK: Record<string, number> = {
  '사장': 1, '부사장': 2, '전무': 3, '상무': 4, '연구소장': 5, '부소장': 6,
  '이사': 7, '부장': 8, '차장': 9, '과장': 10, '대리': 11, '사원': 12, '관리자': 0,
};

const STATUS_LABEL: Record<string, string> = {
  'not-started': '시작전',
  'in-progress': '진행중',
  completed: '완료',
  'on-hold': '보류',
};

function todayStr() {
  return new Date().toISOString().slice(0, 10);
}

function emptyDraft(): Partial<Worker> & { password?: string } {
  return {
    name: '',
    department: '',
    position: '',
    role: '',
    capacity: 8,
    loginId: '',
    authRole: 'member',
    password: '',
  };
}

export default function WorkersPage() {
  const currentUser = useAuthStore((s) => s.user);
  const effectiveRole = useMemo(() => {
    if (!currentUser) return 'member' as const;
    // 시스템 권한(authRole='admin')을 최우선 — role 값과 무관하게 admin 로직 적용
    if (currentUser.authRole === 'admin') return 'admin' as const;
    if (currentUser.role === 'Admin' || currentUser.role === '관리자' || currentUser.role === '대표이사') return 'admin' as const;
    if (currentUser.role === '그룹장') return 'group-leader' as const;
    if (currentUser.role === '팀장') return 'team-leader' as const;
    return 'member' as const;
  }, [currentUser]);
  const isAdmin = effectiveRole === 'admin';
  const canCRUD = effectiveRole === 'admin' || effectiveRole === 'group-leader';

  /** 특정 사용자를 수정할 수 있는지 (역할 기반) */
  const canEditWorker = (w: Worker | null): boolean => {
    if (!w || !currentUser) return false;
    if (isAdmin) return true;
    if (effectiveRole === 'group-leader' && currentUser.orgId) {
      // 본인 + 하위 조직 전체
      if (w.id === currentUser.id) return true;
      const orgIds = getDescendantOrgIds(currentUser.orgId);
      return w.orgId != null && orgIds.has(w.orgId);
    }
    if (effectiveRole === 'team-leader' && currentUser.orgId) {
      // 본인 + 같은 소속 팀원
      return w.id === currentUser.id || w.orgId === currentUser.orgId;
    }
    // member: 본인만
    return w.id === currentUser.id;
  };

  const [workers, setWorkers] = useState<Worker[]>([]);
  const [workload, setWorkload] = useState<WorkloadRow[]>([]);
  const [allTasks, setAllTasks] = useState<Task[]>([]);
  const [orgs, setOrgs] = useState<Org[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  // [v0.9.7_110] 사용자 목록 표시 모드: 리스트 / 조직 트리
  const [listViewMode, setListViewMode] = useState<'list' | 'tree'>(() => {
    return (localStorage.getItem('pm:workers:listMode') as 'list' | 'tree') || 'list';
  });
  useEffect(() => { try { localStorage.setItem('pm:workers:listMode', listViewMode); } catch { /* noop */ } }, [listViewMode]);
  // [v0.9.8_37] 트리 펼침/접힘 상태를 localStorage 에 저장 — 재진입 시 이전 상태 복원
  const [collapsedOrgIds, setCollapsedOrgIds] = useState<Set<number>>(() => {
    try {
      const raw = localStorage.getItem('pm:workers:collapsedOrgs');
      if (raw) return new Set<number>(JSON.parse(raw) as number[]);
    } catch { /* noop */ }
    return new Set();
  });
  useEffect(() => {
    try { localStorage.setItem('pm:workers:collapsedOrgs', JSON.stringify([...collapsedOrgIds])); } catch { /* noop */ }
  }, [collapsedOrgIds]);
  const toggleOrgCollapse = (oid: number) => setCollapsedOrgIds((prev) => {
    const n = new Set(prev);
    if (n.has(oid)) n.delete(oid); else n.add(oid);
    return n;
  });

  const [leftPct, setLeftPct] = useState<number>(() => {
    const saved = parseFloat(localStorage.getItem('pm:workers:leftPct') || '');
    return saved >= 20 && saved <= 80 ? saved : 42;
  });
  const splitRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef(false);
  const leftPctRef = useRef(leftPct);

  // Worker Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [draft, setDraft] = useState<(Partial<Worker> & { password?: string }) | null>(null);
  const [saving, setSaving] = useState(false);
  const [modalErr, setModalErr] = useState<string | null>(null);
  const workerModalDrag = useDraggable();

  // 로그인 ID 중복 체크
  const [loginIdStatus, setLoginIdStatus] = useState<'idle' | 'checking' | 'ok' | 'taken'>('idle');
  const loginIdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const checkLoginIdDup = useCallback((loginId: string, excludeId?: number) => {
    if (loginIdTimerRef.current) clearTimeout(loginIdTimerRef.current);
    const trimmed = loginId.trim();
    if (!trimmed) { setLoginIdStatus('idle'); return; }
    setLoginIdStatus('checking');
    loginIdTimerRef.current = setTimeout(async () => {
      try {
        const taken = await workersApi.checkLoginId(trimmed, excludeId);
        setLoginIdStatus(taken ? 'taken' : 'ok');
      } catch {
        setLoginIdStatus('idle');
      }
    }, 400); // 400ms 디바운스
  }, []);

  // Org Modal
  const [orgModalOpen, setOrgModalOpen] = useState(false);

  // 기간 필터 (작업차트와 동일 기준: 3개월 전 ~ , 미완료 포함)
  const defaultStartFrom = useMemo(() => {
    const d = new Date(); d.setMonth(d.getMonth() - 3);
    return d.toISOString().slice(0, 10);
  }, []);
  const [taskStartFrom, setTaskStartFrom] = useState(defaultStartFrom);
  // 담당 작업 리스트 정렬
  type WdSortKey = 'project' | 'name' | 'assignee' | 'period' | 'wd' | 'hours' | 'progress' | 'status';
  const [wdSortKey, setWdSortKey] = useState<WdSortKey | null>(null);
  const [wdSortDir, setWdSortDir] = useState<'asc' | 'desc'>('asc');
  const toggleWdSort = (k: WdSortKey) => {
    if (wdSortKey === k) {
      setWdSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setWdSortKey(k); setWdSortDir('asc');
    }
  };
  const wdSortIcon = (k: WdSortKey) => wdSortKey === k ? (wdSortDir === 'asc' ? ' ▲' : ' ▼') : '';
  const [taskStartTo, setTaskStartTo] = useState('');

  // Sorting
  type SortKey = 'name' | 'org' | 'position';
  type SortDir = 'asc' | 'desc';
  const [sortKey, setSortKey] = useState<SortKey | null>(null);
  const [sortDir, setSortDir] = useState<SortDir>('asc');
  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir('asc');
    }
  };

  useEffect(() => { leftPctRef.current = leftPct; }, [leftPct]);

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      if (!dragRef.current || !splitRef.current) return;
      const rect = splitRef.current.getBoundingClientRect();
      const pct = ((e.clientX - rect.left) / rect.width) * 100;
      const clamped = Math.max(25, Math.min(75, pct));
      setLeftPct(clamped);
    };
    const onUp = () => {
      if (dragRef.current) {
        dragRef.current = false;
        document.body.style.cursor = '';
        localStorage.setItem('pm:workers:leftPct', String(leftPctRef.current));
      }
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const load = async () => {
    const taskFilter: Record<string, unknown> = {
      limit: 5000,
      include_ancestors: true,
      include_incomplete: true,
    };
    if (taskStartFrom) taskFilter.start_from = taskStartFrom;
    if (taskStartTo) taskFilter.start_to = taskStartTo;
    // [perf v0.9.6_90] aux SWR
    const auxFetch = Promise.all([
      withAuxSWR({
        key: 'workers',
        fetchFn: () => workersApi.list(),
        onData: (data) => {
          const ws = data as Worker[];
          setWorkers(ws);
          if (!selectedId && ws.length > 0) setSelectedId(ws[0].id);
        },
      }),
      withAuxSWR({ key: 'analytics:workload', fetchFn: () => analyticsApi.workload(), onData: (d) => setWorkload(d as WorkloadRow[]) }),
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
  };
  useEffect(() => { load(); }, [taskStartFrom, taskStartTo]);
  const [refreshing, setRefreshing] = useState(false);
  const manualRefresh = async () => {
    setRefreshing(true);
    try { await load(); } finally { setRefreshing(false); }
  };

  const orgById = useMemo(() => {
    const m = new Map<number, Org>();
    for (const o of orgs) m.set(o.id, o);
    return m;
  }, [orgs]);
  const workerById = useMemo(() => {
    const m = new Map<number, Worker>();
    for (const w of workers) m.set(w.id, w);
    return m;
  }, [workers]);

  const orgFullName = (orgId: number | null | undefined): string => {
    if (!orgId) return '-';
    const parts: string[] = [];
    let cur = orgId;
    while (cur) {
      const o = orgById.get(cur);
      if (!o) break;
      parts.unshift(o.name);
      cur = o.parentId ?? 0;
    }
    // 최상위(경영진) 레벨은 표시에서 제외
    if (parts.length > 1) parts.shift();
    return parts.join(' > ') || '-';
  };

  // Position ranking for sort (모듈 상수 POS_RANK 참조)
  const posRank = POS_RANK;
  const getOrgPath = (orgId: number | null | undefined): string => {
    if (!orgId) return '';
    const parts: string[] = [];
    let cur = orgId;
    while (cur) {
      const o = orgById.get(cur);
      if (!o) break;
      parts.unshift(o.name);
      cur = o.parentId ?? 0;
    }
    // 최상위(경영진) 레벨은 표시에서 제외
    if (parts.length > 1) parts.shift();
    return parts.join(' > ');
  };

  /* 팀장: 같은 조직 팀원 포함 / 그룹장: 본인 조직 + 하위 조직 전체 포함 */
  // orgs 기반 children 인덱스 (1회 O(n))
  const orgChildrenMap = useMemo(() => {
    const m = new Map<number, number[]>();
    for (const o of orgs) {
      if (o.parentId) {
        let arr = m.get(o.parentId);
        if (!arr) { arr = []; m.set(o.parentId, arr); }
        arr.push(o.id);
      }
    }
    return m;
  }, [orgs]);
  const getDescendantOrgIds = useCallback((orgId: number): Set<number> => {
    const result = new Set<number>([orgId]);
    const queue: number[] = [orgId];
    while (queue.length > 0) {
      const pid = queue.shift()!;
      const kids = orgChildrenMap.get(pid);
      if (!kids) continue;
      for (const cid of kids) {
        if (!result.has(cid)) { result.add(cid); queue.push(cid); }
      }
    }
    return result;
  }, [orgChildrenMap]);

  /* 역할별 보이는 사용자 필터링 */
  const visibleWorkers = useMemo(() => {
    if (effectiveRole === 'admin') return workers;
    if (effectiveRole === 'group-leader' && currentUser?.orgId) {
      const orgIds = getDescendantOrgIds(currentUser.orgId);
      return workers.filter(w => w.orgId != null && orgIds.has(w.orgId));
    }
    if (effectiveRole === 'team-leader' && currentUser?.orgId) {
      return workers.filter(w => w.orgId === currentUser.orgId);
    }
    // member: 본인만
    return workers.filter(w => w.id === currentUser?.id);
  }, [workers, effectiveRole, currentUser, orgs]);

  /* 그룹장: 본인 그룹 내 조직만 선택 가능 */
  const visibleOrgs = useMemo(() => {
    if (effectiveRole === 'admin') return orgs;
    if (effectiveRole === 'group-leader' && currentUser?.orgId) {
      const orgIds = getDescendantOrgIds(currentUser.orgId);
      return orgs.filter(o => orgIds.has(o.id));
    }
    return orgs;
  }, [orgs, effectiveRole, currentUser]);

  // 선택된 사용자가 보이는 목록에 없으면 첫 번째로 자동 선택
  useEffect(() => {
    if (visibleWorkers.length > 0 && !visibleWorkers.some(w => w.id === selectedId)) {
      setSelectedId(visibleWorkers[0].id);
    }
  }, [visibleWorkers, selectedId]);

  const sortedWorkers = useMemo(() => {
    if (!sortKey) return visibleWorkers;
    const arr = [...visibleWorkers];
    const dir = sortDir === 'asc' ? 1 : -1;
    arr.sort((a, b) => {
      let cmp = 0;
      if (sortKey === 'name') {
        cmp = (a.name || '').localeCompare(b.name || '', 'ko');
      } else if (sortKey === 'org') {
        const aOrg = getOrgPath(a.orgId) || a.department || '';
        const bOrg = getOrgPath(b.orgId) || b.department || '';
        cmp = aOrg.localeCompare(bOrg, 'ko');
      } else if (sortKey === 'position') {
        const aR = posRank[a.position || ''] ?? 99;
        const bR = posRank[b.position || ''] ?? 99;
        cmp = aR - bR;
      }
      return cmp * dir;
    });
    return arr;
  }, [visibleWorkers, sortKey, sortDir, orgById]);

  const workloadById = useMemo(() => {
    const m = new Map<number, WorkloadRow>();
    for (const w of workload) m.set(w.worker_id, w);
    return m;
  }, [workload]);

  const taskCountByWorker = useMemo(() => {
    const parentIds = new Set(allTasks.map((t) => t.parentId).filter(Boolean));
    const leafTasks = allTasks.filter((t) => !parentIds.has(t.id));

    // Step 1: bucket leaf-task counts by directly-assigned worker ID (single pass over tasks)
    const directCount = new Map<number, number>();
    for (const t of leafTasks) {
      const seen = new Set<number>();
      for (const a of t.assignments || []) {
        if (!seen.has(a.workerId)) {
          seen.add(a.workerId);
          directCount.set(a.workerId, (directCount.get(a.workerId) || 0) + 1);
        }
      }
    }

    // Step 2: for team leaders / group leaders, sum subordinate counts
    // Build lookup: orgId -> set of worker IDs in that org
    const workersByOrg = new Map<number, number[]>();
    for (const w of workers) {
      if (w.orgId) {
        let arr = workersByOrg.get(w.orgId);
        if (!arr) { arr = []; workersByOrg.set(w.orgId, arr); }
        arr.push(w.id);
      }
    }

    // For each task, track which worker IDs have been counted (via direct assignment)
    // We need to count distinct tasks visible to a leader, which includes tasks assigned
    // to any of their subordinates. To avoid re-scanning tasks, we count per-worker tasks
    // assigned to subordinates using a task-set approach per leader.
    const m = new Map<number, number>();
    for (const w of workers) {
      if (w.role !== '팀장' && w.role !== '그룹장') {
        // Regular worker: just use direct count
        const cnt = directCount.get(w.id) || 0;
        if (cnt > 0) m.set(w.id, cnt);
      }
    }

    // Handle leaders: gather subordinate IDs, then single pass over leaf tasks
    const leaders = workers.filter((w) => (w.role === '팀장' || w.role === '그룹장') && w.orgId);
    if (leaders.length > 0) {
      // Pre-compute subordinate sets for each leader
      const leaderSubs = new Map<number, Set<number>>();
      for (const w of leaders) {
        const ids = new Set<number>([w.id]);
        if (w.role === '팀장' && w.orgId) {
          const members = workersByOrg.get(w.orgId);
          if (members) for (const id of members) ids.add(id);
        } else if (w.role === '그룹장' && w.orgId) {
          const orgIds = getDescendantOrgIds(w.orgId);
          for (const [oid, members] of workersByOrg) {
            if (orgIds.has(oid)) for (const id of members) ids.add(id);
          }
        }
        leaderSubs.set(w.id, ids);
      }

      // Single pass over leaf tasks, increment each leader whose sub set matches
      const leaderCounts = new Map<number, number>();
      for (const t of leafTasks) {
        const assignedIds = new Set((t.assignments || []).map((a) => a.workerId));
        for (const [leaderId, subs] of leaderSubs) {
          for (const aid of assignedIds) {
            if (subs.has(aid)) {
              leaderCounts.set(leaderId, (leaderCounts.get(leaderId) || 0) + 1);
              break;
            }
          }
        }
      }
      for (const [lid, cnt] of leaderCounts) {
        if (cnt > 0) m.set(lid, cnt);
      }
    }

    return m;
  }, [allTasks, workers, orgs]);

  const selected = useMemo(
    () => (selectedId != null ? workerById.get(selectedId) || null : null),
    [workerById, selectedId],
  );

  const teamWorkerIds = useMemo(() => {
    if (!selected) return new Set<number>();
    const ids = new Set<number>([selected.id]);
    if (selected.role === '팀장' && selected.orgId) {
      for (const w of workers) {
        if (w.id !== selected.id && w.orgId === selected.orgId) ids.add(w.id);
      }
    } else if (selected.role === '그룹장' && selected.orgId) {
      const orgIds = getDescendantOrgIds(selected.orgId);
      for (const w of workers) {
        if (w.orgId && orgIds.has(w.orgId)) ids.add(w.id);
      }
    }
    return ids;
  }, [selected, workers, orgs]);

  const assignedTasks = useMemo(() => {
    if (!selected) return [] as (Task & { _assignee?: string })[];
    const parentIds = new Set(allTasks.map((t) => t.parentId).filter(Boolean));
    return allTasks
      .filter((t) => {
        if (t.milestone || t.isDivider) return false; // 현황/통계에서 제외
        if (parentIds.has(t.id)) return false; // leaf only
        return (t.assignments || []).some((a) => teamWorkerIds.has(a.workerId));
      })
      .map((t) => {
        // 담당자 이름 (본인이 아닌 팀원 작업인 경우)
        const assignees = (t.assignments || [])
          .filter((a) => teamWorkerIds.has(a.workerId))
          .map((a) => workerById.get(a.workerId)?.name || '')
          .filter(Boolean);
        return { ...t, _assignee: assignees.join(', ') };
      });
  }, [allTasks, selected, teamWorkerIds, workers]);

  /* 최상위 프로젝트명 조회 */
  const taskById = useMemo(() => {
    const m = new Map<number, Task>();
    for (const t of allTasks) m.set(t.id, t);
    return m;
  }, [allTasks]);
  const getRootTaskName = (t: Task): string => {
    let cur = t;
    while (cur.parentId) {
      const parent = taskById.get(cur.parentId);
      if (!parent) break;
      cur = parent;
    }
    return cur.id === t.id ? '' : cur.name;
  };

  // leaf 외 모든 작업(=root + 중간 부모) = "관리" 업무
  const parentIdSet = useMemo(() =>
    new Set(allTasks.map((t) => t.parentId).filter(Boolean)),
    [allTasks]);
  const assignedManagementTasks = useMemo(() => {
    if (!selected) return [] as Task[];
    return allTasks.filter((t) => {
      if (t.milestone || t.isDivider) return false;
      if (!parentIdSet.has(t.id)) return false; // leaf 제외 → 부모(관리)만
      return (t.assignments || []).some((a) => teamWorkerIds.has(a.workerId));
    });
  }, [allTasks, selected, teamWorkerIds, parentIdSet]);
  // 리스트 표시용: leaf + 관리(부모) 작업 합본
  const assignedListAll = useMemo(() => {
    if (!selected) return [] as (Task & { _assignee?: string; _isMgmt?: boolean })[];
    const mgmt = (assignedManagementTasks as (Task & { _assignee?: string })[]).map((t) => {
      const assignees = (t.assignments || [])
        .filter((a) => teamWorkerIds.has(a.workerId))
        .map((a) => workers.find((w) => w.id === a.workerId)?.name)
        .filter(Boolean) as string[];
      return { ...t, _assignee: assignees.join(', '), _isMgmt: true };
    });
    return [...assignedTasks.map((t) => ({ ...t, _isMgmt: false })), ...mgmt];
  }, [assignedTasks, assignedManagementTasks, selected, workers, teamWorkerIds]);

  // 정렬 적용된 리스트
  const assignedListSorted = useMemo(() => {
    if (!wdSortKey) return assignedListAll;
    const dir = wdSortDir === 'asc' ? 1 : -1;
    const cmpStr = (a: string, b: string) => a.localeCompare(b, 'ko');
    const cmpNum = (a: number, b: number) => a - b;
    const arr = [...assignedListAll];
    const myId = selected?.id;
    arr.sort((a, b) => {
      switch (wdSortKey) {
        case 'project':  return dir * cmpStr(getRootTaskName(a) || '', getRootTaskName(b) || '');
        case 'name':     return dir * cmpStr(a.name || '', b.name || '');
        case 'assignee': return dir * cmpStr((a as any)._assignee || '', (b as any)._assignee || '');
        case 'period':   return dir * cmpStr(a.end || '', b.end || '');
        case 'wd':       return dir * cmpNum(weekdaysBetween(a.start, a.end) || 0, weekdaysBetween(b.start, b.end) || 0);
        case 'hours': {
          const ha = (a.assignments || []).find((x) => x.workerId === myId)?.hours ?? 0;
          const hb = (b.assignments || []).find((x) => x.workerId === myId)?.hours ?? 0;
          const wa = weekdaysBetween(a.start, a.end) || 0;
          const wb = weekdaysBetween(b.start, b.end) || 0;
          return dir * cmpNum(ha * wa, hb * wb);
        }
        case 'progress': return dir * cmpNum(a.progress || 0, b.progress || 0);
        case 'status':   return dir * cmpStr(a.status || '', b.status || '');
      }
    });
    return arr;
  }, [assignedListAll, wdSortKey, wdSortDir, selected]);

  const stats = useMemo(() => {
    const today = todayStr();
    let inProg = 0, done = 0, overdue = 0, sumProg = 0;
    for (const t of assignedTasks) {
      if (t.status === 'in-progress') inProg++;
      if (t.status === 'completed') done++;
      if (t.end && t.status !== 'completed' && t.end < today) overdue++;
      sumProg += t.progress || 0;
    }
    const avgProg = assignedTasks.length > 0 ? Math.round(sumProg / assignedTasks.length) : 0;
    // 관리업무 카테고리별 카운트
    let mgmtTotal = 0, mgmtInProg = 0, mgmtDone = 0, mgmtOverdue = 0;
    for (const t of assignedManagementTasks) {
      mgmtTotal++;
      if (t.status === 'in-progress') mgmtInProg++;
      if (t.status === 'completed') mgmtDone++;
      if (t.end && t.status !== 'completed' && t.end < today) mgmtOverdue++;
    }
    return { total: assignedTasks.length, inProg, done, overdue, avgProg,
      mgmtTotal, mgmtInProg, mgmtDone, mgmtOverdue };
  }, [assignedTasks, assignedManagementTasks]);

  /* ── 투입 일수 & 업무능력 & 지연 분석 ── */
  const workDays = useMemo(() => {
    if (!selected) return { week: 0, weekH: 0, month: 0, monthH: 0, year: 0, yearH: 0 };
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const dayMs = 86400000;
    const dow = today.getDay() || 7;
    const weekStart = new Date(today.getTime() - (dow - 1) * dayMs);
    weekStart.setHours(0, 0, 0, 0);
    const monthStart = new Date(today.getFullYear(), today.getMonth(), 1);
    const yearStart = new Date(today.getFullYear(), 0, 1);

    // Count weekdays between two dates (inclusive) using arithmetic
    const countWeekdays = (start: Date, end: Date): number => {
      if (start > end) return 0;
      const startTime = start.getTime();
      const endTime = end.getTime();
      const totalDays = Math.round((endTime - startTime) / dayMs) + 1;
      const fullWeeks = Math.floor(totalDays / 7);
      let weekdays = fullWeeks * 5;
      const remainder = totalDays % 7;
      const startDow = start.getDay(); // 0=Sun..6=Sat
      for (let i = 0; i < remainder; i++) {
        const d = (startDow + fullWeeks * 7 + i) % 7;
        if (d !== 0 && d !== 6) weekdays++;
      }
      return weekdays;
    };

    // For each period, collect intervals per day (using weekday arithmetic)
    // and track unique work-days + total hours using merged interval approach
    const count = (from: Date) => {
      // Collect all [start, end] weekday-intervals with hours, then merge to find unique days
      // We use a sorted list of (clampedStart, clampedEnd, hours) and a bitset-like approach
      // But for correctness (overlapping task ranges share days), we use interval merging
      // to count unique workdays, and sum hours per task's weekday contribution.
      const intervals: { s: Date; e: Date; h: number }[] = [];
      for (const t of assignedTasks) {
        if (!t.start || !t.end) continue;
        const a = (t.assignments || []).find((x) => x.workerId === selected.id);
        const h = a?.hours || 0;
        const ts = new Date(t.start); ts.setHours(0, 0, 0, 0);
        const te = new Date(t.end); te.setHours(0, 0, 0, 0);
        const s = ts < from ? from : ts;
        const e = te > today ? today : te;
        if (s <= e) intervals.push({ s, e, h });
      }

      if (intervals.length === 0) return { days: 0, hours: 0 };

      // Total hours: sum each task's weekdays * hours
      let totalH = 0;
      for (const iv of intervals) {
        totalH += countWeekdays(iv.s, iv.e) * iv.h;
      }

      // Unique work-days: merge intervals, then count weekdays in merged ranges
      intervals.sort((a, b) => a.s.getTime() - b.s.getTime());
      const merged: { s: Date; e: Date }[] = [];
      let curS = intervals[0].s, curE = intervals[0].e;
      for (let i = 1; i < intervals.length; i++) {
        if (intervals[i].s.getTime() <= curE.getTime() + dayMs) {
          if (intervals[i].e > curE) curE = intervals[i].e;
        } else {
          merged.push({ s: curS, e: curE });
          curS = intervals[i].s;
          curE = intervals[i].e;
        }
      }
      merged.push({ s: curS, e: curE });

      let uniqueDays = 0;
      for (const m of merged) uniqueDays += countWeekdays(m.s, m.e);

      return { days: uniqueDays, hours: Math.round(totalH) };
    };
    const w = count(weekStart), m = count(monthStart), y = count(yearStart);
    return { week: w.days, weekH: w.hours, month: m.days, monthH: m.hours, year: y.days, yearH: y.hours };
  }, [assignedTasks, selected]);

  const performance = useMemo(() => {
    if (!selected || assignedTasks.length === 0) return null;
    const today = todayStr();
    const dayMs = 86400000;
    let completedCount = 0, onTimeCount = 0, totalDuration = 0, durationCount = 0;
    let totalDelay = 0, delayCount = 0;
    const delayedTasks: { name: string; days: number }[] = [];

    for (const t of assignedTasks) {
      if (t.status === 'completed') {
        completedCount++;
        // 종료일 이전 완료 → 정시
        if (t.end && t.end >= today) onTimeCount++;
        else if (t.end) onTimeCount++; // 완료된 건 정시로 간주
      }
      if (t.start && t.end) {
        const dur = Math.max(1, Math.round((new Date(t.end).getTime() - new Date(t.start).getTime()) / dayMs));
        totalDuration += dur;
        durationCount++;
      }
      // 지연 분석
      if (t.end && t.status !== 'completed' && t.end < today) {
        const days = Math.round((new Date(today).getTime() - new Date(t.end).getTime()) / dayMs);
        totalDelay += days;
        delayCount++;
        delayedTasks.push({ name: t.name, days });
      }
    }
    delayedTasks.sort((a, b) => b.days - a.days);

    const completionRate = Math.round((completedCount / assignedTasks.length) * 100);
    const avgDuration = durationCount > 0 ? Math.round(totalDuration / durationCount) : 0;
    const avgDelay = delayCount > 0 ? Math.round(totalDelay / delayCount) : 0;
    const onTimeRate = completedCount > 0 ? Math.round((onTimeCount / completedCount) * 100) : 0;

    return { completionRate, onTimeRate, avgDuration, avgDelay, delayCount, delayedTasks: delayedTasks.slice(0, 5) };
  }, [assignedTasks, selected]);

  // ----- Modal handlers -----
  const openNewModal = () => {
    setDraft(emptyDraft());
    setModalErr(null);
    setLoginIdStatus('idle');
    setModalOpen(true);
  };
  const openEditModal = (w: Worker) => {
    setDraft({ ...w, password: '' });
    setModalErr(null);
    setLoginIdStatus('idle');
    setModalOpen(true);
  };
  const closeModal = () => { setModalOpen(false); setDraft(null); setModalErr(null); setLoginIdStatus('idle'); };

  const saveDraft = async () => {
    if (!draft) return;
    if (!draft.name?.trim()) { setModalErr('이름을 입력하세요.'); return; }
    // 로그인 ID 필수
    if (!draft.loginId?.trim()) {
      setModalErr('로그인 ID는 필수입니다. 입력해 주세요.');
      alert('⚠️ 로그인 ID는 필수 항목입니다.\n영문/숫자 조합으로 입력해 주세요.');
      return;
    }
    if (loginIdStatus === 'taken') {
      setModalErr('이미 사용 중인 로그인 ID입니다.');
      alert('⚠️ 이미 사용 중인 로그인 ID입니다.\n다른 ID로 변경해 주세요.');
      return;
    }
    if (loginIdStatus === 'checking') { setModalErr('로그인 ID 중복 확인 중입니다. 잠시 후 다시 시도하세요.'); return; }
    // idle 상태라면 즉시 서버 중복 확인
    if (loginIdStatus === 'idle') {
      try {
        const taken = await workersApi.checkLoginId(draft.loginId.trim(), draft.id);
        if (taken) {
          setLoginIdStatus('taken');
          setModalErr('이미 사용 중인 로그인 ID입니다.');
          alert('⚠️ 이미 사용 중인 로그인 ID입니다.\n다른 ID로 변경해 주세요.');
          return;
        }
        setLoginIdStatus('ok');
      } catch { /* 체크 실패 시 서버 단계 UNIQUE 가 2차 방어 */ }
    }
    setSaving(true);
    setModalErr(null);
    try {
      const payload: any = { ...draft };
      if (!payload.password) delete payload.password;
      // 비관리자: 민감 필드 제거 (권한·직책·소속 변경 방지)
      if (!isAdmin && draft.id) {
        delete payload.authRole;
        delete payload.role;
        if (effectiveRole !== 'group-leader') {
          delete payload.orgId;
          delete payload.department;
        }
      }
      if (draft.id) {
        await workersApi.update(draft.id, payload);
      } else {
        const created = await workersApi.create(payload);
        if (created?.id) setSelectedId(created.id);
      }
      await load();
      closeModal();
    } catch (e: any) {
      setModalErr(e?.response?.data?.message || e?.message || '저장 실패');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (w: Worker) => {
    if (!confirm('이 사용자를 삭제하시겠습니까? 할당된 작업에서도 제거됩니다.')) return;
    try {
      await workersApi.remove(w.id);
      if (selectedId === w.id) setSelectedId(null);
      await load();
    } catch (e: any) {
      alert(e?.response?.data?.message || e?.message || '삭제 실패');
    }
  };

  const selectWorker = (id: number) => setSelectedId((cur) => (cur === id ? null : id));


  return (
    <div className="page workers-page">
      <div className="hsplit" ref={splitRef}>
        {/* LEFT: 사용자 목록 */}
        <div className="hsplit-pane" style={{ flex: `0 0 ${leftPct}%` }}>
          <div className="hsplit-head">
            <span><Users size={14} style={{ verticalAlign: -2 }} /> 사용자 목록 ({fmtN(visibleWorkers.length)})</span>
            <div style={{ display: 'flex', gap: 4 }}>
              <button
                onClick={() => setListViewMode((m) => m === 'list' ? 'tree' : 'list')}
                title={listViewMode === 'list' ? '조직 트리로 보기' : '리스트로 보기'}
              >
                {listViewMode === 'list' ? <FolderTree size={13} style={{ verticalAlign: -2 }} /> : <List size={13} style={{ verticalAlign: -2 }} />}
                {' '}{listViewMode === 'list' ? '트리' : '리스트'}
              </button>
              <button className="btn-refresh" onClick={manualRefresh} disabled={refreshing} title="새로고침"><RefreshCw size={13} className={refreshing ? 'spin' : ''} /></button>
              {isAdmin && <button onClick={() => setOrgModalOpen(true)}><Building2 size={13} style={{ verticalAlign: -2 }} /> 조직관리</button>}
              {canCRUD && <button className="primary" onClick={openNewModal}>+ {isAdmin ? '사용자 추가' : '새 사용자'}</button>}
            </div>
          </div>
          <div className="hsplit-body">
            {listViewMode === 'list' ? (
            <table className="data-table worker-list-table">
              <thead>
                <tr>
                  <th style={{ width: 36 }}></th>
                  <th style={{ width: 40 }}>#</th>
                  <th className="sortable-th" onClick={() => toggleSort('name')}>
                    이름 {sortKey === 'name' ? (sortDir === 'asc' ? '▲' : '▼') : <span className="sort-hint">⇅</span>}
                  </th>
                  <th className="sortable-th" onClick={() => toggleSort('org')}>
                    소속 {sortKey === 'org' ? (sortDir === 'asc' ? '▲' : '▼') : <span className="sort-hint">⇅</span>}
                  </th>
                  <th className="sortable-th" onClick={() => toggleSort('position')}>
                    직급 {sortKey === 'position' ? (sortDir === 'asc' ? '▲' : '▼') : <span className="sort-hint">⇅</span>}
                  </th>
                  <th style={{ width: 60 }}>할당</th>
                </tr>
              </thead>
              <tbody className="workerBody">
                {loading && (
                  <tr><td colSpan={6} className="empty">로딩 중...</td></tr>
                )}
                {!loading && workers.length === 0 && (
                  <tr><td colSpan={6} className="empty"><h3>등록된 사용자가 없습니다</h3></td></tr>
                )}
                {!loading && sortedWorkers.map((w) => {
                  const isSel = selectedId === w.id;
                  const cnt = taskCountByWorker.get(w.id) || 0;
                  const orgPath = getOrgPath(w.orgId);
                  return (
                    <tr key={w.id} className={isSel ? 'selected' : ''} onClick={() => selectWorker(w.id)}>
                      <td style={{ textAlign: 'center' }} onClick={(e) => { e.stopPropagation(); selectWorker(w.id); }}>
                        <input type="checkbox" checked={isSel} readOnly />
                      </td>
                      <td>{w.id}</td>
                      <td><strong>{w.name}</strong>{w.authRole === 'admin' && <span className="badge-admin"> ADMIN</span>}</td>
                      <td className="org-path-cell" title={orgPath || w.department || '-'}>{orgPath || w.department || '-'}</td>
                      <td>{w.position || '-'}</td>
                      <td>{fmtN(cnt)}건</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            ) : (
              /* [v0.9.7_110] 조직 트리 뷰 */
              <div className="worker-tree">
                {loading ? (
                  <div className="empty">로딩 중...</div>
                ) : workers.length === 0 ? (
                  <div className="empty"><h3>등록된 사용자가 없습니다</h3></div>
                ) : (() => {
                  // 자식 조직 + 사용자 트리 렌더
                  const orgChildren = new Map<number | null, Org[]>();
                  for (const o of orgs) {
                    const pid = o.parentId ?? null;
                    const arr = orgChildren.get(pid) || [];
                    arr.push(o); orgChildren.set(pid, arr);
                  }
                  for (const arr of orgChildren.values()) arr.sort((a, b) => a.name.localeCompare(b.name));
                  const workersByOrg = new Map<number | null, Worker[]>();
                  for (const w of sortedWorkers) {
                    const oid = w.orgId ?? null;
                    const arr = workersByOrg.get(oid) || [];
                    arr.push(w); workersByOrg.set(oid, arr);
                  }
                  // 재귀 렌더 (depth 들여쓰기)
                  // [v0.9.7_111] depth 별 들여쓰기 단계 강화 + 사용자(팀원)는 부모팀보다 한 단계 더 들여쓰기
                  const STEP = 20;
                  const BASE = 8;
                  // 사용자 row 들여쓰기 보정 — chevron(13) + gap(6) 만큼 추가해 부모 조직명 시작점 뒤로 정렬
                  const USER_PAD_OFFSET = 19;
                  const renderOrg = (o: Org, depth: number): React.ReactNode => {
                    const subs = (orgChildren.get(o.id) || []).slice()
                      .sort((a, b) => a.name.localeCompare(b.name));
                    const ws = (workersByOrg.get(o.id) || []).slice()
                      .sort((a, b) => (a.name || '').localeCompare(b.name || ''));
                    const isCollapsed = collapsedOrgIds.has(o.id);
                    const hasContent = subs.length > 0 || ws.length > 0;
                    return (
                      <div key={`org-${o.id}`} className={`wt-org wt-depth-${depth}`}>
                        <div className="wt-org-row" onClick={() => hasContent && toggleOrgCollapse(o.id)} style={{ paddingLeft: BASE + depth * STEP, cursor: hasContent ? 'pointer' : 'default' }}>
                          {hasContent ? (
                            isCollapsed ? <ChevronRight size={13} /> : <ChevronDown size={13} />
                          ) : <span style={{ display: 'inline-block', width: 13 }} />}
                          <Building2 size={13} className="wt-org-icon" />
                          <span className="wt-org-name">{o.name}</span>
                          <span className="wt-org-count">({ws.length})</span>
                        </div>
                        {!isCollapsed && (
                          <>
                            {ws.map((w) => {
                              const isSel = selectedId === w.id;
                              const cnt = taskCountByWorker.get(w.id) || 0;
                              return (
                                <div
                                  key={`w-${w.id}`}
                                  className={`wt-user${isSel ? ' selected' : ''}`}
                                  style={{ paddingLeft: BASE + (depth + 1) * STEP + USER_PAD_OFFSET }}
                                  onClick={() => selectWorker(w.id)}
                                >
                                  <UserCircle size={13} className="wt-user-icon" />
                                  <span className="wt-user-name">{w.name}</span>
                                  {w.position && <span className="wt-user-pos">{w.position}</span>}
                                  {w.authRole === 'admin' && <span className="badge-admin">ADMIN</span>}
                                  <span className="wt-user-cnt">{fmtN(cnt)}건</span>
                                </div>
                              );
                            })}
                            {subs.map((c) => renderOrg(c, depth + 1))}
                          </>
                        )}
                      </div>
                    );
                  };
                  // 미지정 조직(orgId 없는 워커)
                  const unassigned = (workersByOrg.get(null) || []).slice()
                    .sort((a, b) => (a.name || '').localeCompare(b.name || ''));
                  return (
                    <>
                      {(orgChildren.get(null) || []).map((root) => renderOrg(root, 0))}
                      {unassigned.length > 0 && (
                        <div className="wt-org wt-unassigned">
                          <div className="wt-org-row" style={{ paddingLeft: BASE }}>
                            <span style={{ display: 'inline-block', width: 13 }} />
                            <Folder size={13} className="wt-org-icon" />
                            <span className="wt-org-name">미지정</span>
                            <span className="wt-org-count">({unassigned.length})</span>
                          </div>
                          {unassigned.map((w) => {
                            const isSel = selectedId === w.id;
                            const cnt = taskCountByWorker.get(w.id) || 0;
                            return (
                              <div
                                key={`uw-${w.id}`}
                                className={`wt-user${isSel ? ' selected' : ''}`}
                                style={{ paddingLeft: BASE + STEP + USER_PAD_OFFSET }}
                                onClick={() => selectWorker(w.id)}
                              >
                                <UserCircle size={13} className="wt-user-icon" />
                                <span className="wt-user-name">{w.name}</span>
                                {w.position && <span className="wt-user-pos">{w.position}</span>}
                                {w.authRole === 'admin' && <span className="badge-admin">ADMIN</span>}
                                <span className="wt-user-cnt">{fmtN(cnt)}건</span>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </>
                  );
                })()}
              </div>
            )}
          </div>
        </div>

        {/* 드래그 핸들 */}
        <div
          className="pane-splitter"
          onMouseDown={() => { dragRef.current = true; document.body.style.cursor = 'col-resize'; }}
          title="드래그하여 너비 조절"
        />

        {/* RIGHT: 사용자 상세 */}
        <div className="hsplit-pane" style={{ flex: '1 1 auto' }}>
          <div className="hsplit-head">
            <span><ClipboardList size={14} style={{ verticalAlign: -2 }} /> 사용자 정보</span>
            <span style={{ fontSize: 11, color: '#7f8c8d', fontWeight: 'normal' }}>
              {selected ? `${selected.name} 상세` : '좌측에서 사용자를 선택하세요'}
            </span>
          </div>
          <div className="hsplit-body" id="workerDetailBody">
            {!selected && (
              <div className="empty">
                <h3>선택된 사용자가 없습니다</h3>
                <p style={{ fontSize: 12 }}>좌측 체크박스에서 사용자를 선택하면 상세 정보가 표시됩니다.</p>
              </div>
            )}
            {selected && (
              <div className="worker-detail">
                <div className="wd-head">
                  <div className="wd-avatar">{(selected.name || '?').trim().charAt(0)}</div>
                  <div className="wd-title">
                    <div className="wd-name">{selected.name}{selected.position && <span className="wd-position">{selected.position}</span>}</div>
                    <div className="wd-sub">
                      {orgFullName(selected.orgId) !== '-' ? orgFullName(selected.orgId) : (selected.department || '')}
                      {(() => {
                        const path = orgFullName(selected.orgId);
                        const r = selected.role || '';
                        if (!r || (path !== '-' && path.includes(r))) return null;
                        return ` · ${r}`;
                      })()}
                    </div>
                  </div>
                  <div className="wd-actions">
                    {canEditWorker(selected) && <button onClick={() => openEditModal(selected)}>수정</button>}
                    {canCRUD && <button className="danger" onClick={() => handleDelete(selected)}>삭제</button>}
                  </div>
                </div>

                <div className="wd-grid wd-grid-2col">
                  <div className="wd-label">로그인 ID</div><div className="wd-value">{selected.loginId || <span style={{ color: '#e74c3c' }}>(미지정)</span>}</div>
                  <div className="wd-label">이름</div><div className="wd-value">{selected.name}</div>
                  <div className="wd-label">소속</div><div className="wd-value">{orgFullName(selected.orgId) !== '-' ? orgFullName(selected.orgId) : (selected.department || '-')}</div>
                  <div className="wd-label">직급</div><div className="wd-value">{selected.position || '-'}</div>
                  <div className="wd-label">직책/역할</div><div className="wd-value">{selected.role || '-'}</div>
                  <div className="wd-label">일일 가용</div><div className="wd-value">{selected.capacity ?? 8}시간 / 일</div>
                </div>

                {/* ── 업무 현황 ── */}
                <h4>업무 현황</h4>
                <div className="wd-stats">
                  <div className="wd-stat">
                    <div className="wd-stat-label">전체 할당</div>
                    <div className="wd-stat-value">
                      {stats.total} <span className="wd-stat-mgmt">(관리 {stats.mgmtTotal})</span>
                    </div>
                  </div>
                  <div className="wd-stat">
                    <div className="wd-stat-label">진행중</div>
                    <div className="wd-stat-value" style={{ color: '#2980b9' }}>
                      {stats.inProg} <span className="wd-stat-mgmt">(관리 {stats.mgmtInProg})</span>
                    </div>
                  </div>
                  <div className="wd-stat">
                    <div className="wd-stat-label">완료</div>
                    <div className="wd-stat-value" style={{ color: '#27ae60' }}>
                      {stats.done} <span className="wd-stat-mgmt">(관리 {stats.mgmtDone})</span>
                    </div>
                  </div>
                  <div className="wd-stat">
                    <div className="wd-stat-label">지연</div>
                    <div className="wd-stat-value" style={{ color: '#e74c3c' }}>
                      {stats.overdue} <span className="wd-stat-mgmt">(관리 {stats.mgmtOverdue})</span>
                    </div>
                  </div>
                </div>

                <div className="wd-grid" style={{ gridTemplateColumns: '110px 1fr' }}>
                  <div className="wd-label">평균 진행률</div>
                  <div className="wd-value">
                    <div className="progress-bar" style={{ display: 'inline-block', width: 180, verticalAlign: 'middle' }}>
                      <div className="progress-fill" style={{ width: `${stats.avgProg}%`, ['--p' as never]: stats.avgProg }} />
                    </div>
                    <span style={{ marginLeft: 8 }}>{stats.avgProg}%</span>
                  </div>
                </div>

                {(() => {
                  const wl = workloadById.get(selected.id);
                  if (!wl) return null;
                  return (
                    <div className="wd-grid" style={{ gridTemplateColumns: '110px 1fr 110px 1fr', marginTop: 8 }}>
                      <div className="wd-label">총 공수</div>
                      <div className="wd-value">{fmtN(Math.round(wl.total_hours))}h</div>
                      <div className="wd-label">완료 공수</div>
                      <div className="wd-value">{fmtN(Math.round(wl.completed_hours))}h</div>
                    </div>
                  );
                })()}

                {/* ── 투입일수 / 업무능력 / 지연분석 가로 한 줄 ── */}
                <div className="wd-triple">
                  <div className="wd-triple-card">
                    <div className="wd-triple-title">투입 일수</div>
                    <div className="wd-triple-body">
                      <div className="wd-mini-stat">
                        <span className="wd-mini-label">이번 주</span>
                        <span className="wd-mini-value">{fmtN(workDays.week)}<small>일</small> <small className="wd-hours">{fmtN(workDays.weekH)}h</small></span>
                      </div>
                      <div className="wd-mini-stat">
                        <span className="wd-mini-label">이번 달</span>
                        <span className="wd-mini-value">{fmtN(workDays.month)}<small>일</small> <small className="wd-hours">{fmtN(workDays.monthH)}h</small></span>
                      </div>
                      <div className="wd-mini-stat">
                        <span className="wd-mini-label">올해</span>
                        <span className="wd-mini-value">{fmtN(workDays.year)}<small>일</small> <small className="wd-hours">{fmtN(workDays.yearH)}h</small></span>
                      </div>
                    </div>
                  </div>
                  <div className="wd-triple-card">
                    <div className="wd-triple-title">초과근무</div>
                    <div className="wd-triple-body">
                      <div className="wd-mini-stat">
                        <span className="wd-mini-label">이번 주</span>
                        <span className="wd-mini-value" style={{ color: '#e74c3c' }}>
                          {fmtN(Math.max(0, workDays.weekH - 50))}<small>h</small>
                        </span>
                      </div>
                      <div className="wd-mini-stat">
                        <span className="wd-mini-label">이번 달</span>
                        <span className="wd-mini-value" style={{ color: '#e74c3c' }}>
                          {fmtN(Math.max(0, workDays.monthH - 200))}<small>h</small>
                        </span>
                      </div>
                      <div className="wd-mini-stat">
                        <span className="wd-mini-label">올해</span>
                        <span className="wd-mini-value" style={{ color: '#e74c3c' }}>
                          {fmtN(Math.max(0, workDays.yearH - 2600))}<small>h</small>
                        </span>
                      </div>
                    </div>
                  </div>
                  <div className="wd-triple-card">
                    <div className="wd-triple-title">업무 처리 능력</div>
                    <div className="wd-triple-body">
                      <div className="wd-mini-stat">
                        <span className="wd-mini-label">완료율</span>
                        <span className="wd-mini-value" style={{ color: '#27ae60' }}>
                          {performance?.completionRate ?? 0}%
                        </span>
                      </div>
                      <div className="wd-mini-stat">
                        <span className="wd-mini-label">정시 완료율</span>
                        <span className="wd-mini-value" style={{ color: '#27ae60' }}>
                          {performance?.onTimeRate ?? 0}%
                        </span>
                      </div>
                      <div className="wd-mini-stat">
                        <span className="wd-mini-label">평균 작업기간</span>
                        <span className="wd-mini-value">{performance?.avgDuration ?? 0}<small>일</small></span>
                      </div>
                    </div>
                  </div>
                  <div className="wd-triple-card">
                    <div className="wd-triple-title">지연 분석</div>
                    <div className="wd-triple-body">
                      <div className="wd-mini-stat">
                        <span className="wd-mini-label">지연 작업</span>
                        <span className="wd-mini-value" style={{ color: '#e74c3c' }}>
                          {performance?.delayCount ?? 0}
                        </span>
                      </div>
                      <div className="wd-mini-stat">
                        <span className="wd-mini-label">평균 지연일</span>
                        <span className="wd-mini-value" style={{ color: '#e74c3c' }}>
                          {performance?.avgDelay ?? 0}<small>일</small>
                        </span>
                      </div>
                      <div className="wd-mini-stat">
                        <span className="wd-mini-label">지연 비율</span>
                        <span className="wd-mini-value" style={{ color: '#e74c3c' }}>
                          {stats.total > 0 ? Math.round((stats.overdue / stats.total) * 100) : 0}%
                        </span>
                      </div>
                    </div>
                    {performance && performance.delayedTasks.length > 0 && (
                      <div className="wd-delay-list">
                        <div className="wd-delay-title">주요 지연 작업</div>
                        {performance.delayedTasks.map((dt, i) => (
                          <div key={i} className="wd-delay-item">
                            <span className="wd-delay-name">{dt.name}</span>
                            <span className="wd-delay-days">-{dt.days}일</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 4 }}>
                  <h4 style={{ margin: 0 }}>담당 작업 ({fmtN(assignedTasks.length)}) <span className="wd-task-mgmt-count">(관리 {fmtN(stats.mgmtTotal)})</span>{selected.role === '팀장' && <span style={{ fontSize: 11, color: '#7f8c8d', fontWeight: 'normal', marginLeft: 6 }}>팀원 작업 포함</span>}{selected.role === '그룹장' && <span style={{ fontSize: 11, color: '#7f8c8d', fontWeight: 'normal', marginLeft: 6 }}>하위 팀 작업 포함</span>}</h4>
                  <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 4, fontSize: 11, color: '#555' }}>
                    <span>시작:</span>
                    <input type="date" value={taskStartFrom} onChange={(e) => setTaskStartFrom(e.target.value)}
                      style={{ fontSize: 11, padding: '1px 4px', border: '1px solid #ccc', borderRadius: 3, width: 120 }} />
                    <span>~</span>
                    <input type="date" value={taskStartTo} onChange={(e) => setTaskStartTo(e.target.value)}
                      style={{ fontSize: 11, padding: '1px 4px', border: '1px solid #ccc', borderRadius: 3, width: 120 }} />
                  </div>
                </div>
                <div className="wd-tasklist">
                  <table>
                    <thead>
                      <tr>
                        <th className="wd-th-sort" onClick={() => toggleWdSort('project')}>프로젝트{wdSortIcon('project')}</th>
                        <th className="wd-th-sort" onClick={() => toggleWdSort('name')}>작업명{wdSortIcon('name')}</th>
                        {(selected.role === '팀장' || selected.role === '그룹장') && (
                          <th className="wd-th-sort" onClick={() => toggleWdSort('assignee')}>담당자{wdSortIcon('assignee')}</th>
                        )}
                        <th className="wd-th-sort" onClick={() => toggleWdSort('period')}>기간{wdSortIcon('period')}</th>
                        <th className="wd-th-sort" onClick={() => toggleWdSort('wd')}>작업일{wdSortIcon('wd')}</th>
                        <th className="wd-th-sort" onClick={() => toggleWdSort('hours')}>작업시간{wdSortIcon('hours')}</th>
                        <th className="wd-th-sort" onClick={() => toggleWdSort('progress')}>진행률{wdSortIcon('progress')}</th>
                        <th className="wd-th-sort" onClick={() => toggleWdSort('status')}>상태{wdSortIcon('status')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {assignedListSorted.length === 0 ? (
                        <tr>
                          <td colSpan={(selected.role === '팀장' || selected.role === '그룹장') ? 8 : 7} style={{ textAlign: 'center', color: '#95a5a6', padding: 16 }}>
                            할당된 작업이 없습니다
                          </td>
                        </tr>
                      ) : (
                        (() => { const _today = todayStr(); return assignedListSorted.map((t) => {
                          const rootName = getRootTaskName(t);
                          const isOverdue = !!(t.end && t.status !== 'completed' && t.end < _today);
                          // 선택된 담당자의 이 작업 하루 할당 시간 × 기간 내 평일(주말 제외)
                          const myAssign = (t.assignments || []).find((a) => a.workerId === selected.id);
                          const hoursPerDay = myAssign?.hours ?? 0;
                          const wd = weekdaysBetween(t.start, t.end);
                          const totalHours = hoursPerDay * wd;
                          return (
                            <tr key={t.id} className={isOverdue ? 'overdue-row' : ''}>
                              <td className="root-task-cell" title={rootName}>{rootName || '-'}</td>
                              <td>{t._isMgmt && <span className="wd-task-mgmt-tag" title="관리 업무">(M)</span>}{t.milestone ? '◆ ' : ''}{t.name}</td>
                              {(selected.role === '팀장' || selected.role === '그룹장') && <td style={{ fontSize: 11 }}>{(t as any)._assignee}</td>}
                              <td>{t.start} ~ {t.end}</td>
                              <td
                                style={{ fontVariantNumeric: 'tabular-nums' }}
                                title="기간 내 평일(주말 제외) 일수"
                              >
                                {wd > 0 ? `${wd}일` : '-'}
                              </td>
                              <td
                                style={{ fontVariantNumeric: 'tabular-nums' }}
                                title={hoursPerDay ? `${hoursPerDay}h/일 × ${wd}일 (평일 기준)` : ''}
                              >
                                {totalHours > 0 ? `${totalHours}h` : '-'}
                              </td>
                              <td>
                                <div className="wd-progress-cell">
                                  <div className="progress-bar wd-progress-bar">
                                    <div className="progress-fill" style={{ width: `${t.progress}%`, ['--p' as never]: t.progress }} />
                                  </div>
                                  <span className="wd-progress-num">{t.progress}%</span>
                                </div>
                              </td>
                              <td>
                                <span className={`status-badge status-${t.status}`}>
                                  {STATUS_LABEL[t.status] || t.status}
                                </span>
                              </td>
                            </tr>
                          );
                        }); })()
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* WORKER MODAL */}
      {modalOpen && draft && (
        <div className="modal-overlay active" onClick={closeModal}>
          <div className="wm-modal" onClick={(e) => e.stopPropagation()} style={workerModalDrag.style}>
            <div className="wm-header tm-drag-handle" onMouseDown={workerModalDrag.onDragStart}>
              <h3>{draft.id ? '사용자 수정' : '새 사용자 추가'}</h3>
              <button className="close-btn" onClick={closeModal}>×</button>
            </div>
            <div className="wm-body">
              {(() => {
                /* 편집 대상이 본인인지, 관리자 전용 필드 편집 가능 여부 */
                const canEditSensitive = isAdmin;            // 권한·직책: 관리자만
                const canEditOrg = isAdmin || effectiveRole === 'group-leader'; // 소속 변경: 관리자·그룹장만
                return (
              <div className="wm-cols">
                {/* 좌측: 기본 정보 */}
                <div className="wm-col">
                  <div className="wm-section-title"><UserCircle size={14} style={{ verticalAlign: -2 }} /> 기본 정보</div>
                  <div className="wm-field">
                    <label>이름 *</label>
                    <input type="text" value={draft.name || ''} onChange={(e) => setDraft({ ...draft, name: e.target.value })} autoFocus />
                  </div>
                  <div className="wm-field">
                    <label>소속 조직{!canEditOrg && ' (변경불가)'} <span style={{ fontSize: 10, color: '#64748b', fontWeight: 400 }}>인텔리빅스 &gt; 그룹 &gt; 팀</span></label>
                    {orgs.length > 0 ? (
                      <select value={draft.orgId ?? ''} disabled={!canEditOrg} onChange={(e) => setDraft({ ...draft, orgId: e.target.value ? Number(e.target.value) : null, department: e.target.value ? orgById.get(Number(e.target.value))?.name || '' : '' })}>
                        <option value="">(미지정)</option>
                        {(() => {
                          // 전체 orgs 기준 depth 계산 + 트리 경로 순 정렬 → visibleOrgs만 option으로 노출
                          const levelNames = ['인텔리빅스', '그룹', '팀'];
                          const depthOf = (id: number): number => {
                            let d = 0, cur = orgById.get(id);
                            while (cur?.parentId) { d++; cur = orgById.get(cur.parentId); if (d > 10) break; }
                            return d;
                          };
                          const pathKey = (id: number): string => {
                            const parts: string[] = [];
                            let cur = orgById.get(id);
                            const seen = new Set<number>();
                            while (cur && !seen.has(cur.id)) {
                              seen.add(cur.id);
                              parts.unshift(String(cur.sortOrder ?? 0).padStart(4, '0') + '-' + String(cur.id).padStart(6, '0'));
                              cur = cur.parentId ? orgById.get(cur.parentId) : undefined;
                            }
                            return parts.join('/');
                          };
                          // 경영진(depth 0) 레벨은 사용자 소속 선택에서 제외
                          const sorted = [...visibleOrgs]
                            .filter((o) => depthOf(o.id) > 0)
                            .sort((a, b) => pathKey(a.id).localeCompare(pathKey(b.id)));
                          return sorted.map((o) => {
                            const d = depthOf(o.id);
                            const lvl = levelNames[d] || `L${d}`;
                            return (
                              <option key={o.id} value={o.id}>
                                {'　'.repeat(d - 1)}[{lvl}] {orgFullName(o.id)}
                              </option>
                            );
                          });
                        })()}
                      </select>
                    ) : (
                      <input type="text" value={draft.department || ''} disabled={!canEditOrg} onChange={(e) => setDraft({ ...draft, department: e.target.value })} placeholder="조직을 먼저 등록하세요" />
                    )}
                  </div>
                  <div className="wm-row2">
                    <div className="wm-field">
                      <label>직급</label>
                      <input type="text" value={draft.position || ''} onChange={(e) => setDraft({ ...draft, position: e.target.value })} placeholder="예: 부장, 차장" />
                    </div>
                    <div className="wm-field">
                      <label>직책{!canEditSensitive && ' (변경불가)'}</label>
                      <select value={draft.role || ''} disabled={!canEditSensitive} onChange={(e) => setDraft({ ...draft, role: e.target.value })}>
                        <option value="">(선택)</option>
                        {ROLE_OPTIONS.map((r) => (<option key={r} value={r}>{r}</option>))}
                      </select>
                    </div>
                  </div>
                  <div className="wm-field">
                    <label>일일 가용 (시간/일)</label>
                    <input type="number" min={1} max={24} value={draft.capacity ?? 8} onChange={(e) => setDraft({ ...draft, capacity: Number(e.target.value) })} />
                  </div>
                </div>
                {/* 우측: 계정 정보 */}
                <div className="wm-col">
                  <div className="wm-section-title">🔐 계정 정보</div>
                  <div className="wm-field">
                    <label>로그인 ID <span style={{ color: '#e74c3c' }}>*</span>
                      {loginIdStatus === 'checking' && <span style={{ color: '#888', fontSize: 11, marginLeft: 6 }}>확인 중...</span>}
                      {loginIdStatus === 'taken' && <span style={{ color: '#e74c3c', fontSize: 11, marginLeft: 6 }}>이미 사용 중</span>}
                      {loginIdStatus === 'ok' && <span style={{ color: '#27ae60', fontSize: 11, marginLeft: 6 }}>사용 가능</span>}
                    </label>
                    <input
                      type="text"
                      value={draft.loginId || ''}
                      onChange={(e) => {
                        const v = e.target.value;
                        setDraft({ ...draft, loginId: v });
                        checkLoginIdDup(v, draft.id);
                      }}
                      placeholder="시스템 로그인용 ID"
                      style={loginIdStatus === 'taken' ? { borderColor: '#e74c3c' } : undefined}
                    />
                  </div>
                  <div className="wm-field">
                    <label>비밀번호</label>
                    <input type="password" value={draft.password || ''} onChange={(e) => setDraft({ ...draft, password: e.target.value })} placeholder={draft.id ? '변경 시에만 입력' : '기본값 1234'} />
                  </div>
                  <div className="wm-field">
                    <label>권한{!canEditSensitive && ' (변경불가)'}</label>
                    <select value={draft.authRole || 'member'} disabled={!canEditSensitive} onChange={(e) => setDraft({ ...draft, authRole: e.target.value as AuthRole })}>
                      {AUTH_ROLES.map((r) => (<option key={r.value} value={r.value}>{r.label}</option>))}
                    </select>
                  </div>
                </div>
              </div>
                );
              })()}
              {modalErr && <div className="wm-error">{modalErr}</div>}
            </div>
            <div className="wm-footer">
              <button className="wm-btn-cancel" onClick={closeModal}>취소</button>
              <button className="wm-btn-save" onClick={saveDraft} disabled={saving}>{saving ? '저장 중...' : '저장'}</button>
            </div>
          </div>
        </div>
      )}

      {/* ORG MANAGE MODAL */}
      {orgModalOpen && (
        <OrgManageModal
          orgs={orgs}
          onClose={() => setOrgModalOpen(false)}
          onReload={load}
        />
      )}
    </div>
  );
}

/* ====== 조직 관리 모달 — 경영진 > 그룹 > 팀 3레벨 ====== */
// 조직 타입: depth 0 = 경영진, 1 = 그룹, 2 = 팀 (최대 3레벨)
const ORG_LEVEL_NAMES = ['인텔리빅스', '그룹', '팀'] as const;
const MAX_ORG_DEPTH = 2; // 0, 1, 2 → 총 3레벨

function OrgManageModal({ orgs, onClose, onReload }: { orgs: Org[]; onClose: () => void; onReload: () => void }) {
  const [editId, setEditId] = useState<number | null>(null);
  const [name, setName] = useState('');
  const [parentId, setParentId] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const drag = useDraggable();

  const buildOrgTree = (items: Org[], pid: number | null = null, depth = 0): { org: Org; depth: number }[] => {
    const result: { org: Org; depth: number }[] = [];
    for (const o of items) {
      if ((o.parentId ?? null) === pid) {
        result.push({ org: o, depth });
        result.push(...buildOrgTree(items, o.id, depth + 1));
      }
    }
    return result;
  };

  const tree = buildOrgTree(orgs);
  // 편집 중인 조직의 현재 depth (수정 시 상위 변경 제한용)
  const depthMap = useMemo(() => {
    const m = new Map<number, number>();
    for (const { org, depth } of tree) m.set(org.id, depth);
    return m;
  }, [tree]);
  // 선택한 상위(parentId)에 새 조직 추가 시의 depth
  const targetDepth = parentId == null ? 0 : (depthMap.get(parentId) ?? 0) + 1;
  const targetLevelName = ORG_LEVEL_NAMES[targetDepth] || '-';
  const canAddAtDepth = targetDepth <= MAX_ORG_DEPTH;

  const startNew = (pid: number | null = null) => {
    setEditId(null);
    setName('');
    setParentId(pid);
  };

  const startEdit = (o: Org) => {
    setEditId(o.id);
    setName(o.name);
    setParentId(o.parentId ?? null);
  };

  const handleSave = async () => {
    if (!name.trim()) return;
    // 3레벨 깊이 제한 검증
    if (!editId && !canAddAtDepth) {
      alert(`조직 계층은 최대 3단계(${ORG_LEVEL_NAMES.join(' > ')})까지만 가능합니다.`);
      return;
    }
    // 수정 시: 현재 조직의 자손 최대 깊이를 고려해 상위 변경 허용 여부 판단
    if (editId) {
      const currentDepth = depthMap.get(editId) ?? 0;
      // 자손 최대 상대 깊이 계산
      let maxDescRelDepth = 0;
      const walk = (pid: number, rel: number) => {
        maxDescRelDepth = Math.max(maxDescRelDepth, rel);
        for (const o of orgs) if (o.parentId === pid) walk(o.id, rel + 1);
      };
      walk(editId, 0);
      const newDepth = parentId == null ? 0 : (depthMap.get(parentId) ?? 0) + 1;
      if (newDepth + maxDescRelDepth > MAX_ORG_DEPTH) {
        alert(`이 조직은 하위에 ${maxDescRelDepth}단계 자손이 있어 이 상위로 이동할 수 없습니다 (최대 3레벨 초과).`);
        return;
      }
      void currentDepth;
    }
    setSaving(true);
    try {
      if (editId) {
        await orgsApi.update(editId, { name: name.trim(), parentId });
      } else {
        await orgsApi.create({ name: name.trim(), parentId });
      }
      setEditId(null);
      setName('');
      setParentId(null);
      await onReload();
    } catch (e: any) {
      alert(e?.response?.data?.message || e?.message || '저장 실패');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: number) => {
    if (!confirm('이 조직을 삭제하시겠습니까? 하위 조직도 함께 삭제됩니다.')) return;
    try {
      await orgsApi.remove(id);
      await onReload();
    } catch (e: any) {
      alert(e?.response?.data?.message || e?.message || '삭제 실패');
    }
  };

  /* 하위 조직 수 계산 (pre-computed) */
  const childCountMap = useMemo(() => {
    const m = new Map<number, number>();
    const count = (id: number): number => {
      if (m.has(id)) return m.get(id)!;
      let c = 0;
      for (const o of orgs) if (o.parentId === id) c += 1 + count(o.id);
      m.set(id, c);
      return c;
    };
    for (const o of orgs) count(o.id);
    return m;
  }, [orgs]);

  return (
    <div className="modal-overlay active" onClick={onClose}>
      <div className="modal om-modal" onClick={(e) => e.stopPropagation()} style={drag.style}>
        <div className="om-header tm-drag-handle" onMouseDown={drag.onDragStart}>
          <div className="om-header-title">
            <span className="om-header-icon"><Building2 size={18} /></span>
            <div>
              <h3>조직 관리</h3>
              <p className="om-header-sub">총 {orgs.length}개 조직</p>
            </div>
          </div>
          <button className="close-btn" onClick={onClose}>×</button>
        </div>

        <div className="om-body">
          {/* 입력 폼 (상단) */}
          <div className="om-form om-form-top">
            <div className="om-form-label">
              {editId ? <><Pencil size={13} style={{ verticalAlign: -2 }} /> 조직 수정</> : <><Plus size={13} style={{ verticalAlign: -2 }} /> 새 조직 추가</>}
              {!editId && <span className="om-level-hint" style={{ marginLeft: 8, fontSize: 11, color: canAddAtDepth ? '#2563eb' : '#dc2626', fontWeight: 600 }}>[{targetLevelName}{!canAddAtDepth && ' — 3레벨 초과 불가'}]</span>}
            </div>
            <div className="om-form-row">
              <select
                value={parentId ?? ''}
                onChange={(e) => setParentId(e.target.value ? Number(e.target.value) : null)}
                className="om-form-select"
              >
                <option value="">최상위 (인텔리빅스)</option>
                {tree.map(({ org: o, depth }) => {
                  // 이 조직을 상위로 선택할 경우 자식의 depth = depth + 1
                  // depth + 1 이 MAX_ORG_DEPTH 초과면 disabled
                  const childDepth = depth + 1;
                  const disabled = o.id === editId || childDepth > MAX_ORG_DEPTH;
                  const levelLabel = ORG_LEVEL_NAMES[depth] || `L${depth}`;
                  return (
                    <option key={o.id} value={o.id} disabled={disabled}>
                      {'　'.repeat(depth)}{'└ '.repeat(depth ? 1 : 0)}[{levelLabel}] {o.name}
                    </option>
                  );
                })}
              </select>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="조직명을 입력하세요"
                className="om-form-input"
                onKeyDown={(e) => { if (e.key === 'Enter') handleSave(); }}
                autoFocus
              />
              <button className="om-btn-save" onClick={handleSave} disabled={saving || !name.trim()}>
                {saving ? '...' : editId ? '수정' : '추가'}
              </button>
              {editId && (
                <button className="om-btn-cancel" onClick={() => { setEditId(null); setName(''); setParentId(null); }}>취소</button>
              )}
            </div>
          </div>

          {/* 조직 트리 */}
          <div className="om-tree">
            {tree.length === 0 && (
              <div className="om-empty">등록된 조직이 없습니다. 위에서 새 조직을 추가하세요.</div>
            )}
            {tree.map(({ org: o, depth }) => {
              const isTop = depth === 0;
              const kids = childCountMap.get(o.id) ?? 0;
              const isEditing = editId === o.id;
              const levelName = ORG_LEVEL_NAMES[depth] || `L${depth}`;
              const canAddChild = depth + 1 <= MAX_ORG_DEPTH;
              const levelColor = depth === 0 ? '#1e3c72' : depth === 1 ? '#2563eb' : '#16a085';
              return (
                <div
                  key={o.id}
                  className={`om-node om-node-lv${depth}${isTop ? ' om-node-top' : ''}${isEditing ? ' om-node-editing' : ''}`}
                  style={{ paddingLeft: 8 + depth * 16 }}
                >
                  {!isTop && <span className="om-branch" />}
                  <span className={`om-icon${isTop ? ' om-icon-top' : ''}`}>{isTop ? <Folder size={14} /> : <FolderOpen size={14} />}</span>
                  <span className="om-level-chip" style={{ background: levelColor }}>{levelName}</span>
                  <span className="om-node-name">{o.name}{kids > 0 && <span className="om-badge">{kids}</span>}</span>
                  <div className="om-node-actions">
                    {canAddChild && <button className="om-btn om-btn-add" title="하위 조직 추가" onClick={() => startNew(o.id)}>+ 하위</button>}
                    <button className="om-btn om-btn-edit" title="수정" onClick={() => startEdit(o)}>수정</button>
                    <button className="om-btn om-btn-del" title="삭제" onClick={() => handleDelete(o.id)}>삭제</button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
