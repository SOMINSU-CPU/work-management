-- v0.9.7_148: task_change_log.old_value / new_value VARCHAR(500) → TEXT
-- 작업 설명(desc) 은 최대 1,500자 입력 가능한데 변경이력 컬럼이 500자로 제한되어
-- 긴 desc 수정 시 'Data too long for column' 으로 update 트랜잭션 전체 롤백되던 버그 수정.
ALTER TABLE task_change_log MODIFY COLUMN old_value TEXT;
ALTER TABLE task_change_log MODIFY COLUMN new_value TEXT;
