package com.pmtool.controller;

import com.pmtool.dto.OrgDto;
import com.pmtool.service.OrganizationService;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/orgs")
@RequiredArgsConstructor
public class OrganizationController {

    private final OrganizationService service;

    @GetMapping
    public List<OrgDto> list() { return service.list(); }

    @PostMapping
    public Map<String, Object> create(@RequestBody OrgDto dto) {
        Integer id = service.create(dto);
        return Map.of("id", id);
    }

    @PutMapping("/{id}")
    public Map<String, Object> update(@PathVariable Integer id, @RequestBody OrgDto dto) {
        service.update(id, dto);
        return Map.of("ok", true);
    }

    @DeleteMapping("/{id}")
    public Map<String, Object> delete(@PathVariable Integer id) {
        service.delete(id);
        return Map.of("ok", true);
    }
}
