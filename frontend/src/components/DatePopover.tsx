import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

interface Props {
  value?: string | null;       // YYYY-MM-DD (편집 중 셀의 값)
  anchor: DOMRect | null;      // 표시 위치 기준 요소의 rect
  onApply: (v: string) => void; // 변경 버튼
  onCancel: () => void;         // 취소 버튼 또는 바깥 클릭
  rangeStart?: string | null;  // 작업 시작일 (range highlight)
  rangeEnd?: string | null;    // 작업 종료일 (range highlight)
}

function pad(n: number) { return n < 10 ? `0${n}` : String(n); }
function iso(d: Date) { return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`; }
function parseISO(s: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return isNaN(d.getTime()) ? null : d;
}
function startOfMonth(d: Date) { return new Date(d.getFullYear(), d.getMonth(), 1); }

const WEEK_LABELS = ['일', '월', '화', '수', '목', '금', '토'];

/**
 * 커스텀 달력 팝오버 — 네이티브 date input 대체.
 * 하단 버튼: 오늘 / 변경 / 취소
 */
export default function DatePopover({ value, anchor, onApply, onCancel, rangeStart, rangeEnd }: Props) {
  const initial = parseISO(value || '') || new Date();
  const [selected, setSelected] = useState<Date>(initial);
  const [view, setView] = useState<Date>(startOfMonth(initial));
  const ref = useRef<HTMLDivElement | null>(null);

  // 바깥 클릭 감지
  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (!ref.current) return;
      if (!ref.current.contains(e.target as Node)) onCancel();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
      else if (e.key === 'Enter') onApply(iso(selected));
    };
    // 짧게 지연 후 등록 — 같은 클릭으로 즉시 닫히는 것 방지
    const t = setTimeout(() => {
      document.addEventListener('mousedown', onDown);
      document.addEventListener('keydown', onKey);
    }, 0);
    return () => {
      clearTimeout(t);
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [selected, onApply, onCancel]);

  // 팝오버 위치 계산 (anchor 아래에 표시, 화면 벗어나면 위로)
  const pos = useMemo(() => {
    if (!anchor) return { top: 0, left: 0 };
    const POP_W = 248, POP_H = 290;
    let top = anchor.bottom + 4;
    let left = anchor.left;
    if (top + POP_H > window.innerHeight) top = Math.max(8, anchor.top - POP_H - 4);
    if (left + POP_W > window.innerWidth) left = window.innerWidth - POP_W - 8;
    if (left < 8) left = 8;
    return { top, left };
  }, [anchor]);

  // 캘린더 셀 구성 (6주 × 7일)
  const cells = useMemo(() => {
    const firstDow = new Date(view.getFullYear(), view.getMonth(), 1).getDay();
    const daysInMonth = new Date(view.getFullYear(), view.getMonth() + 1, 0).getDate();
    const prevDays = new Date(view.getFullYear(), view.getMonth(), 0).getDate();
    const arr: { date: Date; inMonth: boolean }[] = [];
    // 이전 달 채움
    for (let i = firstDow - 1; i >= 0; i--) {
      arr.push({ date: new Date(view.getFullYear(), view.getMonth() - 1, prevDays - i), inMonth: false });
    }
    // 이번 달
    for (let d = 1; d <= daysInMonth; d++) {
      arr.push({ date: new Date(view.getFullYear(), view.getMonth(), d), inMonth: true });
    }
    // 다음 달 채움 (6주 = 42칸)
    while (arr.length < 42) {
      const last = arr[arr.length - 1].date;
      arr.push({ date: new Date(last.getFullYear(), last.getMonth(), last.getDate() + 1), inMonth: last.getMonth() !== view.getMonth() && false });
    }
    return arr;
  }, [view]);

  const today = new Date(); today.setHours(0,0,0,0);
  const sameDay = (a: Date, b: Date) =>
    a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

  const prevMonth = () => setView(new Date(view.getFullYear(), view.getMonth() - 1, 1));
  const nextMonth = () => setView(new Date(view.getFullYear(), view.getMonth() + 1, 1));

  return (
    <div
      ref={ref}
      className="dp-popover"
      style={{ top: pos.top, left: pos.left }}
      role="dialog"
    >
      <div className="dp-nav">
        <button className="dp-nav-btn" onClick={prevMonth} title="이전 달"><ChevronLeft size={14} /></button>
        <div className="dp-title">{view.getFullYear()}년 {view.getMonth() + 1}월</div>
        <button className="dp-nav-btn" onClick={nextMonth} title="다음 달"><ChevronRight size={14} /></button>
      </div>
      <div className="dp-weeks">
        {WEEK_LABELS.map((w, i) => (
          <div key={w} className={`dp-wk${i === 0 ? ' sun' : i === 6 ? ' sat' : ''}`}>{w}</div>
        ))}
      </div>
      <div className="dp-grid">
        {(() => {
          const rs = parseISO(rangeStart || '');
          const re = parseISO(rangeEnd || '');
          if (rs) rs.setHours(0, 0, 0, 0);
          if (re) re.setHours(0, 0, 0, 0);
          return cells.map(({ date, inMonth }, i) => {
            const isToday = sameDay(date, today);
            const isSel = sameDay(date, selected);
            const dow = date.getDay();
            const isRangeStart = rs ? sameDay(date, rs) : false;
            const isRangeEnd = re ? sameDay(date, re) : false;
            const inRange = rs && re ? (date >= rs && date <= re) : false;
            const cls =
              `dp-cell${!inMonth ? ' other' : ''}${isToday ? ' today' : ''}${isSel ? ' selected' : ''}` +
              `${dow === 0 ? ' sun' : dow === 6 ? ' sat' : ''}` +
              `${inRange ? ' in-range' : ''}${isRangeStart ? ' range-start' : ''}${isRangeEnd ? ' range-end' : ''}`;
            return (
              <button
                key={i}
                className={cls}
                onClick={() => setSelected(date)}
                title={iso(date)}
              >
                {date.getDate()}
              </button>
            );
          });
        })()}
      </div>
      <div className="dp-foot">
        <button className="dp-btn dp-today" onClick={() => {
          const t = new Date(); t.setHours(0,0,0,0);
          setSelected(t); setView(startOfMonth(t));
        }}>오늘</button>
        <div style={{ flex: 1 }} />
        <button className="dp-btn dp-cancel" onClick={onCancel}>취소</button>
        <button className="dp-btn dp-apply" onClick={() => onApply(iso(selected))}>변경</button>
      </div>
    </div>
  );
}
