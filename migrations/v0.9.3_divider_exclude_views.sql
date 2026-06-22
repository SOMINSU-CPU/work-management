-- v0.9.3_27: v_leaf_tasks / v_overdue_tasks / v_worker_load 뷰에서 구분선(is_divider=1) 제외
-- 마일스톤은 기존 정책에 따라 뷰에 포함되나, 분석/리포트에서는 프론트 레이어에서 추가로 제외
-- idempotent: CREATE OR REPLACE VIEW

CREATE OR REPLACE VIEW v_leaf_tasks AS
  SELECT t.id, t.parent_id, t.sort_order, t.name, t.description,
         t.start_date, t.end_date, t.progress, t.status, t.priority,
         t.predecessors, t.milestone, t.is_divider, t.created_at, t.updated_at
  FROM tasks t
  WHERE t.is_divider = 0
    AND NOT EXISTS (
      SELECT 1 FROM tasks c
      WHERE c.parent_id = t.id AND c.is_divider = 0
      LIMIT 1
    );

CREATE OR REPLACE VIEW v_overdue_tasks AS
  SELECT t.id, t.parent_id, t.sort_order, t.name, t.description,
         t.start_date, t.end_date, t.progress, t.status, t.priority,
         t.predecessors, t.milestone, t.is_divider, t.created_at, t.updated_at
  FROM v_leaf_tasks t
  WHERE t.end_date < CURDATE()
    AND t.status <> 'completed'
    AND t.milestone = 0;  -- 마일스톤은 지연 개념 없음

CREATE OR REPLACE VIEW v_worker_load AS
  SELECT w.id AS worker_id,
         w.name AS worker_name,
         w.role AS worker_role,
         w.capacity AS daily_capacity,
         COUNT(DISTINCT a.task_id) AS task_count,
         COALESCE(SUM(a.hours_per_day * (TO_DAYS(t.end_date) - TO_DAYS(t.start_date) + 1)), 0) AS total_hours,
         COALESCE(SUM(a.hours_per_day * (TO_DAYS(t.end_date) - TO_DAYS(t.start_date) + 1) * (t.progress / 100)), 0) AS completed_hours
  FROM workers w
  LEFT JOIN task_assignments a ON a.worker_id = w.id
  LEFT JOIN v_leaf_tasks t ON t.id = a.task_id
  GROUP BY w.id;
