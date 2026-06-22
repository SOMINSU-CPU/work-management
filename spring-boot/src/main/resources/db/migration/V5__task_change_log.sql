-- 작업 변경 이력 테이블
CREATE TABLE IF NOT EXISTS task_change_log (
    id          BIGINT AUTO_INCREMENT PRIMARY KEY,
    task_id     INT          NOT NULL,
    task_name   VARCHAR(255) NOT NULL DEFAULT '',
    changed_by  VARCHAR(100) DEFAULT NULL,
    changed_by_id INT        DEFAULT NULL,
    changed_at  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    action      VARCHAR(30)  NOT NULL DEFAULT 'update',
    field_name  VARCHAR(50)  DEFAULT NULL,
    old_value   VARCHAR(500) DEFAULT NULL,
    new_value   VARCHAR(500) DEFAULT NULL,
    INDEX idx_change_at (changed_at),
    INDEX idx_changed_by_id (changed_by_id),
    INDEX idx_task_id (task_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
