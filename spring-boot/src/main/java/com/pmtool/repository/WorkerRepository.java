package com.pmtool.repository;

import com.pmtool.domain.Worker;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

import java.util.Optional;

public interface WorkerRepository extends JpaRepository<Worker, Integer> {
    Optional<Worker> findByLoginId(String loginId);
    Optional<Worker> findByName(String name);
    java.util.List<Worker> findAllByName(String name);

    /** loginId 중복 검사 (본인 제외) */
    @Query("SELECT COUNT(w) > 0 FROM Worker w WHERE w.loginId = :loginId AND w.id <> :excludeId")
    boolean existsByLoginIdAndIdNot(String loginId, Integer excludeId);

    boolean existsByLoginId(String loginId);

    @Query("SELECT w FROM Worker w ORDER BY w.id")
    java.util.List<Worker> findAllOrdered();
}
