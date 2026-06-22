package com.pmtool.repository;

import com.pmtool.domain.BoardComment;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

import java.util.List;

public interface BoardCommentRepository extends JpaRepository<BoardComment, Integer> {

    List<BoardComment> findByPostIdOrderByCreatedAtAsc(Integer postId);

    @Query("SELECT c.postId, COUNT(c) FROM BoardComment c GROUP BY c.postId")
    List<Object[]> countByPost();

    int countByPostId(Integer postId);
}
