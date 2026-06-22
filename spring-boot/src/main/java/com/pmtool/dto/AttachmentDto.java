package com.pmtool.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.pmtool.domain.TaskAttachment;

@JsonInclude(JsonInclude.Include.NON_NULL)
public record AttachmentDto(
        Long id,
        Integer taskId,
        String kind,
        String title,
        String originalName,
        String mimeType,
        Long sizeBytes,
        String textContent,
        String uploadedBy,
        String uploadedAt,
        String downloadUrl,
        Long postGroupId,
        Integer blockOrder
) {
    public static AttachmentDto from(TaskAttachment a) {
        return new AttachmentDto(
                a.getId(),
                a.getTaskId(),
                a.getKind(),
                a.getTitle(),
                a.getOriginalName(),
                a.getMimeType(),
                a.getSizeBytes(),
                a.getTextContent(),
                a.getUploadedBy(),
                a.getUploadedAt() == null ? null : a.getUploadedAt().toString(),
                a.getOriginalName() != null ? "/api/attachments/" + a.getId() + "/download" : null,
                a.getPostGroupId(),
                a.getBlockOrder() == null ? 0 : a.getBlockOrder()
        );
    }
}
