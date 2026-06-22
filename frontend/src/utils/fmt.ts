/** 숫자 1,000단위 쉼표 구분 */
export function fmtN(n: number | string | null | undefined): string {
  if (n == null || n === '') return '-';
  const num = typeof n === 'string' ? parseFloat(n) : n;
  if (isNaN(num)) return String(n);
  return num.toLocaleString('ko-KR');
}

/**
 * ISO 일시 문자열(UTC) → 사용자 로컬 타임존 "YYYY-MM-DD HH:mm:ss" 표시.
 * 백엔드 `Instant.toString()` 은 UTC ISO (예: "2026-05-12T05:29:33Z") 반환.
 * 단순 문자열 슬라이스로 표시하면 KST 와 9시간 차 발생 → Date 객체 파싱 후 로컬 변환.
 *
 * @param iso 백엔드 timestamp ISO 문자열
 * @param withSeconds true=초 포함 (기본), false=분까지 (HH:mm)
 */
export function fmtDateTime(iso?: string | null, withSeconds: boolean = true): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso;
  const pad = (n: number) => String(n).padStart(2, '0');
  const base = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  return withSeconds ? `${base}:${pad(d.getSeconds())}` : base;
}
