-- v0.9.2_1 배포용 마이그레이션
-- 1) "경영진" 최상위 조직 생성 (없으면)
-- 2) 기존 최상위 그룹들을 그 아래로 이동 (이미 되어있으면 no-op)
-- 3) 최상위 조직명을 "인텔리빅스" 로 rename
-- 모두 idempotent — 재실행해도 안전

START TRANSACTION;

-- 1) 루트 조직 확보 (경영진 or 인텔리빅스)
INSERT INTO organizations (parent_id, name, sort_order)
SELECT NULL, '인텔리빅스', -1
WHERE NOT EXISTS (
  SELECT 1 FROM organizations WHERE parent_id IS NULL AND (name = '경영진' OR name = '인텔리빅스')
);

-- 2) 기존 최상위 그룹들을 루트 하위로 이동 (자기 자신 제외)
UPDATE organizations
   SET parent_id = (
     SELECT id FROM (
       SELECT id FROM organizations
        WHERE parent_id IS NULL AND (name = '경영진' OR name = '인텔리빅스')
        LIMIT 1
     ) AS r
   )
 WHERE parent_id IS NULL
   AND name <> '경영진' AND name <> '인텔리빅스';

-- 3) 이름이 '경영진' 이면 '인텔리빅스' 로 변경
UPDATE organizations SET name = '인텔리빅스' WHERE parent_id IS NULL AND name = '경영진';

COMMIT;

-- 검증
SELECT id, parent_id, name FROM organizations WHERE parent_id IS NULL;
