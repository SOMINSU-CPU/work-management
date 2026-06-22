package com.pmtool.dto;

import java.util.List;

public record TaskListResponse(Long total, Integer count, List<TaskDto> items) { }
