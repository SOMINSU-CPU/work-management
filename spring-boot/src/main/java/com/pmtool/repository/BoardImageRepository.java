package com.pmtool.repository;

import com.pmtool.domain.BoardImage;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface BoardImageRepository extends JpaRepository<BoardImage, Integer> {
    List<BoardImage> findByPostIdOrderByIdAsc(Integer postId);
    void deleteByPostId(Integer postId);
}
