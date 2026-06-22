package com.pmtool.repository;

import com.pmtool.domain.TaskTag;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import java.util.Collection;
import java.util.List;

public interface TaskTagRepository extends JpaRepository<TaskTag, Integer> {
    @Query("SELECT t FROM TaskTag t WHERE t.taskId IN :taskIds")
    List<TaskTag> findByTaskIds(Collection<Integer> taskIds);

    List<TaskTag> findByTaskId(Integer taskId);

    @Modifying
    @Query("DELETE FROM TaskTag t WHERE t.taskId = :taskId")
    void deleteByTaskId(Integer taskId);
}
