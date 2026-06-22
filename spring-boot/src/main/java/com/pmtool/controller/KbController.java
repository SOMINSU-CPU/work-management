package com.pmtool.controller;

import com.pmtool.domain.KbArticle;
import com.pmtool.domain.KbProject;
import com.pmtool.dto.KbArticleDto;
import com.pmtool.service.KbService;
import lombok.RequiredArgsConstructor;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.nio.file.Paths;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/kb")
@RequiredArgsConstructor
public class KbController {

    private final KbService service;

    /* ===================== 프로젝트 ===================== */
    @GetMapping("/projects")
    public List<KbProject> listProjects() {
        return service.listProjects();
    }

    @PostMapping("/projects")
    public KbProject createProject(@RequestBody KbProject body) {
        return service.createProject(body);
    }

    @PutMapping("/projects/{id}")
    public KbProject updateProject(@PathVariable Integer id, @RequestBody KbProject body) {
        return service.updateProject(id, body);
    }

    @DeleteMapping("/projects/{id}")
    public Map<String, Object> deleteProject(@PathVariable Integer id) {
        service.deleteProject(id);
        return Map.of("ok", true);
    }

    /* ===================== 문서 ===================== */
    @GetMapping("/articles/tree")
    public List<KbArticleDto> tree(@RequestParam("projectId") Integer projectId) {
        return service.tree(projectId);
    }

    @GetMapping("/articles/{id}")
    public KbArticleDto get(@PathVariable Integer id) {
        return service.get(id);
    }

    /** refCode(예: GEN-A-21) 로 자료 찾기 — 공유 링크 진입용 */
    @GetMapping("/articles/by-ref/{ref}")
    public KbArticleDto getByRef(@PathVariable("ref") String ref) {
        return service.findByRefCode(ref);
    }

    @PostMapping("/articles")
    public KbArticleDto create(@RequestBody Map<String, Object> body) {
        Integer projectId = ((Number) body.get("projectId")).intValue();
        Integer userId = body.get("userId") == null ? null : ((Number) body.get("userId")).intValue();
        KbArticle a = new KbArticle();
        if (body.get("parentId") != null) a.setParentId(((Number) body.get("parentId")).intValue());
        if (body.get("kind") != null) a.setKind(String.valueOf(body.get("kind")));
        if (body.get("title") != null) a.setTitle(String.valueOf(body.get("title")));
        if (body.get("content") != null) a.setContent(String.valueOf(body.get("content")));
        if (body.get("visibility") != null) a.setVisibility(String.valueOf(body.get("visibility")));
        if (body.get("visibilityOrgId") != null) a.setVisibilityOrgId(((Number) body.get("visibilityOrgId")).intValue());
        if (body.get("sortOrder") != null) a.setSortOrder(((Number) body.get("sortOrder")).intValue());
        KbArticle saved = service.create(projectId, a, userId);
        return KbArticleDto.from(saved, List.of());
    }

    @PutMapping("/articles/{id}")
    public KbArticleDto update(@PathVariable Integer id, @RequestBody Map<String, Object> body) {
        Integer userId = body.get("userId") == null ? null : ((Number) body.get("userId")).intValue();
        KbArticle patch = new KbArticle();
        if (body.get("title") != null) patch.setTitle(String.valueOf(body.get("title")));
        if (body.containsKey("content")) patch.setContent(body.get("content") == null ? null : String.valueOf(body.get("content")));
        if (body.get("visibility") != null) patch.setVisibility(String.valueOf(body.get("visibility")));
        if (body.get("visibilityOrgId") != null) patch.setVisibilityOrgId(((Number) body.get("visibilityOrgId")).intValue());
        if (body.get("kind") != null) patch.setKind(String.valueOf(body.get("kind")));
        if (body.get("parentId") != null) patch.setParentId(((Number) body.get("parentId")).intValue());
        KbArticle saved = service.update(id, patch, userId);
        @SuppressWarnings("unchecked")
        List<String> tags = (List<String>) body.get("tags");
        if (tags != null) service.setTags(id, tags);
        return service.get(id);
    }

    @PatchMapping("/articles/{id}/draft")
    public Map<String, Object> saveDraft(@PathVariable Integer id, @RequestBody Map<String, Object> body) {
        String draft = body.get("draftContent") == null ? "" : String.valueOf(body.get("draftContent"));
        Integer userId = body.get("userId") == null ? null : ((Number) body.get("userId")).intValue();
        KbArticle a = service.saveDraft(id, draft, userId);
        return Map.of("ok", true, "draftUpdatedAt", a.getDraftUpdatedAt() == null ? null : a.getDraftUpdatedAt().toString());
    }

    @DeleteMapping("/articles/{id}/draft")
    public Map<String, Object> discardDraft(@PathVariable Integer id) {
        service.discardDraft(id);
        return Map.of("ok", true);
    }

    @PostMapping("/articles/{id}/move")
    public Map<String, Object> move(@PathVariable Integer id, @RequestBody Map<String, Object> body) {
        Integer parentId = body.get("parentId") == null ? null : ((Number) body.get("parentId")).intValue();
        Integer sortOrder = body.get("sortOrder") == null ? null : ((Number) body.get("sortOrder")).intValue();
        service.move(id, parentId, sortOrder);
        return Map.of("ok", true);
    }

    @DeleteMapping("/articles/{id}")
    public Map<String, Object> delete(@PathVariable Integer id) {
        service.delete(id);
        return Map.of("ok", true);
    }

    @PostMapping("/articles/{id}/tags")
    public Map<String, Object> setTags(@PathVariable Integer id, @RequestBody Map<String, Object> body) {
        @SuppressWarnings("unchecked")
        List<String> tags = (List<String>) body.get("tags");
        service.setTags(id, tags == null ? List.of() : tags);
        return Map.of("ok", true);
    }

    /* ===================== 검색 ===================== */
    @GetMapping("/articles/search")
    public List<KbArticleDto> search(
            @RequestParam(required = false) Integer projectId,
            @RequestParam(required = false, defaultValue = "") String q,
            @RequestParam(required = false, defaultValue = "30") Integer limit) {
        if (q == null || q.isBlank()) return List.of();
        return service.search(projectId, q, limit);
    }

    /* ===================== 작업 링크 ===================== */
    @PostMapping("/articles/{id}/task-links")
    public Map<String, Object> linkTask(@PathVariable Integer id, @RequestBody Map<String, Object> body) {
        Integer taskId = ((Number) body.get("taskId")).intValue();
        service.linkTask(id, taskId);
        return Map.of("ok", true);
    }

    @DeleteMapping("/articles/{id}/task-links/{taskId}")
    public Map<String, Object> unlinkTask(@PathVariable Integer id, @PathVariable Integer taskId) {
        service.unlinkTask(id, taskId);
        return Map.of("ok", true);
    }

    @GetMapping("/articles/{id}/task-links")
    public List<Map<String, Object>> articleTaskLinks(@PathVariable Integer id) {
        return service.linksByArticle(id).stream().map(l -> {
            Map<String, Object> m = new java.util.LinkedHashMap<>();
            m.put("id", l.getId());
            m.put("articleId", l.getArticleId());
            m.put("taskId", l.getTaskId());
            return m;
        }).toList();
    }

    @GetMapping("/task-links")
    public List<Map<String, Object>> taskArticleLinks(@RequestParam Integer taskId) {
        return service.linksByTask(taskId).stream().map(l -> {
            Map<String, Object> m = new java.util.LinkedHashMap<>();
            m.put("id", l.getId());
            m.put("articleId", l.getArticleId());
            m.put("taskId", l.getTaskId());
            return m;
        }).toList();
    }

    /** 기술자료 링크가 **1개 이상** 존재하는 task ID 목록 (경량 조회 — 작업표 ⋯ 메뉴 활성화 판정용) */
    @GetMapping("/task-links/task-ids")
    public Map<String, Object> linkedTaskIds() {
        return Map.of("taskIds", service.distinctLinkedTaskIds());
    }

    /* ===================== 즐겨찾기 ===================== */
    @PostMapping("/articles/{id}/favorite")
    public Map<String, Object> toggleFav(@PathVariable Integer id, @RequestBody Map<String, Object> body) {
        Integer workerId = ((Number) body.get("workerId")).intValue();
        boolean added = service.toggleFavorite(id, workerId);
        return Map.of("ok", true, "favorited", added);
    }

    @GetMapping("/favorites")
    public List<Integer> favoritesByWorker(@RequestParam Integer workerId) {
        return service.favoriteIdsByWorker(workerId);
    }

    /* ===================== Export ===================== */
    @GetMapping("/articles/{id}/export/md")
    public ResponseEntity<String> exportMarkdown(@PathVariable Integer id) {
        KbArticleDto a = service.get(id);
        String md = "# " + a.title() + "\n\n" + (a.content() == null ? "" : a.content());
        return ResponseEntity.ok()
                .header("Content-Type", "text/markdown; charset=utf-8")
                .header("Content-Disposition", "attachment; filename=\"" + a.refCode() + ".md\"")
                .body(md);
    }

    /* ===================== 첨부파일 ===================== */
    @GetMapping("/articles/{id}/attachments")
    public List<Map<String, Object>> listAttachments(@PathVariable Integer id) {
        return service.listAttachments(id);
    }

    @PostMapping("/articles/{id}/attachments")
    public Map<String, Object> uploadAttachment(
            @PathVariable Integer id,
            @RequestParam("file") MultipartFile file,
            @RequestParam(value = "uploadedBy", required = false) String uploadedBy
    ) throws IOException {
        return service.uploadAttachment(id, file, uploadedBy);
    }

    @GetMapping("/attachments/{id}/download")
    public ResponseEntity<Resource> downloadAttachment(@PathVariable long id,
                                                        @org.springframework.beans.factory.annotation.Value("${pmtool.upload-dir}") String uploadDir) {
        Map<String, Object> a = service.getAttachment(id);
        String filename = (String) a.get("filename");
        String origName = (String) a.get("originalName");
        String mime = (String) a.get("mimeType");
        Resource r = new FileSystemResource(Paths.get(uploadDir, "kb", filename).toFile());
        String encoded = java.net.URLEncoder.encode(origName == null ? "file" : origName, java.nio.charset.StandardCharsets.UTF_8).replace("+", "%20");
        return ResponseEntity.ok()
                .contentType(mime != null ? MediaType.parseMediaType(mime) : MediaType.APPLICATION_OCTET_STREAM)
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename*=UTF-8''" + encoded)
                .body(r);
    }

    @DeleteMapping("/attachments/{id}")
    public Map<String, Object> deleteAttachment(@PathVariable long id) {
        service.deleteAttachment(id);
        return Map.of("ok", true);
    }

    /* ===================== 댓글 ===================== */
    @GetMapping("/articles/{id}/comments")
    public List<Map<String, Object>> listComments(@PathVariable Integer id) {
        return service.listComments(id);
    }

    @PostMapping("/articles/{id}/comments")
    public Map<String, Object> createComment(@PathVariable Integer id, @RequestBody Map<String, Object> body) {
        Integer authorId = body.get("authorId") == null ? null : ((Number) body.get("authorId")).intValue();
        String text = (String) body.get("body");
        return service.createComment(id, authorId, text);
    }

    @DeleteMapping("/comments/{id}")
    public Map<String, Object> deleteComment(@PathVariable long id) {
        service.deleteComment(id);
        return Map.of("ok", true);
    }

    /* ===================== 변경 이력 (버전) ===================== */
    @GetMapping("/articles/{id}/versions")
    public List<Map<String, Object>> listVersions(@PathVariable Integer id) {
        return service.listVersions(id);
    }

    @GetMapping("/versions/{id}")
    public Map<String, Object> getVersion(@PathVariable long id) {
        return service.getVersion(id);
    }

    @PostMapping("/versions/{id}/restore")
    public Map<String, Object> restoreVersion(@PathVariable long id, @RequestBody(required = false) Map<String, Object> body) {
        Integer userId = null;
        if (body != null && body.get("userId") != null) userId = ((Number) body.get("userId")).intValue();
        var a = service.restoreVersion(id, userId);
        return Map.of("ok", true, "articleId", a.getId());
    }
}
