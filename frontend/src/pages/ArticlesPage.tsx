import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  kbApi, type KbArticle, type KbProject,
  type KbAttachment, type KbComment, type KbTaskLink, type KbVersion,
} from '../api/kb';
import { tasksApi, workersApi } from '../api/client';
import type { Task } from '../api/types';
import { useAuthStore } from '../stores/auth';
import { useNavigate } from 'react-router-dom';
import {
  BookOpen, ChevronDown, ChevronRight, FileText, Folder,
  Plus, Pencil, Trash2, Star, Copy, Download,
  Search as SearchIcon, RefreshCw, X as XIcon,
  MoreHorizontal, Paperclip, FileDown, Tag as TagIcon,
  Settings, Check, Link2, Upload, MessageCircle,
  Globe, Users as UsersIcon, Lock,
  History,
} from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import remarkBreaks from 'remark-breaks';
import remarkGfm from 'remark-gfm';
import rehypeHighlight from 'rehype-highlight';
// [v0.9.7_151] raw HTML (예: <img style="width:..">) 을 그대로 렌더 — 자료 본문의 이미지 크기 보존
import rehypeRaw from 'rehype-raw';
import 'highlight.js/styles/github.css';
import ConfirmDialog, { type ConfirmOptions } from '../components/ConfirmDialog';
import RichEditor from '../components/RichEditor';
import React from 'react';
// 다이어그램 렌더러는 실제 사용 시점에만 로드 (초기 번들 축소)
const Mermaid = React.lazy(() => import('../components/Mermaid'));
const PlantUML = React.lazy(() => import('../components/PlantUML'));

type KbNode = KbArticle & { children?: KbNode[] };

function buildTree(flat: KbArticle[]): KbNode[] {
  const byId = new Map<number, KbNode>();
  flat.forEach((a) => byId.set(a.id, { ...a, children: [] }));
  const roots: KbNode[] = [];
  byId.forEach((n) => {
    if (n.parentId != null && byId.has(n.parentId)) {
      byId.get(n.parentId)!.children!.push(n);
    } else {
      roots.push(n);
    }
  });
  const sortRec = (arr: KbNode[]) => {
    arr.sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id);
    arr.forEach((n) => n.children && n.children.length > 0 && sortRec(n.children));
  };
  sortRec(roots);
  return roots;
}

function filterTree(nodes: KbNode[], q: string): KbNode[] {
  if (!q.trim()) return nodes;
  const k = q.trim().toLowerCase();
  const walk = (arr: KbNode[]): KbNode[] => {
    const out: KbNode[] = [];
    for (const n of arr) {
      const childMatches = n.children ? walk(n.children) : [];
      const self = n.title.toLowerCase().includes(k) || (n.refCode || '').toLowerCase().includes(k);
      if (self || childMatches.length > 0) {
        out.push({ ...n, children: childMatches });
      }
    }
    return out;
  };
  return walk(nodes);
}

function slugifyText(text: string): string {
  return text.toLowerCase().replace(/[^\w가-힣0-9]+/g, '-').replace(/^-|-$/g, '');
}

function childrenToText(children: unknown): string {
  if (children == null) return '';
  if (typeof children === 'string' || typeof children === 'number') return String(children);
  if (Array.isArray(children)) return children.map(childrenToText).join('');
  if (typeof children === 'object' && 'props' in (children as Record<string, unknown>)) {
    const p = (children as { props?: { children?: unknown } }).props;
    return childrenToText(p?.children);
  }
  return '';
}

function extractToc(md: string): { level: number; text: string; id: string }[] {
  const out: { level: number; text: string; id: string }[] = [];
  const lines = (md || '').split('\n');
  let inCode = false;
  for (const line of lines) {
    if (line.trim().startsWith('```')) { inCode = !inCode; continue; }
    if (inCode) continue;
    const m = /^(#{1,4})\s+(.+?)\s*$/.exec(line);
    if (m) {
      const text = m[2].replace(/[*_`]/g, '').trim();
      const id = slugifyText(text);
      out.push({ level: m[1].length, text, id });
    }
  }
  return out;
}

function slugifyHeadings(md: string): string {
  // ReactMarkdown 이 h 태그에 자동 id 부여해주지 않으므로 단순 패스쓰루 — TOC 클릭은 rehype-slug 로도 가능하지만 경량화
  return md;
}

/**
 * 본문 내 다이어그램 소스가 fenced code block 없이 나열되어 있어도 렌더되게 전처리.
 * - `@startXxx ... @endXxx` 범위 → ```plantuml
 * - `classDiagram|flowchart|sequenceDiagram|graph [TD|LR|…]|gantt|stateDiagram|erDiagram|journey|pie|mindmap|timeline`
 *   로 시작하는 블록(공백 줄 또는 EOF 전까지) → ```mermaid
 * 이미 fenced 된 블록 내부는 건드리지 않음.
 */
/**
 * 다이어그램 본문에 turndown 이 추가한 마크다운 이스케이프를 원복.
 * 예) `\\n` → `\n`, `\_` → `_`, `\*` → `*`, `\\` → `\`, `\.` → `.`
 * 또 리치 에디터가 문단 사이에 빈 줄 보존용으로 넣은 `&nbsp;` 라인을 제거.
 */
function unescapeDiagramLines(lines: string[]): string[] {
  return lines
    .filter((ln) => ln.trim() !== '&nbsp;')
    .map((ln) => ln.replace(/\\([\\`*_{}\[\]()#+\-.!>~|])/g, '$1'));
}

function wrapDiagramBlocks(md: string): string {
  if (!md) return md;
  const lines = md.split('\n');
  const out: string[] = [];
  let inFence = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();
    if (/^```/.test(trimmed)) { inFence = !inFence; out.push(line); continue; }
    if (inFence) { out.push(line); continue; }
    // 이스케이프된 @startXxx 도 감지 (`\@startuml` 처럼 저장된 경우)
    const pumlStart = /^\\?@start(uml|mindmap|salt|wbs|gantt|yaml|json)\b/.exec(trimmed);
    if (pumlStart) {
      const tag = pumlStart[1];
      const buf: string[] = [line];
      let j = i + 1;
      while (j < lines.length) {
        buf.push(lines[j]);
        if (new RegExp(`^\\\\?@end${tag}\\b`).test(lines[j].trim())) { break; }
        j++;
      }
      out.push('```plantuml', ...unescapeDiagramLines(buf), '```');
      i = j;
      continue;
    }
    // Mermaid: 키워드 시작 → 빈 줄 전까지
    if (/^(classDiagram|flowchart(\s+(TD|LR|BT|RL))?|sequenceDiagram|graph\s+(TD|LR|BT|RL)|gantt|stateDiagram(-v2)?|erDiagram|journey|pie|mindmap|timeline)\b/.test(trimmed)) {
      const buf: string[] = [line];
      let j = i + 1;
      while (j < lines.length && lines[j].trim() !== '') {
        buf.push(lines[j]);
        j++;
      }
      out.push('```mermaid', ...unescapeDiagramLines(buf), '```');
      i = j - 1;
      continue;
    }
    out.push(line);
  }
  return out.join('\n');
}

function formatRelative(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  const diffMs = Date.now() - d.getTime();
  const sec = Math.floor(diffMs / 1000);
  if (sec < 60) return '방금 전';
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}분 전`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}시간 전`;
  const day = Math.floor(hr / 24);
  if (day < 30) return `${day}일 전`;
  const mo = Math.floor(day / 30);
  if (mo < 12) return `${mo}개월 전`;
  return `${Math.floor(mo / 12)}년 전`;
}

function fmtFullTime(iso?: string | null): string {
  if (!iso) return '-';
  // [v0.9.7_4] UTC → 로컬 타임존
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso.replace('T', ' ').slice(0, 19);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

/** [v0.9.7_4] 짧은 일시 (분까지) — UTC → 로컬 */
function fmtShortTime(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso.replace('T', ' ').slice(0, 16);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export default function ArticlesPage() {
  const user = useAuthStore((s) => s.user);
  const navigate = useNavigate();
  const [workerMap, setWorkerMap] = useState<Map<number, string>>(new Map());
  const [projects, setProjects] = useState<KbProject[]>([]);
  // [v0.9.7_112] projectId 도 localStorage 영속 — 페이지 진입 시 마지막 프로젝트 컨텍스트 복원하여 selectedId 와 카테고리 불일치 방지
  const [projectId, setProjectId] = useState<number | null>(() => {
    try {
      const raw = localStorage.getItem('pmtool_kb_projectId_v1');
      if (raw) return JSON.parse(raw) as number | null;
    } catch { /* ignore */ }
    return null;
  });
  useEffect(() => {
    try {
      if (projectId == null) localStorage.removeItem('pmtool_kb_projectId_v1');
      else localStorage.setItem('pmtool_kb_projectId_v1', JSON.stringify(projectId));
    } catch { /* ignore */ }
  }, [projectId]);
  const [tree, setTree] = useState<KbNode[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<number | null>(() => {
    try {
      const raw = localStorage.getItem('pmtool_kb_selectedId_v1');
      if (raw) return JSON.parse(raw);
    } catch { /* ignore */ }
    return null;
  });
  useEffect(() => {
    try {
      if (selectedId == null) localStorage.removeItem('pmtool_kb_selectedId_v1');
      else localStorage.setItem('pmtool_kb_selectedId_v1', JSON.stringify(selectedId));
    } catch { /* ignore */ }
  }, [selectedId]);
  const [selected, setSelected] = useState<KbArticle | null>(null);
  const [expanded, setExpanded] = useState<Set<number>>(() => {
    try {
      const raw = localStorage.getItem('pmtool_kb_expanded_v1');
      if (raw) {
        const arr = JSON.parse(raw) as number[];
        return new Set(Array.isArray(arr) ? arr : []);
      }
    } catch { /* ignore */ }
    return new Set();
  });
  // expanded 상태 → localStorage 저장
  useEffect(() => {
    try {
      localStorage.setItem('pmtool_kb_expanded_v1', JSON.stringify(Array.from(expanded)));
    } catch { /* ignore */ }
  }, [expanded]);
  const [filter, setFilter] = useState('');
  const [editMode, setEditMode] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editContent, setEditContent] = useState('');
  const [searchQ, setSearchQ] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchModeOpen, setSearchModeOpen] = useState(false);
  const [searchFilters, setSearchFilters] = useState<string[]>([]);
  const [filterInput, setFilterInput] = useState('');
  const searchWrapRef = useRef<HTMLDivElement | null>(null);
  const [searchResults, setSearchResults] = useState<KbArticle[]>([]);
  const [menuOpen, setMenuOpen] = useState(false);
  const [projMgrOpen, setProjMgrOpen] = useState(false);
  const [confirmOpts, setConfirmOpts] = useState<ConfirmOptions | null>(null);
  // 확장 기능 상태
  const [attachments, setAttachments] = useState<KbAttachment[]>([]);
  const [comments, setComments] = useState<KbComment[]>([]);
  const [taskLinks, setTaskLinks] = useState<KbTaskLink[]>([]);
  const [favoriteIds, setFavoriteIds] = useState<Set<number>>(new Set());
  const [newComment, setNewComment] = useState('');
  const [editVisibility, setEditVisibility] = useState<'all' | 'group' | 'team' | 'personal'>('all');
  const [editTags, setEditTags] = useState<string[]>([]);
  const [tagInput, setTagInput] = useState('');
  const [taskPickerOpen, setTaskPickerOpen] = useState(false);
  const [taskPickerQ, setTaskPickerQ] = useState('');
  const [allTasksCache, setAllTasksCache] = useState<Task[]>([]);
  const uploadInputRef = useRef<HTMLInputElement | null>(null);
  // 트리 드래그앤드롭
  const [dragOverId, setDragOverId] = useState<number | null>(null);
  // 버전 이력 모달
  const [versionsOpen, setVersionsOpen] = useState(false);
  const [versions, setVersions] = useState<KbVersion[]>([]);
  const [versionPreview, setVersionPreview] = useState<KbVersion | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const isAdmin = user?.authRole === 'admin';

  // 바깥 클릭 시 메뉴 닫기
  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as globalThis.Node)) setMenuOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [menuOpen]);

  // workers 로드 (작성자 이름 매핑)
  useEffect(() => {
    workersApi.list().then((ws) => {
      const m = new Map<number, string>();
      ws.forEach((w: any) => { if (w?.id != null) m.set(w.id, w.name || `#${w.id}`); });
      setWorkerMap(m);
    }).catch(() => {});
  }, []);

  // 초기 로드
  useEffect(() => {
    kbApi.listProjects().then((ps) => {
      setProjects(ps);
      if (ps.length > 0) {
        setProjectId((id) => {
          // 저장된 projectId 가 현재 프로젝트 목록에 있으면 유지, 없으면 첫 번째로
          if (id != null && ps.some((p) => p.id === id)) return id;
          return ps[0].id;
        });
      }
    });
  }, []);

  // [v0.9.7_112] selectedId 가 localStorage 에서 복원됐으나 projectId 와 불일치 시 보정
  useEffect(() => {
    if (selectedId == null) return;
    kbApi.get(selectedId).then((a) => {
      if (a.projectId != null && a.projectId !== projectId) {
        setProjectId(a.projectId);
      }
    }).catch(() => {
      // 자료가 삭제되었거나 권한 없으면 selectedId 초기화
      setSelectedId(null);
    });
    // 최초 1회만 (selectedId / projectId 변경에 의한 재실행 방지)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // URL `?ref=REFCODE` 또는 `?id=NNN` 진입 시 해당 자료로 이동 (공유 링크 지원)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const ref = params.get('ref');
    const idParam = params.get('id');
    const cleanUrl = () => window.history.replaceState(null, '', window.location.pathname);
    if (ref) {
      kbApi.getByRef(ref).then((a) => {
        if (a.projectId != null) setProjectId(a.projectId);
        setSelectedId(a.id);
        cleanUrl();
      }).catch(() => {});
    } else if (idParam) {
      const id = Number(idParam);
      if (Number.isFinite(id)) {
        kbApi.get(id).then((a) => {
          if (a.projectId != null) setProjectId(a.projectId);
          setSelectedId(a.id);
          cleanUrl();
        }).catch(() => {});
      }
    }
  }, []);

  const loadTree = useCallback(async () => {
    if (!projectId) return;
    setLoading(true);
    try {
      const flat = await kbApi.tree(projectId);
      setTree(buildTree(flat));
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => { loadTree(); }, [loadTree]);

  // 신규 생성 직후 자동 편집 모드 진입 플래그
  const autoEditIdRef = useRef<number | null>(null);

  // 문서 선택 시 상세 로드
  useEffect(() => {
    if (selectedId == null) { setSelected(null); return; }
    kbApi.get(selectedId).then((a) => {
      setSelected(a);
      setEditTitle(a.title);
      setEditContent(a.draftContent ?? a.content ?? '');
      setEditVisibility(a.visibility);
      setEditTags(a.tags || []);
      // 편집 모드 자동 진입: 신규 생성 직후에만 (저장 후 본문 비어있어도 view 유지)
      if (autoEditIdRef.current === selectedId) {
        setEditMode(true);
        autoEditIdRef.current = null;
      } else {
        setEditMode(false);
      }
    });
    // 확장 데이터 병렬 로드
    kbApi.listAttachments(selectedId).then(setAttachments).catch(() => setAttachments([]));
    kbApi.listComments(selectedId).then(setComments).catch(() => setComments([]));
    kbApi.articleLinks(selectedId).then(setTaskLinks).catch(() => setTaskLinks([]));
  }, [selectedId]);

  // 즐겨찾기 목록 (사용자 단위 1회 로드 + 토글 시 갱신)
  useEffect(() => {
    if (!user?.id) return;
    kbApi.favorites(user.id).then((ids) => setFavoriteIds(new Set(ids))).catch(() => {});
  }, [user?.id]);

  const filteredTree = useMemo(() => filterTree(tree, filter), [tree, filter]);

  // 필터 적용 시 전체 펼침
  useEffect(() => {
    if (filter.trim()) {
      const ids = new Set<number>();
      const walk = (arr: KbNode[]) => arr.forEach((n) => { ids.add(n.id); if (n.children) walk(n.children); });
      walk(filteredTree);
      setExpanded(ids);
    }
  }, [filter, filteredTree]);

  const currentProject = projects.find((p) => p.id === projectId);

  const toc = useMemo(() => extractToc(selected?.content || ''), [selected?.content]);

  const toggle = (id: number) => {
    setExpanded((prev) => {
      const n = new Set(prev);
      n.has(id) ? n.delete(id) : n.add(id);
      return n;
    });
  };

  const handleCreate = async (parentId: number | null, kind: 'article' | 'folder') => {
    if (!projectId) return;
    // 브라우저 prompt 제거 — 기본 제목으로 즉시 생성 후 좌측 트리에 반영
    const defaultTitle = kind === 'folder' ? '새 폴더' : '제목 없음';
    const a = await kbApi.create({ projectId, parentId, kind, title: defaultTitle, userId: user?.id });
    await loadTree();
    if (parentId != null) setExpanded((p) => new Set(p).add(parentId));
    // 상세 로드 후 자동 편집 모드 진입하도록 플래그
    autoEditIdRef.current = a.id;
    setSelectedId(a.id);
  };

  const handleDelete = (a: KbArticle) => {
    // 하위 개수 대략 계산 (트리에서 탐색)
    const findNode = (arr: KbNode[]): KbNode | null => {
      for (const n of arr) {
        if (n.id === a.id) return n;
        if (n.children) { const f = findNode(n.children); if (f) return f; }
      }
      return null;
    };
    const countDesc = (n: KbNode): number => {
      let c = 0;
      if (n.children) { c += n.children.length; n.children.forEach((x) => { c += countDesc(x); }); }
      return c;
    };
    const node = findNode(tree);
    const descN = node ? countDesc(node) : 0;
    const msg = `"${a.title}" 자료를 삭제합니다.\n` +
                (descN > 0 ? `하위 자료 ${descN}건도 함께 삭제됩니다.\n` : '') +
                `\n이 작업은 되돌릴 수 없습니다.`;
    setConfirmOpts({
      title: '자료 삭제',
      message: msg,
      okLabel: '삭제',
      cancelLabel: '취소',
      danger: true,
      onOk: async () => {
        await kbApi.remove(a.id);
        if (selectedId === a.id) setSelectedId(null);
        await loadTree();
      },
    });
  };

  const handleSavePublish = async () => {
    if (!selected) return;
    // 저장 전 남아있는 태그 입력을 마저 커밋 (작업 링크는 TaskModal 에서 관리 — v0.9.4_54)
    if (tagInput.trim()) {
      const v = tagInput.trim();
      if (!editTags.includes(v)) setEditTags((prev) => [...prev, v]);
      setTagInput('');
    }
    const updated = await kbApi.update(selected.id, {
      title: editTitle,
      content: editContent,
      visibility: editVisibility,
      tags: editTags,
      userId: user?.id,
    });
    setSelected(updated);
    setEditMode(false);
    // 저장 후 최신 작업 링크 재조회 (네트워크 race 안전망)
    try {
      const links = await kbApi.articleLinks(selected.id);
      setTaskLinks(links);
    } catch { /* ignore */ }
    await loadTree();
  };

  /* 즐겨찾기 */
  const toggleFavorite = async () => {
    if (!selected || !user?.id) return;
    const r = await kbApi.toggleFavorite(selected.id, user.id);
    setFavoriteIds((prev) => {
      const n = new Set(prev);
      if (r.favorited) n.add(selected.id); else n.delete(selected.id);
      return n;
    });
  };
  const isFavorited = selected ? favoriteIds.has(selected.id) : false;

  /* 태그 조작 */
  const commitTag = () => {
    const v = tagInput.trim();
    if (!v) return;
    if (!editTags.includes(v)) setEditTags([...editTags, v]);
    setTagInput('');
  };
  const removeTag = (t: string) => setEditTags(editTags.filter((x) => x !== t));

  /* 첨부 파일 */
  const onFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!selected) return;
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const a = await kbApi.uploadAttachment(selected.id, file, user?.name);
      setAttachments((prev) => [a, ...prev]);
    } finally {
      if (uploadInputRef.current) uploadInputRef.current.value = '';
    }
  };
  const deleteAttachment = (att: KbAttachment) => {
    setConfirmOpts({
      title: '첨부 삭제',
      message: `"${att.originalName}" 을(를) 삭제하시겠습니까?`,
      okLabel: '삭제', cancelLabel: '취소', danger: true,
      onOk: async () => {
        await kbApi.deleteAttachment(att.id);
        setAttachments((prev) => prev.filter((x) => x.id !== att.id));
      },
    });
  };
  const fmtSize = (n: number) => {
    if (n < 1024) return `${n} B`;
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
    return `${(n / 1024 / 1024).toFixed(1)} MB`;
  };

  /* 댓글 */
  const postComment = async () => {
    if (!selected || !newComment.trim()) return;
    const c = await kbApi.createComment(selected.id, user?.id, newComment.trim());
    setComments((prev) => [...prev, { ...c, authorName: user?.name }]);
    setNewComment('');
  };
  const deleteComment = (c: KbComment) => {
    setConfirmOpts({
      title: '댓글 삭제',
      message: '이 댓글을 삭제하시겠습니까?',
      okLabel: '삭제', cancelLabel: '취소', danger: true,
      onOk: async () => {
        await kbApi.deleteComment(c.id);
        setComments((prev) => prev.filter((x) => x.id !== c.id));
      },
    });
  };

  /* 작업 링크 */
  const ensureTasksLoaded = useCallback(async () => {
    if (allTasksCache.length > 0) return;
    try {
      const r = await tasksApi.listAll({ include_ancestors: true, include_descendants: true });
      setAllTasksCache(r.items);
    } catch { /* ignore */ }
  }, [allTasksCache.length]);
  const openTaskPicker = async () => {
    setTaskPickerOpen(true);
    await ensureTasksLoaded();
  };
  // 편집 모드 진입 시 + 자료 선택 시 작업 목록 프리로드 (링크 이름 표시/자동완성용)
  useEffect(() => {
    if (editMode || selectedId != null) ensureTasksLoaded();
  }, [editMode, selectedId, ensureTasksLoaded]);
  const addTaskLink = async (taskId: number) => {
    if (!selected) return;
    await kbApi.linkTask(selected.id, taskId);
    const links = await kbApi.articleLinks(selected.id);
    setTaskLinks(links);
    setTaskPickerOpen(false);
    setTaskPickerQ('');
  };
  const removeTaskLink = async (taskId: number) => {
    if (!selected) return;
    await kbApi.unlinkTask(selected.id, taskId);
    setTaskLinks((prev) => prev.filter((l) => l.taskId !== taskId));
  };
  const taskById = useMemo(() => {
    const m = new Map<number, Task>();
    allTasksCache.forEach((t) => m.set(t.id, t));
    return m;
  }, [allTasksCache]);
  /* 트리 드래그앤드롭: 상/중/하 3영역으로 위치 변경
   *   - 상단 25% : 대상 위에 형제로 삽입 (before)
   *   - 중앙 50% : 대상의 자식으로 이동 (into)
   *   - 하단 25% : 대상 아래에 형제로 삽입 (after)
   */
  type DropZone = 'before' | 'into' | 'after';
  const [dragOverZone, setDragOverZone] = useState<DropZone>('into');
  const onTreeDragStart = (e: React.DragEvent, id: number) => {
    e.dataTransfer.setData('text/kb-article-id', String(id));
    e.dataTransfer.effectAllowed = 'move';
  };
  const computeZone = (e: React.DragEvent): DropZone => {
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const y = e.clientY - rect.top;
    const ratio = y / rect.height;
    if (ratio < 0.25) return 'before';
    if (ratio > 0.75) return 'after';
    return 'into';
  };
  const onTreeDragOver = (e: React.DragEvent, overId: number) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    setDragOverId(overId);
    setDragOverZone(computeZone(e));
  };
  const onTreeDragLeave = () => setDragOverId(null);
  const onTreeDrop = async (e: React.DragEvent, targetId: number | null) => {
    e.preventDefault();
    const zone = computeZone(e);
    setDragOverId(null);
    const srcStr = e.dataTransfer.getData('text/kb-article-id');
    if (!srcStr) return;
    const srcId = Number(srcStr);
    if (srcId === targetId) return;

    // 대상 노드와 그 부모/형제 찾기
    const findNode = (arr: KbNode[], id: number, parent: KbNode | null = null): { node: KbNode; parent: KbNode | null; siblings: KbNode[] } | null => {
      for (const n of arr) {
        if (n.id === id) return { node: n, parent, siblings: arr };
        if (n.children) {
          const r = findNode(n.children, id, n);
          if (r) return r;
        }
      }
      return null;
    };
    const findDescendantIds = (arr: KbNode[], id: number, acc: Set<number>): Set<number> => {
      for (const n of arr) {
        if (n.id === id) {
          const walk = (x: KbNode) => { acc.add(x.id); (x.children || []).forEach(walk); };
          walk(n);
          return acc;
        }
        if (n.children) findDescendantIds(n.children, id, acc);
      }
      return acc;
    };

    const desc = findDescendantIds(tree, srcId, new Set());
    if (targetId != null && desc.has(targetId)) return; // 후손 쪽으로 이동 금지

    try {
      if (targetId == null) {
        // 트리 루트 영역 드롭 → 루트로 이동
        await kbApi.move(srcId, { parentId: null });
      } else if (zone === 'into') {
        // 대상의 자식으로
        await kbApi.move(srcId, { parentId: targetId });
      } else {
        // 대상의 형제로 (before/after)
        const found = findNode(tree, targetId);
        if (!found) return;
        const newParentId = found.parent ? found.parent.id : null;
        const siblings = found.siblings.filter((s) => s.id !== srcId);
        const idx = siblings.findIndex((s) => s.id === targetId);
        const insertAt = zone === 'before' ? idx : idx + 1;
        const newOrder = [...siblings];
        // 원본 src 가 같은 부모의 기존 형제면 이미 제거했으니 삽입
        const srcNode = findNode(tree, srcId)?.node;
        newOrder.splice(insertAt, 0, { ...(srcNode as KbNode) });
        // parentId 를 먼저 맞추고, 이어서 재정렬 적용 (직렬 for-await — R5 규칙)
        await kbApi.move(srcId, { parentId: newParentId });
        for (let i = 0; i < newOrder.length; i++) {
          await kbApi.move(newOrder[i].id, { parentId: newParentId, sortOrder: (i + 1) * 10 });
        }
      }
      await loadTree();
    } catch { /* ignore */ }
  };

  /* 버전 이력 */
  const openVersions = async () => {
    if (!selected) return;
    const vs = await kbApi.listVersions(selected.id);
    setVersions(vs);
    setVersionPreview(null);
    setVersionsOpen(true);
    setMenuOpen(false);
  };
  const previewVersion = async (v: KbVersion) => {
    const full = await kbApi.getVersion(v.id);
    setVersionPreview(full);
  };
  const restoreVersion = (v: KbVersion) => {
    setConfirmOpts({
      title: '버전 복원',
      message: `v${v.versionNo} (${v.changedByName || '?'}, ${v.changedAt?.slice(0, 16) || ''}) 로 복원합니다.\n현재 내용은 새 버전으로 보존됩니다.`,
      okLabel: '복원', cancelLabel: '취소', danger: false,
      onOk: async () => {
        await kbApi.restoreVersion(v.id, user?.id);
        setVersionsOpen(false);
        if (selected) {
          const a = await kbApi.get(selected.id);
          setSelected(a);
          setEditTitle(a.title);
          setEditContent(a.draftContent ?? a.content ?? '');
        }
      },
    });
  };

  const filteredTaskOptions = useMemo(() => {
    const q = taskPickerQ.trim().toLowerCase();
    const linkedIds = new Set(taskLinks.map((l) => l.taskId));
    const list = q
      ? allTasksCache.filter((t) =>
          t.name.toLowerCase().includes(q) || String(t.id).includes(q))
      : allTasksCache;
    return list.filter((t) => !linkedIds.has(t.id)).slice(0, 40);
  }, [allTasksCache, taskPickerQ, taskLinks]);

  const [copyToast, setCopyToast] = useState<string | null>(null);
  const showCopyToast = (msg: string) => {
    setCopyToast(msg);
    setTimeout(() => setCopyToast(null), 1800);
  };
  // [v0.9.7_114] HTTP(비-secure) 운영 컨텍스트에서 navigator.clipboard 미지원 — execCommand 폴백
  const copyToClipboard = async (text: string): Promise<boolean> => {
    // 1차: navigator.clipboard (HTTPS / localhost 만 동작)
    if (navigator.clipboard && window.isSecureContext) {
      try { await navigator.clipboard.writeText(text); return true; } catch { /* fallthrough */ }
    }
    // 2차: 레거시 execCommand — HTTP origin 에서도 동작
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed'; ta.style.top = '-1000px'; ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.focus(); ta.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    } catch { return false; }
  };
  const handleCopyId = async (ref: string) => {
    const url = `${window.location.origin}/articles?ref=${encodeURIComponent(ref)}`;
    const ok = await copyToClipboard(url);
    if (ok) showCopyToast('공유 링크가 클립보드에 복사되었습니다');
    else {
      // 마지막 폴백: 사용자에게 직접 복사하도록 prompt 표시
      window.prompt('아래 링크를 복사하세요 (Ctrl+C):', url);
    }
  };

  const handleExportMd = (a: KbArticle) => {
    const url = kbApi.exportMarkdownUrl(a.id);
    window.open(url, '_blank');
  };

  const handleExportPdf = () => {
    // 간단 구현: 브라우저 인쇄 다이얼로그 사용 (PDF로 저장 선택)
    // 본문만 인쇄되도록 kb-article-pane 에 클래스 추가 후 print
    window.print();
  };

  const handleAttach = () => {
    alert('파일 첨부 기능은 다음 버전에 제공 예정입니다.');
  };

  const handleAddChild = () => {
    if (!selected) return;
    handleCreate(selected.id, 'article');
    setMenuOpen(false);
  };

  // 현재 선택된 자료의 직계 하위 문서 목록 (트리에서 탐색)
  const selectedChildren = useMemo<KbNode[]>(() => {
    if (!selected) return [];
    const findNode = (arr: KbNode[]): KbNode | null => {
      for (const n of arr) {
        if (n.id === selected.id) return n;
        if (n.children) {
          const found = findNode(n.children);
          if (found) return found;
        }
      }
      return null;
    };
    const found = findNode(tree);
    return found?.children || [];
  }, [tree, selected]);

  // 검색 전용 페이지 열기 — 현재 입력어를 필터로 추가
  const openSearchMode = (initial?: string) => {
    const init = (initial || '').trim();
    if (init && !searchFilters.includes(init)) {
      setSearchFilters([...searchFilters, init]);
    }
    setSearchQ('');
    setSearchOpen(false);
    setSearchModeOpen(true);
  };
  const addFilter = (s: string) => {
    const v = s.trim();
    if (!v) return;
    if (!searchFilters.includes(v)) setSearchFilters([...searchFilters, v]);
    setFilterInput('');
  };
  const removeFilter = (s: string) => setSearchFilters(searchFilters.filter((f) => f !== s));

  // 검색 전용 페이지의 결과
  const [searchModeResults, setSearchModeResults] = useState<KbArticle[]>([]);
  useEffect(() => {
    if (!searchModeOpen) return;
    if (searchFilters.length === 0) { setSearchModeResults([]); return; }
    const q = searchFilters.join(' ');
    kbApi.search(null, q, 100).then((r) => setSearchModeResults(r)).catch(() => setSearchModeResults([]));
  }, [searchModeOpen, searchFilters]);
  // 검색 드롭다운 외부 클릭 닫기
  useEffect(() => {
    if (!searchOpen) return;
    const onDown = (e: MouseEvent) => {
      if (searchWrapRef.current && !searchWrapRef.current.contains(e.target as globalThis.Node)) setSearchOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [searchOpen]);

  // 검색창 포커스 시 자동 검색(디바운스)
  useEffect(() => {
    if (!searchQ.trim()) { setSearchResults([]); return; }
    const t = setTimeout(() => {
      kbApi.search(null, searchQ, 30).then((r) => { setSearchResults(r); setSearchOpen(true); }).catch(() => {});
    }, 250);
    return () => clearTimeout(t);
  }, [searchQ]);

  // 프로젝트 id → 이름
  const projectNameById = useMemo(() => {
    const m = new Map<number, string>();
    projects.forEach((p) => m.set(p.id, p.name));
    return m;
  }, [projects]);

  // 검색어 하이라이트 + snippet (본문 일부 발췌)
  // [v0.9.7_76] q 에 공백 구분 다중 검색어가 들어오면 모두 하이라이트, 첫 매칭 위치 기준으로 발췌
  const makeSnippet = (text: string, q: string, windowLen = 80): React.ReactNode => {
    if (!text) return null;
    const clean = text.replace(/[#*`>_~\[\]()]/g, ' ').replace(/\s+/g, ' ').trim();
    const lower = clean.toLowerCase();
    // 공백/콤마로 다중 검색어 분리 — 빈 문자열 제거
    const terms = q.split(/[\s,]+/).map((t) => t.trim()).filter((t) => t.length > 0);
    if (terms.length === 0) return clean.slice(0, windowLen * 2);
    // 가장 먼저 등장하는 매칭 위치 기준으로 윈도우
    let firstIdx = -1;
    for (const t of terms) {
      const i = lower.indexOf(t.toLowerCase());
      if (i >= 0 && (firstIdx < 0 || i < firstIdx)) firstIdx = i;
    }
    const start = firstIdx < 0 ? 0 : Math.max(0, firstIdx - 20);
    const end = Math.min(clean.length, start + windowLen * 2);
    const slice = (start > 0 ? '... ' : '') + clean.slice(start, end) + (end < clean.length ? '...' : '');
    // 모든 검색어를 OR 정규식으로 하이라이트 (긴 단어 먼저 매칭하여 부분일치 충돌 방지)
    const escaped = terms
      .slice()
      .sort((a, b) => b.length - a.length)
      .map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    const re = new RegExp(`(${escaped.join('|')})`, 'gi');
    const parts: React.ReactNode[] = [];
    let last = 0;
    slice.replace(re, (match, _g, offset) => {
      if (offset > last) parts.push(slice.slice(last, offset));
      parts.push(<mark key={`${offset}`} className="kb-search-hl">{match}</mark>);
      last = offset + match.length;
      return match;
    });
    if (last < slice.length) parts.push(slice.slice(last));
    return <>{parts}</>;
  };

  // TOC 클릭 스크롤 — sticky 헤더에 가려지지 않게 pane 단위로 직접 스크롤
  const scrollToHeading = (id: string) => {
    const pane = document.querySelector('.kb-article-pane') as HTMLElement | null;
    const el = document.getElementById(id);
    if (!el || !pane) return;
    const stickyEl = pane.querySelector('.kb-article-header-sticky') as HTMLElement | null;
    const stickyH = stickyEl ? stickyEl.getBoundingClientRect().height : 0;
    const paneRect = pane.getBoundingClientRect();
    const elRect = el.getBoundingClientRect();
    const target = pane.scrollTop + (elRect.top - paneRect.top) - stickyH - 8;
    pane.scrollTo({ top: target, behavior: 'smooth' });
  };

  const breadcrumb = useMemo(() => {
    if (!selected || !projects.length) return [];
    const byId = new Map<number, KbArticle>();
    // flatten filteredTree
    const flat: KbArticle[] = [];
    const walk = (arr: KbNode[]) => arr.forEach((n) => { flat.push(n); if (n.children) walk(n.children); });
    walk(tree);
    flat.forEach((a) => byId.set(a.id, a));
    const chain: KbArticle[] = [];
    let cur: KbArticle | undefined = selected;
    while (cur) {
      chain.unshift(cur);
      cur = cur.parentId != null ? byId.get(cur.parentId) : undefined;
    }
    return chain;
  }, [selected, tree, projects]);

  const renderNode = (n: KbNode, depth: number) => {
    const isFolder = n.kind === 'folder' || (n.children && n.children.length > 0);
    const isOpen = expanded.has(n.id);
    const isSel = selectedId === n.id;
    return (
      <div key={n.id}>
        <div
          className={`kb-tree-row${isSel ? ' selected' : ''}${dragOverId === n.id ? ` drag-over zone-${dragOverZone}` : ''}`}
          style={{ paddingLeft: 6 + depth * 14 }}
          onClick={() => setSelectedId(n.id)}
          draggable
          onDragStart={(e) => onTreeDragStart(e, n.id)}
          onDragOver={(e) => onTreeDragOver(e, n.id)}
          onDragLeave={onTreeDragLeave}
          onDrop={(e) => onTreeDrop(e, n.id)}
        >
          {isFolder ? (
            <span className="kb-caret" onClick={(e) => { e.stopPropagation(); toggle(n.id); }}>
              {isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            </span>
          ) : (
            <span className="kb-caret-spacer" />
          )}
          <span className="kb-icon">
            {n.kind === 'folder' ? <Folder size={14} /> : <FileText size={14} />}
          </span>
          <span className="kb-title" title={n.title}>{n.title}</span>
          <span className="kb-actions" onClick={(e) => e.stopPropagation()}>
            <button className="kb-act-btn" title="하위 문서" onClick={() => handleCreate(n.id, 'article')}>
              <Plus size={11} />
            </button>
            <button className="kb-act-btn" title="삭제" onClick={() => handleDelete(n)}>
              <Trash2 size={11} />
            </button>
          </span>
        </div>
        {isFolder && isOpen && n.children && n.children.map((c) => renderNode(c, depth + 1))}
      </div>
    );
  };

  return (
    <div className="kb-page">
      {/* 상단 바: 브레드크럼 + 검색 + 새 자료 */}
      <div className="kb-topbar">
        <div className="kb-breadcrumb">
          <BookOpen size={14} style={{ verticalAlign: -2 }} />
          <span className="kb-crumb">기술자료</span>
          {breadcrumb.length > 0 && breadcrumb.map((c) => (
            <span key={c.id}>
              <span className="kb-sep">/</span>
              <span className="kb-crumb kb-crumb-link" onClick={() => setSelectedId(c.id)}>{c.title}</span>
            </span>
          ))}
          {selected && (
            <>
              <span className="kb-sep">/</span>
              <span className="kb-crumb kb-refcode">{selected.refCode}</span>
              <button className="kb-copy-btn" title="자료 링크 복사" onClick={() => handleCopyId(selected.refCode)}>
                <Copy size={11} />
              </button>
            </>
          )}
        </div>
        <div className="kb-top-actions">
          <div className="kb-search-wrap" ref={searchWrapRef}>
            <input
              className="kb-search-input"
              placeholder="자료 검색..."
              value={searchQ}
              onChange={(e) => setSearchQ(e.target.value)}
              onFocus={() => { if (searchResults.length > 0) setSearchOpen(true); }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') { openSearchMode(searchQ); }
                else if (e.key === 'Escape') { setSearchOpen(false); }
              }}
            />
            {searchQ && (
              <button className="kb-search-clear" onClick={() => { setSearchQ(''); setSearchResults([]); setSearchOpen(false); }} title="지우기">
                <XIcon size={12} />
              </button>
            )}
            <button
              className="kb-search-go"
              onClick={() => openSearchMode(searchQ)}
              title="검색 결과 전체 보기"
            >
              <SearchIcon size={13} />
            </button>
            {searchOpen && searchQ.trim() && (
              <div className="kb-search-dropdown" onClick={(e) => e.stopPropagation()}>
                {searchResults.length === 0 ? (
                  <div className="kb-search-empty">일치하는 자료가 없습니다</div>
                ) : (
                  <>
                    {searchResults.slice(0, 8).map((r) => {
                      const projName = r.projectId != null ? (projectNameById.get(r.projectId) || '-') : '-';
                      return (
                        <div
                          key={r.id}
                          className="kb-search-row"
                          onClick={() => {
                            if (r.projectId != null && r.projectId !== projectId) setProjectId(r.projectId);
                            setSelectedId(r.id);
                            setSearchOpen(false);
                          }}
                        >
                          <div className="kb-search-crumb">
                            <span>프로젝트</span>
                            <span className="kb-search-sep">/</span>
                            <span>{projName}</span>
                            <span className="kb-search-sep">/</span>
                            <span>기술 자료</span>
                            <span className="kb-search-sep">/</span>
                            <span className="kb-search-ref">{r.refCode}</span>
                          </div>
                          <div className="kb-search-title2">
                            {r.kind === 'folder' ? <Folder size={12} /> : <FileText size={12} />}
                            <span>{r.title}</span>
                            <span className="kb-search-date">{fmtShortTime(r.updatedAt)}</span>
                          </div>
                          {r.content && (
                            <div className="kb-search-snippet">{makeSnippet(r.content, searchQ)}</div>
                          )}
                        </div>
                      );
                    })}
                    <div className="kb-search-footer">
                      <a onClick={() => openSearchMode(searchQ)}>모든 결과 표시</a>
                      <span className="kb-search-enter">Enter</span>
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 3-pane */}
      <div className="kb-body">
        {/* 좌측 트리 */}
        <div className="kb-tree-pane">
          <div className="kb-tree-proj">
            <select
              className="kb-proj-select"
              value={projectId ?? ''}
              onChange={(e) => setProjectId(Number(e.target.value))}
              title="프로젝트 전환"
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
            {isAdmin && (
              <button className="kb-refresh-btn" onClick={() => setProjMgrOpen(true)} title="프로젝트 관리">
                <Settings size={13} />
              </button>
            )}
            <button className="kb-refresh-btn" onClick={loadTree} title="새로고침">
              <RefreshCw size={13} />
            </button>
          </div>
          <div className="kb-tree-filter">
            <input
              placeholder="제목별로 자료 필터링"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            />
          </div>
          <div
            className="kb-tree-list"
            onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; }}
            onDrop={(e) => {
              // 빈 영역에 놓이면 루트로 이동 (단, 기존 row 의 onDrop 은 stopPropagation 으로 보호 안 됨 → target 체크)
              if ((e.target as HTMLElement).classList.contains('kb-tree-list')) {
                onTreeDrop(e, null);
              }
            }}
          >
            {loading ? (
              <div className="kb-empty">로딩 중...</div>
            ) : filteredTree.length === 0 ? (
              <div className="kb-empty">
                {filter ? '일치 항목 없음' : '등록된 자료가 없습니다'}
                {!filter && (
                  <button className="primary" style={{ marginTop: 8 }} onClick={() => handleCreate(null, 'article')}>
                    <Plus size={12} /> 첫 자료 만들기
                  </button>
                )}
              </div>
            ) : (
              filteredTree.map((n) => renderNode(n, 0))
            )}
          </div>
          <div className="kb-tree-addroot">
            <button className="kb-tree-addroot-btn" onClick={() => handleCreate(null, 'article')} title="최상위 자료 추가">
              <Plus size={12} /> 자료 추가
            </button>
            <button className="kb-tree-addroot-btn" onClick={() => handleCreate(null, 'folder')} title="최상위 폴더 추가">
              <Folder size={12} /> 폴더 추가
            </button>
          </div>
        </div>

        {/* 중앙: 뷰어/에디터 */}
        <div className={`kb-article-pane${searchModeOpen ? ' kb-article-pane-search' : ''}`}>
          {searchModeOpen ? (
            <SearchModePanel
              filters={searchFilters}
              onAddFilter={addFilter}
              onRemoveFilter={removeFilter}
              filterInput={filterInput}
              setFilterInput={setFilterInput}
              onClose={() => setSearchModeOpen(false)}
              results={searchModeResults}
              projectNameById={projectNameById}
              onOpenResult={(r) => {
                if (r.projectId != null && r.projectId !== projectId) setProjectId(r.projectId);
                setSelectedId(r.id);
                setSearchModeOpen(false);
              }}
              makeSnippet={makeSnippet}
            />
          ) : !selected ? (
            <div className="kb-empty-placeholder">
              <BookOpen size={40} />
              <h3>좌측에서 자료를 선택하거나 새로 만들어 주세요</h3>
              <p style={{ color: '#64748b', fontSize: 12 }}>
                {currentProject?.name} 프로젝트 · 총 {projects.find((p) => p.id === projectId)?.articleSeq ?? 0}개 자료 번호 할당됨
              </p>
            </div>
          ) : (
            <>
              <div className="kb-article-header-sticky">
              <div className="kb-article-meta">
                <span title={fmtFullTime(selected.createdAt)}>
                  작성자: <b>{selected.createdById != null ? (workerMap.get(selected.createdById) || `#${selected.createdById}`) : '-'}</b>
                  {selected.createdAt && <i className="kb-rel"> {formatRelative(selected.createdAt)}</i>}
                </span>
                <span title={fmtFullTime(selected.updatedAt)}>
                  업데이트한 사람: <b>{selected.updatedById != null ? (workerMap.get(selected.updatedById) || `#${selected.updatedById}`) : (selected.createdById != null ? (workerMap.get(selected.createdById) || `#${selected.createdById}`) : '-')}</b>
                  {selected.updatedAt && <i className="kb-rel"> {formatRelative(selected.updatedAt)}</i>}
                </span>
                {!editMode && (
                  <>
                    <span className="kb-meta-tags">
                      <TagIcon size={11} />
                      {(selected.tags && selected.tags.length > 0)
                        ? selected.tags.map((t) => <span key={t} className="kb-tag-chip view">#{t}</span>)
                        : <span className="kb-tag-empty">태그 없음</span>}
                    </span>
                    {taskLinks.length > 0 && (
                      <span className="kb-meta-tasklinks">
                        <Link2 size={11} />
                        {taskLinks.map((l) => {
                          const t = taskById.get(l.taskId);
                          const label = t ? t.name : `#${l.taskId}`;
                          return (
                            <a
                              key={l.taskId}
                              className="kb-tasklink-chip view"
                              title={`작업 #${l.taskId} 으로 이동`}
                              onClick={(e) => { e.preventDefault(); navigate(`/tasks?id=${l.taskId}`); }}
                            >
                              🔗 {label}
                            </a>
                          );
                        })}
                      </span>
                    )}
                    <span className="kb-vis-badge" title={selected.visibility}>
                      {selected.visibility === 'all' ? <><Globe size={10} /> 전체 공개</> :
                       selected.visibility === 'group' ? <><UsersIcon size={10} /> 그룹 공개</> :
                       selected.visibility === 'team' ? <><UsersIcon size={10} /> 팀 공개</> :
                       <><Lock size={10} /> 비공개</>}
                    </span>
                  </>
                )}
              </div>
              <div className="kb-article-title-row">
                {editMode ? (
                  <input
                    className="kb-title-input"
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                  />
                ) : (
                  <h2 className="kb-article-title">
                    <button
                      className={`kb-fav-btn${isFavorited ? ' active' : ''}`}
                      onClick={toggleFavorite}
                      title={isFavorited ? '즐겨찾기 해제' : '즐겨찾기 추가'}
                    >
                      <Star size={16} fill={isFavorited ? '#f59e0b' : 'none'} />
                    </button>
                    {selected.title}
                  </h2>
                )}
                <div className="kb-article-actions">
                  {!editMode ? (
                    <>
                      <button className="icon-btn" title="편집" onClick={() => setEditMode(true)}>
                        <Pencil size={13} />
                      </button>
                      <div className="kb-menu-wrap" ref={menuRef}>
                        <button className="icon-btn" title="더보기" onClick={() => setMenuOpen((v) => !v)}>
                          <MoreHorizontal size={14} />
                        </button>
                        {menuOpen && (
                          <div className="kb-menu">
                            <button className="kb-menu-item" onClick={handleAddChild}>
                              <Plus size={13} /> 하위 자료 추가
                            </button>
                            <button className="kb-menu-item" onClick={() => { handleCopyId(selected.refCode); setMenuOpen(false); }}>
                              <Copy size={13} /> 자료 링크 복사
                            </button>
                            <div className="kb-menu-sep" />
                            <button className="kb-menu-item" onClick={() => { handleAttach(); setMenuOpen(false); }}>
                              <Paperclip size={13} /> 파일 첨부...
                            </button>
                            <button className="kb-menu-item" onClick={() => { handleExportPdf(); setMenuOpen(false); }}>
                              <FileDown size={13} /> PDF로 내보내기...
                            </button>
                            <button className="kb-menu-item" onClick={() => { handleExportMd(selected); setMenuOpen(false); }}>
                              <Download size={13} /> Markdown으로 내보내기...
                            </button>
                            <div className="kb-menu-sep" />
                            <button className="kb-menu-item" onClick={openVersions}>
                              <History size={13} /> 변경 이력
                            </button>
                          </div>
                        )}
                      </div>
                    </>
                  ) : (
                    <>
                      <button className="primary kb-title-save" onClick={handleSavePublish}>저장 및 게시</button>
                      <button
                        className="kb-title-cancel"
                        onClick={() => { setEditMode(false); setEditContent(selected.content || ''); setEditTitle(selected.title); }}
                      >돌아가기</button>
                    </>
                  )}
                </div>
              </div>

              {/* 태그 · 공개범위 (편집 모드 전용 — 뷰 모드는 meta 행에 병합) */}
              {editMode && (
              <div className="kb-article-tags">
                <TagIcon size={12} />
                {editMode ? (
                  <>
                    {editTags.map((t) => (
                      <span key={t} className="kb-tag-chip" title="클릭하여 제거" onClick={() => removeTag(t)}>
                        #{t} <XIcon size={10} />
                      </span>
                    ))}
                    <input
                      className="kb-tag-input"
                      placeholder="태그 입력 (Enter)"
                      value={tagInput}
                      onChange={(e) => {
                        const v = e.target.value;
                        if (v.endsWith(',')) {
                          const part = v.slice(0, -1).trim();
                          if (part && !editTags.includes(part)) setEditTags([...editTags, part]);
                          setTagInput('');
                        } else {
                          setTagInput(v);
                        }
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') { e.preventDefault(); commitTag(); }
                        else if (e.key === 'Backspace' && !tagInput && editTags.length > 0) {
                          setEditTags(editTags.slice(0, -1));
                        }
                      }}
                      onBlur={commitTag}
                    />
                    <span className="kb-vis-wrap">
                      <select
                        className="kb-vis-select"
                        value={editVisibility}
                        onChange={(e) => setEditVisibility(e.target.value as typeof editVisibility)}
                        title="공개 범위"
                      >
                        <option value="all">🌐 전체 공개</option>
                        <option value="group">👥 그룹 공개</option>
                        <option value="team">👤 팀 공개</option>
                        <option value="personal">🔒 비공개</option>
                      </select>
                    </span>
                  </>
                ) : (
                  <>
                    {(selected.tags && selected.tags.length > 0) ? (
                      selected.tags.map((t) => <span key={t} className="kb-tag-chip view">#{t}</span>)
                    ) : (
                      <span className="kb-tag-empty">태그 없음</span>
                    )}
                    <span className="kb-vis-badge" title={selected.visibility}>
                      {selected.visibility === 'all' ? <><Globe size={10} /> 전체 공개</> :
                       selected.visibility === 'group' ? <><UsersIcon size={10} /> 그룹 공개</> :
                       selected.visibility === 'team' ? <><UsersIcon size={10} /> 팀 공개</> :
                       <><Lock size={10} /> 비공개</>}
                    </span>
                  </>
                )}
              </div>
              )}
              </div>

              {/* 본문 */}
              <div className={`kb-article-body${!editMode && !selected.content ? ' kb-article-body-empty' : ''}`} ref={contentRef}>
                {editMode ? (
                  <>
                    <RichEditor
                      value={editContent}
                      onChange={setEditContent}
                      placeholder="Markdown 또는 시각적 에디터로 작성하세요..."
                      minHeight={420}
                      uploadImage={async (file: File) => {
                        // [v0.9.7_113] 이미지 paste/drop/파일선택 → 기존 자료에 첨부로 업로드 → URL 반환
                        if (selectedId == null) {
                          alert('자료를 먼저 저장한 뒤 이미지를 붙여넣을 수 있습니다.');
                          throw new Error('no article selected');
                        }
                        const att = await kbApi.uploadAttachment(selectedId, file, user?.name);
                        // 본문에 삽입 가능한 절대 URL
                        const url = kbApi.attachmentDownloadUrl(att.id);
                        // 첨부 리스트 새로고침
                        try {
                          const fresh = await kbApi.listAttachments(selectedId);
                          setAttachments(fresh);
                        } catch { /* ignore */ }
                        return url;
                      }}
                    />
                    <div className="kb-edit-footer">
                      <button className="primary btn-primary-lg" onClick={handleSavePublish}>저장 및 게시</button>
                      <button
                        className="btn-ghost"
                        onClick={() => { setEditMode(false); setEditContent(selected.content || ''); setEditTitle(selected.title); }}
                      >돌아가기</button>
                    </div>
                  </>
                ) : selected.content ? (
                  <div className="kb-md-view">
                    <ReactMarkdown
                      remarkPlugins={[remarkGfm, remarkBreaks]}
                      rehypePlugins={[rehypeRaw, rehypeHighlight]}
                      components={{
                        h1: ({ children, ...props }) => <h1 id={slugifyText(childrenToText(children))} {...props}>{children}</h1>,
                        h2: ({ children, ...props }) => <h2 id={slugifyText(childrenToText(children))} {...props}>{children}</h2>,
                        h3: ({ children, ...props }) => <h3 id={slugifyText(childrenToText(children))} {...props}>{children}</h3>,
                        h4: ({ children, ...props }) => <h4 id={slugifyText(childrenToText(children))} {...props}>{children}</h4>,
                        code: ({ className, children, ...props }: any) => {
                          const match = /language-(\w+)/.exec(className || '');
                          const lang = match?.[1]?.toLowerCase();
                          const raw = childrenToText(children).replace(/\n$/, '');
                          const isMermaid = lang === 'mermaid' ||
                            (!lang && /^\s*(classDiagram|flowchart|sequenceDiagram|graph\s+(TD|LR|BT|RL)|gantt|stateDiagram|erDiagram|journey|pie|mindmap|timeline)\b/.test(raw));
                          const isPuml = lang === 'plantuml' || lang === 'puml' || lang === 'uml' ||
                            (!lang && /^\s*@start(uml|mindmap|salt|wbs|gantt|yaml|json)\b/.test(raw));
                          if (isMermaid) return (
                            <React.Suspense fallback={<div className="kb-diagram-loading">다이어그램 로딩 중…</div>}>
                              <Mermaid code={raw} />
                            </React.Suspense>
                          );
                          if (isPuml) return (
                            <React.Suspense fallback={<div className="kb-diagram-loading">다이어그램 로딩 중…</div>}>
                              <PlantUML code={raw} />
                            </React.Suspense>
                          );
                          return <code className={className} {...props}>{children}</code>;
                        },
                      }}
                    >
                      {wrapDiagramBlocks(slugifyHeadings(selected.content))}
                    </ReactMarkdown>
                  </div>
                ) : (
                  <div className="kb-empty-body">
                    <p className="kb-empty-hint">
                      이 자료는 비어 있습니다. 내용을 추가하려면{' '}
                      <a className="kb-empty-link" onClick={() => setEditMode(true)}>여기</a>
                      를 클릭하십시오.
                    </p>
                  </div>
                )}
              </div>

              {/* 하위 자료 목록 — 현재 자료의 직계 child 표시 */}
              {!editMode && (
                <div className="kb-children-section">
                  <div
                    className="kb-children-head"
                    onClick={() => {
                      if (selected) {
                        setExpanded((p) => { const n = new Set(p); n.add(selected.id); return n; });
                      }
                    }}
                  >
                    <ChevronDown size={14} />
                    <span>하위 자료 <b>{selectedChildren.length}</b></span>
                    <div style={{ flex: 1 }} />
                    <button className="kb-children-add" onClick={(e) => { e.stopPropagation(); handleAddChild(); }} title="하위 자료 추가">
                      <Plus size={12} /> 추가
                    </button>
                  </div>
                  {selectedChildren.length === 0 ? (
                    <div className="kb-children-empty">
                      등록된 하위 자료가 없습니다.
                    </div>
                  ) : (
                    <table className="kb-children-table">
                      <thead>
                        <tr>
                          <th style={{ width: 'auto' }}>이름</th>
                          <th style={{ width: '160px' }}>작성자</th>
                          <th style={{ width: '180px' }}>Last Updated</th>
                        </tr>
                      </thead>
                      <tbody>
                        {selectedChildren.map((c) => {
                          const authorId = c.updatedById ?? c.createdById;
                          const authorName = authorId != null ? (workerMap.get(authorId) || `#${authorId}`) : '-';
                          return (
                            <tr key={c.id} onClick={() => setSelectedId(c.id)}>
                              <td className="kb-children-name">
                                <Star size={12} className="kb-cchild-star" />
                                {c.kind === 'folder' ? <Folder size={12} style={{ verticalAlign: -2, marginRight: 4 }} /> : <FileText size={12} style={{ verticalAlign: -2, marginRight: 4 }} />}
                                {c.title}
                              </td>
                              <td className="kb-children-author">{authorName}</td>
                              <td className="kb-children-date" title={fmtFullTime(c.updatedAt)}>{fmtFullTime(c.updatedAt)}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  )}
                </div>
              )}

              {/* 첨부파일 */}
              {!editMode && (
                <div className="kb-attach-section">
                  <div className="kb-sec-head">
                    <Paperclip size={14} />
                    <span>첨부 파일 <b>{attachments.length}</b></span>
                    <div style={{ flex: 1 }} />
                    <button className="kb-sec-add" onClick={() => uploadInputRef.current?.click()}>
                      <Upload size={12} /> 파일 추가
                    </button>
                    <input ref={uploadInputRef} type="file" style={{ display: 'none' }} onChange={onFileSelected} />
                  </div>
                  {attachments.length === 0 ? (
                    <div className="kb-sec-empty">첨부된 파일이 없습니다</div>
                  ) : (
                    <ul className="kb-attach-list">
                      {attachments.map((att) => (
                        <li key={att.id}>
                          <FileText size={12} />
                          <a
                            className="kb-attach-link"
                            href={kbApi.attachmentDownloadUrl(att.id)}
                            target="_blank" rel="noreferrer"
                          >{att.originalName}</a>
                          <span className="kb-attach-meta">{fmtSize(att.sizeBytes)}</span>
                          <span className="kb-attach-meta">· {att.uploadedBy || '-'}</span>
                          <span className="kb-attach-meta">· {att.uploadedAt?.slice(0, 10) || ''}</span>
                          <button className="kb-attach-del" onClick={() => deleteAttachment(att)} title="삭제">
                            <Trash2 size={11} />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              {/* 연결된 작업 */}
              {!editMode && (
                <div className="kb-tasklink-section">
                  <div className="kb-sec-head">
                    <Link2 size={14} />
                    <span>연결된 작업 <b>{taskLinks.length}</b></span>
                    <div style={{ flex: 1 }} />
                    <button className="kb-sec-add" onClick={openTaskPicker}>
                      <Plus size={12} /> 작업 연결
                    </button>
                  </div>
                  {taskLinks.length === 0 ? (
                    <div className="kb-sec-empty">연결된 작업이 없습니다</div>
                  ) : (
                    <ul className="kb-tasklink-list">
                      {taskLinks.map((l) => {
                        const t = taskById.get(l.taskId);
                        return (
                          <li key={l.id}>
                            <span className="kb-tasklink-id">#{l.taskId}</span>
                            <span className="kb-tasklink-name">{t?.name || `(작업 #${l.taskId} 로드 중)`}</span>
                            <button className="kb-attach-del" onClick={() => removeTaskLink(l.taskId)} title="연결 해제">
                              <XIcon size={11} />
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              )}

              {/* 댓글 */}
              {!editMode && (
                <div className="kb-comment-section">
                  <div className="kb-sec-head">
                    <MessageCircle size={14} />
                    <span>댓글 <b>{comments.length}</b></span>
                  </div>
                  <div className="kb-comment-list">
                    {comments.length === 0 ? (
                      <div className="kb-sec-empty">댓글이 없습니다. 첫 댓글을 남겨주세요.</div>
                    ) : comments.map((c) => (
                      <div key={c.id} className="kb-comment-row">
                        <div className="kb-comment-head">
                          <b>{c.authorName || `#${c.authorId}`}</b>
                          <span className="kb-comment-date">{fmtShortTime(c.createdAt) || ''}</span>
                          {(user?.id === c.authorId || user?.authRole === 'admin') && (
                            <button className="kb-attach-del" onClick={() => deleteComment(c)} title="삭제">
                              <Trash2 size={11} />
                            </button>
                          )}
                        </div>
                        <div className="kb-comment-body">{c.body}</div>
                      </div>
                    ))}
                  </div>
                  <div className="kb-comment-input-row">
                    <textarea
                      className="kb-comment-input"
                      value={newComment}
                      onChange={(e) => setNewComment(e.target.value)}
                      placeholder="댓글을 입력하세요... (Ctrl+Enter 로 등록)"
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); postComment(); }
                      }}
                    />
                    <button className="primary" onClick={postComment} disabled={!newComment.trim()}>
                      등록
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* 우측 TOC */}
        {selected && toc.length > 0 && !editMode && (
          <div className="kb-toc-pane">
            <div className="kb-toc-title">색인</div>
            {toc.map((t, i) => (
              <a
                key={i}
                className={`kb-toc-item level-${t.level}`}
                onClick={() => scrollToHeading(t.id)}
              >
                {t.text}
              </a>
            ))}
          </div>
        )}
      </div>

      {/* 공용 확인 대화상자 */}
      <ConfirmDialog open={!!confirmOpts} options={confirmOpts} onClose={() => setConfirmOpts(null)} />

      {/* 프로젝트 관리 모달 (관리자) */}
      {/* 변경 이력 (버전) 모달 */}
      {versionsOpen && selected && (
        <div className="modal-overlay" onClick={() => setVersionsOpen(false)}>
          <div className="kb-ver-modal" onClick={(e) => e.stopPropagation()}>
            <div className="kb-ver-head">
              <History size={14} />
              <span>변경 이력 — {selected.title}</span>
              <button className="tm-close" onClick={() => setVersionsOpen(false)}>×</button>
            </div>
            <div className="kb-ver-body">
              <div className="kb-ver-list">
                {versions.length === 0 ? (
                  <div className="kb-sec-empty">변경 이력이 없습니다</div>
                ) : versions.map((v) => (
                  <div
                    key={v.id}
                    className={`kb-ver-item${versionPreview?.id === v.id ? ' active' : ''}`}
                    onClick={() => previewVersion(v)}
                  >
                    <div className="kb-ver-no">v{v.versionNo}</div>
                    <div className="kb-ver-meta">
                      <div className="kb-ver-title">{v.title}</div>
                      <div className="kb-ver-info">
                        {v.changedByName || '?'} · {fmtShortTime(v.changedAt) || ''}
                        <span className="kb-ver-len">({v.contentLen ?? 0}자)</span>
                      </div>
                    </div>
                    <button className="kb-ver-restore" onClick={(e) => { e.stopPropagation(); restoreVersion(v); }}>
                      복원
                    </button>
                  </div>
                ))}
              </div>
              <div className="kb-ver-preview">
                {versionPreview ? (
                  <>
                    <div className="kb-ver-preview-head">
                      <b>{versionPreview.title}</b>
                      <span className="kb-ver-info">v{versionPreview.versionNo} · {versionPreview.changedByName || '?'} · {fmtShortTime(versionPreview.changedAt)}</span>
                    </div>
                    <div className="kb-ver-preview-body">
                      <ReactMarkdown remarkPlugins={[remarkGfm, remarkBreaks]} rehypePlugins={[rehypeHighlight]}>
                        {wrapDiagramBlocks(slugifyHeadings(versionPreview.content || ''))}
                      </ReactMarkdown>
                    </div>
                  </>
                ) : (
                  <div className="kb-sec-empty">좌측에서 버전을 선택하세요</div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 작업 선택 모달 */}
      {taskPickerOpen && (
        <div className="modal-overlay" onClick={() => setTaskPickerOpen(false)}>
          <div className="kb-task-picker" onClick={(e) => e.stopPropagation()}>
            <div className="kb-task-picker-head">
              <Link2 size={14} />
              <span>연결할 작업 선택</span>
              <button className="tm-close" onClick={() => setTaskPickerOpen(false)}>×</button>
            </div>
            <input
              className="kb-task-picker-search"
              placeholder="작업명 또는 ID 로 검색..."
              value={taskPickerQ}
              onChange={(e) => setTaskPickerQ(e.target.value)}
              autoFocus
            />
            <div className="kb-task-picker-list">
              {filteredTaskOptions.length === 0 ? (
                <div className="kb-sec-empty">일치하는 작업이 없습니다</div>
              ) : filteredTaskOptions.map((t) => (
                <div key={t.id} className="kb-task-picker-item" onClick={() => addTaskLink(t.id)}>
                  <span className="kb-tasklink-id">#{t.id}</span>
                  <span className="kb-tasklink-name">{t.name}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {projMgrOpen && isAdmin && (
        <ProjectManagerModal
          projects={projects}
          onClose={() => setProjMgrOpen(false)}
          onChange={async () => {
            const ps = await kbApi.listProjects();
            setProjects(ps);
            if (projectId && !ps.find((p) => p.id === projectId)) {
              setProjectId(ps[0]?.id ?? null);
            }
          }}
        />
      )}

      {/* (검색 결과 모달 제거됨 — 드롭다운으로 통합) */}
      {copyToast && <div className="kb-copy-toast">{copyToast}</div>}
    </div>
  );
}

/* ============================================================
 * 프로젝트 관리 모달 (관리자)
 * ============================================================ */
/* ============================================================
 * 검색 전용 패널 (본문 영역 차지)
 * ============================================================ */
interface SMPProps {
  filters: string[];
  onAddFilter: (s: string) => void;
  onRemoveFilter: (s: string) => void;
  filterInput: string;
  setFilterInput: (s: string) => void;
  onClose: () => void;
  results: KbArticle[];
  projectNameById: Map<number, string>;
  onOpenResult: (r: KbArticle) => void;
  makeSnippet: (text: string, q: string, windowLen?: number) => React.ReactNode;
}

function SearchModePanel({
  filters, onAddFilter, onRemoveFilter, filterInput, setFilterInput,
  onClose, results, projectNameById, onOpenResult, makeSnippet,
}: SMPProps) {
  const primary = filters[0] || '';
  // [v0.9.7_76] snippet 하이라이트는 모든 필터를 공백으로 합쳐 다중 단어 매칭
  const allFilters = filters.join(' ');
  return (
    <div className="kb-smpanel">
      <div className="kb-smp-topbar">
        <div className="kb-smp-chips">
          <SearchIcon size={13} style={{ color: '#64748b' }} />
          {filters.map((f) => (
            <span key={f} className="kb-smp-chip">
              {f}
              <button className="kb-smp-chip-x" onClick={() => onRemoveFilter(f)} title="제거"><XIcon size={10} /></button>
            </span>
          ))}
          <button
            className="kb-smp-addbtn"
            onClick={() => {
              const el = document.getElementById('kb-smp-input') as HTMLInputElement | null;
              el?.focus();
            }}
            title="필터 추가"
          ><Plus size={12} /></button>
          <input
            id="kb-smp-input"
            className="kb-smp-input"
            placeholder="텍스트 검색 또는 필터 추가"
            value={filterInput}
            onChange={(e) => setFilterInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') { e.preventDefault(); onAddFilter(filterInput); }
              else if (e.key === 'Backspace' && !filterInput && filters.length > 0) {
                onRemoveFilter(filters[filters.length - 1]);
              }
            }}
          />
          {filterInput && (
            <button className="kb-smp-input-clear" onClick={() => setFilterInput('')} title="지우기"><XIcon size={12} /></button>
          )}
        </div>
        <div className="kb-smp-toolbar">
          <button className="kb-smp-close" onClick={onClose} title="검색 닫기"><XIcon size={14} /></button>
        </div>
      </div>
      <div className="kb-smp-meta">
        <span>관련성을 기준으로 정렬하여 <b>{results.length}</b>개 결과 표시</span>
        <span className="kb-smp-cols">
          <span>마지막 업데이트</span>
        </span>
      </div>
      <div className="kb-smp-results">
        {filters.length === 0 ? (
          <div className="kb-smp-empty">검색어/필터를 입력하세요</div>
        ) : results.length === 0 ? (
          <div className="kb-smp-empty">일치하는 결과 없음</div>
        ) : results.map((r) => {
          const projName = r.projectId != null ? (projectNameById.get(r.projectId) || '-') : '-';
          return (
            <div key={r.id} className="kb-smp-row" onClick={() => onOpenResult(r)}>
              <div className="kb-smp-crumb">
                <span>프로젝트</span>
                <span className="kb-smp-sep">/</span>
                <span>{projName}</span>
                <span className="kb-smp-sep">/</span>
                <span>기술 자료</span>
                <span className="kb-smp-sep">/</span>
                <span className="kb-smp-ref">{r.refCode}</span>
              </div>
              <div className="kb-smp-title">
                {r.kind === 'folder' ? <Folder size={13} /> : <FileText size={13} />}
                <span>{r.title}</span>
                <span className="kb-smp-date">{fmtFullTime(r.updatedAt) === '-' ? '' : fmtFullTime(r.updatedAt)}</span>
              </div>
              {r.content && (
                <div className="kb-smp-snippet">{makeSnippet(r.content, allFilters, 100)}</div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

interface PMProps {
  projects: KbProject[];
  onClose: () => void;
  onChange: () => void | Promise<void>;
}

function ProjectManagerModal({ projects, onClose, onChange }: PMProps) {
  const [editingId, setEditingId] = useState<number | null>(null);
  const [eName, setEName] = useState('');
  const [eCode, setECode] = useState('');
  const [eDesc, setEDesc] = useState('');
  const [newName, setNewName] = useState('');
  const [newCode, setNewCode] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const startEdit = (p: KbProject) => {
    setEditingId(p.id);
    setEName(p.name);
    setECode(p.code);
    setEDesc(p.description || '');
    setErr(null);
  };
  const cancelEdit = () => { setEditingId(null); setErr(null); };

  const saveEdit = async (id: number) => {
    if (!eName.trim() || !eCode.trim()) { setErr('이름/코드는 필수'); return; }
    setBusy(true); setErr(null);
    try {
      await kbApi.updateProject(id, { name: eName.trim(), code: eCode.trim(), description: eDesc.trim() });
      await onChange();
      setEditingId(null);
    } catch (e: unknown) {
      const er = e as { response?: { data?: { message?: string } } };
      setErr(er?.response?.data?.message || '수정 실패');
    } finally { setBusy(false); }
  };

  const delProject = async (p: KbProject) => {
    if (!confirm(`"${p.name}" 프로젝트를 삭제하시겠습니까?\n해당 프로젝트의 모든 자료가 함께 삭제됩니다.`)) return;
    setBusy(true); setErr(null);
    try {
      await kbApi.deleteProject(p.id);
      await onChange();
    } catch (e: unknown) {
      const er = e as { response?: { data?: { message?: string } } };
      setErr(er?.response?.data?.message || '삭제 실패');
    } finally { setBusy(false); }
  };

  const addProject = async () => {
    if (!newName.trim() || !newCode.trim()) { setErr('이름/코드는 필수'); return; }
    setBusy(true); setErr(null);
    try {
      await kbApi.createProject({
        name: newName.trim(),
        code: newCode.trim().toUpperCase(),
        description: newDesc.trim(),
      });
      setNewName(''); setNewCode(''); setNewDesc('');
      await onChange();
    } catch (e: unknown) {
      const er = e as { response?: { data?: { message?: string } } };
      setErr(er?.response?.data?.message || '생성 실패');
    } finally { setBusy(false); }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="pm-modal" onClick={(e) => e.stopPropagation()}>
        <div className="pm-header">
          <h3><Settings size={15} style={{ verticalAlign: -2, marginRight: 6 }} />프로젝트 관리</h3>
          <button className="tm-close" onClick={onClose}>×</button>
        </div>
        <div className="pm-body">
          {err && <div className="pm-error">{err}</div>}
          <table className="pm-table">
            <thead>
              <tr>
                <th style={{ width: 90 }}>코드</th>
                <th>이름</th>
                <th>설명</th>
                <th style={{ width: 100 }}>액션</th>
              </tr>
            </thead>
            <tbody>
              {projects.length === 0 && (
                <tr><td colSpan={4} className="pm-empty">등록된 프로젝트가 없습니다</td></tr>
              )}
              {projects.map((p) => (
                <tr key={p.id}>
                  {editingId === p.id ? (
                    <>
                      <td><input value={eCode} onChange={(e) => setECode(e.target.value.toUpperCase())} maxLength={10} className="pm-input" /></td>
                      <td><input value={eName} onChange={(e) => setEName(e.target.value)} className="pm-input" /></td>
                      <td><input value={eDesc} onChange={(e) => setEDesc(e.target.value)} className="pm-input" /></td>
                      <td className="pm-actions">
                        <button className="pm-btn pm-btn-ok" onClick={() => saveEdit(p.id)} disabled={busy} title="저장">
                          <Check size={12} />
                        </button>
                        <button className="pm-btn" onClick={cancelEdit} disabled={busy} title="취소">
                          <XIcon size={12} />
                        </button>
                      </td>
                    </>
                  ) : (
                    <>
                      <td><code className="pm-code">{p.code}</code></td>
                      <td><b>{p.name}</b> <span className="pm-seq">#{p.articleSeq ?? 0}</span></td>
                      <td className="pm-desc">{p.description || '-'}</td>
                      <td className="pm-actions">
                        <button className="pm-btn" onClick={() => startEdit(p)} disabled={busy} title="수정">
                          <Pencil size={12} />
                        </button>
                        <button className="pm-btn pm-btn-danger" onClick={() => delProject(p)} disabled={busy} title="삭제">
                          <Trash2 size={12} />
                        </button>
                      </td>
                    </>
                  )}
                </tr>
              ))}
            </tbody>
          </table>

          <div className="pm-add-section">
            <div className="pm-add-title">+ 새 프로젝트</div>
            <div className="pm-add-row">
              <input
                className="pm-input"
                placeholder="코드 (예: AMS)"
                value={newCode}
                onChange={(e) => setNewCode(e.target.value.toUpperCase())}
                maxLength={10}
                style={{ width: 100 }}
              />
              <input
                className="pm-input"
                placeholder="이름"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                style={{ flex: 1 }}
              />
              <input
                className="pm-input"
                placeholder="설명 (선택)"
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
                style={{ flex: 1 }}
              />
              <button className="primary" onClick={addProject} disabled={busy || !newName.trim() || !newCode.trim()}>
                <Plus size={12} /> 추가
              </button>
            </div>
            <div className="pm-hint">
              코드는 자료 번호 접두어(예: <code>AMS-A-1</code>)로 사용됩니다. 대문자 영문/숫자 권장.
            </div>
          </div>
        </div>
        <div className="pm-foot">
          <button onClick={onClose}>닫기</button>
        </div>
      </div>
    </div>
  );
}
