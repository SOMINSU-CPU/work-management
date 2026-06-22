package com.pmtool.domain;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.Instant;

@Entity
@Table(name = "kb_article_task_links",
    uniqueConstraints = @UniqueConstraint(name = "uk_kb_task_link", columnNames = {"article_id","task_id"}),
    indexes = @Index(name = "idx_kb_link_task", columnList = "task_id")
)
@Getter @Setter @NoArgsConstructor
public class KbArticleTaskLink {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Integer id;

    @Column(name = "article_id", nullable = false)
    private Integer articleId;

    @Column(name = "task_id", nullable = false)
    private Integer taskId;

    @Column(name = "created_at", nullable = false, insertable = false, updatable = false)
    private Instant createdAt;
}
