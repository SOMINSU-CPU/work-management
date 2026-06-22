import axios from 'axios';
import type {
  Attachment,
  AnalyticsSummary,
  ChangeLogEntry,
  DeletedTask,
  Org,
  OverdueTask,
  PostBlockInput,
  Task,
  TaskFilter,
  TaskListResponse,
  Worker,
  WorkloadRow,
} from './types';

/**
 * Spring Boot 백엔드 REST 클라이언트
 * - 개발: Vite proxy (/api → http://localhost:8765)
 * - 운영: 동일 origin 에서 static 으로 서빙되므로 baseURL 이 '' 로 충분
 */
const api = axios.create({
  baseURL: '',
  timeout: 30000,
  headers: { 'Content-Type': 'application/json' },
});

api.interceptors.response.use(
  (r) => r,
  (err) => {
    if (err.response?.status === 401) {
      console.warn('[api] unauthorized');
    }
    return Promise.reject(err);
  }
);

/* ---------- Auth ---------- */
export const authApi = {
  login: (loginId: string, password: string) =>
    api.post<Worker>('/api/auth/login', { loginId, password }).then((r) => r.data),
};

/* ---------- Analytics Dashboard (서버 집계 — perf v0.9.6_89) ---------- */
export interface DashboardTaskMini {
  id: number;
  rootId: number;
  rootName: string;
  name: string;
  start: string | null;
  end: string | null;
  progress: number;
  status: string;
}
export interface DashboardDueBucket {
  totalCount: number;
  doneCount: number;
  rootCount: number;
  list: DashboardTaskMini[];
}
export interface AnalyticsDashboard {
  total: number;
  totalRoot: number;
  totalLeaf: number;
  byStatus: Record<string, number>;
  byPriority: Record<string, number>;
  overallProgress: number;
  overdueCount: number;
  overdueRoot: number;
  overdueLeaf: number;
  overdueList: DashboardTaskMini[];
  dueWeekKpi: DashboardDueBucket;
  dueMonthKpi: DashboardDueBucket;
  dueThisWeek: DashboardDueBucket;
  dueThisMonth: DashboardDueBucket;
  wkRangeStart: string;
  wkRangeEnd: string;
  mRangeStart: string;
  mRangeEnd: string;
}
export const analyticsDashboardApi = {
  get: (opts: { workerIds?: number[]; weekOffset?: number; monthOffset?: number; listLimit?: number } = {}) => {
    const params: Record<string, string> = {};
    if (opts.workerIds && opts.workerIds.length > 0) params.workerIds = opts.workerIds.join(',');
    if (opts.weekOffset != null) params.weekOffset = String(opts.weekOffset);
    if (opts.monthOffset != null) params.monthOffset = String(opts.monthOffset);
    if (opts.listLimit != null) params.listLimit = String(opts.listLimit);
    const qs = new URLSearchParams(params).toString();
    return api.get<AnalyticsDashboard>(`/api/analytics/dashboard${qs ? '?' + qs : ''}`).then((r) => r.data);
  },
};

/* ---------- Announcements (경량 공지) ---------- */
export interface Announcement {
  id: number;
  title: string;
  body: string;
  periodFrom?: string;
  periodTo?: string;
  reason?: string;
  createdBy?: string;
  createdAt?: string;
}
export const announcementsApi = {
  current: () =>
    api.get<Announcement | null>('/api/announcements/current', { validateStatus: (s) => s === 200 || s === 204 })
      .then((r) => (r.status === 204 ? null : r.data)),
  publish: (payload: {
    authRole: string;
    title: string;
    body: string;
    periodFrom?: string;
    periodTo?: string;
    reason?: string;
    createdBy?: string;
  }) => api.post<Announcement>('/api/announcements', payload).then((r) => r.data),
  clear: (authRole: string) =>
    api.delete('/api/announcements/current', { data: { authRole } }).then((r) => r.data),
};

/* ---------- Workers ---------- */
/* ---------- Organizations ---------- */
export const orgsApi = {
  list: () => api.get<Org[]>('/api/orgs').then((r) => r.data),
  create: (o: Partial<Org>) => api.post<{ id: number }>('/api/orgs', o).then((r) => r.data),
  update: (id: number, o: Partial<Org>) => api.put(`/api/orgs/${id}`, o).then((r) => r.data),
  remove: (id: number) => api.delete(`/api/orgs/${id}`).then((r) => r.data),
};

export const workersApi = {
  list: () => api.get<Worker[]>('/api/workers').then((r) => r.data),
  create: (w: Partial<Worker>) =>
    api.post<Worker>('/api/workers', w).then((r) => r.data),
  update: (id: number, w: Partial<Worker>) =>
    api.put<Worker>(`/api/workers/${id}`, w).then((r) => r.data),
  remove: (id: number) =>
    api.delete(`/api/workers/${id}`).then((r) => r.data),
  /** 로그인 ID 중복 확인 */
  checkLoginId: (loginId: string, excludeId?: number) =>
    api.get<{ taken: boolean }>('/api/workers/check-login-id', {
      params: { loginId, excludeId },
    }).then((r) => r.data.taken),
};

/* ---------- Tasks ---------- */
function buildQuery(filter: Record<string, unknown>) {
  const q = new URLSearchParams();
  Object.entries(filter).forEach(([k, v]) => {
    if (v === null || v === undefined || v === '' || v === false) return;
    q.set(k, v === true ? '1' : String(v));
  });
  const s = q.toString();
  return s ? `?${s}` : '';
}

export const tasksApi = {
  list: (filter: TaskFilter = {}) =>
    api
      .get<TaskListResponse>(`/api/tasks${buildQuery(filter as Record<string, unknown>)}`)
      .then((r) => r.data),

  /**
   * 대량 데이터용 — 서버 limit(50,000) 에 걸리지 않도록 offset 로 반복 조회해 전체 items 를 모음.
   * 분석/보고서/엑셀 충돌검사 등 전체 집합이 필요한 곳에서 사용.
   * @param pageSize 내부 배치 크기 (기본 5000) — 한 요청당 전송량 절충
   */
  listAll: async (filter: TaskFilter = {}, pageSize = 5000): Promise<TaskListResponse> => {
    const first = await api.get<TaskListResponse>(
      `/api/tasks${buildQuery({ ...filter, limit: pageSize, offset: 0 } as Record<string, unknown>)}`
    ).then((r) => r.data);
    if (first.total <= first.items.length) return first;
    // 추가 페이지 필요 — 병렬 fetch (직렬은 느리고, 이 API 는 읽기 전용이라 race 없음)
    const pages: Promise<TaskListResponse>[] = [];
    for (let off = first.items.length; off < first.total; off += pageSize) {
      pages.push(api.get<TaskListResponse>(
        `/api/tasks${buildQuery({ ...filter, limit: pageSize, offset: off } as Record<string, unknown>)}`
      ).then((r) => r.data));
    }
    const rest = await Promise.all(pages);
    const items = [...first.items];
    for (const p of rest) items.push(...p.items);
    return { total: first.total, count: items.length, items };
  },

  /** 단일 작업 풀데이터 (desc 포함) — 모달 편집 시 사용 (slim 목록 보완) */
  getOne: (id: number) =>
    api.get<Task>(`/api/tasks/${id}`).then((r) => r.data),

  create: (t: Partial<Task>) =>
    api.post<Task>('/api/tasks', t).then((r) => r.data),

  update: (id: number, t: Partial<Task> & { expectedUpdatedAt?: string }) =>
    api.put<Task>(`/api/tasks/${id}`, t).then((r) => r.data),

  patch: (id: number, t: Partial<Task>) =>
    api.patch<Task>(`/api/tasks/${id}`, t).then((r) => r.data),

  remove: (id: number, changedBy?: string, changedById?: number) => {
    const params: Record<string, string> = {};
    if (changedBy) params.changedBy = changedBy;
    if (changedById) params.changedById = String(changedById);
    return api.delete(`/api/tasks/${id}`, { params }).then((r) => r.data);
  },

  setTags: (id: number, tags: string[]) =>
    api.post(`/api/tasks/${id}/tags`, { tags }).then((r) => r.data),

  setAssignments: (
    id: number,
    assignments: { workerId: number; hours?: number }[]
  ) =>
    api
      .post(`/api/tasks/${id}/assignments`, { assignments })
      .then((r) => r.data),

  reorder: (
    ops: { id: number; sortOrder: number; parentId?: number | null }[]
  ) => api.post('/api/tasks/reorder', ops).then((r) => r.data),

  history: (id: number) =>
    api.get(`/api/tasks/${id}/history`).then((r) => r.data),

  /** 베이스라인(계획 일정) 리셋 — 관리자 전용. cascade=true: 하위 전체 */
  resetBaseline: (id: number, authRole: string, cascade = true) =>
    api.post<{ ok: boolean; affected: number; cascade: boolean }>(
      `/api/tasks/${id}/baseline`,
      { authRole, cascade }
    ).then((r) => r.data),

  /** 경량 버전 체크 — 폴링 시 전체 목록 대신 이 값만 비교 */
  version: () =>
    api.get<{ v: string }>('/api/tasks/version').then((r) => r.data.v),

  /** 변경 이력 조회 (서버 사이드 페이지네이션 + 필터) */
  changelog: (filter: { workerIds?: number[]; limit?: number; offset?: number; dateFrom?: string; dateTo?: string; taskName?: string; changedById?: number; fieldName?: string }) => {
    const params: Record<string, string> = {};
    if (filter.workerIds?.length) params.workerIds = filter.workerIds.join(',');
    if (filter.limit) params.limit = String(filter.limit);
    if (filter.offset) params.offset = String(filter.offset);
    if (filter.dateFrom) params.dateFrom = filter.dateFrom;
    if (filter.dateTo) params.dateTo = filter.dateTo;
    if (filter.taskName) params.taskName = filter.taskName;
    if (filter.changedById) params.changedById = String(filter.changedById);
    if (filter.fieldName) params.fieldName = filter.fieldName;
    return api.get<{ items: ChangeLogEntry[]; total: number }>('/api/tasks/changelog', { params }).then((r) => r.data);
  },
};

/* ---------- Attachments ---------- */
export const attachmentsApi = {
  list: (taskId: number) =>
    api.get<Attachment[]>(`/api/tasks/${taskId}/attachments`).then((r) => r.data),

  counts: () =>
    api.get<Record<string, number>>('/api/attachments/counts').then((r) => r.data),

  uploadMultiBlock: (
    taskId: number,
    blocks: PostBlockInput[],
    uploadedBy?: string
  ) => {
    const fd = new FormData();
    const emptyBlob = new Blob([], { type: 'application/octet-stream' });
    blocks.forEach((b) => {
      fd.append(
        'files',
        b.file ?? new File([emptyBlob], '__empty__', { type: 'application/octet-stream' })
      );
      fd.append('descriptions', b.description || '');
    });
    if (uploadedBy) fd.append('uploaded_by', uploadedBy);
    return api
      .post<Attachment[]>(`/api/tasks/${taskId}/attachments/post`, fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      .then((r) => r.data);
  },

  updateBlock: (id: number, textContent: string) =>
    api.put(`/api/attachments/${id}`, { kind: 'post-block', textContent }).then((r) => r.data),

  removeFile: (id: number) =>
    api.delete(`/api/attachments/${id}/file`).then((r) => r.data),

  remove: (id: number) =>
    api.delete(`/api/attachments/${id}`).then((r) => r.data),
  downloadUrl: (id: number) => `/api/attachments/${id}/download`,
};

/* ---------- Analytics ---------- */
export const analyticsApi = {
  workload: () =>
    api.get<WorkloadRow[]>('/api/analytics/workload').then((r) => r.data),
  overdue: () =>
    api.get<OverdueTask[]>('/api/analytics/overdue').then((r) => r.data),
  summary: () =>
    api.get<AnalyticsSummary>('/api/analytics/summary').then((r) => r.data),
};

export const healthApi = {
  check: () =>
    api.get<{ ok: boolean; db: boolean }>('/api/health').then((r) => r.data),
};

/* ---------- Trash (휴지통 / Soft delete 복구) ---------- */
export const trashApi = {
  list: () => api.get<DeletedTask[]>('/api/trash').then((r) => r.data),
  restore: (id: number) =>
    api.post(`/api/trash/${id}/restore`).then((r) => r.data),
  remove: (id: number) =>
    api.delete(`/api/trash/${id}`).then((r) => r.data),
};

/* ---------- Board (게시판) ---------- */
export interface BoardComment {
  id: number;
  postId: number;
  mine: boolean;
  isAdmin: boolean;
  content: string;
  createdAt: string;
  updatedAt: string;
}
export interface BoardImage {
  id: number;
  postId: number;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  url: string;
  createdAt: string;
}
export interface BoardPost {
  id: number;
  category: string;
  title: string;
  content?: string;
  mine: boolean;
  status: string;
  commentCount: number;
  imageCount: number;
  comments?: BoardComment[];
  images?: BoardImage[];
  createdAt: string;
  updatedAt: string;
}

export const boardApi = {
  list: (requesterId: number, category?: string) =>
    api.get<BoardPost[]>('/api/board', { params: { requesterId, category: category || undefined } }).then((r) => r.data),
  detail: (id: number, requesterId: number) =>
    api.get<BoardPost>(`/api/board/${id}`, { params: { requesterId } }).then((r) => r.data),
  create: (data: { category: string; title: string; content: string; authorId: number }) =>
    api.post<{ id: number }>('/api/board', data).then((r) => r.data),
  update: (id: number, data: { requesterId: number; title?: string; content?: string; status?: string }) =>
    api.put(`/api/board/${id}`, data).then((r) => r.data),
  remove: (id: number, requesterId: number) =>
    api.delete(`/api/board/${id}`, { params: { requesterId } }).then((r) => r.data),
  addComment: (postId: number, data: { content: string; authorId: number }) =>
    api.post<{ id: number }>(`/api/board/${postId}/comments`, data).then((r) => r.data),
  updateComment: (commentId: number, data: { content: string; requesterId: number }) =>
    api.put(`/api/board/comments/${commentId}`, data).then((r) => r.data),
  removeComment: (commentId: number, requesterId: number) =>
    api.delete(`/api/board/comments/${commentId}`, { params: { requesterId } }).then((r) => r.data),
  uploadImages: (postId: number, files: File[], requesterId: number) => {
    const fd = new FormData();
    files.forEach((f) => fd.append('files', f));
    fd.append('requesterId', String(requesterId));
    return api.post<BoardImage[]>(`/api/board/${postId}/images`, fd, {
      headers: { 'Content-Type': 'multipart/form-data' },
    }).then((r) => r.data);
  },
  removeImage: (imageId: number, requesterId: number) =>
    api.delete(`/api/board/images/${imageId}`, { params: { requesterId } }).then((r) => r.data),
};

/* ============================================================
 * Snapshots API — 데이터 스냅샷 (보관) 기능 (v0.9.6_33)
 * ========================================================= */
export interface Snapshot {
  id: number;
  name: string;
  description: string | null;
  createdAt: string;
  createdBy: string | null;
  taskCount: number;
}

export const snapshotsApi = {
  list: () => api.get<Snapshot[]>('/api/snapshots').then((r) => r.data),
  create: (data: { name: string; description?: string; createdBy?: string }) =>
    api.post<{ id: number; name: string; taskCount: number }>('/api/snapshots', data).then((r) => r.data),
  getTasks: (id: number) =>
    api.get<TaskListResponse & { snapshot: Snapshot }>(`/api/snapshots/${id}/tasks`).then((r) => r.data),
  remove: (id: number) =>
    api.delete<{ ok: boolean }>(`/api/snapshots/${id}`).then((r) => r.data),
};

export default api;
