import { useEffect, useRef, useState } from 'react';
import type { Assignment, Task, TaskPriority, TaskStatus, Worker } from '../api/types';
import { Pencil, Plus, Link2, X as XIcon, BookOpen } from 'lucide-react';
import { useDraggable } from '../hooks/useDraggable';
import { tasksApi } from '../api/client';
import { kbApi, type KbArticle } from '../api/kb';
import { weekdaysBetween, addWeekdays } from '../utils/workdays';

interface Props {
  initial: Partial<Task> | null;
  workers: Worker[];
  parents: Task[];
  /** 현재 편집 중 작업의 하위(descendants) 최대 종료일 — 부모(root) 잡 종료일을 그 이전으로 줄이지 못하게 검증 */
  maxDescendantEnd?: string | null;
  onClose: () => void;
  onSubmit: (
    data: Partial<Task> & {
      parentId?: number | null;
      assignments?: { workerId: number; hours: number }[];
      tags?: string[];
    }
  ) => Promise<void>;
}

const STATUS_OPTIONS: { value: TaskStatus; label: string; color: string }[] = [
  { value: 'not-started', label: '시작전', color: '#94a3b8' },
  { value: 'in-progress', label: '진행중', color: '#3b82f6' },
  { value: 'completed', label: '완료', color: '#22c55e' },
  { value: 'on-hold', label: '보류', color: '#f59e0b' },
];

// [v0.9.7_127/_135/_137] 작업명 글자색 — 5색 옵션 (overdue 는 별도로 빨강 강제)
//   _135: yellow/blue 채도↑, gray 채도↓
//   _137: yellow chip dot 은 다크 모드 기준 색(#fde047) 으로 표시. 실제 작업명에 적용 시
//         CSS 가 라이트=`#b45309` / 다크=`#fde047` 로 분기
const NAME_COLOR_HEX: Record<string, string> = {
  white: '#f1f5f9', yellow: '#fde047', blue: '#3b82f6', gray: '#6b7280', red: '#f87171',
};
const NAME_COLOR_KO: Record<string, string> = {
  white: '흰색', yellow: '노란색', blue: '파란색', gray: '회색', red: '빨간색',
};
const PRIORITY_OPTIONS: { value: TaskPriority; label: string; color: string }[] = [
  { value: 'high', label: '높음', color: '#ef4444' },
  { value: 'medium', label: '보통', color: '#f59e0b' },
  { value: 'low', label: '낮음', color: '#22c55e' },
];

const today = () => new Date().toISOString().slice(0, 10);

export default function TaskModal({ initial, workers, parents, maxDescendantEnd, onClose, onSubmit }: Props) {
  const isEdit = !!initial?.id;
  const [name, setName] = useState(initial?.name ?? '');
  const [desc, setDesc] = useState(initial?.desc ?? '');
  // [perf v0.9.6_81] slim 목록 보완: 편집 모달 열릴 때 단일 작업 풀데이터 fetch → desc 채움
  useEffect(() => {
    if (!isEdit || !initial?.id) return;
    if (initial.desc) return; // 이미 desc 있으면 스킵
    let cancel = false;
    tasksApi.getOne(initial.id).then((full) => {
      if (!cancel && full?.desc != null) setDesc(full.desc);
    }).catch(() => { /* ignore */ });
    return () => { cancel = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initial?.id]);
  const [start, setStart] = useState(initial?.start ?? today());
  // 신규 작업 기본 기간: 1일 (start = end = 오늘)
  const [end, setEnd] = useState(initial?.end ?? initial?.start ?? today());
  const [status, setStatus] = useState<TaskStatus>(initial?.status ?? 'not-started');
  const [priority, setPriority] = useState<TaskPriority>(initial?.priority ?? 'medium');
  const [progress, setProgress] = useState<number>(initial?.progress ?? 0);
  // [v0.9.7_127] 작업명 글자색 (null = 기본 흰색, overdue 는 빨강 강제)
  const [nameColor, setNameColor] = useState<string | null>(
    (initial as { nameColor?: string | null } | undefined)?.nameColor ?? null,
  );
  const [milestone, setMilestone] = useState<boolean>(!!initial?.milestone);
  const [isDivider, setIsDivider] = useState<boolean>(!!initial?.isDivider);
  const [parentId, setParentId] = useState<number | null>(initial?.parentId ?? null);
  const [predecessors, setPredecessors] = useState<string>(initial?.predecessors ?? '');
  const [assignments, setAssignments] = useState<{ workerId: number; hours: number }[]>(
    (initial?.assignments as Assignment[] | undefined)?.map((a) => ({
      workerId: a.workerId,
      hours: a.hours,
    })) ?? []
  );
  // 태그: 쉼표/엔터로 구분. state는 배열, 입력창은 별도 문자열 버퍼.
  const [tags, setTags] = useState<string[]>(initial?.tags ?? []);
  const [tagInput, setTagInput] = useState<string>('');
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const drag = useDraggable();

  // ===== 기술자료 링크 =====
  const [linkedArticles, setLinkedArticles] = useState<KbArticle[]>([]);
  const [initialLinkedIds, setInitialLinkedIds] = useState<Set<number>>(new Set());
  const [kbSearch, setKbSearch] = useState('');
  const [kbResults, setKbResults] = useState<KbArticle[]>([]);
  const [kbSearching, setKbSearching] = useState(false);
  const [kbDropdownOpen, setKbDropdownOpen] = useState(false);
  const kbSearchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // 기존 작업 편집 시 현재 연결된 자료 로드
  useEffect(() => {
    if (!isEdit || !initial?.id) return;
    (async () => {
      try {
        const links = await kbApi.taskLinks(initial.id!);
        if (links.length === 0) { setInitialLinkedIds(new Set()); return; }
        // 각 article 상세 조회 (경량: title+refCode 만 써도 되지만 간단히 get 재사용)
        const arts = await Promise.all(links.map((l) => kbApi.get(l.articleId).catch(() => null)));
        const valid = arts.filter((a): a is KbArticle => !!a);
        setLinkedArticles(valid);
        setInitialLinkedIds(new Set(valid.map((a) => a.id)));
      } catch { /* ignore */ }
    })();
  }, [isEdit, initial?.id]);

  // KB 검색 (debounce 300ms)
  useEffect(() => {
    if (!kbDropdownOpen) return;
    if (kbSearchTimerRef.current) clearTimeout(kbSearchTimerRef.current);
    const q = kbSearch.trim();
    if (!q) { setKbResults([]); return; }
    setKbSearching(true);
    kbSearchTimerRef.current = setTimeout(async () => {
      try {
        const rs = await kbApi.search(null, q, 15);
        // 이미 연결된 것은 제외
        const linkedIds = new Set(linkedArticles.map((a) => a.id));
        setKbResults(rs.filter((r) => !linkedIds.has(r.id)));
      } catch { setKbResults([]); }
      finally { setKbSearching(false); }
    }, 300);
    return () => { if (kbSearchTimerRef.current) clearTimeout(kbSearchTimerRef.current); };
  }, [kbSearch, kbDropdownOpen, linkedArticles]);

  const addLink = (a: KbArticle) => {
    if (linkedArticles.some((x) => x.id === a.id)) return;
    setLinkedArticles((cur) => [...cur, a]);
    setKbSearch('');
    setKbResults([]);
    setKbDropdownOpen(false);
  };
  const removeLink = (id: number) => {
    setLinkedArticles((cur) => cur.filter((a) => a.id !== id));
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const addAssign = () => {
    const used = new Set(assignments.map((a) => a.workerId));
    const next = workers.find((w) => !used.has(w.id));
    if (!next) return;
    setAssignments([...assignments, { workerId: next.id, hours: 8 }]);
  };
  const updateAssign = (idx: number, patch: Partial<{ workerId: number; hours: number }>) => {
    setAssignments(assignments.map((a, i) => (i === idx ? { ...a, ...patch } : a)));
  };
  const removeAssign = (idx: number) => {
    setAssignments(assignments.filter((_, i) => i !== idx));
  };

  // 태그 조작
  const commitTagInput = () => {
    const parts = tagInput.split(/[,\n]/).map((s) => s.trim()).filter((s) => s.length > 0);
    if (parts.length === 0) return;
    const merged = Array.from(new Set([...tags, ...parts]));
    setTags(merged);
    setTagInput('');
  };
  const removeTag = (t: string) => setTags(tags.filter((x) => x !== t));

  const handleSubmit = async () => {
    setErr(null);
    // 구분선은 공백·빈 값 모두 허용 (시각 구분 용도, 이름 길이는 사용자 입력 그대로)
    if (!isDivider && !name.trim()) { setErr('작업명을 입력하세요.'); return; }
    if (!isDivider) {
      if (!start || !end) { setErr('시작일과 종료일을 모두 입력하세요.'); return; }
      if (start > end) { setErr('시작일이 종료일보다 늦을 수 없습니다.'); return; }
    }
    // 자기 자신을 상위로 지정하는 self-reference 차단
    if (isEdit && parentId != null && parentId === initial?.id) {
      setErr('상위 작업에 자기 자신을 지정할 수 없습니다.');
      return;
    }
    setSaving(true);
    // 미확정된 입력 버퍼가 남아있으면 제출 직전 커밋
    const pendingTagParts = tagInput.split(/[,\n]/).map((s) => s.trim()).filter((s) => s.length > 0);
    const finalTags = pendingTagParts.length > 0
      ? Array.from(new Set([...tags, ...pendingTagParts]))
      : tags;
    try {
      await onSubmit({
        name: isDivider ? name : name.trim(),
        desc: desc.trim() || undefined,
        start: isDivider ? today() : start,
        end:   isDivider ? today() : end,
        status: isDivider ? 'not-started' : status,
        priority,
        progress: isDivider ? 0 : Math.max(0, Math.min(100, Number(progress) || 0)),
        milestone: isDivider ? false : milestone,
        isDivider,
        parentId,
        predecessors: isDivider ? '' : predecessors.trim(),
        assignments, // 구분선도 담당자 유지 (그룹 노출 기준용)
        tags: isDivider ? [] : finalTags,
        nameColor: isDivider ? null : nameColor,
      } as unknown as Partial<Task>);
      // KB 링크 동기화 — 수정 모드에서만 (신규는 id가 없어 링크 불가)
      if (isEdit && initial?.id && !isDivider) {
        const taskId = initial.id;
        const currentIds = new Set(linkedArticles.map((a) => a.id));
        const toAdd = [...currentIds].filter((id) => !initialLinkedIds.has(id));
        const toRemove = [...initialLinkedIds].filter((id) => !currentIds.has(id));
        await Promise.all([
          ...toAdd.map((aid) => kbApi.linkTask(aid, taskId).catch(() => null)),
          ...toRemove.map((aid) => kbApi.unlinkTask(aid, taskId).catch(() => null)),
        ]);
      }
      onClose();
    } catch (e: any) {
      setErr(e?.response?.data?.message || e?.message || '저장 실패');
    } finally {
      setSaving(false);
    }
  };

  const statusOpt = STATUS_OPTIONS.find((o) => o.value === status);

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="tm" onClick={(e) => e.stopPropagation()} style={drag.style}>
        {/* Header - drag handle */}
        <div className="tm-header tm-drag-handle" onMouseDown={drag.onDragStart}>
          <div className="tm-header-left">
            <span className="tm-icon">{isEdit ? <Pencil size={16} /> : <Plus size={16} />}</span>
            <div>
              <h3>{isEdit ? (isDivider ? '구분선 수정' : '작업 수정') : (isDivider ? '구분선 추가' : '새 작업')}</h3>
              {isEdit && <span className="tm-id">#{initial?.id}</span>}
            </div>
          </div>
          <button className="tm-close" onClick={onClose}>×</button>
        </div>

        {/* Body */}
        <div className="tm-body">
          {/* 구분선 모드 토글 (생성 시에만 자유로이 전환, 편집 시에도 표시) */}
          <div className="tm-section">
            <label className="tm-check-label">
              <input
                type="checkbox"
                checked={isDivider}
                onChange={(e) => {
                  const on = e.target.checked;
                  setIsDivider(on);
                  if (on) {
                    // 구분선이면 마일스톤 해제
                    setMilestone(false);
                  }
                }}
              />
              <span className="tm-check-text">
                <strong>구분선</strong> — 작업 아님, 목록 구분용 (일정·상태·담당자 없음)
              </span>
            </label>
          </div>

          <div className="tm-section">
            <label className="tm-label">{isDivider ? '구분선 이름' : '작업명'} <span className="tm-req">*</span></label>
            <input
              className={`tm-input tm-input-name${nameColor && ['yellow','blue','gray','red'].includes(nameColor) ? ' tn-' + nameColor : ''}`}
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={isDivider ? '예: ━━━━━ 1분기 · 기획 ━━━━━' : '작업명을 입력하세요'}
              autoFocus
            />
            {!isDivider && (
              <div className="tm-name-color-row">
                <span className="tm-name-color-label">글자색:</span>
                {/* [v0.9.7_129] 5색만 — '기본' chip 제거, white 가 기본 역할. 클릭 시 같은 색 재선택은 null 로 리셋 */}
                {(['white', 'yellow', 'blue', 'gray', 'red'] as const).map((c) => {
                  const isActive = nameColor === c || (!nameColor && c === 'white');
                  // [v0.9.7_136] white = "기본" — 테마에 따라 검정/흰색으로 표시
                  // [v0.9.7_139] white 클릭 시 'white' 저장 (null 아님) — 완료/지연 자동색 override 가
                  //   사용자 명시 선택을 덮어쓰는 버그 수정. 'white' 는 className 검사에서 tn-* 없이
                  //   기본 테마색을 그대로 사용 (auto-completed/auto-overdue 미적용).
                  return (
                    <button
                      key={c}
                      type="button"
                      className={`tm-name-color-chip${isActive ? ' active' : ''}${c === 'white' ? ' default-chip' : ''}`}
                      title={c === 'white' ? '기본 (테마 색)' : NAME_COLOR_KO[c]}
                      onClick={() => setNameColor(c)}
                      style={{ '--swatch-color': NAME_COLOR_HEX[c] } as React.CSSProperties}
                    >
                      <span className="tm-name-color-chip-dot" />
                    </button>
                  );
                })}
              </div>
            )}
          </div>
          {!isDivider && (
          <div className="tm-section">
            <label className="tm-label">
              설명 <span className="tm-hint">선택 · 최대 1,500자</span>
              <span className="tm-textarea-count">{desc.length} / 1500</span>
            </label>
            <textarea
              className="tm-textarea tm-textarea-desc"
              rows={6}
              maxLength={1500}
              value={desc}
              onChange={(e) => {
                const raw = e.target.value;
                const next = raw.slice(0, 1500);
                if (raw.length > 1500 || (next.length === 1500 && desc.length < 1500)) {
                  alert('설명은 최대 1,500자까지 입력할 수 있습니다.');
                }
                setDesc(next);
              }}
              placeholder="작업에 대한 상세한 설명 (최대 1,500자)"
            />
          </div>
          )}

          {!isDivider && (
          <div className="tm-row3">
            <div className="tm-field">
              <label className="tm-label">상태</label>
              <div className="tm-chip-group">
                {STATUS_OPTIONS.map((o) => (
                  <button
                    key={o.value}
                    className={`tm-chip${status === o.value ? ' active' : ''}`}
                    style={status === o.value ? { background: o.color, borderColor: o.color, color: '#fff' } : {}}
                    onClick={() => setStatus(o.value)}
                    type="button"
                  >
                    {o.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="tm-field">
              <label className="tm-label">우선순위</label>
              <div className="tm-chip-group">
                {PRIORITY_OPTIONS.map((o) => (
                  <button
                    key={o.value}
                    className={`tm-chip${priority === o.value ? ' active' : ''}`}
                    style={priority === o.value ? { background: o.color, borderColor: o.color, color: '#fff' } : {}}
                    onClick={() => setPriority(o.value)}
                    type="button"
                  >
                    {o.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="tm-field">
              <label className="tm-label">진행률</label>
              <div className="tm-progress-wrap">
                <input
                  className="tm-input tm-progress-num"
                  type="number"
                  min={0} max={100} step={5}
                  value={progress}
                  onChange={(e) => setProgress(Math.max(0, Math.min(100, Number(e.target.value) || 0)))}
                  placeholder="0"
                  style={statusOpt ? { color: statusOpt.color, fontWeight: 700 } : undefined}
                />
                <span className="tm-progress-unit">%</span>
              </div>
            </div>
          </div>
          )}

          {/* 일정·상위·선행: 구분선이면 상위 선택만 남김 */}
          {isDivider ? (
            <div className="tm-section">
              <label className="tm-label">상위 작업 <span className="tm-hint">(선택)</span></label>
              <select className="tm-select" value={parentId ?? ''} onChange={(e) => setParentId(e.target.value ? Number(e.target.value) : null)}>
                <option value="">(루트)</option>
                {parents.map((p) => (
                  <option key={p.id} value={p.id}>#{p.id} {p.name}</option>
                ))}
              </select>
            </div>
          ) : (
          <div className="tm-grid">
            <div className="tm-field">
              <label className="tm-label">시작일</label>
              <input className="tm-input" type="date" value={start} onChange={(e) => { const v = e.target.value; setStart(v); if (milestone) setEnd(v); }} />
            </div>
            <div className="tm-field">
              <label className="tm-label">종료일</label>
              <input className="tm-input" type="date" value={end} onChange={(e) => { const v = e.target.value; setEnd(v); if (milestone) setStart(v); }} />
            </div>
            <div className="tm-field">
              <label className="tm-label">기간 <span className="tm-hint">(평일)</span></label>
              <input
                className="tm-input no-spin"
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                value={weekdaysBetween(start, end) || ''}
                placeholder="예: 5"
                onChange={(e) => {
                  const raw = e.target.value.replace(/[^0-9]/g, '');
                  if (!raw || !start) return;
                  const n = Math.max(1, Math.min(999, parseInt(raw, 10)));
                  const newEnd = addWeekdays(start, n);
                  if (!newEnd) return;
                  if (maxDescendantEnd && newEnd < maxDescendantEnd) {
                    alert(`하위 작업의 최대 종료일(${maxDescendantEnd}) 이전으로는 설정할 수 없습니다.`);
                    return;
                  }
                  setEnd(newEnd);
                }}
                title="평일 기간 입력 → 종료일 자동 계산 (시작일 기준)"
                disabled={!start || milestone}
              />
            </div>
            <div className="tm-field">
              <label className="tm-label">상위 작업</label>
              <select className="tm-select" value={parentId ?? ''} onChange={(e) => setParentId(e.target.value ? Number(e.target.value) : null)}>
                <option value="">(루트)</option>
                {parents.map((p) => (
                  <option key={p.id} value={p.id}>#{p.id} {p.name}</option>
                ))}
              </select>
            </div>
            <div className="tm-field">
              <label className="tm-label">연결 작업</label>
              <input className="tm-input" type="text" value={predecessors} onChange={(e) => setPredecessors(e.target.value)} placeholder="예: 3, 7" />
            </div>
          </div>
          )}

          {/* 마일스톤 체크 (구분선 모드에서는 숨김) */}
          {!isDivider && (
          <div className="tm-section">
            <label className="tm-check-label">
              <input type="checkbox" checked={milestone} onChange={(e) => {
                const on = e.target.checked;
                setMilestone(on);
                if (on && start && end && start !== end) {
                  // 마일스톤은 1일: start = end
                  setEnd(start);
                }
                // 상태/진행률은 유지 (마일스톤도 상태/진행률을 가질 수 있음)
              }} />
              <span className="tm-check-text">마일스톤으로 표시</span>
            </label>
          </div>
          )}

          {/* 담당자 — 구분선도 지정 가능 (그룹 노출 기준) */}
          <div className="tm-section tm-assign">
            <div className="tm-assign-header">
              <label className="tm-label">담당자 ({assignments.length})</label>
              <button className="tm-btn-add" onClick={addAssign} disabled={assignments.length >= workers.length} type="button">
                + 추가
              </button>
            </div>
            {assignments.length === 0 && (
              <div className="tm-assign-empty">담당자를 추가해 주세요</div>
            )}
            <div className="tm-assign-list">
              {assignments.map((a, i) => (
                <div key={i} className="tm-assign-row">
                  <select
                    className="tm-select"
                    value={a.workerId}
                    onChange={(e) => updateAssign(i, { workerId: Number(e.target.value) })}
                  >
                    {workers.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name} ({w.department || '-'} / {w.role || '-'})
                      </option>
                    ))}
                  </select>
                  <div className="tm-hours-wrap">
                    <input
                      className="tm-input tm-hours no-spin"
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      value={a.hours}
                      onChange={(e) => {
                        const raw = e.target.value.replace(/[^0-9]/g, '');
                        if (raw === '') { updateAssign(i, { hours: 0 }); return; }
                        let n = parseInt(raw, 10);
                        if (isNaN(n)) return;
                        if (n < 1) n = 1;
                        if (n > 24) n = 24;
                        updateAssign(i, { hours: n });
                      }}
                      onBlur={(e) => {
                        const n = Math.max(1, Math.min(24, Number(e.target.value) || 1));
                        updateAssign(i, { hours: n });
                      }}
                    />
                    <span className="tm-hours-unit">h/일</span>
                  </div>
                  <button className="tm-btn-del" onClick={() => removeAssign(i)} type="button" title="삭제">×</button>
                </div>
              ))}
            </div>
          </div>

          {!isDivider && (
          <div className="tm-section">
            <label className="tm-label">태그 <span className="tm-hint">쉼표 또는 Enter로 구분 · 예: 고객사, 긴급</span></label>
            <div className="tm-tag-box">
              {tags.map((t) => (
                <span key={t} className="tm-tag-chip" title="클릭하여 제거" onClick={() => removeTag(t)}>
                  #{t} <span className="tm-tag-x">×</span>
                </span>
              ))}
              <input
                className="tm-input tm-tag-input"
                type="text"
                value={tagInput}
                onChange={(e) => {
                  const v = e.target.value;
                  // 쉼표가 입력되면 즉시 커밋
                  if (v.endsWith(',')) {
                    const part = v.slice(0, -1).trim();
                    if (part) setTags((cur) => Array.from(new Set([...cur, part])));
                    setTagInput('');
                  } else {
                    setTagInput(v);
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') { e.preventDefault(); commitTagInput(); }
                  else if (e.key === 'Backspace' && tagInput === '' && tags.length > 0) {
                    // 빈 상태에서 백스페이스 → 마지막 태그 삭제
                    setTags(tags.slice(0, -1));
                  }
                }}
                onBlur={commitTagInput}
                placeholder={tags.length === 0 ? '태그 입력' : ''}
              />
            </div>
          </div>
          )}

          {/* 기술자료 링크 — 수정 모드에서만 */}
          {!isDivider && isEdit && (
            <div className="tm-section tm-kb-links">
              <label className="tm-label">
                <Link2 size={12} style={{ verticalAlign: -2, marginRight: 4 }} />
                자료 링크 ({linkedArticles.length})
                <span className="tm-hint">작업 관련 자료 문서를 연결</span>
              </label>
              <div className="tm-kb-list">
                {linkedArticles.length === 0 && (
                  <div className="tm-kb-empty">연결된 자료가 없습니다</div>
                )}
                {linkedArticles.map((a) => (
                  <div key={a.id} className="tm-kb-chip" title={a.title}>
                    <BookOpen size={12} />
                    <span className="tm-kb-ref">{a.refCode}</span>
                    <span className="tm-kb-title">{a.title}</span>
                    <button
                      type="button"
                      className="tm-kb-x"
                      onClick={() => removeLink(a.id)}
                      title="연결 해제"
                    >
                      <XIcon size={11} />
                    </button>
                  </div>
                ))}
              </div>
              <div className="tm-kb-search-wrap">
                <input
                  type="text"
                  className="tm-input tm-kb-search"
                  placeholder="제목·코드로 검색..."
                  value={kbSearch}
                  onChange={(e) => { setKbSearch(e.target.value); setKbDropdownOpen(true); }}
                  onFocus={() => setKbDropdownOpen(true)}
                />
                {kbDropdownOpen && (kbSearch.trim().length > 0) && (
                  <div className="tm-kb-dropdown">
                    {kbSearching ? (
                      <div className="tm-kb-drop-empty">검색 중...</div>
                    ) : kbResults.length === 0 ? (
                      <div className="tm-kb-drop-empty">일치 항목 없음</div>
                    ) : (
                      kbResults.map((r) => (
                        <div
                          key={r.id}
                          className="tm-kb-drop-item"
                          onMouseDown={(e) => { e.preventDefault(); addLink(r); }}
                        >
                          <span className="tm-kb-drop-ref">{r.refCode}</span>
                          <span className="tm-kb-drop-title">{r.title}</span>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
          {!isDivider && !isEdit && (
            <div className="tm-section tm-kb-links-new-hint">
              <label className="tm-label">
                <Link2 size={12} style={{ verticalAlign: -2, marginRight: 4 }} />
                자료 링크
              </label>
              <div className="tm-hint" style={{ fontSize: 11, color: '#94a3b8' }}>
                작업 생성 후 수정 화면에서 자료를 연결할 수 있습니다.
              </div>
            </div>
          )}

          {!isDivider && (
          <div className="tm-body-hint">
            💡 하위 작업이 있는 경우 상위 작업의 시작일/종료일/진행률은 자동 계산됩니다.
          </div>
          )}
          {isDivider && (
            <div className="tm-body-hint tm-divider-hint">
              📏 구분선은 작업 목록의 시각적 구분용입니다. 일정·상태·진행률·담당자·집계 모두 제외됩니다.
            </div>
          )}

          {err && <div className="tm-error">{err}</div>}
        </div>

        {/* Footer */}
        <div className="tm-footer">
          <button className="tm-btn-cancel" onClick={onClose} type="button">취소</button>
          <button className="tm-btn-submit" onClick={handleSubmit} disabled={saving} type="button">
            {saving ? '저장 중...' : isEdit ? '수정' : '생성'}
          </button>
        </div>
      </div>
    </div>
  );
}
