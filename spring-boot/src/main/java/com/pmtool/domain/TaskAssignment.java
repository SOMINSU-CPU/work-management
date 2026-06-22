package com.pmtool.domain;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.math.BigDecimal;

@Entity
@Table(name = "task_assignments",
    uniqueConstraints = @UniqueConstraint(name = "uniq_task_worker", columnNames = {"task_id", "worker_id"}),
    indexes = { @Index(name = "idx_worker", columnList = "worker_id") })
@Getter @Setter @NoArgsConstructor
public class TaskAssignment {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Integer id;

    @Column(name = "task_id", nullable = false)
    private Integer taskId;

    @Column(name = "worker_id", nullable = false)
    private Integer workerId;

    @Column(name = "hours_per_day", nullable = false, precision = 4, scale = 1)
    private BigDecimal hoursPerDay = new BigDecimal("4.0");
}
