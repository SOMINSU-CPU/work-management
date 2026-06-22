import { useEffect, useRef, useState } from 'react';

interface Props {
  open: boolean;
  title: string;
  message?: string;
  defaultValue?: string;
  placeholder?: string;
  okText?: string;
  cancelText?: string;
  onOk: (value: string) => void;
  onCancel: () => void;
}

export default function PromptDialog({
  open, title, message, defaultValue = '', placeholder = '',
  okText = '확인', cancelText = '취소', onOk, onCancel,
}: Props) {
  const [value, setValue] = useState(defaultValue);
  const inputRef = useRef<HTMLInputElement | null>(null);
  useEffect(() => {
    if (open) {
      setValue(defaultValue);
      setTimeout(() => inputRef.current?.focus(), 30);
    }
  }, [open, defaultValue]);
  if (!open) return null;
  return (
    <div className="pmt-modal-backdrop" onClick={onCancel}>
      <div className="pmt-modal" onClick={(e) => e.stopPropagation()}>
        <div className="pmt-modal-head">
          <h4>{title}</h4>
          <button className="pmt-modal-close" onClick={onCancel}>&times;</button>
        </div>
        <div className="pmt-modal-body">
          {message && <p className="pmt-modal-msg">{message}</p>}
          <input
            ref={inputRef}
            className="pmt-modal-input"
            type="text"
            value={value}
            placeholder={placeholder}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') { e.preventDefault(); onOk(value); }
              else if (e.key === 'Escape') { e.preventDefault(); onCancel(); }
            }}
          />
        </div>
        <div className="pmt-modal-foot">
          <button className="pmt-modal-cancel" onClick={onCancel}>{cancelText}</button>
          <button className="pmt-modal-ok" onClick={() => onOk(value)}>{okText}</button>
        </div>
      </div>
    </div>
  );
}
