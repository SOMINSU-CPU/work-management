package com.pmtool.dto;

import java.time.LocalDate;
import java.util.List;

/** 프론트엔드가 /api/tasks 로 POST/PUT 보낼 때의 JSON 구조 */
public record TaskRequest(
        Integer parentId,
        Integer sortOrder,
        String name,
        String desc,
        LocalDate start,
        LocalDate end,
        Integer progress,
        String status,
        String priority,
        String predecessors,
        Boolean milestone,
        Boolean isDivider,
        String nameColor,
        String expectedUpdatedAt,
        List<AssignmentDto> assignments,
        List<String> tags,
        String changedBy,
        Integer changedById
) { }
