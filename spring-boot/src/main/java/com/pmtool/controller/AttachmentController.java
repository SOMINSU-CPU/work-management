package com.pmtool.controller;

import com.pmtool.domain.TaskAttachment;
import com.pmtool.dto.AttachmentDto;
import com.pmtool.service.AttachmentService;
import lombok.RequiredArgsConstructor;
import org.springframework.core.io.FileSystemResource;
import org.springframework.http.*;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import jakarta.servlet.http.HttpServletRequest;
import java.io.IOException;
import java.nio.file.Path;
import java.util.*;

@RestController
@RequestMapping("/api")
@RequiredArgsConstructor
public class AttachmentController {

    private final AttachmentService service;

    @GetMapping("/tasks/{taskId}/attachments")
    public List<AttachmentDto> list(@PathVariable Integer taskId) {
        return service.list(taskId);
    }

    /**
     * 다중 블록 게시물 업로드.
     *  - files 배열: 각 블록의 파일 (없는 블록은 빈 파트)
     *  - descriptions 배열: 각 블록의 설명 (files 배열과 동일 인덱스)
     *  - 클라이언트는 텍스트 전용 블록은 빈 파일(0 바이트) 을 보내거나 파일 인덱스를 건너뛰도록 orders 를 함께 사용 가능.
     *
     *  단순화: files[i] 가 비어있고 descriptions[i] 에 내용이 있으면 텍스트 전용 블록으로 저장.
     */
    /**
     * 다중 블록 게시물 업로드.
     * descriptions 는 @RequestParam 대신 HttpServletRequest.getParameterValues() 사용
     * → 콤마(,) 등 특수문자가 리스트 구분자로 분리되는 Spring 기본 동작 방지
     */
    @PostMapping(value = "/tasks/{taskId}/attachments/post", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public List<AttachmentDto> uploadMultiBlock(
            @PathVariable Integer taskId,
            @RequestPart(value = "files",      required = false) List<MultipartFile> files,
            @RequestParam(name = "uploaded_by", required = false) String uploadedBy,
            HttpServletRequest request
    ) throws IOException {
        String[] rawDescs = request.getParameterValues("descriptions");
        List<String> descriptions = rawDescs != null ? Arrays.asList(rawDescs) : List.of();
        return service.uploadMultiBlockPost(taskId, files, descriptions, uploadedBy);
    }

    /**
     * [레거시] 단일 블록 통합 게시물 업로드 (multipart/form-data).
     * 파일 없이 설명/링크만 보낼 수도 있고(file 필드 생략), 파일과 함께 보낼 수도 있음.
     */
    @PostMapping(value = "/tasks/{taskId}/attachments", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public AttachmentDto uploadFile(@PathVariable Integer taskId,
                                      @RequestPart(value = "file", required = false) MultipartFile file,
                                      @RequestParam(required = false) String title,
                                      @RequestParam(name = "description", required = false) String description,
                                      @RequestParam(name = "linkUrl",     required = false) String linkUrl,
                                      @RequestParam(name = "uploaded_by", required = false) String uploadedBy
    ) throws IOException {
        boolean isPost = (description != null) || (linkUrl != null);
        if (isPost) {
            return service.uploadPost(taskId, file, description, linkUrl, uploadedBy);
        }
        if (file == null) {
            throw new IllegalArgumentException("file 또는 description/linkUrl 중 최소 하나는 필수입니다.");
        }
        return service.uploadFile(taskId, file, title, uploadedBy);
    }

    /** 텍스트/노트/링크형 또는 post (application/json) */
    @PostMapping(value = "/tasks/{taskId}/attachments", consumes = MediaType.APPLICATION_JSON_VALUE)
    public AttachmentDto uploadText(@PathVariable Integer taskId,
                                      @RequestBody Map<String, String> body) {
        String kind = body.getOrDefault("kind", "note");
        if ("post".equals(kind)) {
            try {
                return service.uploadPost(taskId, null,
                        body.get("description"), body.get("linkUrl"), body.get("uploadedBy"));
            } catch (IOException e) {
                throw new RuntimeException(e);
            }
        }
        return service.uploadText(
                taskId,
                kind,
                body.get("title"),
                body.get("textContent"),
                body.get("uploadedBy")
        );
    }

    @GetMapping("/attachments/{id}/download")
    public ResponseEntity<FileSystemResource> download(@PathVariable Long id) {
        TaskAttachment a = service.find(id);
        if (a == null || a.getFilename() == null) return ResponseEntity.notFound().build();
        Path p = service.resolveStoredPath(a);
        FileSystemResource res = new FileSystemResource(p);
        if (!res.exists()) return ResponseEntity.notFound().build();

        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(a.getMimeType() != null
                ? MediaType.parseMediaType(a.getMimeType())
                : MediaType.APPLICATION_OCTET_STREAM);
        headers.setContentDisposition(ContentDisposition.inline()
                .filename(a.getOriginalName() == null ? a.getFilename() : a.getOriginalName()).build());
        return ResponseEntity.ok().headers(headers).body(res);
    }

    @PutMapping("/attachments/{id}")
    public Map<String, Object> update(@PathVariable Long id, @RequestBody Map<String, String> body) {
        String kind = body.get("kind");
        if ("post".equals(kind)) {
            service.updatePost(id, body.get("description"), body.get("linkUrl"));
        } else if ("post-block".equals(kind)) {
            service.updateBlockText(id, body.get("textContent"));
        } else {
            service.updateText(id, body.getOrDefault("title", ""), body.getOrDefault("textContent", ""));
        }
        return Map.of("ok", true);
    }

    /** 블록의 파일만 삭제 (블록 자체는 텍스트 전용으로 유지) */
    @DeleteMapping("/attachments/{id}/file")
    public Map<String, Object> deleteFile(@PathVariable Long id) {
        service.deleteFile(id);
        return Map.of("ok", true);
    }

    @DeleteMapping("/attachments/{id}")
    public Map<String, Object> delete(@PathVariable Long id) {
        service.delete(id);
        return Map.of("ok", true);
    }

    @GetMapping("/attachments/counts")
    public Map<String, Long> counts() {
        return service.counts();
    }
}
