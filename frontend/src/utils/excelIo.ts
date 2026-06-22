/* ============ DATA IO (Excel) ============
 * Mirrors the legacy index.html exportData / importData using SheetJS.
 * Two sheets: '작업' (Tasks), '사용자' (Users; legacy '작업자' also accepted on import).
 * Imports replace the existing data on the server (delete-then-create) so that
 * IDs and parent links from the spreadsheet are preserved.
 */
import * as XLSX from 'xlsx';
import { tasksApi, workersApi } from '../api/client';
import type { Task, TaskPriority, TaskStatus, Worker, AuthRole } from '../api/types';

interface TaskRow {
  ID?: number | string;
  '상위ID'?: number | string;
  '작업명'?: string;
  '설명'?: string;
  '시작일'?: string | number | Date;
  '종료일'?: string | number | Date;
  '진행률(%)'?: number | string;
  '상태'?: string;
  '우선순위'?: string;
  '선행작업'?: string;
  '마일스톤'?: string | boolean;
  '담당자'?: string;
}

interface WorkerRow {
  ID?: number | string;
  '이름'?: string;
  '소속'?: string;
  '직급'?: string;
  '직책'?: string;
  '일일가용(h)'?: number | string;
  '로그인ID'?: string;
  '권한'?: string;
}

function formatExcelDate(v: unknown): string {
  if (v == null || v === '') return '';
  if (typeof v === 'string') return v;
  if (typeof v === 'number') {
    const d = new Date(Math.round((v - 25569) * 86400 * 1000));
    return d.toISOString().slice(0, 10);
  }
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  return '';
}

export function exportToExcel(tasks: Task[], workers: Worker[]): void {
  const wb = XLSX.utils.book_new();

  const taskRows = tasks.map((t) => ({
    'ID': t.id,
    '상위ID': t.parentId ?? '',
    '작업명': t.name,
    '설명': t.desc || '',
    '시작일': t.start || '',
    '종료일': t.end || '',
    '진행률(%)': t.progress,
    '상태': t.status,
    '우선순위': t.priority,
    '선행작업': t.predecessors || '',
    '마일스톤': t.milestone ? 'Y' : 'N',
    '담당자': (t.assignments || [])
      .map((a) => {
        const w = workers.find((x) => x.id === a.workerId);
        return w ? `${w.name}(${a.hours}h)` : '';
      })
      .filter(Boolean)
      .join(', '),
  }));
  const wsTasks = XLSX.utils.json_to_sheet(taskRows);
  XLSX.utils.book_append_sheet(wb, wsTasks, '작업');

  const workerRows = workers.map((w) => ({
    'ID': w.id,
    '이름': w.name,
    '소속': w.department || '',
    '직급': w.position || '',
    '직책': w.role || '',
    '일일가용(h)': w.capacity ?? 8,
    '로그인ID': w.loginId || '',
    '권한': w.authRole || 'member',
  }));
  const wsWorkers = XLSX.utils.json_to_sheet(workerRows);
  XLSX.utils.book_append_sheet(wb, wsWorkers, '사용자');

  const fname = `project_${new Date().toISOString().slice(0, 10)}.xlsx`;
  XLSX.writeFile(wb, fname);
}

const STATUS_VALUES: TaskStatus[] = ['not-started', 'in-progress', 'completed', 'on-hold'];
const PRIORITY_VALUES: TaskPriority[] = ['low', 'medium', 'high'];
const ROLE_VALUES: AuthRole[] = ['member', 'leader', 'admin'];

function coerceStatus(v: unknown): TaskStatus {
  const s = String(v ?? '').trim();
  return (STATUS_VALUES as string[]).includes(s) ? (s as TaskStatus) : 'not-started';
}
function coercePriority(v: unknown): TaskPriority {
  const s = String(v ?? '').trim();
  return (PRIORITY_VALUES as string[]).includes(s) ? (s as TaskPriority) : 'medium';
}
function coerceAuthRole(v: unknown): AuthRole {
  const s = String(v ?? '').trim();
  return (ROLE_VALUES as string[]).includes(s) ? (s as AuthRole) : 'member';
}

export interface ImportResult {
  workersCreated: number;
  tasksCreated: number;
}

/**
 * Import workbook → wipe existing tasks/workers on the server, then recreate
 * from the sheets. Workers are created first so we can resolve "담당자" names
 * to assignments. Tasks are created in two passes: parents first (parentId
 * blank), then re-PATCHed with the correct parentId mapped via the spreadsheet
 * ID column.
 */
export async function importFromExcel(file: File): Promise<ImportResult> {
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(new Uint8Array(buf), { type: 'array' });

  // 신규 시트명 '사용자' 우선, 하위호환으로 '작업자' 도 수용
  const wsWorkers = wb.Sheets['사용자'] || wb.Sheets['작업자'];
  const workerRows: WorkerRow[] = wsWorkers ? XLSX.utils.sheet_to_json(wsWorkers) : [];
  const wsTasks = wb.Sheets['작업'];
  const taskRows: TaskRow[] = wsTasks ? XLSX.utils.sheet_to_json(wsTasks) : [];

  // Wipe existing data — tasks first (FK on workers via assignments)
  const existingTasks = await tasksApi.listAll().then((r) => r.items);
  // Delete leaves first to avoid FK / parentId orphaning
  const childCount = new Map<number, number>();
  for (const t of existingTasks) {
    if (t.parentId != null) childCount.set(t.parentId, (childCount.get(t.parentId) || 0) + 1);
  }
  const sorted = [...existingTasks].sort(
    (a, b) => (childCount.get(a.id) || 0) - (childCount.get(b.id) || 0)
  );
  for (const t of sorted) {
    try { await tasksApi.remove(t.id); } catch { /* ignore */ }
  }
  const existingWorkers = await workersApi.list();
  for (const w of existingWorkers) {
    try { await workersApi.remove(w.id); } catch { /* ignore */ }
  }

  // Create workers
  const createdWorkers: Worker[] = [];
  for (const r of workerRows) {
    const name = String(r['이름'] || '').trim();
    if (!name) continue;
    const created = await workersApi.create({
      name,
      department: String(r['소속'] || ''),
      position: String(r['직급'] || ''),
      role: String(r['직책'] || ''),
      capacity: Number(r['일일가용(h)']) || 8,
      loginId: String(r['로그인ID'] || ''),
      authRole: coerceAuthRole(r['권한']),
    });
    createdWorkers.push(created);
  }

  // Pass 1: create tasks without parentId, remember sheetId → newId
  const idMap = new Map<number, number>();
  interface PendingParent { newId: number; parentSheetId: number }
  const pendingParents: PendingParent[] = [];
  let sortCounter = 0;
  for (const r of taskRows) {
    const name = String(r['작업명'] || '').trim();
    if (!name) continue;

    const asgnStr = String(r['담당자'] || '');
    const assignments: { workerId: number; hours: number }[] = [];
    asgnStr
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .forEach((token) => {
        const m = token.match(/^(.+?)(?:\((\d+(?:\.\d+)?)h?\))?$/);
        if (!m) return;
        const nm = m[1].trim();
        const hrs = m[2] ? Number(m[2]) : 4;
        const w = createdWorkers.find((x) => x.name === nm);
        if (w) assignments.push({ workerId: w.id, hours: hrs });
      });

    const created = await tasksApi.create({
      name,
      desc: String(r['설명'] || ''),
      start: formatExcelDate(r['시작일']),
      end: formatExcelDate(r['종료일']),
      progress: Number(r['진행률(%)']) || 0,
      status: coerceStatus(r['상태']),
      priority: coercePriority(r['우선순위']),
      predecessors: String(r['선행작업'] || ''),
      milestone: r['마일스톤'] === 'Y' || r['마일스톤'] === true,
      sortOrder: sortCounter++,
      assignments,
    });

    const sheetId = Number(r['ID']);
    if (!isNaN(sheetId)) idMap.set(sheetId, created.id);
    const parentSheetId = Number(r['상위ID']);
    if (!isNaN(parentSheetId) && parentSheetId > 0) {
      pendingParents.push({ newId: created.id, parentSheetId });
    }
  }

  // Pass 2: link parents
  for (const p of pendingParents) {
    const newParent = idMap.get(p.parentSheetId);
    if (newParent) {
      try { await tasksApi.patch(p.newId, { parentId: newParent }); } catch { /* ignore */ }
    }
  }

  return { workersCreated: createdWorkers.length, tasksCreated: idMap.size };
}
