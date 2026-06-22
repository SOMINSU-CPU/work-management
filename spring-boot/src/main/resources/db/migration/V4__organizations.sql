-- 조직 테이블 (계층 구조)
CREATE TABLE IF NOT EXISTS organizations (
  id         INT AUTO_INCREMENT PRIMARY KEY,
  parent_id  INT NULL,
  name       VARCHAR(120) NOT NULL,
  sort_order INT NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_org_parent FOREIGN KEY (parent_id) REFERENCES organizations(id) ON DELETE CASCADE,
  INDEX idx_org_parent (parent_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- workers 테이블에 org_id 컬럼 추가
ALTER TABLE workers ADD COLUMN org_id INT NULL AFTER department;
ALTER TABLE workers ADD CONSTRAINT fk_worker_org FOREIGN KEY (org_id) REFERENCES organizations(id) ON DELETE SET NULL;
ALTER TABLE workers ADD INDEX idx_worker_org (org_id);
