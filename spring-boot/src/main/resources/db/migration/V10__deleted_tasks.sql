-- v0.9.8_46: Soft delete 휴지통 — 삭제된 작업(하위트리 포함) 스냅샷 보관용 테이블.
-- 삭제 시 작업+하위트리+담당자+태그를 JSON payload 로 스냅샷 저장하고, 30일간 보관 후 자동 정리.
-- 복구 시 payload 로 tasks/assignments/tags 를 원래 id 로 재삽입.
CREATE TABLE IF NOT EXISTS deleted_tasks (
  id            INT NOT NULL AUTO_INCREMENT,
  original_id   INT NOT NULL,             -- 삭제된 하위트리의 루트(삭제 대상) 작업 id
  parent_id     INT NULL,                 -- 삭제 당시 루트의 부모 id (복구 시 존재하면 연결)
  name          VARCHAR(255) NOT NULL,    -- 삭제 대상 작업명
  root_name     VARCHAR(255) NULL,        -- 최상위 프로젝트명 (목록 표시용)
  task_count    INT NOT NULL DEFAULT 1,   -- 스냅샷에 포함된 작업 수(하위트리 포함)
  payload       LONGTEXT NOT NULL,        -- JSON: { tasks:[...], assignments:[...], tags:[...] }
  deleted_by    VARCHAR(100) NULL,
  deleted_by_id INT NULL,
  deleted_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_del_at (deleted_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_uca1400_ai_ci;
