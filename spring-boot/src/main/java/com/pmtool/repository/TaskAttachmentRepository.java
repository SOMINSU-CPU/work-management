package com.pmtool.repository;

import com.pmtool.domain.TaskAttachment;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

import java.util.List;

public interface TaskAttachmentRepository extends JpaRepository<TaskAttachment, Long> {

    List<TaskAttachment> findByTaskIdOrderByUploadedAtDesc(Integer taskId);

    @Query("SELECT a.taskId, COUNT(a) FROM TaskAttachment a GROUP BY a.taskId")
    List<Object[]> countByTask();
}
