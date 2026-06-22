import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { authApi } from '../api/client';
import type { Worker } from '../api/types';

/**
 * 인증 상태 (localStorage 영속)
 * 로그인은 백엔드 /api/auth/login 엔드포인트 호출.
 * 운영 배포에서는 Spring Security + JWT 세션으로 교체 예정.
 */
interface AuthState {
  user: Worker | null;
  login: (loginId: string, password: string) => Promise<Worker>;
  logout: () => void;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      user: null,
      login: async (loginId, password) => {
        const user = await authApi.login(loginId, password);
        set({ user });
        return user;
      },
      logout: () => {
        localStorage.removeItem('pm_tool_auto_login');
        // [v0.9.7_143] 로그아웃 시 TasksPage 의 collapsed 모듈 캐시 초기화 →
        //   다음 로그인 시점에 "모두 접기" 가 다시 적용됨.
        import('../pages/TasksPage').then((m) => m.setSessionCollapsedCache(null)).catch(() => {});
        set({ user: null });
      },
    }),
    {
      name: 'pm_tool_auth_v1',
      storage: createJSONStorage(() => localStorage),
    }
  )
);
