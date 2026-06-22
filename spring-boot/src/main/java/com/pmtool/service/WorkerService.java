package com.pmtool.service;

import com.pmtool.domain.Worker;
import com.pmtool.dto.WorkerDto;
import com.pmtool.repository.WorkerRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.util.List;

@Service
@RequiredArgsConstructor
@Transactional
public class WorkerService {

    private final WorkerRepository repo;

    @Transactional(readOnly = true)
    public List<WorkerDto> list() {
        return repo.findAllOrdered().stream().map(WorkerDto::from).toList();
    }

    public Integer create(WorkerDto d) {
        requireLoginId(d.loginId());
        validateLoginId(d.loginId(), null);
        Worker w = new Worker();
        apply(w, d);
        return repo.save(w).getId();
    }

    public void update(Integer id, WorkerDto d) {
        Worker w = repo.findById(id).orElseThrow(() ->
                new IllegalArgumentException("Worker not found: " + id));
        // 수정 시에도 loginId가 명시 전달되면 빈 값은 거부 (누락은 apply()에서 기존값 유지)
        if (d.loginId() != null) requireLoginId(d.loginId());
        validateLoginId(d.loginId(), id);
        apply(w, d);
        repo.save(w);
    }

    /** loginId 필수 검증 — 빈 값 거부 */
    private void requireLoginId(String loginId) {
        if (loginId == null || loginId.trim().isEmpty()) {
            throw new IllegalArgumentException("로그인 ID는 필수입니다.");
        }
    }

    /** loginId 중복 여부 확인 (excludeId: 수정 시 본인 제외) */
    @Transactional(readOnly = true)
    public boolean isLoginIdTaken(String loginId, Integer excludeId) {
        if (loginId == null || loginId.isBlank()) return false;
        if (excludeId != null) return repo.existsByLoginIdAndIdNot(loginId.trim(), excludeId);
        return repo.existsByLoginId(loginId.trim());
    }

    private void validateLoginId(String loginId, Integer excludeId) {
        if (loginId == null || loginId.isBlank()) return;
        boolean taken = excludeId != null
                ? repo.existsByLoginIdAndIdNot(loginId.trim(), excludeId)
                : repo.existsByLoginId(loginId.trim());
        if (taken) {
            throw new IllegalArgumentException("이미 사용 중인 로그인 ID입니다: " + loginId);
        }
    }

    public void delete(Integer id) {
        repo.deleteById(id);
    }

    private void apply(Worker w, WorkerDto d) {
        w.setName(nvl(d.name()));
        w.setDepartment(d.department());
        w.setOrgId(d.orgId());
        w.setPosition(d.position());
        w.setRole(d.role());
        w.setCapacity(d.capacity() == null ? new BigDecimal("8.0") : d.capacity());
        // login_id 는 UNIQUE 제약이므로 빈 문자열/공백은 NULL로 정규화 (다수 NULL 허용, 빈 문자열 중복 금지)
        if (d.loginId() != null) {
            String v = d.loginId().trim();
            w.setLoginId(v.isEmpty() ? null : v);
        }
        if (d.authRole() != null) w.setAuthRole(d.authRole());
        // 비밀번호도 빈 값은 NULL 유지 (기존 값 덮어쓰기 방지 목적)
        if (d.password() != null) {
            String pw = d.password().trim();
            w.setPasswordHash(pw.isEmpty() ? null : pw);
        }
    }

    private String nvl(String s) { return s == null ? "" : s; }
}
