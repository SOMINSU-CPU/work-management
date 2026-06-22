package com.pmtool.domain;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.springframework.data.annotation.CreatedDate;
import org.springframework.data.annotation.LastModifiedDate;
import org.springframework.data.jpa.domain.support.AuditingEntityListener;

import java.time.Instant;
import java.time.LocalDate;

@Entity
@Table(name = "tasks", indexes = {
    @Index(name = "idx_parent", columnList = "parent_id"),
    @Index(name = "idx_sort", columnList = "sort_order"),
    @Index(name = "idx_status", columnList = "status"),
    @Index(name = "idx_priority", columnList = "priority"),
    @Index(name = "idx_dates", columnList = "start_date, end_date"),
    @Index(name = "idx_end", columnList = "end_date"),
    @Index(name = "idx_status_end", columnList = "status, end_date"),
    @Index(name = "idx_milestone", columnList = "milestone"),
    @Index(name = "idx_updated", columnList = "updated_at")
})
@Getter @Setter @NoArgsConstructor
@EntityListeners(AuditingEntityListener.class)
public class Task {

    public enum Status { NOT_STARTED, IN_PROGRESS, COMPLETED, ON_HOLD;
        public String toDb() {
            return switch (this) {
                case NOT_STARTED -> "not-started";
                case IN_PROGRESS -> "in-progress";
                case COMPLETED   -> "completed";
                case ON_HOLD     -> "on-hold";
            };
        }
        public static Status fromDb(String s) {
            return switch (s) {
                case "not-started" -> NOT_STARTED;
                case "in-progress" -> IN_PROGRESS;
                case "completed"   -> COMPLETED;
                case "on-hold"     -> ON_HOLD;
                default -> NOT_STARTED;
            };
        }
    }

    public enum Priority { LOW, MEDIUM, HIGH;
        public String toDb() { return name().toLowerCase(); }
        public static Priority fromDb(String s) {
            if (s == null) return MEDIUM;
            return switch (s) {
                case "low" -> LOW;
                case "high" -> HIGH;
                default -> MEDIUM;
            };
        }
    }

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Integer id;

    @Column(name = "parent_id")
    private Integer parentId;

    @Column(name = "sort_order", nullable = false)
    private Integer sortOrder = 0;

    @Column(nullable = false, length = 255)
    private String name;

    @Column(columnDefinition = "TEXT")
    private String description;

    @Column(name = "start_date", nullable = false)
    private LocalDate startDate;

    @Column(name = "end_date", nullable = false)
    private LocalDate endDate;

    @Column(nullable = false)
    private Integer progress = 0;

    // DB 는 ENUM('not-started',...) 이라 String 으로 저장
    @Column(nullable = false, length = 20)
    private String status = "not-started";

    @Column(nullable = false, length = 10)
    private String priority = "medium";

    @Column(nullable = false, length = 255)
    private String predecessors = "";

    @Column(nullable = false)
    private Boolean milestone = false;

    /** 구분선 — 작업이 아닌 목록 구분용 (일정/상태/진행률/담당자 모두 없음) */
    @Column(name = "is_divider", nullable = false)
    private Boolean isDivider = false;

    /** [v0.9.7_127] 작업명 글자색 — 'yellow' | 'blue' | 'gray' | 'white' | 'red' | NULL(기본) */
    @Column(name = "name_color", length = 16)
    private String nameColor;

    @CreatedDate
    @Column(name = "created_at", updatable = false)
    private Instant createdAt;

    @LastModifiedDate
    @Column(name = "updated_at")
    private Instant updatedAt;

    /** 최초 계획 시작일 (베이스라인) — 생성 시 start_date 복사, 관리자 리셋 제외 불변 */
    @Column(name = "planned_start")
    private LocalDate plannedStart;

    /** 최초 계획 종료일 (베이스라인) */
    @Column(name = "planned_end")
    private LocalDate plannedEnd;

    /** 실제 완료 시점 (status = completed 전환 시각) */
    @Column(name = "completed_at")
    private Instant completedAt;

    /** 실제 투입 시간 */
    @Column(name = "actual_hours", nullable = false)
    private java.math.BigDecimal actualHours = java.math.BigDecimal.ZERO;
}
