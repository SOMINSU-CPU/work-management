package com.pmtool.controller;

import com.pmtool.domain.Worker;
import com.pmtool.dto.WorkerDto;
import com.pmtool.repository.WorkerRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

/**
 * 단순 로그인 엔드포인트.
 * 운영 배포에서는 Spring Security + JWT/세션으로 대체할 것.
 * 현재 구현: workers 테이블의 login_id/password_hash (평문) 매칭.
 */
@RestController
@RequestMapping("/api/auth")
@RequiredArgsConstructor
public class AuthController {

    private final WorkerRepository repo;

    @PostMapping("/login")
    public ResponseEntity<?> login(@RequestBody Map<String, String> body) {
        String loginId = body.getOrDefault("loginId", "").trim();
        String password = body.getOrDefault("password", "");
        if (loginId.isEmpty() || password.isEmpty()) {
            return ResponseEntity.badRequest().body(Map.of("error", "loginId/password required"));
        }
        // 1차: loginId 정확 매칭 (UNIQUE)
        Worker w = repo.findByLoginId(loginId).orElse(null);
        if (w == null) {
            // 2차: 이름 기반 탐색 — 동명이인이 있으면 로그인 ID 사용 요청
            var byName = repo.findAllByName(loginId);
            if (byName.size() > 1) {
                return ResponseEntity.status(409).body(Map.of(
                        "error", "name_ambiguous",
                        "message", "동일한 이름의 사용자가 " + byName.size() + "명 등록되어 있습니다. 로그인 ID를 입력해 주세요."
                ));
            }
            if (byName.size() == 1) {
                w = byName.get(0);
            }
        }
        if (w == null || w.getPasswordHash() == null
                || !password.equals(w.getPasswordHash())) {
            return ResponseEntity.status(401)
                    .body(Map.of("error", "invalid credentials",
                                 "message", "로그인 ID(또는 이름)와 비밀번호를 확인하세요."));
        }
        return ResponseEntity.ok(WorkerDto.from(w));
    }
}
