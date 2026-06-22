import { useEffect, useRef, useState } from 'react';

export type MultiPickerValue = number | string;
export interface MultiPickerOption {
  value: MultiPickerValue;
  label: string;
  sub?: string; // 보조 텍스트 (소속 등)
}

interface Props<V extends MultiPickerValue = MultiPickerValue> {
  options: MultiPickerOption[];
  selected: V[];
  onChange: (next: V[]) => void;
  placeholder?: string;
  width?: number;
  className?: string;
  /** 비어있을 때 표시할 라벨 (예: "전체"). placeholder 보다 우선. */
  emptyLabel?: string;
  /** 검색 가능 여부 */
  searchable?: boolean;
  /** "지우기" 버튼 노출 여부 (기본 true) */
  showClear?: boolean;
  /** 펼친 팝업 너비 (기본 240) */
  popoverWidth?: number;
  /** "외 N개" 단위 (기본 "개") */
  unit?: string;
}

export default function MultiPicker<V extends MultiPickerValue = MultiPickerValue>({
  options, selected, onChange,
  placeholder = '선택', width = 220, className = '', emptyLabel, searchable = true,
  showClear = true, popoverWidth, unit = '개',
}: Props<V>) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  // [v0.9.7_2] draft: 팝업 열린 동안 변경 누적. 닫기 시점에 onChange 1회만 호출.
  // → 체크박스 토글마다 부모 상태 재렌더 / 페이지 새로고침 회피.
  const [draft, setDraft] = useState<V[]>(selected);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  // 열 때마다 외부 selected 로 동기화
  useEffect(() => {
    if (open) setDraft(selected);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // 외부 selected 가 변경된 경우(부모 reset 등) draft 도 따라감
  useEffect(() => {
    if (!open) setDraft(selected);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected]);

  /** 닫기 + 변경분 commit (부모 onChange 호출) */
  const closeAndCommit = () => {
    setOpen(false);
    // 단순 비교: 길이 + sorted JSON
    const a = [...draft].sort();
    const b = [...selected].sort();
    if (a.length !== b.length || a.some((v, i) => v !== b[i])) {
      onChange(draft);
    }
  };

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (wrapRef.current && !wrapRef.current.contains(t)) closeAndCommit();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeAndCommit();
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, draft, selected]);

  const draftSet = new Set<MultiPickerValue>(draft);
  // 버튼 라벨은 외부 selected 기준 (팝업 닫혀있을 때만 표시되므로)
  const selectedSet = new Set<MultiPickerValue>(selected);
  const selectedOptions = options.filter((o) => selectedSet.has(o.value));
  const filtered = q.trim()
    ? options.filter((o) =>
        o.label.toLowerCase().includes(q.toLowerCase()) ||
        (o.sub || '').toLowerCase().includes(q.toLowerCase())
      )
    : options;

  const visibleCount = selectedOptions.length;
  const buttonLabel = visibleCount === 0
    ? (emptyLabel || placeholder)
    : visibleCount === 1
      ? (selectedOptions[0]?.label || '')
      : `${selectedOptions[0]?.label || ''} 외 ${visibleCount - 1}${unit}`;

  const toggleDraft = (value: MultiPickerValue) => {
    if (draftSet.has(value)) setDraft(draft.filter((x) => x !== (value as V)));
    else setDraft([...draft, value as V]);
  };

  const allSelected = filtered.length > 0 && filtered.every((o) => draftSet.has(o.value));
  const toggleAllDraft = () => {
    const filteredVals = filtered.map((o) => o.value);
    const filteredSet = new Set<MultiPickerValue>(filteredVals);
    if (allSelected) {
      setDraft(draft.filter((x) => !filteredSet.has(x)));
    } else {
      const merged = Array.from(new Set<MultiPickerValue>([...draft, ...filteredVals])) as V[];
      setDraft(merged);
    }
  };

  return (
    <div className={`multi-picker ${className}`} ref={wrapRef} style={{ position: 'relative', width }}>
      <button
        type="button"
        className="multi-picker-btn"
        onClick={() => setOpen((v) => !v)}
        title={selectedOptions.map((o) => o.label).join(', ') || ''}
      >
        <span className="multi-picker-label">{buttonLabel}</span>
        <span className="multi-picker-caret">▾</span>
      </button>
      {open && (
        <div className="multi-picker-pop" style={popoverWidth ? { minWidth: popoverWidth, width: popoverWidth } : undefined}>
          {searchable && (
            <input
              className="multi-picker-search"
              type="text"
              value={q}
              autoFocus
              placeholder="검색..."
              onChange={(e) => setQ(e.target.value)}
            />
          )}
          <div className="multi-picker-actions">
            <button type="button" className="mp-act-toggle" onClick={toggleAllDraft}>{allSelected ? '전체 해제' : '전체 선택'}</button>
            {showClear && draft.length > 0 && (
              <button type="button" className="mp-act-clear" onClick={() => setDraft([])}>지우기</button>
            )}
            {/* [v0.9.7_2] 닫기 버튼 — 클릭 시 변경분 commit (부모 onChange 호출 + 페이지 새로고침) */}
            <button type="button" className="mp-act-close" onClick={closeAndCommit}>닫기</button>
          </div>
          <div className="multi-picker-list">
            {filtered.length === 0 ? (
              <div className="multi-picker-empty">결과 없음</div>
            ) : filtered.map((o) => (
              <label key={o.value} className="multi-picker-item">
                <input
                  type="checkbox"
                  checked={draftSet.has(o.value)}
                  onChange={() => toggleDraft(o.value)}
                />
                <span className="multi-picker-item-label">{o.label}</span>
                {o.sub && <span className="multi-picker-item-sub">{o.sub}</span>}
              </label>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
