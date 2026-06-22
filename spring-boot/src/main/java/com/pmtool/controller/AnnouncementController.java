package com.pmtool.controller;

import com.pmtool.service.AnnouncementService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

/**
 * 경량 공지 API — 관리자 발송, 전체 사용자 조회.
 * - GET  /api/announcements/current   공지 조회 (없으면 204)
 * - POST /api/announcements           공지 발송 (admin only)
 * - DELETE /api/announcements/current 공지 닫기 (admin only)
 */
@RestController
@RequestMapping("/api/announcements")
@RequiredArgsConstructor
public class AnnouncementController {

    private final AnnouncementService service;

    @GetMapping("/current")
    public ResponseEntity<?> current() {
        var a = service.get();
        if (a == null) return ResponseEntity.noContent().build();
        return ResponseEntity.ok(a);
    }

    @PostMapping
    public ResponseEntity<?> publish(@RequestBody Map<String, Object> body) {
        String authRole = String.valueOf(body.getOrDefault("authRole", ""));
        if (!"admin".equalsIgnoreCase(authRole)) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN)
                    .body(Map.of("error", "forbidden", "message", "관리자만 공지를 발송할 수 있습니다."));
        }
        String title = (String) body.getOrDefault("title", "");
        String composed = (String) body.getOrDefault("body", "");
        String periodFrom = (String) body.getOrDefault("periodFrom", "");
        String periodTo = (String) body.getOrDefault("periodTo", "");
        String reason = (String) body.getOrDefault("reason", "");
        String createdBy = (String) body.getOrDefault("createdBy", "관리자");
        if (composed == null || composed.isBlank()) {
            return ResponseEntity.badRequest().body(Map.of("error", "empty_body", "message", "공지 본문이 비어 있습니다."));
        }
        var a = service.publish(title, composed, periodFrom, periodTo, reason, createdBy);
        return ResponseEntity.ok(a);
    }

    @DeleteMapping("/current")
    public ResponseEntity<?> clear(@RequestBody(required = false) Map<String, Object> body) {
        Map<String, Object> b = body == null ? Map.of() : body;
        String authRole = String.valueOf(b.getOrDefault("authRole", ""));
        if (!"admin".equalsIgnoreCase(authRole)) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN)
                    .body(Map.of("error", "forbidden"));
        }
        service.clear();
        return ResponseEntity.ok(Map.of("ok", true));
    }
}
