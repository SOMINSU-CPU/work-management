package com.pmtool.controller;

import com.pmtool.domain.BoardImage;
import com.pmtool.dto.BoardImageDto;
import com.pmtool.dto.BoardPostDto;
import com.pmtool.service.BoardService;
import lombok.RequiredArgsConstructor;
import org.springframework.core.io.FileSystemResource;
import org.springframework.http.*;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.nio.file.Path;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/board")
@RequiredArgsConstructor
public class BoardController {

    private final BoardService service;

    /* ── 목록 ── */
    @GetMapping
    public List<BoardPostDto> list(
            @RequestParam(required = false) String category,
            @RequestParam Integer requesterId) {
        return service.list(category, requesterId);
    }

    /* ── 상세 ── */
    @GetMapping("/{id}")
    public ResponseEntity<?> detail(@PathVariable Integer id,
                                     @RequestParam Integer requesterId) {
        try {
            return ResponseEntity.ok(service.detail(id, requesterId));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("message", e.getMessage()));
        }
    }

    /* ── 게시글 작성 ── */
    @PostMapping
    public ResponseEntity<?> create(@RequestBody Map<String, Object> body) {
        try {
            String category = (String) body.getOrDefault("category", "improvement");
            String title = (String) body.get("title");
            String content = (String) body.get("content");
            Integer authorId = (Integer) body.get("authorId");
            if (title == null || title.isBlank() || authorId == null) {
                return ResponseEntity.badRequest().body(Map.of("message", "title, authorId 필수"));
            }
            Integer id = service.createPost(category, title.trim(), content, authorId);
            return ResponseEntity.ok(Map.of("id", id));
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(Map.of("message", e.getMessage()));
        }
    }

    /* ── 게시글 수정 ── */
    @PutMapping("/{id}")
    public ResponseEntity<?> update(@PathVariable Integer id,
                                     @RequestBody Map<String, Object> body) {
        try {
            Integer requesterId = (Integer) body.get("requesterId");
            String title = (String) body.get("title");
            String content = (String) body.get("content");
            String status = (String) body.get("status");
            service.updatePost(id, title, content, status, requesterId);
            return ResponseEntity.ok(Map.of("ok", true));
        } catch (SecurityException e) {
            return ResponseEntity.status(403).body(Map.of("message", e.getMessage()));
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(Map.of("message", e.getMessage()));
        }
    }

    /* ── 게시글 삭제 ── */
    @DeleteMapping("/{id}")
    public ResponseEntity<?> delete(@PathVariable Integer id,
                                     @RequestParam Integer requesterId) {
        try {
            service.deletePost(id, requesterId);
            return ResponseEntity.ok(Map.of("ok", true));
        } catch (SecurityException e) {
            return ResponseEntity.status(403).body(Map.of("message", e.getMessage()));
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(Map.of("message", e.getMessage()));
        }
    }

    /* ── 이미지 업로드 ── */
    @PostMapping("/{postId}/images")
    public ResponseEntity<?> uploadImages(@PathVariable Integer postId,
                                           @RequestParam("files") List<MultipartFile> files,
                                           @RequestParam Integer requesterId) {
        try {
            List<BoardImageDto> result = service.uploadImages(postId, files, requesterId);
            return ResponseEntity.ok(result);
        } catch (SecurityException e) {
            return ResponseEntity.status(403).body(Map.of("message", e.getMessage()));
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(Map.of("message", e.getMessage()));
        }
    }

    /* ── 이미지 다운로드/표시 ── */
    @GetMapping("/images/{imageId}")
    public ResponseEntity<FileSystemResource> serveImage(@PathVariable Integer imageId) {
        BoardImage img = service.findImage(imageId);
        if (img == null || img.getFilename() == null) return ResponseEntity.notFound().build();
        Path p = service.resolveImagePath(img);
        FileSystemResource res = new FileSystemResource(p);
        if (!res.exists()) return ResponseEntity.notFound().build();

        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(img.getMimeType() != null
                ? MediaType.parseMediaType(img.getMimeType())
                : MediaType.APPLICATION_OCTET_STREAM);
        headers.setContentDisposition(ContentDisposition.inline()
                .filename(img.getOriginalName() != null ? img.getOriginalName() : img.getFilename()).build());
        headers.setCacheControl(CacheControl.maxAge(java.time.Duration.ofDays(30)));
        return ResponseEntity.ok().headers(headers).body(res);
    }

    /* ── 이미지 삭제 ── */
    @DeleteMapping("/images/{imageId}")
    public ResponseEntity<?> deleteImage(@PathVariable Integer imageId,
                                          @RequestParam Integer requesterId) {
        try {
            service.deleteImage(imageId, requesterId);
            return ResponseEntity.ok(Map.of("ok", true));
        } catch (SecurityException e) {
            return ResponseEntity.status(403).body(Map.of("message", e.getMessage()));
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(Map.of("message", e.getMessage()));
        }
    }

    /* ── 댓글 작성 ── */
    @PostMapping("/{postId}/comments")
    public ResponseEntity<?> addComment(@PathVariable Integer postId,
                                         @RequestBody Map<String, Object> body) {
        try {
            String content = (String) body.get("content");
            Integer authorId = (Integer) body.get("authorId");
            if (content == null || content.isBlank() || authorId == null) {
                return ResponseEntity.badRequest().body(Map.of("message", "content, authorId 필수"));
            }
            Integer id = service.addComment(postId, content.trim(), authorId);
            return ResponseEntity.ok(Map.of("id", id));
        } catch (SecurityException e) {
            return ResponseEntity.status(403).body(Map.of("message", e.getMessage()));
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(Map.of("message", e.getMessage()));
        }
    }

    /* ── 댓글 수정 ── */
    @PutMapping("/comments/{commentId}")
    public ResponseEntity<?> updateComment(@PathVariable Integer commentId,
                                            @RequestBody Map<String, Object> body) {
        try {
            String content = (String) body.get("content");
            Integer requesterId = (Integer) body.get("requesterId");
            if (content == null || content.isBlank() || requesterId == null) {
                return ResponseEntity.badRequest().body(Map.of("message", "content, requesterId 필수"));
            }
            service.updateComment(commentId, content.trim(), requesterId);
            return ResponseEntity.ok(Map.of("ok", true));
        } catch (SecurityException e) {
            return ResponseEntity.status(403).body(Map.of("message", e.getMessage()));
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(Map.of("message", e.getMessage()));
        }
    }

    /* ── 댓글 삭제 ── */
    @DeleteMapping("/comments/{commentId}")
    public ResponseEntity<?> deleteComment(@PathVariable Integer commentId,
                                            @RequestParam Integer requesterId) {
        try {
            service.deleteComment(commentId, requesterId);
            return ResponseEntity.ok(Map.of("ok", true));
        } catch (SecurityException e) {
            return ResponseEntity.status(403).body(Map.of("message", e.getMessage()));
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(Map.of("message", e.getMessage()));
        }
    }
}
