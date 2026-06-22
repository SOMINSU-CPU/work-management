import { FormEvent, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuthStore } from '../stores/auth';

const AUTO_LOGIN_KEY = 'pm_tool_auto_login';

export default function LoginPage() {
  const [loginId, setLoginId] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [autoLogin, setAutoLogin] = useState(() => !!localStorage.getItem(AUTO_LOGIN_KEY));
  const login = useAuthStore((s) => s.login);
  const nav = useNavigate();
  const autoLoginAttempted = useRef(false);

  // Auto-login on mount
  useEffect(() => {
    if (autoLoginAttempted.current) return;
    autoLoginAttempted.current = true;
    const saved = localStorage.getItem(AUTO_LOGIN_KEY);
    if (!saved) return;
    try {
      const { loginId: savedId, password: savedPw } = JSON.parse(saved);
      if (savedId && savedPw) {
        login(savedId, savedPw)
          .then(() => nav('/tasks', { replace: true }))
          .catch(() => {
            // Silent fail — just stay on login page
            localStorage.removeItem(AUTO_LOGIN_KEY);
            setAutoLogin(false);
          });
      }
    } catch {
      localStorage.removeItem(AUTO_LOGIN_KEY);
      setAutoLogin(false);
    }
  }, [login, nav]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await login(loginId.trim(), password);
      if (autoLogin) {
        localStorage.setItem(AUTO_LOGIN_KEY, JSON.stringify({ loginId: loginId.trim(), password }));
      } else {
        localStorage.removeItem(AUTO_LOGIN_KEY);
      }
      nav('/tasks', { replace: true });
    } catch (err: any) {
      const status = err?.response?.status;
      const serverMsg = err?.response?.data?.message;
      if (status === 409) {
        // 이름 중복 — 서버에서 안내 메시지 제공
        setError(serverMsg || '동명이인이 있어 이름으로 로그인할 수 없습니다. 로그인 ID를 입력해 주세요.');
      } else if (status === 401) {
        setError(serverMsg || '존재하지 않는 계정이거나 비밀번호가 일치하지 않습니다.');
      } else {
        setError('로그인 요청 실패 — 백엔드 상태 확인');
        console.error(err);
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="login-page">
      <form className="login-card" onSubmit={handleSubmit}>
        <svg className="login-logo" viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
          <path fill="#1e3c72" d="M75.3,9.5c2.7-1.1,6.1,0.3,6.9,3.2c0.6,2.4-1.1,4.7-3.2,5.6c-0.9,2.1-1.7,4.3-2.4,6.5c1,0.9,2.5,1.8,2.1,3.4c-0.7,1.7-2.9,1.7-4.3,1c-1.6,0.9-3.2,1.9-5.1,2.2c-3.4,0.6-6.9-0.5-9.8-2.3c-2.6-1.6-5.4-3.3-6.8-6.1c-1.1-2.1,0-4.9,2.3-5.5c2.2-0.7,4.4,0.7,5.8,2.3c1.4,1.6,2.5,3.4,4,4.9c-2.2-3.9-5.3-7.5-9.5-9.2c-3.8-1.6-8.5-0.9-11.3,2.3c-2.4,2.7-2.5,6.9-0.4,9.8c2.2,3.1,5.9,4.6,9.3,5.9c5,1.8,10.2,3.4,14.4,6.9c3.3,2.7,5.7,6.7,5.5,11.1c-0.1,3.2-1.6,6.2-3.7,8.5c-1.6,1.8-1.7,4.5-0.3,6.5c2.9,4.3,5.5,8.8,8,13.3c1.7,3.1,3.6,6.1,4.9,9.4c-2.7,0.1-5.5,0-8.2,0c-2.6-3.1-4.8-6.5-6.9-10c-1.3-2.1-2.5-4.3-4-6.3c-0.5,3.6-0.2,7.2,0.7,10.7c0.5,1.9,1.3,3.7,1.4,5.6c-2.7,0.1-5.4,0-8.2,0c-1.8-4.1-2.8-8.5-3.4-12.9c-0.6-4.3-0.7-8.8,0.3-13.1c-6.3-0.5-12.8,0.8-18.2,4.2c-4.4,2.7-8.1,6.7-10.1,11.5c-0.9,2.1-1.4,4.5-1,6.8c4.3-4.1,9.5-7.2,15.1-9.1c-2.2,4.2-4.4,8.5-5.3,13.2c-0.2,1.1-0.3,2.2-0.2,3.4c-2.7,0.1-5.4,0-8.2,0c-0.4-5.3,0.5-10.6,2.3-15.6c2.2-6,6.1-11.4,11.2-15.3c1.5-1.1,3.2-2.1,4.9-2.9c-3.6-1.5-7.2-2.9-10.7-4.7c-2.7-1.5-5.1-4-5-7.3c0.1-2.6,1.9-4.8,4.3-5.8c3.9-1.6,8.3-1.5,12.3-0.7c2,0.4,3.9,1,5.8,1.6c-2.9-2.4-6.1-4.6-8.4-7.7c-1.8-2.5-2.3-6-0.8-8.7c1.5-2.7,4.6-4,7.6-4.1c4.1-0.1,8,1.4,11.5,3.4c4.1,2.2,7.8,5,12,7c1.7,0.8,3.4,1.4,5.3,1.6c1.6-2,2.8-4.2,3.7-6.6c0.9-2.4,1.3-5.1,0.4-7.6c-0.7-2.2-2.4-4.2-2.2-6.6C71.1,12.2,73,10.1,75.3,9.5z"/>
        </svg>
        <h1 className="login-title">Job Manager</h1>
        <p className="login-sub">프로젝트 관리 시스템에 로그인하세요</p>

        <div className="login-form">
          <label>로그인 ID / 이름</label>
          <input
            type="text"
            value={loginId}
            onChange={(e) => setLoginId(e.target.value)}
            placeholder="예: admin / 관리자 / 이성호"
            autoComplete="username"
            autoFocus
            required
          />
          <label>비밀번호</label>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="기본값: 1234"
            autoComplete="current-password"
            required
          />
          <label className="login-auto">
            <input type="checkbox" checked={autoLogin} onChange={(e) => setAutoLogin(e.target.checked)} />
            <span>자동 로그인</span>
          </label>
          {error && <div className="login-error">{error}</div>}
          <button type="submit" className="login-btn" disabled={loading}>
            {loading ? '확인 중...' : '로그인'}
          </button>
        </div>
        <div className="login-help">
          <strong>계정 예시</strong> (ID 또는 이름으로 로그인)<br />
          · <code>gdhong</code> 또는 <code>홍길동</code> / 1234 — 일반 사용자
        </div>
      </form>
    </div>
  );
}
