package com.pmtool.service;

import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@Service
@RequiredArgsConstructor
@Transactional
public class SnapshotService {

    @PersistenceContext
    private EntityManager em;

    /** 스냅샷 생성 — 현재 tasks/assignments 를 통째로 복제 */
    public Map<String, Object> create(String name, String description, String createdBy) {
        if (name == null || name.isBlank()) name = "Snapshot " + java.time.LocalDateTime.now();

        // 1) snapshots 행 생성
        Number taskCount = (Number) em.createNativeQuery("SELECT COUNT(*) FROM tasks").getSingleResult();
        em.createNativeQuery(
                "INSERT INTO snapshots(name, description, created_by, task_count) VALUES (?1, ?2, ?3, ?4)")
                .setParameter(1, name)
                .setParameter(2, description)
                .setParameter(3, createdBy)
                .setParameter(4, taskCount.intValue())
                .executeUpdate();
        Number snapId = (Number) em.createNativeQuery("SELECT LAST_INSERT_ID()").getSingleResult();
        int sid = snapId.intValue();

        // 2) tasks → task_snapshots
        em.createNativeQuery(
                "INSERT INTO task_snapshots(" +
                "  snapshot_id, task_id, parent_id, sort_order, name, description, " +
                "  start_date, end_date, progress, status, priority, predecessors, " +
                "  milestone, is_divider, planned_start, planned_end, completed_at, actual_hours, " +
                "  task_created_at, task_updated_at) " +
                "SELECT ?1, id, parent_id, sort_order, name, description, " +
                "  start_date, end_date, progress, status, priority, predecessors, " +
                "  milestone, is_divider, planned_start, planned_end, completed_at, actual_hours, " +
                "  created_at, updated_at FROM tasks")
                .setParameter(1, sid)
                .executeUpdate();

        // 3) task_assignments → assignment_snapshots
        em.createNativeQuery(
                "INSERT INTO assignment_snapshots(snapshot_id, task_id, worker_id, hours) " +
                "SELECT ?1, task_id, worker_id, hours_per_day FROM task_assignments")
                .setParameter(1, sid)
                .executeUpdate();

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("id", sid);
        result.put("name", name);
        result.put("taskCount", taskCount.intValue());
        return result;
    }

    @Transactional(readOnly = true)
    @SuppressWarnings("unchecked")
    public List<Map<String, Object>> list() {
        List<Object[]> rows = em.createNativeQuery(
                "SELECT id, name, description, created_at, created_by, task_count " +
                "FROM snapshots ORDER BY created_at DESC, id DESC")
                .getResultList();
        List<Map<String, Object>> out = new ArrayList<>();
        for (Object[] r : rows) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", ((Number) r[0]).intValue());
            m.put("name", r[1]);
            m.put("description", r[2]);
            m.put("createdAt", r[3] == null ? null : r[3].toString());
            m.put("createdBy", r[4]);
            m.put("taskCount", r[5] == null ? 0 : ((Number) r[5]).intValue());
            out.add(m);
        }
        return out;
    }

    @Transactional(readOnly = true)
    @SuppressWarnings("unchecked")
    public Map<String, Object> getTasks(int snapshotId) {
        // 메타
        Object[] meta;
        try {
            meta = (Object[]) em.createNativeQuery(
                    "SELECT id, name, description, created_at, created_by, task_count " +
                    "FROM snapshots WHERE id = ?1")
                    .setParameter(1, snapshotId).getSingleResult();
        } catch (jakarta.persistence.NoResultException e) {
            return null;
        }

        // tasks
        List<Object[]> rows = em.createNativeQuery(
                "SELECT task_id, parent_id, sort_order, name, description, " +
                "  start_date, end_date, progress, status, priority, predecessors, " +
                "  milestone, is_divider, planned_start, planned_end, completed_at, actual_hours, " +
                "  task_created_at, task_updated_at " +
                "FROM task_snapshots WHERE snapshot_id = ?1 ORDER BY task_id")
                .setParameter(1, snapshotId).getResultList();

        // assignments — 한 번에 가져와 task_id 별로 그룹
        List<Object[]> aRows = em.createNativeQuery(
                "SELECT task_id, worker_id, hours FROM assignment_snapshots WHERE snapshot_id = ?1")
                .setParameter(1, snapshotId).getResultList();
        Map<Integer, List<Map<String, Object>>> byTask = new LinkedHashMap<>();
        for (Object[] a : aRows) {
            int tid = ((Number) a[0]).intValue();
            Map<String, Object> assn = new LinkedHashMap<>();
            assn.put("workerId", ((Number) a[1]).intValue());
            assn.put("hours", a[2]);
            byTask.computeIfAbsent(tid, k -> new ArrayList<>()).add(assn);
        }

        List<Map<String, Object>> items = new ArrayList<>();
        for (Object[] r : rows) {
            int tid = ((Number) r[0]).intValue();
            Map<String, Object> t = new LinkedHashMap<>();
            t.put("id", tid);
            t.put("parentId", r[1] == null ? null : ((Number) r[1]).intValue());
            t.put("sortOrder", r[2] == null ? 0 : ((Number) r[2]).intValue());
            t.put("name", r[3]);
            t.put("desc", r[4]);
            t.put("start", r[5] == null ? null : r[5].toString());
            t.put("end", r[6] == null ? null : r[6].toString());
            t.put("progress", r[7] == null ? 0 : ((Number) r[7]).intValue());
            t.put("status", r[8]);
            t.put("priority", r[9]);
            t.put("predecessors", r[10]);
            t.put("milestone", asBool(r[11]));
            t.put("isDivider", asBool(r[12]));
            t.put("plannedStart", r[13] == null ? null : r[13].toString());
            t.put("plannedEnd", r[14] == null ? null : r[14].toString());
            t.put("completedAt", r[15] == null ? null : r[15].toString());
            t.put("actualHours", r[16]);
            t.put("createdAt", r[17] == null ? null : r[17].toString());
            t.put("updatedAt", r[18] == null ? null : r[18].toString());
            t.put("assignments", byTask.getOrDefault(tid, List.of()));
            t.put("tags", List.of()); // 스냅샷에서는 태그 미보존 (간소화)
            items.add(t);
        }

        Map<String, Object> result = new LinkedHashMap<>();
        Map<String, Object> snap = new LinkedHashMap<>();
        snap.put("id", ((Number) meta[0]).intValue());
        snap.put("name", meta[1]);
        snap.put("description", meta[2]);
        snap.put("createdAt", meta[3] == null ? null : meta[3].toString());
        snap.put("createdBy", meta[4]);
        snap.put("taskCount", meta[5] == null ? 0 : ((Number) meta[5]).intValue());
        result.put("snapshot", snap);
        result.put("total", items.size());
        result.put("count", items.size());
        result.put("items", items);
        return result;
    }

    private static boolean asBool(Object v) {
        if (v == null) return false;
        if (v instanceof Boolean b) return b;
        if (v instanceof Number n) return n.intValue() != 0;
        return Boolean.parseBoolean(String.valueOf(v));
    }

    public boolean delete(int snapshotId) {
        int n = em.createNativeQuery("DELETE FROM snapshots WHERE id = ?1")
                .setParameter(1, snapshotId).executeUpdate();
        return n > 0;
    }
}
