-- v0.9.3: 계획 일정(베이스라인) · 완료시각 · 실제 공수 컬럼 추가
-- idempotent — 운영 데이터 보존 (R1/R3)

ALTER TABLE tasks ADD COLUMN IF NOT EXISTS planned_start DATE NULL COMMENT '최초 계획 시작일 (베이스라인)';
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS planned_end   DATE NULL COMMENT '최초 계획 종료일 (베이스라인)';
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS completed_at  TIMESTAMP NULL COMMENT '실제 완료 시점 (status=completed 전환 시각)';
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS actual_hours  DECIMAL(6,2) NOT NULL DEFAULT 0 COMMENT '실제 투입 시간';

-- 기존 데이터 백필: planned_* NULL → 현재 start/end_date 복사 (1회성)
UPDATE tasks SET planned_start = start_date WHERE planned_start IS NULL;
UPDATE tasks SET planned_end   = end_date   WHERE planned_end   IS NULL;

-- 이미 완료된 작업의 completed_at 백필 (updated_at 사용 — 근사치)
UPDATE tasks SET completed_at = updated_at WHERE status = 'completed' AND completed_at IS NULL;

-- 인덱스: 납기 준수율 분석용
CREATE INDEX IF NOT EXISTS idx_planned_end ON tasks (planned_end);
CREATE INDEX IF NOT EXISTS idx_completed_at ON tasks (completed_at);
