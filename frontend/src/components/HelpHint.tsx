import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { HelpCircle, X } from 'lucide-react';
import { useDraggable } from '../hooks/useDraggable';

interface HelpHintProps {
  title: string;
  children: React.ReactNode;
}

/** 각 리포트/분석 항목 옆에 표시되는 도움말 아이콘 + 팝업 (Portal) */
export default function HelpHint({ title, children }: HelpHintProps) {
  const [open, setOpen] = useState(false);
  const drag = useDraggable();

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const modal = open ? (
    <div className="help-hint-backdrop" onClick={() => setOpen(false)}>
      <div className="help-hint-modal" onClick={(e) => e.stopPropagation()} style={drag.style}>
        <div className="help-hint-head tm-drag-handle" onMouseDown={drag.onDragStart}>
          <span className="help-hint-title">{title}</span>
          <button className="help-hint-close" onClick={() => setOpen(false)} type="button"><X size={16} /></button>
        </div>
        <div className="help-hint-body">{children}</div>
      </div>
    </div>
  ) : null;

  return (
    <>
      <button
        className="help-hint-btn"
        onClick={(e) => { e.stopPropagation(); setOpen(true); }}
        title="산출 방식 설명"
        type="button"
      >
        <HelpCircle size={13} />
      </button>
      {modal && createPortal(modal, document.body)}
    </>
  );
}
