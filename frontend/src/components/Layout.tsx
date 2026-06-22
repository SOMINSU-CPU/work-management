import { useCallback, useEffect, useMemo, useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuthStore } from '../stores/auth';
import { useViewStore } from '../stores/view';
import { analyticsApi, orgsApi, announcementsApi } from '../api/client';
import type { Announcement } from '../api/client';
import type { AnalyticsSummary, Org } from '../api/types';
import { fmtN } from '../utils/fmt';
import { useAutoRefresh } from '../hooks/useAutoRefresh';
import { ClipboardList, Users, BarChart3, TrendingUp, History, MessageSquare, LogOut, Megaphone, BookOpen, CalendarDays, Sun, Moon, Download, Upload, ChevronUp, ChevronDown, Trash2 } from 'lucide-react';
import { useLocation } from 'react-router-dom';
import AnnouncementModal from './AnnouncementModal';
import AnnouncementComposer from './AnnouncementComposer';
import { usePresence, type PresenceEntry } from '../hooks/usePresence';

const ANNOUNCE_DISMISS_KEY_PREFIX = 'pm_tool_announce_dismissed_v1_';
const announceDismissKey = (userId: number | undefined) => `${ANNOUNCE_DISMISS_KEY_PREFIX}${userId ?? 'anon'}`;

const ROLE_LABEL: Record<string, string> = {
  admin: '관리자',
  leader: '리더',
  member: '일반',
};

// 모듈 상수: Layout 렌더마다 재생성 방지
function fmtDateTime(d: Date | null): string {
  if (!d) return '-';
  const y = d.getFullYear();
  const mo = String(d.getMonth() + 1).padStart(2, '0');
  const da = String(d.getDate()).padStart(2, '0');
  const h = String(d.getHours()).padStart(2, '0');
  const mi = String(d.getMinutes()).padStart(2, '0');
  const se = String(d.getSeconds()).padStart(2, '0');
  return `${y}-${mo}-${da} ${h}:${mi}:${se}`;
}

export default function Layout() {
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const currentView = useViewStore((s) => s.view);
  const setCurrentView = useViewStore((s) => s.setView);
  const nav = useNavigate();
  const location = useLocation();
  // [v0.9.7_138] /tasks 경로일 때만 사이드바 내보내기/가져오기 노출
  const tasksRouteActive = location.pathname.startsWith('/tasks');

  const [summary, setSummary] = useState<AnalyticsSummary | null>(null);
  const [orgs, setOrgs] = useState<Org[]>([]);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  // [v0.9.8_5] 상단 stat-card 대시보드 줄 접기/펴기 — 전역 localStorage 키, 모든 페이지에서 일관
  const [dashboardCollapsed, setDashboardCollapsed] = useState<boolean>(() => {
    return localStorage.getItem('pmtool.hideDashboard') === '1';
  });
  useEffect(() => {
    localStorage.setItem('pmtool.hideDashboard', dashboardCollapsed ? '1' : '0');
  }, [dashboardCollapsed]);
  // 접속 중인 사용자 목록 — Layout 이 baseline heartbeat 발행 (taskId 없음)
  // TasksPage 등에서 taskId 를 추가로 전송하면 backend 가 merge 방식으로 보존
  const { entries: presenceAll, leave: presenceLeave } = usePresence({
    userId: user?.id ?? null, userName: user?.name ?? null,
  });
  // 자기 자신 포함 — 중복 userId 제거 후 lastSeen 최신 기준 정렬
  const onlineUsers = useMemo(() => {
    const byId = new Map<number, PresenceEntry>();
    for (const e of presenceAll) {
      const prev = byId.get(e.userId);
      if (!prev || prev.lastSeenMs < e.lastSeenMs) byId.set(e.userId, e);
    }
    return Array.from(byId.values()).sort((a, b) => b.lastSeenMs - a.lastSeenMs);
  }, [presenceAll]);

  const refresh = useCallback(() => {
    analyticsApi.summary().then((s) => { setSummary(s); setLastUpdated(new Date()); }).catch(() => setSummary(null));
  }, []);

  useEffect(() => {
    refresh();
    orgsApi.list().then(setOrgs).catch(() => setOrgs([]));
    const handler = () => refresh();
    window.addEventListener('pm:tasks-changed', handler);
    return () => window.removeEventListener('pm:tasks-changed', handler);
  }, [refresh]);

  useAutoRefresh(refresh, 60000);

  // ===== 공지(Announcement) =====
  const isAdmin = user?.authRole === 'admin';
  const [announce, setAnnounce] = useState<Announcement | null>(null);
  const [composerOpen, setComposerOpen] = useState(false);
  const [dismissed, setDismissed] = useState<Set<number>>(new Set());
  // 사용자 변경 시 해당 사용자의 dismissed 리스트 로드 (한 브라우저에 여러 계정 사용 시 공지 재노출)
  // 또한 재로그인 시 leftover overlay/modal 상태를 명시적으로 정리 (이전 세션 잔재 제거)
  useEffect(() => {
    try {
      const s = localStorage.getItem(announceDismissKey(user?.id));
      setDismissed(s ? new Set(JSON.parse(s)) : new Set());
    } catch { setDismissed(new Set()); }
    // overlay/modal 잔재 정리
    setAnnounce(null);
    setComposerOpen(false);
    // body 잔재 클래스/스타일 정리 (drag/resize 중단 잔재 등)
    try {
      document.body.classList.remove('col-resizing');
      document.body.style.cursor = '';
    } catch { /* noop */ }
  }, [user?.id]);
  const fetchAnnounce = useCallback(async () => {
    try {
      const a = await announcementsApi.current();
      setAnnounce(a);
    } catch { /* ignore */ }
  }, []);
  useEffect(() => {
    if (!user) return;
    fetchAnnounce();
    const t = setInterval(fetchAnnounce, 30000); // 30초 폴링
    return () => clearInterval(t);
  }, [user, fetchAnnounce]);
  const dismissAnnounce = useCallback(() => {
    if (!announce) return;
    setDismissed((prev) => {
      const n = new Set(prev);
      n.add(announce.id);
      localStorage.setItem(announceDismissKey(user?.id), JSON.stringify([...n]));
      return n;
    });
  }, [announce, user?.id]);
  const showAnnounceModal = !!announce && !dismissed.has(announce.id);

  // 사용자 소속 조직 경로 (상위→하위)
  const orgPath = useMemo(() => {
    if (!user?.orgId || orgs.length === 0) return '';
    const orgMap = new Map<number, Org>();
    for (const o of orgs) orgMap.set(o.id, o);
    const chain: string[] = [];
    let cur = orgMap.get(user.orgId);
    while (cur) {
      chain.unshift(cur.name);
      cur = cur.parentId ? orgMap.get(cur.parentId) : undefined;
    }
    // 최상위(경영진) 레벨은 표시에서 제외 (사용자 본인이 최상위 직속이면 유지)
    if (chain.length > 1) chain.shift();
    return chain.join(' > ');
  }, [user, orgs]);

  const handleLogout = useCallback(() => {
    presenceLeave();
    logout();
    nav('/login', { replace: true });
  }, [logout, nav, presenceLeave]);

  // [v0.9.7_26] 다크 테마 토글
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try { return (localStorage.getItem('pmtool.theme') as 'light' | 'dark') || 'light'; } catch { return 'light'; }
  });
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try { localStorage.setItem('pmtool.theme', theme); } catch { /* noop */ }
  }, [theme]);
  const toggleTheme = useCallback(() => setTheme((t) => (t === 'dark' ? 'light' : 'dark')), []);

  return (
    <div className="app-shell">
      <header className="app-header">
        <h1>
          <svg className="brand-logo" viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
            <path
              fill="#ffffff"
              d="M75.3,9.5c2.7-1.1,6.1,0.3,6.9,3.2c0.6,2.4-1.1,4.7-3.2,5.6c-0.9,2.1-1.7,4.3-2.4,6.5c1,0.9,2.5,1.8,2.1,3.4c-0.7,1.7-2.9,1.7-4.3,1c-1.6,0.9-3.2,1.9-5.1,2.2c-3.4,0.6-6.9-0.5-9.8-2.3c-2.6-1.6-5.4-3.3-6.8-6.1c-1.1-2.1,0-4.9,2.3-5.5c2.2-0.7,4.4,0.7,5.8,2.3c1.4,1.6,2.5,3.4,4,4.9c-2.2-3.9-5.3-7.5-9.5-9.2c-3.8-1.6-8.5-0.9-11.3,2.3c-2.4,2.7-2.5,6.9-0.4,9.8c2.2,3.1,5.9,4.6,9.3,5.9c5,1.8,10.2,3.4,14.4,6.9c3.3,2.7,5.7,6.7,5.5,11.1c-0.1,3.2-1.6,6.2-3.7,8.5c-1.6,1.8-1.7,4.5-0.3,6.5c2.9,4.3,5.5,8.8,8,13.3c1.7,3.1,3.6,6.1,4.9,9.4c-2.7,0.1-5.5,0-8.2,0c-2.6-3.1-4.8-6.5-6.9-10c-1.3-2.1-2.5-4.3-4-6.3c-0.5,3.6-0.2,7.2,0.7,10.7c0.5,1.9,1.3,3.7,1.4,5.6c-2.7,0.1-5.4,0-8.2,0c-1.8-4.1-2.8-8.5-3.4-12.9c-0.6-4.3-0.7-8.8,0.3-13.1c-6.3-0.5-12.8,0.8-18.2,4.2c-4.4,2.7-8.1,6.7-10.1,11.5c-0.9,2.1-1.4,4.5-1,6.8c4.3-4.1,9.5-7.2,15.1-9.1c-2.2,4.2-4.4,8.5-5.3,13.2c-0.2,1.1-0.3,2.2-0.2,3.4c-2.7,0.1-5.4,0-8.2,0c-0.4-5.3,0.5-10.6,2.3-15.6c2.2-6,6.1-11.4,11.2-15.3c1.5-1.1,3.2-2.1,4.9-2.9c-3.6-1.5-7.2-2.9-10.7-4.7c-2.7-1.5-5.1-4-5-7.3c0.1-2.6,1.9-4.8,4.3-5.8c3.9-1.6,8.3-1.5,12.3-0.7c2,0.4,3.9,1,5.8,1.6c-2.9-2.4-6.1-4.6-8.4-7.7c-1.8-2.5-2.3-6-0.8-8.7c1.5-2.7,4.6-4,7.6-4.1c4.1-0.1,8,1.4,11.5,3.4c4.1,2.2,7.8,5,12,7c1.7,0.8,3.4,1.4,5.3,1.6c1.6-2,2.8-4.2,3.7-6.6c0.9-2.4,1.3-5.1,0.4-7.6c-0.7-2.2-2.4-4.2-2.2-6.6C71.1,12.2,73,10.1,75.3,9.5z"
            />
          </svg>
          <span className="brand-name">Job Manager</span>
          {/* 좌측 로고 옆에 사용자 정보 배치 */}
          {user && (
            <span className="brand-user-info">
              <span className="bu-name">{user.name}{user.position ? ` ${user.position}` : ''}</span>
              <span className="bu-dept">{orgPath || user.department || '-'}</span>
              {(!orgPath || !user.role || !orgPath.includes(user.role)) && (
                <span className="bu-role">{user.role || ROLE_LABEL[user.authRole || 'member'] || 'member'}</span>
              )}
            </span>
          )}
        </h1>
        {/* 우측: 업데이트 정보 + 로그아웃 */}
        <div className="user-info">
          {onlineUsers.length > 0 && (
            <span className="online-users" title={`접속 중인 사용자 ${onlineUsers.length}명: ${onlineUsers.map((u) => u.userName).join(', ')}`}>
              {onlineUsers.slice(0, 20).map((u, i) => (
                <span
                  key={u.userId}
                  className={`online-chip${u.userId === user?.id ? ' self' : ''}`}
                  style={{ zIndex: 25 - i }}
                  title={`${u.userName}${u.userId === user?.id ? ' (나)' : ''}`}
                >{(u.userName?.trim()?.[0]) ?? '?'}</span>
              ))}
              {onlineUsers.length > 20 && (
                <span className="online-chip more" title={`외 ${onlineUsers.length - 20}명`} style={{ zIndex: 0 }}>+{onlineUsers.length - 20}</span>
              )}
            </span>
          )}
          <span className="last-updated" title="대시보드 데이터 마지막 갱신 시각 (자동 1분마다)">
            <span className="lu-label">업데이트</span>
            <span className="lu-time">{fmtDateTime(lastUpdated)}</span>
          </span>
          {isAdmin && (
            <button
              onClick={() => setComposerOpen(true)}
              title={announce ? '공지 게시 중 · 클릭하여 관리' : '공지 발송'}
              className={`announce-btn${announce ? ' has-active' : ''}`}
            >
              <Megaphone size={13} style={{ marginRight: 4, verticalAlign: -2 }} />
              공지
              {announce && <span className="announce-dot" aria-hidden />}
            </button>
          )}
          <button
            onClick={toggleTheme}
            title={theme === 'dark' ? '라이트 테마로' : '다크 테마로'}
            style={{ marginRight: 6, padding: '4px 8px' }}
          >
            {theme === 'dark' ? <Sun size={13} /> : <Moon size={13} />}
          </button>
          <button onClick={handleLogout}><LogOut size={13} style={{ marginRight: 4, verticalAlign: -2 }} />로그아웃</button>
        </div>
      </header>

      {showAnnounceModal && announce && (
        <AnnouncementModal a={announce} onClose={dismissAnnounce} />
      )}
      {composerOpen && isAdmin && (
        <AnnouncementComposer onClose={() => setComposerOpen(false)} onPublished={fetchAnnounce} />
      )}

      {/* [v0.9.8_5] 대시보드 접힘 상태 — 얇은 스트립 + ▼ 화살표 (펼치기) */}
      {dashboardCollapsed && (
        <div className="row-collapsed-strip" onClick={() => setDashboardCollapsed(false)} title="대시보드 펼치기">
          <ChevronDown size={14} />
        </div>
      )}
      <div className="dashboard" style={dashboardCollapsed ? { display: 'none' } : undefined}>
        {/* [v0.9.8_5] 대시보드 줄 우측 접기 버튼 */}
        <button
          className="row-collapse-btn"
          onClick={() => setDashboardCollapsed(true)}
          title="대시보드 숨기기"
          type="button"
        ><ChevronUp size={12} strokeWidth={2.5} /></button>
        <div
          className={`stat-card clickable${currentView === 'all' ? ' active' : ''}`}
          onClick={() => { setCurrentView('all'); nav('/tasks?view=all'); }}
          title="클릭: 전체 작업 (필터 리셋)"
        >
          <div className="stat-label">전체 작업</div>
          <div className="stat-row stat-split">
            <div className="stat-split-item"><span className="stat-value">{summary ? fmtN(summary.total_root) : '-'}</span><span className="stat-sub">프로젝트</span></div>
            <span className="stat-split-sep">·</span>
            <div className="stat-split-item"><span className="stat-value">{summary ? fmtN(summary.total_leaf) : '-'}</span><span className="stat-sub">세부업무</span></div>
          </div>
        </div>
        <div
          className={`stat-card green clickable${currentView === 'completed' ? ' active' : ''}`}
          onClick={() => { setCurrentView('completed'); nav('/tasks?view=completed'); }}
          title="클릭: 완료 작업"
        >
          <div className="stat-label">완료</div>
          <div className="stat-row stat-split">
            <div className="stat-split-item"><span className="stat-value">{summary ? fmtN(summary.completed_root) : '-'}</span><span className="stat-sub">프로젝트</span></div>
            <span className="stat-split-sep">·</span>
            <div className="stat-split-item"><span className="stat-value">{summary ? fmtN(summary.completed_leaf) : '-'}</span><span className="stat-sub">세부업무</span></div>
          </div>
        </div>
        <div
          className={`stat-card orange clickable${currentView === 'inprogress' ? ' active' : ''}`}
          onClick={() => { setCurrentView('inprogress'); nav('/tasks?view=inprogress'); }}
          title="클릭: 진행중 작업"
        >
          <div className="stat-label">진행중</div>
          <div className="stat-row stat-split">
            <div className={`stat-split-item${summary && summary.in_progress_root > 0 ? ' has-progress' : ''}`}><span className="stat-value">{summary ? fmtN(summary.in_progress_root) : '-'}</span><span className="stat-sub">프로젝트</span></div>
            <span className="stat-split-sep">·</span>
            <div className={`stat-split-item${summary && summary.in_progress_leaf > 0 ? ' has-progress' : ''}`}><span className="stat-value">{summary ? fmtN(summary.in_progress_leaf) : '-'}</span><span className="stat-sub">세부업무</span></div>
          </div>
        </div>
        <div
          className={`stat-card red clickable${currentView === 'overdue' ? ' active' : ''}`}
          onClick={() => { setCurrentView('overdue'); nav('/tasks?view=overdue'); }}
          title="클릭: 지연 작업"
        >
          <div className="stat-label">지연</div>
          <div className="stat-row stat-split">
            <div className={`stat-split-item${summary && summary.overdue_root > 0 ? ' has-overdue' : ''}`}><span className="stat-value">{summary ? fmtN(summary.overdue_root) : '-'}</span><span className="stat-sub">프로젝트</span></div>
            <span className="stat-split-sep">·</span>
            <div className={`stat-split-item${summary && summary.overdue_leaf > 0 ? ' has-overdue' : ''}`}><span className="stat-value">{summary ? fmtN(summary.overdue_leaf) : '-'}</span><span className="stat-sub">세부업무</span></div>
          </div>
        </div>
        <div className="stat-card purple">
          <div className="stat-label">평균 진행률</div>
          <div className="stat-row">
            <div className="stat-value">{summary ? `${summary.avg_progress}%` : '-'}</div>
            {summary && <div className="stat-sub">프로젝트 기준</div>}
          </div>
        </div>
        <div className="stat-card cyan">
          <div className="stat-label">사용자</div>
          <div className="stat-value">{summary ? fmtN(summary.workers) : '-'}</div>
        </div>
      </div>

      <div className="app-body">
        <nav className="sidebar">
          <NavLink to="/tasks" className={({ isActive }) => 'sidebar-item' + (isActive ? ' active' : '')} title="작업 차트 / 간트">
            <span className="sidebar-icon"><ClipboardList size={18} /></span>
            <span className="sidebar-label">차트</span>
          </NavLink>
          <NavLink to="/calendar" className={({ isActive }) => 'sidebar-item' + (isActive ? ' active' : '')} title="캘린더">
            <span className="sidebar-icon"><CalendarDays size={18} /></span>
            <span className="sidebar-label">캘린더</span>
          </NavLink>
          <NavLink to="/articles" className={({ isActive }) => 'sidebar-item' + (isActive ? ' active' : '')} title="자료">
            <span className="sidebar-icon"><BookOpen size={18} /></span>
            <span className="sidebar-label">자료</span>
          </NavLink>
          <NavLink to="/workers" className={({ isActive }) => 'sidebar-item' + (isActive ? ' active' : '')} title="사용자 관리">
            <span className="sidebar-icon"><Users size={18} /></span>
            <span className="sidebar-label">사용자</span>
          </NavLink>
          <NavLink to="/analytics" className={({ isActive }) => 'sidebar-item' + (isActive ? ' active' : '')} title="작업 분석">
            <span className="sidebar-icon"><BarChart3 size={18} /></span>
            <span className="sidebar-label">분석</span>
          </NavLink>
          <NavLink to="/reports" className={({ isActive }) => 'sidebar-item' + (isActive ? ' active' : '')} title="리포트">
            <span className="sidebar-icon"><TrendingUp size={18} /></span>
            <span className="sidebar-label">리포트</span>
          </NavLink>
          <NavLink to="/history" className={({ isActive }) => 'sidebar-item' + (isActive ? ' active' : '')} title="변경이력">
            <span className="sidebar-icon"><History size={18} /></span>
            <span className="sidebar-label">변경이력</span>
          </NavLink>
          <NavLink to="/board" className={({ isActive }) => 'sidebar-item' + (isActive ? ' active' : '')} title="게시판">
            <span className="sidebar-icon"><MessageSquare size={18} /></span>
            <span className="sidebar-label">게시판</span>
          </NavLink>
          <NavLink to="/trash" className={({ isActive }) => 'sidebar-item' + (isActive ? ' active' : '')} title="휴지통 (삭제 작업 복구)">
            <span className="sidebar-icon"><Trash2 size={18} /></span>
            <span className="sidebar-label">휴지통</span>
          </NavLink>
          <div className="sidebar-spacer" />
          {/* [v0.9.7_138] 작업 차트 페이지일 때만 노출 — 내보내기/가져오기 (이벤트 디스패치) */}
          {tasksRouteActive && (
            <>
              <button
                type="button"
                className="sidebar-item sidebar-action sidebar-action-export"
                title="엑셀 내보내기"
                onClick={() => window.dispatchEvent(new CustomEvent('pm:tasks-export'))}
              >
                <span className="sidebar-icon"><Download size={18} /></span>
                <span className="sidebar-label">내보내기</span>
              </button>
              <button
                type="button"
                className="sidebar-item sidebar-action sidebar-action-import"
                title="엑셀 파일 가져오기"
                onClick={() => window.dispatchEvent(new CustomEvent('pm:tasks-import'))}
              >
                <span className="sidebar-icon"><Upload size={18} /></span>
                <span className="sidebar-label">가져오기</span>
              </button>
            </>
          )}
        </nav>
        <main className="app-main">
          <Outlet />
        </main>
      </div>
      <footer className="app-footer">
        <span className="version-info">ver 0.9.8_51 · 2026-06-15</span>
      </footer>
    </div>
  );
}
