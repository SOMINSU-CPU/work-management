-- v0.9.6_33: 데이터 스냅샷 (보관) 기능 — 옵션 B (관계형)
-- idempotent (CREATE TABLE IF NOT EXISTS / ALTER TABLE ... IF NOT EXISTS)

CREATE TABLE IF NOT EXISTS snapshots (
  id          INT NOT NULL AUTO_INCREMENT,
  name        VARCHAR(255) NOT NULL,
  description TEXT,
  created_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by  VARCHAR(255),
  task_count  INT NOT NULL DEFAULT 0,
  PRIMARY KEY (id),
  KEY idx_snapshots_created_at (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS task_snapshots (
  snapshot_id   INT NOT NULL,
  task_id       INT NOT NULL,
  parent_id     INT,
  sort_order    INT NOT NULL DEFAULT 0,
  name          VARCHAR(255) NOT NULL,
  description   TEXT,
  start_date    DATE NOT NULL,
  end_date      DATE NOT NULL,
  progress      INT NOT NULL DEFAULT 0,
  status        VARCHAR(20) NOT NULL DEFAULT 'not-started',
  priority      VARCHAR(10) NOT NULL DEFAULT 'medium',
  predecessors  VARCHAR(255) NOT NULL DEFAULT '',
  milestone     TINYINT(1) NOT NULL DEFAULT 0,
  is_divider    TINYINT(1) NOT NULL DEFAULT 0,
  planned_start DATE,
  planned_end   DATE,
  completed_at  TIMESTAMP NULL,
  actual_hours  DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  task_created_at TIMESTAMP NULL,
  task_updated_at TIMESTAMP NULL,
  PRIMARY KEY (snapshot_id, task_id),
  KEY idx_task_snapshots_snap (snapshot_id),
  KEY idx_task_snapshots_parent (snapshot_id, parent_id),
  CONSTRAINT fk_task_snapshots_snap
    FOREIGN KEY (snapshot_id) REFERENCES snapshots(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS assignment_snapshots (
  snapshot_id INT NOT NULL,
  task_id     INT NOT NULL,
  worker_id   INT NOT NULL,
  hours       DECIMAL(5,2) NOT NULL DEFAULT 0.00,
  PRIMARY KEY (snapshot_id, task_id, worker_id),
  KEY idx_assn_snapshots_snap (snapshot_id),
  CONSTRAINT fk_assn_snapshots_snap
    FOREIGN KEY (snapshot_id) REFERENCES snapshots(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
