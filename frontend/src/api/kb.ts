import api from './client';

export interface KbProject {
  id: number;
  code: string;
  name: string;
  description?: string | null;
  articleSeq?: number;
  sortOrder?: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface KbArticle {
  id: number;
  projectId: number;
  parentId?: number | null;
  kind: 'article' | 'folder';
  articleNum: number;
  refCode: string;
  sortOrder: number;
  title: string;
  content?: string | null;
  draftContent?: string | null;
  draftUpdatedAt?: string | null;
  hasDraft?: boolean;
  visibility: 'all' | 'group' | 'team' | 'personal';
  visibilityOrgId?: number | null;
  createdById?: number | null;
  updatedById?: number | null;
  createdAt?: string;
  updatedAt?: string;
  tags?: string[];
}

export interface KbTaskLink {
  id: number;
  articleId: number;
  taskId: number;
}

export interface KbAttachment {
  id: number;
  articleId: number;
  filename: string;
  originalName: string;
  mimeType?: string;
  sizeBytes: number;
  uploadedBy?: string;
  uploadedAt?: string;
}

export interface KbComment {
  id: number;
  articleId: number;
  authorId?: number;
  authorName?: string;
  body: string;
  createdAt?: string;
}

export interface KbVersion {
  id: number;
  articleId?: number;
  versionNo: number;
  title: string;
  content?: string | null;
  changedById?: number;
  changedByName?: string;
  changedAt?: string;
  contentLen?: number;
}

export const kbApi = {
  // Projects
  listProjects: () => api.get<KbProject[]>('/api/kb/projects').then((r) => r.data),
  createProject: (body: Partial<KbProject>) =>
    api.post<KbProject>('/api/kb/projects', body).then((r) => r.data),
  updateProject: (id: number, body: Partial<KbProject>) =>
    api.put<KbProject>(`/api/kb/projects/${id}`, body).then((r) => r.data),
  deleteProject: (id: number) =>
    api.delete(`/api/kb/projects/${id}`).then((r) => r.data),

  // Articles
  tree: (projectId: number) =>
    api.get<KbArticle[]>(`/api/kb/articles/tree`, { params: { projectId } }).then((r) => r.data),
  get: (id: number) => api.get<KbArticle>(`/api/kb/articles/${id}`).then((r) => r.data),
  create: (body: Partial<KbArticle> & { projectId: number; userId?: number }) =>
    api.post<KbArticle>('/api/kb/articles', body).then((r) => r.data),
  update: (id: number, body: Partial<KbArticle> & { userId?: number; tags?: string[] }) =>
    api.put<KbArticle>(`/api/kb/articles/${id}`, body).then((r) => r.data),
  saveDraft: (id: number, draftContent: string, userId?: number) =>
    api.patch(`/api/kb/articles/${id}/draft`, { draftContent, userId }).then((r) => r.data),
  discardDraft: (id: number) =>
    api.delete(`/api/kb/articles/${id}/draft`).then((r) => r.data),
  getByRef: (refCode: string) =>
    api.get<KbArticle>(`/api/kb/articles/by-ref/${encodeURIComponent(refCode)}`).then((r) => r.data),
  move: (id: number, body: { parentId?: number | null; sortOrder?: number }) =>
    api.post(`/api/kb/articles/${id}/move`, body).then((r) => r.data),
  remove: (id: number) => api.delete(`/api/kb/articles/${id}`).then((r) => r.data),
  setTags: (id: number, tags: string[]) =>
    api.post(`/api/kb/articles/${id}/tags`, { tags }).then((r) => r.data),
  search: (projectId: number | null, q: string, limit = 30) =>
    api.get<KbArticle[]>('/api/kb/articles/search', {
      params: { projectId: projectId ?? undefined, q, limit },
    }).then((r) => r.data),

  // Task links
  linkTask: (articleId: number, taskId: number) =>
    api.post(`/api/kb/articles/${articleId}/task-links`, { taskId }).then((r) => r.data),
  unlinkTask: (articleId: number, taskId: number) =>
    api.delete(`/api/kb/articles/${articleId}/task-links/${taskId}`).then((r) => r.data),
  articleLinks: (articleId: number) =>
    api.get<KbTaskLink[]>(`/api/kb/articles/${articleId}/task-links`).then((r) => r.data),
  taskLinks: (taskId: number) =>
    api.get<KbTaskLink[]>('/api/kb/task-links', { params: { taskId } }).then((r) => r.data),
  /** 기술자료 링크가 1개 이상 존재하는 task ID 집합 — ⋯ 메뉴 활성화 판정용 경량 조회 */
  linkedTaskIds: () =>
    api.get<{ taskIds: number[] }>('/api/kb/task-links/task-ids').then((r) => r.data.taskIds),

  // Favorites
  toggleFavorite: (articleId: number, workerId: number) =>
    api.post<{ favorited: boolean }>(`/api/kb/articles/${articleId}/favorite`, { workerId }).then((r) => r.data),
  favorites: (workerId: number) =>
    api.get<number[]>('/api/kb/favorites', { params: { workerId } }).then((r) => r.data),

  // Export
  exportMarkdownUrl: (id: number) => `/api/kb/articles/${id}/export/md`,

  // Attachments
  listAttachments: (articleId: number) =>
    api.get<KbAttachment[]>(`/api/kb/articles/${articleId}/attachments`).then((r) => r.data),
  uploadAttachment: (articleId: number, file: File, uploadedBy?: string) => {
    const fd = new FormData();
    fd.append('file', file);
    if (uploadedBy) fd.append('uploadedBy', uploadedBy);
    return api.post<KbAttachment>(`/api/kb/articles/${articleId}/attachments`, fd, {
      headers: { 'Content-Type': 'multipart/form-data' },
    }).then((r) => r.data);
  },
  attachmentDownloadUrl: (id: number) => `/api/kb/attachments/${id}/download`,
  deleteAttachment: (id: number) =>
    api.delete(`/api/kb/attachments/${id}`).then((r) => r.data),

  // Comments
  listComments: (articleId: number) =>
    api.get<KbComment[]>(`/api/kb/articles/${articleId}/comments`).then((r) => r.data),
  createComment: (articleId: number, authorId: number | undefined, body: string) =>
    api.post<KbComment>(`/api/kb/articles/${articleId}/comments`, { authorId, body }).then((r) => r.data),
  deleteComment: (id: number) =>
    api.delete(`/api/kb/comments/${id}`).then((r) => r.data),

  // Versions
  listVersions: (articleId: number) =>
    api.get<KbVersion[]>(`/api/kb/articles/${articleId}/versions`).then((r) => r.data),
  getVersion: (versionId: number) =>
    api.get<KbVersion>(`/api/kb/versions/${versionId}`).then((r) => r.data),
  restoreVersion: (versionId: number, userId?: number) =>
    api.post(`/api/kb/versions/${versionId}/restore`, { userId }).then((r) => r.data),
};
