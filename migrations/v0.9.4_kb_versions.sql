-- v0.9.4 추가: 기술자료 변경 이력(버전) 테이블
-- idempotent — CREATE TABLE IF NOT EXISTS

CREATE TABLE IF NOT EXISTS kb_article_versions (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  article_id INT NOT NULL,
  version_no INT NOT NULL,
  title VARCHAR(255) NOT NULL,
  content LONGTEXT NULL,
  changed_by_id INT NULL,
  changed_by_name VARCHAR(80) NULL,
  changed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uk_article_ver (article_id, version_no)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_uca1400_ai_ci;

CREATE INDEX IF NOT EXISTS idx_kb_ver_article ON kb_article_versions (article_id, changed_at DESC);
