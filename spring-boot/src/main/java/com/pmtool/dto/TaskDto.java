package com.pmtool.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.pmtool.domain.Task;
import com.pmtool.domain.TaskAssignment;
import com.pmtool.domain.TaskTag;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.stream.Collectors;

@JsonInclude(JsonInclude.Include.NON_NULL)
public record TaskDto(
        Integer id,
        Integer parentId,
        Integer sortOrder,
        String name,
        String desc,
        LocalDate start,
        LocalDate end,
        LocalDate plannedStart,
        LocalDate plannedEnd,
        String completedAt,
        BigDecimal actualHours,
        Integer progress,
        String status,
        String priority,
        String predecessors,
        Boolean milestone,
        Boolean isDivider,
        String nameColor,
        String updatedAt,
        Boolean hasDesc,
        List<AssignmentDto> assignments,
        List<String> tags
) {
    public static TaskDto from(Task t, List<TaskAssignment> assignments, List<TaskTag> tags) {
        return from(t, assignments, tags, false);
    }

    /**
     * @param slim true 면 리스트용 슬림 버전 — desc/actualHours/completedAt 제외 (null → NON_NULL 로 직렬화 skip).
     *             목록 응답 크기를 ~30% 축소. 디테일 데이터는 GET /api/tasks/{id} 로 별도 조회.
     */
    public static TaskDto from(Task t, List<TaskAssignment> assignments, List<TaskTag> tags, boolean slim) {
        // [v0.9.7_125] slim 응답에서도 desc 의 짧은 preview 는 전송 (작업표 ⋯ 툴팁용)
        //   전체 desc 는 모달 편집 시 GET /api/tasks/{id} 로 별도 조회.
        String descOut;
        if (slim) {
            String d = t.getDescription();
            if (d == null || d.isBlank()) descOut = null;
            else {
                String trimmed = d.length() > 300 ? d.substring(0, 300) + "…" : d;
                descOut = trimmed;
            }
        } else {
            descOut = t.getDescription() == null ? "" : t.getDescription();
        }
        return new TaskDto(
                t.getId(),
                t.getParentId(),
                t.getSortOrder(),
                t.getName(),
                descOut,
                t.getStartDate(),
                t.getEndDate(),
                t.getPlannedStart(),
                t.getPlannedEnd(),
                slim ? null : (t.getCompletedAt() == null ? null : t.getCompletedAt().toString()),
                slim ? null : (t.getActualHours() == null ? BigDecimal.ZERO : t.getActualHours()),
                t.getProgress(),
                t.getStatus(),
                t.getPriority(),
                t.getPredecessors() == null ? "" : t.getPredecessors(),
                t.getMilestone(),
                t.getIsDivider(),
                t.getNameColor(),
                t.getUpdatedAt() == null ? null : t.getUpdatedAt().toString(),
                // [v0.9.7_122] slim 응답에서도 desc 존재 여부 표시 — 작업 ⋯ 버튼 amber dot 용
                (t.getDescription() != null && !t.getDescription().isBlank()),
                assignments == null ? List.of() :
                        assignments.stream()
                                .filter(a -> a.getTaskId().equals(t.getId()))
                                .map(a -> new AssignmentDto(a.getWorkerId(), a.getHoursPerDay()))
                                .collect(Collectors.toList()),
                tags == null ? List.of() :
                        tags.stream()
                                .filter(tag -> tag.getTaskId().equals(t.getId()))
                                .map(TaskTag::getName)
                                .collect(Collectors.toList())
        );
    }
}
