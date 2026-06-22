package com.pmtool.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import jakarta.persistence.Query;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.util.*;

/**
 * [v0.9.8_46] 휴지통(Soft delete) 서비스 — 삭제 작업 스냅샷 보관/복구/정리.
 *
 * 설계: tasks 테이블에 deleted_at 을 추가하지 않고, 삭제 직전 하위트리(작업+담당자+태그)를
 *       deleted_tasks.payload(JSON) 로 스냅샷 저장한 뒤 기존대로 hard delete.
 *       → 목록/통계/스냅샷/첨부 등 기존 tasks 쿼리를 일절 건드리지 않아 회귀 위험 최소화.
 *
 * 보관 기간: 30일. list() 호출 시 만료분 자동 purge.
 */
@Service
@RequiredArgsConstructor
@Transactional
public class TrashService {

    /** 보관 기간(일) */
    public static final int RETENTION_DAYS = 30;

    private final TaskService taskService;
    /** ObjectMapper 빈이 컨텍스트에 없으므로 자체 인스턴스 사용 (스냅샷 JSON 직렬화 전용) */
    private final ObjectMapper json = new ObjectMapper();

    @PersistenceContext
    private EntityManager em;

    /** tasks 스냅샷/복구 대상 컬럼 (순서 고정) */
    private static final String[] TASK_COLS = {
        "id", "parent_id", "sort_order", "name", "description",
        "start_date", "end_date", "progress", "status", "priority",
        "predecessors", "milestone", "is_divider", "name_color",
        "created_at", "updated_at", "planned_start", "planned_end",
        "completed_at", "actual_hours"
    };

    /* ======================== 캡처 + 삭제 (원자적) ======================== */
    /**
     * 작업(하위트리 포함)을 스냅샷 후 삭제. TaskController.delete 에서 호출.
     * 하나의 트랜잭션에서 스냅샷 저장 → hard delete 수행.
     */
    public void captureAndDelete(Integer rootId, String by, Integer byId) {
        if (rootId == null) return;
        capture(rootId, by, byId);
        taskService.delete(rootId, by, byId);
    }

    /** 삭제 직전 하위트리를 deleted_tasks 에 JSON 스냅샷으로 적재 */
    private void capture(Integer rootId, String by, Integer byId) {
        String colList = String.join(",", TASK_COLS);
        // 하위트리 전체 (루트 + 후손) — depth 순(루트 먼저)으로 정렬해 복구 시 부모 먼저 삽입되도록
        @SuppressWarnings("unchecked")
        List<Object[]> rows = em.createNativeQuery(
                "WITH RECURSIVE sub AS (" +
                "  SELECT " + colList + ", 0 AS _d FROM tasks WHERE id = ?1 " +
                "  UNION ALL " +
                "  SELECT " + prefixed("t", TASK_COLS) + ", s._d + 1 FROM tasks t JOIN sub s ON t.parent_id = s.id" +
                ") SELECT " + colList + ", _d FROM sub ORDER BY _d, id")
                .setParameter(1, rootId)
                .getResultList();
        if (rows.isEmpty()) return;

        List<Map<String, Object>> taskMaps = new ArrayList<>();
        List<Integer> ids = new ArrayList<>();
        Map<String, Object> rootRow = null;
        for (Object[] r : rows) {
            Map<String, Object> m = new LinkedHashMap<>();
            for (int i = 0; i < TASK_COLS.length; i++) {
                m.put(TASK_COLS[i], normalize(TASK_COLS[i], r[i]));
            }
            taskMaps.add(m);
            Integer tid = ((Number) r[0]).intValue();
            ids.add(tid);
            if (tid.equals(rootId)) rootRow = m;
        }

        // 담당자/태그 스냅샷
        String inList = String.join(",", Collections.nCopies(ids.size(), "?"));
        List<Map<String, Object>> asgnMaps = new ArrayList<>();
        @SuppressWarnings("unchecked")
        List<Object[]> asgn = bindAll(em.createNativeQuery(
                "SELECT task_id, worker_id, hours_per_day FROM task_assignments WHERE task_id IN (" + inList + ")"), ids)
                .getResultList();
        for (Object[] a : asgn) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("task_id", ((Number) a[0]).intValue());
            m.put("worker_id", ((Number) a[1]).intValue());
            m.put("hours_per_day", a[2] == null ? null : a[2].toString());
            asgnMaps.add(m);
        }
        List<Map<String, Object>> tagMaps = new ArrayList<>();
        @SuppressWarnings("unchecked")
        List<Object[]> tags = bindAll(em.createNativeQuery(
                "SELECT task_id, name FROM task_tags WHERE task_id IN (" + inList + ")"), ids)
                .getResultList();
        for (Object[] tg : tags) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("task_id", ((Number) tg[0]).intValue());
            m.put("name", tg[1] == null ? null : tg[1].toString());
            tagMaps.add(m);
        }

        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("tasks", taskMaps);
        payload.put("assignments", asgnMaps);
        payload.put("tags", tagMaps);

        String payloadJson;
        try {
            payloadJson = json.writeValueAsString(payload);
        } catch (Exception e) {
            throw new RuntimeException("휴지통 스냅샷 직렬화 실패: " + e.getMessage(), e);
        }

        String name = rootRow == null ? "" : String.valueOf(rootRow.get("name"));
        Object parentIdObj = rootRow == null ? null : rootRow.get("parent_id");
        Integer parentId = parentIdObj == null ? null : ((Number) parentIdObj).intValue();
        String rootName = computeRootName(rootId);

        em.createNativeQuery(
                "INSERT INTO deleted_tasks (original_id, parent_id, name, root_name, task_count, payload, deleted_by, deleted_by_id) " +
                "VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)")
                .setParameter(1, rootId)
                .setParameter(2, parentId)
                .setParameter(3, name)
                .setParameter(4, rootName)
                .setParameter(5, taskMaps.size())
                .setParameter(6, payloadJson)
                .setParameter(7, by)
                .setParameter(8, byId)
                .executeUpdate();
    }

    /** 삭제 대상의 최상위 프로젝트명 (부모를 끝까지 거슬러 올라가 name 반환) */
    private String computeRootName(Integer id) {
        Integer cur = id;
        String name = null;
        for (int depth = 0; depth < 30 && cur != null; depth++) {
            @SuppressWarnings("unchecked")
            List<Object[]> r = em.createNativeQuery("SELECT name, parent_id FROM tasks WHERE id = ?1")
                    .setParameter(1, cur).getResultList();
            if (r.isEmpty()) break;
            name = r.get(0)[0] == null ? name : String.valueOf(r.get(0)[0]);
            Object p = r.get(0)[1];
            cur = p == null ? null : ((Number) p).intValue();
        }
        return name;
    }

    /* ======================== 목록 ======================== */
    @Transactional
    public List<Map<String, Object>> list() {
        purgeExpired();
        @SuppressWarnings("unchecked")
        List<Object[]> rows = em.createNativeQuery(
                "SELECT id, original_id, name, root_name, task_count, deleted_by, deleted_at, " +
                "  GREATEST(0, " + RETENTION_DAYS + " - TIMESTAMPDIFF(DAY, deleted_at, NOW())) AS days_left " +
                "FROM deleted_tasks ORDER BY deleted_at DESC")
                .getResultList();
        List<Map<String, Object>> out = new ArrayList<>();
        for (Object[] r : rows) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", ((Number) r[0]).longValue());
            m.put("originalId", r[1] == null ? null : ((Number) r[1]).intValue());
            m.put("name", r[2]);
            m.put("rootName", r[3]);
            m.put("taskCount", r[4] == null ? 1 : ((Number) r[4]).intValue());
            m.put("deletedBy", r[5]);
            m.put("deletedAt", r[6] == null ? null : r[6].toString());
            m.put("daysLeft", r[7] == null ? 0 : ((Number) r[7]).intValue());
            out.add(m);
        }
        return out;
    }

    /* ======================== 복구 ======================== */
    /**
     * 휴지통 항목 복구 — payload 의 tasks/assignments/tags 를 원래 id 로 재삽입.
     * @return 복구된 작업 수. 항목이 없으면 -1.
     */
    public int restore(Long trashId) {
        @SuppressWarnings("unchecked")
        List<Object[]> rows = em.createNativeQuery(
                "SELECT original_id, parent_id, payload FROM deleted_tasks WHERE id = ?1")
                .setParameter(1, trashId).getResultList();
        if (rows.isEmpty()) return -1;
        Integer originalId = ((Number) rows.get(0)[0]).intValue();
        Object parentIdObj = rows.get(0)[1];
        Integer rootParentId = parentIdObj == null ? null : ((Number) parentIdObj).intValue();
        String payloadJson = String.valueOf(rows.get(0)[2]);

        Map<String, Object> payload;
        try {
            @SuppressWarnings("unchecked")
            Map<String, Object> p = json.readValue(payloadJson, Map.class);
            payload = p;
        } catch (Exception e) {
            throw new RuntimeException("휴지통 payload 파싱 실패: " + e.getMessage(), e);
        }

        @SuppressWarnings("unchecked")
        List<Map<String, Object>> taskMaps = (List<Map<String, Object>>) payload.getOrDefault("tasks", List.of());
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> asgnMaps = (List<Map<String, Object>>) payload.getOrDefault("assignments", List.of());
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> tagMaps = (List<Map<String, Object>>) payload.getOrDefault("tags", List.of());

        // 루트의 원래 부모가 더 이상 없으면 최상위(root)로 복구
        boolean rootParentExists = rootParentId != null && existsTask(rootParentId);

        String colList = String.join(",", TASK_COLS);
        String placeholders = buildPlaceholders(TASK_COLS.length);
        for (Map<String, Object> t : taskMaps) {
            Integer tid = toInt(t.get("id"));
            // 이미 같은 id 가 존재하면(이론상 드묾) 건너뜀 — 중복 삽입 방지
            if (tid != null && existsTask(tid)) continue;
            Integer parentId = toInt(t.get("parent_id"));
            if (tid != null && tid.equals(originalId) && !rootParentExists) {
                parentId = null; // 부모가 사라졌으면 root 로 복구
            }
            Query q = em.createNativeQuery("INSERT INTO tasks (" + colList + ") VALUES (" + placeholders + ")");
            // 바인딩 (TASK_COLS 순서)
            q.setParameter(1, tid);
            q.setParameter(2, parentId);
            q.setParameter(3, toInt(t.get("sort_order")));
            q.setParameter(4, str(t.get("name")));
            q.setParameter(5, str(t.get("description")));
            q.setParameter(6, str(t.get("start_date")));
            q.setParameter(7, str(t.get("end_date")));
            q.setParameter(8, toInt(t.get("progress")));
            q.setParameter(9, str(t.get("status")));
            q.setParameter(10, str(t.get("priority")));
            q.setParameter(11, str(t.get("predecessors")));
            q.setParameter(12, toInt(t.get("milestone")));
            q.setParameter(13, toInt(t.get("is_divider")));
            q.setParameter(14, str(t.get("name_color")));
            q.setParameter(15, str(t.get("created_at")));
            q.setParameter(16, str(t.get("updated_at")));
            q.setParameter(17, str(t.get("planned_start")));
            q.setParameter(18, str(t.get("planned_end")));
            q.setParameter(19, str(t.get("completed_at")));
            q.setParameter(20, t.get("actual_hours") == null ? BigDecimal.ZERO : new BigDecimal(str(t.get("actual_hours"))));
            q.executeUpdate();
        }

        // 담당자 복구 — 해당 worker 가 아직 존재할 때만 (FK 위반 방지)
        for (Map<String, Object> a : asgnMaps) {
            Integer taskId = toInt(a.get("task_id"));
            Integer workerId = toInt(a.get("worker_id"));
            if (taskId == null || workerId == null) continue;
            if (!existsWorker(workerId)) continue;
            em.createNativeQuery(
                    "INSERT INTO task_assignments (task_id, worker_id, hours_per_day) VALUES (?1, ?2, ?3)")
                    .setParameter(1, taskId)
                    .setParameter(2, workerId)
                    .setParameter(3, a.get("hours_per_day") == null ? null : new BigDecimal(str(a.get("hours_per_day"))))
                    .executeUpdate();
        }

        // 태그 복구
        for (Map<String, Object> tg : tagMaps) {
            Integer taskId = toInt(tg.get("task_id"));
            if (taskId == null) continue;
            em.createNativeQuery("INSERT INTO task_tags (task_id, name) VALUES (?1, ?2)")
                    .setParameter(1, taskId)
                    .setParameter(2, str(tg.get("name")))
                    .executeUpdate();
        }

        // 부모 일정/진행률 재계산 (복구된 루트 기준 위로)
        taskService.recalcParentsAfterRestore(originalId);

        // 휴지통 항목 제거
        em.createNativeQuery("DELETE FROM deleted_tasks WHERE id = ?1")
                .setParameter(1, trashId).executeUpdate();
        return taskMaps.size();
    }

    /* ======================== 영구 삭제 / 정리 ======================== */
    public boolean permanentDelete(Long trashId) {
        int n = em.createNativeQuery("DELETE FROM deleted_tasks WHERE id = ?1")
                .setParameter(1, trashId).executeUpdate();
        return n > 0;
    }

    /** 30일 초과 보관분 자동 정리 */
    public int purgeExpired() {
        return em.createNativeQuery(
                "DELETE FROM deleted_tasks WHERE deleted_at < (NOW() - INTERVAL " + RETENTION_DAYS + " DAY)")
                .executeUpdate();
    }

    /* ======================== 헬퍼 ======================== */
    private boolean existsTask(Integer id) {
        if (id == null) return false;
        return !em.createNativeQuery("SELECT 1 FROM tasks WHERE id = ?1")
                .setParameter(1, id).getResultList().isEmpty();
    }
    private boolean existsWorker(Integer id) {
        if (id == null) return false;
        return !em.createNativeQuery("SELECT 1 FROM workers WHERE id = ?1")
                .setParameter(1, id).getResultList().isEmpty();
    }

    private static String prefixed(String alias, String[] cols) {
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < cols.length; i++) {
            if (i > 0) sb.append(",");
            sb.append(alias).append(".").append(cols[i]);
        }
        return sb.toString();
    }
    private static String buildPlaceholders(int n) {
        StringBuilder sb = new StringBuilder();
        for (int i = 1; i <= n; i++) {
            if (i > 1) sb.append(",");
            sb.append("?").append(i);
        }
        return sb.toString();
    }
    private Query bindAll(Query q, List<Integer> ids) {
        for (int i = 0; i < ids.size(); i++) q.setParameter(i + 1, ids.get(i));
        return q;
    }

    /** native 결과값을 JSON 친화 형태로 정규화 (날짜/시각 → 문자열, tinyint → 0/1) */
    private Object normalize(String col, Object v) {
        if (v == null) return null;
        if ("milestone".equals(col) || "is_divider".equals(col)) {
            if (v instanceof Boolean b) return b ? 1 : 0;
            if (v instanceof Number n) return n.intValue();
        }
        if (v instanceof java.sql.Date d) return d.toString();           // yyyy-MM-dd
        if (v instanceof java.sql.Timestamp ts) return ts.toString();     // yyyy-MM-dd HH:mm:ss[.f]
        if (v instanceof java.time.LocalDate ld) return ld.toString();
        if (v instanceof java.time.LocalDateTime ldt) return ldt.toString().replace('T', ' '); // yyyy-MM-dd HH:mm:ss
        if (v instanceof java.time.OffsetDateTime odt) return odt.toLocalDateTime().toString().replace('T', ' ');
        if (v instanceof java.time.Instant it) return it.toString();
        if (v instanceof BigDecimal bd) return bd.toPlainString();
        return v;
    }

    private Integer toInt(Object v) {
        if (v == null) return null;
        if (v instanceof Number n) return n.intValue();
        String s = String.valueOf(v).trim();
        if (s.isEmpty()) return null;
        try { return Integer.parseInt(s); } catch (Exception e) { return (int) Double.parseDouble(s); }
    }
    private String str(Object v) {
        if (v == null) return null;
        String s = String.valueOf(v);
        return s;
    }
}
