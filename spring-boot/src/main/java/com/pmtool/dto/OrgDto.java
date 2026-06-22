package com.pmtool.dto;

import com.pmtool.domain.Organization;

public record OrgDto(
        Integer id,
        Integer parentId,
        String name,
        Integer sortOrder
) {
    public static OrgDto from(Organization o) {
        return new OrgDto(o.getId(), o.getParentId(), o.getName(), o.getSortOrder());
    }
}
