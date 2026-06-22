package com.pmtool.repository;

import com.pmtool.domain.KbArticleTaskLink;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface KbArticleTaskLinkRepository extends JpaRepository<KbArticleTaskLink, Integer> {
    List<KbArticleTaskLink> findByArticleId(Integer articleId);
    List<KbArticleTaskLink> findByTaskId(Integer taskId);
    void deleteByArticleIdAndTaskId(Integer articleId, Integer taskId);
}
