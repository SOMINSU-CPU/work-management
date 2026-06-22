package com.pmtool.domain;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.springframework.data.annotation.CreatedDate;
import org.springframework.data.annotation.LastModifiedDate;
import org.springframework.data.jpa.domain.support.AuditingEntityListener;

import java.time.Instant;

@Entity
@Table(name = "kb_articles", indexes = {
    @Index(name = "idx_kb_article_parent",  columnList = "parent_id"),
    @Index(name = "idx_kb_article_project", columnList = "project_id"),
    @Index(name = "idx_kb_article_creator", columnList = "created_by_id"),
    @Index(name = "idx_kb_article_visib",   columnList = "visibility"),
})
@Getter @Setter @NoArgsConstructor
@EntityListeners(AuditingEntityListener.class)
public class KbArticle {

    public static final String KIND_ARTICLE = "article";
    public static final String KIND_FOLDER  = "folder";

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Integer id;

    @Column(name = "project_id", nullable = false)
    private Integer projectId;

    @Column(name = "parent_id")
    private Integer parentId;

    @Column(nullable = false, length = 20)
    private String kind = KIND_ARTICLE;

    @Column(name = "article_num", nullable = false)
    private Integer articleNum;

    /** GEN-A-55 같은 표시 ID (프로젝트 코드 + 'A' + 순번) */
    @Column(name = "ref_code", nullable = false, length = 40, unique = true)
    private String refCode;

    @Column(name = "sort_order", nullable = false)
    private Integer sortOrder = 0;

    @Column(nullable = false, length = 255)
    private String title;

    @Column(columnDefinition = "MEDIUMTEXT")
    private String content;

    @Column(name = "draft_content", columnDefinition = "MEDIUMTEXT")
    private String draftContent;

    @Column(name = "draft_updated_at")
    private Instant draftUpdatedAt;

    @Column(nullable = false, length = 20)
    private String visibility = "group";

    @Column(name = "visibility_org_id")
    private Integer visibilityOrgId;

    @Column(name = "created_by_id")
    private Integer createdById;

    @Column(name = "updated_by_id")
    private Integer updatedById;

    @CreatedDate
    @Column(name = "created_at", updatable = false)
    private Instant createdAt;

    @LastModifiedDate
    @Column(name = "updated_at")
    private Instant updatedAt;
}
