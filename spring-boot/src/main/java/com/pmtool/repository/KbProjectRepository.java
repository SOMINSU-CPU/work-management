package com.pmtool.repository;

import com.pmtool.domain.KbProject;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface KbProjectRepository extends JpaRepository<KbProject, Integer> {
    Optional<KbProject> findByCode(String code);
    List<KbProject> findAllByOrderBySortOrderAscIdAsc();
}
