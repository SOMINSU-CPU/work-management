package com.pmtool.repository;

import com.pmtool.domain.KbArticle;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface KbArticleRepository extends JpaRepository<KbArticle, Integer> {
    List<KbArticle> findByProjectIdOrderBySortOrderAscIdAsc(Integer projectId);
    long countByProjectId(Integer projectId);
}
