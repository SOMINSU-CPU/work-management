package com.pmtool.domain;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.springframework.data.annotation.CreatedDate;
import org.springframework.data.jpa.domain.support.AuditingEntityListener;

import java.time.Instant;

@Entity
@Table(name = "task_progress_history", indexes = {
    @Index(name = "idx_task_time", columnList = "task_id, changed_at")
})
@Getter @Setter @NoArgsConstructor
@EntityListeners(AuditingEntityListener.class)
public class TaskProgressHistory {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "task_id", nullable = false)
    private Integer taskId;

    @CreatedDate
    @Column(name = "changed_at", updatable = false)
    private Instant changedAt;

    @Column(nullable = false)
    private Integer progress;

    @Column(nullable = false, length = 20)
    private String status;

    @Column(length = 255)
    private String note;
}
