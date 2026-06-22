package com.pmtool.controller;

import com.pmtool.dto.WorkerDto;
import com.pmtool.service.WorkerService;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import org.springframework.http.ResponseEntity;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/workers")
@RequiredArgsConstructor
public class WorkerController {

    private final WorkerService service;

    @GetMapping
    public List<WorkerDto> list() { return service.list(); }

    /** 로그인 ID 중복 확인 (실시간 검사용) */
    @GetMapping("/check-login-id")
    public Map<String, Object> checkLoginId(
            @RequestParam String loginId,
            @RequestParam(required = false) Integer excludeId) {
        boolean taken = service.isLoginIdTaken(loginId, excludeId);
        return Map.of("taken", taken);
    }

    @PostMapping
    public ResponseEntity<?> create(@RequestBody WorkerDto dto) {
        try {
            Integer id = service.create(dto);
            return ResponseEntity.ok(Map.of("id", id));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("message", e.getMessage()));
        }
    }

    @PutMapping("/{id}")
    public ResponseEntity<?> update(@PathVariable Integer id, @RequestBody WorkerDto dto) {
        try {
            service.update(id, dto);
            return ResponseEntity.ok(Map.of("ok", true));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("message", e.getMessage()));
        }
    }

    @DeleteMapping("/{id}")
    public Map<String, Object> delete(@PathVariable Integer id) {
        service.delete(id);
        return Map.of("ok", true);
    }
}
