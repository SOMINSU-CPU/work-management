package com.pmtool.service;

import com.pmtool.domain.Organization;
import com.pmtool.dto.OrgDto;
import com.pmtool.repository.OrganizationRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

@Service
@RequiredArgsConstructor
@Transactional
public class OrganizationService {

    private final OrganizationRepository repo;

    @Transactional(readOnly = true)
    public List<OrgDto> list() {
        return repo.findAllOrdered().stream().map(OrgDto::from).toList();
    }

    public Integer create(OrgDto dto) {
        Organization o = new Organization();
        o.setParentId(dto.parentId());
        o.setName(dto.name() == null ? "" : dto.name().trim());
        o.setSortOrder(dto.sortOrder() == null ? 0 : dto.sortOrder());
        return repo.save(o).getId();
    }

    public void update(Integer id, OrgDto dto) {
        Organization o = repo.findById(id)
                .orElseThrow(() -> new IllegalArgumentException("Organization not found: " + id));
        if (dto.parentId() != null && dto.parentId().equals(id)) {
            throw new IllegalArgumentException("Cannot set self as parent");
        }
        o.setParentId(dto.parentId());
        o.setName(dto.name() == null ? "" : dto.name().trim());
        o.setSortOrder(dto.sortOrder() == null ? 0 : dto.sortOrder());
        repo.save(o);
    }

    public void delete(Integer id) {
        repo.deleteById(id);
    }
}
