import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * 자동 갱신 훅 — 일정 간격으로 데이터를 폴링하고 수동 새로고침도 지원.
 * 탭이 비활성 상태일 때는 폴링을 건너뜀.
 *
 * [v0.9.7_184] activityDebounceMs 추가: 마우스/키보드 활동 후 N ms 동안 자동 폴링 일시중지.
 *   → 사용자가 빠르게 + 클릭 등으로 작업 생성 중일 때 autoRefresh load() 가 in-flight create 응답을 가로채
 *     화면이 깜빡이는 race condition 방지. 활동 종료 후 N ms 지나면 정상 폴링 재개.
 *
 * @param fetchFn 데이터를 가져오는 함수
 * @param intervalMs 폴링 간격 (기본 10초)
 * @param versionFn 선택적 경량 버전 체크 함수 — 값이 변하지 않으면 fetchFn 호출 생략
 * @param activityDebounceMs 사용자 활동 후 폴링 일시중지 시간 (기본 2초, 0 = 비활성화)
 */
export function useAutoRefresh(
  fetchFn: () => Promise<void> | void,
  intervalMs = 10000,
  versionFn?: () => Promise<string>,
  activityDebounceMs = 2000,
) {
  const fnRef = useRef(fetchFn);
  fnRef.current = fetchFn;
  const versionFnRef = useRef(versionFn);
  versionFnRef.current = versionFn;

  const busyRef = useRef(false);
  const lastVersionRef = useRef<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  // [v0.9.7_184] 마지막 사용자 활동 시각 — 폴링 시 이 시각 + debounce 가 현재보다 미래면 skip
  const lastActivityAtRef = useRef<number>(0);

  const doFetch = useCallback(async (manual = false) => {
    if (busyRef.current) return;
    busyRef.current = true;
    if (manual) setRefreshing(true);
    try {
      // 자동 폴링 시 버전 체크가 있으면 먼저 비교
      if (!manual && versionFnRef.current) {
        const v = await versionFnRef.current();
        if (v === lastVersionRef.current) {
          busyRef.current = false;
          return; // 변경 없음 — fetch 생략
        }
        lastVersionRef.current = v;
      }
      await fnRef.current();
    } catch { /* swallow */ }
    busyRef.current = false;
    if (manual) setRefreshing(false);
  }, []);

  useEffect(() => {
    const id = setInterval(() => {
      if (document.visibilityState === 'hidden') return;
      // [v0.9.7_184] 사용자 활동 직후엔 폴링 skip — 활동 끝나고 debounce 지나면 다음 interval 에서 실행
      if (activityDebounceMs > 0) {
        const since = Date.now() - lastActivityAtRef.current;
        if (since < activityDebounceMs) return;
      }
      doFetch(false);
    }, intervalMs);
    return () => clearInterval(id);
  }, [intervalMs, doFetch, activityDebounceMs]);

  // [v0.9.7_184] 사용자 활동 추적 — mousedown / keydown / wheel 발생 시 시각 갱신
  useEffect(() => {
    if (activityDebounceMs <= 0) return;
    const markActivity = () => { lastActivityAtRef.current = Date.now(); };
    window.addEventListener('mousedown', markActivity, { passive: true });
    window.addEventListener('keydown', markActivity, { passive: true });
    window.addEventListener('wheel', markActivity, { passive: true });
    return () => {
      window.removeEventListener('mousedown', markActivity);
      window.removeEventListener('keydown', markActivity);
      window.removeEventListener('wheel', markActivity);
    };
  }, [activityDebounceMs]);

  const refresh = useCallback(() => {
    lastVersionRef.current = null; // 수동 새로고침 시 버전 캐시 무효화
    return doFetch(true);
  }, [doFetch]);

  return { refresh, refreshing };
}
