import { useEffect } from 'react';
import { AlertTriangle } from 'lucide-react';

export interface ConfirmOptions {
  title?: string;
  message: string;      // 줄바꿈(\n) 지원
  okLabel?: string;
  cancelLabel?: string;
  danger?: boolean;     // 확인 버튼을 빨간색으로
  onOk: () => void;
  onCancel?: () => void;
}

interface Props {
  open: boolean;
  options: ConfirmOptions | null;
  onClose: () => void;
}

/**
 * 공용 확인 대화상자 — 브라우저 기본 confirm 대체.
 * App 루트 가까이에 1개만 렌더하고 open/options 로 제어.
 */
export default function ConfirmDialog({ open, options, onClose }: Props) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      // [v0.9.7_179] Enter 처리 제거 — autoFocus 된 OK 버튼이 브라우저 기본 동작(click)을 통해 자동 발동.
      //   기존: window 리스너 + 버튼 click → onOk 가 2번 실행되어 삭제 후 reapply race 발생.
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, options, onClose]);

  if (!open || !options) return null;
  const { title = '확인', message, okLabel = '확인', cancelLabel = '취소', danger, onOk, onCancel } = options;

  return (
    <div className="confirm-overlay" role="dialog" aria-modal="true" onClick={(e) => e.target === e.currentTarget && (() => { onCancel?.(); onClose(); })()}>
      <div className="confirm-modal">
        <div className="confirm-header">
          {danger && <AlertTriangle size={16} style={{ color: '#dc2626', marginRight: 6, verticalAlign: -3 }} />}
          <span className="confirm-title">{title}</span>
        </div>
        <div className="confirm-body">
          {message.split('\n').map((l, i) => <p key={i} className={l.trim() === '' ? 'confirm-spacer' : ''}>{l}</p>)}
        </div>
        <div className="confirm-foot">
          <button className="confirm-cancel" onClick={() => { onCancel?.(); onClose(); }}>
            {cancelLabel}
          </button>
          <button
            className={`confirm-ok${danger ? ' confirm-ok-danger' : ''}`}
            onClick={() => { onOk(); onClose(); }}
            autoFocus
          >
            {okLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
