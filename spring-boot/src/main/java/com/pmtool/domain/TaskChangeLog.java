package com.pmtool.domain;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.Instant;

@Entity
@Table(name = "task_change_log", indexes = {
    @Index(name = "idx_change_at", columnList = "changed_at"),
    @Index(name = "idx_changed_by_id", columnList = "changed_by_id"),
    @Index(name = "idx_task_id", columnList = "task_id")
})
@Getter @Setter @NoArgsConstructor
public class TaskChangeLog {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "task_id", nullable = false)
    private Integer taskId;

    @Column(name = "task_name", nullable = false)
    private String taskName = "";

    @Column(name = "changed_by", length = 100)
    private String changedBy;

    @Column(name = "changed_by_id")
    private Integer changedById;

    @Column(name = "changed_at", nullable = false, updatable = false)
    private Instant changedAt;

    @Column(name = "action", nullable = false, length = 30)
    private String action = "update";

    @Column(name = "field_name", length = 50)
    private String fieldName;

    // [v0.9.7_148] 작업 설명(desc) 은 최대 1,500자 → 500자 컬럼에 저장 실패로 update 트랜잭션 롤백 버그 수정.
    //   MariaDB TEXT(최대 65,535 bytes) 로 확장.
    @Column(name = "old_value", columnDefinition = "TEXT")
    private String oldValue;

    @Column(name = "new_value", columnDefinition = "TEXT")
    private String newValue;

    @PrePersist
    void prePersist() {
        if (changedAt == null) changedAt = Instant.now();
    }
}
