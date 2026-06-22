import { useCallback, useRef, useState } from 'react';

/**
 * 모달 드래그 이동을 위한 훅.
 * 반환된 `onDragStart` 를 헤더의 onMouseDown 에 연결하고,
 * `style` 을 모달 루트에 적용하면 헤더 드래그로 모달 전체 이동 가능.
 */
export function useDraggable() {
  const [pos, setPos] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const dragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);

  const onDragStart = useCallback((e: React.MouseEvent) => {
    // input/button 위 클릭은 무시 (드래그 방지)
    const target = e.target as HTMLElement;
    if (target.tagName === 'INPUT' || target.tagName === 'BUTTON' || target.tagName === 'SELECT' || target.tagName === 'TEXTAREA') return;
    e.preventDefault();
    const origPos = pos;
    dragRef.current = { startX: e.clientX, startY: e.clientY, origX: origPos.x, origY: origPos.y };
    document.body.style.userSelect = 'none';
    const onMove = (ev: MouseEvent) => {
      const d = dragRef.current;
      if (!d) return;
      setPos({ x: d.origX + (ev.clientX - d.startX), y: d.origY + (ev.clientY - d.startY) });
    };
    const onUp = () => {
      dragRef.current = null;
      document.body.style.userSelect = '';
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  }, [pos]);

  return {
    style: { transform: `translate(${pos.x}px, ${pos.y}px)` },
    onDragStart,
  };
}
