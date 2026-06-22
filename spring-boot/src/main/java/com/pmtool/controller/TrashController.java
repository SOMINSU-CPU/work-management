package com.pmtool.controller;

import com.pmtool.service.TrashService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

/**
 * [v0.9.8_46] 휴지통 — 삭제된 작업 목록/복구/영구삭제.
 * 보관 기간 30일, 만료분은 목록 조회 시 자동 정리.
 */
@RestController
@RequestMapping("/api/trash")
@RequiredArgsConstructor
public class TrashController {

    private final TrashService service;

    /** 휴지통 목록 (최신 삭제순) */
    @GetMapping
    public List<Map<String, Object>> list() {
        return service.list();
    }

    /** 복구 */
    @PostMapping("/{id}/restore")
    public ResponseEntity<?> restore(@PathVariable Long id) {
        int n = service.restore(id);
        if (n < 0) return ResponseEntity.notFound().build();
        return ResponseEntity.ok(Map.of("ok", true, "restored", n));
    }

    /** 영구 삭제 (복구 불가) */
    @DeleteMapping("/{id}")
    public ResponseEntity<?> permanentDelete(@PathVariable Long id) {
        boolean ok = service.permanentDelete(id);
        if (!ok) return ResponseEntity.notFound().build();
        return ResponseEntity.ok(Map.of("ok", true));
    }
}
