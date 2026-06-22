import { useEffect, useRef, useState, type ReactNode } from 'react';

interface Props {
  /** 화면 진입 전 placeholder 높이 (스크롤 위치 보존 위해 권장) */
  minHeight?: number | string;
  /** 화면 진입 임계 거리 (px). 100px 미리 마운트해서 진입 시 매끄럽게. */
  rootMargin?: string;
  /** placeholder 내용 (기본: 흐릿한 회색 영역) */
  placeholder?: ReactNode;
  children: ReactNode;
}

/**
 * IntersectionObserver 기반 lazy 마운트.
 * - 자식이 화면에 진입할 때까지 마운트하지 않음 → off-screen 섹션의 무거운 useMemo/렌더 회피.
 * - 한 번 마운트되면 그대로 유지 (다시 unmount 안 함) — 사용자가 위로 스크롤 돌아와도 깜빡임 없음.
 */
export default function LazyMount({ minHeight = 200, rootMargin = '300px', placeholder, children }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (visible) return; // 이미 보임 → observer 불필요
    const el = ref.current;
    if (!el) return;
    if (typeof IntersectionObserver === 'undefined') {
      // SSR / 매우 오래된 브라우저: 즉시 표시
      setVisible(true);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) {
            setVisible(true);
            io.disconnect();
            return;
          }
        }
      },
      { rootMargin }
    );
    io.observe(el);
    return () => io.disconnect();
  }, [visible, rootMargin]);

  return (
    <div ref={ref} style={!visible ? { minHeight } : undefined}>
      {visible ? children : (placeholder ?? <div style={{ minHeight, opacity: 0.4, padding: 12, color: '#94a3b8', fontSize: 12 }}>섹션 준비 중...</div>)}
    </div>
  );
}
