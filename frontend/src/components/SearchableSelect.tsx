import { useEffect, useMemo, useRef, useState } from 'react';

export interface SearchableOption {
  value: number | string;
  label: string;
  sub?: string;      // 오른쪽에 작게 표시되는 보조 텍스트 (팀명·소속 등)
  keywords?: string; // 검색 매칭용 추가 키워드 (보이지 않지만 매칭)
}

interface Props {
  options: SearchableOption[];
  value: number | string | null;
  onChange: (v: number | string | null) => void;
  placeholder?: string;
  emptyText?: string;
  width?: number | string;
  className?: string;
}

/**
 * 경량 검색 가능 드롭다운 (combobox).
 * - 포커스 시 전체 옵션, 입력 시 label + sub + keywords 기준 부분 매칭
 * - 화살표/Enter/Esc 키보드 지원
 * - 라이브러리 없이 순수 React
 */
export default function SearchableSelect({
  options, value, onChange, placeholder = '검색...', emptyText = '일치 항목 없음',
  width = 220, className,
}: Props) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [hoverIdx, setHoverIdx] = useState(0);
  const ref = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const selected = useMemo(() => options.find((o) => o.value === value) || null, [options, value]);

  const filtered = useMemo(() => {
    if (!q.trim()) return options;
    const k = q.trim().toLowerCase();
    return options.filter((o) =>
      o.label.toLowerCase().includes(k) ||
      (o.sub || '').toLowerCase().includes(k) ||
      (o.keywords || '').toLowerCase().includes(k)
    );
  }, [options, q]);

  // 바깥 클릭 감지
  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (!ref.current) return;
      if (!ref.current.contains(e.target as Node)) setOpen(false);
    };
    if (open) document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [open]);

  useEffect(() => {
    if (hoverIdx >= filtered.length) setHoverIdx(0);
  }, [filtered.length, hoverIdx]);

  const choose = (v: SearchableOption['value']) => {
    onChange(v);
    setOpen(false);
    setQ('');
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setHoverIdx((i) => Math.min(filtered.length - 1, i + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setHoverIdx((i) => Math.max(0, i - 1)); }
    else if (e.key === 'Enter') {
      e.preventDefault();
      const t = filtered[hoverIdx];
      if (t) choose(t.value);
    } else if (e.key === 'Escape') {
      setOpen(false); setQ('');
    }
  };

  return (
    <div className={`ss-wrap${className ? ' ' + className : ''}`} ref={ref} style={{ width }}>
      <div className="ss-display" onClick={() => { setOpen(true); setTimeout(() => inputRef.current?.focus(), 0); }}>
        {open ? (
          <input
            ref={inputRef}
            className="ss-input"
            value={q}
            placeholder={selected?.label || placeholder}
            onChange={(e) => { setQ(e.target.value); setHoverIdx(0); }}
            onKeyDown={onKeyDown}
          />
        ) : (
          <span className={`ss-value${!selected ? ' ss-placeholder' : ''}`}>
            {selected ? (
              <>
                {selected.label}
                {selected.sub && <span className="ss-sub"> · {selected.sub}</span>}
              </>
            ) : placeholder}
          </span>
        )}
        <span className="ss-caret" aria-hidden>▾</span>
      </div>
      {open && (
        <div className="ss-menu" role="listbox">
          {filtered.length === 0 ? (
            <div className="ss-empty">{emptyText}</div>
          ) : (
            filtered.map((o, i) => (
              <div
                key={String(o.value)}
                role="option"
                className={`ss-opt${i === hoverIdx ? ' hover' : ''}${o.value === value ? ' selected' : ''}`}
                onMouseEnter={() => setHoverIdx(i)}
                onMouseDown={(e) => { e.preventDefault(); choose(o.value); }}
              >
                <span className="ss-opt-label">{o.label}</span>
                {o.sub && <span className="ss-opt-sub">{o.sub}</span>}
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
