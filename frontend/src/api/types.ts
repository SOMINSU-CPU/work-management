/* ================================================================
 * 백엔드(Spring Boot) DTO 에 대응하는 TypeScript 타입
 * — 실제 응답 필드명과 1:1 매칭 (snake / 단축형 그대로 유지)
 * ================================================================ */

export type AuthRole = 'member' | 'leader' | 'admin';

export interface Worker {
  id: number;
  name: string;
  department?: string;
  orgId?: number | null;
  position?: string;
  role?: string;
  capacity?: number;
  loginId?: string;
  authRole?: AuthRole;
  createdAt?: string;
  updatedAt?: string;
}

export interface Org {
  id: number;
  parentId?: number | null;
  name: string;
  sortOrder?: number;
}

/** 백엔드 enum (V1__init_schema.sql 기준) */
export type TaskStatus = 'not-started' | 'in-progress' | 'completed' | 'on-hold';
export type TaskPriority = 'low' | 'medium' | 'high';

export interface Assignment {
  workerId: number;
  hours: number;
}

export interface Task {
  id: number;
  parentId?: number | null;
  sortOrder: number;
  name: string;
  desc?: string;
  start?: string;
  end?: string;
  progress: number;
  status: TaskStatus;
  priority: TaskPriority;
  predecessors?: string;
  milestone?: boolean;
  /** 구분선 — 작업이 아닌 목록 구분용 (일정/상태/진행률/담당자 없음) */
  isDivider?: boolean;
  /** [v0.9.7_122] slim 응답에서도 desc 존재 여부 (목록의 ⋯ 버튼 amber dot 표시용) */
  hasDesc?: boolean;
  /** [v0.9.7_127] 작업명 글자색 — null 이면 기본(흰색) / overdue 는 빨강 강제 */
  nameColor?: 'yellow' | 'blue' | 'gray' | 'white' | 'red' | null;
  tags?: string[];
  assignments: Assignment[];
  updatedAt?: string;
  /** 최초 계획 시작일 (베이스라인) */
  plannedStart?: string;
  /** 최초 계획 종료일 (베이스라인) */
  plannedEnd?: string;
  /** 실제 완료 시점 */
  completedAt?: string;
  /** 실제 투입 시간 */
  actualHours?: number;
}

export interface TaskListResponse {
  total: number;
  count: number;
  items: Task[];
}

export interface TaskFilter {
  status?: string;
  priority?: string;
  search?: string;
  assignee?: string | number;
  start_from?: string;
  start_to?: string;
  end_from?: string;
  end_to?: string;
  hide_completed?: boolean;
  overdue?: boolean;
  milestone?: boolean;
  parent_id?: number | null;
  limit?: number;
  offset?: number;
  include_ancestors?: boolean;
  exclude_roots?: string;
  include_incomplete?: boolean;
  roots_only?: boolean;
  include_descendants?: boolean;
  /** 응답 슬림화 — desc/actualHours/completedAt 제외 (목록 응답 ~30% 축소) */
  slim?: boolean;
}

export type AttachmentKind =
  | 'post' | 'post-image' | 'post-file' | 'post-text'
  | 'note' | 'link' | 'image' | 'document' | 'file';

export interface Attachment {
  id: number;
  taskId: number;
  kind: AttachmentKind;
  title?: string;
  filename?: string;
  originalName?: string;
  mimeType?: string;
  sizeBytes?: number;
  textContent?: string;
  uploadedBy?: string;
  uploadedAt?: string;
  downloadUrl?: string;
  postGroupId?: number | null;
  blockOrder?: number;
}

export interface PostBlockInput {
  id: string;
  file: File | null;
  description: string;
  previewUrl?: string;
}

/** 변경 이력 엔트리 */
export interface ChangeLogEntry {
  id: number;
  taskId: number;
  taskName: string;
  /** 최상위 루트 작업 (트리의 최상단 조상) — 작업 자체가 루트면 자기 자신 */
  rootId?: number | null;
  rootName?: string | null;
  changedBy?: string;
  changedById?: number;
  changedAt?: string;
  action: string;
  fieldName?: string;
  oldValue?: string;
  newValue?: string;
}

/** 백엔드 v_worker_load 뷰 응답 */
export interface WorkloadRow {
  worker_id: number;
  worker_name: string;
  worker_role?: string;
  daily_capacity: number;
  task_count: number;
  total_hours: number;
  completed_hours: number;
}

export interface OverdueTask {
  id: number;
  name: string;
  end?: string;
  status: TaskStatus;
  priority: TaskPriority;
  daysOverdue?: number;
}

/** 백엔드 /api/analytics/summary 응답 */
export interface AnalyticsSummary {
  total: number;
  total_root: number;
  total_leaf: number;
  completed: number;
  completed_root: number;
  completed_leaf: number;
  in_progress: number;
  in_progress_root: number;
  in_progress_leaf: number;
  overdue: number;
  overdue_root: number;
  overdue_leaf: number;
  avg_progress: number;
  workers: number;
}

/* [v0.9.8_46] 휴지통 — 삭제된 작업(하위트리 포함) 스냅샷 */
export interface DeletedTask {
  id: number;            // 휴지통 항목 id
  originalId: number;    // 원래 작업 id
  name: string;          // 삭제된 작업명
  rootName: string | null; // 최상위 프로젝트명
  taskCount: number;     // 함께 삭제된 작업 수(하위트리 포함)
  deletedBy: string | null;
  deletedAt: string;     // 삭제 시각
  daysLeft: number;      // 자동 영구삭제까지 남은 일수 (30일 보관)
}
