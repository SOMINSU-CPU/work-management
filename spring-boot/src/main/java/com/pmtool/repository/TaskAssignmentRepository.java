package com.pmtool.repository;

import com.pmtool.domain.TaskAssignment;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Collection;
import java.util.List;

public interface TaskAssignmentRepository extends JpaRepository<TaskAssignment, Integer> {

    List<TaskAssignment> findByTaskId(Integer taskId);

    @Query("SELECT a FROM TaskAssignment a WHERE a.taskId IN :taskIds")
    List<TaskAssignment> findByTaskIds(@Param("taskIds") Collection<Integer> taskIds);

    @Query("SELECT DISTINCT a.taskId FROM TaskAssignment a WHERE a.workerId IN :workerIds")
    List<Integer> findTaskIdsByWorkerIds(@Param("workerIds") Collection<Integer> workerIds);

    @Modifying
    @Query("DELETE FROM TaskAssignment a WHERE a.taskId = :taskId")
    int deleteByTaskId(@Param("taskId") Integer taskId);
}
