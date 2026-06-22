/**
 * 주말(토·일)을 제외한 평일(workday) 계산 공용 유틸.
 * 모든 통계/분석/리포트에서 **동일한 기준** 을 쓰도록 단일 구현을 유지한다.
 *
 * 주말 포함 규칙 (v0.9.5_35~):
 * - 시작일 == 토 → 시작일(토) + 다음날(일) 포함
 * - 시작일 == 일 → 시작일(일) 포함
 * - 종료일 == 토 → 종료일(토) 포함
 * - 종료일 == 일 → 종료일(일) + 하루전(토) 포함
 * - 시작일~종료일 사이의 그 외 주말은 제외
 */

function _toDate(x?: string | Date | null): Date | null {
  if (!x) return null;
  const d = x instanceof Date ? new Date(x) : new Date(String(x));
  if (isNaN(d.getTime())) return null;
  d.setHours(0, 0, 0, 0);
  return d;
}

function _sameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

/**
 * 어떤 날짜가 (start..end 범위 안에서) "업무일" 로 카운트/표시되는가?
 * - 평일이면 항상 true
 * - 주말이라도: start, end 본인 / start=토일 때 다음 일 / end=일일 때 직전 토 → 카운트
 */
export function isCountedDay(
  date: string | Date,
  start: string | Date,
  end: string | Date,
): boolean {
  const d = _toDate(date); const s = _toDate(start); const e = _toDate(end);
  if (!d || !s || !e) return false;
  if (d < s || d > e) return false;
  const dow = d.getDay();
  if (dow !== 0 && dow !== 6) return true; // 평일
  if (_sameDay(d, s) || _sameDay(d, e)) return true;
  if (s.getDay() === 6) {
    const sNext = new Date(s); sNext.setDate(sNext.getDate() + 1);
    if (_sameDay(d, sNext)) return true;
  }
  if (e.getDay() === 0) {
    const ePrev = new Date(e); ePrev.setDate(ePrev.getDate() - 1);
    if (_sameDay(d, ePrev)) return true;
  }
  return false;
}

/** 두 날짜 사이의 카운트 일수 — 위 규칙 적용 (경계 포함) */
export function weekdaysBetween(
  start?: string | Date | null,
  end?: string | Date | null,
): number {
  const s = _toDate(start); const e = _toDate(end);
  if (!s || !e || s > e) return 0;
  let n = 0;
  const cur = new Date(s);
  while (cur <= e) {
    if (isCountedDay(cur, s, e)) n++;
    cur.setDate(cur.getDate() + 1);
  }
  return n;
}

/** 해당 날짜가 "주말 단독"(어느 범위에도 속하지 않을 때 보편적으로 평일?) — 캘린더 헤더 등에서 사용 */
export function isWeekday(d: Date): boolean {
  const dow = d.getDay();
  return dow !== 0 && dow !== 6;
}

/**
 * 시작일과 카운트 일수(n) 가 주어졌을 때, weekdaysBetween(start, end) === n 이 되는
 * 가장 빠른 종료일을 'YYYY-MM-DD' 로 반환. n>=1.
 * - 종료일은 평일/토요일/일요일 모두 가능 (위 규칙에 따라)
 */
export function addWeekdays(start: string | Date, n: number): string {
  const s = _toDate(start);
  if (!s || n < 1) return '';
  const cur = new Date(s);
  // 안전 상한: 5년 (n=999 까지 충분)
  const limit = s.getTime() + 365 * 5 * 86_400_000;
  while (cur.getTime() <= limit) {
    if (weekdaysBetween(s, cur) >= n) break;
    cur.setDate(cur.getDate() + 1);
  }
  const yy = cur.getFullYear();
  const mm = String(cur.getMonth() + 1).padStart(2, '0');
  const dd = String(cur.getDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}
