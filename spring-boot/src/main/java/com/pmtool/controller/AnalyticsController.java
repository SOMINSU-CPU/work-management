package com.pmtool.controller;

import com.pmtool.dto.AnalyticsDashboardDto;
import com.pmtool.service.AnalyticsService;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.stream.Stream;

@RestController
@RequestMapping("/api/analytics")
@RequiredArgsConstructor
public class AnalyticsController {

    private final AnalyticsService service;

    @GetMapping("/workload")
    public List<Map<String, Object>> workload() { return service.workload(); }

    @GetMapping("/overdue")
    public List<Map<String, Object>> overdue() { return service.overdue(); }

    @GetMapping("/summary")
    public Map<String, Object> summary() { return service.summary(); }

    /**
     * Analytics 대시보드 — 서버 집계 (Option E).
     * 예: /api/analytics/dashboard?workerIds=1,2&weekOffset=0&monthOffset=0&listLimit=30
     */
    @GetMapping("/dashboard")
    public AnalyticsDashboardDto dashboard(
            @RequestParam(required = false) String workerIds,
            @RequestParam(required = false, defaultValue = "0") int weekOffset,
            @RequestParam(required = false, defaultValue = "0") int monthOffset,
            @RequestParam(required = false, defaultValue = "30") int listLimit
    ) {
        List<Integer> ids = workerIds == null || workerIds.isBlank()
            ? Collections.emptyList()
            : Stream.of(workerIds.split(","))
                .map(String::trim).filter(s -> s.matches("\\d+"))
                .map(Integer::parseInt).toList();
        // safety upper bound
        int safeLimit = Math.min(Math.max(listLimit, 1), 200);
        return service.dashboard(ids, weekOffset, monthOffset, safeLimit);
    }
}
