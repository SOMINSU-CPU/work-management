-- v0.9.3 추가: 작업 목록 구분선 플래그
-- idempotent, 기존 데이터 보존 (R1/R3)

ALTER TABLE tasks
  ADD COLUMN IF NOT EXISTS is_divider TINYINT(1) NOT NULL DEFAULT 0
  COMMENT '1=구분선(작업 아님, 일정/상태/진행률/담당자 없음)';

-- 구분선은 필터/집계에서 자주 제외되므로 부분 인덱스용 컬럼 인덱스 추가
CREATE INDEX IF NOT EXISTS idx_is_divider ON tasks (is_divider);
