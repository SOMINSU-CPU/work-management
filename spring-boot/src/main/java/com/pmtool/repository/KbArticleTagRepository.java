package com.pmtool.repository;

import com.pmtool.domain.KbArticleTag;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Collection;
import java.util.List;

public interface KbArticleTagRepository extends JpaRepository<KbArticleTag, Integer> {
    List<KbArticleTag> findByArticleId(Integer articleId);
    List<KbArticleTag> findByArticleIdIn(Collection<Integer> ids);
    void deleteByArticleId(Integer articleId);
}
