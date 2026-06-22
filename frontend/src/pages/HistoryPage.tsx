import { useCallback, useEffect, useMemo, useState } from 'react';
import { tasksApi, workersApi, orgsApi } from '../api/client';
import { useAuthStore } from '../stores/auth';
import type { ChangeLogEntry, Org, Worker } from '../api/types';
import {
  RefreshCw, History, User, Filter, Search,
  ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight,
} from 'lucide-react';

const PAGE_SIZE = 30;

const ACTION_LABEL: Record<string, string> = {
  create: '생성',
  update: '수정',
  delete: '삭제',
};

const STATUS_LABEL: Record<string, string> = {
  'not-started': '시작전',
  'in-progress': '진행중',
  completed: '완료',
  'on-hold': '보류',
};

const PRIORITY_LABEL: Record<string, string> = {
  low: '낮음',
  medium: '보통',
  high: '높음',
};

function fmtDateTime(iso?: string) {
  if (!iso) return '';
  // [v0.9.7_4] 백엔드는 Instant.toString() 으로 UTC ISO 문자열 반환 (예: 2026-05-12T05:29:33Z).
  // 사용자 로컬 timezone 으로 변환 — 단순 문자열 슬라이스 시 9시간 차 발생.
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

/**
 * [v0.9.8_47] 내역 유형별 글자색 클래스:
 *  - 신규 생성(create)        → 연두 (hl-create)
 *  - 삭제(delete)             → 주황 (hl-delete)
 *  - 상태 변경(update·상태)    → 파랑 (hl-status)
 *  - 진행률 변경(update·진행률) → 녹색 (hl-progress)
 */
function rowHlClass(action: string, fieldName?: string): string {
  if (action === 'create') return 'hl-create';
  if (action === 'delete') return 'hl-delete';
  if (action === 'update') {
    if (fieldName === '상태') return 'hl-status';
    if (fieldName === '진행률') return 'hl-progress';
  }
  return '';
}

function displayValue(field?: string, val?: string): string {
  if (!val) return '-';
  if (field === '상태') return STATUS_LABEL[val] || val;
  if (field === '우선순위') return PRIORITY_LABEL[val] || val;
  if (field === '진행률') return `${val}%`;
  return val;
}

export default function HistoryPage() {
  const currentUser = useAuthStore((s) => s.user);
  const [logs, setLogs] = useState<ChangeLogEntry[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [allWorkers, setAllWorkers] = useState<Worker[]>([]);
  const [_orgs, setOrgs] = useState<Org[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Filter states
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [searchTask, setSearchTask] = useState('');
  const [filterUser, setFilterUser] = useState<string>('');
  const [filterField, setFilterField] = useState<string>('');

  const effectiveRole = useMemo(() => {
    if (!currentUser) return 'member' as const;
    if (currentUser.authRole === 'admin') return 'admin' as const;
    if (currentUser.role === 'Admin' || currentUser.role === '관리자' || currentUser.role === '대표이사') return 'admin' as const;
    if (currentUser.role === '그룹장') return 'group-leader' as const;
    if (currentUser.role === '팀장') return 'team-leader' as const;
    return 'member' as const;
  }, [currentUser]);

  const visibleWorkerIds = useMemo(() => {
    if (effectiveRole === 'admin' || effectiveRole === 'group-leader') return null; // null = all
    if (effectiveRole === 'team-leader' && currentUser?.orgId) {
      const ids: number[] = [];
      for (const w of allWorkers) {
        if (w.orgId === currentUser.orgId) ids.push(w.id);
      }
      return ids;
    }
    return currentUser ? [currentUser.id] : [];
  }, [effectiveRole, currentUser, allWorkers]);

  const scopedWorkers = useMemo(() => {
    if (!visibleWorkerIds) return allWorkers;
    const ids = new Set(visibleWorkerIds);
    return allWorkers.filter((w) => ids.has(w.id));
  }, [allWorkers, visibleWorkerIds]);

  const loadData = useCallback(async () => {
    try {
      const [w, o] = await Promise.all([
        workersApi.list().catch(() => [] as Worker[]),
        orgsApi.list().catch(() => [] as Org[]),
      ]);
      setAllWorkers(w);
      setOrgs(o);
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    loadData().then(() => setLoading(false));
  }, [loadData]);

  const loadLogs = useCallback(async () => {
    try {
      const ids = visibleWorkerIds ?? undefined;
      const data = await tasksApi.changelog({
        workerIds: ids,
        limit: PAGE_SIZE,
        offset: page * PAGE_SIZE,
        dateFrom: dateFrom || undefined,
        dateTo: dateTo || undefined,
        taskName: searchTask || undefined,
        changedById: filterUser ? Number(filterUser) : undefined,
        fieldName: filterField || undefined,
      });
      setLogs(data.items);
      setTotal(data.total);
    } catch {
      setLogs([]);
      setTotal(0);
    }
  }, [visibleWorkerIds, page, dateFrom, dateTo, searchTask, filterUser, filterField]);

  useEffect(() => {
    if (!loading) loadLogs();
  }, [loading, loadLogs]);

  const manualRefresh = async () => {
    setRefreshing(true);
    try {
      await loadData();
      await loadLogs();
    } finally {
      setRefreshing(false);
    }
  };

  const handleSearch = () => {
    setPage(0);
    // loadLogs will be triggered by page change (or same page re-render)
    // Force reload by calling loadLogs directly if page is already 0
    loadLogs();
  };

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  // Generate page numbers to display (max 7 pages around current)
  const pageNumbers = useMemo(() => {
    const pages: number[] = [];
    const maxShow = 7;
    let start = Math.max(0, page - Math.floor(maxShow / 2));
    let end = Math.min(totalPages, start + maxShow);
    if (end - start < maxShow) start = Math.max(0, end - maxShow);
    for (let i = start; i < end; i++) pages.push(i);
    return pages;
  }, [page, totalPages]);

  return (
    <div className="history-page">
      <div className="history-header">
        <div className="history-title">
          <History size={20} style={{ verticalAlign: -4, marginRight: 6 }} />
          변경 이력
        </div>
        {/* [v0.9.7_92] 검색 툴바를 타이틀 옆으로 통합 */}
        <div className="history-search-bar history-search-inline">
          <div className="history-filter">
            <Filter size={13} style={{ verticalAlign: -2, marginRight: 4 }} />
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => { setDateFrom(e.target.value); setPage(0); }}
              title="시작일"
              placeholder="시작일"
            />
            <span style={{ color: '#94a3b8', fontSize: 12 }}>~</span>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => { setDateTo(e.target.value); setPage(0); }}
              title="종료일"
              placeholder="종료일"
            />
          </div>
          <input
            type="text"
            value={searchTask}
            onChange={(e) => setSearchTask(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') handleSearch(); }}
            placeholder="작업명/최상위 검색..."
            className="history-search-input"
          />
          <select value={filterUser} onChange={(e) => { setFilterUser(e.target.value); setPage(0); }}>
            <option value="">전체 사용자</option>
            {scopedWorkers.map((w) => (
              <option key={w.id} value={w.id}>{w.name}</option>
            ))}
          </select>
          <select value={filterField} onChange={(e) => { setFilterField(e.target.value); setPage(0); }} title="변경 필드 필터">
            <option value="">전체 필드</option>
            <option value="작업명">작업명</option>
            <option value="설명">설명</option>
            <option value="시작일">시작일</option>
            <option value="종료일">종료일</option>
            <option value="진행률">진행률</option>
            <option value="상태">상태</option>
            <option value="우선순위">우선순위</option>
            <option value="선행작업">선행작업</option>
          </select>
          <button onClick={handleSearch} className="history-search-btn" title="검색">
            <Search size={14} style={{ verticalAlign: -2, marginRight: 4 }} />
            검색
          </button>
        </div>
        <div className="history-actions">
          <button className="btn-refresh" onClick={manualRefresh} disabled={refreshing} title="새로고침">
            <RefreshCw size={13} className={refreshing ? 'spin' : ''} style={{ verticalAlign: -2 }} />
          </button>
        </div>
      </div>

      <div className="history-table-wrap">
        {loading ? (
          <div className="empty">로딩 중...</div>
        ) : logs.length === 0 ? (
          <div className="empty">변경 이력이 없습니다.</div>
        ) : (
          <table className="history-table">
            <thead>
              <tr>
                <th style={{ width: 150 }}>일시</th>
                <th style={{ width: 90 }}>사용자</th>
                <th style={{ width: 70 }}>유형</th>
                <th style={{ width: 60 }}>작업 #</th>
                <th style={{ minWidth: 120 }}>최상위 루트</th>
                <th style={{ minWidth: 140 }}>작업명</th>
                <th style={{ width: 80 }}>변경 필드</th>
                {/* [v0.9.7_149] 이전/변경 값 컬럼 50% 확대 — 120→180 */}
                <th style={{ minWidth: 180 }}>이전 값</th>
                <th style={{ minWidth: 180 }}>변경 값</th>
              </tr>
            </thead>
            <tbody>
              {logs.map((l) => (
                <tr key={l.id} className={`history-row action-${l.action} ${rowHlClass(l.action, l.fieldName)}`}>
                  <td className="history-date">{fmtDateTime(l.changedAt)}</td>
                  <td>
                    <span className="history-user">
                      <User size={12} style={{ verticalAlign: -2, marginRight: 3 }} />
                      {l.changedBy || '-'}
                    </span>
                  </td>
                  <td>
                    <span className={`history-action-badge ${l.action}`}>
                      {ACTION_LABEL[l.action] || l.action}
                    </span>
                  </td>
                  <td className="history-task-id">#{l.taskId}</td>
                  <td className="history-task-root" title={l.rootName || ''}>
                    {l.rootName ? (l.rootId === l.taskId ? <em style={{ color: '#64748b' }}>(자체 루트)</em> : l.rootName) : '-'}
                  </td>
                  <td className="history-task-name">{l.taskName}</td>
                  <td className="history-field">{l.fieldName || '-'}</td>
                  <td className="history-old">{l.action === 'create' ? '-' : displayValue(l.fieldName, l.oldValue)}</td>
                  <td className="history-new">{l.action === 'delete' ? '-' : displayValue(l.fieldName, l.newValue)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {!loading && total > 0 && (
        <div className="history-pagination">
          <div className="history-page-info">
            총 {total}건, {totalPages}페이지 중 {page + 1}
          </div>
          <div className="history-page-buttons">
            <button
              className="history-page-btn"
              onClick={() => setPage(0)}
              disabled={page === 0}
              title="첫 페이지"
            >
              <ChevronsLeft size={14} />
            </button>
            <button
              className="history-page-btn"
              onClick={() => setPage((p) => Math.max(0, p - 1))}
              disabled={page === 0}
              title="이전"
            >
              <ChevronLeft size={14} />
            </button>
            {pageNumbers.map((p) => (
              <button
                key={p}
                className={`history-page-btn ${p === page ? 'active' : ''}`}
                onClick={() => setPage(p)}
              >
                {p + 1}
              </button>
            ))}
            <button
              className="history-page-btn"
              onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
              disabled={page >= totalPages - 1}
              title="다음"
            >
              <ChevronRight size={14} />
            </button>
            <button
              className="history-page-btn"
              onClick={() => setPage(totalPages - 1)}
              disabled={page >= totalPages - 1}
              title="마지막 페이지"
            >
              <ChevronsRight size={14} />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
