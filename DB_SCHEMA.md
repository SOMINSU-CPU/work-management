# PMTool Database Schema

**DB**: MariaDB 11.4
**Character Set**: `utf8mb4` / `utf8mb4_uca1400_ai_ci`
**Engine**: InnoDB
**Timezone**: `Asia/Seoul`

마지막 업데이트: **2026-06-12** (v0.9.8_46 — 휴지통 deleted_tasks 추가)

---

## 📐 ER 다이어그램 (텍스트)

```
 organizations (자기참조)
        │ 1
        │
        │ 0..n
     workers ──────┐
        │ 1        │ 1
        │          │
        │ 0..n     │ 0..n
 task_assignments  board_posts ──── board_images
        │ n                │ 1
        │ ┌────────────────┤
        │ │                │ 0..n
        │ 1            board_comments
     tasks (자기참조, 트리)
        │ 1
        ├─── 0..n  task_attachments
        ├─── 0..n  task_progress_history
        ├─── 0..n  task_change_log  (FK 없음, soft reference)
        └─── 0..n  task_tags

 deleted_tasks (FK 없음 — 삭제 작업의 JSON 스냅샷 보관, 30일)
```

## `deleted_tasks` (휴지통)

삭제된 작업(하위트리 포함)을 hard delete 직전 JSON 스냅샷으로 보관. 30일 경과분은 목록 조회 시 자동 정리. FK 없음(원본 tasks 행은 삭제됨).

| 컬럼 | 타입 | 설명 |
|---|---|---|
| `id` | INT PK AI | 휴지통 항목 id |
| `original_id` | INT | 삭제된 하위트리 루트(삭제 대상) 작업 id |
| `parent_id` | INT NULL | 삭제 당시 루트의 부모 id (복구 시 존재하면 연결, 없으면 root 로) |
| `name` | VARCHAR(255) | 삭제 대상 작업명 |
| `root_name` | VARCHAR(255) NULL | 최상위 프로젝트명 (목록 표시용) |
| `task_count` | INT | 스냅샷 포함 작업 수(하위트리) |
| `payload` | LONGTEXT | JSON `{ tasks, assignments, tags }` |
| `deleted_by` / `deleted_by_id` | VARCHAR/INT NULL | 삭제 수행자 |
| `deleted_at` | TIMESTAMP | 삭제 시각 (INDEX `idx_del_at`) |

---

## 📑 테이블 목록

| # | 테이블 | 설명 | 레코드 규모 (운영 기준) |
|---|---|---|---|
| 1 | [`tasks`](#1-tasks) | 작업 (트리 구조, WBS) | ~1,300 |
| 2 | [`task_assignments`](#2-task_assignments) | 작업 담당자 배정 | ~2,200 |
| 3 | [`task_attachments`](#3-task_attachments) | 작업 첨부 파일/텍스트 | ~30 |
| 4 | [`task_tags`](#4-task_tags) | 작업 태그 (고객/거래처 등) | 수십 |
| 5 | [`task_progress_history`](#5-task_progress_history) | 진행률·상태 이력 | ~1,500 |
| 6 | [`task_change_log`](#6-task_change_log) | 필드 변경 감사 로그 | ~1,100 |
| 7 | [`workers`](#7-workers) | 작업자/사용자 | ~30~60 |
| 8 | [`organizations`](#8-organizations) | 조직 (트리 구조) | ~40 |
| 9 | [`board_posts`](#9-board_posts) | 게시판 게시글 | ~5 |
| 10 | [`board_comments`](#10-board_comments) | 게시판 댓글 | ~3 |
| 11 | [`board_images`](#11-board_images) | 게시판 이미지 첨부 | ~10 |
| 12 | `deleted_tasks` | 휴지통 — 삭제 작업 스냅샷(JSON, 30일 보관) | 가변 |

### 뷰 (VIEW)

| 뷰 | 용도 |
|---|---|
| [`v_leaf_tasks`](#view-v_leaf_tasks) | 하위 작업이 없는 leaf tasks |
| [`v_overdue_tasks`](#view-v_overdue_tasks) | 종료일 초과 + 미완료 leaf tasks |
| [`v_worker_load`](#view-v_worker_load) | 작업자별 부하/공수 집계 |

---

## 1. `tasks`

작업(Task) 본체. **자기참조 트리 구조**로 상위/하위 작업을 표현.

| 컬럼 | 타입 | NULL | 기본값 | 설명 |
|---|---|---|---|---|
| `id` | INT AUTO_INCREMENT | NO | - | PK |
| `parent_id` | INT | YES | NULL | 상위 작업 (루트는 NULL), FK → tasks.id ON DELETE CASCADE |
| `sort_order` | INT | NO | 0 | 형제 내 정렬 순서 |
| `name` | VARCHAR(255) | NO | - | 작업명 |
| `description` | TEXT | YES | NULL | 상세 설명 |
| `start_date` | DATE | NO | - | 시작일 (상위는 하위 MIN 자동) |
| `end_date` | DATE | NO | - | 종료일 (상위는 하위 MAX 자동) |
| `progress` | TINYINT | NO | 0 | 진행률 0~100 |
| `status` | VARCHAR(20) | NO | 'not-started' | `not-started` / `in-progress` / `completed` / `on-hold` |
| `priority` | VARCHAR(10) | NO | 'medium' | `high` / `medium` / `low` |
| `predecessors` | VARCHAR(255) | NO | '' | 선행 작업 ID 콤마 구분 (예: "3,7") |
| `milestone` | TINYINT(1) | NO | 0 | 1=마일스톤 (start=end) |
| `created_at` | TIMESTAMP | NO | CURRENT_TIMESTAMP | |
| `updated_at` | TIMESTAMP | NO | CURRENT_TIMESTAMP ON UPDATE | |
| `planned_start` | DATE | YES | NULL | 최초 계획 시작일 (베이스라인) — 생성 시 `start_date` 복사, 관리자 리셋 외 불변 (v0.9.3_1) |
| `planned_end` | DATE | YES | NULL | 최초 계획 종료일 (베이스라인) (v0.9.3_1) |
| `completed_at` | TIMESTAMP | YES | NULL | 실제 완료 시점 (status→completed 전환 시 자동 기록, 되돌리면 NULL) (v0.9.3_1) |
| `actual_hours` | DECIMAL(6,2) | NO | 0.00 | 실제 투입 시간 (수동 입력) (v0.9.3_1) |

**인덱스**: `idx_parent`, `idx_sort`, `idx_status`, `idx_priority`, `idx_dates(start,end)`, `idx_end`, `idx_status_end`, `idx_milestone`, `idx_updated`, `idx_planned_end`, `idx_completed_at`, FULLTEXT `ftx_name_desc(name, description)`

**참고**:
- 상위 작업 삭제 시 하위 작업 `CASCADE` 삭제
- `recalculateParentDates` 트리거 효과: 하위 변경 시 상위 `start_date`/`end_date`만 자동 갱신 (progress/status는 자동 갱신 **안 함** — 집계는 SQL에서 재귀 CTE로 계산)
- **베이스라인(`planned_*`) 정책**:
  - 작업 생성 시 `start/end_date`를 1회 복사 → 이후 절대 자동 수정되지 않음
  - 관리자 `POST /api/tasks/{id}/baseline` 호출 시에만 `planned_*` = 현재 `start/end_date` 로 덮어씀 (재귀 CTE로 하위 전체 cascade 가능)
  - 납기 준수 판단: `completed_at <= planned_end` (date 비교), 일정 편차: `end_date - planned_end`
- **`completed_at` 자동 기록 규칙**: `TaskService.applyCompletedAt()` 가 PUT/PATCH 처리 중 `prevStatus`와 현재 status를 비교 — not-completed → completed 전환 시 `Instant.now()` 기록, 역전환 시 NULL

---

## 2. `task_assignments`

작업에 배정된 작업자와 일일 할당 시간.

| 컬럼 | 타입 | NULL | 기본값 | 설명 |
|---|---|---|---|---|
| `id` | INT AUTO_INCREMENT | NO | - | PK |
| `task_id` | INT | NO | - | FK → tasks.id ON DELETE CASCADE |
| `worker_id` | INT | NO | - | FK → workers.id ON DELETE CASCADE |
| `hours_per_day` | DECIMAL(4,1) | NO | 4.0 | 일 투입 시간 |

**제약**: `UNIQUE(task_id, worker_id)`
**인덱스**: `idx_worker`

---

## 3. `task_attachments`

작업에 붙은 첨부 파일 또는 텍스트 블록. 여러 블록을 `post_group_id`로 묶어 한 게시물처럼 관리 가능.

| 컬럼 | 타입 | NULL | 기본값 | 설명 |
|---|---|---|---|---|
| `id` | BIGINT AUTO_INCREMENT | NO | - | PK |
| `task_id` | INT | NO | - | FK → tasks.id ON DELETE CASCADE |
| `kind` | VARCHAR(20) | NO | 'file' | `file` / `text` / `image` 등 |
| `title` | VARCHAR(255) | NO | - | 제목 |
| `filename` | VARCHAR(255) | YES | NULL | 저장 파일명 |
| `original_name` | VARCHAR(255) | YES | NULL | 원본 파일명 |
| `mime_type` | VARCHAR(120) | YES | NULL | |
| `size_bytes` | BIGINT | YES | NULL | |
| `text_content` | MEDIUMTEXT | YES | NULL | 텍스트 블록 본문 |
| `uploaded_by` | VARCHAR(80) | YES | NULL | 업로더 이름 |
| `uploaded_at` | TIMESTAMP | NO | CURRENT_TIMESTAMP | |
| `post_group_id` | BIGINT | YES | NULL | 같은 게시물에 속한 블록 그룹 ID |
| `block_order` | INT | NO | 0 | 그룹 내 정렬 순서 |

**인덱스**: `idx_task_att`, `idx_kind`, `idx_task_attachments_post_group(post_group_id, block_order)`, FULLTEXT `ftx_attachment_text(title, text_content)`

---

## 4. `task_tags`

작업에 붙는 자유 텍스트 태그 (고객/거래처/요청자 등).

| 컬럼 | 타입 | NULL | 기본값 | 설명 |
|---|---|---|---|---|
| `id` | INT AUTO_INCREMENT | NO | - | PK |
| `task_id` | INT | NO | - | FK → tasks.id ON DELETE CASCADE |
| `name` | VARCHAR(100) | NO | - | 태그 문자열 |

**인덱스**: `idx_tag_task`

**참고**: v0.9.0_10부터 추가. Flyway V7 마이그레이션 또는 수동 생성.

---

## 5. `task_progress_history`

진행률/상태 변경 스냅샷 이력.

| 컬럼 | 타입 | NULL | 기본값 | 설명 |
|---|---|---|---|---|
| `id` | BIGINT AUTO_INCREMENT | NO | - | PK |
| `task_id` | INT | NO | - | FK → tasks.id ON DELETE CASCADE |
| `changed_at` | TIMESTAMP | NO | CURRENT_TIMESTAMP | |
| `progress` | TINYINT | NO | - | 당시 진행률 |
| `status` | VARCHAR(20) | NO | - | 당시 상태 |
| `note` | VARCHAR(255) | YES | NULL | `created` / `updated` / `inline-edit` 등 |

**인덱스**: `idx_task_time(task_id, changed_at)`

---

## 6. `task_change_log`

필드 단위 변경 감사 로그 (변경이력 페이지 원천 데이터).

| 컬럼 | 타입 | NULL | 기본값 | 설명 |
|---|---|---|---|---|
| `id` | BIGINT AUTO_INCREMENT | NO | - | PK |
| `task_id` | INT | NO | - | (FK 없음, soft reference) |
| `task_name` | VARCHAR(255) | NO | '' | 스냅샷 작업명 (삭제 후에도 조회 가능) |
| `changed_by` | VARCHAR(100) | YES | NULL | 변경자 이름 |
| `changed_by_id` | INT | YES | NULL | 변경자 worker_id |
| `changed_at` | TIMESTAMP | NO | CURRENT_TIMESTAMP | |
| `action` | VARCHAR(30) | NO | 'update' | `create` / `update` / `delete` 등 |
| `field_name` | VARCHAR(50) | YES | NULL | 변경된 필드명 |
| `old_value` | TEXT | YES | NULL | 이전 값 (v0.9.7_148: VARCHAR(500)→TEXT) |
| `new_value` | TEXT | YES | NULL | 변경 값 (v0.9.7_148: VARCHAR(500)→TEXT) |

**인덱스**: `idx_change_at`, `idx_changed_by_id`, `idx_task_id`

**참고**: FK 없음 — 작업 삭제 후에도 이력 보존.

---

## 7. `workers`

작업자이자 시스템 사용자.

| 컬럼 | 타입 | NULL | 기본값 | 설명 |
|---|---|---|---|---|
| `id` | INT AUTO_INCREMENT | NO | - | PK |
| `name` | VARCHAR(80) | NO | - | 이름 |
| `department` | VARCHAR(120) | YES | NULL | 조직명 (레거시, `org_id` 우선) |
| `org_id` | INT | YES | NULL | FK(soft) → organizations.id |
| `position` | VARCHAR(80) | YES | NULL | 직급 (사장, 부장, 과장, 대리, 사원 등) |
| `role` | VARCHAR(120) | YES | NULL | 역할 (그룹장/팀장/팀원/대표이사 등) |
| `capacity` | DECIMAL(4,1) | NO | 8.0 | 일 가용 시간 (기본 8h) |
| `login_id` | VARCHAR(80) | YES | NULL | 로그인 ID (UNIQUE) |
| `password_hash` | VARCHAR(255) | YES | NULL | BCrypt 해시 |
| `auth_role` | VARCHAR(20) | NO | 'member' | `admin` / `leader` / `member` |
| `created_at` | TIMESTAMP | NO | CURRENT_TIMESTAMP | |
| `updated_at` | TIMESTAMP | NO | CURRENT_TIMESTAMP ON UPDATE | |

**제약**: `UNIQUE(login_id)`
**인덱스**: `idx_department`, `idx_position`

**참고**: `auth_role`은 시스템 접근 권한, `role`은 조직 내 역할. 프론트 권한 체크는 두 값 모두 사용.

---

## 8. `organizations`

조직 구조 (자기참조 트리).

| 컬럼 | 타입 | NULL | 기본값 | 설명 |
|---|---|---|---|---|
| `id` | INT AUTO_INCREMENT | NO | - | PK |
| `parent_id` | INT | YES | NULL | 상위 조직 (루트는 NULL), FK → organizations.id ON DELETE CASCADE |
| `name` | VARCHAR(120) | NO | - | 조직명 |
| `sort_order` | INT | NO | 0 | 형제 내 정렬 |
| `created_at` | TIMESTAMP | NO | CURRENT_TIMESTAMP | |
| `updated_at` | TIMESTAMP | NO | CURRENT_TIMESTAMP ON UPDATE | |

**인덱스**: `idx_org_parent`

**예시 계층**:
```
회사 (root)
├─ R&D 그룹
│  ├─ AI팀
│  └─ 플랫폼팀
└─ 경영지원
```

---

## 9. `board_posts`

개선요청/Q&A 게시판 글.

| 컬럼 | 타입 | NULL | 기본값 | 설명 |
|---|---|---|---|---|
| `id` | INT AUTO_INCREMENT | NO | - | PK |
| `category` | VARCHAR(20) | NO | 'improvement' | `improvement` / `qna` 등 |
| `title` | VARCHAR(200) | NO | - | 제목 |
| `content` | TEXT | YES | NULL | 본문 |
| `author_id` | INT | NO | - | FK → workers.id ON DELETE CASCADE |
| `status` | VARCHAR(20) | NO | 'open' | `open` / `resolved` / `closed` 등 |
| `created_at` | TIMESTAMP | NO | CURRENT_TIMESTAMP | |
| `updated_at` | TIMESTAMP | NO | CURRENT_TIMESTAMP ON UPDATE | |

**인덱스**: `idx_board_category`, `idx_board_status`, `idx_board_created(created_at DESC)`

---

## 10. `board_comments`

게시판 댓글.

| 컬럼 | 타입 | NULL | 기본값 | 설명 |
|---|---|---|---|---|
| `id` | INT AUTO_INCREMENT | NO | - | PK |
| `post_id` | INT | NO | - | FK → board_posts.id ON DELETE CASCADE |
| `author_id` | INT | NO | - | FK → workers.id ON DELETE CASCADE |
| `content` | TEXT | NO | - | 본문 |
| `created_at` | TIMESTAMP | NO | CURRENT_TIMESTAMP | |
| `updated_at` | TIMESTAMP | NO | CURRENT_TIMESTAMP ON UPDATE | |

**인덱스**: `idx_comment_post`

**권한 정책**: 댓글은 게시글 작성자 + 관리자만 작성 가능 (애플리케이션 레벨).

---

## 11. `board_images`

게시판 이미지 첨부.

| 컬럼 | 타입 | NULL | 기본값 | 설명 |
|---|---|---|---|---|
| `id` | INT AUTO_INCREMENT | NO | - | PK |
| `post_id` | INT | NO | - | FK → board_posts.id ON DELETE CASCADE |
| `filename` | VARCHAR(255) | NO | - | 저장 파일명 (uploads 폴더) |
| `original_name` | VARCHAR(255) | YES | NULL | 원본 파일명 |
| `mime_type` | VARCHAR(120) | YES | NULL | |
| `size_bytes` | BIGINT | YES | 0 | |
| `created_at` | TIMESTAMP | NO | CURRENT_TIMESTAMP | |

**인덱스**: `idx_board_image_post`

---

## VIEW: `v_leaf_tasks`

자식이 없는 leaf 작업만 필터링한 뷰 (분석용).

```sql
SELECT t.* FROM tasks t
WHERE NOT EXISTS (SELECT 1 FROM tasks c WHERE c.parent_id = t.id LIMIT 1);
```

---

## VIEW: `v_overdue_tasks`

leaf 중 종료일이 오늘 이전이고 미완료인 지연 작업.

```sql
SELECT t.* FROM v_leaf_tasks t
WHERE t.end_date < CURDATE() AND t.status <> 'completed';
```

---

## VIEW: `v_worker_load`

작업자별 작업 수/총 공수/완료 공수 집계.

```sql
SELECT
  w.id AS worker_id, w.name AS worker_name, w.role AS worker_role,
  w.capacity AS daily_capacity,
  COUNT(DISTINCT a.task_id) AS task_count,
  COALESCE(SUM(a.hours_per_day * (DATEDIFF(t.end_date, t.start_date) + 1)), 0) AS total_hours,
  COALESCE(SUM(a.hours_per_day * (DATEDIFF(t.end_date, t.start_date) + 1) * (t.progress / 100)), 0) AS completed_hours
FROM workers w
LEFT JOIN task_assignments a ON a.worker_id = w.id
LEFT JOIN v_leaf_tasks t ON t.id = a.task_id
GROUP BY w.id;
```

---

## 🔗 주요 관계 요약

| From → To | 관계 | 삭제 정책 |
|---|---|---|
| `tasks.parent_id` → `tasks.id` | 트리 (자기참조) | CASCADE |
| `task_assignments.task_id` → `tasks.id` | N:1 | CASCADE |
| `task_assignments.worker_id` → `workers.id` | N:1 | CASCADE |
| `task_attachments.task_id` → `tasks.id` | N:1 | CASCADE |
| `task_tags.task_id` → `tasks.id` | N:1 | CASCADE |
| `task_progress_history.task_id` → `tasks.id` | N:1 | CASCADE |
| `task_change_log.task_id` → `tasks.id` | N:1 (FK 없음) | 이력 보존 |
| `organizations.parent_id` → `organizations.id` | 트리 (자기참조) | CASCADE |
| `workers.org_id` → `organizations.id` | N:1 (FK 없음) | 조직 삭제 시 NULL |
| `board_posts.author_id` → `workers.id` | N:1 | CASCADE |
| `board_comments.post_id` → `board_posts.id` | N:1 | CASCADE |
| `board_comments.author_id` → `workers.id` | N:1 | CASCADE |
| `board_images.post_id` → `board_posts.id` | N:1 | CASCADE |

---

## 🚀 마이그레이션 & 배포

- **Flyway**: 프로젝트에 스크립트는 존재(`spring-boot/src/main/resources/db/migration/V*.sql`)하지만 **현재 비활성화** 상태
- 스키마 변경은 **수동 적용** 또는 `deploy_remote.py`의 `deploy_dump.sql`을 통해 초기 생성
- 배포 서버 `172.16.4.197` MariaDB Docker 컨테이너: `pmtool-db` (포트 33306)
- 로컬 개발 MariaDB Docker: `pm-mariadb` (포트 33306)

---

## 📝 변경 이력

| 버전 | 날짜 | 변경 내용 |
|---|---|---|
| v0.9.3_1 | 2026-04-20 | `tasks` 테이블 4컬럼 추가: `planned_start`, `planned_end`, `completed_at`, `actual_hours`. 인덱스 `idx_planned_end`, `idx_completed_at` 추가. 기존 데이터 백필 (planned_*=start/end, 완료분 completed_at=updated_at). 마이그레이션: `migrations/v0.9.3_baseline.sql` (idempotent) |
| v0.9.1_5 | 2026-04-17 | 현재 배포본 (초기 스키마 문서화) |
| v0.9.0_10 | 2026-04-16 | `task_tags` 테이블 추가 (V7) |
| v0.9.0_0 | 2026-04-15 | 초기 배포 (게시판 테이블 `board_*` 포함) |

---

> **스키마 문서 유지 관리**: 스키마 변경 시(Flyway 추가, ALTER TABLE, 테이블/뷰 생성 등) 이 문서도 함께 업데이트합니다. `CHANGELOG.md`에도 "DB 스키마 변경" 항목으로 명시합니다.
