package com.pmtool.repository;

import com.pmtool.domain.TaskProgressHistory;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.List;

public interface TaskProgressHistoryRepository extends JpaRepository<TaskProgressHistory, Long> {
    List<TaskProgressHistory> findByTaskIdOrderByChangedAtDesc(Integer taskId, Pageable pageable);

    @Modifying
    @Transactional
    @Query("delete from TaskProgressHistory h where h.changedAt < :cutoff")
    int deleteByChangedAtBefore(@Param("cutoff") Instant cutoff);
}
