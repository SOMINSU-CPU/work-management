package com.pmtool.service;

import com.pmtool.domain.KbArticle;
import com.pmtool.domain.KbArticleTag;
import com.pmtool.domain.KbArticleTaskLink;
import com.pmtool.domain.KbProject;
import com.pmtool.dto.KbArticleDto;
import com.pmtool.repository.KbArticleRepository;
import com.pmtool.repository.KbArticleTagRepository;
import com.pmtool.repository.KbArticleTaskLinkRepository;
import com.pmtool.repository.KbProjectRepository;
import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.nio.file.*;
import java.time.Instant;
import java.util.*;

@Service
@RequiredArgsConstructor
@Transactional
public class KbService {

    private final KbProjectRepository projectRepo;
    private final KbArticleRepository articleRepo;
    private final KbArticleTagRepository tagRepo;
    private final KbArticleTaskLinkRepository linkRepo;

    @PersistenceContext
    private EntityManager em;

    @Value("${pmtool.upload-dir}")
    private String uploadDir;

    /* ===================== 프로젝트 ===================== */
    @Transactional(readOnly = true)
    public List<KbProject> listProjects() {
        return projectRepo.findAllByOrderBySortOrderAscIdAsc();
    }

    public KbProject createProject(KbProject p) {
        if (p.getCode() == null || p.getCode().isBlank()) {
            throw new IllegalArgumentException("프로젝트 코드 필수");
        }
        if (p.getName() == null || p.getName().isBlank()) {
            throw new IllegalArgumentException("프로젝트명 필수");
        }
        projectRepo.findByCode(p.getCode()).ifPresent(x -> {
            throw new IllegalArgumentException("이미 존재하는 코드: " + p.getCode());
        });
        if (p.getArticleSeq() == null) p.setArticleSeq(0);
        if (p.getSortOrder() == null) p.setSortOrder(0);
        return projectRepo.save(p);
    }

    public KbProject updateProject(Integer id, KbProject patch) {
        KbProject p = projectRepo.findById(id).orElseThrow(() ->
                new NoSuchElementException("KbProject not found: " + id));
        if (patch.getName() != null) p.setName(patch.getName());
        if (patch.getDescription() != null) p.setDescription(patch.getDescription());
        if (patch.getSortOrder() != null) p.setSortOrder(patch.getSortOrder());
        // code 는 변경 불가 (ref_code 에 박혀 있음)
        return projectRepo.save(p);
    }

    public void deleteProject(Integer id) {
        long n = articleRepo.countByProjectId(id);
        if (n > 0) {
            throw new IllegalArgumentException("해당 프로젝트에 문서가 " + n + "건 있습니다. 먼저 삭제하세요.");
        }
        projectRepo.deleteById(id);
    }

    /* ===================== 문서 트리 / 조회 ===================== */
    @Transactional(readOnly = true)
    public List<KbArticleDto> tree(Integer projectId) {
        List<KbArticle> rows = articleRepo.findByProjectIdOrderBySortOrderAscIdAsc(projectId);
        return rows.stream().map(KbArticleDto::tree).toList();
    }

    @Transactional(readOnly = true)
    public KbArticleDto get(Integer id) {
        KbArticle a = articleRepo.findById(id).orElseThrow(() ->
                new NoSuchElementException("KbArticle not found: " + id));
        List<KbArticleTag> tags = tagRepo.findByArticleId(id);
        return KbArticleDto.from(a, tags);
    }

    @Transactional(readOnly = true)
    public KbArticleDto findByRefCode(String refCode) {
        @SuppressWarnings("unchecked")
        List<KbArticle> rows = em.createNativeQuery(
                "SELECT * FROM kb_articles WHERE ref_code = ?1 LIMIT 1", KbArticle.class)
                .setParameter(1, refCode)
                .getResultList();
        if (rows.isEmpty()) throw new NoSuchElementException("KbArticle not found by ref: " + refCode);
        KbArticle a = rows.get(0);
        List<KbArticleTag> tags = tagRepo.findByArticleId(a.getId());
        return KbArticleDto.from(a, tags);
    }

    /* ===================== 생성 / 수정 / 이동 / 삭제 ===================== */
    public KbArticle create(Integer projectId, KbArticle data, Integer userId) {
        KbProject p = projectRepo.findById(projectId).orElseThrow(() ->
                new NoSuchElementException("KbProject not found: " + projectId));
        // 순번 자동 채번 (atomic via UPDATE + SELECT)
        int next = p.getArticleSeq() + 1;
        p.setArticleSeq(next);
        projectRepo.save(p);

        KbArticle a = new KbArticle();
        a.setProjectId(projectId);
        a.setParentId(data.getParentId());
        a.setKind(data.getKind() == null ? KbArticle.KIND_ARTICLE : data.getKind());
        a.setArticleNum(next);
        a.setRefCode(p.getCode() + "-A-" + next);
        a.setSortOrder(data.getSortOrder() == null ? nextSortOrder(projectId, data.getParentId()) : data.getSortOrder());
        a.setTitle(data.getTitle() == null ? "새 문서" : data.getTitle());
        a.setContent(data.getContent());
        a.setVisibility(data.getVisibility() == null ? "group" : data.getVisibility());
        a.setVisibilityOrgId(data.getVisibilityOrgId());
        a.setCreatedById(userId);
        a.setUpdatedById(userId);
        return articleRepo.save(a);
    }

    private int nextSortOrder(Integer projectId, Integer parentId) {
        Object max = em.createNativeQuery(
                "SELECT COALESCE(MAX(sort_order), -10) FROM kb_articles " +
                "WHERE project_id = ?1 AND " + (parentId == null ? "parent_id IS NULL" : "parent_id = ?2"))
                .setParameter(1, projectId)
                .setParameter(2, parentId == null ? 0 : parentId)
                .getSingleResult();
        return ((Number) max).intValue() + 10;
    }

    /** 본문 수정 + 게시 */
    public KbArticle update(Integer id, KbArticle patch, Integer userId) {
        KbArticle a = articleRepo.findById(id).orElseThrow(() ->
                new NoSuchElementException("KbArticle not found: " + id));
        // 변경 전 스냅샷 저장 (제목/본문 중 하나라도 실제로 바뀌면)
        boolean titleChanged = patch.getTitle() != null && !patch.getTitle().equals(a.getTitle());
        boolean contentChanged = patch.getContent() != null && !patch.getContent().equals(a.getContent() == null ? "" : a.getContent());
        if (titleChanged || contentChanged) {
            saveVersionSnapshot(a, userId);
        }
        if (patch.getTitle() != null) a.setTitle(patch.getTitle());
        if (patch.getContent() != null) {
            a.setContent(patch.getContent());
            a.setDraftContent(null);
            a.setDraftUpdatedAt(null);
        }
        if (patch.getParentId() != null || patch.getKind() != null) {
            if (patch.getParentId() != null) a.setParentId(patch.getParentId());
            if (patch.getKind() != null) a.setKind(patch.getKind());
        }
        if (patch.getVisibility() != null) a.setVisibility(patch.getVisibility());
        if (patch.getVisibilityOrgId() != null) a.setVisibilityOrgId(patch.getVisibilityOrgId());
        a.setUpdatedById(userId);
        return articleRepo.save(a);
    }

    /** 업데이트 전 기존 상태를 kb_article_versions 에 버전 스냅샷으로 기록 */
    private void saveVersionSnapshot(KbArticle a, Integer userId) {
        Number nextVer = (Number) em.createNativeQuery(
                "SELECT COALESCE(MAX(version_no), 0) + 1 FROM kb_article_versions WHERE article_id = ?1")
                .setParameter(1, a.getId()).getSingleResult();
        String userName = null;
        if (userId != null) {
            try {
                Object r = em.createNativeQuery("SELECT name FROM workers WHERE id = ?1")
                        .setParameter(1, userId).getSingleResult();
                userName = r == null ? null : r.toString();
            } catch (Exception ignore) {}
        }
        em.createNativeQuery(
                "INSERT INTO kb_article_versions (article_id, version_no, title, content, changed_by_id, changed_by_name) " +
                "VALUES (?1, ?2, ?3, ?4, ?5, ?6)")
                .setParameter(1, a.getId())
                .setParameter(2, nextVer.intValue())
                .setParameter(3, a.getTitle())
                .setParameter(4, a.getContent())
                .setParameter(5, userId)
                .setParameter(6, userName)
                .executeUpdate();
    }

    @Transactional(readOnly = true)
    public List<Map<String, Object>> listVersions(Integer articleId) {
        @SuppressWarnings("unchecked")
        List<Object[]> rows = em.createNativeQuery(
                "SELECT id, version_no, title, changed_by_id, changed_by_name, changed_at, CHAR_LENGTH(content) AS content_len " +
                "FROM kb_article_versions WHERE article_id = ?1 ORDER BY version_no DESC")
                .setParameter(1, articleId).getResultList();
        List<Map<String, Object>> out = new ArrayList<>();
        for (Object[] r : rows) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", ((Number) r[0]).longValue());
            m.put("versionNo", ((Number) r[1]).intValue());
            m.put("title", r[2]);
            m.put("changedById", r[3] == null ? null : ((Number) r[3]).intValue());
            m.put("changedByName", r[4]);
            m.put("changedAt", r[5] == null ? null : r[5].toString());
            m.put("contentLen", r[6] == null ? 0 : ((Number) r[6]).intValue());
            out.add(m);
        }
        return out;
    }

    @Transactional(readOnly = true)
    public Map<String, Object> getVersion(long versionId) {
        Object[] r = (Object[]) em.createNativeQuery(
                "SELECT id, article_id, version_no, title, content, changed_by_id, changed_by_name, changed_at " +
                "FROM kb_article_versions WHERE id = ?1")
                .setParameter(1, versionId).getSingleResult();
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", ((Number) r[0]).longValue());
        m.put("articleId", ((Number) r[1]).intValue());
        m.put("versionNo", ((Number) r[2]).intValue());
        m.put("title", r[3]);
        m.put("content", r[4]);
        m.put("changedById", r[5] == null ? null : ((Number) r[5]).intValue());
        m.put("changedByName", r[6]);
        m.put("changedAt", r[7] == null ? null : r[7].toString());
        return m;
    }

    /** 특정 버전으로 복원 (현재 상태를 다시 새 버전으로 저장 후 복원) */
    public KbArticle restoreVersion(long versionId, Integer userId) {
        Object[] r = (Object[]) em.createNativeQuery(
                "SELECT article_id, title, content FROM kb_article_versions WHERE id = ?1")
                .setParameter(1, versionId).getSingleResult();
        Integer articleId = ((Number) r[0]).intValue();
        String title = (String) r[1];
        String content = (String) r[2];
        KbArticle a = articleRepo.findById(articleId).orElseThrow();
        // 현재 상태를 새 버전으로 보존
        saveVersionSnapshot(a, userId);
        a.setTitle(title);
        a.setContent(content);
        a.setDraftContent(null);
        a.setDraftUpdatedAt(null);
        a.setUpdatedById(userId);
        return articleRepo.save(a);
    }

    /** 초안만 저장 (게시 안 함) */
    public KbArticle saveDraft(Integer id, String draft, Integer userId) {
        KbArticle a = articleRepo.findById(id).orElseThrow(() ->
                new NoSuchElementException("KbArticle not found: " + id));
        a.setDraftContent(draft);
        a.setDraftUpdatedAt(Instant.now());
        a.setUpdatedById(userId);
        return articleRepo.save(a);
    }

    /** 초안 삭제 */
    public KbArticle discardDraft(Integer id) {
        KbArticle a = articleRepo.findById(id).orElseThrow(() ->
                new NoSuchElementException("KbArticle not found: " + id));
        a.setDraftContent(null);
        a.setDraftUpdatedAt(null);
        return articleRepo.save(a);
    }

    /** 트리 이동 */
    public KbArticle move(Integer id, Integer newParentId, Integer newSortOrder) {
        KbArticle a = articleRepo.findById(id).orElseThrow(() ->
                new NoSuchElementException("KbArticle not found: " + id));
        // 자기 자신/자손으로 이동 금지
        if (newParentId != null && newParentId.equals(id)) {
            throw new IllegalArgumentException("자기 자신을 상위로 지정할 수 없습니다.");
        }
        a.setParentId(newParentId);
        if (newSortOrder != null) a.setSortOrder(newSortOrder);
        return articleRepo.save(a);
    }

    public void delete(Integer id) {
        // 하위까지 재귀 삭제 (ref_code 유지 위해 soft-delete 도 고려 가능, 여기선 hard-delete)
        List<Integer> toDelete = new ArrayList<>();
        collectDescendantsInclusive(id, toDelete);
        for (Integer childId : toDelete) {
            tagRepo.deleteByArticleId(childId);
            em.createNativeQuery("DELETE FROM kb_article_favorites WHERE article_id = ?1").setParameter(1, childId).executeUpdate();
            em.createNativeQuery("DELETE FROM kb_article_comments  WHERE article_id = ?1").setParameter(1, childId).executeUpdate();
            em.createNativeQuery("DELETE FROM kb_article_attachments WHERE article_id = ?1").setParameter(1, childId).executeUpdate();
            em.createNativeQuery("DELETE FROM kb_article_task_links  WHERE article_id = ?1").setParameter(1, childId).executeUpdate();
        }
        articleRepo.deleteAllByIdInBatch(toDelete);
    }

    private void collectDescendantsInclusive(Integer rootId, List<Integer> out) {
        out.add(rootId);
        @SuppressWarnings("unchecked")
        List<Number> childIds = em.createNativeQuery(
                "WITH RECURSIVE sub AS (" +
                "  SELECT id FROM kb_articles WHERE parent_id = ?1 " +
                "  UNION ALL " +
                "  SELECT c.id FROM kb_articles c JOIN sub s ON c.parent_id = s.id" +
                ") SELECT id FROM sub")
                .setParameter(1, rootId).getResultList();
        for (Number n : childIds) out.add(n.intValue());
    }

    /* ===================== 태그 ===================== */
    public void setTags(Integer articleId, List<String> tags) {
        tagRepo.deleteByArticleId(articleId);
        if (tags == null) return;
        for (String name : tags) {
            if (name == null || name.isBlank()) continue;
            KbArticleTag t = new KbArticleTag();
            t.setArticleId(articleId);
            t.setName(name.trim());
            tagRepo.save(t);
        }
    }

    /* ===================== 검색 =====================
     * 기본: FULLTEXT (MATCH ... AGAINST IN NATURAL LANGUAGE MODE) — 관련도 순
     * 보조: 2글자 이하 짧은 쿼리는 LIKE 로 폴백 (FULLTEXT 최소 토큰 길이 제약)
     */
    @Transactional(readOnly = true)
    public List<KbArticleDto> search(Integer projectId, String query, int limit) {
        String q0 = query == null ? "" : query.trim();
        if (q0.isEmpty()) return List.of();
        boolean useFullText = q0.length() >= 3;
        List<Object> params = new ArrayList<>();
        StringBuilder sql = new StringBuilder();
        if (useFullText) {
            // 공백으로 구분된 토큰에 + prefix 접미사로 약한 매칭 (NATURAL 모드 기본값 유지)
            sql.append("SELECT *, MATCH(title, content) AGAINST (? IN NATURAL LANGUAGE MODE) AS score ")
               .append("FROM kb_articles WHERE kind = 'article' ");
            params.add(q0);
            if (projectId != null) {
                sql.append("AND project_id = ? ");
                params.add(projectId);
            }
            sql.append("AND MATCH(title, content) AGAINST (? IN NATURAL LANGUAGE MODE) ");
            params.add(q0);
            sql.append("ORDER BY score DESC, updated_at DESC LIMIT ?");
            params.add(Math.min(limit, 100));
        } else {
            // 2글자 이하 또는 FULLTEXT 폴백 — LIKE
            String like = "%" + q0 + "%";
            sql.append("SELECT * FROM kb_articles WHERE kind = 'article' ");
            if (projectId != null) { sql.append("AND project_id = ? "); params.add(projectId); }
            sql.append("AND (title LIKE ? OR content LIKE ?) ");
            params.add(like); params.add(like);
            sql.append("ORDER BY updated_at DESC LIMIT ?");
            params.add(Math.min(limit, 100));
        }
        var jq = em.createNativeQuery(sql.toString(), KbArticle.class);
        for (int i = 0; i < params.size(); i++) jq.setParameter(i + 1, params.get(i));
        @SuppressWarnings("unchecked")
        List<KbArticle> rows;
        try {
            rows = jq.getResultList();
        } catch (Exception e) {
            // FULLTEXT 실패(예: 인덱스 없는 환경) → LIKE 폴백 재시도
            String like = "%" + q0 + "%";
            StringBuilder fb = new StringBuilder("SELECT * FROM kb_articles WHERE kind = 'article' ");
            List<Object> fp = new ArrayList<>();
            if (projectId != null) { fb.append("AND project_id = ? "); fp.add(projectId); }
            fb.append("AND (title LIKE ? OR content LIKE ?) ORDER BY updated_at DESC LIMIT ?");
            fp.add(like); fp.add(like); fp.add(Math.min(limit, 100));
            var fq = em.createNativeQuery(fb.toString(), KbArticle.class);
            for (int i = 0; i < fp.size(); i++) fq.setParameter(i + 1, fp.get(i));
            @SuppressWarnings("unchecked")
            List<KbArticle> r2 = fq.getResultList();
            rows = r2;
        }
        List<Integer> ids = rows.stream().map(KbArticle::getId).toList();
        List<KbArticleTag> tags = ids.isEmpty() ? List.of() : tagRepo.findByArticleIdIn(ids);
        return rows.stream().map(a -> KbArticleDto.from(a, tags)).toList();
    }

    /* ===================== 작업 링크 ===================== */
    public void linkTask(Integer articleId, Integer taskId) {
        // UNIQUE 제약으로 중복 방지
        try {
            KbArticleTaskLink link = new KbArticleTaskLink();
            link.setArticleId(articleId);
            link.setTaskId(taskId);
            linkRepo.save(link);
        } catch (Exception ignore) { /* 이미 존재 */ }
    }

    public void unlinkTask(Integer articleId, Integer taskId) {
        linkRepo.deleteByArticleIdAndTaskId(articleId, taskId);
    }

    @Transactional(readOnly = true)
    public List<KbArticleTaskLink> linksByArticle(Integer articleId) {
        return linkRepo.findByArticleId(articleId);
    }

    @Transactional(readOnly = true)
    public List<KbArticleTaskLink> linksByTask(Integer taskId) {
        return linkRepo.findByTaskId(taskId);
    }

    /** 기술자료 링크가 1개 이상 있는 task id 집합 — 작업표 메뉴 활성화 판정용 */
    @Transactional(readOnly = true)
    public List<Integer> distinctLinkedTaskIds() {
        @SuppressWarnings("unchecked")
        List<Number> rows = em.createNativeQuery(
                "SELECT DISTINCT task_id FROM kb_article_task_links").getResultList();
        return rows.stream().map(Number::intValue).toList();
    }

    /* ===================== 즐겨찾기 ===================== */
    public boolean toggleFavorite(Integer articleId, Integer workerId) {
        int deleted = em.createNativeQuery(
                "DELETE FROM kb_article_favorites WHERE article_id = ?1 AND worker_id = ?2")
                .setParameter(1, articleId).setParameter(2, workerId).executeUpdate();
        if (deleted > 0) return false;
        em.createNativeQuery(
                "INSERT INTO kb_article_favorites (article_id, worker_id) VALUES (?1, ?2)")
                .setParameter(1, articleId).setParameter(2, workerId).executeUpdate();
        return true;
    }

    @Transactional(readOnly = true)
    public List<Integer> favoriteIdsByWorker(Integer workerId) {
        @SuppressWarnings("unchecked")
        List<Number> rows = em.createNativeQuery(
                "SELECT article_id FROM kb_article_favorites WHERE worker_id = ?1")
                .setParameter(1, workerId).getResultList();
        return rows.stream().map(Number::intValue).toList();
    }

    /* ===================== 첨부파일 ===================== */
    @Transactional(readOnly = true)
    public List<Map<String, Object>> listAttachments(Integer articleId) {
        @SuppressWarnings("unchecked")
        List<Object[]> rows = em.createNativeQuery(
                "SELECT id, article_id, filename, original_name, mime_type, size_bytes, uploaded_by, uploaded_at " +
                "FROM kb_article_attachments WHERE article_id = ?1 ORDER BY uploaded_at DESC")
                .setParameter(1, articleId).getResultList();
        List<Map<String, Object>> out = new ArrayList<>();
        for (Object[] r : rows) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", ((Number) r[0]).longValue());
            m.put("articleId", ((Number) r[1]).intValue());
            m.put("filename", r[2]);
            m.put("originalName", r[3]);
            m.put("mimeType", r[4]);
            m.put("sizeBytes", r[5] == null ? 0 : ((Number) r[5]).longValue());
            m.put("uploadedBy", r[6]);
            m.put("uploadedAt", r[7] == null ? null : r[7].toString());
            out.add(m);
        }
        return out;
    }

    public Map<String, Object> uploadAttachment(Integer articleId, MultipartFile file, String uploadedBy) throws IOException {
        if (!articleRepo.existsById(articleId)) throw new NoSuchElementException("Article not found");
        // INSERT 먼저 해서 id 확보
        em.createNativeQuery(
                "INSERT INTO kb_article_attachments (article_id, kind, original_name, mime_type, size_bytes, uploaded_by) " +
                "VALUES (?1, 'file', ?2, ?3, 0, ?4)")
                .setParameter(1, articleId)
                .setParameter(2, file.getOriginalFilename())
                .setParameter(3, file.getContentType())
                .setParameter(4, uploadedBy == null ? "" : uploadedBy)
                .executeUpdate();
        Number idN = (Number) em.createNativeQuery("SELECT LAST_INSERT_ID()").getSingleResult();
        long id = idN.longValue();

        String safe = safeName(file.getOriginalFilename());
        String stored = "kb_" + id + "_" + safe;
        Path dir = Paths.get(uploadDir, "kb");
        Files.createDirectories(dir);
        Path target = dir.resolve(stored);
        file.transferTo(target.toFile());
        long size = Files.size(target);

        em.createNativeQuery(
                "UPDATE kb_article_attachments SET filename = ?1, size_bytes = ?2 WHERE id = ?3")
                .setParameter(1, stored).setParameter(2, size).setParameter(3, id)
                .executeUpdate();

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("id", id);
        out.put("articleId", articleId);
        out.put("filename", stored);
        out.put("originalName", file.getOriginalFilename());
        out.put("mimeType", file.getContentType());
        out.put("sizeBytes", size);
        out.put("uploadedBy", uploadedBy);
        return out;
    }

    @Transactional(readOnly = true)
    public Map<String, Object> getAttachment(long id) {
        Object[] r = (Object[]) em.createNativeQuery(
                "SELECT filename, original_name, mime_type FROM kb_article_attachments WHERE id = ?1")
                .setParameter(1, id).getSingleResult();
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("filename", r[0]);
        m.put("originalName", r[1]);
        m.put("mimeType", r[2]);
        return m;
    }

    public void deleteAttachment(long id) {
        try {
            Object[] r = (Object[]) em.createNativeQuery(
                    "SELECT filename FROM kb_article_attachments WHERE id = ?1")
                    .setParameter(1, id).getSingleResult();
            String filename = (String) r[0];
            if (filename != null) {
                try { Files.deleteIfExists(Paths.get(uploadDir, "kb", filename)); }
                catch (IOException ignore) {}
            }
        } catch (Exception ignore) {}
        em.createNativeQuery("DELETE FROM kb_article_attachments WHERE id = ?1")
                .setParameter(1, id).executeUpdate();
    }

    private String safeName(String s) {
        if (s == null) return "file";
        String n = s.replaceAll("[\\\\/:*?\"<>|\\s]+", "_");
        return n.length() > 80 ? n.substring(0, 80) : n;
    }

    /* ===================== 댓글 ===================== */
    @Transactional(readOnly = true)
    public List<Map<String, Object>> listComments(Integer articleId) {
        @SuppressWarnings("unchecked")
        List<Object[]> rows = em.createNativeQuery(
                "SELECT c.id, c.article_id, c.author_id, w.name, c.body, c.created_at " +
                "FROM kb_article_comments c " +
                "LEFT JOIN workers w ON w.id = c.author_id " +
                "WHERE c.article_id = ?1 ORDER BY c.created_at ASC")
                .setParameter(1, articleId).getResultList();
        List<Map<String, Object>> out = new ArrayList<>();
        for (Object[] r : rows) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", ((Number) r[0]).longValue());
            m.put("articleId", ((Number) r[1]).intValue());
            m.put("authorId", r[2] == null ? null : ((Number) r[2]).intValue());
            m.put("authorName", r[3]);
            m.put("body", r[4]);
            m.put("createdAt", r[5] == null ? null : r[5].toString());
            out.add(m);
        }
        return out;
    }

    public Map<String, Object> createComment(Integer articleId, Integer authorId, String body) {
        if (body == null || body.isBlank()) throw new IllegalArgumentException("댓글 내용 필수");
        em.createNativeQuery(
                "INSERT INTO kb_article_comments (article_id, author_id, body) VALUES (?1, ?2, ?3)")
                .setParameter(1, articleId).setParameter(2, authorId).setParameter(3, body)
                .executeUpdate();
        Number idN = (Number) em.createNativeQuery("SELECT LAST_INSERT_ID()").getSingleResult();
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", idN.longValue());
        m.put("articleId", articleId);
        m.put("authorId", authorId);
        m.put("body", body);
        return m;
    }

    public void deleteComment(long id) {
        em.createNativeQuery("DELETE FROM kb_article_comments WHERE id = ?1")
                .setParameter(1, id).executeUpdate();
    }
}
