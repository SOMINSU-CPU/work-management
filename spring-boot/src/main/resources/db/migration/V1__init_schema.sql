-- ============================================================
-- PM Tool Schema V1 (MariaDB / MySQL 8.0+)
-- Flyway 가 자동 실행
-- ============================================================

-- ----- 작업자 -----
CREATE TABLE IF NOT EXISTS workers (
  id              INT AUTO_INCREMENT PRIMARY KEY,
  name            VARCHAR(80)  NOT NULL,
  department      VARCHAR(120),
  position        VARCHAR(80),
  role            VARCHAR(120),
  capacity        DECIMAL(4,1) NOT NULL DEFAULT 8.0,
  login_id        VARCHAR(80)  NULL UNIQUE,
  password_hash   VARCHAR(255) NULL,
  auth_role       VARCHAR(20)  NOT NULL DEFAULT 'member',
  created_at      TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at      TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_department (department),
  INDEX idx_position   (position)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ----- 작업 (WBS) -----
CREATE TABLE IF NOT EXISTS tasks (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  parent_id     INT NULL,
  sort_order    INT NOT NULL DEFAULT 0,
  name          VARCHAR(255) NOT NULL,
  description   TEXT,
  start_date    DATE NOT NULL,
  end_date      DATE NOT NULL,
  progress      TINYINT NOT NULL DEFAULT 0,
  status        VARCHAR(20) NOT NULL DEFAULT 'not-started',
  priority      VARCHAR(10) NOT NULL DEFAULT 'medium',
  predecessors  VARCHAR(255) NOT NULL DEFAULT '',
  milestone     TINYINT(1)   NOT NULL DEFAULT 0,
  created_at    TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at    TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_task_parent FOREIGN KEY (parent_id) REFERENCES tasks(id) ON DELETE CASCADE,
  INDEX idx_parent    (parent_id),
  INDEX idx_sort      (sort_order),
  INDEX idx_status    (status),
  INDEX idx_priority  (priority),
  INDEX idx_dates     (start_date, end_date),
  INDEX idx_end       (end_date),
  INDEX idx_status_end(status, end_date),
  INDEX idx_milestone (milestone),
  INDEX idx_updated   (updated_at),
  FULLTEXT INDEX ftx_name_desc (name, description)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ----- 작업-작업자 할당 -----
CREATE TABLE IF NOT EXISTS task_assignments (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  task_id       INT NOT NULL,
  worker_id     INT NOT NULL,
  hours_per_day DECIMAL(4,1) NOT NULL DEFAULT 4.0,
  CONSTRAINT fk_ta_task   FOREIGN KEY (task_id)   REFERENCES tasks(id)   ON DELETE CASCADE,
  CONSTRAINT fk_ta_worker FOREIGN KEY (worker_id) REFERENCES workers(id) ON DELETE CASCADE,
  UNIQUE KEY uniq_task_worker (task_id, worker_id),
  INDEX idx_worker (worker_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ----- 첨부 파일 / 노트 -----
CREATE TABLE IF NOT EXISTS task_attachments (
  id            BIGINT AUTO_INCREMENT PRIMARY KEY,
  task_id       INT NOT NULL,
  kind          VARCHAR(20) NOT NULL DEFAULT 'file',
  title         VARCHAR(255) NOT NULL,
  filename      VARCHAR(255),
  original_name VARCHAR(255),
  mime_type     VARCHAR(120),
  size_bytes    BIGINT,
  text_content  MEDIUMTEXT,
  uploaded_by   VARCHAR(80),
  uploaded_at   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_att_task FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE,
  INDEX idx_task_att (task_id),
  INDEX idx_kind (kind),
  FULLTEXT INDEX ftx_attachment_text (title, text_content)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ----- 진행 이력 -----
CREATE TABLE IF NOT EXISTS task_progress_history (
  id          BIGINT AUTO_INCREMENT PRIMARY KEY,
  task_id     INT NOT NULL,
  changed_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  progress    TINYINT NOT NULL,
  status      VARCHAR(20) NOT NULL,
  note        VARCHAR(255),
  CONSTRAINT fk_tph_task FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE,
  INDEX idx_task_time (task_id, changed_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ----- 분석 뷰 -----
CREATE OR REPLACE VIEW v_leaf_tasks AS
SELECT t.*
  FROM tasks t
 WHERE NOT EXISTS (SELECT 1 FROM tasks c WHERE c.parent_id = t.id);

CREATE OR REPLACE VIEW v_worker_load AS
SELECT w.id                                           AS worker_id,
       w.name                                         AS worker_name,
       w.role                                         AS worker_role,
       w.capacity                                     AS daily_capacity,
       COUNT(DISTINCT a.task_id)                      AS task_count,
       COALESCE(SUM(a.hours_per_day * (DATEDIFF(t.end_date, t.start_date)+1)), 0) AS total_hours,
       COALESCE(SUM(a.hours_per_day * (DATEDIFF(t.end_date, t.start_date)+1) * (t.progress/100)), 0) AS completed_hours
  FROM workers w
  LEFT JOIN task_assignments a ON a.worker_id = w.id
  LEFT JOIN v_leaf_tasks     t ON t.id = a.task_id
 GROUP BY w.id;

CREATE OR REPLACE VIEW v_overdue_tasks AS
SELECT t.* FROM v_leaf_tasks t
 WHERE t.end_date < CURDATE() AND t.status <> 'completed';
