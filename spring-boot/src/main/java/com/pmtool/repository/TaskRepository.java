package com.pmtool.repository;

import com.pmtool.domain.Task;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Collection;
import java.util.List;

public interface TaskRepository extends JpaRepository<Task, Integer>, JpaSpecificationExecutor<Task> {

    @Query("SELECT COALESCE(MAX(t.sortOrder), 0) + 10 FROM Task t")
    Integer nextSortOrder();

    @Query("SELECT t FROM Task t WHERE t.id IN :ids")
    List<Task> findByIdIn(@Param("ids") Collection<Integer> ids);

    @Query("SELECT t FROM Task t ORDER BY t.sortOrder, t.id")
    List<Task> findAllOrdered();

    @Modifying
    @Query("UPDATE Task t SET t.parentId = :parentId, t.sortOrder = :sortOrder WHERE t.id = :id")
    int updateParentAndSort(@Param("id") Integer id,
                            @Param("parentId") Integer parentId,
                            @Param("sortOrder") Integer sortOrder);

    List<Task> findByParentId(Integer parentId);
}
