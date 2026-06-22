-- ================================================================
-- V2 — 첨부 게시물(post) 블록화
--
-- 하나의 게시물이 여러 파일/이미지 + 각 항목별 설명으로 구성될 수 있도록
-- task_attachments 에 post_group_id / block_order 컬럼을 추가.
--
-- 같은 post_group_id 를 가진 row 들은 하나의 post 로 묶이며,
-- block_order 로 표시 순서가 결정된다.
-- ================================================================

ALTER TABLE task_attachments
    ADD COLUMN post_group_id BIGINT NULL     COMMENT '같은 게시물에 속한 블록을 묶는 그룹 ID (nullable: 기존/레거시 단일 첨부)',
    ADD COLUMN block_order   INT    NOT NULL DEFAULT 0 COMMENT 'post_group 내 정렬 순서 (0 부터)';

CREATE INDEX idx_task_attachments_post_group
    ON task_attachments (post_group_id, block_order);

-- 기존 데이터는 post_group_id NULL 로 남겨두고 단일 블록 post 로 취급.
-- (업그레이드 후 렌더링 코드가 NULL 인 경우 각 row 를 독립 post 로 처리)
