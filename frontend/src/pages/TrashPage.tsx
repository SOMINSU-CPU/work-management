import { useCallback, useEffect, useState } from 'react';
import { trashApi } from '../api/client';
import type { DeletedTask } from '../api/types';
import { Trash2, RotateCcw, RefreshCw } from 'lucide-react';

/**
 * [v0.9.8_46] 휴지통 — 삭제된 작업(하위트리 포함) 복구/영구삭제.
 * 삭제 시 작업+하위+담당자/태그가 스냅샷으로 30일간 보관되며, 여기서 복구할 수 있다.
 */
export default function TrashPage() {
  const [items, setItems] = useState<DeletedTask[]>([]);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setItems(await trashApi.list());
    } catch {
      /* noop */
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const handleRestore = async (d: DeletedTask) => {
    const extra = d.taskCount > 1 ? `\n(하위 작업 포함 ${d.taskCount}개가 함께 복구됩니다)` : '';
    if (!confirm(`'${d.name}' 작업을 복구하시겠습니까?${extra}`)) return;
    setBusyId(d.id);
    try {
      await trashApi.restore(d.id);
      await load();
    } catch (e: unknown) {
      const msg = (e as { response?: { data?: { message?: string } }; message?: string });
      alert(msg?.response?.data?.message || msg?.message || '복구 실패');
    } finally {
      setBusyId(null);
    }
  };

  const handlePermanentDelete = async (d: DeletedTask) => {
    if (!confirm(`'${d.name}' 항목을 영구 삭제하시겠습니까?\n이 작업은 되돌릴 수 없습니다.`)) return;
    setBusyId(d.id);
    try {
      await trashApi.remove(d.id);
      await load();
    } catch (e: unknown) {
      const msg = (e as { response?: { data?: { message?: string } }; message?: string });
      alert(msg?.response?.data?.message || msg?.message || '영구 삭제 실패');
    } finally {
      setBusyId(null);
    }
  };

  const fmtDate = (s: string | null) => {
    if (!s) return '-';
    // "yyyy-MM-dd HH:mm:ss[.f]" 또는 ISO 형태 모두 앞 16자(분)까지만
    return s.replace('T', ' ').slice(0, 16);
  };

  return (
    <div className="page trash-page">
      <div className="toolbar">
        <h2><Trash2 size={16} style={{ verticalAlign: -3 }} /> 휴지통</h2>
        <span className="divider" />
        <span style={{ fontSize: 12, color: '#64748b' }}>
          삭제된 작업은 30일간 보관되며, 이후 자동으로 영구 삭제됩니다.
        </span>
        <button className="btn-refresh" onClick={load} disabled={loading} title="새로고침" style={{ marginLeft: 'auto' }}>
          <RefreshCw size={13} className={loading ? 'spin' : ''} style={{ verticalAlign: -2 }} />
        </button>
      </div>

      <table className="data-table">
        <thead>
          <tr>
            <th style={{ width: 40 }}>#</th>
            <th>작업명</th>
            <th>최상위 프로젝트</th>
            <th style={{ width: 90, textAlign: 'right' }}>포함 작업</th>
            <th style={{ width: 120 }}>삭제자</th>
            <th style={{ width: 150 }}>삭제 시각</th>
            <th style={{ width: 100, textAlign: 'right' }}>남은 보관</th>
            <th style={{ width: 170 }}></th>
          </tr>
        </thead>
        <tbody>
          {loading && items.length === 0 && (
            <tr><td colSpan={8} className="empty">로딩 중...</td></tr>
          )}
          {!loading && items.length === 0 && (
            <tr><td colSpan={8} className="empty"><h3>휴지통이 비어 있습니다</h3></td></tr>
          )}
          {items.map((d) => (
            <tr key={d.id}>
              <td>{d.originalId}</td>
              <td><strong>{d.name}</strong></td>
              <td style={{ color: '#64748b' }}>{d.rootName || '-'}</td>
              <td style={{ textAlign: 'right' }}>{d.taskCount > 1 ? `${d.taskCount}개` : '-'}</td>
              <td>{d.deletedBy || '-'}</td>
              <td>{fmtDate(d.deletedAt)}</td>
              <td style={{ textAlign: 'right', color: d.daysLeft <= 3 ? '#e74c3c' : '#475569', fontWeight: d.daysLeft <= 3 ? 700 : 400 }}>
                {d.daysLeft}일
              </td>
              <td style={{ textAlign: 'right' }}>
                <button
                  className="primary"
                  disabled={busyId === d.id}
                  onClick={() => handleRestore(d)}
                  title="복구"
                  style={{ marginRight: 4 }}
                >
                  <RotateCcw size={12} style={{ verticalAlign: -2 }} /> 복구
                </button>
                <button
                  className="danger"
                  disabled={busyId === d.id}
                  onClick={() => handlePermanentDelete(d)}
                  title="영구 삭제 (복구 불가)"
                >
                  영구삭제
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
