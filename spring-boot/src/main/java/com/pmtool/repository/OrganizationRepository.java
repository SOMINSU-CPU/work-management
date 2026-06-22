package com.pmtool.repository;

import com.pmtool.domain.Organization;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

import java.util.List;

public interface OrganizationRepository extends JpaRepository<Organization, Integer> {

    @Query("SELECT o FROM Organization o ORDER BY o.sortOrder, o.id")
    List<Organization> findAllOrdered();

    List<Organization> findByParentId(Integer parentId);
}
