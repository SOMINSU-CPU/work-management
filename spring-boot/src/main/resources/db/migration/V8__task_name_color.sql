-- v0.9.7_127: tasks.name_color — 작업명 글자색 사용자 지정 (5색 옵션)
-- 값: 'yellow' | 'blue' | 'gray' | 'white' | 'red' | NULL(기본)
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS name_color VARCHAR(16) NULL;
