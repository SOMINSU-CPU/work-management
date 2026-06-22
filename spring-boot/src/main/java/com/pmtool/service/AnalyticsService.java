package com.pmtool.service;

import com.pmtool.dto.AnalyticsDashboardDto;
import com.pmtool.dto.AnalyticsDashboardDto.DueBucket;
import com.pmtool.dto.AnalyticsDashboardDto.TaskMiniDto;
import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import jakarta.persistence.Query;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.stream.Collectors;

import java.util.*;

@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class AnalyticsService {

    @PersistenceContext
    private EntityManager em;

    /** 작업자별 부하/할당 집계 (v_worker_load 뷰 사용) */
    @SuppressWarnings("unchecked")
    public List<Map<String, Object>> workload() {
        List<Object[]> rows = em.createNativeQuery(
                "SELECT worker_id, worker_name, worker_role, daily_capacity, " +
                "       task_count, total_hours, completed_hours " +
                "  FROM v_worker_load"
        ).getResultList();
        List<Map<String, Object>> out = new ArrayList<>();
        for (Object[] r : rows) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("worker_id",       r[0]);
            m.put("worker_name",     r[1]);
            m.put("worker_role",     r[2]);
            m.put("daily_capacity",  r[3] == null ? 0.0 : ((Number) r[3]).doubleValue());
            m.put("task_count",      r[4] == null ? 0   : ((Number) r[4]).intValue());
            m.put("total_hours",     r[5] == null ? 0.0 : ((Number) r[5]).doubleValue());
            m.put("completed_hours", r[6] == null ? 0.0 : ((Number) r[6]).doubleValue());
            out.add(m);
        }
        return out;
    }

    /** 지연 작업 */
    @SuppressWarnings("unchecked")
    public List<Map<String, Object>> overdue() {
        List<Object[]> rows = em.createNativeQuery(
                "SELECT id, parent_id, name, start_date, end_date, progress, status, priority " +
                "  FROM v_overdue_tasks"
        ).getResultList();
        List<Map<String, Object>> out = new ArrayList<>();
        for (Object[] r : rows) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id",         r[0]);
            m.put("parent_id",  r[1]);
            m.put("name",       r[2]);
            m.put("start_date", r[3] == null ? null : r[3].toString());
            m.put("end_date",   r[4] == null ? null : r[4].toString());
            m.put("progress",   r[5]);
            m.put("status",     r[6]);
            m.put("priority",   r[7]);
            out.add(m);
        }
        return out;
    }

    /** 대시보드 집계 (마일스톤 제외) */
    public Map<String, Object> summary() {
        // ① leaf 및 전체 기본 통계 — 마일스톤(milestone=1) 은 통계에서 제외
        Object[] r = (Object[]) em.createNativeQuery("""
            SELECT
              COUNT(*)                                                                          AS total,
              SUM(CASE WHEN t.parent_id IS NULL THEN 1 ELSE 0 END)                              AS total_root,
              SUM(CASE WHEN t.parent_id IS NOT NULL AND p.pid IS NULL THEN 1 ELSE 0 END)        AS total_leaf,
              SUM(CASE WHEN status='completed' THEN 1 ELSE 0 END)                               AS completed,
              SUM(CASE WHEN status='completed' AND t.parent_id IS NOT NULL AND p.pid IS NULL THEN 1 ELSE 0 END) AS completed_leaf,
              SUM(CASE WHEN status='in-progress' THEN 1 ELSE 0 END)                             AS in_progress,
              SUM(CASE WHEN status='in-progress' AND t.parent_id IS NOT NULL AND p.pid IS NULL THEN 1 ELSE 0 END) AS in_progress_leaf,
              SUM(CASE WHEN end_date<CURDATE() AND status<>'completed' THEN 1 ELSE 0 END)       AS overdue,
              SUM(CASE WHEN end_date<CURDATE() AND status<>'completed' AND t.parent_id IS NOT NULL AND p.pid IS NULL THEN 1 ELSE 0 END) AS overdue_leaf
            FROM tasks t
            LEFT JOIN (SELECT DISTINCT parent_id AS pid FROM tasks WHERE parent_id IS NOT NULL AND milestone = 0 AND is_divider = 0) p ON t.id = p.pid
            WHERE t.milestone = 0 AND is_divider = 0
            """).getSingleResult();

        // ② root(프로젝트) 상태는 하위 leaf 평균 progress 기반으로 동적 계산 — 마일스톤 제외
        Object[] rr = (Object[]) em.createNativeQuery("""
            WITH RECURSIVE descendants AS (
              SELECT id AS leaf_id, id AS root_id FROM tasks WHERE parent_id IS NULL AND milestone = 0 AND is_divider = 0
              UNION ALL
              SELECT t.id, d.root_id FROM tasks t JOIN descendants d ON t.parent_id = d.leaf_id
                WHERE t.milestone = 0 AND is_divider = 0
            ),
            leaf_only AS (
              SELECT d.root_id, t.progress, t.status
              FROM descendants d
              JOIN tasks t ON d.leaf_id = t.id
              WHERE t.milestone = 0 AND is_divider = 0 AND NOT EXISTS (SELECT 1 FROM tasks c WHERE c.parent_id = t.id AND c.milestone = 0 AND is_divider = 0)
            ),
            root_calc AS (
              SELECT r.id, r.end_date,
                     COALESCE(ROUND(AVG(l.progress)), r.progress, 0) AS avg_prog,
                     MAX(CASE WHEN COALESCE(l.status, r.status) <> 'completed' THEN 1 ELSE 0 END) AS has_incomplete
              FROM tasks r
              LEFT JOIN leaf_only l ON r.id = l.root_id
              WHERE r.parent_id IS NULL AND r.milestone = 0 AND is_divider = 0
              GROUP BY r.id, r.end_date, r.progress, r.status
            )
            SELECT
              SUM(CASE WHEN avg_prog >= 100 THEN 1 ELSE 0 END) AS completed_root,
              SUM(CASE WHEN avg_prog > 0 AND avg_prog < 100 THEN 1 ELSE 0 END) AS in_progress_root,
              SUM(CASE WHEN has_incomplete = 1 AND end_date < CURDATE() THEN 1 ELSE 0 END) AS overdue_root,
              ROUND(AVG(avg_prog)) AS avg_progress_root
            FROM root_calc
            """).getSingleResult();

        Number workers = (Number) em.createNativeQuery("SELECT COUNT(DISTINCT worker_id) FROM task_assignments").getSingleResult();

        Map<String, Object> m = new LinkedHashMap<>();
        m.put("total",            r[0] == null ? 0 : ((Number) r[0]).intValue());
        m.put("total_root",       r[1] == null ? 0 : ((Number) r[1]).intValue());
        m.put("total_leaf",       r[2] == null ? 0 : ((Number) r[2]).intValue());
        m.put("completed",        r[3] == null ? 0 : ((Number) r[3]).intValue());
        m.put("completed_root",   rr[0] == null ? 0 : ((Number) rr[0]).intValue());
        m.put("completed_leaf",   r[4] == null ? 0 : ((Number) r[4]).intValue());
        m.put("in_progress",      r[5] == null ? 0 : ((Number) r[5]).intValue());
        m.put("in_progress_root", rr[1] == null ? 0 : ((Number) rr[1]).intValue());
        m.put("in_progress_leaf", r[6] == null ? 0 : ((Number) r[6]).intValue());
        m.put("overdue",          r[7] == null ? 0 : ((Number) r[7]).intValue());
        m.put("overdue_root",     rr[2] == null ? 0 : ((Number) rr[2]).intValue());
        m.put("overdue_leaf",     r[8] == null ? 0 : ((Number) r[8]).intValue());
        m.put("avg_progress",     rr[3] == null ? 0 : ((Number) rr[3]).intValue());
        m.put("workers",          workers.intValue());
        return m;
    }

    /**
     * Analytics 대시보드 집계 — 서버 사이드 (Option E).
     * 클라이언트가 12,900 작업 fetch 대신 작은 페이로드만 받음.
     *
     * @param workerIds 담당자 필터 (null 또는 empty 면 전체)
     * @param weekOffset 0 = 이번 주, -1 = 지난 주, +1 = 다음 주
     * @param monthOffset 0 = 이번 달, -1 = 지난 달, +1 = 다음 달
     * @param listLimit 마감/지연 리스트당 최대 row 수 (기본 30)
     */
    @Transactional(readOnly = true)
    public AnalyticsDashboardDto dashboard(List<Integer> workerIds, int weekOffset, int monthOffset, int listLimit) {
        boolean hasWorkerFilter = workerIds != null && !workerIds.isEmpty();
        String workerFilter = hasWorkerFilter
                ? " AND t.id IN (SELECT task_id FROM task_assignments WHERE worker_id IN (" +
                    workerIds.stream().map(String::valueOf).collect(Collectors.joining(",")) + "))"
                : "";

        // 1) 카운트 + 상태/우선순위 분포 (leaf 기준)
        @SuppressWarnings("unchecked")
        List<Object[]> statusRows = em.createNativeQuery("""
            SELECT status, COUNT(*) FROM tasks t
            LEFT JOIN (SELECT DISTINCT parent_id AS pid FROM tasks WHERE parent_id IS NOT NULL AND milestone=0 AND is_divider=0) p ON t.id = p.pid
            WHERE t.milestone=0 AND t.is_divider=0 AND t.parent_id IS NOT NULL AND p.pid IS NULL
            """ + workerFilter + " GROUP BY status").getResultList();
        Map<String, Integer> byStatus = new LinkedHashMap<>();
        for (Object[] r : statusRows) byStatus.put((String) r[0], ((Number) r[1]).intValue());

        @SuppressWarnings("unchecked")
        List<Object[]> prioRows = em.createNativeQuery("""
            SELECT priority, COUNT(*) FROM tasks t
            LEFT JOIN (SELECT DISTINCT parent_id AS pid FROM tasks WHERE parent_id IS NOT NULL AND milestone=0 AND is_divider=0) p ON t.id = p.pid
            WHERE t.milestone=0 AND t.is_divider=0 AND t.parent_id IS NOT NULL AND p.pid IS NULL
            """ + workerFilter + " GROUP BY priority").getResultList();
        Map<String, Integer> byPriority = new LinkedHashMap<>();
        for (Object[] r : prioRows) byPriority.put((String) r[0], ((Number) r[1]).intValue());

        Object[] tot = (Object[]) em.createNativeQuery("""
            SELECT COUNT(*) AS total,
                   SUM(CASE WHEN t.parent_id IS NULL THEN 1 ELSE 0 END) AS total_root,
                   SUM(CASE WHEN t.parent_id IS NOT NULL AND p.pid IS NULL THEN 1 ELSE 0 END) AS total_leaf,
                   ROUND(AVG(CASE WHEN t.parent_id IS NOT NULL AND p.pid IS NULL THEN t.progress END)) AS avg_prog
            FROM tasks t
            LEFT JOIN (SELECT DISTINCT parent_id AS pid FROM tasks WHERE parent_id IS NOT NULL AND milestone=0 AND is_divider=0) p ON t.id = p.pid
            WHERE t.milestone=0 AND t.is_divider=0
            """ + workerFilter).getSingleResult();

        int total = tot[0] == null ? 0 : ((Number) tot[0]).intValue();
        int totalRoot = tot[1] == null ? 0 : ((Number) tot[1]).intValue();
        int totalLeaf = tot[2] == null ? 0 : ((Number) tot[2]).intValue();
        int overallProgress = tot[3] == null ? 0 : ((Number) tot[3]).intValue();

        // 2) 지연 (leaf 기준, status != completed, end < today)
        Object[] ov = (Object[]) em.createNativeQuery("""
            SELECT COUNT(*) AS ov_total,
                   SUM(CASE WHEN t.parent_id IS NULL THEN 1 ELSE 0 END) AS ov_root,
                   SUM(CASE WHEN t.parent_id IS NOT NULL AND p.pid IS NULL THEN 1 ELSE 0 END) AS ov_leaf
            FROM tasks t
            LEFT JOIN (SELECT DISTINCT parent_id AS pid FROM tasks WHERE parent_id IS NOT NULL AND milestone=0 AND is_divider=0) p ON t.id = p.pid
            WHERE t.milestone=0 AND t.is_divider=0 AND t.status<>'completed' AND t.end_date<CURDATE()
            """ + workerFilter).getSingleResult();
        int overdueCount = ov[0] == null ? 0 : ((Number) ov[0]).intValue();
        int overdueRoot = ov[1] == null ? 0 : ((Number) ov[1]).intValue();
        int overdueLeaf = ov[2] == null ? 0 : ((Number) ov[2]).intValue();

        // 3) 날짜 범위 계산
        LocalDate today = LocalDate.now();
        int dow = today.getDayOfWeek().getValue() % 7; // Sun=0, Mon=1..Sat=6
        // KPI 는 항상 "이번" 기준 (offset 무관) — 상단 대시보드 일관성
        LocalDate wkStartKpi = today.minusDays(dow);
        LocalDate wkEndKpi = wkStartKpi.plusDays(6);
        LocalDate mStartKpi = today.withDayOfMonth(1);
        LocalDate mEndKpi = mStartKpi.plusMonths(1).minusDays(1);
        // LIST 는 offset 적용
        LocalDate wkStart = wkStartKpi.plusWeeks(weekOffset);
        LocalDate wkEnd = wkStart.plusDays(6);
        LocalDate mStart = mStartKpi.plusMonths(monthOffset);
        LocalDate mEnd = mStart.plusMonths(1).minusDays(1);

        // KPI: 종료일 in 이번 범위 (offset 무관, 항상 "이번")
        DueBucket dueWeekKpi = countDueEndInRange(workerFilter, wkStartKpi, wkEndKpi, listLimit);
        DueBucket dueMonthKpi = countDueEndInRange(workerFilter, mStartKpi, mEndKpi, listLimit);

        // 리스트: overlap (start ≤ rangeEnd AND end ≥ rangeStart) — offset 적용
        DueBucket dueThisWeek = listDueOverlap(workerFilter, wkStart, wkEnd, listLimit);
        DueBucket dueThisMonth = listDueOverlap(workerFilter, mStart, mEnd, listLimit);

        // 지연 list (top N, end 오름차순)
        List<TaskMiniDto> overdueList = listTopN(
            "AND t.status<>'completed' AND t.end_date<CURDATE() " + workerFilter,
            "t.end_date ASC", listLimit);

        DateTimeFormatter ymd = DateTimeFormatter.ISO_LOCAL_DATE;
        return new AnalyticsDashboardDto(
            total, totalRoot, totalLeaf,
            byStatus, byPriority, overallProgress,
            overdueCount, overdueRoot, overdueLeaf, overdueList,
            dueWeekKpi, dueMonthKpi, dueThisWeek, dueThisMonth,
            wkStart.format(ymd), wkEnd.format(ymd),
            mStart.format(ymd), mEnd.format(ymd)
        );
    }

    private DueBucket countDueEndInRange(String workerFilter, LocalDate from, LocalDate to, int limit) {
        Object[] r = (Object[]) em.createNativeQuery("""
            SELECT COUNT(*) AS cnt,
                   SUM(CASE WHEN status='completed' THEN 1 ELSE 0 END) AS done,
                   SUM(CASE WHEN t.parent_id IS NULL THEN 1 ELSE 0 END) AS root
            FROM tasks t
            LEFT JOIN (SELECT DISTINCT parent_id AS pid FROM tasks WHERE parent_id IS NOT NULL AND milestone=0 AND is_divider=0) p ON t.id = p.pid
            WHERE t.milestone=0 AND t.is_divider=0 AND t.parent_id IS NOT NULL AND p.pid IS NULL
              AND t.end_date BETWEEN ? AND ?
            """ + workerFilter).setParameter(1, from).setParameter(2, to).getSingleResult();
        // 리스트: 종료일 in 범위, 정렬 end asc
        List<TaskMiniDto> list = listTopN(
            "AND t.end_date BETWEEN '" + from + "' AND '" + to + "' " + workerFilter,
            "t.end_date ASC", limit);
        return new DueBucket(
            ((Number) r[0]).intValue(),
            r[1] == null ? 0 : ((Number) r[1]).intValue(),
            r[2] == null ? 0 : ((Number) r[2]).intValue(),
            list
        );
    }

    private DueBucket listDueOverlap(String workerFilter, LocalDate from, LocalDate to, int limit) {
        // overlap: t.start <= to AND t.end >= from (leaf 만)
        Object[] r = (Object[]) em.createNativeQuery("""
            SELECT COUNT(*), SUM(CASE WHEN status='completed' THEN 1 ELSE 0 END),
                   SUM(CASE WHEN t.parent_id IS NULL THEN 1 ELSE 0 END)
            FROM tasks t
            LEFT JOIN (SELECT DISTINCT parent_id AS pid FROM tasks WHERE parent_id IS NOT NULL AND milestone=0 AND is_divider=0) p ON t.id = p.pid
            WHERE t.milestone=0 AND t.is_divider=0 AND t.parent_id IS NOT NULL AND p.pid IS NULL
              AND t.start_date <= ? AND t.end_date >= ?
            """ + workerFilter).setParameter(1, to).setParameter(2, from).getSingleResult();
        List<TaskMiniDto> list = listTopN(
            "AND t.start_date <= '" + to + "' AND t.end_date >= '" + from + "' " + workerFilter,
            "t.end_date ASC", limit);
        return new DueBucket(
            ((Number) r[0]).intValue(),
            r[1] == null ? 0 : ((Number) r[1]).intValue(),
            r[2] == null ? 0 : ((Number) r[2]).intValue(),
            list
        );
    }

    /** WHERE 추가 조건 + ORDER BY 로 top N leaf 작업 조회. 최상위 root id/name 도 함께. */
    private List<TaskMiniDto> listTopN(String whereExtra, String orderBy, int limit) {
        String sql = """
            WITH RECURSIVE root_of AS (
              SELECT id, id AS root_id, name AS root_name FROM tasks WHERE parent_id IS NULL
              UNION ALL
              SELECT c.id, r.root_id, r.root_name FROM tasks c JOIN root_of r ON c.parent_id = r.id
            )
            SELECT t.id, ro.root_id, ro.root_name, t.name,
                   t.start_date, t.end_date, t.progress, t.status
            FROM tasks t
            LEFT JOIN (SELECT DISTINCT parent_id AS pid FROM tasks WHERE parent_id IS NOT NULL AND milestone=0 AND is_divider=0) p ON t.id = p.pid
            LEFT JOIN root_of ro ON ro.id = t.id
            WHERE t.milestone=0 AND t.is_divider=0 AND t.parent_id IS NOT NULL AND p.pid IS NULL
            """ + whereExtra + " ORDER BY " + orderBy + " LIMIT " + limit;
        @SuppressWarnings("unchecked")
        List<Object[]> rows = em.createNativeQuery(sql).getResultList();
        List<TaskMiniDto> out = new ArrayList<>(rows.size());
        for (Object[] r : rows) {
            out.add(new TaskMiniDto(
                ((Number) r[0]).intValue(),
                r[1] == null ? 0 : ((Number) r[1]).intValue(),
                r[2] == null ? "" : (String) r[2],
                (String) r[3],
                r[4] == null ? null : r[4].toString(),
                r[5] == null ? null : r[5].toString(),
                r[6] == null ? 0 : ((Number) r[6]).intValue(),
                (String) r[7]
            ));
        }
        return out;
    }
}
