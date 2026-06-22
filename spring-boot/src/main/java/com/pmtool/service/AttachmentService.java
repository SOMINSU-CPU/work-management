package com.pmtool.service;

import com.pmtool.domain.TaskAttachment;
import com.pmtool.dto.AttachmentDto;
import com.pmtool.repository.TaskAttachmentRepository;
import com.pmtool.repository.TaskRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.nio.file.*;
import java.util.*;

@Service
@RequiredArgsConstructor
@Transactional
public class AttachmentService {

    private final TaskAttachmentRepository repo;
    private final TaskRepository taskRepo;

    @Value("${pmtool.upload-dir}")
    private String uploadDir;

    @Transactional(readOnly = true)
    public List<AttachmentDto> list(Integer taskId) {
        return repo.findByTaskIdOrderByUploadedAtDesc(taskId).stream()
                .map(AttachmentDto::from).toList();
    }

    public AttachmentDto uploadFile(Integer taskId, MultipartFile file,
                                     String title, String uploadedBy) throws IOException {
        if (!taskRepo.existsById(taskId)) throw new NoSuchElementException("Task not found: " + taskId);

        String kind = detectKind(file.getContentType(), file.getOriginalFilename());
        TaskAttachment a = new TaskAttachment();
        a.setTaskId(taskId);
        a.setKind(kind);
        a.setTitle(title == null || title.isBlank() ? file.getOriginalFilename() : title);
        a.setOriginalName(file.getOriginalFilename());
        a.setMimeType(file.getContentType());
        a.setSizeBytes(0L);
        a.setUploadedBy(uploadedBy == null ? "" : uploadedBy);
        repo.save(a);

        String safeName = safe(file.getOriginalFilename());
        String stored = a.getId() + "_" + safeName;

        Path dir = Paths.get(uploadDir);
        Files.createDirectories(dir);
        Path target = dir.resolve(stored);
        file.transferTo(target.toFile());
        long size = Files.size(target);

        a.setFilename(stored);
        a.setSizeBytes(size);
        repo.save(a);

        return AttachmentDto.from(a);
    }

    /**
     * 다중 블록 게시물 업로드 —
     *   블록마다 파일(선택) + 설명(선택) 을 가지며, 모두 같은 post_group_id 로 묶임.
     *
     * @param descriptions 각 블록의 설명 (blocks.length 와 동일한 인덱스)
     * @param files        각 블록의 파일 (null 이면 텍스트 전용 블록)
     */
    public List<AttachmentDto> uploadMultiBlockPost(
            Integer taskId,
            List<MultipartFile> files,
            List<String> descriptions,
            String uploadedBy) throws IOException {

        if (!taskRepo.existsById(taskId)) throw new NoSuchElementException("Task not found: " + taskId);

        int n = Math.max(files == null ? 0 : files.size(),
                         descriptions == null ? 0 : descriptions.size());
        if (n == 0) throw new IllegalArgumentException("최소 1개 이상의 블록이 필요합니다.");

        // post_group_id = 첫 저장된 row 의 id 를 사용. 그룹 id 를 먼저 결정하기 위해
        // 간단히 timestamp 기반 ID 사용 (DB 시퀀스 없이 고유성 보장)
        long postGroupId = System.currentTimeMillis() * 1000L
                           + (long)(Math.random() * 1000);

        List<AttachmentDto> result = new ArrayList<>();
        for (int i = 0; i < n; i++) {
            MultipartFile f = (files != null && i < files.size()) ? files.get(i) : null;
            String desc = (descriptions != null && i < descriptions.size()) ? descriptions.get(i) : "";
            if ((f == null || f.isEmpty()) && (desc == null || desc.isBlank())) continue;

            result.add(saveOneBlock(taskId, f, desc, uploadedBy, postGroupId, i));
        }
        if (result.isEmpty()) throw new IllegalArgumentException("모든 블록이 비어있습니다.");
        return result;
    }

    private AttachmentDto saveOneBlock(Integer taskId, MultipartFile file, String description,
                                        String uploadedBy, Long postGroupId, int order) throws IOException {
        String desc = description == null ? "" : description;

        String title;
        if (!desc.isBlank()) {
            String first = desc.strip().split("\\r?\\n", 2)[0];
            title = first.length() > 60 ? first.substring(0, 60) + "..." : first;
        } else if (file != null && file.getOriginalFilename() != null && !file.getOriginalFilename().isBlank()) {
            title = file.getOriginalFilename();
        } else {
            title = "블록 " + (order + 1);
        }

        String kind = "post";
        if (file != null && !file.isEmpty()) {
            String detected = detectKind(file.getContentType(), file.getOriginalFilename());
            // image/document 는 그대로, 그 외 파일도 post 로 태깅 (렌더링은 mimeType 기준)
            if ("image".equals(detected)) kind = "post-image";
            else kind = "post-file";
        } else {
            kind = "post-text";
        }

        TaskAttachment a = new TaskAttachment();
        a.setTaskId(taskId);
        a.setKind(kind);
        a.setTitle(title);
        a.setTextContent(desc);  // 단순 텍스트 (JSON 아님)
        a.setUploadedBy(uploadedBy == null ? "" : uploadedBy);
        a.setPostGroupId(postGroupId);
        a.setBlockOrder(order);
        a.setSizeBytes(0L);
        repo.save(a);

        if (file != null && !file.isEmpty()) {
            a.setOriginalName(file.getOriginalFilename());
            a.setMimeType(file.getContentType());

            String safeName = safe(file.getOriginalFilename());
            String stored = a.getId() + "_" + safeName;

            Path dir = Paths.get(uploadDir);
            Files.createDirectories(dir);
            Path target = dir.resolve(stored);
            file.transferTo(target.toFile());

            a.setFilename(stored);
            a.setSizeBytes(Files.size(target));
            repo.save(a);
        }
        return AttachmentDto.from(a);
    }

    /**
     * [레거시] 통합 게시물 업로드 — 파일(선택) + 설명 텍스트(선택) + 링크(선택) 를 하나의 레코드로 저장.
     * kind = "post", textContent = JSON `{"desc":"...","link":"..."}`.
     */
    public AttachmentDto uploadPost(Integer taskId, MultipartFile file,
                                     String description, String linkUrl,
                                     String uploadedBy) throws IOException {
        if (!taskRepo.existsById(taskId)) throw new NoSuchElementException("Task not found: " + taskId);

        String desc = description == null ? "" : description;
        String link = linkUrl == null ? "" : linkUrl.trim();

        // 제목 자동 산출: 설명 첫 줄 → 파일명 → 링크 → 기본값
        String title;
        if (!desc.isBlank()) {
            String first = desc.strip().split("\\r?\\n", 2)[0];
            title = first.length() > 60 ? first.substring(0, 60) + "..." : first;
        } else if (file != null && file.getOriginalFilename() != null && !file.getOriginalFilename().isBlank()) {
            title = file.getOriginalFilename();
        } else if (!link.isBlank()) {
            title = link;
        } else {
            title = "게시물";
        }

        TaskAttachment a = new TaskAttachment();
        a.setTaskId(taskId);
        a.setKind("post");
        a.setTitle(title);
        a.setTextContent(toJson(desc, link));
        a.setUploadedBy(uploadedBy == null ? "" : uploadedBy);
        a.setSizeBytes(0L);
        repo.save(a);

        if (file != null && !file.isEmpty()) {
            a.setOriginalName(file.getOriginalFilename());
            a.setMimeType(file.getContentType());

            String safeName = safe(file.getOriginalFilename());
            String stored = a.getId() + "_" + safeName;

            Path dir = Paths.get(uploadDir);
            Files.createDirectories(dir);
            Path target = dir.resolve(stored);
            file.transferTo(target.toFile());

            a.setFilename(stored);
            a.setSizeBytes(Files.size(target));
            repo.save(a);
        }

        return AttachmentDto.from(a);
    }

    private String toJson(String desc, String link) {
        return "{\"desc\":" + jsonEscape(desc) + ",\"link\":" + jsonEscape(link) + "}";
    }

    private String jsonEscape(String s) {
        if (s == null) return "\"\"";
        StringBuilder sb = new StringBuilder("\"");
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            switch (c) {
                case '"':  sb.append("\\\""); break;
                case '\\': sb.append("\\\\"); break;
                case '\n': sb.append("\\n");  break;
                case '\r': sb.append("\\r");  break;
                case '\t': sb.append("\\t");  break;
                default:
                    if (c < 0x20) sb.append(String.format("\\u%04x", (int) c));
                    else sb.append(c);
            }
        }
        sb.append('"');
        return sb.toString();
    }

    public AttachmentDto uploadText(Integer taskId, String kind, String title,
                                     String textContent, String uploadedBy) {
        if (!taskRepo.existsById(taskId)) throw new NoSuchElementException("Task not found: " + taskId);
        if (!"note".equals(kind) && !"link".equals(kind)) kind = "note";
        TaskAttachment a = new TaskAttachment();
        a.setTaskId(taskId);
        a.setKind(kind);
        a.setTitle(title == null || title.isBlank() ? "제목 없음" : title);
        a.setTextContent(textContent == null ? "" : textContent);
        a.setUploadedBy(uploadedBy == null ? "" : uploadedBy);
        repo.save(a);
        return AttachmentDto.from(a);
    }

    public void updateText(Long id, String title, String textContent) {
        TaskAttachment a = repo.findById(id).orElseThrow();
        a.setTitle(title);
        a.setTextContent(textContent);
        repo.save(a);
    }

    /** 다중 블록 게시물의 개별 블록 텍스트 수정 — 제목 자동 재산출 */
    public void updateBlockText(Long id, String textContent) {
        TaskAttachment a = repo.findById(id).orElseThrow();
        String text = textContent == null ? "" : textContent;
        a.setTextContent(text);
        if (!text.isBlank()) {
            String first = text.strip().split("\\r?\\n", 2)[0];
            a.setTitle(first.length() > 60 ? first.substring(0, 60) + "..." : first);
        }
        repo.save(a);
    }

    /** post 형식 게시물 업데이트 — desc/link 필드만으로 수정 */
    public void updatePost(Long id, String description, String linkUrl) {
        TaskAttachment a = repo.findById(id).orElseThrow();
        String desc = description == null ? "" : description;
        String link = linkUrl == null ? "" : linkUrl.trim();
        a.setTextContent(toJson(desc, link));
        // 제목 재산출 (파일이 없는 경우에만 설명/링크 기반)
        if (a.getFilename() == null || a.getFilename().isBlank()) {
            String title;
            if (!desc.isBlank()) {
                String first = desc.strip().split("\\r?\\n", 2)[0];
                title = first.length() > 60 ? first.substring(0, 60) + "..." : first;
            } else if (!link.isBlank()) {
                title = link;
            } else {
                title = "게시물";
            }
            a.setTitle(title);
        }
        repo.save(a);
    }

    /** 블록의 첨부 파일만 삭제 — 블록은 텍스트 전용(post-text)으로 변경 */
    public void deleteFile(Long id) {
        TaskAttachment a = repo.findById(id).orElse(null);
        if (a == null) return;
        if (a.getFilename() != null && !a.getFilename().isBlank()) {
            try { Files.deleteIfExists(Paths.get(uploadDir, a.getFilename())); }
            catch (IOException ignore) {}
        }
        a.setFilename(null);
        a.setOriginalName(null);
        a.setMimeType(null);
        a.setSizeBytes(0L);
        a.setKind("post-text");
        repo.save(a);
    }

    public void delete(Long id) {
        TaskAttachment a = repo.findById(id).orElse(null);
        if (a == null) return;
        if (a.getFilename() != null && !a.getFilename().isBlank()) {
            try { Files.deleteIfExists(Paths.get(uploadDir, a.getFilename())); }
            catch (IOException ignore) {}
        }
        repo.deleteById(id);
    }

    public Path resolveStoredPath(TaskAttachment a) {
        return Paths.get(uploadDir, a.getFilename());
    }

    public TaskAttachment find(Long id) {
        return repo.findById(id).orElse(null);
    }

    @Transactional(readOnly = true)
    public Map<String, Long> counts() {
        Map<String, Long> out = new LinkedHashMap<>();
        for (Object[] row : repo.countByTask()) {
            out.put(String.valueOf(row[0]), ((Number) row[1]).longValue());
        }
        return out;
    }

    private String detectKind(String mime, String filename) {
        String m = mime == null ? "" : mime.toLowerCase();
        if (m.startsWith("image/")) return "image";
        String f = filename == null ? "" : filename.toLowerCase();
        if (m.equals("application/pdf") ||
            f.endsWith(".pdf") || f.endsWith(".doc") || f.endsWith(".docx") ||
            f.endsWith(".xls") || f.endsWith(".xlsx") || f.endsWith(".ppt") ||
            f.endsWith(".pptx") || f.endsWith(".dwg") || f.endsWith(".dxf"))
            return "document";
        return "file";
    }

    private String safe(String name) {
        if (name == null) return "file";
        StringBuilder sb = new StringBuilder();
        for (char c : name.toCharArray()) {
            if (Character.isLetterOrDigit(c) || c == '.' || c == '_' || c == '-') sb.append(c);
        }
        String s = sb.toString();
        if (s.length() > 120) s = s.substring(0, 120);
        return s.isEmpty() ? "file" : s;
    }
}
