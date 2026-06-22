package com.pmtool.domain;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.springframework.data.annotation.CreatedDate;
import org.springframework.data.jpa.domain.support.AuditingEntityListener;

import java.time.Instant;

@Entity
@Table(name = "task_attachments", indexes = {
    @Index(name = "idx_task_att", columnList = "task_id"),
    @Index(name = "idx_kind", columnList = "kind")
})
@Getter @Setter @NoArgsConstructor
@EntityListeners(AuditingEntityListener.class)
public class TaskAttachment {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "task_id", nullable = false)
    private Integer taskId;

    @Column(length = 20, nullable = false)
    private String kind = "file"; // file|image|document|note|link

    @Column(nullable = false, length = 255)
    private String title;

    @Column(length = 255)
    private String filename;

    @Column(name = "original_name", length = 255)
    private String originalName;

    @Column(name = "mime_type", length = 120)
    private String mimeType;

    @Column(name = "size_bytes")
    private Long sizeBytes;

    @Column(name = "text_content", columnDefinition = "MEDIUMTEXT")
    private String textContent;

    @Column(name = "uploaded_by", length = 80)
    private String uploadedBy;

    /** 같은 post 에 속한 여러 블록(파일/이미지)을 묶는 그룹 ID. NULL = 레거시 단일 첨부 */
    @Column(name = "post_group_id")
    private Long postGroupId;

    /** post_group 내 표시 순서 (0 부터) */
    @Column(name = "block_order", nullable = false)
    private Integer blockOrder = 0;

    @CreatedDate
    @Column(name = "uploaded_at", updatable = false)
    private Instant uploadedAt;
}
