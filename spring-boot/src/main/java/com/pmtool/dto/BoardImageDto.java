package com.pmtool.dto;

import com.pmtool.domain.BoardImage;

import java.time.Instant;

public record BoardImageDto(
        Integer id,
        Integer postId,
        String originalName,
        String mimeType,
        Long sizeBytes,
        String url,
        Instant createdAt
) {
    public static BoardImageDto from(BoardImage img) {
        return new BoardImageDto(
                img.getId(), img.getPostId(),
                img.getOriginalName(), img.getMimeType(), img.getSizeBytes(),
                "/api/board/images/" + img.getId(),
                img.getCreatedAt()
        );
    }
}
