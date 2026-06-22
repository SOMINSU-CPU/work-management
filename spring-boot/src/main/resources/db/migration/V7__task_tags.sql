CREATE TABLE task_tags (
  id       INT AUTO_INCREMENT PRIMARY KEY,
  task_id  INT NOT NULL,
  name     VARCHAR(100) NOT NULL,
  CONSTRAINT fk_tag_task FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE
);
CREATE INDEX idx_tag_task ON task_tags(task_id);
