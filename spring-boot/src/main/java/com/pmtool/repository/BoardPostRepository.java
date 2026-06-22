package com.pmtool.repository;

import com.pmtool.domain.BoardPost;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

import java.util.List;

public interface BoardPostRepository extends JpaRepository<BoardPost, Integer> {

    @Query("SELECT p FROM BoardPost p ORDER BY p.createdAt DESC")
    List<BoardPost> findAllDesc();

    @Query("SELECT p FROM BoardPost p WHERE p.category = :category ORDER BY p.createdAt DESC")
    List<BoardPost> findByCategoryDesc(String category);
}
