package com.pmtool.controller;

import com.pmtool.service.SnapshotService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/snapshots")
@RequiredArgsConstructor
public class SnapshotController {

    private final SnapshotService service;

    @GetMapping
    public List<Map<String, Object>> list() {
        return service.list();
    }

    @PostMapping
    public ResponseEntity<?> create(@RequestBody Map<String, Object> body) {
        String name = body == null ? null : (String) body.get("name");
        String description = body == null ? null : (String) body.get("description");
        String createdBy = body == null ? null : (String) body.get("createdBy");
        return ResponseEntity.ok(service.create(name, description, createdBy));
    }

    @GetMapping("/{id}/tasks")
    public ResponseEntity<?> tasks(@PathVariable int id) {
        Map<String, Object> data = service.getTasks(id);
        if (data == null) return ResponseEntity.notFound().build();
        return ResponseEntity.ok(data);
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<?> delete(@PathVariable int id) {
        boolean ok = service.delete(id);
        if (!ok) return ResponseEntity.notFound().build();
        return ResponseEntity.ok(Map.of("ok", true));
    }
}
