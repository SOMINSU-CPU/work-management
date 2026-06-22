package com.pmtool.repository;

import com.pmtool.domain.TaskChangeLog;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface TaskChangeLogRepository extends JpaRepository<TaskChangeLog, Long> {

    /** 특정 작업자가 변경한 이력 */
    List<TaskChangeLog> findByChangedByIdInOrderByChangedAtDesc(List<Integer> workerIds, Pageable pageable);

    /** 전체 이력 (admin) */
    List<TaskChangeLog> findAllByOrderByChangedAtDesc(Pageable pageable);
}
