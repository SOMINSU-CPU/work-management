package com.pmtool.controller;

import com.pmtool.dto.AssignmentDto;
import com.pmtool.dto.TaskDto;
import com.pmtool.dto.TaskListResponse;
import com.pmtool.dto.TaskRequest;
import com.pmtool.service.TaskService;
import com.pmtool.service.TrashService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.time.LocalDate;
import java.util.*;
import java.util.stream.Stream;

@RestController
@RequestMapping("/api/tasks")
@RequiredArgsConstructor
public class TaskController {

    private final TaskService service;
    private final TrashService trashService;

    /**
     * 쿼리 파라미터: Flask 버전과 완전 호환
     */
    @GetMapping
    public TaskListResponse list(
            @RequestParam(required = false) String status,
            @RequestParam(required = false) String priority,
            @RequestParam(required = false) String search,
            @RequestParam(required = false) String assignee,
            @RequestParam(required = false) String start_from,
            @RequestParam(required = false) String start_to,
            @RequestParam(required = false) String end_from,
            @RequestParam(required = false) String end_to,
            @RequestParam(required = false) String hide_completed,
            @RequestParam(required = false) String overdue,
            @RequestParam(required = false) String milestone,
            @RequestParam(required = false) Integer parent_id,
            @RequestParam(required = false) Integer limit,
            @RequestParam(required = false) Integer offset,
            @RequestParam(required = false) String include_ancestors,
            @RequestParam(required = false) String exclude_roots,
            @RequestParam(required = false) String include_incomplete,
            @RequestParam(required = false) String roots_only,
            @RequestParam(required = false) String include_descendants,
            @RequestParam(required = false) String slim
    ) {
        TaskService.TaskFilter f = new TaskService.TaskFilter(
                splitCsv(status),
                splitCsv(priority),
                search,
                splitCsvInt(assignee),
                parseDate(start_from), parseDate(start_to),
                parseDate(end_from),   parseDate(end_to),
                truthy(hide_completed),
                truthy(overdue),
                truthy(milestone),
                parent_id,
                limit, offset,
                truthy(include_ancestors),
                splitCsvInt(exclude_roots),
                truthy(include_incomplete),
                truthy(roots_only),
                truthy(include_descendants),
                truthy(slim)
        );
        return service.list(f);
    }

    /** 단일 작업 풀데이터 조회 — 모달 편집용 (slim 목록 후 desc 등 추가 필요 시) */
    @GetMapping("/{id}")
    public ResponseEntity<?> getOne(@PathVariable Integer id) {
        TaskDto dto = service.findById(id);
        if (dto == null) return ResponseEntity.notFound().build();
        return ResponseEntity.ok(dto);
    }

    @PostMapping
    public Map<String, Object> create(@RequestBody TaskRequest body) {
        return Map.of("id", service.create(body));
    }

    @PutMapping("/{id}")
    public ResponseEntity<Map<String, Object>> update(@PathVariable Integer id,
                                                        @RequestBody TaskRequest body) {
        TaskService.UpdateResult r = service.update(id, body);
        if (!r.ok()) {
            return ResponseEntity.status(HttpStatus.CONFLICT)
                    .body(Map.of("error", "conflict", "current", r.conflictUpdatedAt()));
        }
        return ResponseEntity.ok(Map.of("ok", true));
    }

    @PatchMapping("/{id}")
    public Map<String, Object> patch(@PathVariable Integer id,
                                      @RequestBody Map<String, Object> patch) {
        TaskService.PatchResult r = service.patch(id, patch);
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("ok", true);
        m.put("updatedAt", r.updatedAt());
        if (r.parentUpdates() != null && !r.parentUpdates().isEmpty()) {
            m.put("parentUpdates", r.parentUpdates());
        }
        return m;
    }

    @DeleteMapping("/{id}")
    public Map<String, Object> delete(@PathVariable Integer id,
                                       @RequestParam(required = false) String changedBy,
                                       @RequestParam(required = false) Integer changedById) {
        // [v0.9.8_46] hard delete 전 휴지통 스냅샷 후 삭제 (원자적). 30일 내 복구 가능.
        trashService.captureAndDelete(id, changedBy, changedById);
        return Map.of("ok", true);
    }

    @PostMapping("/{id}/assignments")
    public Map<String, Object> setAssignments(@PathVariable Integer id,
                                                @RequestBody Map<String, List<AssignmentDto>> body) {
        service.setAssignments(id, body.getOrDefault("assignments", List.of()));
        return Map.of("ok", true);
    }

    @PostMapping("/{id}/tags")
    public ResponseEntity<?> setTags(@PathVariable Integer id, @RequestBody Map<String, Object> body) {
        @SuppressWarnings("unchecked")
        List<String> tags = (List<String>) body.get("tags");
        service.saveTags(id, tags != null ? tags : List.of());
        return ResponseEntity.ok(Map.of("ok", true));
    }

    @PostMapping("/reorder")
    public Map<String, Object> reorder(@RequestBody Object body) {
        // 프론트는 배열을 그대로 보내고(`[{id,sortOrder,parentId}, ...]`),
        // 일부 호출자는 `{items:[...]}` 형태를 보낼 수 있어 둘 다 수용.
        List<Map<String, Object>> items;
        if (body instanceof List<?> list) {
            @SuppressWarnings("unchecked")
            List<Map<String, Object>> typed = (List<Map<String, Object>>) list;
            items = typed;
        } else if (body instanceof Map<?, ?> map) {
            Object v = map.get("items");
            @SuppressWarnings("unchecked")
            List<Map<String, Object>> typed = v instanceof List<?> l ? (List<Map<String, Object>>) l : List.of();
            items = typed;
        } else {
            items = List.of();
        }
        service.reorder(items);
        return Map.of("ok", true);
    }

    /** 전체 변경 이력 조회 (역할 기반 필터는 프론트에서 workerIds 전달) */
    @GetMapping("/changelog")
    public Map<String, Object> changelog(
            @RequestParam(required = false) String workerIds,
            @RequestParam(required = false, defaultValue = "200") Integer limit,
            @RequestParam(required = false, defaultValue = "0") Integer offset,
            @RequestParam(required = false) String dateFrom,
            @RequestParam(required = false) String dateTo,
            @RequestParam(required = false) String taskName,
            @RequestParam(required = false) Integer changedById,
            @RequestParam(required = false) String fieldName) {
        List<Integer> ids = splitCsvInt(workerIds);
        LocalDate from = parseDate(dateFrom);
        LocalDate to = parseDate(dateTo);
        return service.getChangeLog(ids.isEmpty() ? null : ids, limit, offset, from, to, taskName, changedById, fieldName);
    }

    /** 경량 버전 체크 — 폴링 시 전체 목록 대신 이 값만 비교 */
    @GetMapping("/version")
    public Map<String, Object> version() {
        return Map.of("v", service.latestVersion());
    }

    @GetMapping("/{id}/history")
    public List<Map<String, Object>> history(@PathVariable Integer id) {
        return service.history(id);
    }

    /**
     * 베이스라인(계획 일정) 리셋 — 관리자 전용.
     * body: { "authRole": "admin", "cascade": true }
     *   - cascade=true (기본): 하위 작업 전체 재귀 적용
     *   - authRole 이 "admin"이 아니면 403
     */
    @PostMapping("/{id}/baseline")
    public ResponseEntity<?> resetBaseline(@PathVariable Integer id,
                                           @RequestBody(required = false) Map<String, Object> body) {
        Map<String, Object> b = body == null ? Map.of() : body;
        String authRole = String.valueOf(b.getOrDefault("authRole", ""));
        if (!"admin".equalsIgnoreCase(authRole)) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN)
                    .body(Map.of("error", "forbidden", "message", "관리자만 베이스라인을 재설정할 수 있습니다."));
        }
        boolean cascade = !Boolean.FALSE.equals(b.get("cascade"));
        int affected = service.resetBaseline(id, cascade);
        return ResponseEntity.ok(Map.of("ok", true, "affected", affected, "cascade", cascade));
    }

    /**
     * 모든 부모 작업의 progress / status 를 leaf 자손 평균으로 일괄 재계산 (관리자 전용).
     * 진행률 자동 집계 도입(v0.9.6_4) 이전 누적된 stale 부모값 정리용 1회 backfill.
     * body: { "authRole": "admin" }
     */
    @PostMapping("/recalc-parents")
    public ResponseEntity<?> recalcAllParents(@RequestBody(required = false) Map<String, Object> body) {
        Map<String, Object> b = body == null ? Map.of() : body;
        String authRole = String.valueOf(b.getOrDefault("authRole", ""));
        if (!"admin".equalsIgnoreCase(authRole)) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN)
                    .body(Map.of("error", "forbidden", "message", "관리자만 일괄 재계산을 실행할 수 있습니다."));
        }
        int affected = service.recalcAllParentsProgress();
        return ResponseEntity.ok(Map.of("ok", true, "affected", affected));
    }

    /* ---------- 파싱 유틸 ---------- */
    private List<String> splitCsv(String s) {
        if (s == null || s.isBlank()) return List.of();
        return Stream.of(s.split(",")).map(String::trim).filter(x -> !x.isEmpty()).toList();
    }
    private List<Integer> splitCsvInt(String s) {
        return splitCsv(s).stream().filter(x -> x.matches("\\d+")).map(Integer::parseInt).toList();
    }
    private LocalDate parseDate(String s) {
        if (s == null || s.isBlank()) return null;
        return LocalDate.parse(s);
    }

    /** 쿼리 파라미터 truthy 판정 — "1", "true", "yes", "y", "on" 모두 허용 (대소문자 무시) */
    private boolean truthy(String s) {
        if (s == null) return false;
        String v = s.trim().toLowerCase();
        return v.equals("1") || v.equals("true") || v.equals("yes") || v.equals("y") || v.equals("on");
    }
}
