package com.pmtool.service;

import com.pmtool.domain.BoardComment;
import com.pmtool.domain.BoardImage;
import com.pmtool.domain.BoardPost;
import com.pmtool.domain.Worker;
import com.pmtool.dto.BoardCommentDto;
import com.pmtool.dto.BoardImageDto;
import com.pmtool.dto.BoardPostDto;
import com.pmtool.repository.BoardCommentRepository;
import com.pmtool.repository.BoardImageRepository;
import com.pmtool.repository.BoardPostRepository;
import com.pmtool.repository.WorkerRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

@Service
@RequiredArgsConstructor
@Transactional
public class BoardService {

    private final BoardPostRepository postRepo;
    private final BoardCommentRepository commentRepo;
    private final BoardImageRepository imageRepo;
    private final WorkerRepository workerRepo;

    @Value("${pmtool.upload-dir:./uploads}")
    private String uploadDir;

    /* ──────── 목록 ──────── */
    @Transactional(readOnly = true)
    public List<BoardPostDto> list(String category, Integer requesterId) {
        Map<Integer, Integer> countMap = new HashMap<>();
        for (Object[] row : commentRepo.countByPost()) {
            countMap.put((Integer) row[0], ((Long) row[1]).intValue());
        }
        // 이미지 수 집계
        Map<Integer, Integer> imgCountMap = new HashMap<>();
        for (Object[] row : imageRepo.findAll().stream()
                .collect(java.util.stream.Collectors.groupingBy(BoardImage::getPostId, java.util.stream.Collectors.counting()))
                .entrySet().stream().map(e -> new Object[]{e.getKey(), e.getValue()}).toList()) {
            imgCountMap.put((Integer) row[0], ((Long) row[1]).intValue());
        }

        List<BoardPost> posts = (category == null || category.isBlank())
                ? postRepo.findAllDesc()
                : postRepo.findByCategoryDesc(category);

        return posts.stream()
                .map(p -> BoardPostDto.fromList(p, countMap.getOrDefault(p.getId(), 0),
                        imgCountMap.getOrDefault(p.getId(), 0), requesterId))
                .toList();
    }

    /* ──────── 상세 ──────── */
    @Transactional(readOnly = true)
    public BoardPostDto detail(Integer id, Integer requesterId) {
        BoardPost p = postRepo.findById(id)
                .orElseThrow(() -> new IllegalArgumentException("Post not found: " + id));
        List<BoardComment> comments = commentRepo.findByPostIdOrderByCreatedAtAsc(id);

        Map<Integer, Boolean> adminMap = new HashMap<>();
        for (BoardComment c : comments) {
            adminMap.computeIfAbsent(c.getAuthorId(), aid -> {
                Worker w = workerRepo.findById(aid).orElse(null);
                if (w == null) return false;
                String role = w.getRole();
                String authRole = w.getAuthRole();
                return "admin".equals(authRole)
                        || "Admin".equals(role) || "관리자".equals(role) || "대표이사".equals(role);
            });
        }

        List<BoardCommentDto> commentDtos = comments.stream()
                .map(c -> BoardCommentDto.from(c, requesterId, adminMap.getOrDefault(c.getAuthorId(), false)))
                .toList();

        List<BoardImageDto> imageDtos = imageRepo.findByPostIdOrderByIdAsc(id).stream()
                .map(BoardImageDto::from).toList();

        return BoardPostDto.fromDetail(p, commentDtos, imageDtos, requesterId);
    }

    /* ──────── 생성 ──────── */
    public Integer createPost(String category, String title, String content, Integer authorId) {
        BoardPost p = new BoardPost();
        p.setCategory(category == null ? "improvement" : category);
        p.setTitle(title);
        p.setContent(content);
        p.setAuthorId(authorId);
        p.setStatus("open");
        return postRepo.save(p).getId();
    }

    /* ──────── 수정 (작성자만) ──────── */
    public void updatePost(Integer id, String title, String content, String status, Integer requesterId) {
        BoardPost p = postRepo.findById(id)
                .orElseThrow(() -> new IllegalArgumentException("Post not found: " + id));
        if (!p.getAuthorId().equals(requesterId)) {
            throw new SecurityException("작성자만 수정할 수 있습니다.");
        }
        if (title != null) p.setTitle(title);
        if (content != null) p.setContent(content);
        if (status != null) p.setStatus(status);
        postRepo.save(p);
    }

    /* ──────── 삭제 (작성자 + 관리자) ──────── */
    public void deletePost(Integer id, Integer requesterId) {
        BoardPost p = postRepo.findById(id)
                .orElseThrow(() -> new IllegalArgumentException("Post not found: " + id));
        if (!p.getAuthorId().equals(requesterId) && !isAdminUser(requesterId)) {
            throw new SecurityException("작성자 또는 관리자만 삭제할 수 있습니다.");
        }
        // 이미지 파일 삭제
        for (BoardImage img : imageRepo.findByPostIdOrderByIdAsc(id)) {
            try { Files.deleteIfExists(Paths.get(uploadDir, img.getFilename())); } catch (IOException ignored) {}
        }
        postRepo.deleteById(id); // CASCADE로 images, comments 자동 삭제
    }

    /* ──────── 이미지 업로드 ──────── */
    public List<BoardImageDto> uploadImages(Integer postId, List<MultipartFile> files, Integer requesterId) throws IOException {
        BoardPost p = postRepo.findById(postId)
                .orElseThrow(() -> new IllegalArgumentException("Post not found: " + postId));
        if (!p.getAuthorId().equals(requesterId)) {
            throw new SecurityException("작성자만 이미지를 업로드할 수 있습니다.");
        }

        Path dir = Paths.get(uploadDir);
        Files.createDirectories(dir);

        List<BoardImageDto> result = new ArrayList<>();
        for (MultipartFile file : files) {
            if (file.isEmpty()) continue;

            String safeName = safe(file.getOriginalFilename());

            BoardImage img = new BoardImage();
            img.setPostId(postId);
            img.setOriginalName(file.getOriginalFilename());
            img.setMimeType(file.getContentType());
            img.setSizeBytes(file.getSize());
            img.setFilename("tmp");          // NOT NULL 제약 우회용 임시값
            img = imageRepo.save(img);       // ID 생성

            String storedName = "board_" + img.getId() + "_" + safeName;
            img.setFilename(storedName);
            imageRepo.save(img);

            file.transferTo(dir.resolve(storedName).toFile());
            result.add(BoardImageDto.from(img));
        }
        return result;
    }

    /* ──────── 이미지 조회 ──────── */
    @Transactional(readOnly = true)
    public BoardImage findImage(Integer imageId) {
        return imageRepo.findById(imageId).orElse(null);
    }

    public Path resolveImagePath(BoardImage img) {
        return Paths.get(uploadDir, img.getFilename());
    }

    /* ──────── 이미지 삭제 ──────── */
    public void deleteImage(Integer imageId, Integer requesterId) throws IOException {
        BoardImage img = imageRepo.findById(imageId)
                .orElseThrow(() -> new IllegalArgumentException("Image not found: " + imageId));
        BoardPost p = postRepo.findById(img.getPostId())
                .orElseThrow(() -> new IllegalArgumentException("Post not found"));
        if (!p.getAuthorId().equals(requesterId)) {
            throw new SecurityException("작성자만 이미지를 삭제할 수 있습니다.");
        }
        Files.deleteIfExists(Paths.get(uploadDir, img.getFilename()));
        imageRepo.deleteById(imageId);
    }

    /* ──────── 댓글 작성 (작성자 + 관리자) ──────── */
    public Integer addComment(Integer postId, String content, Integer authorId) {
        BoardPost p = postRepo.findById(postId)
                .orElseThrow(() -> new IllegalArgumentException("Post not found: " + postId));

        Worker requester = workerRepo.findById(authorId).orElse(null);
        boolean isAdmin = requester != null && (
                "admin".equals(requester.getAuthRole())
                || "Admin".equals(requester.getRole())
                || "관리자".equals(requester.getRole())
                || "대표이사".equals(requester.getRole())
        );
        boolean isPostAuthor = p.getAuthorId().equals(authorId);
        if (!isPostAuthor && !isAdmin) {
            throw new SecurityException("게시글 작성자 또는 관리자만 댓글을 작성할 수 있습니다.");
        }

        BoardComment c = new BoardComment();
        c.setPostId(postId);
        c.setAuthorId(authorId);
        c.setContent(content);
        return commentRepo.save(c).getId();
    }

    /* ──────── 댓글 수정 (본인만) ──────── */
    public void updateComment(Integer commentId, String content, Integer requesterId) {
        BoardComment c = commentRepo.findById(commentId)
                .orElseThrow(() -> new IllegalArgumentException("Comment not found: " + commentId));
        if (!c.getAuthorId().equals(requesterId)) {
            throw new SecurityException("본인 댓글만 수정할 수 있습니다.");
        }
        c.setContent(content);
        commentRepo.save(c);
    }

    /* ──────── 댓글 삭제 (본인 + 관리자) ──────── */
    public void deleteComment(Integer commentId, Integer requesterId) {
        BoardComment c = commentRepo.findById(commentId)
                .orElseThrow(() -> new IllegalArgumentException("Comment not found: " + commentId));
        if (!c.getAuthorId().equals(requesterId) && !isAdminUser(requesterId)) {
            throw new SecurityException("본인 또는 관리자만 댓글을 삭제할 수 있습니다.");
        }
        commentRepo.deleteById(commentId);
    }

    private boolean isAdminUser(Integer userId) {
        Worker w = workerRepo.findById(userId).orElse(null);
        if (w == null) return false;
        return "admin".equals(w.getAuthRole())
                || "Admin".equals(w.getRole())
                || "관리자".equals(w.getRole())
                || "대표이사".equals(w.getRole());
    }

    private String safe(String name) {
        if (name == null) return "file";
        String s = name.replaceAll("[^a-zA-Z0-9가-힣._-]", "_");
        if (s.length() > 120) s = s.substring(0, 120);
        return s.isEmpty() ? "file" : s;
    }
}
