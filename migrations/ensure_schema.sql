-- PMTool: Idempotent schema reconciliation
-- 운영 배포 시 자동 실행되는 스키마 점검/보정 스크립트
-- 모든 DDL은 IF NOT EXISTS 또는 기존 체크 기반으로 멱등 실행 가능해야 함.
-- 데이터 삭제 금지 (R1)

SET FOREIGN_KEY_CHECKS = 1;

-- ─────────────── task_tags (V7 동기화) ───────────────
CREATE TABLE IF NOT EXISTS task_tags (
  id       INT NOT NULL AUTO_INCREMENT,
  task_id  INT NOT NULL,
  name     VARCHAR(100) NOT NULL,
  PRIMARY KEY (id),
  KEY idx_tag_task (task_id),
  CONSTRAINT fk_tag_task FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_uca1400_ai_ci;

-- ─────────────── 향후 스키마 변경은 아래에 idempotent 형태로 추가 ───────────────
-- 예:
--   ALTER TABLE tasks ADD COLUMN IF NOT EXISTS my_new_col VARCHAR(50);
--   CREATE INDEX IF NOT EXISTS idx_foo ON tasks(bar);

-- v0.9.7_127: 작업명 글자색 사용자 지정 (yellow/blue/gray/white/red)
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS name_color VARCHAR(16) NULL;

-- v0.9.7_148: task_change_log.old_value / new_value VARCHAR(500) → TEXT
--   설명(desc) 최대 1500자 변경 시 500자 컬럼에 안 들어가 update 트랜잭션 롤백 버그 수정.
--   MODIFY 는 동일 타입이어도 idempotent (멱등 — 재실행해도 무해).
ALTER TABLE task_change_log MODIFY COLUMN old_value TEXT;
ALTER TABLE task_change_log MODIFY COLUMN new_value TEXT;

-- v0.9.8_46: Soft delete 휴지통 — 삭제 작업 스냅샷 보관(30일). 데이터 보존(R1) 강화.
CREATE TABLE IF NOT EXISTS deleted_tasks (
  id            INT NOT NULL AUTO_INCREMENT,
  original_id   INT NOT NULL,
  parent_id     INT NULL,
  name          VARCHAR(255) NOT NULL,
  root_name     VARCHAR(255) NULL,
  task_count    INT NOT NULL DEFAULT 1,
  payload       LONGTEXT NOT NULL,
  deleted_by    VARCHAR(100) NULL,
  deleted_by_id INT NULL,
  deleted_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_del_at (deleted_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_uca1400_ai_ci;
