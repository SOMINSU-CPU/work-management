-- PMTool: 조직 구조 3레벨 전환 마이그레이션
-- "경영진" 최상위 조직 추가 + 기존 최상위 그룹들을 그 하위로 이동
-- 실행 전 백업 필수. 이미 존재하면 skip (idempotent).

START TRANSACTION;

-- 1) "경영진" 최상위 조직이 없으면 추가
INSERT INTO organizations (parent_id, name, sort_order)
SELECT NULL, '경영진', -1
WHERE NOT EXISTS (
  SELECT 1 FROM organizations WHERE parent_id IS NULL AND name = '경영진'
);

-- 2) 기존 "경영진" 외의 최상위 조직들을 경영진 하위로 이동
UPDATE organizations
   SET parent_id = (SELECT id FROM (SELECT id FROM organizations WHERE parent_id IS NULL AND name = '경영진' LIMIT 1) AS m)
 WHERE parent_id IS NULL
   AND name <> '경영진';

COMMIT;

-- 검증
SELECT id, parent_id, name, sort_order
  FROM organizations
 WHERE parent_id IS NULL
    OR parent_id = (SELECT id FROM (SELECT id FROM organizations WHERE parent_id IS NULL AND name = '경영진' LIMIT 1) AS m)
 ORDER BY parent_id, sort_order, id;
