package com.pmtool.domain;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

@Entity
@Table(name = "kb_article_tags", indexes = {
    @Index(name = "idx_kb_tag_article", columnList = "article_id"),
    @Index(name = "idx_kb_tag_name",    columnList = "name"),
})
@Getter @Setter @NoArgsConstructor
public class KbArticleTag {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Integer id;

    @Column(name = "article_id", nullable = false)
    private Integer articleId;

    @Column(nullable = false, length = 100)
    private String name;
}
