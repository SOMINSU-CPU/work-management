import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { boardApi, type BoardPost, type BoardComment } from '../api/client';
import { useAuthStore } from '../stores/auth';
import { MessageSquarePlus, ArrowLeft, Send, Trash2, Pencil, RefreshCw, ImagePlus, X, Check } from 'lucide-react';

const CATEGORY_LABEL: Record<string, string> = {
  improvement: '개선요청',
  qa: 'Q&A',
};
const STATUS_LABEL: Record<string, string> = {
  open: '접수',
  answered: '답변완료',
  closed: '종료',
};
const STATUS_COLOR: Record<string, string> = {
  open: '#3498db',
  answered: '#27ae60',
  closed: '#95a5a6',
};

function fmtDate(iso: string) {
  if (!iso) return '';
  const d = new Date(iso);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mi = String(d.getMinutes()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd} ${hh}:${mi}`;
}

export default function BoardPage() {
  const user = useAuthStore((s) => s.user);
  const userId = user?.id ?? 0;
  const isAdmin = useMemo(() => {
    if (!user) return false;
    return user.authRole === 'admin'
      || user.role === 'Admin' || user.role === '관리자' || user.role === '대표이사';
  }, [user]);

  // 목록 / 상세
  type View = 'list' | 'detail';
  const [view, setView] = useState<View>('list');
  const [posts, setPosts] = useState<BoardPost[]>([]);
  // filterCat 제거 — 목록은 항상 전체 표시, 분류는 등록 시에만 선택
  const [currentPost, setCurrentPost] = useState<BoardPost | null>(null);
  const [loading, setLoading] = useState(false);

  // 등록/수정 모달
  const [modalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<'write' | 'edit'>('write');
  const [formCat, setFormCat] = useState('improvement');
  const [formTitle, setFormTitle] = useState('');
  const [formContent, setFormContent] = useState('');
  const [formErr, setFormErr] = useState('');
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const [uploading, setUploading] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Memoize object URLs for pending files to avoid creating new URLs on every render
  const pendingFileUrls = useMemo(() => pendingFiles.map((f) => URL.createObjectURL(f)), [pendingFiles]);
  useEffect(() => {
    return () => { pendingFileUrls.forEach((url) => URL.revokeObjectURL(url)); };
  }, [pendingFileUrls]);

  // 댓글
  const [commentText, setCommentText] = useState('');
  const [editingCommentId, setEditingCommentId] = useState<number | null>(null);
  const [editingCommentText, setEditingCommentText] = useState('');

  /* ══════ 데이터 로드 ══════ */
  const loadList = useCallback(async () => {
    if (!userId) return;
    setLoading(true);
    try {
      const data = await boardApi.list(userId);
      setPosts(data);
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => { loadList(); }, [loadList]);

  const openDetail = async (id: number) => {
    setLoading(true);
    try {
      const data = await boardApi.detail(id, userId);
      setCurrentPost(data);
      setView('detail');
    } finally {
      setLoading(false);
    }
  };

  const goList = () => { setView('list'); setCurrentPost(null); loadList(); };

  /* ══════ 모달 열기/닫기 ══════ */
  const openWriteModal = () => {
    setModalMode('write');
    setFormCat('improvement');
    setFormTitle('');
    setFormContent('');
    setFormErr('');
    setPendingFiles([]);
    setModalOpen(true);
  };

  const openEditModal = () => {
    if (!currentPost) return;
    setModalMode('edit');
    setFormCat(currentPost.category);
    setFormTitle(currentPost.title);
    setFormContent(currentPost.content || '');
    setFormErr('');
    setPendingFiles([]);
    setModalOpen(true);
  };

  const closeModal = () => { setModalOpen(false); setFormErr(''); setPendingFiles([]); };

  /* ══════ 이미지 처리 (드래그앤드롭 / 붙여넣기 / 클릭) ══════ */
  const addImageFiles = (files: File[]) => {
    const images = files.filter((f) => f.type.startsWith('image/'));
    if (images.length > 0) setPendingFiles((prev) => [...prev, ...images]);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    addImageFiles(Array.from(e.dataTransfer.files));
  };

  const handleDragOver = (e: React.DragEvent) => { e.preventDefault(); e.stopPropagation(); };

  const handlePaste = (e: React.ClipboardEvent) => {
    const items = e.clipboardData.items;
    const files: File[] = [];
    for (let i = 0; i < items.length; i++) {
      if (items[i].type.startsWith('image/')) {
        const f = items[i].getAsFile();
        if (f) files.push(f);
      }
    }
    if (files.length > 0) {
      e.preventDefault();
      addImageFiles(files);
    }
  };

  const handleFileInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    addImageFiles(Array.from(e.target.files || []));
    e.target.value = '';
  };

  const removePendingFile = (idx: number) => {
    setPendingFiles((prev) => prev.filter((_, i) => i !== idx));
  };

  /* ══════ 게시글 저장 ══════ */
  const handleSubmit = async () => {
    if (!formTitle.trim()) { setFormErr('제목을 입력하세요.'); return; }
    if (!formContent.trim()) { setFormErr('내용을 입력하세요.'); return; }
    setFormErr('');
    setUploading(true);
    try {
      let postId: number;
      if (modalMode === 'edit' && currentPost) {
        await boardApi.update(currentPost.id, {
          requesterId: userId,
          title: formTitle.trim(),
          content: formContent.trim(),
        });
        postId = currentPost.id;
      } else {
        const res = await boardApi.create({
          category: formCat,
          title: formTitle.trim(),
          content: formContent.trim(),
          authorId: userId,
        });
        postId = res.id;
      }
      if (pendingFiles.length > 0) {
        await boardApi.uploadImages(postId, pendingFiles, userId);
      }
      setPendingFiles([]);
      closeModal();
      await openDetail(postId);
    } catch (e: any) {
      setFormErr(e?.response?.data?.message || '저장 실패');
    } finally {
      setUploading(false);
    }
  };

  /* ══════ 게시글 삭제 (본인 + 관리자) ══════ */
  const handleDeletePost = async (postId: number) => {
    if (!confirm('이 게시글을 삭제하시겠습니까?')) return;
    try {
      await boardApi.remove(postId, userId);
      if (view === 'detail') { setView('list'); setCurrentPost(null); }
      loadList();
    } catch (e: any) {
      alert(e?.response?.data?.message || '삭제 실패');
    }
  };

  /* ══════ 이미지 삭제 ══════ */
  const handleDeleteImage = async (imageId: number) => {
    if (!confirm('이 이미지를 삭제하시겠습니까?')) return;
    try {
      await boardApi.removeImage(imageId, userId);
      if (currentPost) await openDetail(currentPost.id);
    } catch (e: any) {
      alert(e?.response?.data?.message || '이미지 삭제 실패');
    }
  };

  /* ══════ 상태 변경 ══════ */
  const handleStatusChange = async (status: string) => {
    if (!currentPost) return;
    try {
      await boardApi.update(currentPost.id, { requesterId: userId, status });
      await openDetail(currentPost.id);
    } catch (e: any) {
      alert(e?.response?.data?.message || '상태 변경 실패');
    }
  };

  /* ══════ 댓글 ══════ */
  const handleComment = async () => {
    if (!currentPost || !commentText.trim()) return;
    try {
      await boardApi.addComment(currentPost.id, { content: commentText.trim(), authorId: userId });
      setCommentText('');
      await openDetail(currentPost.id);
    } catch (e: any) {
      alert(e?.response?.data?.message || '댓글 작성 실패');
    }
  };

  const handleDeleteComment = async (commentId: number) => {
    if (!confirm('이 댓글을 삭제하시겠습니까?')) return;
    try {
      await boardApi.removeComment(commentId, userId);
      if (currentPost) await openDetail(currentPost.id);
    } catch (e: any) {
      alert(e?.response?.data?.message || '삭제 실패');
    }
  };

  const startEditComment = (c: BoardComment) => {
    setEditingCommentId(c.id);
    setEditingCommentText(c.content);
  };

  const cancelEditComment = () => {
    setEditingCommentId(null);
    setEditingCommentText('');
  };

  const saveEditComment = async () => {
    if (!editingCommentId || !editingCommentText.trim()) return;
    try {
      await boardApi.updateComment(editingCommentId, { content: editingCommentText.trim(), requesterId: userId });
      cancelEditComment();
      if (currentPost) await openDetail(currentPost.id);
    } catch (e: any) {
      alert(e?.response?.data?.message || '수정 실패');
    }
  };

  const canComment = currentPost?.mine || isAdmin;
  const canDeletePost = (p: BoardPost) => p.mine || isAdmin;

  return (
    <div className="page board-page">
      {/* ═══════ 목록 뷰 ═══════ */}
      {view === 'list' && (
        <>
          <div className="board-toolbar board-toolbar-left">
            <button className="primary" onClick={openWriteModal}>
              <MessageSquarePlus size={13} style={{ verticalAlign: -2 }} /> 글쓰기
            </button>
            <button className="btn-refresh" onClick={loadList} title="새로고침"><RefreshCw size={13} /></button>
          </div>

          {loading && <div style={{ textAlign: 'center', padding: 32, color: '#888' }}>로딩 중...</div>}

          <div className="board-list-wrap">
          <table className="data-table board-table">
            <thead>
              <tr>
                <th style={{ width: 40 }}>#</th>
                <th style={{ width: 80 }}>분류</th>
                <th>제목</th>
                <th style={{ width: 70 }}>상태</th>
                <th style={{ width: 50 }}>댓글</th>
                <th style={{ width: 130 }}>등록일</th>
                <th style={{ width: 40 }}></th>
              </tr>
            </thead>
            <tbody>
              {posts.length === 0 && !loading && (
                <tr><td colSpan={7} style={{ textAlign: 'center', color: '#aaa', padding: 32 }}>등록된 게시글이 없습니다.</td></tr>
              )}
              {posts.map((p) => (
                <tr key={p.id} className="board-row">
                  <td style={{ textAlign: 'center', cursor: 'pointer' }} onClick={() => openDetail(p.id)}>{p.id}</td>
                  <td style={{ cursor: 'pointer' }} onClick={() => openDetail(p.id)}>
                    <span className={`board-cat board-cat-${p.category}`}>
                      {CATEGORY_LABEL[p.category] || p.category}
                    </span>
                  </td>
                  <td className="board-title-cell" style={{ cursor: 'pointer' }} onClick={() => openDetail(p.id)}>
                    {p.title}
                    {p.imageCount > 0 && <span className="board-img-badge" title={`이미지 ${p.imageCount}개`}><ImagePlus size={11} /></span>}
                    {p.mine && <span className="board-mine-badge">내 글</span>}
                  </td>
                  <td style={{ cursor: 'pointer' }} onClick={() => openDetail(p.id)}>
                    <span className="board-status" style={{ color: STATUS_COLOR[p.status] || '#888' }}>
                      {STATUS_LABEL[p.status] || p.status}
                    </span>
                  </td>
                  <td style={{ textAlign: 'center', cursor: 'pointer' }} onClick={() => openDetail(p.id)}>{p.commentCount > 0 ? p.commentCount : '-'}</td>
                  <td style={{ fontSize: 12, color: '#666', cursor: 'pointer' }} onClick={() => openDetail(p.id)}>{fmtDate(p.createdAt)}</td>
                  <td>
                    {canDeletePost(p) && (
                      <button className="board-row-del" onClick={(e) => { e.stopPropagation(); handleDeletePost(p.id); }} title="삭제">
                        <Trash2 size={12} />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </>
      )}

      {/* ═══════ 상세 뷰 ═══════ */}
      {view === 'detail' && currentPost && (
        <div className="board-detail">
          <div className="board-detail-header">
            <button className="board-back" onClick={goList}><ArrowLeft size={14} /> 목록</button>
            <div className="board-detail-actions">
              {(currentPost.mine || isAdmin) && (
                <select value={currentPost.status} onChange={(e) => handleStatusChange(e.target.value)}>
                  <option value="open">접수</option>
                  <option value="answered">답변완료</option>
                  <option value="closed">종료</option>
                </select>
              )}
              {currentPost.mine && (
                <button onClick={openEditModal}><Pencil size={12} /> 수정</button>
              )}
              {canDeletePost(currentPost) && (
                <button className="danger" onClick={() => handleDeletePost(currentPost.id)}><Trash2 size={12} /> 삭제</button>
              )}
            </div>
          </div>

          <div className="board-detail-meta">
            <span className={`board-cat board-cat-${currentPost.category}`}>
              {CATEGORY_LABEL[currentPost.category] || currentPost.category}
            </span>
            <span className="board-status" style={{ color: STATUS_COLOR[currentPost.status] || '#888' }}>
              {STATUS_LABEL[currentPost.status] || currentPost.status}
            </span>
            <span style={{ color: '#888', fontSize: 12 }}>{fmtDate(currentPost.createdAt)}</span>
            {currentPost.mine && <span className="board-mine-badge">내 글</span>}
          </div>

          <h2 className="board-detail-title">{currentPost.title}</h2>
          <div className="board-detail-content">{currentPost.content}</div>

          {/* 이미지 갤러리 */}
          {currentPost.images && currentPost.images.length > 0 && (
            <div className="board-images">
              <h4>첨부 이미지 ({currentPost.images.length})</h4>
              <div className="board-image-grid">
                {currentPost.images.map((img) => (
                  <div key={img.id} className="board-image-item">
                    <a href={img.url} target="_blank" rel="noopener noreferrer">
                      <img src={img.url} alt={img.originalName} />
                    </a>
                    <div className="board-image-name">{img.originalName}</div>
                    {currentPost.mine && (
                      <button className="board-image-del" onClick={() => handleDeleteImage(img.id)} title="삭제">
                        <X size={12} />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 댓글 영역 */}
          <div className="board-comments">
            <h4>댓글 ({currentPost.comments?.length || 0})</h4>
            {currentPost.comments?.map((c) => (
              <div key={c.id} className={`board-comment ${c.isAdmin ? 'board-comment-admin' : ''}`}>
                <div className="board-comment-header">
                  <span className="board-comment-author">
                    {c.isAdmin ? '관리자' : (c.mine ? '작성자 (나)' : '익명')}
                  </span>
                  <span className="board-comment-date">{fmtDate(c.createdAt)}</span>
                  <span className="board-comment-actions">
                    {c.mine && editingCommentId !== c.id && (
                      <button className="board-comment-btn" onClick={() => startEditComment(c)} title="수정">
                        <Pencil size={11} />
                      </button>
                    )}
                    {(c.mine || isAdmin) && editingCommentId !== c.id && (
                      <button className="board-comment-btn board-comment-del" onClick={() => handleDeleteComment(c.id)} title="삭제">
                        <Trash2 size={11} />
                      </button>
                    )}
                  </span>
                </div>
                {editingCommentId === c.id ? (
                  <div className="board-comment-edit">
                    <textarea
                      value={editingCommentText}
                      onChange={(e) => setEditingCommentText(e.target.value)}
                      rows={3}
                    />
                    <div className="board-comment-edit-actions">
                      <button className="primary" onClick={saveEditComment} disabled={!editingCommentText.trim()}>
                        <Check size={12} /> 저장
                      </button>
                      <button onClick={cancelEditComment}>취소</button>
                    </div>
                  </div>
                ) : (
                  <div className="board-comment-body">{c.content}</div>
                )}
              </div>
            ))}

            {canComment ? (
              <div className="board-comment-form">
                <textarea
                  value={commentText}
                  onChange={(e) => setCommentText(e.target.value)}
                  placeholder="댓글을 입력하세요..."
                  rows={3}
                />
                <button className="primary" onClick={handleComment} disabled={!commentText.trim()}>
                  <Send size={12} /> 등록
                </button>
              </div>
            ) : (
              <div className="board-comment-noperm">
                게시글 작성자와 관리자만 댓글을 작성할 수 있습니다.
              </div>
            )}
          </div>
        </div>
      )}

      {/* ═══════ 등록/수정 모달 ═══════ */}
      {modalOpen && (
        <div className="modal-overlay active" onClick={closeModal}>
          <div className="board-modal" onClick={(e) => e.stopPropagation()}>
            <div className="board-modal-header">
              <h3>{modalMode === 'edit' ? '게시글 수정' : '새 글 작성'}</h3>
              <button className="close-btn" onClick={closeModal}>×</button>
            </div>
            <div className="board-modal-body">
              <div className="board-modal-row">
                <label>분류</label>
                <select value={formCat} onChange={(e) => setFormCat(e.target.value)} disabled={modalMode === 'edit'}>
                  <option value="improvement">개선요청</option>
                  <option value="qa">Q&A</option>
                </select>
              </div>
              <div className="board-modal-row">
                <label>제목 *</label>
                <input type="text" value={formTitle} onChange={(e) => setFormTitle(e.target.value)} placeholder="제목을 입력하세요" autoFocus />
              </div>
              <div className="board-modal-row">
                <label>내용 * <span className="board-img-hint">( 이미지: 붙여넣기 / 드래그앤드롭 / 영역 클릭 )</span></label>
                <div
                  className={`board-editor-area ${pendingFiles.length > 0 ? 'has-images' : ''}`}
                  onDrop={handleDrop}
                  onDragOver={handleDragOver}
                  onClick={(e) => {
                    // textarea 외부 영역 클릭 시 파일 선택
                    if (e.target === e.currentTarget) fileInputRef.current?.click();
                  }}
                >
                  <textarea
                    ref={textareaRef}
                    value={formContent}
                    onChange={(e) => setFormContent(e.target.value)}
                    onPaste={handlePaste}
                    onDrop={handleDrop}
                    onDragOver={handleDragOver}
                    placeholder="내용을 입력하세요&#10;&#10;이미지를 붙여넣기(Ctrl+V) 하거나 드래그하여 첨부할 수 있습니다."
                    rows={10}
                  />
                  <input type="file" ref={fileInputRef} accept="image/*" multiple onChange={handleFileInput} style={{ display: 'none' }} />

                  {/* 첨부된 이미지 미리보기 */}
                  {(pendingFiles.length > 0 || (modalMode === 'edit' && currentPost?.images && currentPost.images.length > 0)) && (
                    <div className="board-editor-images">
                      {/* 기존 이미지 (수정 시) */}
                      {modalMode === 'edit' && currentPost?.images?.map((img) => (
                        <div key={`ex-${img.id}`} className="board-editor-thumb">
                          <img src={img.url} alt={img.originalName} />
                          <button onClick={() => handleDeleteImage(img.id)} title="삭제"><X size={11} /></button>
                          <span className="board-editor-thumb-name">{img.originalName}</span>
                        </div>
                      ))}
                      {/* 새 이미지 */}
                      {pendingFiles.map((f, i) => (
                        <div key={`new-${i}`} className="board-editor-thumb">
                          <img src={pendingFileUrls[i]} alt={f.name} />
                          <button onClick={() => removePendingFile(i)} title="삭제"><X size={11} /></button>
                          <span className="board-editor-thumb-name">{f.name}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
              {formErr && <div className="board-write-err">{formErr}</div>}
            </div>
            <div className="board-modal-footer">
              <button onClick={closeModal}>취소</button>
              <button className="primary" onClick={handleSubmit} disabled={uploading}>
                {uploading ? '저장 중...' : (modalMode === 'edit' ? '수정' : '등록')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
