-- ===============================================
-- v0.9.4 KB (기술 자료) 통합 마이그레이션 (idempotent)
-- = v0.9.4_kb.sql + v0.9.4_kb_versions.sql
-- ===============================================

-- v0.9.4: 기술자료 (Knowledge Base) 테이블 신설
-- idempotent (IF NOT EXISTS), 운영 데이터 보존 (R1/R3)

-- ==========================================================
-- KB 프로젝트 (지식베이스 전용 공간)
-- ==========================================================
CREATE TABLE IF NOT EXISTS kb_projects (
  id INT AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(20) NOT NULL UNIQUE           COMMENT 'GEN, POM, VIX 등 프로젝트 코드',
  name VARCHAR(100) NOT NULL                 COMMENT '프로젝트 표시명',
  description TEXT NULL,
  article_seq INT NOT NULL DEFAULT 0         COMMENT '다음 article 번호 자동채번',
  sort_order INT NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_uca1400_ai_ci;

-- ==========================================================
-- 기술자료 (문서 + 폴더, 트리 구조)
-- ==========================================================
CREATE TABLE IF NOT EXISTS kb_articles (
  id INT AUTO_INCREMENT PRIMARY KEY,
  project_id INT NOT NULL,
  parent_id INT NULL                        COMMENT '상위 폴더/문서 (NULL=프로젝트 루트)',
  kind VARCHAR(20) NOT NULL DEFAULT 'article' COMMENT 'article | folder',
  article_num INT NOT NULL                  COMMENT 'project 내 순번 (GEN-A-55의 55)',
  ref_code VARCHAR(40) NOT NULL              COMMENT 'GEN-A-55 같은 표시 ID',
  sort_order INT NOT NULL DEFAULT 0,
  title VARCHAR(255) NOT NULL,
  content MEDIUMTEXT NULL                    COMMENT '게시된 본문 (Markdown)',
  draft_content MEDIUMTEXT NULL              COMMENT '저장된 초안 (게시 전)',
  draft_updated_at TIMESTAMP NULL,
  visibility VARCHAR(20) NOT NULL DEFAULT 'group' COMMENT 'all | group | team | personal',
  visibility_org_id INT NULL                 COMMENT 'group/team 기준 조직',
  created_by_id INT NULL,
  updated_by_id INT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT uk_kb_article_ref UNIQUE (ref_code),
  CONSTRAINT uk_kb_article_project_num UNIQUE (project_id, article_num)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_uca1400_ai_ci;

CREATE INDEX IF NOT EXISTS idx_kb_article_parent  ON kb_articles (parent_id);
CREATE INDEX IF NOT EXISTS idx_kb_article_project ON kb_articles (project_id);
CREATE INDEX IF NOT EXISTS idx_kb_article_creator ON kb_articles (created_by_id);
CREATE INDEX IF NOT EXISTS idx_kb_article_visib   ON kb_articles (visibility);

-- 풀텍스트 (MariaDB 기본 파서) — 한글 부분매칭은 LIKE 보조 사용
-- 이미 존재하면 CREATE FULLTEXT INDEX 가 에러나지 않도록 프로시저로 감쌈
DELIMITER $$
DROP PROCEDURE IF EXISTS _pm_add_ftx_kb$$
CREATE PROCEDURE _pm_add_ftx_kb()
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.STATISTICS
    WHERE table_schema = DATABASE()
      AND table_name = 'kb_articles'
      AND index_name = 'ftx_kb_title_content'
  ) THEN
    SET @sql := 'CREATE FULLTEXT INDEX ftx_kb_title_content ON kb_articles(title, content)';
    PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
  END IF;
END$$
DELIMITER ;
CALL _pm_add_ftx_kb();
DROP PROCEDURE IF EXISTS _pm_add_ftx_kb;

-- ==========================================================
-- 태그 / 즐겨찾기 / 첨부 / 댓글 / 작업링크
-- ==========================================================
CREATE TABLE IF NOT EXISTS kb_article_tags (
  id INT AUTO_INCREMENT PRIMARY KEY,
  article_id INT NOT NULL,
  name VARCHAR(100) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_uca1400_ai_ci;
CREATE INDEX IF NOT EXISTS idx_kb_tag_article ON kb_article_tags (article_id);
CREATE INDEX IF NOT EXISTS idx_kb_tag_name    ON kb_article_tags (name);

CREATE TABLE IF NOT EXISTS kb_article_favorites (
  article_id INT NOT NULL,
  worker_id  INT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (article_id, worker_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_uca1400_ai_ci;
CREATE INDEX IF NOT EXISTS idx_kb_fav_worker ON kb_article_favorites (worker_id);

CREATE TABLE IF NOT EXISTS kb_article_attachments (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  article_id INT NOT NULL,
  kind VARCHAR(20) NOT NULL DEFAULT 'file',
  filename VARCHAR(255) NULL,
  original_name VARCHAR(255) NULL,
  mime_type VARCHAR(120) NULL,
  size_bytes BIGINT NULL,
  uploaded_by VARCHAR(80) NULL,
  uploaded_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_uca1400_ai_ci;
CREATE INDEX IF NOT EXISTS idx_kb_att_article ON kb_article_attachments (article_id);

CREATE TABLE IF NOT EXISTS kb_article_comments (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  article_id INT NOT NULL,
  author_id INT NOT NULL,
  body TEXT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_uca1400_ai_ci;
CREATE INDEX IF NOT EXISTS idx_kb_cmt_article ON kb_article_comments (article_id);

CREATE TABLE IF NOT EXISTS kb_article_task_links (
  id INT AUTO_INCREMENT PRIMARY KEY,
  article_id INT NOT NULL,
  task_id INT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT uk_kb_task_link UNIQUE (article_id, task_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_uca1400_ai_ci;
CREATE INDEX IF NOT EXISTS idx_kb_link_task ON kb_article_task_links (task_id);

-- ==========================================================
-- 초기 시드: 기본 KB 프로젝트 3개 (idempotent)
-- ==========================================================
INSERT IGNORE INTO kb_projects (code, name, description, sort_order) VALUES
 ('GEN', 'GenAMS',        'GenAMS 공통 기술자료',         10),
 ('POM', 'POM',           'POM 관련 기술자료',            20),
 ('VIX', 'VIXWin',        'VIXWin 관련 기술자료',         30);

-- v0.9.4_kb_versions.sql ---------------------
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
