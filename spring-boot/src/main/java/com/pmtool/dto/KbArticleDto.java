package com.pmtool.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.pmtool.domain.KbArticle;
import com.pmtool.domain.KbArticleTag;

import java.util.List;
import java.util.stream.Collectors;

@JsonInclude(JsonInclude.Include.NON_NULL)
public record KbArticleDto(
        Integer id,
        Integer projectId,
        Integer parentId,
        String kind,
        Integer articleNum,
        String refCode,
        Integer sortOrder,
        String title,
        String content,
        String draftContent,
        String draftUpdatedAt,
        Boolean hasDraft,
        String visibility,
        Integer visibilityOrgId,
        Integer createdById,
        Integer updatedById,
        String createdAt,
        String updatedAt,
        List<String> tags
) {
    public static KbArticleDto from(KbArticle a, List<KbArticleTag> allTags) {
        List<String> tagNames = allTags == null ? List.of() :
                allTags.stream()
                        .filter(t -> t.getArticleId().equals(a.getId()))
                        .map(KbArticleTag::getName)
                        .collect(Collectors.toList());
        return new KbArticleDto(
                a.getId(),
                a.getProjectId(),
                a.getParentId(),
                a.getKind(),
                a.getArticleNum(),
                a.getRefCode(),
                a.getSortOrder(),
                a.getTitle(),
                a.getContent(),
                a.getDraftContent(),
                a.getDraftUpdatedAt() == null ? null : a.getDraftUpdatedAt().toString(),
                a.getDraftContent() != null && !a.getDraftContent().isEmpty(),
                a.getVisibility(),
                a.getVisibilityOrgId(),
                a.getCreatedById(),
                a.getUpdatedById(),
                a.getCreatedAt() == null ? null : a.getCreatedAt().toString(),
                a.getUpdatedAt() == null ? null : a.getUpdatedAt().toString(),
                tagNames
        );
    }

    /** 트리 표시용 경량 버전 (본문 제외) */
    public static KbArticleDto tree(KbArticle a) {
        return new KbArticleDto(
                a.getId(), a.getProjectId(), a.getParentId(), a.getKind(),
                a.getArticleNum(), a.getRefCode(), a.getSortOrder(),
                a.getTitle(),
                null, null, null, null,
                a.getVisibility(), a.getVisibilityOrgId(),
                a.getCreatedById(), a.getUpdatedById(),
                null,
                a.getUpdatedAt() == null ? null : a.getUpdatedAt().toString(),
                null
        );
    }
}
