package com.pmtool.dto;

import com.pmtool.domain.Worker;

import java.math.BigDecimal;

public record WorkerDto(
        Integer id,
        String name,
        String department,
        Integer orgId,
        String position,
        String role,
        BigDecimal capacity,
        String loginId,
        String authRole,
        String password
) {
    public static WorkerDto from(Worker w) {
        return new WorkerDto(
                w.getId(),
                w.getName(),
                w.getDepartment(),
                w.getOrgId(),
                w.getPosition(),
                w.getRole(),
                w.getCapacity(),
                w.getLoginId(),
                w.getAuthRole(),
                null
        );
    }
}
