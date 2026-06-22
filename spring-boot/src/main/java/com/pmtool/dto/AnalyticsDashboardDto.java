package com.pmtool.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import java.util.List;
import java.util.Map;

/**
 * Analytics 대시보드 응답 — 서버에서 집계된 작은 페이로드.
 * 4.6MB tasks fetch 대신 ~10KB 정도로 KPI 카드 + 마감 리스트 카드 표시.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record AnalyticsDashboardDto(
        // 전체 카운트 (마일스톤·구분선 제외)
        int total,
        int totalRoot,
        int totalLeaf,
        // 상태/우선순위 분포 (leaf 기준)
        Map<String, Integer> byStatus,
        Map<String, Integer> byPriority,
        int overallProgress,
        // 지연
        int overdueCount,
        int overdueRoot,
        int overdueLeaf,
        List<TaskMiniDto> overdueList,
        // 마감 (KPI = 종료일 in 범위)
        DueBucket dueWeekKpi,
        DueBucket dueMonthKpi,
        // 마감 리스트 (overlap 기반 — 수행 기간이 주/달 포함)
        DueBucket dueThisWeek,
        DueBucket dueThisMonth,
        // 범위 표시
        String wkRangeStart,
        String wkRangeEnd,
        String mRangeStart,
        String mRangeEnd
) {
    public record TaskMiniDto(
            int id,
            int rootId,
            String rootName,
            String name,
            String start,
            String end,
            int progress,
            String status
    ) { }

    public record DueBucket(
            int totalCount,
            int doneCount,
            int rootCount,
            List<TaskMiniDto> list
    ) { }
}
