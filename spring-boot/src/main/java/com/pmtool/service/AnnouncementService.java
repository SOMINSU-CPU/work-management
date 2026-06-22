package com.pmtool.service;

import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.concurrent.atomic.AtomicReference;

/**
 * 경량 공지 서비스 — 현재 활성 공지 1건을 인메모리로 보유.
 * 서버 재시작 시 자동 소멸 (DB 저장 없음).
 */
@Service
public class AnnouncementService {

    public record Announcement(
            long id,              // epoch millis, 클라이언트 polling 비교용
            String title,
            String body,          // 최종 합성된 본문 (greeting + 본문 + closing)
            String periodFrom,    // ISO 또는 빈 문자열
            String periodTo,
            String reason,
            String createdBy,
            Instant createdAt
    ) {}

    private final AtomicReference<Announcement> current = new AtomicReference<>();

    public Announcement get() {
        return current.get();
    }

    public Announcement publish(String title, String body, String periodFrom, String periodTo,
                                String reason, String createdBy) {
        Announcement a = new Announcement(
                System.currentTimeMillis(),
                title == null || title.isBlank() ? "서비스 공지" : title.trim(),
                body == null ? "" : body,
                periodFrom == null ? "" : periodFrom,
                periodTo == null ? "" : periodTo,
                reason == null ? "" : reason,
                createdBy == null ? "관리자" : createdBy,
                Instant.now()
        );
        current.set(a);
        return a;
    }

    public void clear() {
        current.set(null);
    }
}
