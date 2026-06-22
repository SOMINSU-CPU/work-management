-- 기본 관리자 계정 시드
-- 평문 비밀번호 저장 (운영 배포 시 BCrypt 등으로 교체 필요)
INSERT INTO workers (name, department, position, role, capacity, login_id, password_hash, auth_role)
SELECT '관리자', '경영지원', '팀장', 'Admin', 8.0, 'admin', '1234', 'admin'
WHERE NOT EXISTS (SELECT 1 FROM workers WHERE login_id = 'admin');
