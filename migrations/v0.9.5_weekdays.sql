-- ================================================================
-- v0.9.5_13 — 주말(토·일) 제외 집계 통일
-- 프론트엔드 weekdaysBetween() 과 동일 규칙을 백엔드에도 반영.
-- 영향 대상: v_worker_load 뷰 (총 시간/완료 시간 = hours_per_day × 평일수)
-- idempotent: DROP + CREATE 반복 안전
-- ================================================================

DROP FUNCTION IF EXISTS WEEKDAYS_BETWEEN;

DELIMITER $$

CREATE FUNCTION WEEKDAYS_BETWEEN(s DATE, e DATE)
  RETURNS INT
  DETERMINISTIC
  READS SQL DATA
BEGIN
  DECLARE total_days INT DEFAULT 0;
  DECLARE full_weeks INT DEFAULT 0;
  DECLARE rem INT DEFAULT 0;
  DECLARE i INT DEFAULT 0;
  DECLARE dow INT DEFAULT 0;  -- WEEKDAY(): 0=Mon..6=Sun
  DECLARE result INT DEFAULT 0;

  IF s IS NULL OR e IS NULL OR s > e THEN
    RETURN 0;
  END IF;

  SET total_days = DATEDIFF(e, s) + 1;
  SET full_weeks = FLOOR(total_days / 7);
  SET rem        = total_days MOD 7;
  SET dow        = WEEKDAY(s);
  SET result     = full_weeks * 5;

  WHILE i < rem DO
    IF (dow + i) MOD 7 < 5 THEN
      SET result = result + 1;
    END IF;
    SET i = i + 1;
  END WHILE;

  RETURN result;
END$$

DELIMITER ;

-- 뷰 재생성 — 기존 캘린더 일수(TO_DAYS)를 WEEKDAYS_BETWEEN 으로 교체
-- 컬럼 구조/이름은 동일 (total_hours / completed_hours 숫자만 변경됨)
DROP VIEW IF EXISTS v_worker_load;
CREATE VIEW v_worker_load AS
SELECT
  w.id             AS worker_id,
  w.name           AS worker_name,
  w.role           AS worker_role,
  w.capacity       AS daily_capacity,
  COUNT(DISTINCT a.task_id)                                                       AS task_count,
  COALESCE(SUM(a.hours_per_day * WEEKDAYS_BETWEEN(t.start_date, t.end_date)), 0)  AS total_hours,
  COALESCE(SUM(a.hours_per_day * WEEKDAYS_BETWEEN(t.start_date, t.end_date)
               * (t.progress / 100)), 0)                                          AS completed_hours
FROM workers w
LEFT JOIN task_assignments a ON a.worker_id = w.id
LEFT JOIN v_leaf_tasks    t ON t.id = a.task_id
GROUP BY w.id;
