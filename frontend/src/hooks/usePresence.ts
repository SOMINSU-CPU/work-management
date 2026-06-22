import { useEffect, useRef, useState, useCallback } from 'react';

export interface PresenceEntry {
  userId: number;
  userName: string;
  taskId?: number | null;
  mode?: 'view' | 'edit' | string | null;
  articleId?: number | null;
  lastSeenMs: number;
}

/**
 * 실시간 presence 구독 + heartbeat 전송 훅.
 * - SSE `/api/presence/stream` 구독해 다른 사용자 활동 실시간 수신
 * - `publish(taskId, mode)` 로 자신의 현재 위치/모드 heartbeat (15s 주기 자동 + 즉시 호출 가능)
 * - 언마운트/로그아웃 시 `/api/presence/leave` 로 즉시 퇴장
 */
export function usePresence(options: { userId?: number | null; userName?: string | null; readOnly?: boolean }) {
  const { userId, userName, readOnly = false } = options;
  const [entries, setEntries] = useState<PresenceEntry[]>([]);
  const esRef = useRef<EventSource | null>(null);
  const currentRef = useRef<{ taskId?: number | null; mode?: string | null; articleId?: number | null }>({});
  const hbTimerRef = useRef<number | null>(null);
  // userName 의 최신 값을 ref 로 고정 → sendHeartbeat 재생성 방지
  const nameRef = useRef<string | null | undefined>(userName);
  useEffect(() => { nameRef.current = userName; }, [userName]);

  // 실제 서버로 heartbeat 전송 (readOnly 모드에서는 스킵)
  // 주의: currentRef 에 taskId/articleId 키가 "없으면" 서버로도 키를 보내지 않아 기존 값 유지
  //       명시적으로 null 을 보내야 비워짐 → publish(null, …) 로 해제
  const sendHeartbeat = useCallback(() => {
    if (userId == null || readOnly) return;
    const cur = currentRef.current;
    const payload: Record<string, unknown> = {
      userId, userName: nameRef.current ?? null,
      mode: cur.mode ?? 'view',
    };
    if ('taskId' in cur) payload.taskId = cur.taskId;
    if ('articleId' in cur) payload.articleId = cur.articleId;
    try {
      fetch('/api/presence/heartbeat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        keepalive: true,
      });
    } catch { /* ignore */ }
  }, [userId, readOnly]);

  /** 현재 보고/편집 중인 자원 갱신 — 즉시 heartbeat 전송 (인자에 명시적으로 null 주면 해당 필드를 서버에서 비움) */
  const publish = useCallback((taskId?: number | null, mode?: 'view' | 'edit', articleId?: number | null) => {
    currentRef.current = {
      ...(taskId !== undefined ? { taskId } : {}),
      ...(articleId !== undefined ? { articleId } : {}),
      mode: mode ?? 'view',
    };
    sendHeartbeat();
  }, [sendHeartbeat]);

  // SSE 연결
  useEffect(() => {
    if (userId == null) return;
    const es = new EventSource('/api/presence/stream');
    esRef.current = es;
    es.addEventListener('presence', (ev) => {
      try {
        const data = JSON.parse((ev as MessageEvent).data) as PresenceEntry[];
        setEntries(Array.isArray(data) ? data : []);
      } catch { /* ignore */ }
    });
    es.onerror = () => { /* 브라우저가 자동 재연결 */ };
    return () => { es.close(); esRef.current = null; };
  }, [userId]);

  // 20초 주기 heartbeat + 탭 가시성 변화/포커스 복귀 시 즉시 heartbeat (백그라운드 throttle 대응)
  useEffect(() => {
    if (userId == null || readOnly) return;
    sendHeartbeat();
    hbTimerRef.current = window.setInterval(sendHeartbeat, 20_000);
    const onVisible = () => { if (document.visibilityState === 'visible') sendHeartbeat(); };
    const onFocus = () => sendHeartbeat();
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onFocus);
    return () => {
      if (hbTimerRef.current != null) { clearInterval(hbTimerRef.current); hbTimerRef.current = null; }
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onFocus);
    };
  }, [userId, readOnly, sendHeartbeat]);

  // 탭 닫기/언마운트 시 즉시 퇴장 (readOnly 시 스킵 — 다른 heartbeat 주체가 살아있을 수 있음)
  useEffect(() => {
    if (userId == null || readOnly) return;
    const leave = () => {
      try {
        const body = JSON.stringify({ userId });
        if (navigator.sendBeacon) {
          navigator.sendBeacon('/api/presence/leave', new Blob([body], { type: 'application/json' }));
        } else {
          fetch('/api/presence/leave', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true });
        }
      } catch { /* ignore */ }
    };
    window.addEventListener('pagehide', leave);
    window.addEventListener('beforeunload', leave);
    return () => {
      // 컴포넌트 언마운트 시에는 leave 를 호출하지 않음 (페이지 전환 시 오프라인 깜빡임 방지)
      // Layout 이 계속 heartbeat 를 유지하고, 진짜 탭 닫힘은 pagehide/beforeunload 로 감지
      window.removeEventListener('pagehide', leave);
      window.removeEventListener('beforeunload', leave);
    };
  }, [userId, readOnly]);

  /** 즉시 퇴장 — 로그아웃 등에서 명시적으로 호출 */
  const leave = useCallback(() => {
    if (userId == null) return;
    try {
      const body = JSON.stringify({ userId });
      if (navigator.sendBeacon) {
        navigator.sendBeacon('/api/presence/leave', new Blob([body], { type: 'application/json' }));
      } else {
        fetch('/api/presence/leave', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body,
          keepalive: true,
        });
      }
    } catch { /* ignore */ }
  }, [userId]);

  return { entries, publish, leave };
}
