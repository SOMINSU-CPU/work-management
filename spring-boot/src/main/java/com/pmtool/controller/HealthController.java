package com.pmtool.controller;

import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.LinkedHashMap;
import java.util.Map;

@RestController
@RequestMapping("/api")
@RequiredArgsConstructor
public class HealthController {

    @PersistenceContext
    private EntityManager em;

    @GetMapping("/health")
    public Map<String, Object> health() {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("ok", true);
        try {
            em.createNativeQuery("SELECT 1").getSingleResult();
            m.put("db", true);
        } catch (Exception e) {
            m.put("db", false);
            m.put("error", e.getMessage());
        }
        return m;
    }
}
