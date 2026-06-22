package com.pmtool.dto;

import com.pmtool.domain.BoardPost;

import java.time.Instant;
import java.util.List;

public record BoardPostDto(
        Integer id,
        String category,
        String title,
        String content,
        Integer authorId,
        boolean mine,
        String status,
        int commentCount,
        int imageCount,
        List<BoardCommentDto> comments,
        List<BoardImageDto> images,
        Instant createdAt,
        Instant updatedAt
) {
    /** 목록용 */
    public static BoardPostDto fromList(BoardPost p, int commentCount, int imageCount, Integer requesterId) {
        return new BoardPostDto(
                p.getId(), p.getCategory(), p.getTitle(), null,
                null, p.getAuthorId().equals(requesterId),
                p.getStatus(), commentCount, imageCount, null, null,
                p.getCreatedAt(), p.getUpdatedAt()
        );
    }

    /** 상세용 */
    public static BoardPostDto fromDetail(BoardPost p, List<BoardCommentDto> comments,
                                           List<BoardImageDto> images, Integer requesterId) {
        return new BoardPostDto(
                p.getId(), p.getCategory(), p.getTitle(), p.getContent(),
                null, p.getAuthorId().equals(requesterId),
                p.getStatus(), comments.size(), images.size(), comments, images,
                p.getCreatedAt(), p.getUpdatedAt()
        );
    }
}
