package com.pmtool.service;

import com.pmtool.domain.Task;
import com.pmtool.domain.TaskAssignment;
import com.pmtool.domain.TaskChangeLog;
import com.pmtool.domain.TaskProgressHistory;
import com.pmtool.domain.TaskTag;
import com.pmtool.dto.AssignmentDto;
import com.pmtool.dto.TaskDto;
import com.pmtool.dto.TaskListResponse;
import com.pmtool.dto.TaskRequest;
import com.pmtool.repository.TaskAssignmentRepository;
import com.pmtool.repository.TaskChangeLogRepository;
import com.pmtool.repository.TaskProgressHistoryRepository;
import com.pmtool.repository.TaskRepository;
import com.pmtool.repository.TaskTagRepository;
import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import jakarta.persistence.Query;
import jakarta.persistence.criteria.Predicate;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.util.*;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
@Transactional
public class TaskService {

    private final TaskRepository taskRepo;
    private final TaskAssignmentRepository assignRepo;
    private final TaskTagRepository tagRepo;
    private final TaskProgressHistoryRepository historyRepo;
    private final TaskChangeLogRepository changeLogRepo;

    @PersistenceContext
    private EntityManager em;

    /** 단일 작업 풀데이터 조회 — 모달 편집 등에서 desc 포함 전체 필요 시 */
    @Transactional(readOnly = true)
    public TaskDto findById(Integer id) {
        Task t = taskRepo.findById(id).orElse(null);
        if (t == null) return null;
        List<TaskAssignment> assignments = assignRepo.findByTaskIds(List.of(id));
        List<TaskTag> tags = tagRepo.findByTaskIds(List.of(id));
        return TaskDto.from(t, assignments, tags);
    }

    /* ======================== 목록 (확장 필터) ======================== */
    @Transactional(readOnly = true)
    public TaskListResponse list(TaskFilter f) {
        if (Boolean.TRUE.equals(f.rootsOnly())) {
            return listRootsOnly(f);
        }
        return listMain(f);
    }

    /** 최상위 프로젝트만 반환 (숨김 관리 패널용) — 날짜 필터 적용 */
    private TaskListResponse listRootsOnly(TaskFilter f) {
        List<Object> params = new ArrayList<>();
        StringBuilder where = new StringBuilder(" WHERE t.parent_id IS NULL");

        // 메인 리스트와 동일한 날짜 필터 적용 (성능 향상)
        if (f.startFrom() != null) {
            if (Boolean.TRUE.equals(f.includeIncomplete())) {
                // 의도: 진행중/시작전 = 기간 무관 노출, 완료/보류 = 작업 기간이 조회 기간과 겹치면 노출
                // 겹침 판정: end_date >= startFrom  (작업 종료일이 조회 시작점 이후)
                where.append(" AND (t.end_date >= ? OR t.status NOT IN ('completed','on-hold'))");
            } else {
                where.append(" AND t.start_date >= ?");
            }
            params.add(f.startFrom());
        }
        if (f.startTo() != null) {
            where.append(" AND t.start_date <= ?");
            params.add(f.startTo());
        }

        String sql = "SELECT t.* FROM tasks t" + where + " ORDER BY t.sort_order, t.id";
        var q = em.createNativeQuery(sql, Task.class);
        for (int i = 0; i < params.size(); i++) q.setParameter(i + 1, params.get(i));

        @SuppressWarnings("unchecked")
        List<Task> rows = q.getResultList();
        List<Integer> ids = rows.stream().map(Task::getId).toList();
        List<TaskAssignment> assignments = rows.isEmpty() ? List.of() :
                assignRepo.findByTaskIds(ids);
        List<TaskTag> tags = rows.isEmpty() ? List.of() :
                tagRepo.findByTaskIds(ids);
        boolean slim = Boolean.TRUE.equals(f.slim());
        List<TaskDto> items = rows.stream().map(t -> TaskDto.from(t, assignments, tags, slim)).toList();
        return new TaskListResponse((long) items.size(), items.size(), items);
    }

    /**
     * 메인 목록 조회:
     * - exclude_roots: CTE로 숨김 프로젝트 + 하위 전체 제외
     * - includeIncomplete + startFrom: (start_date >= ? OR status <> 'completed')
     * - 기타 사용자 필터 적용
     */
    private TaskListResponse listMain(TaskFilter f) {
        List<Object> params = new ArrayList<>();
        StringBuilder prefix = new StringBuilder();
        boolean hasExclude = f.excludeRoots() != null && !f.excludeRoots().isEmpty();

        // 숨김 프로젝트 + 하위 제외 CTE
        if (hasExclude) {
            prefix.append("WITH RECURSIVE excluded_tree AS (")
                  .append("SELECT id FROM tasks WHERE id IN (")
                  .append(String.join(",", Collections.nCopies(f.excludeRoots().size(), "?")))
                  .append(")")
                  .append(" UNION ALL SELECT c.id FROM tasks c JOIN excluded_tree e ON c.parent_id = e.id")
                  .append(") ");
            params.addAll(f.excludeRoots());
        }

        StringBuilder where = new StringBuilder(" WHERE 1=1 ");
        if (hasExclude) {
            where.append(" AND t.id NOT IN (SELECT id FROM excluded_tree) ");
        }
        appendUserFilters(where, params, f);

        // 기본 2000 / 요청값 있으면 해당 값 / 상한 50000 (OOM 방지용 안전 밸브)
        int limit = Math.min(f.limit() == null ? 2000 : f.limit(), 50_000);
        int offset = f.offset() == null ? 0 : f.offset();

        String countSql = prefix + "SELECT COUNT(*) FROM tasks t" + where;
        String sql = prefix + "SELECT t.* FROM tasks t" + where + " ORDER BY t.sort_order, t.id LIMIT ? OFFSET ?";

        Query qCount = em.createNativeQuery(countSql);
        for (int i = 0; i < params.size(); i++) qCount.setParameter(i + 1, params.get(i));
        Number total = (Number) qCount.getSingleResult();

        Query q = em.createNativeQuery(sql, Task.class);
        for (int i = 0; i < params.size(); i++) q.setParameter(i + 1, params.get(i));
        q.setParameter(params.size() + 1, limit);
        q.setParameter(params.size() + 2, offset);
        @SuppressWarnings("unchecked")
        List<Task> rows = q.getResultList();

        if (Boolean.TRUE.equals(f.includeAncestors()) && !rows.isEmpty()) {
            includeAncestors(rows);
        }
        if (Boolean.TRUE.equals(f.includeDescendants()) && !rows.isEmpty()) {
            includeDescendants(rows);
        }

        List<Integer> ids = rows.stream().map(Task::getId).toList();
        List<TaskAssignment> assignments = rows.isEmpty() ? List.of() :
                assignRepo.findByTaskIds(ids);
        List<TaskTag> tags = rows.isEmpty() ? List.of() :
                tagRepo.findByTaskIds(ids);
        boolean slim = Boolean.TRUE.equals(f.slim());
        List<TaskDto> items = rows.stream().map(t -> TaskDto.from(t, assignments, tags, slim)).toList();
        return new TaskListResponse(total.longValue(), items.size(), items);
    }

    /** 공통: 사용자 필터(search, status, priority 등) 빌드 */
    private void appendUserFilters(StringBuilder where, List<Object> params, TaskFilter f) {
        if (f.statuses() != null && !f.statuses().isEmpty()) {
            where.append(" AND t.status IN (")
                 .append(String.join(",", Collections.nCopies(f.statuses().size(), "?")))
                 .append(")");
            params.addAll(f.statuses());
        }
        if (f.priorities() != null && !f.priorities().isEmpty()) {
            where.append(" AND t.priority IN (")
                 .append(String.join(",", Collections.nCopies(f.priorities().size(), "?")))
                 .append(")");
            params.addAll(f.priorities());
        }
        if (f.search() != null && !f.search().isBlank()) {
            where.append(" AND (t.name LIKE ? OR t.description LIKE ?) ");
            String like = "%" + f.search().trim() + "%";
            params.add(like); params.add(like);
        }
        if (f.assignees() != null && !f.assignees().isEmpty()) {
            where.append(" AND t.id IN (SELECT task_id FROM task_assignments WHERE worker_id IN (")
                 .append(String.join(",", Collections.nCopies(f.assignees().size(), "?")))
                 .append("))");
            params.addAll(f.assignees());
        }
        if (f.startFrom() != null) {
            if (Boolean.TRUE.equals(f.includeIncomplete())) {
                // 의도: 진행중/시작전 = 기간 무관 노출, 완료/보류 = 작업 기간이 조회 기간과 겹치면 노출
                // 겹침 = end_date >= startFrom (조회 시작점 이후에 작업이 아직 진행 중이었음)
                where.append(" AND (t.end_date >= ? OR t.status NOT IN ('completed','on-hold'))");
            } else {
                where.append(" AND t.start_date >= ?");
            }
            params.add(f.startFrom());
        }
        if (f.startTo()   != null) { where.append(" AND t.start_date <= ?"); params.add(f.startTo()); }
        if (f.endFrom()   != null) { where.append(" AND t.end_date   >= ?"); params.add(f.endFrom()); }
        if (f.endTo()     != null) { where.append(" AND t.end_date   <= ?"); params.add(f.endTo()); }
        if (Boolean.TRUE.equals(f.hideCompleted())) where.append(" AND t.status <> 'completed'");
        if (Boolean.TRUE.equals(f.overdue()))       where.append(" AND t.end_date < CURDATE() AND t.status <> 'completed' AND t.milestone = 0 AND t.is_divider = 0");
        if (Boolean.TRUE.equals(f.milestone()))     where.append(" AND t.milestone = 1");
        if (f.parentId() != null) { where.append(" AND t.parent_id = ?"); params.add(f.parentId()); }
    }

    /**
     * 공통: include_descendants 처리 — 필터에 통과한 각 작업의 모든 하위를 재귀적으로 포함.
     * 필터(예: 완료+기간 밖)로 사라진 자식이 부모가 보이는데 감춰지는 일관성 문제 해결.
     */
    private void includeDescendants(List<Task> rows) {
        Set<Integer> have = rows.stream().map(Task::getId).collect(Collectors.toSet());
        if (have.isEmpty()) return;
        // 재귀 CTE 로 후손 일괄 조회
        String placeholders = String.join(",", Collections.nCopies(have.size(), "?"));
        String sql =
            "WITH RECURSIVE sub AS (" +
            "  SELECT * FROM tasks WHERE parent_id IN (" + placeholders + ")" +
            "  UNION ALL" +
            "  SELECT c.* FROM tasks c JOIN sub s ON c.parent_id = s.id" +
            ") SELECT * FROM sub";
        var q = em.createNativeQuery(sql, Task.class);
        int i = 1;
        for (Integer id : have) q.setParameter(i++, id);
        @SuppressWarnings("unchecked")
        List<Task> descs = q.getResultList();
        for (Task d : descs) {
            if (!have.contains(d.getId())) {
                have.add(d.getId());
                rows.add(d);
            }
        }
        rows.sort(Comparator.comparing(Task::getSortOrder).thenComparing(Task::getId));
    }

    /** 공통: include_ancestors 처리 */
    private void includeAncestors(List<Task> rows) {
        Set<Integer> have = rows.stream().map(Task::getId).collect(Collectors.toSet());
        Set<Integer> queue = rows.stream().map(Task::getParentId)
                .filter(Objects::nonNull).collect(Collectors.toSet());
        for (int depth = 0; depth < 10 && !queue.isEmpty(); depth++) {
            List<Task> parents = taskRepo.findByIdIn(queue);
            Set<Integer> next = new HashSet<>();
            for (Task p : parents) {
                if (!have.contains(p.getId())) {
                    have.add(p.getId());
                    rows.add(p);
                    if (p.getParentId() != null) next.add(p.getParentId());
                }
            }
            queue = next;
        }
        rows.sort(Comparator.comparing(Task::getSortOrder).thenComparing(Task::getId));
    }

    /* ======================== 생성 ======================== */
    public Integer create(TaskRequest d) {
        Task t = new Task();
        // create 시점에는 id 미정이므로 self-ref 불가하지만, 안전을 위해 그대로 유지
        t.setParentId(d.parentId());
        t.setSortOrder(d.sortOrder() != null ? d.sortOrder() : taskRepo.nextSortOrder());
        t.setName(d.name() == null ? "새 작업" : d.name());
        t.setDescription(d.desc() == null ? "" : d.desc());
        t.setStartDate(d.start() == null ? LocalDate.now() : d.start());
        t.setEndDate(d.end() == null ? LocalDate.now() : d.end());
        t.setProgress(d.progress() == null ? 0 : d.progress());
        t.setStatus(d.status() == null ? "not-started" : d.status());
        t.setPriority(d.priority() == null ? "medium" : d.priority());
        t.setPredecessors(d.predecessors() == null ? "" : d.predecessors());
        t.setMilestone(Boolean.TRUE.equals(d.milestone()));
        t.setIsDivider(Boolean.TRUE.equals(d.isDivider()));
        // [v0.9.7_127] 작업명 글자색 (null/blank → 기본색)
        t.setNameColor(d.nameColor() == null || d.nameColor().isBlank() ? null : d.nameColor());
        // 구분선은 마일스톤과 상호 배타 — 구분선이면 milestone 강제 false
        // 담당자는 유지 (v0.9.3_41 부터: 구분선도 담당자 지정 가능)
        if (Boolean.TRUE.equals(t.getIsDivider())) {
            t.setMilestone(false);
            t.setStatus("not-started");
            t.setProgress(0);
        }
        // 베이스라인 자동 기록: 최초 계획 = 생성 시점의 start/end
        t.setPlannedStart(t.getStartDate());
        t.setPlannedEnd(t.getEndDate());
        // 생성 시 이미 completed로 만든 경우 completedAt 기록 (구분선 제외)
        if (!Boolean.TRUE.equals(t.getIsDivider()) && "completed".equals(t.getStatus())) {
            t.setCompletedAt(java.time.Instant.now());
        }
        t = taskRepo.save(t);

        saveAssignments(t.getId(), d.assignments());
        saveTags(t.getId(), d.tags());
        recordHistory(t.getId(), t.getProgress(), t.getStatus(), "created");
        logChange(t.getId(), t.getName(), d.changedBy(), d.changedById(), "create", null, null, null);
        recalculateParentDates(t.getId());
        recalculateParentProgress(t.getId());
        return t.getId();
    }

    /* ======================== 전체 수정 ======================== */
    public UpdateResult update(Integer id, TaskRequest d) {
        // self-reference 방지: parentId 가 자기 자신이면 거부
        if (d.parentId() != null && d.parentId().equals(id)) {
            throw new IllegalArgumentException("상위 작업에 자기 자신을 지정할 수 없습니다 (id=" + id + ")");
        }
        // 자손을 상위로 지정하려는 경우도 차단 (순환 방지)
        if (d.parentId() != null && isDescendantOf(d.parentId(), id)) {
            throw new IllegalArgumentException("하위 작업을 상위로 지정할 수 없습니다 (id=" + id + ", parent=" + d.parentId() + ")");
        }
        Task t = taskRepo.findById(id).orElseThrow(() ->
                new NoSuchElementException("Task not found: " + id));

        // 낙관적 동시성
        if (d.expectedUpdatedAt() != null && t.getUpdatedAt() != null
                && !t.getUpdatedAt().toString().equals(d.expectedUpdatedAt())) {
            return UpdateResult.conflict(t.getUpdatedAt().toString());
        }

        int prevProgress = t.getProgress();
        String prevStatus = t.getStatus();

        // 변경 이력 기록 (비교 후 변경된 필드만)
        String by = d.changedBy();
        Integer byId = d.changedById();
        String tName = d.name() == null ? t.getName() : d.name();
        logFieldIfChanged(id, tName, by, byId, "작업명", t.getName(), d.name());
        logFieldIfChanged(id, tName, by, byId, "설명", t.getDescription(), d.desc());
        logFieldIfChanged(id, tName, by, byId, "시작일", str(t.getStartDate()), str(d.start()));
        logFieldIfChanged(id, tName, by, byId, "종료일", str(t.getEndDate()), str(d.end()));
        logFieldIfChanged(id, tName, by, byId, "진행률", str(t.getProgress()), str(d.progress()));
        logFieldIfChanged(id, tName, by, byId, "상태", t.getStatus(), d.status());
        logFieldIfChanged(id, tName, by, byId, "우선순위", t.getPriority(), d.priority());
        logFieldIfChanged(id, tName, by, byId, "선행작업", t.getPredecessors(), d.predecessors());

        t.setParentId(d.parentId());
        t.setName(d.name() == null ? t.getName() : d.name());
        t.setDescription(d.desc() == null ? "" : d.desc());
        t.setStartDate(d.start() == null ? t.getStartDate() : d.start());
        t.setEndDate(d.end() == null ? t.getEndDate() : d.end());
        t.setProgress(d.progress() == null ? 0 : d.progress());
        t.setStatus(d.status() == null ? "not-started" : d.status());
        t.setPriority(d.priority() == null ? "medium" : d.priority());
        t.setPredecessors(d.predecessors() == null ? "" : d.predecessors());
        t.setMilestone(Boolean.TRUE.equals(d.milestone()));
        // [v0.9.7_127] 작업명 글자색 (null/blank → 기본색 복원)
        t.setNameColor(d.nameColor() == null || d.nameColor().isBlank() ? null : d.nameColor());
        // 구분선 플래그 (명시 전달 시에만 변경)
        if (d.isDivider() != null) {
            t.setIsDivider(Boolean.TRUE.equals(d.isDivider()));
            if (Boolean.TRUE.equals(t.getIsDivider())) {
                t.setMilestone(false);
                t.setStatus("not-started");
                t.setProgress(0);
            }
        }
        // completed_at 자동 기록/해제 (구분선은 무시)
        if (!Boolean.TRUE.equals(t.getIsDivider())) {
            applyCompletedAt(t, prevStatus);
        } else {
            t.setCompletedAt(null);
        }
        taskRepo.save(t);

        if (d.assignments() != null) {
            assignRepo.deleteByTaskId(id);
            saveAssignments(id, d.assignments());
        }
        // 전체 수정에서도 태그 저장 (프론트 수정 모달에서 tags 전달 시)
        if (d.tags() != null) {
            saveTags(id, d.tags());
        }

        if (prevProgress != t.getProgress() || !Objects.equals(prevStatus, t.getStatus())) {
            recordHistory(id, t.getProgress(), t.getStatus(), "updated");
        }
        recalculateParentDates(id);
        recalculateParentProgress(id);
        return UpdateResult.success();
    }

    /* ======================== 부분 수정 ======================== */
    public PatchResult patch(Integer id, Map<String, Object> patch) {
        Task t = taskRepo.findById(id).orElseThrow(() ->
                new NoSuchElementException("Task not found: " + id));

        String by = patch.containsKey("changedBy") ? String.valueOf(patch.get("changedBy")) : null;
        Integer byId = patch.containsKey("changedById") ? toInt(patch.get("changedById")) : null;

        boolean progressChanged = false, statusChanged = false;
        String prevStatus = t.getStatus();
        Map<String, String> FIELD_LABELS = Map.of(
            "name", "작업명", "desc", "설명", "start", "시작일", "end", "종료일",
            "progress", "진행률", "status", "상태", "priority", "우선순위", "predecessors", "선행작업"
        );
        for (var e : patch.entrySet()) {
            String fieldLabel = FIELD_LABELS.get(e.getKey());
            switch (e.getKey()) {
                case "parentId"     -> {
                    Integer newPid = toInt(e.getValue());
                    if (newPid != null && newPid.equals(id)) {
                        throw new IllegalArgumentException("상위 작업에 자기 자신을 지정할 수 없습니다 (id=" + id + ")");
                    }
                    if (newPid != null && isDescendantOf(newPid, id)) {
                        throw new IllegalArgumentException("하위 작업을 상위로 지정할 수 없습니다 (id=" + id + ", parent=" + newPid + ")");
                    }
                    t.setParentId(newPid);
                }
                case "sortOrder"    -> t.setSortOrder(toInt(e.getValue()));
                case "name"         -> {
                    logFieldIfChanged(id, t.getName(), by, byId, fieldLabel, t.getName(), String.valueOf(e.getValue()));
                    t.setName(String.valueOf(e.getValue()));
                }
                case "desc"         -> {
                    logFieldIfChanged(id, t.getName(), by, byId, fieldLabel, t.getDescription(), String.valueOf(e.getValue()));
                    t.setDescription(String.valueOf(e.getValue()));
                }
                case "start"        -> {
                    logFieldIfChanged(id, t.getName(), by, byId, fieldLabel, str(t.getStartDate()), String.valueOf(e.getValue()));
                    t.setStartDate(LocalDate.parse(String.valueOf(e.getValue())));
                }
                case "end"          -> {
                    logFieldIfChanged(id, t.getName(), by, byId, fieldLabel, str(t.getEndDate()), String.valueOf(e.getValue()));
                    t.setEndDate(LocalDate.parse(String.valueOf(e.getValue())));
                }
                case "progress"     -> {
                    logFieldIfChanged(id, t.getName(), by, byId, fieldLabel, str(t.getProgress()), String.valueOf(e.getValue()));
                    t.setProgress(toInt(e.getValue())); progressChanged = true;
                }
                case "status"       -> {
                    logFieldIfChanged(id, t.getName(), by, byId, fieldLabel, t.getStatus(), String.valueOf(e.getValue()));
                    t.setStatus(String.valueOf(e.getValue())); statusChanged = true;
                }
                case "priority"     -> {
                    logFieldIfChanged(id, t.getName(), by, byId, fieldLabel, t.getPriority(), String.valueOf(e.getValue()));
                    t.setPriority(String.valueOf(e.getValue()));
                }
                case "predecessors" -> {
                    logFieldIfChanged(id, t.getName(), by, byId, fieldLabel, t.getPredecessors(), String.valueOf(e.getValue()));
                    t.setPredecessors(String.valueOf(e.getValue()));
                }
                case "milestone"    -> t.setMilestone(Boolean.TRUE.equals(e.getValue()));
                case "nameColor"    -> {
                    Object v = e.getValue();
                    String s = (v == null || String.valueOf(v).isBlank() || "null".equals(v)) ? null : String.valueOf(v);
                    t.setNameColor(s);
                }
                case "isDivider"    -> {
                    boolean d2 = Boolean.TRUE.equals(e.getValue());
                    t.setIsDivider(d2);
                    if (d2) {
                        t.setMilestone(false);
                        t.setStatus("not-started");
                        t.setProgress(0);
                        t.setCompletedAt(null);
                    }
                }
                case "tags"         -> {
                    @SuppressWarnings("unchecked")
                    List<String> tagList = (List<String>) e.getValue();
                    saveTags(id, tagList);
                }
                case "actualHours" -> {
                    Object v = e.getValue();
                    if (v != null) {
                        try { t.setActualHours(new java.math.BigDecimal(String.valueOf(v))); } catch (Exception ignore) {}
                    }
                }
                default -> {}
            }
        }
        // completed_at 자동 기록/해제 (status 전환 시)
        applyCompletedAt(t, prevStatus);
        taskRepo.save(t);
        if (progressChanged || statusChanged) {
            recordHistory(id, t.getProgress(), t.getStatus(), "inline-edit");
        }
        List<Integer> updatedParents = recalculateParentDates(id);
        recalculateParentProgress(id);
        // 갱신된 부모들의 날짜 조회
        List<Map<String, Object>> parentUpdates = new ArrayList<>();
        for (Integer pid : updatedParents) {
            Object[] row = (Object[]) em.createNativeQuery(
                    "SELECT id, start_date, end_date FROM tasks WHERE id = ?1")
                    .setParameter(1, pid).getSingleResult();
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", row[0]);
            m.put("start", row[1] == null ? null : row[1].toString());
            m.put("end", row[2] == null ? null : row[2].toString());
            parentUpdates.add(m);
        }
        return new PatchResult(
                t.getUpdatedAt() == null ? null : t.getUpdatedAt().toString(),
                parentUpdates);
    }

    /* ======================== 상위 작업 일정 자동 재계산 ======================== */
    /**
     * 단일 UPDATE 쿼리로 부모의 start_date / end_date 를
     * 자식의 MIN / MAX 로 갱신한 뒤, 변경이 있으면 상위로 계속 올라간다.
     * 반환값: 갱신된 부모 ID 목록 (프론트에서 즉시 반영용)
     */
    /**
     * candidateId 가 ancestorId 의 자손인지 판정 (순환 참조 방지용).
     * candidateId 에서 부모를 거슬러 올라가며 ancestorId 가 등장하면 true.
     */
    /** status 전환에 따라 completed_at 자동 기록/해제 */
    private void applyCompletedAt(Task t, String prevStatus) {
        boolean nowCompleted = "completed".equals(t.getStatus());
        boolean wasCompleted = "completed".equals(prevStatus);
        if (nowCompleted && !wasCompleted) {
            t.setCompletedAt(java.time.Instant.now());
        } else if (!nowCompleted && wasCompleted) {
            t.setCompletedAt(null);
        }
    }

    /**
     * 베이스라인 리셋 (관리자 전용):
     * 지정 작업의 planned_start/end 를 현재 start/end_date 로 덮어씀.
     * cascade=true 이면 해당 작업의 모든 하위(재귀)에도 동일 적용.
     * 반환: 영향받은 작업 수
     */
    public int resetBaseline(Integer id, boolean cascade) {
        if (id == null) return 0;
        List<Integer> targets = new ArrayList<>();
        targets.add(id);
        if (cascade) {
            // 재귀 CTE로 모든 하위 id 수집
            @SuppressWarnings("unchecked")
            List<Number> descs = em.createNativeQuery(
                    "WITH RECURSIVE sub AS (" +
                    "  SELECT id FROM tasks WHERE parent_id = ?1 " +
                    "  UNION ALL " +
                    "  SELECT c.id FROM tasks c JOIN sub s ON c.parent_id = s.id" +
                    ") SELECT id FROM sub")
                    .setParameter(1, id).getResultList();
            for (Number n : descs) targets.add(n.intValue());
        }
        Query q = em.createNativeQuery(
                "UPDATE tasks SET planned_start = start_date, planned_end = end_date, updated_at = NOW() " +
                "WHERE id IN (" + String.join(",", Collections.nCopies(targets.size(), "?")) + ")");
        for (int i = 0; i < targets.size(); i++) q.setParameter(i + 1, targets.get(i));
        return q.executeUpdate();
    }

    private boolean isDescendantOf(Integer candidateId, Integer ancestorId) {
        if (candidateId == null || ancestorId == null) return false;
        Integer cur = candidateId;
        Set<Integer> seen = new HashSet<>();
        for (int depth = 0; depth < 20 && cur != null; depth++) {
            if (!seen.add(cur)) return false; // 이미 순환 — 방어
            if (cur.equals(ancestorId)) return true;
            // parent_id 가 NULL 이면 [null] 리스트가 오므로 Stream.findFirst() 는 NPE.
            List<?> list = em.createNativeQuery("SELECT parent_id FROM tasks WHERE id = ?1")
                    .setParameter(1, cur).getResultList();
            Object p = list.isEmpty() ? null : list.get(0);
            cur = (p == null) ? null : ((Number) p).intValue();
        }
        return false;
    }

    /**
     * 부모 작업의 progress / status 를 leaf 자손 평균으로 재계산해 DB 에 반영.
     * - 마일스톤(milestone=1) / 구분선(is_divider=1) 은 leaf 집계에서 제외
     * - 진행률(round AVG) / 상태:
     *   - >= 100 → completed
     *   - > 0    → in-progress
     *   - else   → not-started
     * - 직렬 호출(부모 → 조부모 → …) — `recalculateParentDates` 와 동일 패턴
     *   (CLAUDE.md R5 #1, #2 — 절대 병렬화하지 말 것)
     */
    private void recalculateParentProgress(Integer taskId) {
        Object pidObj = em.createNativeQuery("SELECT parent_id FROM tasks WHERE id = ?1")
                .setParameter(1, taskId).getSingleResult();
        Integer parentId = pidObj == null ? null : ((Number) pidObj).intValue();

        for (int depth = 0; depth < 10 && parentId != null; depth++) {
            // 부모의 모든 자손(leaf) 의 progress 평균 계산. 마일스톤·구분선 제외
            Number avg = (Number) em.createNativeQuery(
                "WITH RECURSIVE descendants AS ( " +
                "  SELECT id FROM tasks WHERE parent_id = ?1 AND milestone = 0 AND is_divider = 0 " +
                "  UNION ALL " +
                "  SELECT t.id FROM tasks t JOIN descendants d ON t.parent_id = d.id " +
                "    WHERE t.milestone = 0 AND t.is_divider = 0 " +
                ") " +
                "SELECT ROUND(AVG(t.progress)) " +
                "FROM descendants d JOIN tasks t ON d.id = t.id " +
                "WHERE NOT EXISTS ( " +
                "  SELECT 1 FROM tasks c WHERE c.parent_id = t.id AND c.milestone = 0 AND c.is_divider = 0 " +
                ")")
                .setParameter(1, parentId)
                .getSingleResult();

            int newProg = avg == null ? 0 : avg.intValue();
            String newStatus = newProg >= 100 ? "completed" : (newProg > 0 ? "in-progress" : "not-started");

            int rows = em.createNativeQuery(
                "UPDATE tasks SET progress = ?1, status = ?2, updated_at = NOW() " +
                "WHERE id = ?3 AND (progress <> ?1 OR status <> ?2)")
                .setParameter(1, newProg)
                .setParameter(2, newStatus)
                .setParameter(3, parentId)
                .executeUpdate();

            if (rows == 0) break; // 변경 없으면 상위 탐색 중단

            Object next = em.createNativeQuery("SELECT parent_id FROM tasks WHERE id = ?1")
                    .setParameter(1, parentId).getSingleResult();
            parentId = next == null ? null : ((Number) next).intValue();
        }
    }

    private List<Integer> recalculateParentDates(Integer taskId) {
        List<Integer> updated = new ArrayList<>();
        // 현재 작업의 parentId 가져오기 (1회 쿼리)
        Object pidObj = em.createNativeQuery("SELECT parent_id FROM tasks WHERE id = ?1")
                .setParameter(1, taskId).getSingleResult();
        Integer parentId = pidObj == null ? null : ((Number) pidObj).intValue();

        for (int depth = 0; depth < 10 && parentId != null; depth++) {
            // 구분선(is_divider=1)은 일정 집계에서 제외 — 부모의 MIN/MAX 계산에 영향 없음
            int rows = em.createNativeQuery(
                    "UPDATE tasks p SET " +
                    "  p.start_date = COALESCE((SELECT MIN(c.start_date) FROM tasks c WHERE c.parent_id = p.id AND c.is_divider = 0), p.start_date), " +
                    "  p.end_date   = COALESCE((SELECT MAX(c.end_date)   FROM tasks c WHERE c.parent_id = p.id AND c.is_divider = 0), p.end_date), " +
                    "  p.updated_at = NOW() " +
                    "WHERE p.id = ?1 AND (" +
                    "  p.start_date <> COALESCE((SELECT MIN(c.start_date) FROM tasks c WHERE c.parent_id = p.id AND c.is_divider = 0), p.start_date) OR " +
                    "  p.end_date   <> COALESCE((SELECT MAX(c.end_date)   FROM tasks c WHERE c.parent_id = p.id AND c.is_divider = 0), p.end_date))")
                    .setParameter(1, parentId)
                    .executeUpdate();

            if (rows == 0) break; // 변경 없으면 상위 탐색 중단
            updated.add(parentId);

            // 다음 부모
            Object next = em.createNativeQuery("SELECT parent_id FROM tasks WHERE id = ?1")
                    .setParameter(1, parentId).getSingleResult();
            parentId = next == null ? null : ((Number) next).intValue();
        }
        return updated;
    }

    /**
     * [v0.9.8_46] 휴지통 복구 후 부모 일정/진행률 재계산 (TrashService 에서 호출).
     * 기존 private 재계산 로직을 재사용해 R5 금지영역(부모 MIN/MAX·진행률) 로직 중복/분기 방지.
     * taskId(복구된 루트)의 부모부터 위로 직렬 재계산.
     */
    public void recalcParentsAfterRestore(Integer taskId) {
        if (taskId == null) return;
        recalculateParentDates(taskId);
        recalculateParentProgress(taskId);
    }

    public void delete(Integer id, String changedBy, Integer changedById) {
        Task t = taskRepo.findById(id).orElse(null);
        if (t == null) return;
        Integer parentId = t.getParentId();
        logChange(id, t.getName(), changedBy, changedById, "delete", null, null, null);
        taskRepo.deleteById(id);
        // 삭제 후 부모 일정 재계산
        if (parentId != null) {
            Task parent = taskRepo.findById(parentId).orElse(null);
            if (parent != null) {
                List<Task> siblings = taskRepo.findByParentId(parentId);
                if (!siblings.isEmpty()) {
                    LocalDate minStart = null, maxEnd = null;
                    for (Task s : siblings) {
                        if (s.getStartDate() != null && (minStart == null || s.getStartDate().isBefore(minStart)))
                            minStart = s.getStartDate();
                        if (s.getEndDate() != null && (maxEnd == null || s.getEndDate().isAfter(maxEnd)))
                            maxEnd = s.getEndDate();
                    }
                    if (minStart != null) parent.setStartDate(minStart);
                    if (maxEnd != null) parent.setEndDate(maxEnd);
                    taskRepo.save(parent);
                }
            }
            // 진행률/상태도 leaf 평균으로 재계산
            // (자식이 모두 삭제된 경우엔 SELECT 가 NULL → progress=0, status='not-started')
            recalcParentProgressFromParent(parentId);
        }
    }

    /**
     * 모든 부모 작업의 progress/status 를 leaf 평균으로 한 번에 재계산.
     * 진행률 자동 집계 도입 이전 누적된 stale 데이터 정리용. 관리자 backfill 전용.
     */
    public int recalcAllParentsProgress() {
        // 부모(자식이 있는 모든 작업) 리스트, 깊은 것 → 얕은 것 순으로 정렬해 한 번의 패스로 위로 전파
        @SuppressWarnings("unchecked")
        List<Number> parentIds = (List<Number>) em.createNativeQuery(
            "WITH RECURSIVE tree AS ( " +
            "  SELECT id, parent_id, 0 AS depth FROM tasks WHERE parent_id IS NULL " +
            "  UNION ALL " +
            "  SELECT t.id, t.parent_id, tr.depth + 1 FROM tasks t JOIN tree tr ON t.parent_id = tr.id " +
            ") " +
            "SELECT t.id FROM tree t " +
            "WHERE EXISTS (SELECT 1 FROM tasks c WHERE c.parent_id = t.id AND c.milestone = 0 AND c.is_divider = 0) " +
            "ORDER BY t.depth DESC")
            .getResultList();
        int affected = 0;
        for (Number n : parentIds) {
            Integer pid = n.intValue();
            Number avg = (Number) em.createNativeQuery(
                "WITH RECURSIVE descendants AS ( " +
                "  SELECT id FROM tasks WHERE parent_id = ?1 AND milestone = 0 AND is_divider = 0 " +
                "  UNION ALL " +
                "  SELECT t.id FROM tasks t JOIN descendants d ON t.parent_id = d.id " +
                "    WHERE t.milestone = 0 AND t.is_divider = 0 " +
                ") " +
                "SELECT ROUND(AVG(t.progress)) " +
                "FROM descendants d JOIN tasks t ON d.id = t.id " +
                "WHERE NOT EXISTS ( " +
                "  SELECT 1 FROM tasks c WHERE c.parent_id = t.id AND c.milestone = 0 AND c.is_divider = 0 " +
                ")")
                .setParameter(1, pid).getSingleResult();
            int newProg = avg == null ? 0 : avg.intValue();
            String newStatus = newProg >= 100 ? "completed" : (newProg > 0 ? "in-progress" : "not-started");
            int rows = em.createNativeQuery(
                "UPDATE tasks SET progress = ?1, status = ?2, updated_at = NOW() " +
                "WHERE id = ?3 AND (progress <> ?1 OR status <> ?2)")
                .setParameter(1, newProg).setParameter(2, newStatus).setParameter(3, pid)
                .executeUpdate();
            affected += rows;
        }
        return affected;
    }

    /** parentId 자체를 시작점으로 progress 재계산 (delete 후 사용) */
    private void recalcParentProgressFromParent(Integer parentId) {
        Integer cur = parentId;
        for (int depth = 0; depth < 10 && cur != null; depth++) {
            Number avg = (Number) em.createNativeQuery(
                "WITH RECURSIVE descendants AS ( " +
                "  SELECT id FROM tasks WHERE parent_id = ?1 AND milestone = 0 AND is_divider = 0 " +
                "  UNION ALL " +
                "  SELECT t.id FROM tasks t JOIN descendants d ON t.parent_id = d.id " +
                "    WHERE t.milestone = 0 AND t.is_divider = 0 " +
                ") " +
                "SELECT ROUND(AVG(t.progress)) " +
                "FROM descendants d JOIN tasks t ON d.id = t.id " +
                "WHERE NOT EXISTS ( " +
                "  SELECT 1 FROM tasks c WHERE c.parent_id = t.id AND c.milestone = 0 AND c.is_divider = 0 " +
                ")")
                .setParameter(1, cur).getSingleResult();
            int newProg = avg == null ? 0 : avg.intValue();
            String newStatus = newProg >= 100 ? "completed" : (newProg > 0 ? "in-progress" : "not-started");
            int rows = em.createNativeQuery(
                "UPDATE tasks SET progress = ?1, status = ?2, updated_at = NOW() " +
                "WHERE id = ?3 AND (progress <> ?1 OR status <> ?2)")
                .setParameter(1, newProg).setParameter(2, newStatus).setParameter(3, cur)
                .executeUpdate();
            if (rows == 0) break;
            Object next = em.createNativeQuery("SELECT parent_id FROM tasks WHERE id = ?1")
                    .setParameter(1, cur).getSingleResult();
            cur = next == null ? null : ((Number) next).intValue();
        }
    }

    /* ======================== 할당 ======================== */
    public void setAssignments(Integer taskId, List<AssignmentDto> list) {
        assignRepo.deleteByTaskId(taskId);
        saveAssignments(taskId, list);
    }

    private void saveAssignments(Integer taskId, List<AssignmentDto> list) {
        if (list == null) return;
        for (AssignmentDto a : list) {
            TaskAssignment ta = new TaskAssignment();
            ta.setTaskId(taskId);
            ta.setWorkerId(a.workerId());
            ta.setHoursPerDay(a.hours());
            assignRepo.save(ta);
        }
    }

    /* ======================== 태그 ======================== */
    public void saveTags(Integer taskId, List<String> tags) {
        if (tags == null) return;
        tagRepo.deleteByTaskId(taskId);
        for (String name : tags) {
            tagRepo.save(new TaskTag(taskId, name));
        }
    }

    /* ======================== 정렬 재조정 ======================== */
    public void reorder(List<Map<String, Object>> items) {
        for (var it : items) {
            Integer id = toInt(it.get("id"));
            Integer parent = toInt(it.get("parentId"));
            Integer so = toInt(it.get("sortOrder"));
            taskRepo.updateParentAndSort(id, parent, so);
        }
    }

    /* ======================== 진행 이력 ======================== */
    @Transactional(readOnly = true)
    public List<Map<String, Object>> history(Integer taskId) {
        var list = historyRepo.findByTaskIdOrderByChangedAtDesc(
                taskId, org.springframework.data.domain.PageRequest.of(0, 200));
        return list.stream().map(h -> {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("changed_at", h.getChangedAt() == null ? null : h.getChangedAt().toString());
            m.put("progress", h.getProgress());
            m.put("status", h.getStatus());
            m.put("note", h.getNote());
            return m;
        }).toList();
    }

    private void recordHistory(Integer taskId, int progress, String status, String note) {
        TaskProgressHistory h = new TaskProgressHistory();
        h.setTaskId(taskId);
        h.setProgress(progress);
        h.setStatus(status);
        h.setNote(note);
        historyRepo.save(h);
    }

    /* ======================== 변경 이력 조회 ======================== */
    @Transactional(readOnly = true)
    public Map<String, Object> getChangeLog(List<Integer> workerIds, int limit, int offset,
                                             LocalDate dateFrom, LocalDate dateTo,
                                             String taskName, Integer changedById, String fieldName) {
        StringBuilder where = new StringBuilder(" WHERE 1=1 ");
        List<Object> params = new ArrayList<>();

        if (workerIds != null && !workerIds.isEmpty()) {
            where.append(" AND c.changed_by_id IN (")
                 .append(String.join(",", Collections.nCopies(workerIds.size(), "?")))
                 .append(")");
            params.addAll(workerIds);
        }
        if (changedById != null) {
            where.append(" AND c.changed_by_id = ?");
            params.add(changedById);
        }
        if (dateFrom != null) {
            where.append(" AND c.changed_at >= ?");
            params.add(dateFrom.atStartOfDay().toInstant(java.time.ZoneOffset.UTC).toString());
        }
        if (dateTo != null) {
            where.append(" AND c.changed_at < ?");
            params.add(dateTo.plusDays(1).atStartOfDay().toInstant(java.time.ZoneOffset.UTC).toString());
        }
        if (taskName != null && !taskName.isBlank()) {
            // [v0.9.7_124] 작업명 검색에 최상위 root 작업명도 포함 — 변경 당시 스냅샷 task_name OR 현재 root_name 매칭
            String like = "%" + taskName.trim() + "%";
            where.append(" AND (c.task_name LIKE ? OR c.task_id IN ("
                + "WITH RECURSIVE root_of AS ("
                + "  SELECT id, id AS root_id, name AS root_name FROM tasks WHERE parent_id IS NULL"
                + "  UNION ALL"
                + "  SELECT ch.id, r.root_id, r.root_name FROM tasks ch JOIN root_of r ON ch.parent_id = r.id"
                + ") SELECT id FROM root_of WHERE root_name LIKE ?))");
            params.add(like);
            params.add(like);
        }
        if (fieldName != null && !fieldName.isBlank()) {
            where.append(" AND c.field_name = ?");
            params.add(fieldName.trim());
        }

        int safeLimit = Math.min(limit, 500);

        String countSql = "SELECT COUNT(*) FROM task_change_log c" + where;
        Query qCount = em.createNativeQuery(countSql);
        for (int i = 0; i < params.size(); i++) qCount.setParameter(i + 1, params.get(i));
        Number total = (Number) qCount.getSingleResult();

        String sql = "SELECT c.* FROM task_change_log c" + where + " ORDER BY c.changed_at DESC LIMIT ? OFFSET ?";
        Query q = em.createNativeQuery(sql, TaskChangeLog.class);
        for (int i = 0; i < params.size(); i++) q.setParameter(i + 1, params.get(i));
        q.setParameter(params.size() + 1, safeLimit);
        q.setParameter(params.size() + 2, offset);
        @SuppressWarnings("unchecked")
        List<TaskChangeLog> logs = q.getResultList();

        // 각 로그의 task → 최상위 root 매핑 (재귀 CTE)
        Map<Integer, Map<String, Object>> rootByTask = new HashMap<>();
        if (!logs.isEmpty()) {
            Set<Integer> taskIds = new LinkedHashSet<>();
            for (TaskChangeLog l : logs) if (l.getTaskId() != null) taskIds.add(l.getTaskId());
            if (!taskIds.isEmpty()) {
                String inList = String.join(",", Collections.nCopies(taskIds.size(), "?"));
                String cteSql = "WITH RECURSIVE up AS ("
                        + "  SELECT id, parent_id, name, id AS leaf_id FROM tasks WHERE id IN (" + inList + ")"
                        + "  UNION ALL"
                        + "  SELECT t.id, t.parent_id, t.name, u.leaf_id"
                        + "  FROM tasks t JOIN up u ON t.id = u.parent_id"
                        + ") SELECT leaf_id, id AS root_id, name AS root_name FROM up WHERE parent_id IS NULL";
                Query qRoot = em.createNativeQuery(cteSql);
                int idx = 1;
                for (Integer tid : taskIds) qRoot.setParameter(idx++, tid);
                @SuppressWarnings("unchecked")
                List<Object[]> roots = qRoot.getResultList();
                for (Object[] row : roots) {
                    Integer leafId = ((Number) row[0]).intValue();
                    Map<String, Object> info = new LinkedHashMap<>();
                    info.put("rootId", row[1] == null ? null : ((Number) row[1]).intValue());
                    info.put("rootName", row[2] == null ? null : String.valueOf(row[2]));
                    rootByTask.put(leafId, info);
                }
            }
        }

        List<Map<String, Object>> items = logs.stream().map(l -> {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", l.getId());
            m.put("taskId", l.getTaskId());
            m.put("taskName", l.getTaskName());
            Map<String, Object> rootInfo = l.getTaskId() == null ? null : rootByTask.get(l.getTaskId());
            m.put("rootId", rootInfo == null ? null : rootInfo.get("rootId"));
            m.put("rootName", rootInfo == null ? null : rootInfo.get("rootName"));
            m.put("changedBy", l.getChangedBy());
            m.put("changedById", l.getChangedById());
            m.put("changedAt", l.getChangedAt() == null ? null : l.getChangedAt().toString());
            m.put("action", l.getAction());
            m.put("fieldName", l.getFieldName());
            m.put("oldValue", l.getOldValue());
            m.put("newValue", l.getNewValue());
            return m;
        }).toList();

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("items", items);
        result.put("total", total.longValue());
        return result;
    }

    private Integer toInt(Object v) {
        if (v == null) return null;
        if (v instanceof Number n) return n.intValue();
        return Integer.parseInt(String.valueOf(v));
    }

    private String str(Object v) {
        return v == null ? null : String.valueOf(v);
    }

    /** 필드 변경 시 이전/이후 값이 다르면 로그 기록 */
    private void logFieldIfChanged(Integer taskId, String taskName, String by, Integer byId,
                                     String fieldLabel, String oldVal, String newVal) {
        if (fieldLabel == null || newVal == null) return;
        String o = oldVal == null ? "" : oldVal;
        String n = newVal;
        if (o.equals(n)) return;
        logChange(taskId, taskName, by, byId, "update", fieldLabel, o, n);
    }

    // [v0.9.7_148] TEXT 컬럼이라도 방어적 상한 — 비정상적으로 긴 값(설명 등) 이 와도 로그 저장 실패로
    //   전체 update 트랜잭션이 롤백되지 않도록 8KB 에서 절단.
    private static final int CHANGE_LOG_VALUE_MAX = 8000;
    private static String clampLogValue(String v) {
        if (v == null) return null;
        return v.length() <= CHANGE_LOG_VALUE_MAX ? v : v.substring(0, CHANGE_LOG_VALUE_MAX) + "…(절단)";
    }

    private void logChange(Integer taskId, String taskName, String by, Integer byId,
                            String action, String field, String oldVal, String newVal) {
        TaskChangeLog log = new TaskChangeLog();
        log.setTaskId(taskId);
        log.setTaskName(taskName != null ? taskName : "");
        log.setChangedBy(by);
        log.setChangedById(byId);
        log.setAction(action);
        log.setFieldName(field);
        log.setOldValue(clampLogValue(oldVal));
        log.setNewValue(clampLogValue(newVal));
        changeLogRepo.save(log);
    }

    /** 최신 변경 시각 + 작업 수 조합 — 폴링 비교용 경량 쿼리 */
    @Transactional(readOnly = true)
    public String latestVersion() {
        Object[] row = (Object[]) em.createNativeQuery(
                "SELECT COALESCE(MAX(updated_at),''), COUNT(*) FROM tasks"
        ).getSingleResult();
        return row[0].toString() + ":" + row[1].toString();
    }

    /* ======================== 파라미터 모음 ======================== */
    public record TaskFilter(
            List<String> statuses,
            List<String> priorities,
            String search,
            List<Integer> assignees,
            LocalDate startFrom, LocalDate startTo,
            LocalDate endFrom, LocalDate endTo,
            Boolean hideCompleted,
            Boolean overdue,
            Boolean milestone,
            Integer parentId,
            Integer limit, Integer offset,
            Boolean includeAncestors,
            List<Integer> excludeRoots,
            Boolean includeIncomplete,
            Boolean rootsOnly,
            Boolean includeDescendants,
            Boolean slim
    ) { }

    public record UpdateResult(boolean ok, String conflictUpdatedAt) {
        public static UpdateResult success() { return new UpdateResult(true, null); }
        public static UpdateResult conflict(String cur) { return new UpdateResult(false, cur); }
    }

    public record PatchResult(String updatedAt, List<Map<String, Object>> parentUpdates) { }
}
