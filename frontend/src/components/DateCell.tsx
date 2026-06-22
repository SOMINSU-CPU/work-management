import { useRef, useState } from 'react';
import DatePopover from './DatePopover';

/** 2026-04-04 → 26.04.04 */
function shortDate(s?: string | null): string {
  if (!s) return '-';
  const m = /^(\d{2})(\d{2})-(\d{2})-(\d{2})$/.exec(s);
  return m ? `${m[2]}.${m[3]}.${m[4]}` : s;
}

interface Props {
  value?: string | null;
  onChange: (v: string) => void;
  disabled?: boolean;
  title?: string;
  className?: string;
  /** 작업 시작일 — 달력에서 range highlight */
  rangeStart?: string | null;
  /** 작업 종료일 — 달력에서 range highlight */
  rangeEnd?: string | null;
}

/**
 * 작업 차트 날짜 셀: 짧은 포맷 표시 + 클릭 시 커스텀 달력(DatePopover) 노출
 * 달력 하단 버튼: 오늘 / 변경 / 취소
 */
export default function DateCell({ value, onChange, disabled, title, className, rangeStart, rangeEnd }: Props) {
  const [open, setOpen] = useState(false);
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  const ref = useRef<HTMLSpanElement | null>(null);

  if (disabled) {
    return <span className={`ro-text date-display ${className || ''}`}>{shortDate(value)}</span>;
  }

  const handleOpen = (e: React.MouseEvent) => {
    e.stopPropagation();
    const el = ref.current;
    setAnchor(el ? el.getBoundingClientRect() : null);
    setOpen(true);
  };

  return (
    <>
      <span
        ref={ref}
        className={`date-display ${className || ''}${open ? ' active' : ''}`}
        title={title || '클릭하여 편집'}
        onClick={handleOpen}
      >
        {shortDate(value)}
      </span>
      {open && (
        <DatePopover
          value={value}
          anchor={anchor}
          rangeStart={rangeStart}
          rangeEnd={rangeEnd}
          onApply={(v) => { onChange(v); setOpen(false); }}
          onCancel={() => setOpen(false)}
        />
      )}
    </>
  );
}
