package com.pmtool.dto;

import com.pmtool.domain.BoardComment;

import java.time.Instant;

public record BoardCommentDto(
        Integer id,
        Integer postId,
        Integer authorId,     // 서버 내부 용도
        boolean mine,         // 현재 요청자가 작성자인지
        boolean isAdmin,      // 관리자 댓글 여부
        String content,
        Instant createdAt,
        Instant updatedAt
) {
    public static BoardCommentDto from(BoardComment c, Integer requesterId, boolean admin) {
        return new BoardCommentDto(
                c.getId(), c.getPostId(),
                null,
                c.getAuthorId().equals(requesterId),
                admin,
                c.getContent(),
                c.getCreatedAt(), c.getUpdatedAt()
        );
    }
}
