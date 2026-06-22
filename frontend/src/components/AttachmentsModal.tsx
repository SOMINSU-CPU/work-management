import { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import { attachmentsApi } from '../api/client';
import type { Attachment } from '../api/types';
import { useAuthStore } from '../stores/auth';
import { Paperclip } from 'lucide-react';

interface Props {
  taskId: number;
  taskName: string;
  onClose: () => void;
}

function uid() {
  return Math.random().toString(36).slice(2, 10);
}

function fmtSize(b?: number) {
  if (!b) return '';
  if (b < 1024 * 1024) return `${Math.round(b / 1024)} KB`;
  return `${(b / 1024 / 1024).toFixed(1)} MB`;
}

function fmtDateTime(iso?: string) {
  if (!iso) return '';
  // [v0.9.7_4] UTC → 로컬
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso.replace('T', ' ').slice(0, 16);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const MAX_BYTES = 50 * 1024 * 1024;

/**
 * 첨부 자료 모달
 *
 * 상단: 등록된 게시물 피드 (스크롤)
 * 하단: 통합 Composer (파일/이미지 + 텍스트를 하나의 창에서 작성)
 *
 * 게시물 수정: 수정 버튼 클릭 → 인라인 편집 → 저장
 */
export default function AttachmentsModal({ taskId, taskName, onClose }: Props) {
  const user = useAuthStore((s) => s.user);
  const [items, setItems] = useState<Attachment[]>([]);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  /* ── 통합 Composer 상태 ── */
  const [compText, setCompText] = useState('');
  const [compFile, setCompFile] = useState<File | null>(null);
  const [compPreview, setCompPreview] = useState<string>();
  const fileRef = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState(false);

  /* ── 수정 상태 ── */
  const [editingGroup, setEditingGroup] = useState<string | null>(null);
  const [editTexts, setEditTexts] = useState<Record<number, string>>({});
  const [deletedFiles, setDeletedFiles] = useState<Set<number>>(new Set());
  const [saving, setSaving] = useState(false);

  /* ── 데이터 로드 ── */
  const load = useCallback(async () => {
    setLoading(true);
    try {
      setItems(await attachmentsApi.list(taskId));
    } finally {
      setLoading(false);
    }
  }, [taskId]);

  useEffect(() => {
    load();
  }, [load]);

  /* ── 피드: post_group_id 로 그룹핑 ── */
  const groups = useMemo(() => {
    const map = new Map<string, Attachment[]>();
    for (const a of items) {
      const key = a.postGroupId ? `g${a.postGroupId}` : `i${a.id}`;
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(a);
    }
    const arr = Array.from(map.entries()).map(([key, rows]) => {
      rows.sort((x, y) => (x.blockOrder ?? 0) - (y.blockOrder ?? 0));
      return { key, rows };
    });
    arr.sort((a, b) =>
      (b.rows[0].uploadedAt || '').localeCompare(a.rows[0].uploadedAt || '')
    );
    return arr;
  }, [items]);

  /* ── Composer 파일 처리 ── */
  const handleCompFile = (f: File | null | undefined) => {
    if (compPreview) URL.revokeObjectURL(compPreview);
    if (!f) {
      setCompFile(null);
      setCompPreview(undefined);
      return;
    }
    if (f.size > MAX_BYTES) {
      alert('50MB를 초과하는 파일은 업로드할 수 없습니다.');
      return;
    }
    setCompFile(f);
    setCompPreview(f.type.startsWith('image/') ? URL.createObjectURL(f) : undefined);
  };

  /* ── 새 게시물 등록 ── */
  const submit = async () => {
    if (!compFile && !compText.trim()) {
      alert('파일 또는 텍스트를 입력하세요.');
      return;
    }
    setSubmitting(true);
    try {
      await attachmentsApi.uploadMultiBlock(
        taskId,
        [{ id: uid(), file: compFile, description: compText }],
        user?.name
      );
      setCompText('');
      handleCompFile(null);
      await load();
    } catch (e) {
      console.error(e);
      alert('업로드 실패: 서버 로그 확인');
    } finally {
      setSubmitting(false);
    }
  };

  /* ── Ctrl+Enter 단축키 ── */
  const handleCompKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      submit();
    }
  };

  /* ── 수정 시작 ── */
  const startEdit = (key: string, rows: Attachment[]) => {
    setEditingGroup(key);
    const texts: Record<number, string> = {};
    rows.forEach((r) => {
      texts[r.id] = r.textContent || '';
    });
    setEditTexts(texts);
    setDeletedFiles(new Set());
  };

  /* ── 수정 취소 ── */
  const cancelEdit = () => {
    setEditingGroup(null);
    setEditTexts({});
    setDeletedFiles(new Set());
  };

  /* ── 수정 저장 ── */
  const saveEdit = async (rows: Attachment[]) => {
    setSaving(true);
    try {
      // 1) 파일 삭제가 마킹된 블록: 텍스트가 남아있으면 파일만 제거, 없으면 블록 전체 삭제
      for (const r of rows) {
        if (deletedFiles.has(r.id)) {
          const newText = (editTexts[r.id] ?? '').trim();
          if (newText) {
            // 파일만 제거 (블록은 텍스트 전용으로 유지)
            await attachmentsApi.removeFile(r.id);
          } else {
            // 텍스트도 없으면 블록 자체 삭제
            await attachmentsApi.remove(r.id);
          }
        }
      }
      // 2) 텍스트 변경 저장 (삭제되지 않은 블록만)
      await Promise.all(
        rows.map((r) => {
          if (deletedFiles.has(r.id)) {
            // 파일만 삭제된 경우 텍스트도 갱신
            const newText = (editTexts[r.id] ?? '').trim();
            if (newText && newText !== (r.textContent || '')) {
              return attachmentsApi.updateBlock(r.id, newText);
            }
            return Promise.resolve();
          }
          const newText = editTexts[r.id];
          if (newText !== undefined && newText !== (r.textContent || '')) {
            return attachmentsApi.updateBlock(r.id, newText);
          }
          return Promise.resolve();
        })
      );
      setEditingGroup(null);
      setEditTexts({});
      setDeletedFiles(new Set());
      await load();
    } catch (e) {
      console.error(e);
      alert('수정 실패');
    } finally {
      setSaving(false);
    }
  };

  /* ── 삭제 ── */
  const deleteGroup = async (rows: Attachment[]) => {
    if (!confirm('이 게시물(모든 블록)을 삭제하시겠습니까?')) return;
    await Promise.all(rows.map((r) => attachmentsApi.remove(r.id)));
    await load();
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal att-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3>첨부 자료 — #{taskId} {taskName}</h3>
          <button className="close-btn" onClick={onClose}>×</button>
        </div>

        <div className="att-modal-body">
          {/* ═══════════ 등록된 게시물 (상단, 스크롤) ═══════════ */}
          <div className="att-feed">
            {loading && <div className="empty">로딩 중...</div>}
            {!loading && groups.length === 0 && (
              <div className="empty">아직 등록된 게시물이 없습니다.</div>
            )}
            {!loading &&
              groups.map(({ key, rows }) => {
                const head = rows[0];
                const isEditing = editingGroup === key;
                return (
                  <div className={`att-post${isEditing ? ' editing' : ''}`} key={key}>
                    <div className="att-post-header">
                      <div className="att-post-meta">
                        <span className="att-post-date">🕒 {fmtDateTime(head.uploadedAt)}</span>
                        {head.uploadedBy && (
                          <span className="att-post-author"> · {head.uploadedBy}</span>
                        )}
                      </div>
                      <div className="att-post-actions">
                        {isEditing ? (
                          <>
                            <button
                              className="primary"
                              onClick={() => saveEdit(rows)}
                              disabled={saving}
                            >
                              {saving ? '저장 중...' : '저장'}
                            </button>
                            <button onClick={cancelEdit}>취소</button>
                          </>
                        ) : (
                          <>
                            <button onClick={() => startEdit(key, rows)}>수정</button>
                            <button className="danger" onClick={() => deleteGroup(rows)}>
                              삭제
                            </button>
                          </>
                        )}
                      </div>
                    </div>

                    {rows.map((r) => {
                      const isImage =
                        r.mimeType?.startsWith('image/') ||
                        r.kind === 'post-image' ||
                        r.kind === 'image';
                      const hasFile = !!(r.filename || r.originalName);
                      const fileMarkedDeleted = deletedFiles.has(r.id);
                      return (
                        <div className="att-post-block" key={r.id}>
                          {hasFile && !fileMarkedDeleted && isImage && r.downloadUrl && (
                            <div className="att-post-file">
                              <img src={r.downloadUrl} alt={r.originalName || ''} />
                              {isEditing && (
                                <button
                                  className="att-file-delete-btn"
                                  title="이미지 삭제"
                                  onClick={() => setDeletedFiles((s) => new Set(s).add(r.id))}
                                >
                                  ✕ 이미지 삭제
                                </button>
                              )}
                            </div>
                          )}
                          {hasFile && !fileMarkedDeleted && !isImage && (
                            <div className="att-post-file">
                              <a
                                className="att-post-filechip"
                                href={isEditing ? undefined : r.downloadUrl}
                                target="_blank"
                                rel="noopener"
                                onClick={isEditing ? (e) => e.preventDefault() : undefined}
                              >
                                <div className="att-post-fileicon">
                                  <Paperclip size={18} />
                                </div>
                                <div>
                                  <div className="att-post-filename">
                                    {r.originalName || r.title}
                                  </div>
                                  <div className="att-post-filesize">
                                    {fmtSize(r.sizeBytes)} · 클릭하여 다운로드
                                  </div>
                                </div>
                              </a>
                              {isEditing && (
                                <button
                                  className="att-file-delete-btn"
                                  title="파일 삭제"
                                  onClick={() => setDeletedFiles((s) => new Set(s).add(r.id))}
                                >
                                  ✕ 파일 삭제
                                </button>
                              )}
                            </div>
                          )}
                          {hasFile && fileMarkedDeleted && isEditing && (
                            <div className="att-file-deleted-notice">
                              🗑️ {isImage ? '이미지' : '파일'} 삭제 예정 ({r.originalName || r.title})
                              <button
                                onClick={() => setDeletedFiles((s) => { const n = new Set(s); n.delete(r.id); return n; })}
                              >
                                되돌리기
                              </button>
                            </div>
                          )}
                          {isEditing ? (
                            <textarea
                              className="att-edit-textarea"
                              value={editTexts[r.id] ?? ''}
                              onChange={(e) =>
                                setEditTexts((prev) => ({
                                  ...prev,
                                  [r.id]: e.target.value,
                                }))
                              }
                              rows={4}
                              placeholder="텍스트 입력 (선택)"
                            />
                          ) : (
                            r.textContent && (
                              <div className="att-post-desc">{r.textContent}</div>
                            )
                          )}
                        </div>
                      );
                    })}
                  </div>
                );
              })}
          </div>

          {/* ═══════════ 구분선 ═══════════ */}
          <div className="att-feed-divider">
            <span>새 게시물 작성</span>
          </div>

          {/* ═══════════ 통합 Composer (하단) ═══════════ */}
          <div className="att-composer">
            <div
              className={`att-unified${dragOver ? ' dragover' : ''}`}
              onDragEnter={(e) => {
                e.preventDefault();
                setDragOver(true);
              }}
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={(e) => {
                e.preventDefault();
                if (
                  e.currentTarget === e.target ||
                  !e.currentTarget.contains(e.relatedTarget as Node)
                )
                  setDragOver(false);
              }}
              onDrop={(e) => {
                e.preventDefault();
                setDragOver(false);
                handleCompFile(e.dataTransfer.files?.[0]);
              }}
            >
              {/* 첨부 파일 미리보기 */}
              {compFile && (
                <div className="att-unified-file">
                  {compPreview ? (
                    <img src={compPreview} alt="preview" />
                  ) : (
                    <span className="att-file-chip">
                      📄 {compFile.name} ({fmtSize(compFile.size)})
                    </span>
                  )}
                  <button
                    className="att-file-remove"
                    onClick={() => handleCompFile(null)}
                  >
                    ✕
                  </button>
                </div>
              )}

              {/* 텍스트 입력 */}
              <textarea
                className="att-unified-text"
                placeholder="텍스트를 입력하세요. 파일/이미지를 드래그하거나 📎 버튼으로 첨부할 수 있습니다. (Ctrl+Enter 등록)"
                value={compText}
                onChange={(e) => setCompText(e.target.value)}
                onKeyDown={handleCompKeyDown}
              />
            </div>

            <div className="att-composer-actions">
              <button
                className="att-attach-btn"
                onClick={() => fileRef.current?.click()}
              >
                <Paperclip size={12} style={{ verticalAlign: -2 }} /> 파일 첨부
              </button>
              <input
                type="file"
                ref={fileRef}
                style={{ display: 'none' }}
                onChange={(e) => {
                  handleCompFile(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
              <div style={{ flex: 1 }} />
              <button
                className="primary"
                onClick={submit}
                disabled={submitting}
              >
                {submitting ? '등록 중...' : '게시물 등록'}
              </button>
            </div>
          </div>
        </div>

        <div className="modal-footer">
          <button onClick={onClose}>닫기</button>
        </div>
      </div>
    </div>
  );
}
