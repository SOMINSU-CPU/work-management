-- 게시판: 개선요청 / Q&A
CREATE TABLE board_posts (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  category    VARCHAR(20)  NOT NULL DEFAULT 'improvement',   -- improvement | qa
  title       VARCHAR(200) NOT NULL,
  content     TEXT,
  author_id   INT          NOT NULL,                         -- workers FK (DB 조회용, UI 익명)
  status      VARCHAR(20)  NOT NULL DEFAULT 'open',          -- open | answered | closed
  created_at  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_board_post_author FOREIGN KEY (author_id) REFERENCES workers(id) ON DELETE CASCADE,
  INDEX idx_board_category (category),
  INDEX idx_board_status (status),
  INDEX idx_board_created (created_at DESC)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE board_comments (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  post_id     INT          NOT NULL,
  author_id   INT          NOT NULL,                         -- workers FK (DB 조회용, UI 익명)
  content     TEXT         NOT NULL,
  created_at  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_comment_post   FOREIGN KEY (post_id)   REFERENCES board_posts(id) ON DELETE CASCADE,
  CONSTRAINT fk_comment_author FOREIGN KEY (author_id) REFERENCES workers(id) ON DELETE CASCADE,
  INDEX idx_comment_post (post_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE board_images (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  post_id       INT          NOT NULL,
  filename      VARCHAR(255) NOT NULL,          -- 저장된 파일명
  original_name VARCHAR(255),                   -- 원본 파일명
  mime_type     VARCHAR(120),
  size_bytes    BIGINT       DEFAULT 0,
  created_at    TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_board_image_post FOREIGN KEY (post_id) REFERENCES board_posts(id) ON DELETE CASCADE,
  INDEX idx_board_image_post (post_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
