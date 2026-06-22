interface Props {
  open: boolean;
  title?: string;
  message: string;
  okText?: string;
  cancelText?: string;
  /** confirm 모드: cancel 버튼 노출. onCancel 도 같이 사용 */
  confirm?: boolean;
  variant?: 'info' | 'danger';
  onOk: () => void;
  onCancel?: () => void;
}

export default function AlertDialog({
  open, title, message, okText = '확인', cancelText = '취소',
  confirm = false, variant = 'info', onOk, onCancel,
}: Props) {
  if (!open) return null;
  return (
    <div className="pmt-modal-backdrop" onClick={confirm ? onCancel : onOk}>
      <div className={`pmt-modal pmt-modal-${variant}`} onClick={(e) => e.stopPropagation()}>
        {title && (
          <div className="pmt-modal-head">
            <h4>{title}</h4>
            <button className="pmt-modal-close" onClick={confirm ? onCancel : onOk}>&times;</button>
          </div>
        )}
        <div className="pmt-modal-body">
          <p className="pmt-modal-msg" style={{ whiteSpace: 'pre-wrap' }}>{message}</p>
        </div>
        <div className="pmt-modal-foot">
          {confirm && <button className="pmt-modal-cancel" onClick={onCancel}>{cancelText}</button>}
          <button className={variant === 'danger' ? 'pmt-modal-danger' : 'pmt-modal-ok'} onClick={onOk}>{okText}</button>
        </div>
      </div>
    </div>
  );
}
