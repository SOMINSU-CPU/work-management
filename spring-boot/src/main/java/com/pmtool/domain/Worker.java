package com.pmtool.domain;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.springframework.data.annotation.CreatedDate;
import org.springframework.data.annotation.LastModifiedDate;
import org.springframework.data.jpa.domain.support.AuditingEntityListener;

import java.math.BigDecimal;
import java.time.Instant;

@Entity
@Table(name = "workers", indexes = {
    @Index(name = "idx_department", columnList = "department"),
    @Index(name = "idx_position", columnList = "position")
})
@Getter @Setter @NoArgsConstructor
@EntityListeners(AuditingEntityListener.class)
public class Worker {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Integer id;

    @Column(nullable = false, length = 80)
    private String name;

    @Column(length = 120)
    private String department;

    @Column(name = "org_id")
    private Integer orgId;

    @Column(length = 80)
    private String position;

    @Column(length = 120)
    private String role;

    @Column(nullable = false, precision = 4, scale = 1)
    private BigDecimal capacity = new BigDecimal("8.0");

    // 로그인/권한 (선택) — 스프링 시큐리티 연동 시 사용
    @Column(name = "login_id", length = 80, unique = true)
    private String loginId;

    @Column(name = "password_hash", length = 255)
    private String passwordHash;

    @Column(name = "auth_role", length = 20)
    private String authRole = "member";  // member | leader | admin

    @CreatedDate
    @Column(name = "created_at", updatable = false)
    private Instant createdAt;

    @LastModifiedDate
    @Column(name = "updated_at")
    private Instant updatedAt;
}
