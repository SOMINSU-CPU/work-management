# PMTool Changelog

버전 정책: v{major}.{minor}.{patch}_{build}
- 앞 3자리 (major.minor.patch): 명시적 지정 시에만 변경
- 4번째 자리 (build): 기능 수정 시마다 자동 증가

## v0.9.8_51 (2026-06-15) — 작업 행 컨텍스트 메뉴(⋯)에 닫기(x) 버튼 추가

- `TaskRowMenu` 팝업 상단에 `trm-header` + 닫기(x) 버튼 추가 → 클릭 시 메뉴 닫힘.
- `.trm-header`/`.trm-close` CSS (라이트/다크 hover) 추가.

## v0.9.8_50 (2026-06-12) — 간트 드래그 날짜 라벨을 클릭한 바에만 표시

- parent/root 이동 시 하위 작업 바에도 시작/종료일 라벨이 뜨던 것을, **클릭한 바(드래그 루트)** 에만 표시하도록 변경.
- `ganttDragRootId` 상태 추가(mousedown 설정 / mouseup 해제), 라벨 렌더 조건에 `ganttDragRootId === task.id` 추가.
- 이동 로직(자손 동시 이동)은 그대로 — 표시만 단일화.

## v0.9.8_49 (2026-06-12) — 편집 중 배너(v0.9.8_47 #3) 제거

- 사용자 요청으로 "OO님이 편집 중" 상단 배너 기능 제거 (JSX·computed·CSS 일괄 롤백).
- presence 데이터/아바타(행별 PresenceBadges)는 그대로 유지.

## v0.9.8_48 (2026-06-12) — 변경이력 유형색을 이전값/변경값 컬럼까지 확장

- `.history-row.hl-*` 색을 행 전체 td(이전값·변경값 포함)에 적용 — 기존 의미색(빨강/녹색) 대신 유형색으로 통일.
- 라이트/다크 모두 적용.

## v0.9.8_47 (2026-06-12) — 변경이력 유형별 색상 + 저장 후 row 선택/스크롤 + 편집 중 배너

1. **변경이력 유형별 글자색** (HistoryPage): 상태변경=파랑, 진행률변경=녹색, 신규생성=연두, 삭제=주황.
   - `rowHlClass(action, fieldName)` 로 행 클래스 부여, 이전/변경 값 컬럼은 의미색(빨강/녹색) 유지. 라이트/다크 모두 대응.
2. **작업차트 저장 직후 row 자동 선택 + 스크롤** (TasksPage): 편집 저장 경로에도 `setSelectedId` + `pendingScrollTaskId` 적용(신규 생성과 동일 UX) → 저장한 행이 선택되고 화면 중앙으로 스크롤.
3. **편집 중 배너** (TasksPage): 선택한 작업을 다른 사용자가 편집(presence mode='edit') 중이면 상단에 "OO님이 이 작업을 편집 중입니다" 노란 배너 표시(점멸 점). presence 데이터 재사용.

## v0.9.8_46 (2026-06-12) — 휴지통(Soft delete) + 30일 보관 + 복구 기능

**목적**: 실수로 삭제한 작업을 되살릴 수 있도록 휴지통 도입.

**설계 (휴지통 테이블 방식)**: tasks 에 deleted_at 컬럼을 추가하지 않고, 삭제 직전 작업+하위트리+담당자+태그를 `deleted_tasks.payload`(JSON)로 스냅샷 저장 후 기존대로 hard delete. → 목록/통계/스냅샷/첨부 등 기존 tasks 쿼리를 일절 건드리지 않아 회귀 위험 최소화.

**DB 스키마 변경**: `deleted_tasks` 테이블 신규 (V10 + ensure_schema.sql, idempotent). DB_SCHEMA.md 갱신.

**백엔드**:
- `TrashService` — captureAndDelete(스냅샷+삭제 원자적), list(30일 자동 purge), restore(원래 id 로 tasks/assignments/tags 재삽입 + 부모 일정/진행률 재계산), permanentDelete.
- `TrashController` — `GET /api/trash`, `POST /api/trash/{id}/restore`, `DELETE /api/trash/{id}`.
- `TaskController.delete` → `trashService.captureAndDelete` 로 변경(삭제 전 스냅샷).
- 복구 시 원래 부모가 사라졌으면 root 로 복구, 삭제된 담당자(worker)는 건너뜀(FK 안전).
- 부모 재계산은 기존 private 로직 재사용(`recalcParentsAfterRestore`) — R5 금지영역 중복/분기 방지.

**프론트**: `휴지통` 페이지(`/trash`) + 사이드바 메뉴. 작업명/최상위/포함 작업수/삭제자/삭제시각/남은 보관일 표시, [복구]/[영구삭제]. 남은 보관 ≤3일 빨강 강조.

**참고**: 진행률 이력(task_progress_history)은 복구 대상에서 제외(파생 이력). change_log 는 FK 없어 삭제 후에도 유지됨.

## v0.9.8_45 (2026-06-04) — 접기/펴기 ">" 가시성 ↑ + 들여쓰기 2/3 축소

- ">" 아이콘 가시성: `.task-table .toggle svg` 10→13px, stroke-width 2.75, 색 `#64748b → #334155`(다크 `#cbd5e1`), 박스 overflow visible.
- 들여쓰기 양: `depth * 18 → depth * 12` (2/3) — name-cell / divider-cell.
- 기능 변경 없음.

## v0.9.8_44 (2026-06-04) — 작업차트 접기/펴기 박스 1/2 + 박스↔작업명 간격 1/2

- `.task-table .toggle`: 18→9px, border-radius 4→2px. 내부 아이콘 `svg` 10px 로 박스에 맞춤.
- `.task-table .leaf-spacer/.indent-spacer`: 18→9px (정렬 유지).
- `.task-table .name-cell { gap: 2px → 1px }`.
- 기능 변경 없음.

## v0.9.8_43 (2026-06-04) — 작업차트 작업명/담당자/기간 좌측 패딩 1/2 + 상태 아이콘 2/3

- `.task-table .col-name .name-input` / `.asgn-cell` / `.col-dur`: 좌측 패딩 4→2px (1/2).
- `.task-table .status-dot`: 6→4px (2/3).
- 기능 변경 없음.

## v0.9.8_42 (2026-06-04) — 작업차트 진행률 바 가로 추가 2/3 축소

- `.task-table .progress-cell .progress-bar`: 폭 53→35px (추가 2/3). 높이 5px 유지.
- 기능 변경 없음.

## v0.9.8_41 (2026-06-04) — 작업차트 진행률 바 2/3 축소 + 테이블 셀 좌우 패딩 1/2

- `.task-table .progress-cell .progress-bar`: 폭 80→53px, 높이 8→5px (2/3).
- `.task-table/.gantt-only-table th/td`: 좌우 패딩 `0 6px → 0 3px` (1/2) — 항목별 가로 공간 확보.
- 기능 변경 없음.

## v0.9.8_40 (2026-06-04) — 간트 드래그 날짜 라벨을 클릭 즉시 표시

- 기존엔 이동(드래그)이 시작돼야 시작~종료일 라벨이 나타남.
- `onGanttBarMouseDown` 에서 mousedown 즉시 현재 시작/종료일로 초기 preview 설정 → 클릭하는 순간부터 라벨 표시.
- mode='move' 시 자손 작업도 초기 preview 에 포함.
- 기능(저장 로직) 변경 없음 — 표시 시점만 앞당김.

## v0.9.8_39 (2026-06-04) — 간트 작업막대 드래그 시 시작/종료일 표시

- 간트 바를 마우스로 이동/리사이즈하는 동안 변경되는 `시작 ~ 종료일` 을 막대 위 떠있는 라벨로 실시간 표시 → 원하는 날짜에 정확히 드롭 가능.
- 마일스톤은 시작일(=날짜) 단일 표시.
- `.gantt-drag-dates` CSS 추가 (라이트/다크 대비 처리), `gPreview`(드래그 프리뷰 상태) 존재 시에만 렌더.
- 기능(저장 로직) 변경 없음 — 표시만 추가.

## v0.9.8_38 (2026-06-04) — 간트 parent 브라켓 테두리 채도 ↑ (진행률 바와 구분)

- **문제**: parent 브라켓 테두리 색과 안쪽 진행률 fill 색이 동일(#60a5fa)해 구분 불가.
- **수정**: 브라켓 테두리를 진한 채도 파랑으로.
  - 라이트: `#60a5fa → #2563eb`.
  - 다크: `#60a5fa → #3b82f6`.
- 진행률 fill 은 기존 밝은 파랑(#60a5fa) 유지 → 테두리(진함) vs fill(밝음) 대비 확보.
- 기능 변경 없음.

## v0.9.8_37 (2026-06-04) — 사용자 페이지 트리 펼침 상태 localStorage 저장

- 사용자 목록 조직 트리 뷰의 접힘/펼침 상태(`collapsedOrgIds`)를 `pm:workers:collapsedOrgs` 키로 localStorage 에 저장.
- 페이지 재진입 시 이전 펼침 상태 복원.
- 기능 변경 없음 (UI 상태 영속화만 추가).

## v0.9.8_36 (2026-06-04) — 간트 브라켓/차트바 높이 1px 축소

- `.gantt-bar.top-parent { height: 11px → 10px }`.
- `.gantt-bar.parent { height: 9px → 8px }`.
- `.gantt-bar.leaf { height: 8px → 7px }`.
- 기능 변경 없음.

## v0.9.8_35 (2026-06-04) — 완료 브라켓 테두리 색 분리 (100% 채움에서도 ┌──┐ 가시화)

- **문제**: 완료된 상위 작업 브라켓이 통째 녹색 막대로 보임. 진행중과 달리 완료(100%)는 내부 채움이 가득 차는데, 브라켓 테두리 색(#16a34a/#22c55e)이 채움 색과 동일해 2px 프레임이 묻힘.
- **수정**: 완료 브라켓 테두리를 채움과 다른 명암으로 분리.
  - 라이트: `border-color #16a34a → #14532d` (진한 녹색 프레임).
  - 다크: `border-color #22c55e → #86efac` (밝은 녹색 프레임).
  - 내부 채움 색은 그대로(완료=녹색) 유지.
- v0.9.8_34(다크 완료 부모 솔리드-녹색 제외)와 합쳐 라이트/다크 모두 완료 브라켓 프레임이 보임.
- 기능 변경 없음.

## v0.9.8_34 (2026-06-04) — 완료된 root/parent 도 간트 브라켓 표시 (다크모드)

- **버그**: 다크모드에서 완료된 root(top-parent)/parent 가 브라켓(┌──┐)이 아니라 꽉찬 녹색 막대로 그려짐.
- **원인**: `html[data-theme="dark"] .gantt-bar.completed / .top-parent.completed { background: green !important }` 규칙이 base `.gantt-bar.parent/top-parent { background: transparent !important }` 보다 소스 순서상 뒤라, 동일 specificity·!important 경합에서 승리 → 브라켓 배경이 통째 녹색.
- **수정**: 다크 완료 솔리드-녹색 규칙을 `:not(.parent):not(.top-parent)` 로 제한 (leaf 만). 완료 부모는 기존 다크 규칙(투명 배경 + 녹색 border/progress)이 적용되어 브라켓 유지.
- 라이트모드는 기존부터 정상(브라켓 표시).
- 기능 변경 없음.

## v0.9.8_33 (2026-06-04) — 대시보드 아래 패딩 4→1px

- `.dashboard { padding: 4px 12px → 4px 12px 1px }` (아래만 1px).
- 접기버튼 카드 정렬 유지 위해 `.dashboard > .row-collapse-btn { bottom: 4px → 1px }` 동반 조정.
- 기능 변경 없음.

## v0.9.8_32 (2026-06-04) — 대시보드 상하 패딩 8→4px

- `.dashboard { padding: 8px 12px → 4px 12px }`.
- 접기버튼 카드 정렬 유지 위해 `.dashboard > .row-collapse-btn { top/bottom: 8px → 4px }` 동반 조정.
- 기능 변경 없음.

## v0.9.8_31 (2026-06-04) — 카드바 접기버튼 우측 1px 이동

- `.dashboard > .row-collapse-btn { right: 10px → 9px }`.
- 기능 변경 없음.

## v0.9.8_30 (2026-06-04) — 툴바/필터바 접기버튼 가로 정렬 보정

- 원인: 필터바는 4면 border(우측 1px), 툴바는 border-bottom 만 → 절대위치 `right: 0` 기준(padding 박스 = border 안쪽) 차이로 필터바 버튼이 1px 왼쪽에 위치.
- `.tasks-page .filter-bar > .row-collapse-btn { right: -1px }` 로 우측 border 두께 보정 → 툴바 버튼과 가로 위치 일치.
- 기능 변경 없음.

## v0.9.8_29 (2026-06-04) — 대시보드 접기버튼 좌측 10px 이동

- v0.9.8_28 작업 취소(롤백) — `top: 8px; bottom: 8px` (카드 높이 스트레치) 로 복귀.
- `.dashboard > .row-collapse-btn` 에 `right: 10px` 추가 → 우측 끝에서 10px 안쪽으로 이동.
- 기능 변경 없음.

## v0.9.8_27 (2026-06-04) — 접기 strip 우측 v 표시 제거

- `.row-collapsed-strip::after` (rotate 45deg 의 border 화살표) 제거 — strip 내부 JSX ChevronDown 과 중복되던 시각 노이즈 해소.
- 다크모드 ::after 관련 규칙도 동시 정리.
- 기능 변경 없음.

## v0.9.8_26 (2026-06-04) — 접기버튼 36px + 우측 콘텐츠와 15px gap 보장

- 툴바/필터바 접기버튼 height 38→36px.
- `.tasks-page .toolbar { padding-right: 29px }` (14px button + 15px gap) → 새로고침 버튼과 접기버튼 사이 15px.
- `.tasks-page .filter-bar { padding-right: 29px }` → filter-count 와 접기버튼 사이 15px.
  - 원인: line 401 의 `padding-right: 32px` 이 line 2300 의 `padding: 6px 8px` shorthand 에 의해 8px 로 덮어써지던 문제 해결.
- 기능 변경 없음.

## v0.9.8_25 (2026-06-04) — 접기버튼을 absolute 로 분리 (행 높이 영향 제거)

- 38px 버튼이 flex child 로 부모 행 높이를 키우던 문제 해결.
- 툴바/필터바 접기버튼 모두 `position: absolute; right: 0; top: 50%; transform: translateY(-50%)` 적용.
- 부모 행은 원래 콘텐츠 높이 유지, 버튼만 14x38 로 우측 끝에 세로 중앙 정렬.
- 기능 변경 없음.

## v0.9.8_24 (2026-06-04) — 툴바/필터바 접기버튼 height 26→38px

- 두 버튼 모두 height: 38px 로 확대.
- 기능 변경 없음.

## v0.9.8_23 (2026-06-04) — 툴바 접기버튼 width: 14px specificity 충돌 해결

- `.toolbar button:not(.primary):not(.danger):not(.warn)` (specificity 0,4,1) 이 `padding: 4px 10px; border-radius: 6px` 를 강제하여 width 14px 가 무효화 (실제 22px) 되던 문제 수정.
- width/padding/border/border-radius 에 `!important` 추가 → 14x26 적용.
- 기능 변경 없음.

## v0.9.8_22 (2026-06-04) — 툴바 접기버튼 우측 끝 부착 보정

- 툴바 `padding-right: 32px` (필터바 8px 와 다름) 을 간과하여 -12px 로 상쇄했던 것을 -32px 로 수정.
- 기능 변경 없음.

## v0.9.8_21 (2026-06-04) — 툴바/필터바 접기버튼 14x26 + 오른쪽 끝에 붙임

- 두 버튼 모두 width: 14px, height: 26px 고정.
- 툴바: `margin-right: -12px` 로 padding-right 12px 상쇄 → 우측 끝 부착.
- 필터바: `margin-right: -9px` 로 padding-right 8px + border 1px 상쇄 → 우측 끝 부착.
- border-radius: 0 (모서리 직각, 끝에 붙는 효과).
- 기능 변경 없음.

## v0.9.8_20 (2026-06-04) — 필터바 접기버튼 인라인 플로우 + 필터 입력 높이로

- `.tasks-page .filter-bar > .row-collapse-btn` 를 `position: absolute` → `position: static` 으로 전환.
- height: 26px (필터 input/select 와 동일) + border-radius 4px → 필터 입력과 동일한 시각 정렬.
- `.tasks-page .filter-bar { padding-right: 40px }` 와 `right: -8px` 제거 (절대위치 보호용이었음).
- 기능 변경 없음.

## v0.9.8_19 (2026-06-04) — 툴바 접기버튼 인라인 플로우 + 툴바 버튼 높이로

- `.tasks-page .toolbar > .row-collapse-btn` 를 `position: absolute` → `position: static` 으로 전환.
- padding 4px 6px + border-radius 6px → 툴바 일반 버튼과 동일한 시각/높이.
- `.tasks-page .toolbar { padding-right: 40px }` 제거 (절대위치 보호용이었음).
- 기능 변경 없음.

## v0.9.8_18 (2026-06-04) — 필터바 접기버튼 높이 = 필터바 높이 - 1px

- `.tasks-page .filter-bar > .row-collapse-btn { top: 0; bottom: 1px }` — 필터바 내부에 1px 여유를 두고 정렬.
- 기능 변경 없음.

## v0.9.8_17 (2026-06-04) — 필터바 접기버튼 세로 크기를 툴바 버튼과 동일하게

- `.tasks-page .filter-bar > .row-collapse-btn { top: -2px; bottom: -2px }` — 필터바는 툴바보다 ~4px 짧으므로 외부로 확장하여 두 버튼의 시각적 높이를 맞춤.
- 기능 변경 없음.

## v0.9.7_183 (2026-06-04) — + 빠른 연속 생성 시 사라졌다가 섞여 재노출되는 race 수정

**문제**: + 빠른 연속 클릭으로 빈 작업 생성 시 일부 작업이 잠깐 사라졌다가 순번이 섞여 재노출.

**원인** (TasksPage.tsx): autoRefresh 가 10초마다 폴링 중, in-flight `tasksApi.create` 가 다수 존재할 때 발동하면:
1. 아직 DB 미커밋된 task 들이 `r.items` 에 없음
2. `setTasks(r.items)` 가 기존 optimistic 추가본을 제거 → 작업 사라짐
3. 그 후 각 create 가 차례로 return 하며 setTasks 로 다시 splice insert → 순서 섞여 재노출

**수정**:
- `inFlightCreatesCountRef: useRef<number>(0)` 추가 — addInlineTask / 모달 create 의 `tasksApi.create` 호출을 try/finally 로 감싸 카운터 증감.
- `load()` 의 setTasks 적용 전 카운터 검사 → > 0 이면 스킵 → in-flight 종료 후 다음 자연 load(autoRefresh 10초) 가 정상 sync.
- 결과: in-flight 동안 화면 깜빡임/순서 섞임 제거. 다른 사용자 sync 는 종료 후 10초 내 정상 반영.

---

## v0.9.8_2 (2026-06-04) — 브라우저 비-100% 줌에서 작업표 행 사이 흰줄(gap) 제거

**문제**: 브라우저 줌 90% (그리고 110% 등 비-100%) 에서 작업표 일부 행 사이에 1px 흰 가로선이 보임 (2-3행마다). #, 작업명 등 좌측 컬럼에서 특히 두드러짐.

**원인**: `.task-table` 이 `border-collapse: separate` + `td { height: 26px; border-bottom: 1px }` 구조 → 비-100% 줌에서 subpixel 반올림으로 일부 행의 border-bottom 과 다음 행 상단 사이에 1px gap 발생.

**수정** (global.css):
- `.task-table th, td` (및 `.gantt-only-table`): `border-bottom: 1px solid #eef0f3` 제거 → **`box-shadow: inset 0 -1px 0 #eef0f3`** 로 대체.
- 다크모드 (`html[data-theme="dark"]`): 동일 패턴 `box-shadow: inset 0 -1px 0 #243044 !important` 추가.
- box-shadow inset 은 td 의 박스 모델 내부에 그려져 subpixel 정렬에 더 안정적 → 어떤 줌에서도 균일한 행 구분선.

**기능 영향**: 시각 결과 동일 (행 사이 1px 라인). 비-100% 줌에서 흰줄 사라짐.

---

## v0.9.8_3 (2026-06-04) — 작업표 행 구분선 gradient 배경으로 교체 (옵션 C)

**문제**: 브라우저 비-100% 줌 (90%, 110%) 에서 작업표 행 사이에 흰 가로선이 2-3행마다 발생. v0.9.8_2 의 box-shadow 교체로도 해결 안 됨.

**원인 (재분석)**: border 와 box-shadow 모두 박스 모델 boundary 기반 → subpixel anti-aliasing 으로 일부 boundary 만 선명히, 나머지는 흐릿하게 사라짐.

**수정** (옵션 C — global.css):
- `.task-table th/td`, `.gantt-only-table th/td`: `border-bottom: 1px solid` 제거 → **`background-image: linear-gradient(to top, #eef0f3 0, #eef0f3 1px, transparent 1px)`** 로 교체. gradient 는 cell box 내부에 그려져 boundary 정렬에 영향받지 않음.
- `background-color: white` 분리 (`background:` 단축속성은 background-image 도 리셋하므로 사용 안 함).
- 라이트/다크 모드의 sticky / selected / hover / parent-row 등 모든 상태 별 background 규칙을 **`background:` → `background-color:`** 로 변경 (약 15+ 규칙) — base 의 gradient 라인이 보존되도록.
- 다크모드 base td 에도 동일 gradient (`#243044`) 적용.

---

## v0.9.8_16 (2026-06-04) — 필터바 접기 버튼 가로폭을 툴바와 시각 일치

**요청**: 필터바 접기 버튼이 툴바 접기 버튼보다 시각적으로 좁아 보임. 동일하게.

**원인**: 필터바는 `border: 1px solid` 전체 보더 + `border-radius: 4px` → 우측 보더 + 둥근 모서리가 버튼의 우측 끝 노출 영역을 약간 가림.

**수정** (global.css):
- `.tasks-page .filter-bar > .row-collapse-btn`: `width: 16px; min/max-width: 16px` (14 → 16, 2px 추가) + `right: -9px` (1px 더 push out).
- 결과: 필터바 버튼의 시각 가로폭이 툴바와 유사하게 보임.

---

## v0.9.8_15 (2026-06-04) — 대시보드 접기 버튼 세로 크기/위치를 stat-card 와 일치

**요청**: 1행(대시보드) 접기 버튼의 세로 크기를 stat-card 와 같게, 위치도 같은 높이로.

**수정** (global.css):
- `.dashboard > .row-collapse-btn { top: 8px; bottom: 8px }` — dashboard 의 padding-top/bottom 8px 안쪽 영역(= stat-card 가 차지하는 세로 영역) 으로 위치/높이 한정.
- 결과: 대시보드 버튼이 stat-card 와 동일한 세로 시작/끝, 동일 높이.

---

## v0.9.8_14 (2026-06-04) — 접기 버튼 가로폭 2배 차이 원인 (overflow clip) 수정

**원인 (확정)**: `.app-main` 에 `overflow-y: auto` 설정 → CSS 사양상 `overflow-x` 도 자동 `auto` 가 되어 horizontal overflow 가 clip 됨. v0.9.8_11 에서 toolbar/filter-bar 버튼에 `right: -8px` 로 push out 했더니 그 8px 가 `.app-main` 의 clip 박스에서 잘려 시각 가로폭이 14 → ~6px 로 축소 → 대시보드(clip 안 됨) 와 2배 차이로 인지.

**수정** (global.css):
- `.tasks-page .toolbar/.filter-bar > .row-collapse-btn { right: -8px }` 제거
- 모든 버튼 `right: 0` 통일 → 각자 부모 컨테이너의 우측 끝
- padding-right 32px 로 통일
- **트레이드오프**: X 위치가 대시보드(window 끝) vs toolbar/filter-bar(`.app-main` + `.page` padding 만큼 8px 안쪽) 약간 어긋나지만, 3 버튼 모두 정상 14px 표시. 정렬보다 가로폭 일치 우선.

- `.row-collapse-btn` 의 부모 행 전체 높이 따라가는 동작 복귀 (top: 0; bottom: 0).

---

## v0.9.8_13 (2026-06-04) — 접기 버튼 3개 완전 동일 사이즈 (14×30 고정 + 중앙정렬)

**문제**: 3개 버튼이 모두 같은 width: 14px 이지만 `top: 0; bottom: 0` 으로 부모 행 전체 높이를 차지 → 대시보드(~80px) / 툴바(~40px) / 필터바(~32px) 의 높이 차이로 시각적 크기 불일치.

**수정** (global.css `.row-collapse-btn`):
- `top: 0; bottom: 0` 제거 → `top: 50%; transform: translateY(-50%)` (행 중앙)
- `height: 30px; min/max-height: 30px` 고정
- 3개 버튼 모두 정확히 **14×30** 동일 사이즈로 행 중앙에 위치

---

## v0.9.8_12 (2026-06-04) — 접기 버튼 3개 가로폭 완전 일치 (명시적 min/max width)

**수정** (global.css `.row-collapse-btn`):
- `min-width: 14px; max-width: 14px` 추가 — flex/grid 컨텍스트에서 의도치 않은 stretch 방지
- `box-sizing: border-box` 명시 — border 포함한 폭이 14px 로 일관

3개 모두 동일한 클래스 `row-collapse-btn` 사용 + 명시적 width 잠금 → 완전 일치.

---

## v0.9.8_11 (2026-06-04) — 접기 버튼 3개 X 좌표 동일 정렬 (모두 화면 우측 끝)

**문제**: dashboard 의 ^ 버튼은 화면 우측 끝에 있는데, toolbar/filter-bar 버튼은 `.app-main` (padding-right 4px) + `.page.tasks-page` (padding-right 4px) = 8px 안쪽으로 inset 되어 X 좌표 불일치.

**수정** (global.css):
- `.tasks-page .toolbar > .row-collapse-btn, .tasks-page .filter-bar > .row-collapse-btn { right: -8px }` — 8px 만큼 push out 해 화면 우측 끝 정렬.
- `.tasks-page .toolbar, .tasks-page .filter-bar { padding-right: 40px }` — overflow 영역 보호.
- `.tasks-page { overflow-x: visible }` — clip 방지.
- 3개 버튼 모두 `.row-collapse-btn` 공통 클래스(width 14px) → 가로 크기 동일.

---

## v0.9.8_10 (2026-06-04) — ^ 아이콘 2/3 추가 축소

ChevronUp size 18 → 12 (TasksPage / Layout / CSS).

---

## v0.9.8_9 (2026-06-04) — ^ 아이콘 크기 1/2 축소

**수정**:
- TasksPage.tsx / Layout.tsx: `<ChevronUp size={36} />` → `size={18}`
- global.css `.row-collapse-btn svg`: width/height/min 36 → 18px

---

## v0.9.8_8 (2026-06-04) — 행 접기 버튼 ^ 아이콘 복원 + 정렬

**문제**: v0.9.8_7 에서 lucide `size={18}` prop 과 CSS `width/height: 36px` 충돌로 아이콘 렌더 사라짐.

**수정**:
- TasksPage.tsx / Layout.tsx: `<ChevronUp size={36} strokeWidth={2.5} />` 로 변경 — JSX prop 으로 직접 size 지정. strokeWidth 굵게 시각 강조.
- global.css `.row-collapse-btn svg`: `min-width/min-height: 36px; flex-shrink: 0` 추가 — 14px 컨테이너에서 svg 가 축소되지 않고 overflow 유지.
- `.row-collapse-btn` 에 `padding: 0` 명시.

---

## v0.9.8_7 (2026-06-04) — 행 접기 버튼 가로 1/2 축소 + 아이콘 2배 + 노출 수 badge 겹침 방지

**요청**:
- 버튼 가로 크기 1/2 축소
- ^ 아이콘 크기 2배
- 버튼 높이는 기존 row 영역과 동일 (이미 충족)
- 3번째 줄(filter-bar)의 노출 작업수(10,643 건) badge 와 겹치지 않도록 배치

**수정** (global.css):
- `.row-collapse-btn` width 28 → **14px**, svg 18 → **36px** (overflow: visible 로 아이콘 overflow 허용).
- `.dashboard/.toolbar/.filter-bar` padding-right 36 → 32px.
- `.filter-bar .filter-count` 에 `margin-right: 6px` 추가 — ^ 버튼 영역과 시각 여백 확보.

---

## v0.9.8_6 (2026-06-04) — 행 접기 버튼 디자인 변경 (우측 끝 풀-높이 caret)

**요청**: 사용자 첨부 이미지 디자인 참고. 작은 22×22 박스가 아닌 행 우측 끝에 행 전체 높이를 차지하는 큰 ^ 화살표.

**수정** (global.css `.row-collapse-btn`):
- `position: absolute; right: 0; top: 0; bottom: 0; width: 28px;` — 행 전체 높이.
- `border-left: 1px solid #e2e8f0` — 행 본문과 구분선.
- `svg { width: 18px; height: 18px }` — caret 아이콘 크게.
- 부모(.dashboard / .toolbar / .filter-bar) 에 `position: relative + padding-right: 36px` — 콘텐츠가 버튼 영역에 가려지지 않게.

**`.row-collapsed-strip`**:
- 우측 끝에 ::after 로 작은 v 화살표 (▽) 표시 — 접힘 상태 시각 표시.
- 클릭 영역은 strip 전체 (14px 줄 전체).

**JSX**: 인라인 `marginLeft: auto` 제거 (절대위치라 불필요). ChevronUp icon size 14 → 18.

---

## v0.9.8_5 (2026-06-04) — 3줄 (대시보드 / 툴바1 / 툴바2) 접기 토글 추가 (옵션 B + 정책 ①)

**요청**: 상단 stat-card 대시보드 + 툴바 2줄 각각에 숨기기/보기 버튼 추가. 옵션 B(각 줄 자체 화살표) + 정책 ①(전역 토글).

**수정**:
- Layout.tsx — `.dashboard` 우상단에 `ChevronUp` 접기 버튼. 접힘 시 얇은 14px 스트립(`.row-collapsed-strip`) + ChevronDown. 상태: `localStorage('pmtool.hideDashboard')` 전역.
- TasksPage.tsx — `.toolbar` (1행) / `.filter-bar` (2행) 우측 끝에 `marginLeft: auto` 로 접기 버튼. 상태: `pmtool.tasks.hideToolbar1`, `pmtool.tasks.hideToolbar2` (페이지 한정).
- global.css — `.row-collapse-btn`, `.row-collapsed-strip`, dashboard relative positioning, 라이트/다크 양쪽 스타일.

**동작**:
- ▲ 클릭 → 그 줄 숨김, 그 자리에 얇은 14px 스트립 노출
- 스트립 클릭 → 다시 펼침
- localStorage 영구 저장 — 새로고침/페이지 이동 후에도 유지
- 대시보드는 모든 페이지에서 토글 (전역). 툴바는 작업표에서만.

---

## v0.9.8_4 (2026-06-04) — 작업표 비-100% 줌 흰줄 (gap) 원인 제거: content-visibility: auto 제거

**문제**: 브라우저 줌 90%/110% 에서 작업표 행 사이 2-3행마다 흰 가로선 발생. 스크롤 시 라인이 행에 고정된 채 따라옴.

**원인** (확정 — DevTools 검증): `.task-table tbody tr` 에 적용된 `content-visibility: auto` + `contain-intrinsic-size: 0 26px`. 
- viewport 밖 행: placeholder 26px 가정
- viewport 안 행: 실제 25.99px (subpixel 라운딩)
- 0.01px 차이가 인접 행마다 누적 → 일부 boundary 만 정수 픽셀 정렬 → 1px gap 발생

이전 v0.9.6_93 에서 도입했던 브라우저 합성 skip 최적화. 가상 스크롤(vRange) 도입 후 화면 밖 행이 이미 DOM 에서 제외되므로 content-visibility 의 이점 거의 없음.

**수정** (global.css): `.task-table tbody tr` 의 `content-visibility: auto`, `contain-intrinsic-size: 0 26px` 제거.

**기능 영향**: 가상 스크롤이 이미 가속 담당. 성능 영향 미미. 비-100% 줌에서 행 구분선 일관 표시.

---

## v0.9.8_1 (2026-06-04) — patch 버전 0.9.7 → 0.9.8 (사용자 명시 지정)

build 카운터 리셋 (1부터). 코드/기능 변경 없음 — 버전 표기 전용.

---

## v0.9.7_192 (2026-06-04) — 라이트모드 인라인 버튼 (< > +) 가독성 강화

**요청**: 화이트모드에서 hover 오버레이 버튼이 너무 옅어 잘 안 보임.

**수정** (global.css `.inline-add-btn`, `.inline-level-btn`):
- 배경 transparent → **`#f1f5f9`** (옅은 슬레이트)
- border transparent → **`#94a3b8`** (1px 슬레이트)
- color `#94a3b8` → **`#1e3c72`** (짙은 네이비)
- hover: 흰 텍스트 + 짙은 네이비 배경(`#2a5298`)

→ 평소에도 버튼 형태/아이콘이 명확히 보이고, hover 시 강한 대비.

---

## v0.9.7_191 (2026-06-04) — 인라인 버튼 hover 오버레이 + 빈 placeholder 1개로

**변경**:
1. **인라인 액션 버튼 (`< > +`) hover 오버레이화** (옵션 A):
   - 3개 버튼을 `<span className="name-cell-actions">` 로 감싸 우측 절대위치 (`position: absolute; right: 4px`).
   - 평소 `opacity: 0; pointer-events: none` → 작업명 전체 폭 사용.
   - 행 hover 시 opacity 1 + 우측에 흰색 그라데이션 배경(다크 슬레이트)으로 떠올라 클릭 가능.
   - 작업명 텍스트와 자연스럽게 겹쳐도 그라데이션 페이드로 가독성 유지.
   - `.name-cell` 에 `position: relative` 추가 (절대위치 기준).
2. **빈 placeholder 행 10개 → 1개**: 작업표 1개 + 간트차트 1개 (sync 유지). gantt body 높이 `+ 10` → `+ 1`.

---

## v0.9.7_190 (2026-06-04) — 상위 숨기기 모드 작업명/최상위 폭 비율 2:1 + 좌측정렬

**요청**: 작업명 컬럼을 작업명 2/3, 최상위작업명 1/3 로 분할하고 둘 다 좌측정렬.

**수정**:
- TasksPage.tsx col-name 의 `.name-cell` 에 `hide-parents-mode` 클래스 동적 부여 (fHideParents=true 일 때).
- global.css `.task-table .name-cell.hide-parents-mode`:
  - `.name-input { flex: 2 1 0; text-align: left }` → 2/3 점유
  - `.root-name-suffix { flex: 1 1 0; text-align: left }` → 1/3 점유
- `.root-name-suffix` 자체에도 `text-align: left` 보강.

---

## v0.9.7_189 (2026-06-04) — 상위 숨기기 모드에서 "작업명 / 최상위작업명" 표시

**요청**: 상위 숨기기 활성 시 작업명 컬럼에 자기 이름 + 최상위 프로젝트 이름을 같이 표시. 두 텍스트는 구분 가능하게.

**수정**:
- TasksPage.tsx: `rootNameByTaskId: Map<id, rootName>` 메모이즈 추가 — 원본 tasks 의 parentId 체인을 따라 root 까지 탐색 (순환 방지).
- col-name 렌더에서 `fHideParents` 일 때 작업명 input 옆에 `<span className="root-name-suffix">/ {rootName}</span>` 추가 (자기 자신이 root 면 표시 안 함).
- global.css `.root-name-suffix`: `font-size: 10px`, color `#94a3b8` (라이트) / `#64748b` (다크), `font-weight: 400`, ellipsis 처리 — 작업명(11px, 500, #0f172a)과 시각적으로 명확 구분.

---

## v0.9.7_188 (2026-06-04) — 간트 작업명 라벨 1px 위로

**수정** (global.css `.gantt-bar .gantt-parent-label`): `top -11 → -12` — 라벨을 1px 위로 이동해 브라켓과의 여백 확장.

---

## v0.9.7_187 (2026-06-04) — 간트 top-parent 만 1px 추가로 내림

**수정** (global.css `.gantt-bar.top-parent`): `top 9 → 10` — parent 와 라벨 위치는 그대로, top-parent 만 추가로 내려 라벨과의 여백 확장.

---

## v0.9.7_186 (2026-06-04) — 간트 브라켓을 1px 아래로 (라벨 위치는 _184와 동일, 간격 ~2px)

**요청**: 라벨 위치는 _184 기준 유지하고 브라켓만 아래로 내려 ~2px 여백 확보.

**수정** (global.css):
- `.gantt-bar.top-parent` / `.gantt-bar.parent`: `top 8 → 9` (1px 아래로)
- `.gantt-bar .gantt-parent-label`: `top -14 → -11` — 브라켓 이동분 보정해서 라벨의 시각 위치는 _184와 동일하게 유지 (시각 top = -2 그대로)
- 결과: 라벨 하단 ↔ 브라켓 상단 사이 ~2px 여백

---

## v0.9.7_185 (2026-06-04) — 간트 브라켓과 작업명 라벨 사이 간격 추가

**요청**: 간트 브라켓과 작업명 라벨이 붙어있어 가독성 낮음.

**수정** (global.css `.gantt-bar .gantt-parent-label`): `top: -10px` → `top: -14px` (라벨 하단과 브라켓 상단 사이 ~4px 여백 추가).

---

## v0.9.7_184 (2026-06-04) — autoRefresh 폴링에 사용자 활동 debounce (2초) 추가

**문제**: + 빠른 연속 작업 생성 중에 autoRefresh(10초 폴링) 가 발동하면 in-flight `tasksApi.create` 가 r.items 에 누락되어 화면이 잠시 사라졌다 다시 나타나며 순서 섞임. 사용자간 sync 측면을 깨지 않으면서 race 만 회피해야 함.

**수정** (useAutoRefresh.ts):
- `activityDebounceMs` (기본 2000ms) 파라미터 추가.
- 마우스(mousedown) / 키보드(keydown) / 휠(wheel) 발생 시 `lastActivityAtRef = Date.now()`.
- 폴링 interval 발동 시 `Date.now() - lastActivityAt < activityDebounceMs` 면 skip → 사용자 활동 종료 후 2초 이상 지나야 폴링 재개.
- 측정 평균: 단일 create ~244ms (로컬). 빠른 10개 클릭 누적 ~500ms–2.5s 안전 보호.

**결과**:
- 사용자 작업 중 autoRefresh 가 끼어들어 화면 깜빡임 사라짐.
- 활동 종료 후 ≥2초 정상 폴링 재개 → 다른 사용자 변경사항 sync 는 최대 ~12초 (기본 10초 + 활동 종료 후 2초).
- v0.9.7_183 의 in-flight 카운터 방식보다 훨씬 단순 + 견고. v0.9.7_181 (load race monotonic 카운터) 와 함께 동작.

---

## v0.9.7_182 (2026-06-04) — 빠른 + 생성 시 ID 순서 유지 + 다크모드 parent 브라켓 색 통일

**문제 1**: + 빠른 연속 클릭으로 빈 작업 생성 시 stale state 로 동일 sortOrder 가 산출되어 순서가 흐트러짐.
**문제 2**: 중간 parent 브라켓 색을 leaf 파랑과 통일해달라는 v0.9.7_180 요청이 다크모드 override 로 인해 미적용 — border 는 `#cbd5e1`(회색), progress fill 은 `#38bdf8`(짙은 sky) 로 서로 다름.

**수정**:
1. `TasksPage.tsx` — `lastAssignedSortOrderRef` 추가. 빈 sortOrder 계산 시 ref 보다 작거나 같으면 ref+10 으로 강제 → 단조증가 보장 → 생성 순서대로 ASC 정렬 유지 (race 무관).
2. `global.css` 다크모드 `.gantt-bar.parent` border + `.gantt-bar.parent .gantt-bar-progress` 모두 `#60a5fa` (leaf 파랑) 으로 통일 — 라이트모드(`#60a5fa`)와 일치.

---

## v0.9.7_181 (2026-06-04) — 빠른 연속 생성/삭제 시 깜빡임(나타났다 사라짐) 수정 (load race)

**문제**:
1. "+" 빠른 연속 클릭으로 빈 작업 생성 시 생성된 항목이 사라졌다 다시 나타남.
2. 키보드 스페이스로 여러 작업 빠르게 삭제 시 삭제된 항목이 잠깐 다시 나타났다가 사라짐.

**원인** (TasksPage.tsx `load()`): 각 create/delete 가 `load()` fire-and-forget. 빠른 연속 작업 시 여러 load 가 race — 먼저 시작된 load 의 fetch 가 늦게 시작된 DB 변경 전 시점에 응답하면, 그 stale r.items 가 `setTasks(r.items)` 로 적용되며 잠시 옛 상태로 되돌림. 이후 새 load 응답이 다시 최신 상태로 재반영 → 깜빡임.

**수정**:
- `loadReqIdRef: useRef(0)` 추가 — load 호출마다 `myReqId = ++loadReqIdRef.current` 로 단조증가 카운터 부여.
- 응답 도착 시 `myReqId !== loadReqIdRef.current` 면 stale 로 판단해 `setTasks` 스킵 → 가장 최신 응답만 화면 반영.
- 결과: 어떤 순서로 응답이 오더라도 마지막 요청의 결과만 화면에 적용 → 중간 stale 응답이 화면을 되돌리는 race 제거.

---

## v0.9.7_180 (2026-06-04) — 간트 parent 브라켓 색을 leaf 파랑과 통일 (root 와 구분)

**요청**: 간트 root(top-parent) 와 중간 parent 의 브라켓 색을 구분. root 는 기존(짙은 sky), parent 는 leaf 막대바 파랑과 같은 색.

**수정** (global.css):
- `.gantt-bar.parent` border 색 `#1e3c72`(짙은 네이비) → **`#60a5fa`**(leaf 파랑 톤)
- `.gantt-bar.parent .gantt-bar-progress` 색 `#1e3c72` → **`#60a5fa`**
- `.gantt-bar.top-parent` 는 기존 `#0369a1`(짙은 sky) 유지 → root 와 명확한 색 구분.

---

## v0.9.7_179 (2026-06-04) — ConfirmDialog Enter 시 onOk 이중 발동 버그 수정

**문제**: 작업 삭제 팝업에서 **Enter** 키 누르면 삭제됐다가 잠깐 다시 나타났다가 다시 삭제됨. (확인 버튼 클릭 시는 정상)

**원인** (ConfirmDialog.tsx):
- window keydown 리스너가 Enter 를 잡아 `onOk()` + `onClose()` 호출
- 동시에 `autoFocus` 된 OK 버튼이 브라우저 기본 동작으로 click 이벤트도 발생시켜 `onClick={() => { onOk(); onClose(); }}` 발동
- 결과: `onOk()` 가 **2번 실행** → 삭제 API 가 두 번 호출되며 catch 분기의 `await load()` 가 r.items 를 잠시 반영해 한 번 깜빡임

**수정**:
- window keydown 리스너에서 Enter 처리 제거 (Escape 만 처리).
- autoFocus 된 OK 버튼이 Enter 받으면 브라우저 기본 동작으로 단 1회만 click → onOk + onClose.

**영향**: 모든 확인 다이얼로그(삭제/스냅샷 등)에서 Enter 이중 발동 제거. 클릭 동작은 변화 없음.

---

## v0.9.7_178 (2026-06-04) — 작업 삭제 시 ~2초 멈춤 제거 (optimistic remove)

**문제**: 작업 삭제 시 UI 가 ~2초 멈춤 — `await load()` 가 전체 task slim 재조회를 동기 대기하기 때문.

**수정** (TasksPage.tsx `handleDelete` onOk):
- DB DELETE 호출 전, 로컬 `tasks` state 에서 대상 task + 모든 자식 ID 즉시 제거 (optimistic).
- DB DELETE 호출은 비동기로 실행, 실패 시에만 `await load()` 로 서버 상태 복원.
- 성공 시 `load()` 는 fire-and-forget (parent date 캐스케이드 sync 용, UI 대기 없음).
- 클릭 → 즉시 사라짐 (< 100ms 체감).

**일관성**: 생성(create) 과 동일한 optimistic 패턴. DB 가 단일 진실원, 사용자간 sync 는 autoRefresh 10초 폴링.

---

## v0.9.7_177 (2026-06-04) — 인라인 편집 중인 task 가 load()로 unmount 되어 입력 손실되는 버그 수정

**문제**: 신규 작업 추가 후 작업명 입력 중에 입력 내용이 사라짐(초기화). preset 뷰(진행중 등)에서 새 작업이 backend 필터 응답에 포함되지 않으면 fire-and-forget `load()` 가 `setTasks(r.items)` 로 그 task 를 제거 → row unmount → 입력 input 사라짐 → 사용자가 친 텍스트 손실.

**원인** (TasksPage.tsx): v0.9.7_176 에서 브라우저 보존 로직 제거로 DB-first 정책 적용. 다만 인라인 편집 중인 row 도 같이 unmount 되는 부작용.

**수정**:
- `inlineEditIdRef`, `nameEditRef` ref 추가 — 현재 인라인 편집(또는 작업명 입력 포커스) 중인 task ID 를 추적.
- `load()` 의 `setTasks(r.items)` 함수형 업데이트로 변경 — 편집 중 task ID 가 `r.items` 에 없으면 그 task 만 현재 state 에서 유지해 prepend.
- 보호 범위: 사용자가 실제 편집 중일 때만 한정. blur/Enter (편집 종료) 후 다음 load 부터는 정상 sync.
- 다른 사용자에게는 영향 없음 — 편집 중인 사용자의 화면만 입력 유지.

**효과**: 편집 중 입력 텍스트 보존 + blur 시 patchTask 정상 저장 → DB 저장 보장. preset 뷰에서도 신규 작업명 입력 안정.

---

## v0.9.7_176 (2026-06-04) — 신규작업 브라우저 임시보존 로직 제거 (DB 단일 진실원, 사용자간 sync 보장)

**요청**: 작업 추가 시 DB 가 단일 진실원이 되어야 다수 유저 사용 시 sync 가 어긋나지 않음. v0.9.7_175 의 `recentlyCreatedRef` 는 브라우저에 임시 보관하여 다른 사용자와의 일관성을 깨뜨릴 수 있음.

**수정** (TasksPage.tsx):
- `recentlyCreatedRef: Map<id, Task>` 및 모든 등록/병합 로직 제거.
- `load()` 응답 처리: 단순히 `setTasks(r.items)` — DB 응답이 그대로 최종 상태.
- 신규 작업 추가 흐름: `tasksApi.create()` → DB 저장 → optimistic add (즉시 UI 반응) → `load()` → DB 동기화. 다른 사용자는 10초 폴링(autoRefresh)으로 자동 sync.
- 트레이드오프: preset 뷰(진행중/지연/완료)에서 생성한 작업이 필터에 안 맞으면 load 후 시야에서 사라짐 (정상 — 전체 뷰에서 확인).

**효과**: 모든 사용자가 DB 와 일치하는 상태만 보게 됨. 작업 ID 는 즉시 DB 저장되며, 사용자간 sync 깨짐 없음.

---

## v0.9.7_175 (2026-06-04) — 신규작업 추가 후 몇초 뒤 사라지는 버그 수정

**문제**: 작업표에서 새 작업 추가 후 잠시 보이다가 ~3-5초 뒤 사라짐.

**원인** (TasksPage.tsx `load()`): 신규 작업 추가 직후 fire-and-forget `load()` 가 `tasksApi.listAll({...mainFilter, slim: true})` 호출. `buildFilter` 가 currentView 가 preset 뷰(진행중/지연/완료)이면 `include_descendants: false` 로 설정 → 백엔드 응답이 신규 작업(`status='not-started'`) 등 필터에 안 맞는 task 를 누락 → `setTasks(r.items)` 가 optimistic 추가본을 덮어쓰며 제거.

**수정**:
- `recentlyCreatedRef: Map<id, Task>` 추가. 모달 / 인라인 양쪽 create 흐름에서 생성 직후 ref 에 등록 (30초 후 자동 정리).
- `load()` 응답 처리 시 `r.items` 에 ref 안의 ID 가 누락되면 그 task 들을 앞에 prepend 해 `setTasks(merged)`.
- API 가 반영했음이 확인되면 ref 에서 제거 → 자기-정리 자동 동작.

**기능 영향**: preset 뷰(진행중/지연/완료) 에서도 신규 작업이 즉시 노출되고 사라지지 않음. 기존 동작은 영향 없음 (필터 통과한 task 는 정상 그대로).

---

## v0.9.7_174 (2026-06-04) — 간트차트 placeholder 행 10개 추가 (작업표와 스크롤 sync)

**문제**: v0.9.7_172 의 작업표 placeholder 10행이 간트 쪽에는 없어 두 패널의 총 높이가 어긋남 → 스크롤 동기화 불일치.

**수정** (TasksPage.tsx):
- 간트 body 높이를 `tree.length * ROW_H` → `(tree.length + 10) * ROW_H` 로 확장.
- tree 매핑 후 10개의 `.gantt-row.empty-placeholder-row` 절대위치 `top: (tree.length + i) * ROW_H` 로 배치.
- CSS: 옅은 회색/슬레이트 + dashed 하단 보더, pointer-events 차단 (클릭 무반응 — 추가는 좌측 표 placeholder 에서만).

---

## v0.9.7_173 (2026-06-04) — 작업표 상단 노출 건수를 모든 필터 적용 후 실제 표시 수로

**요청**: 상단 우측의 "X 건" 표시가 모든 필터(scope/preset/날짜/상태/지연/마일스톤/상위숨기기) 적용 후 실제 노출되는 건수로 표시되도록.

**수정** (TasksPage.tsx `filterCount`): `filteredTasks.length` (권한 필터만) → `finalTasks.length` (모든 클라이언트 필터 적용 후). 전체 task 수와 다를 때만 "X / Y 건" 형태로 비교 표시.

---

## v0.9.7_172 (2026-06-04) — 신규작업 스마트 위치/상시 placeholder 10행/간트 leaf 높이 통일

**요청** 3가지 일괄 처리:
1. 신규 작업 추가 위치 = 선택된 작업의 다음 줄. 선택이 부모이면 그 부모의 자식으로(마지막 자식 다음).
2. 작업표 하단에 항상 빈 placeholder 행 10개 유지 → 클릭 시 새 작업 인라인 생성.
3. 간트 leaf 막대 높이를 작업차트 progress bar 높이(8px)에 맞춤.

**수정**:
- TasksPage.tsx `openNewTask`: 선택된 작업 기반 `resolvedParentId` 자동 결정 + `newTaskAnchorRef` (afterId) 보관.
- `handleSubmitTask` 신규 분기: anchor.afterId 가 있으면 sortOrder = midpoint(현재형제, 다음형제). optimistic insert 도 anchor.afterId 다음 위치.
- `useEffect` (v0.9.7_171) 의 자동 스크롤 + flash 그대로 동작.
- 표 tbody 끝에 10개의 `.empty-placeholder-row` 렌더 — 클릭 시 root 마지막 형제 다음에 `addInlineTask`. CSS: dashed top border + 옅은 배경 + hover 강조 + "+ 새 작업 추가" 힌트(첫 행에만).
- global.css `.gantt-bar.leaf`: height 6 → **8px** (top 10 → 9, 행 중앙), 작업차트 `.progress-cell .progress-bar` 8px 와 통일.

---

## v0.9.7_171 (2026-06-04) — 신규 작업 생성 즉시 노출 + 자동 포커스/스크롤 + 플래시 강조

**문제**: 작업표에서 모달로 신규 작업 생성 시 화면에 즉시 반영되지 않아 "추가 안 됨" 으로 인지. 자식 작업 신규 생성 시 부모가 collapsed 면 보이지도 않음.

**원인** (TasksPage.tsx `handleSubmitTask` 신규 분기): `tasksApi.create()` 호출 후 로컬 `tasks` state 에 optimistic insert 가 없음. `setSelectedId(created.id)` 만 하고 실제 row 노출은 fire-and-forget `load()` 완료(수초) 대기.

**수정**:
- 모달 create: 응답 즉시 fullNew 객체 구성해 `setTasks([fullNew, ...cur])` 또는 부모 다음 위치에 삽입 (optimistic add).
- 자식 작업 생성 시 조상 체인 모두 펼침 (`setCollapsed` 에서 ancestors 제거).
- `pendingScrollTaskId` / `flashTaskId` state 추가 — tree 가 새 row 를 포함하면 자동으로 `leftPaneRef.scrollTo` (smooth, 화면 중앙) + `flash-new` className 부여.
- 인라인 + 버튼 (`addInlineTask`) 도 동일 처리 (이미 optimistic add 됐던 흐름에 스크롤/플래시 추가).
- CSS `flash-new-row` keyframe — 1.6초 옅은 파랑 배경 → 투명 (다크: 밝은 파랑 톤).

**결과**: 신규 작업 추가 시 즉시 보이고, 추가된 행으로 자동 스크롤 + 1.6초 플래시 강조 → 위치 인지 즉각.

---

## v0.9.7_170 (2026-06-04) — 간트 프로젝트 라벨 지연 빨강 강조 제거 (사용자 요청)

**요청**: v0.9.7_169 와 반대 — 지연 작업이라도 프로젝트 라벨을 일반(정상진행) 색상으로 표시.

**수정** (global.css):
- 라이트모드 자동 빨강 규칙(`.gantt-row.has-overdue-descendant .gantt-parent-label { color: #dc2626 }`) 제거 → `font-weight: 700` 만 남김(굵게로 시각 강조 유지).
- v0.9.7_169 의 다크모드 빨강 override 제거.
- 결과: 라이트=`#0f172a`, 다크=`#f1f5f9` (기존 일반 색) 유지, 지연 상태 무관.

---

## v0.9.7_169 (2026-06-04) — 다크모드 간트 지연 프로젝트 라벨 빨강 표시

**문제**: 다크모드에서 간트차트 지연(overdue / has-overdue-descendant) 프로젝트의 라벨이 빨강이 아닌 흰색으로 표시.

**원인** (global.css): v0.9.7_100 의 `html[data-theme="dark"] .gantt-bar .gantt-parent-label { color: #f1f5f9 !important }` 가 라이트모드 자동 빨강 규칙(`.gantt-row.overdue .gantt-parent-label { color: #dc2626 }` — !important 없음)을 덮어씀.

**수정**: 다크모드 전용 override 추가 — `.gantt-row.has-overdue-descendant .gantt-bar .gantt-parent-label`, `.gantt-row.overdue .gantt-bar .gantt-parent-label` 에 `color: #f87171 !important` (밝은 빨강, 다크 배경 가독성).

---

## v0.9.7_168 (2026-06-04) — parent/top-parent 브라켓 지연(overdue) 표시 일관화

**버그**: parent/top-parent 브라켓이 overdue 일 때 브라켓 내부 전체가 빨간 gradient 로 채워져 진행률 표시 의미 사라짐.

**원인**: `.gantt-bar.overdue { background: red !important }` 가 source 순서상 `.gantt-bar.parent { background: transparent !important }` 보다 뒤에 정의되어 동등 !important 경합에서 승리 → 브라켓 배경이 통째 빨강.

**수정** (global.css):
- `.gantt-bar.parent.overdue`, `.top-parent.overdue`: `background: transparent !important` + `box-shadow: none` + `border-color: #dc2626` (밝은톤 다크: `#f87171`).
- `.gantt-bar.parent.overdue .gantt-bar-progress`, `.top-parent.overdue .gantt-bar-progress`: `background: #dc2626` (다크: `#f87171`).
- 결과: 브라켓 frame + 내부 진행 fill 만 빨강, 진행률(%) 시각화 유지.

---

## v0.9.7_167 (2026-06-04) — 간트 top-parent 도 parent 와 같은 브라켓 형태 + border 2px 통일

**요청**:
- parent 브라켓 border 2px (3 → 2)
- top-parent 도 parent 와 같은 브라켓 형태로

**수정** (global.css):
- `.gantt-bar.top-parent`: 채워진 sky 바 → **브라켓 ┌──┐ + 내부 진행 fill** (height 11px, border 2px solid `#0369a1`, 배경 투명)
- `.gantt-bar.top-parent .gantt-bar-progress`: 절대 위치 내부 채움, 색 `#0369a1` (라이트) / `#38bdf8` (다크), 완료 시 녹색
- `.gantt-bar.parent`: border 3 → 2px (parent 와 통일)
- 다크모드 top-parent: outline 제거, border-color `#cbd5e1`

**시각**: top-parent / parent 모두 동일 브라켓 패턴, height 만 차이(11px vs 9px) → 위계는 유지하면서 일관된 스타일.

---

## v0.9.7_166 (2026-06-04) — 간트 parent 브라켓 크기 키움

**수정** (global.css `.gantt-bar.parent`):
- height 5 → **9px**, top 10 → 8px
- border 2 → **3px**
- 진행 fill 위치(내부 채움)는 그대로 유지.

---

## v0.9.7_165 (2026-06-04) — 간트 parent 브라켓 굵기 축소 + 진행 fill 위치 변경 (내부 채움)

**요청**: 완료된 작업의 parent 브라켓에 녹색 채움이 있는데, 진행중인 작업도 같은 위치(브라켓 내부)에 파란 fill 로 진행률 표시. 추가로 브라켓 굵기 축소.

**수정** (global.css):
- `.gantt-bar.parent`: height 7 → **5px**, top 8 → 10px, border 3 → **2px**.
- `.gantt-bar.parent .gantt-bar-progress`: `bottom: -3px (브라켓 하단 외부)` → `top: 0; height: 100% (브라켓 내부 채움)`. width = progress%.
- `.gantt-bar.parent.completed` → border + progress fill 색을 녹색(`#16a34a` 라이트 / `#22c55e` 다크) 으로 override.
- 진행률 라이트=`#1e3c72`, 다크=`#38bdf8`, 완료=녹색.

---

## v0.9.7_164 (2026-06-04) — 간트 바 outline 밝은 회색 + 중간 parent 브라켓 진행률 표시

**요청**:
- top-parent / leaf outline 색을 밝은 회색으로
- 중간 parent 브라켓에도 진행률 표시

**수정** (global.css):
- 다크모드 `.gantt-bar`, `.leaf`, `.top-parent` outline → `#cbd5e1` (밝은 회색, 중성 톤)
- `.gantt-bar.parent .gantt-bar-progress`: display 복구 + `position: absolute; bottom: -3px; height: 2px` → 브라켓 하단 바로 아래에 진행률 막대 (width = progress%, 라이트 `#1e3c72` / 다크 `#38bdf8`)
- 브라켓 자체는 그대로 유지 (┌──┐), 그 하단에 진행 막대가 추가로 노출됨.

---

## v0.9.7_163 (2026-06-04) — 간트 top-parent 높이 13→11px

**수정** (global.css):
- `.gantt-bar.top-parent`: height 13 → 11px, top 7 → 8px (행 중앙 정렬).

---

## v0.9.7_162 (2026-06-04) — 다크모드 간트 바 outline 밝게 (선명도 강화)

**요청**: top-parent 와 leaf 차트바 테두리가 어두워 가독성 낮음.

**수정** (global.css 다크모드 override):
- `.gantt-bar`, `.gantt-bar.leaf`: outline 색 `#334155` → **`#60a5fa`** (밝은 파랑)
- `.gantt-bar.top-parent`: outline 색 `#475569` → **`#38bdf8`** (밝은 sky)
- 어두운 슬레이트 배경 + 밝은 파랑 outline 으로 바 경계 선명.

---

## v0.9.7_161 (2026-06-04) — 간트 바 위계 재정의 (top=13, parent=브라켓, leaf=6)

**요청**:
- top-parent: 13px (v0.9.7_160 의 16 → 13 으로 줄임)
- 중간 parent: 브라켓 형태 (┌──┐) — MS Project 스타일 요약 마커
- leaf: 6px (가늘게)

**수정** (global.css):
- `.gantt-bar.top-parent`: height 13px, top 7px (행 중앙)
- `.gantt-bar.leaf`: height 6px, top 10px
- `.gantt-bar.parent`: 배경 투명, height 7px, top 8px, `border-top/left/right: 3px solid #1e3c72`, border-bottom 없음 → 위 + 양 끝 짧은 수직선 = 브라켓. progress fill / handle 숨김.
- 다크모드 parent: border color `#94a3b8` (밝은 슬레이트, 어두운 배경에서 가시).

---

## v0.9.7_160 (2026-06-04) — 간트 최상위 작업 바 굵기 강화 (정통 간트 위계)

**문제**: 최상위(top-parent) 작업 바가 리프(leaf) 작업 바보다 가늘어 (10px < 13px), 시각 위계 역전으로 어색.

**수정** (global.css):
- `.gantt-bar.top-parent`: height 10 → **16px**, top 8 → 5px (행 중앙 정렬), border-radius 2 → 3px.
- 결과 굵기 순서: **top-parent(16) > 리프(13) > parent(6)** — 정통 간트 위계 회복.

---

## v0.9.7_159 (2026-06-04) — 다크모드 간트 바 빈 슬롯 톤 (사용자 요청)

**요청**: v0.9.7_158 의 짙은 파랑 바 톤을 v0.9.7_157 의 "어두운 슬레이트 `#1e293b` + 1px outline" 으로 변경.

**수정** (global.css 다크모드 override):
- `.gantt-bar` / `.leaf` / `.top-parent` 배경 → `#1e293b` + 1px outline `#334155`/`#475569`
- 진행 영역 → 밝은 파랑 (`#60a5fa→#3b82f6`, top-parent: `#38bdf8→#0ea5e9`)
- 빈 슬롯에 진행 게이지가 채워지는 시각 패턴 → 진행률 인지 용이.

---

## v0.9.7_158 (2026-06-04) — 다크모드 간트 바 색감 유지 (빈 슬롯 느낌 제거)

**v0.9.7_157 후속**: 바 배경을 `#1e293b` (slate-800) + outline 으로 두니 "빈 슬롯" 처럼 보임.

**수정** (global.css 다크모드 override):
- 바 배경을 중간 톤 짙은 파랑 gradient (`#1e40af → #1e3a8a`) — 채워진 파란 바 느낌 유지.
- 진행 영역은 밝은 파랑 (`#93c5fd → #60a5fa`) — 두 톤 모두 색감 있고 대비 명확.
- top-parent: 바 `#075985 → #0c4a6e`, 진행 `#7dd3fc → #38bdf8`.
- outline 모두 제거.

---

## v0.9.7_157 (2026-06-04) — 다크모드 간트 바 진행/미진행 대비 강화 (가독성)

**문제**: 다크모드 간트차트에서 작업 바의 미진행(빈) 영역과 진행(채워진) 영역이 모두 푸른 계열 + 어두운 오버레이라 배경과 섞여 거의 구분 안 됨.

**원인**: 라이트모드 기준으로 설계된 색상 — 연한 파랑 바 + 어두운 오버레이(진행 부분). 흰 배경에서는 둘 다 잘 보이지만 어두운 배경에서는 오버레이가 배경에 묻혀 차이가 미약.

**수정** (global.css 다크모드 override):
- `.gantt-bar` 배경을 어둡고 채도 낮은 슬레이트(`#1e293b`) + 1px outline → "빈 슬롯" 느낌.
- `.gantt-bar-progress` 를 밝고 채도 높은 파랑(`#60a5fa→#3b82f6`) gradient 로 변경 → 진행 부분이 도드라짐.
- top-parent / leaf / parent 각각 동일 패턴 적용.
- completed 바: 다크모드에서도 명확한 녹색(`#16a34a→#15803d`).
- overdue: 기존 빨강 유지, progress overlay 만 살짝 밝게.

**기능 변경 없음** — 색상 대비만 강화.

---

## v0.9.7_156 (2026-06-04) — 작업차트 개인 scope picker UI ↔ 필터 동작 일치 (옵션 A)

**문제**: 작업차트 chartScope='개인' 에서 picker UI 가 "유진이" 한 명만 표시하는데, 실제 표시되는 작업에는 무관한 다른 직원(특히 로그인 본인) 의 작업이 함께 노출.

**원인**: `chartScopeWorkerIds` state 는 이전 'group' scope 의 cascade 로 추가된 worker ID 들이 잔류 가능. picker 의 옵션 영역(`chartScopeWorkerOptions`) 에 없는 ID 는 picker UI 가 표시/해제 불가 → 사용자가 인지 못 한 채 필터에 적용. `scopedTasks` 가 그 잔류 ID 까지 매칭에 사용해 무관 작업이 노출됨.

**수정** (TasksPage.tsx `scopedTasks` personal 분기):
- `targetWorkerIds = chartScopeWorkerIds ∩ chartScopeWorkerOptions IDs` 교집합으로 좁힘.
- picker 가 "보여주는" 사람들에만 매칭 적용 → UI 와 동작 일치.
- 다른 scope (group/team) 동작 변경 없음.

---

## v0.9.7_155 (2026-06-04) — 상태 pill 글자 크기 통일 (최상위/하위 동일)

**문제**: 작업차트 상태 컬럼에서 최상위(편집불가, `<span>`)와 하위(편집가능, `<select>`) 행의 글자 크기 차이.

**원인**: `.task-table input, .task-table select { font-size: 11px }` 의 specificity (0,0,2,1) 가 `.status-pill-select { font-size: 10px }` (0,0,1,0) 보다 높음 → leaf 행의 `<select>` 가 11px 로 렌더, root 행의 `<span>` 은 10px.

**수정** (global.css): `.task-table .status-pill-select`, `.combined-table .status-pill-select` 에 `font-size: 10px !important` 추가 (height/padding 도 명시) — 모든 상태 pill 의 글자 크기를 작은(최상위) 10px 로 통일.

---

## v0.9.7_154 (2026-06-04) — 상태 pill 크기 축소 (width 60px 기준)

**요청**: v0.9.7_153 의 70×18 이 살짝 커보임. width 60px 기준으로 줄여달라.

**수정** (global.css `.status-pill` / `.status-pill-wrap`):
| 속성 | _153 | _154 |
|---|---|---|
| width | 70px | **60px** |
| height | 18px | **16px** |
| padding | 0 8px | **0 6px** |
| font-size | 11px | **10px** |
| line-height | 14px | **12px** |
| gap (dot↔label) | 5px | **4px** |

모든 상태/상하위 동일 크기 통일 정책은 그대로 유지.

---

## v0.9.7_153 (2026-06-04) — 상태 pill 크기 완전 통일 (모든 상태/상하위 동일)

**요청**: 작업표 상태 컬럼의 pill 크기가 상태(완료/진행중/시작전/보류)·글자수·상하위(root/leaf)·편집가능여부에 따라 미묘하게 달라 시각적으로 어수선. "진행중" 의 크기에 맞춰 모두 통일.

**수정** (global.css):
- `.status-pill` / `.status-pill-wrap` (편집용): `width: 70px; height: 18px; padding: 0 8px; font-size: 11px; line-height: 14px` 고정.
- `justify-content: center` 로 dot+label 중앙 정렬 — 짧은 라벨(완료)도 좌측 정렬되지 않고 중앙에 배치.
- 기존 `min-width: 60px` (가변) → 고정 `width: 70px` 으로 모든 인스턴스 동일 폭.
- `font-size` 10px → 11px 살짝 키워 가독성 향상.

---

## v0.9.7_152 (2026-06-04) — 부모 작업 effectiveStatus 산출을 자식 status 기반으로 변경 + 표 셀 진행률은 DB raw 값 사용 (정책 B + C)

**버그**: 부산 사하구(#240) — 자식 22개 중 1개가 94% 진행중이어도 가중평균이 99.77% 로 계산되고 `Math.round` 로 100% 가 되어 부모가 "완료" 로 표시. 모달에서는 raw 값(96%) + 'in-progress' 로 정상 표시 → 표/모달 불일치, 사용자 혼동.

**원인** (TasksPage.tsx):
- `computedProgress` 가중 평균 후 `Math.round` 결과를 표 셀에 사용 → 99.x → 100 로 라운드.
- `effectiveStatus` 가 `prog >= 100 → 'completed'` 로 판정 → 자식 미완료여도 부모 완료.
- 한편 모달은 raw `task.progress` 사용 → 96% 그대로.

**수정** (정책 B + C, 사용자 선택):
- **정책 C** — 표/간트 셀의 `prog` 는 `task.progress` (DB 값) 그대로 사용 → 모달과 동일 표시.
- **정책 B** — 새 `effectiveStatusMap` (재귀 + 메모) 도입: 모든 비-구분선 자식의 status === 'completed' 일 때만 부모 'completed'. 자식 하나라도 미완료면 'in-progress'.
- `rowMeta` / 루트 캐시 / 진행중 뷰 필터 / overdue 계산 모두 `effectiveStatusMap` 기반으로 통일.
- `computedProgress` 자체는 유지(다른 dep 안전 위해) 하지만 더 이상 표시에 영향 없음.

**기능 영향**:
- 자식 미완료가 1개라도 있으면 부모는 진행중 유지 (반올림으로 100% 되지 않음).
- 표/모달 진행률 값 일치 (둘 다 DB 값).
- R5 #1/#2 (병렬 patch 금지) 와 무관 — 순수 표시 레이어 변경.

---

## v0.9.7_151 (2026-06-02) — 자료 뷰어 raw HTML 렌더 + 편집기 이미지 블록 배치 (v0.9.7_150 후속 버그 수정)

**버그**:
1. v0.9.7_150 이 turndown 에 추가한 `<img style="width:..">` 가 ReactMarkdown 뷰어에서 escape 되어 **raw HTML 텍스트로 표시**됨 (이미지가 안 보임).
2. 편집기에 여러 장 첨부 시 이미지가 인라인으로 옆에 붙어 작은 thumbnail 처럼 보임.

**수정**:
- `ArticlesPage.tsx`: `rehype-raw` 플러그인 추가 → ReactMarkdown 의 `rehypePlugins` 에 등록 (`[rehypeRaw, rehypeHighlight]`). 이제 raw `<img style="..">` 가 정상 렌더.
- `package.json`: `rehype-raw` ^7.0.0 의존성 추가.
- `global.css` `.rte-content .ProseMirror img`: `display: inline-block` → `display: block; margin: 8px 0` 으로 변경. 여러 장 첨부 시 자동으로 줄바꿈, 컨테이너 폭 내에서 충분히 크게 표시.

**기능 영향**: v0.9.7_150 의 이미지 크기조절 기능이 뷰어에서도 정상 표시. 다중 이미지 가독성 개선.

---

## v0.9.7_150 (2026-06-02) — 자료 본문 이미지 크기조절 + 뷰어 가로 스크롤 방지

**버그/요청**: 자료 등록 페이지에 이미지를 삽입하면 원본 크기로 렌더되어 본문 컨테이너 폭을 초과 → 가로 스크롤 발생. 또한 사용자가 이미지 크기를 조절할 수단 없음.

**수정**:
- global.css `.kb-md-view img` 추가: `max-width: 100%; height: auto; display: block` — 자료 본문 뷰어에서 컨테이너 폭 초과 차단 (가로 스크롤 해소).
- global.css `.rte-content .ProseMirror img`: 선택 시 outline 강조 (편집 UX).
- RichEditor.tsx `ResizableImage` 확장 추가: Image 노드에 `width` 속성 보존 (`%` 또는 `px` 지원).
- ImageBubble 컴포넌트 추가: 이미지 선택 시 상단에 **25% / 50% / 75% / 100% / 원본 / 삭제** 버튼 띄움.
- turndown `imageWithSize` 룰 추가: width 가 지정된 이미지는 raw HTML `<img style="width:..">` 로 보존 (markdown `![]()` 변환 시 손실 방지).

**기능 영향**: 편집기에서 이미지 클릭 → 상단 버블에서 크기 선택 → 저장. 뷰어에서도 동일 크기로 표시. 기존 자료는 자동으로 뷰어 폭 안에 맞춰짐(원본 큰 이미지도 100% 캡).

---

## v0.9.7_149 (2026-06-02) — 변경이력 이전/변경 값 컬럼 50% 확대

**요청**: 변경이력 페이지에서 이전 값 / 변경 값 컬럼이 좁아 내용 잘림이 심함 → 50% 확대.

**수정**:
- HistoryPage.tsx: `<th>` `minWidth` 120 → **180** (이전 값, 변경 값)
- global.css `.history-old` / `.history-new`: `max-width` 160px → **240px** (50% 확대, 줄임표 처리는 유지)

---

## v0.9.7_148 (2026-06-02) — 변경이력 old_value/new_value 컬럼 TEXT 로 확장 (긴 desc 수정 시 트랜잭션 롤백 버그 수정)

**버그**: 작업 수정 모달의 설명(desc) 을 500자 이상으로 변경하면 변경이력 저장 시 'Data too long for column' 오류 → 작업 update 트랜잭션 전체 롤백 → 수정 내용 미반영. UI 는 1,500자까지 입력 허용해 모순.

**원인** (TaskChangeLog.java): `old_value` / `new_value` 가 `VARCHAR(500)`. 설명 변경 시 1,500자까지 들어올 수 있음에도 컬럼이 짧음.

**수정**:
- TaskChangeLog.java: `@Column(columnDefinition = "TEXT")` 로 확장 (~65,535 bytes).
- TaskService.logChange: 방어적 상한 `CHANGE_LOG_VALUE_MAX = 8000` 추가 — 비정상 거대값이 와도 절단 후 저장, 본 update 트랜잭션 보호.
- 스키마 마이그레이션:
  - `V9__change_log_text.sql` (Flyway, 신규 설치용)
  - `migrations/ensure_schema.sql` (운영 배포용 idempotent ALTER)

**DB 영향**: `task_change_log` 테이블 — `old_value`, `new_value` 컬럼 타입 VARCHAR(500) → TEXT (기존 데이터 보존, MariaDB MODIFY 는 데이터 보존 동작).

---

## v0.9.7_147 (2026-06-02) — chartScope 필터 시 root-level 구분선 항상 표시 (정책 B)

**버그**: chartScope 가 'all' 이 아닐 때(예: 'group') 구분선(divider) 작업항목이 화면에서 사라짐.

**원인** (TasksPage.tsx `scopedTasks` 메모): scope 매칭 루프에서 `if (t.milestone || t.isDivider) continue;` 로 구분선이 통째 제외 → matched/keep 어디에도 들어가지 않음. root-level 구분선은 다른 작업의 ancestor 도 아니므로 keep 에 추가될 경로 없음 → 필터링되어 사라짐.

**수정** (정책 B 사용자 선택):
- root-level 구분선(`parentId === null` AND `isDivider`)은 scope 와 무관하게 항상 `keep` 에 추가 → 시각적 섹션 구분 역할 보존.
- `matched.size === 0` 일 때도 구분선만이라도 보이도록 early-return 위치 조정.

---

## v0.9.7_146 (2026-06-02) — 변경이력 페이지번호 선택 표시 강조

**문제**: 변경이력 페이지 하단의 페이지번호 페이지네이션에서 선택된 페이지(`.active`)와 비선택 페이지가 시각적으로 거의 구분되지 않음. 특히 다크모드의 generic 버튼 규칙(`html[data-theme="dark"] button:not(...)`)이 specificity 로 `.active` 의 파란색을 덮어쓰던 문제.

**수정** (global.css):
- 선택된 페이지번호: `background: #2563eb` + `box-shadow` 외곽선 + `transform: scale(1.08)` + `font-weight: 700` 로 명확히 부각, `!important` + `html` selector 로 specificity 충돌 해소.
- 다크모드 비활성 페이지번호: `background:#1e293b`, `color:#cbd5e1` 명시 → active 와 충분한 대비.
- hover 트랜지션 부드럽게.

---

## v0.9.7_145 (2026-06-02) — chartScope 부수효과 mount-시 fire 차단 (재진입 시 펼침 버그 수정)

**버그**: chartScope 가 'all' 이 아닐 때(예: 'group'), 사용자가 작업표 → 다른 페이지 → 작업표로 복귀하면 모든 작업이 펼쳐짐. v0.9.7_143 의 collapsed 캐시 복원이 이 effect 에 의해 즉시 비워짐.

**원인** (TasksPage.tsx:1515-1529):
- chartScope 가 바뀔 때 collapsed 를 비워서 매칭 작업을 보여주는 effect 가 mount 시점에도 fire.
- mount 시 chartScope!=='all' AND prev.size>0(캐시 복원본) → `expanded.clear()` 실행.

**수정**:
- `chartScopeFirstRunRef` 추가 — 최초 mount call 은 skip, 이후 chartScope 값이 실제 변경될 때만 펼침.
- 정상 mount/remount 시 collapsed 보존, 사용자가 scope 변경 시는 기존 UX 그대로.

---

## v0.9.7_144 (2026-06-01) — index.html no-cache 헤더 추가 (브라우저 캐시로 옛 bundle 참조 방지)

**문제**: 운영 배포 후에도 브라우저가 옛 `index.html` (이전 bundle hash 참조) 을 캐시 → 사용자가 신기능 미반영 호소 (예: v0.9.7_142/_143 의 "모두 접기"). hashed bundle 파일은 immutable 캐시되지만 index.html 자체는 Cache-Control 미설정 → heuristic 캐시.

**수정** (WebConfig.java):
- `/index.html` 에 `CacheControl.noCache().mustRevalidate()` 적용 → 매 요청마다 서버에 최신 여부 확인 → 새 bundle hash 즉시 반영.
- `/assets/**` 의 1년 immutable 캐시 정책은 유지 (hash 다르면 별도 파일).

---

## v0.9.7_143 (2026-06-01) — 로그인 시에만 모두 접기, 페이지 이동 시 상태 유지

**요청**: 로그인 후 다른 페이지로 이동했다가 작업표로 돌아오면 펼침/접힘 상태가 유지되어야 함. "모두 접기" 는 로그인(또는 새로고침/자동로그인) 시점에만 적용.

**수정**:
- TasksPage.tsx: 모듈 레벨 `sessionCollapsedCache` 추가 — TasksPage unmount/remount 를 가로질러 유지. JS 모듈 재로드(새로고침/auto-login) 시 null 로 초기화되어 첫 tasks 로드에서 모두 접기 자동 적용.
- `collapsed` state 변경 시마다 모듈 캐시 갱신 → 다른 페이지 이동 후 복귀해도 동일 상태.
- auth.ts: `logout()` 에서 `setSessionCollapsedCache(null)` 호출 → 다음 로그인 시 모두 접기 다시 적용.

**동작**:
- 로그인 (또는 새로고침으로 인한 auto-login) → 모두 접기
- 다른 페이지 이동 후 작업표 복귀 → 직전 상태 그대로
- 로그아웃 후 재로그인 → 모두 접기

---

## v0.9.7_142 (2026-06-01) — 차트 페이지 진입 시 기본 모두 접기

**요청**: 차트(작업표) 페이지 새로 진입 시 모두 펼침으로 보이는데, 모두 접기 상태로 보이도록 변경.

**수정** (TasksPage.tsx):
- `collapsed` 초기 state: localStorage 읽기 제거 → 빈 Set 시작.
- tasks 첫 로드 시점에 모든 부모 id 를 `collapsed` 에 적용 (`initialCollapseAppliedRef` 로 1회 실행 보장).
- 사용자가 세션 내에서 펼친 항목은 그 세션 동안 유지되지만, 페이지 재진입(remount) 시 다시 모두 접힘.
- localStorage 저장 effect 제거 — 더 이상 펼침 상태를 영속 저장하지 않음.

---

## v0.9.7_141 (2026-06-01) — 회색 가독성 보강 (라이트/다크 한 단계 진하게)

**요청**: 회색 선택 시 작업명 글자가 거의 안 보임 (다크 모드 간트 박스에서 특히).

**수정** (global.css):
- `.tn-gray` 라이트: `#d1d5db` (gray-300) → `#6b7280` (gray-500) — 흰 배경에 충분히 보임
- `.tn-gray` 다크: `#4b5563` (gray-600) → `#9ca3af` (gray-400) — 어두운 배경에 충분히 보임
- `.name-input` / `.tm-input` / `.gantt-parent-label` 모두 동일 적용

**기능 영향**: "회색 = 무력화 의미" 유지하되 가독성 확보.

---

## v0.9.7_140 (2026-06-01) — 간트 최상위 작업 라벨 색을 작업리스트와 동기화

**요청**: 작업리스트에서 최상위(root) 작업명에 글자색을 수동 지정하면, 간트 차트의 최상위 작업 박스 위 레이블(`.gantt-parent-label`)도 동일 색상으로 표시.

**수정** (TasksPage.tsx + global.css):
- `<span className="gantt-parent-label">` 에 `tn-{color}` 클래스 동적 부여 (manual nameColor 가 yellow/blue/gray/red 일 때).
- global.css 에 `.gantt-parent-label.tn-*` 규칙 추가 — `.name-input.tn-*` 와 동일 색상 (테마별 분기: yellow/gray 는 라이트/다크 다른 색).
- overdue / has-overdue-descendant 자동 빨강 규칙(`.gantt-row.overdue .gantt-parent-label`) 보다 specificity 높은 override 규칙 동반 — 사용자 명시 색이 자동 빨강을 덮어씀.

**기능 영향**: 작업리스트 ↔ 간트 색 일관성 확보. 흰색(=기본)은 간트에서도 기본 테마색 유지.

---

## v0.9.7_139 (2026-06-01) — 흰색 칩 명시 저장 — 완료 작업에서도 기본색 유지

**버그**: 완료된 작업의 작업명을 모달에서 "흰색(=기본/검정)" 칩으로 변경해도 작업 리스트가 그대로(회색 = `tn-auto-completed`) 보이는 문제.

**원인**: 흰색 칩 클릭 시 `nameColor = null` 로 저장됨 → 작업이 `completed` 상태면 className 로직이 `tn-auto-completed` (회색) 자동 적용 → 사용자 명시 선택을 덮어씀.

**수정** (TaskModal.tsx):
- 흰색 칩 클릭 시 `setNameColor('white')` (이전: `null`).
- 'white' 값은 truthy 이므로 className 분기에서 `!manual && completed/overdue` auto 규칙을 건너뛰고 기본 `name-input` (테마 기본색) 유지.
- 흰색 = "기본 테마색을 명시적으로 사용한다" 의미로 일관.

**기능 영향**: 흰색 칩으로 명시 선택한 완료/지연 작업은 회색/빨강 자동 전환 안 됨 (사용자 의도 우선).

---

## v0.9.7_138 (2026-06-01) — 회색 테마별 분리 (라이트 옅은회색 / 다크 짙은회색)

**요청**: 회색을 "무력화/완료/배경에 묻힘" 의미로 — 라이트 모드는 흰색에 가까운 옅은 회색, 다크 모드는 검정에 가까운 짙은 회색.

**수정** (global.css):
- `.tn-gray`: 라이트 `#d1d5db` (gray-300, 옅은 회색 — 흰 배경에 묻힘) / 다크 `#4b5563` (gray-600, 짙은 회색 — 어두운 배경에 묻힘)
- `.tm-input.tn-gray` 동일 적용
- 노랑과 동일한 "테마별 분리" 패턴

**기능 변경 없음** — 색상 값만 변경.

---

## v0.9.7_137 (2026-06-01) — 글자색 className 기반 + 노랑 테마별 분리

**요청**: 라이트 모드에서 노랑색이 가독성 떨어짐 → 라이트=진한 호박색, 다크=밝은 노랑.

**구현**:
- 작업표/모달 input 의 글자색 적용 방식을 **inline style → className(`tn-{color}`)** 로 변경
- CSS 가 테마별 분기 처리:
  - **yellow**: 라이트 `#b45309` (진한 amber-700) / 다크 `#fde047` (밝은 yellow-300)
  - blue/gray/red: 라이트·다크 동일 (각 `#3b82f6/#6b7280/#f87171`)
- 자동 색 (사용자 지정 없을 때): tn-auto-overdue, tn-auto-completed 도 클래스화
- inline `--tn-color` 변수 + `[style*="..."]` 셀렉터 패턴 제거 (불필요)

**기능 변경 없음** — 색 적용 메커니즘만 변경. 모드 전환 시 자동으로 적절한 노랑 표시.

---

## v0.9.7_136 (2026-06-01) — 'white' = 테마 기본색 (라이트=검정, 다크=흰색) 자동 전환

**요청**:
- 라이트 모드 → "white" 옵션이 검정(기본)으로 보이고
- 다크 모드 → 흰색으로 보이도록
- 저장된 색은 모드 전환 시 자동으로 반대색으로 표시

**구현**:
- "white" 는 inline color 를 **설정하지 않음** → CSS 기본색 상속 → 모드별 자동 전환
- `TaskModal` 미리보기 input: `nameColor === 'white' || null` 이면 inline style 미적용
- `TasksPage` name-input style: `nameColor === 'white'` 이면 `undefined` 반환
- white chip: `default-chip` 클래스로 테마별 dot 색 — 라이트 `#1e293b` / 다크 `#f1f5f9`
- chip 툴팁: "기본 (테마 색)"

**기능 변경**: 사용자에게 'white' 가 "기본색" 으로 동작. 기존 nameColor='white' 저장값도 자연스럽게 테마 기본 색으로 표시.

---

## v0.9.7_135 (2026-06-01) — 글자색 색조 조정 (채도)

**요청**: yellow/blue 채도↑, gray 채도↓

**수정** (TaskModal `NAME_COLOR_HEX` + TasksPage map):
- yellow: `#facc15` → **`#fde047`** (yellow-300, 더 밝고 채도 높음)
- blue:   `#60a5fa` → **`#3b82f6`** (blue-500, 더 진하고 채도 높음)
- gray:   `#94a3b8` → **`#6b7280`** (gray-500, 회색에 더 가까움 — 채도↓)
- white/red 유지

---

## v0.9.7_134 (2026-06-01) — 글자색 CSS specificity 마지막 한 수 — 진짜 원인 해결

**진짜 원인**: global.css 라인 5826-5837 의 다크 모드 규칙
```
html[data-theme="dark"] .task-table .name-input, ... { color: #e2e8f0 !important; }
```
의 specificity (`html` 요소 + 1 attr + 2 class = 0,0,3,1) 이 v0.9.7_133 의 `--tn-color` 규칙 (0,0,3,0) 보다 높아서 둘 다 !important 일 때 더 specific 한 다크 mode 규칙이 이김.

**수정** (global.css):
- v0.9.7_133 규칙에 `html` 접두사 추가 — specificity 0,0,3,0 → 0,0,3,1 (동등 +1 element)
- 다크 모드 variant 도 명시적으로 추가 (`html[data-theme="dark"] .task-table .name-input[style*="--tn-color"]`) → 0,0,4,1 → 다크 모드에서 확실히 우선

**기능 변경 없음** — CSS specificity 정합화.

---

## v0.9.7_133 (2026-06-01) — 글자색 inline !important 강제 적용 (CSS var 패턴)

**증상**: v0.9.7_132 이후에도 보안강화프로젝트 (#81) 의 빨간색 지정이 작업 리스트에 반영 안 됨. (API/DB 는 'red' 저장됨 확인)

**원인 분석**:
- 서버는 정상 `nameColor: "red"` 반환
- IndexedDB cache 도 신규 스키마 적용됨 (v3)
- 그러나 React inline `style.color` 가 어떤 CSS 규칙에 의해 덮어지고 있음 (특히 selected/parent-row 의 다크 모드 td 색 inheritance 또는 다른 input 규칙)
- React 는 `style` prop 에 `!important` 부여 불가

**수정** (CSS variable + !important 패턴):
- `TasksPage.tsx`: input style 에 `--tn-color: <hex>` CSS 변수도 함께 설정
- `global.css`: `.name-input[style*="--tn-color"] { color: var(--tn-color) !important }` 규칙 추가
- 변수가 존재할 때만 `!important` 적용되므로 기본 row 에는 영향 없음
- 어떤 CSS override 도 이길 수 있음 (속성 셀렉터 + !important)

**기능 변경 없음** — UI 강제 적용 보강만.

---

## v0.9.7_132 (2026-06-01) — 진짜 원인 (IndexedDB 캐시) 해결

**증상**: v0.9.7_131 이후에도 작업명 색이 작업 리스트에 반영되지 않음.

**진짜 원인**: 브라우저 **IndexedDB 캐시** (`pmtool_cache_v1`) 가 **v0.9.7_127 이전 스키마**의 task items 를 보관 중. 캐시된 items 에는 `nameColor` 필드가 아예 없음. server version 이 캐시 시점과 같으면 `withTasksSWR` 이 fetch skip → 영원히 stale 데이터 사용.

**수정** (`tasksCache.ts`):
- `DB_VERSION 2 → 3` 으로 bump
- `onupgradeneeded` 에서 기존 stores 를 delete 후 재생성 → 첫 진입 시 이전 캐시 자동 폐기, fresh fetch 강제
- `withTasksSWR` 의 id-only `same` 최적화 제거 (v0.9.7_131 의 `load()` 와 동일 정책)

**기능 변경 없음** — 캐시 invalidation 만. 사용자는 다음 페이지 진입 시 fresh data 자동 로드.

---

## v0.9.7_131 (2026-06-01) — 작업표 색 변경 미반영 + 저장 지연 수정

**증상 2가지**:
1. 모달에서 글자색 변경 후 저장해도 **작업 리스트에 새 색이 반영 안 됨**
2. 모달 저장 클릭 시 **수 초 지연** 후 닫힘

**원인**:
1. `load()` 의 `sameAsCached` 가 첫/마지막 item 의 **id 만 비교** → 중간 row 의 nameColor 같은 비-id 필드 변경을 감지 못해 `setTasks` 건너뜀
2. `handleSubmitTask` 가 `await load()` 로 전체 목록 재조회(slim 13k rows) 완료까지 대기 → 모달 닫힘 지연

**수정** (`TasksPage.tsx`):
1. `load()`: `sameAsCached` 최적화 제거 → fetch 후 무조건 `setTasks` (서버 version 이 변했다는 것 자체가 변경 있다는 신호)
2. `handleSubmitTask`:
   - 저장 직후 **optimistic local update** — `setTasks((cur) => cur.map(t => t.id===id ? {...t, ...data} : t))` 로 즉시 UI 반영
   - `await load()` → `load().catch(()=>{})` 로 fire-and-forget — 모달 즉시 닫힘, 백엔드 cascade 결과는 백그라운드 반영

**기능 변경 없음** — 동작 동일, 체감 속도 개선 + 색 변경 즉시 표시.

---

## v0.9.7_130 (2026-06-01) — 수정 모달 작업명 글자색 미리보기 동작 수정

**증상**: 수정 모달의 chip 클릭 시 작업명 input 색이 미리보기로 변경되지 않음.

**원인**: 다크 mode `html[data-theme="dark"] .tm-input { color: #e2e8f0 !important }` 의 `!important` 가 inline `style.color`를 override 함. React 는 style 에 `!important` 부여 불가 → 내가 inline 으로 chip 색을 지정해도 dark mode CSS 가 강제로 흰색을 적용.

**수정** (global.css):
- 다크 `.tm-input` 의 `color !important` 제거 (background/border 의 !important 는 유지)
- inline `style.color` (사용자 지정 nameColor) 가 정상 우선 적용됨

**기능 변경 없음** — CSS only.

---

## v0.9.7_129 (2026-06-01) — 작업명 글자색 선택 UI 개선 + DB 마이그레이션

**문제**:
1. 운영 DB에 `tasks.name_color` 컬럼이 없어 JDBC `Unknown column 't1_0.name_color'` 오류
2. 글자색 chip이 6개로 보임 ('기본' + 5색)
3. 흰색 chip 이 배경과 구분 안 됨
4. 선택된 chip 강조가 약함
5. 수정 페이지에서 chip 클릭 시 작업명 input 색 미리보기 동작 확인 필요

**수정**:
- **DB**: 운영/dev DB 에 `ALTER TABLE tasks ADD COLUMN IF NOT EXISTS name_color VARCHAR(16) NULL` 적용 (Flyway V8 + 운영 배포 시 ensure_schema.sql)
- **TaskModal.tsx**:
  - chip을 **5개로 축소** ('기본' 칩 제거, `white` 가 기본 역할 — white 클릭 시 nameColor=null 저장)
  - chip 내부에 **색 dot** (작은 원) 표시 — 흰색도 어두운 외곽 그림자로 구분 가능
  - 작업명 input 의 `style.color` 는 기존대로 chip 선택 시 즉시 반영 (미리보기)
- **global.css**:
  - `.tm-name-color-chip`: 원형(border-radius 50%), 26×26
  - 흰색 dot에 `box-shadow 0 0 0 1px rgba(0,0,0,0.25)` 외곽선
  - 선택 시 파란 border + 3px ring + chip 배경 강조 + dot 가운데 흰 inset (체크 효과)
  - 다크 mode 동일 톤

---

## v0.9.7_128 (2026-06-01) — 완료된 작업명 자동 회색 + 수동 색 항상 우선

**요청**:
- 완료된 프로젝트(작업)의 작업명을 자동으로 회색으로 전환
- 단, 수동으로 지정한 색이 있으면 자동 색을 무시하고 **사용자 지정 색을 유지**

**우선순위 정리** (`TasksPage` 작업명 렌더):
1. 수동 `nameColor` (최우선 — overdue / completed 자동색보다 우선)
2. 자동: overdue → 빨강, completed → 회색
3. 기본: undefined (CSS 흰색)

**수정**:
- `TasksPage.tsx`: name-input style.color 계산 로직 재정렬
- `global.css`: `.name-input` 와 `.col-name input` 의 다크 mode color 에서 `!important` 제거 → inline style 우선 적용 가능

**기능 변경**: 완료 작업명 자동 회색 표시. 수동 색은 항상 유지. DB/스키마 영향 없음.

---

## v0.9.7_127 (2026-06-01) — 작업명 글자색 사용자 지정 (5색)

**요청**: 작업명 글자색을 5가지 중 선택 가능 — 노란/파란/회색/흰색/빨간색. 기본은 흰색, **일정지연 작업명은 빨강 강제** (사용자 지정 무시).

**DB 스키마 변경**:
- `tasks.name_color VARCHAR(16) NULL` 추가
- Flyway `V8__task_name_color.sql` + `ensure_schema.sql` idempotent SQL 추가

**백엔드**:
- `Task` 엔티티에 `nameColor` 필드 추가
- `TaskDto`에 `nameColor` 직렬화 (slim/full)
- `TaskService.update/create`: nameColor 처리
- `TaskService.patch`: `case "nameColor"` 추가

**프론트**:
- `Task` 타입 `nameColor?: 'yellow'|'blue'|'gray'|'white'|'red'|null`
- `TaskModal`: 작업명 입력 아래 5색 스와치 + 기본 reset 옵션 (`가` 칩)
- `TasksPage`: `.name-input` 의 `style.color` 에 색 적용. **overdue 면 우선순위로 무시** (기존 빨강 강제 CSS 유지)
- 5색 hex: white `#f1f5f9`, yellow `#facc15`, blue `#60a5fa`, gray `#94a3b8`, red `#f87171`

**기능 변경**: 작업명에 색 지정 가능. DB 데이터 보존.

---

## v0.9.7_126 (2026-05-28) — 간트 헤더 셀 클릭 시 세로 하이라이트 박스

**요청**: 간트 상단 일/주/월 표시 셀 클릭 시 그 기간이 body로 보라 반투명 박스로 표시.

**구현** (`TasksPage.tsx`):
- 새 state `hlRange: { start, end } | null` — pixel 좌표 (left, right)
- 간트 헤더 셀에 `onClick` 핸들러 — 같은 셀 클릭 시 토글, 다른 셀 클릭 시 이동
- zoom 변경(useEffect on `[zoom]`) 시 hlRange 초기화 — cellPx 변하면 좌표 불일치 방지
- `.gantt-body` 안에 `<div className="gantt-highlight-band">` 절대 위치로 렌더
- 헤더 셀의 활성 상태에 `.hl-active` 클래스 추가

**CSS** (global.css):
- `.gantt-highlight-band`: top/bottom 0, `bg rgba(168,85,247,0.12)`, border-left/right `rgba(168,85,247,0.55)`, `pointer-events: none`, z-index 6
- 다크: `bg 0.18 / border 0.65`
- `.gantt-hcell.hl-active`: 보라 톤 + bold

**기능 영향 없음** — 박스는 `pointer-events: none` 이라 박스 영역 안 간트 바 클릭/드래그 정상 작동.

---

## v0.9.7_125 (2026-05-26) — 작업 ⋯ 툴팁에 실제 설명 내용 표시

**요청**: 작업표 ⋯ 버튼 hover 시 "설명 있음" 대신 실제 설명 내용을 표시.

**수정**:
- `TaskDto.from(...slim=true)`: desc 를 null 처리하지 않고 **최대 300자 preview** 로 전송. 300자 초과 시 끝에 `…`
- `TasksPage.tsx` TaskRowMenu 의 button title: hasDesc 시 `task.desc` 본문을 표시 (없으면 fallback "설명 있음"). 자료 링크 표시와 두 줄 띄어쓰기로 구분

**페이로드 영향**: slim 목록 응답에 desc preview 추가 (~수십 KB ↑). 모달 편집 시 GET `/api/tasks/{id}` 로 full desc 별도 조회는 그대로.

---

## v0.9.7_124 (2026-05-26) — 변경이력 검색에 최상위 루트명 매칭 추가

**요청**: 변경이력의 텍스트 검색이 작업명만 매칭. 최상위 루트(프로젝트)명도 검색되도록.

**수정**:
- `TaskService.getChangeLog`: taskName 필터를 `(c.task_name LIKE ? OR c.task_id IN (root_of CTE WHERE root_name LIKE ?))` 로 확장
  - CTE 가 task → root 경로를 재귀로 따라가서 root_name 이 일치하는 모든 task_id 집합 반환
  - log 의 task 가 그 root 하위에 속하면 매칭
- `HistoryPage.tsx`: 입력 placeholder "작업명 검색..." → "작업명/최상위 검색..."

**DB 스키마 변경 없음** — 기존 `task_change_log.task_name` + `tasks.parent_id/name` 활용.

---

## v0.9.7_123 (2026-05-26) — 분석 > 지연 작업 헤더 카운트 ≠ 리스트 불일치 수정

**증상**: "지연 작업 (8)" 헤더 표시 vs 실제 리스트는 5건만 — 운영서버에서 사용자가 보고.

**원인** (백엔드 SQL 필터 불일치):
- `AnalyticsService` 카운트 쿼리: `WHERE milestone=0 AND is_divider=0 AND status<>'completed' AND end_date<CURDATE()` — **leaf 한정 필터 없음** → root+intermediate+leaf 모두 합산 (8)
- `listTopN()` 리스트 쿼리: `AND parent_id IS NOT NULL AND p.pid IS NULL` 추가 → **leaf만** 반환 (5)
- AnalyticsPage 헤더는 `overdueCount` 사용 → 8 표시되지만 실제 leaf 리스트는 5건.

**수정** (`AnalyticsPage.tsx` line 951):
- `totalCount: dashboard?.overdueCount` → `dashboard?.overdueLeaf ?? overdueCount`
- 헤더가 리스트와 같은 leaf 수(5)로 정합

KPI 카드(프로젝트/세부업무 분리 표시)는 그대로 — `overdueRoot`/`overdueLeaf` 각각 사용 중이라 영향 없음.

**기능 변경 없음** — 표시 정합성만 보정. DB 영향 없음.

---

## v0.9.7_122 (2026-05-26) — desc dot 동작 보정 (slim payload 호환)

**증상**: v0.9.7_121 의 desc dot 이 실제로 안 보이는 케이스 — TasksPage 가 `slim: true` 로 목록 조회하기 때문에 `desc` 필드가 null 로 반환됨 → `hasDesc` 계산이 항상 false.

**수정**:
- `TaskDto.java`: 새 필드 `Boolean hasDesc` — slim/full 양쪽 모두 `description != null && !isBlank()` 로 계산해 직렬화
- `Task` 타입(types.ts): `hasDesc?: boolean` 추가
- `TasksPage` 호출부: `hasDesc={!!task.hasDesc || ...}` — 우선 백엔드 신호 사용, 폴백으로 desc 직접 검사

**DB 스키마 변경 없음** — DTO 필드만 추가 (기존 컬럼 활용).

---

## v0.9.7_121 (2026-05-26) — 작업 ⋯ 버튼: 설명 있음 표시 dot

**요청**: 자료 링크가 있을 때 ⋯ 버튼 우상단에 파란 dot 표시되듯, 설명(desc)이 있을 때도 표시.

**수정**:
- `TaskRowMenu` 컴포넌트: `hasDesc` prop 추가
- `task.desc` 가 trim 후 비어있지 않으면 `task-rowmenu-descdot` (우하단 amber `#f59e0b`) 표시
- 버튼 title 도 조합 표시 (`자료 연결됨 · 설명 있음`)
- `global.css`: `.task-rowmenu-descdot` 라이트/다크 톤
  - kb-dot: 우상단 blue
  - desc-dot: 우하단 amber

**기능 변경 없음** — UI 표식 추가.

---

## v0.9.7_120 (2026-05-26) — TaskModal 자료 링크 다크 + 라벨 변경

**수정**:
- `TaskModal.tsx`: "기술자료 링크" → "자료 링크" (라벨, hint, empty 메시지 모두)
- `global.css`: `.tm-kb-list / .tm-kb-chip / .tm-kb-x / .tm-kb-dropdown / .tm-kb-drop-item` 다크 톤
  - list 컨테이너: `bg #0f172a / border #334155`
  - chip: `bg #1e3a5f / color #93c5fd / border #2563eb`
  - dropdown: `bg #1e293b / hover #243044`

**기능 변경 없음** — 라벨 + CSS only.

---

## v0.9.7_119 (2026-05-21) — v0.9.7_118 롤백 (캘린더 작업 상세 팝업 다크 override 제거)

**사유**: 사용자 요청으로 v0.9.7_118 취소.

**수정** (global.css): `.cal-detail-modal` 및 자식 다크 override 블록 제거.

---

## v0.9.7_118 (2026-05-21) — 캘린더 작업 상세 팝업 다크 톤

**수정** (global.css):
- `.cal-detail-modal`: `bg #1e293b`
- 헤더 border `#243044`, 타이틀 `#f1f5f9`, chain `#94a3b8`, close 버튼 호버 `#243044`
- body dt `#94a3b8`, dd `#e2e8f0`
- 푸터 `bg #0f172a`, 취소 버튼 다크
- overdue 배지 다크 적색

**기능 변경 없음** — CSS only.

---

## v0.9.7_117 (2026-05-21) — 캘린더 바 라벨에도 최상위 작업명 표시

**요청**: 더보기 팝업뿐 아니라 캘린더 본 셀의 작업 바 라벨에도 ` · 루트명` 표시.

**수정** (`CalendarPage.tsx`):
- 공유 `rootNameByTaskId` useMemo 추가 (taskById 1회 빌드 후 모든 task 의 root 탐색)
- 월/주 보기 두 곳의 `.cal-bar-label-name` 안에 `<span class="cal-bar-label-root"> · 루트명</span>` 추가
- 더보기 팝업의 cal-pop-item 도 동일 맵 사용으로 단순화

**CSS** (global.css):
- `.cal-bar-label-root / .cal-pop-root`: `font-size 10px`, 색 `rgba(0,0,0,0.55)` (다크는 white 0.55)

**기능 변경 없음** — 부가 라벨 표시.

---

## v0.9.7_116 (2026-05-21) — 캘린더 더보기 팝업 다크 + 최상위 작업명 표시

**수정**:
- `global.css`: `.cal-more-popover` 및 자식 (`cal-pop-head/day/item/end`) 다크 테마 추가 — `bg #1e293b / hover #243044 / 텍스트 밝게`
- `CalendarPage.tsx` cal-pop-item: 작업의 root 탐색 후 `<span class="cal-pop-root"> · 루트명</span>` 추가 (자기 자신이 root 면 표시 안 함)
- 스타일: `font-size 10.5px, color #94a3b8` (작고 회색)

**기능 변경 없음** — 표시 정보만 추가.

---

## v0.9.7_115 (2026-05-21) — 캘린더 일요일/토요일 톤 강조

**수정** (global.css):
- 라이트: `.cal-day.sun` 배경 `rgba(220,38,38,0.05)`, `.sat` `rgba(37,99,235,0.05)` — hover 시 2배 진하게
- 요일 헤더(`.cal-weekhead-cell.sun/.sat`) 배경 톤 + bold
- 다크: 일 `#f87171` 톤(0.08), 토 `#60a5fa` 톤(0.08), day-num 색까지 보정

**기능 변경 없음** — CSS only.

---

## v0.9.7_114 (2026-05-21) — 자료 링크 복사: HTTP origin 폴백

**증상**: 운영서버(`http://172.16.4.197:8765`)에서 "자료 링크 복사" 클릭 시 아무 반응 없음.

**원인**: `navigator.clipboard.writeText()` 는 **secure context (HTTPS 또는 localhost)** 에서만 동작. HTTP 운영 origin 에서는 `navigator.clipboard` 가 undefined 이거나 `NotAllowedError`. 기존 코드의 `.catch(() => {})` 가 에러를 조용히 삼켜 사용자에게 아무 피드백 없었음.

**수정** (`ArticlesPage.tsx`):
- `copyToClipboard(text)` 헬퍼:
  1. `navigator.clipboard` 시도 (secure context)
  2. 실패 / 미지원 시 → 임시 `<textarea>` + `document.execCommand('copy')` 폴백 (HTTP 동작)
  3. 둘 다 실패 시 → `window.prompt` 로 텍스트 표시해 사용자가 직접 Ctrl+C
- 성공/실패 별 토스트/프롬프트 분기

**기능 변경 없음** — UX 보정.

---

## v0.9.7_113 (2026-05-21) — 자료 본문 이미지 붙여넣기 / 드래그 / 파일선택 지원

**요청**: 자료 페이지 본문에 클립보드 이미지를 붙여넣기 가능하게.

**구현**:
- `RichEditor.tsx`:
  - 새 prop `uploadImage?: (file: File) => Promise<string>` 추가
  - `editorProps.handlePaste`: clipboardData items 에서 image/* 파일 추출 → 업로더 호출 → 반환된 URL 로 editor 에 이미지 삽입
  - `editorProps.handleDrop`: 드래그&드롭으로 이미지 파일 떨어뜨려도 동일 처리
  - 툴바 이미지 버튼: uploadImage 있으면 파일 선택 다이얼로그, 없으면 기존 URL 입력
- `ArticlesPage.tsx`:
  - RichEditor 에 `uploadImage` prop 전달 — `kbApi.uploadAttachment(selectedId, file, user.name)` 호출 후 `attachmentDownloadUrl(id)` 반환
  - 업로드 후 첨부 리스트 자동 새로고침
  - selectedId 없으면 (신규 자료) "먼저 저장 후 이미지 추가" 안내

**기능 변경**: 클립보드 paste / 드래그 / 파일선택 모두 지원. 백엔드 변경 없음 — 기존 `/api/kb/articles/{id}/attachments` 사용.

---

## v0.9.7_112 (2026-05-21) — 자료 페이지 진입 시 본문 ↔ 카테고리(프로젝트) 불일치 수정

**증상**: 자료 페이지 진입 시 본문(우측)은 마지막 선택 자료가 표시되지만 좌측 트리(카테고리)는 다른 프로젝트로 표시되어 일치하지 않음.

**원인**:
- `selectedId` 는 localStorage 영속 (`pmtool_kb_selectedId_v1`)
- `projectId` 는 영속 X → 페이지 진입마다 null 로 시작 → 프로젝트 목록 로드 후 `ps[0].id` (첫 번째 프로젝트) 로 강제 설정
- 결과: 트리는 첫 프로젝트, 본문은 다른 프로젝트의 자료

**수정** (`ArticlesPage.tsx`):
- `projectId` 도 localStorage 영속 (`pmtool_kb_projectId_v1`)
- 프로젝트 목록 로드 후 저장된 id가 유효하면 유지, 아니면 첫 번째로 fallback
- selectedId 만 복원된 경우 안전망: `kbApi.get(selectedId)` 로 해당 자료의 `projectId` 가져와 트리 자동 전환. 자료가 삭제됐으면 selectedId 초기화

**기능 변경 없음** — 데이터/스키마 영향 없음.

---

## v0.9.7_111 (2026-05-21) — 조직 트리 들여쓰기 단계 강화 + 팀원 한 단계 더

**증상**: 트리 들여쓰기가 작아(14px) depth 구분이 약했고, 팀원이 팀명과 같은 시각 위치에 정렬되어 계층이 안 보임.

**수정** (`WorkersPage.tsx`):
- 들여쓰기 STEP: 14 → **20px**, BASE 6 → 8
- 사용자 row 들여쓰기에 `USER_PAD_OFFSET=19` (chevron+gap 보정) 추가 — 부모 조직명 시작점 뒤로 정렬되어 팀 < 팀원 시각 차이 확실
- 조직/사용자 alphabetical 정렬 명시
- hasContent 없는 조직: chevron 클릭 비활성 + cursor: default

**기능 변경 없음** — UI 들여쓰기/정렬만.

---

## v0.9.7_110 (2026-05-21) — 사용자 목록 조직 트리 뷰 추가

**요청**: 사용자 목록을 조직별로 묶어 트리 형태로 볼 수 있도록.

**구현** (`WorkersPage.tsx`):
- 헤더에 트리/리스트 토글 버튼 추가 (`FolderTree` / `List` 아이콘) — 선택값 localStorage 저장 (`pm:workers:listMode`)
- 트리 모드: orgs 의 parentId 트리 따라 재귀 렌더, 각 조직 노드 클릭 시 접기/펼치기 (`collapsedOrgIds`)
- 조직 노드 = `Building2` 아이콘 + 이름 + (인원수)
- 사용자 = `UserCircle` 아이콘 + 이름 + 직급 + ADMIN 배지 + 할당 건수
- orgId 없는 사용자는 "미지정" 그룹

**CSS** (global.css):
- `.worker-tree / .wt-org / .wt-user`: 라이트+다크 톤
- 선택된 사용자: blue 강조

**기능 변경 없음** — 추가 표시 옵션 (기존 리스트 기본 유지).

---

## v0.9.7_109 (2026-05-21) — 좌측 사이드바 라벨 변경

**수정** (`Layout.tsx`): "기술자료" → "자료" (NavLink label + title)

**기능 변경 없음** — 라벨만.

---

## v0.9.7_108 (2026-05-21) — 동기 hover 세로 구분선 제거 (수평 강조만)

**증상**: v0.9.7_107 의 `inset box-shadow 1px` 가 각 td 경계마다 그려져 세로 구분선이 보임.

**수정** (global.css):
- 셀별 box-shadow 제거 → `border-top` + `border-bottom` 1px 만 (라이트 `#3b82f6`, 다크 `#60a5fa`)
- 행 전체 좌→우로 끊김 없이 강조됨

**기능 변경 없음** — CSS only.

---

## v0.9.7_107 (2026-05-21) — 작업표 ↔ 간트 행 동기 hover 강조

**요청**: 작업차트 행 hover를 더 명확히 구분, 같은 행의 간트 바도 동기 하이라이트.

**구현** (`TasksPage.tsx`):
- 작업표 `<tr>` 와 간트 `<div.gantt-row>` 양쪽에 `data-task-id={task.id}` 추가
- `hoverRowSync(id, on)` useCallback — `document.querySelectorAll([data-task-id=ID])` 로 양쪽 노드에 `.row-hover-sync` 클래스 토글 (React re-render 회피)
- 행 mouseenter/mouseleave 핸들러 연결
- 컴포넌트 언마운트 시 잔재 클래스 정리

**CSS** (global.css):
- `.task-table tr.row-hover-sync td`: 라이트 `bg #e0ecff + inset 1px #3b82f6`, 다크 `bg #1e3a5f + #60a5fa`
- `.gantt-row.row-hover-sync`: `bg rgba(59,130,246,0.12) + outline 1px`, 다크 `rgba(96,165,250,0.15)`

**기능 변경 없음** — UI 피드백만.

---

## v0.9.7_106 (2026-05-21) — 간트 그룹 박스 _105 톤다운 취소 (v0.9.7_104 시점 복원)

**수정**: `.gantt-group-box` 두께 1px→1.5px, opacity 0.22→0.5 (6색 동일) 복원.

---

## v0.9.7_105 (2026-05-20) — 간트 그룹 박스 테두리 톤다운

**수정** (global.css): `.gantt-group-box` 테두리 1.5px → 1px, opacity 0.5 → 0.22. 6색 변형도 동일 톤다운.

**기능 변경 없음** — 시각만.

---

## v0.9.7_104 (2026-05-20) — 간트 그룹 박스 추가 생략 조건

**요청**:
1. 하위 작업이 없는 단위 작업(root 인데 children 없음) → 박스 생략
2. 구분선(divider) 항목 → 박스 생략

**수정** (`TasksPage.tsx` `ganttGroupBoxes` filter):
- `childrenOfMap.get(rootId).length === 0` → 박스 생략 (rowCount 조건 외에 명시적 children 체크)
- `rootTask.isDivider` → 박스 생략

**기능 변경 없음** — 시각만 정리.

---

## v0.9.7_103 (2026-05-20) — 접힌 root 는 간트 그룹 박스 생략

**요청**: 최상위 작업이 접혀 자손이 안 보이는 경우 → 박스 표시 X (혼자 있는 root는 박스 의미 없음).

**수정** (`TasksPage.tsx` `ganttGroupBoxes`):
- Box 타입에 `rowCount` 추가, root 별 누적
- 최종 filter: `rowCount > 1` 일 때만 박스 렌더

**기능 변경 없음** — 시각만.

---

## v0.9.7_102 (2026-05-20) — 간트 최상위 그룹 박스 묶음 (v0.9.7_101 행 띠 롤백)

**요청**: v0.9.7_101 행 배경 색띠 제거 → 첨부 이미지처럼 root + 자손 전체를 둘러싸는 박스로 묶음.

**수정**:
- `global.css`: v0.9.7_101 의 `.gantt-row-group-*` row tint 규칙 전부 제거 → 새로운 `.gantt-group-box` (6색 순환) 추가. border 1.5px + 옅은 배경.
- `TasksPage.tsx`:
  - 간트 row className 에서 `gantt-row-group-*` / `gantt-row-root/sub/leaf` 제거 (원복)
  - `rootIdByTaskId` + `rootGroupIdxByTaskId` 동시 반환 useMemo 로 확장
  - 새 useMemo `ganttGroupBoxes`: 각 root 별 (top, height, left, width) 계산 — height 는 tree 내 자손의 마지막 행까지, width 는 자손 bar 의 min~max
  - `<div className="gantt-body">` 안에 grid-col 보다 먼저 박스들을 absolute 렌더 (z-index 1 → bar 뒤로 깔림)

**기능 변경 없음** — 시각만 변경. virtualization(`vRange` slice) 영향 없음 — 박스는 항상 전체 tree 기준으로 그려짐 (스크롤 시 박스는 콘텐츠와 함께 이동).

---

## v0.9.7_101 (2026-05-20) — 간트차트 최상위 프로젝트 단위 그룹 시각화

**요청**: 간트 차트의 행들을 최상위 프로젝트별로 묶어 시각적으로 구분.

**수정**:
- `TasksPage.tsx`: `rootGroupIdxByTaskId` (useMemo) — 각 task가 속한 root의 순서(sortOrder 기준) 인덱스를 6 모듈로 매핑
- 간트 행에 클래스 추가: `gantt-row-group-{0~5}` + depth 별 (`gantt-row-root` / `-sub` / `-leaf`)
- `global.css`: 6색 순환 (green/blue/purple/amber/pink/teal) 옅은 배경. root 행은 한 단계 진한 톤. 다크는 약간 더 진하게. root 위쪽 1px border 로 그룹 경계 표시

**기능 변경 없음** — 시각 그룹화만 추가. 행 좌표/높이/바 위치는 동일.

---

## v0.9.7_100 (2026-05-20) — 간트 상위 작업명 라벨 다크 가독성

**증상**: 간트 차트에서 상위 작업명(`.gantt-parent-label`)이 `#1e293b` 어두운 색이라 다크 surface 위에서 거의 안 보임.

**수정** (global.css):
- 다크 `.gantt-parent-label`: `color #f1f5f9 + text-shadow 0 1px 2px rgba(0,0,0,0.6)` (대비 강화)
- `.gantt-bar-label` (바 내부 leaf 작업명): `color #f1f5f9`

**기능 변경 없음** — CSS only.

---

## v0.9.7_99 (2026-05-20) — 상위 작업에 선행작업 지정 시 하위까지 함께 이동

**증상 (v0.9.7_98 보강)**: 상위(부모) 작업에 선행작업을 인라인 지정해서 시작일이 자동 이동될 때, 정상적인 부모 시작일 변경(드래그/직접편집)과 달리 **하위 작업이 따라 움직이지 않음**.

**원인**: `patchTask` 의 v0.9.7_98 로직이 `finalPatch.start/end` 만 설정해 단일 task 만 patch. 일반 부모-시작일 변경은 `shiftTaskDates` 가 자손까지 일괄 이동시키는데, 이 경로를 사용하지 않음.

**수정** (`TasksPage.tsx` `patchTask`):
- predecessors 변경으로 auto-shift 가 필요하고 **하위가 있으면** → `shiftTaskDates(id, newStart, 'start')` 호출해 자손까지 동기 이동 (R5 #1 직렬 patch 규칙 준수, leaf 만 직렬 patch)
- 이후 `predecessors` 필드만 별도 patch 후 `patchTask` 종료 (reverse cascade / forward cascade 는 shiftTaskDates 가 이미 처리)
- 하위가 없는 leaf 작업은 기존 v0.9.7_98 로직(finalPatch 단일 patch)으로 처리

**기능 변경**: 상위 작업 인라인 선행 지정 시도 일반 부모 시프트와 동일하게 자손 동기 이동.

---

## v0.9.7_98 (2026-05-20) — 인라인 선행작업 편집: 선행 일정 변경 없이 후속 start 만 이동

**증상**: 작업표 셀에서 선행작업을 인라인으로 추가/변경할 때 후속.start < 선행.end 면 **선행작업의 일정이 앞으로 당겨짐** (reverse cascade). 사용자 의도는 선행은 그대로 두고 **후속.start = 선행.end + 1** 로 자동 이동되어야 함.

**원인**: `patchTask` 의 `startForReverse` 계산이 `'predecessors' in patch` 이면 무조건 `taskById.get(id)?.start` 를 사용 → reverse cascade plan 이 생성됨.

**수정** (`TasksPage.tsx` `patchTask`):
- 변경 케이스 분리: `'predecessors' in patch && !('start' in patch)` 일 때 → 후속의 start 를 `max(선행.end)+1` 로 자동 보정(기간 유지)하여 `finalPatch.start/end` 에 채워넣음.
- 이 경우 `reversePlan` 계산을 건너뜀 (이미 정책 만족 → 선행 불변).
- 자기 자신을 선행으로 지정하는 경우 무시.
- start 가 함께 변경된 경우는 기존 reverse cascade 정책 그대로 유지.

**기능 변경**: 인라인 선행작업 편집 시 선행 일정은 절대 변경되지 않음. 후속만 FS+1 규칙에 따라 자동 이동.

---

## v0.9.7_97 (2026-05-20) — 신규 작업 생성 시 선행작업 FS+1 자동 보정

**증상**: 신규 작업 생성 모달에서 선행작업을 지정해도 start가 선행.end 이전이면 그대로 저장됨 (cascade 미적용).

**수정** (`TasksPage.tsx` `handleSubmitTask` else 분기):
- `withUser.predecessors` 가 있고 `withUser.start` 가 있을 때 `taskById` 에서 선행작업들의 end 중 최댓값(maxPredEnd) 계산
- `start <= maxPredEnd` 이면 → `start = maxPredEnd + 1` 로 이동, 원래 기간(duration) 유지
- create API 호출 직전에 보정. parentUpdates / forward cascade 는 create 후 다음 patch 흐름에서 자연 처리됨

**기능 변경**: 신규 작업도 기존 작업 수정/인라인 편집과 동일한 FS+1 정책 적용. R5 #1/#2(직렬 patch) 규칙 영향 없음 — 단일 create 호출만 변경.

---

## v0.9.7_96 (2026-05-20) — 날짜 popover 선택 셀 녹색 표시

**요청**: 작업차트 시작일/종료일 달력에서 선택한 날짜를 녹색으로.

**수정** (global.css):
- 라이트: `.dp-cell.selected { bg #22c55e / border #16a34a / color #fff }`
- 다크: `bg #22c55e / border #16a34a / color #fff` (동일)
- range-start/range-end의 selected 변종도 동일 적용

**기능 변경 없음** — 색상만.

---

## v0.9.7_95 (2026-05-20) — 작업 차트 툴바 2행 필터 영속 저장

**요청**: 툴바 1행(scope/group/team/worker)은 이미 localStorage 저장됨. 2행(filter-bar)도 동일하게 재접속 시 유지.

**수정** (`TasksPage.tsx`) — 기존 `csGet/csSet` 패턴 활용:
- `search`, `fStatuses`, `fPriority`, `fAssignee` 영속
- `fStartFrom`, `fStartTo`, `fEndFrom`, `fEndTo` 날짜 범위 영속
- `fOverdueOnly`, `fMilestone` 체크박스 영속
- (`fHideParents`, `showMyProjects` 는 기존부터 영속)

키 접두사: `pmtool.tasks.fXxx` (이미 사용 중인 접두사 재사용).

**기능 변경**: 새로고침 / 재로그인 후에도 이전 필터 상태 그대로 복원.

---

## v0.9.7_94 (2026-05-20) — sticky 컬럼 스크롤 시 흰 잔상 제거

**증상**: 다크 모드에서 작업차트 마우스 스크롤 시 `#` / `⋯` (col-sticky) 컬럼에 한 프레임짜리 흰색 잔상이 표시됨.

**원인**: sticky cell이 paint 합성 중 underlying td의 `background: white` fallback을 잠깐 노출.

**수정** (global.css `v0.9.7_94` 블록):
- 다크 `.task-table td.col-sticky`: `will-change: transform`, `transform: translateZ(0)` — GPU 합성 레이어로 분리
- `contain: paint`, `isolation: isolate` — 자체 paint context 형성
- `background-clip: padding-box` — border 영역으로 bg 새지 않게 (라이트 모드 안전망)

**기능 변경 없음** — 렌더링 합성 최적화.

---

## v0.9.7_93 (2026-05-20) — 작업표 parent-row 배경을 leaf와 동일하게 통일

**요청**: 다크에서 root(parent-row) 배경이 leaf보다 한 단계 밝아 구분이 너무 강함. leaf와 같은 `#0f172a` 로 통일.

**수정** (global.css): `tr.parent-row td { background: #1e293b → #0f172a !important }` (전체 occurrences), `col-sticky` 변종도 동일.

**기능 변경 없음** — CSS only. 시각 차이는 폰트 굵기 및 라벨로 충분히 구분.

---

## v0.9.7_92 (2026-05-20) — 변경이력: 검색 툴바를 타이틀 옆 inline 배치

**요청**: 변경이력 페이지의 검색 툴바(날짜/작업명/사용자/필드 select + 검색 버튼)를 별도 행 → 타이틀 옆으로.

**수정**:
- `HistoryPage.tsx`: `history-header` 안으로 `history-search-bar` 이동. 새로운 클래스 `history-search-inline` 추가. 새로고침 버튼은 가장 우측으로 이동.
- `global.css`: `.history-header .history-search-inline { flex: 1, justify-content: flex-end }` — 우측 정렬, 헤더 margin-bottom 12→8

**기능 변경 없음** — 레이아웃만 변경.

---

## v0.9.7_91 (2026-05-20) — 담당자 선택 푸터 배경 다크

**증상**: `.asgn-dd-foot` (취소/적용 버튼 영역) 배경이 라이트 `#f8fafc` 로 남아 있어 다크 모달에서 튐.

**수정** (global.css): 다크 `.asgn-dd-foot { background: #0f172a / border-top #243044 }`.

**기능 변경 없음** — CSS only.

---

## v0.9.7_90 (2026-05-20) — 담당자 선택 드롭다운 구분선 톤다운 + 선택 표시 개선

**증상**: 다크에서 `.asgn-dd-row` 의 `border-bottom: #f1f5f9` (라이트 회색) 가 너무 밝게 나와 행 구분선이 두드러짐. 선택 행도 좌측 강조 없음.

**수정** (global.css):
- 다크 `.asgn-dd-row`: `border-bottom transparent` + 인접 행끼리 `border-top: 1px solid #1e293b` (거의 보이지 않는 어두운 톤)
- `.asgn-dd-row.checked`: `bg #14352a` 유지 + 좌측 `inset 2px 0 0 #22c55e` 그린 표시줄 추가 → 선택 식별성↑

**기능 변경 없음** — CSS only.

---

## v0.9.7_89 (2026-05-20) — 변경이력 페이지: 변경 필드 필터 추가

**요청**: 변경이력 페이지에 변경 필드 필터(사용자 필터와 동일한 select 형태) 추가.

**수정**:
- `TaskController.java`: `/api/tasks/changelog` 에 `fieldName` 파라미터 추가
- `TaskService.getChangeLog(...)`: `fieldName` 매개변수 → `c.field_name = ?` 조건 추가
- `api/client.ts`: `changelog()` 파라미터에 `fieldName?` 추가
- `HistoryPage.tsx`:
  - `filterField` state 추가
  - 사용자 select 옆에 변경 필드 select 추가 (실제 로깅되는 8개 필드: 작업명/설명/시작일/종료일/진행률/상태/우선순위/선행작업)

**DB 스키마 변경 없음** — 기존 `task_change_log.field_name` 컬럼만 활용.

---

## v0.9.7_88 (2026-05-20) — 사이드바 내보내기/가져오기 hover 강조

**수정**:
- `Layout.tsx`: 두 버튼에 `sidebar-action sidebar-action-export` / `sidebar-action-import` 클래스 추가
- `global.css`:
  - 내보내기 hover: blue gradient(`#3b82f6 → #2563eb`) + 흰 글자 + `translateY(-1px)` + blue shadow
  - 가져오기 hover: green gradient(`#22c55e → #16a34a`) + 흰 글자 + green shadow
  - active(클릭) 시 살짝 가라앉음
  - 다크에서는 더 진한 그림자

**기능 변경 없음** — 시각 피드백만 추가.

---

## v0.9.7_87 (2026-05-20) — 엑셀 내보내기 로딩 오버레이

**증상**: 내보내기 클릭 후 데이터 fetch + 엑셀 생성에 수초가 걸리는데, 그 동안 사용자에게 어떤 진행 표시도 없음.

**수정**:
- `TasksPage.tsx`: `exporting` state 추가. `handleExport` 시작 시 true, 완료/실패 시 300ms 뒤 false (저장 다이얼로그 직후 깜빡임 방지)
- 오버레이 모달 추가 — 스피너 + "엑셀 내보내기 준비 중..." 메시지
- `global.css`: `.export-loading-overlay / -modal / -spinner / -title / -sub` 라이트+다크 톤

**기능 변경**: 사용자 피드백 추가, 동작은 동일.

---

## v0.9.7_86 (2026-05-20) — 작업 차트 툴바 시작/종료 date 입력 가로 축소

**수정** (global.css):
- `.filter-bar input[type=date]`: padding `0 8px → 0 4px`, font-size `12 → 11`, **width: 110px** 고정
- `.filter-bar label`: gap `4px → 2px`

**기능 변경 없음** — 시각 폭만 축소.

---

## v0.9.7_85 (2026-05-20) — 내보내기/가져오기 버튼을 좌측 사이드바로 이동

**변경**:
- `Layout.tsx`: 좌측 사이드바 하단(스페이서 아래)에 `내보내기`/`가져오기` 아이콘 버튼 추가. `/tasks` 경로일 때만 노출. 클릭 시 `pm:tasks-export` / `pm:tasks-import` CustomEvent 디스패치.
- `TasksPage.tsx`:
  - 툴바의 내보내기/가져오기 버튼 제거
  - `useEffect` 로 window 이벤트 리스닝 → `handleExport` 호출 / `importInputRef.current.click()` 호출. `activeSnapshotId != null` 이면 무시(기존 disabled 정책 유지)
  - 사용하지 않는 `Download / Upload` lucide import 제거

**기능 변경 없음** — 위치만 이동, 동작 동일.

---

## v0.9.7_84 (2026-05-20) — 작업 차트 툴바 버튼 간격 1/2 축소

**수정** (global.css):
- `.toolbar` gap: `6px → 3px`
- `.filter-bar` gap: `6px 8px → 3px 4px`

**기능 변경 없음** — 시각적 밀도만 조정.

---

## v0.9.7_83 (2026-05-20) — 변경이력 페이지: 한 페이지 30건 + 행 간격 축소

**요청**: 변경이력 페이지 페이지당 20 → 30, 행 간격 더 촘촘하게.

**수정**:
- `HistoryPage.tsx`: `PAGE_SIZE = 20 → 30`
- `global.css` `.history-table th`: padding `8px 10px → 5px 10px`
- `.history-table td`: padding `6px 10px → 3px 10px`, `line-height: 1.35`

**기능 변경**: 페이지당 표시 건수 증가, 시각적 밀도 향상. 데이터/기능 영향 없음.

---

## v0.9.7_82 (2026-05-20) — 구분선 수정 모달 hint 박스 다크

**증상**: 구분선 작업 수정 시 안내 박스("📏 구분선은 작업 목록의 시각적 구분용입니다...")가 inline `bg #eff6ff / border #bfdbfe` 로 라이트 그대로 노출.

**수정**:
- `TaskModal.tsx`: inline style 제거 → `tm-divider-hint` 클래스 추가
- `global.css`: 라이트 기본 + 다크 변형(`bg #1e3a5f / border #2563eb / color #93c5fd`)

**기능 변경 없음** — UI 색만 정합화.

---

## v0.9.7_81 (2026-05-20) — 작업표 구분선(divider-row) 텍스트 가독성

**증상**: 작업 차트의 구분선 행(divider-row)에 등록된 라벨 텍스트가 `#94a3b8` 회색이라 다크에서 흐릿함.

**수정** (global.css):
- `.divider-row td`: `color #f1f5f9`
- `.divider-row .divider-label / .divider-cell`: `color #f1f5f9 / font-weight 700`

**기능 변경 없음** — CSS only.

---

## v0.9.7_80 (2026-05-20) — 변경이력 사용자 컬럼 텍스트 밝게

**증상**: 변경이력 페이지 사용자 컬럼(`.history-user`) 색이 `#334155` 라 다크 surface에서 어두움.

**수정**: `.history-user { color: #e2e8f0 }`, 아이콘 `#94a3b8`.

**기능 변경 없음** — CSS only.

---

## v0.9.7_79 (2026-05-20) — 사용자 > 담당 작업 상태 배지 구분 강화

**증상**: 사용자 상세의 담당 작업 테이블 상태(`.status-badge`) 가 라이트 파스텔 톤이라 다크에서 시작전/진행중/완료 구분이 약함.

**수정** (global.css) — `.status-pill` 과 동일한 다크 톤 + border 강조 추가:
- 시작전: `bg #1e293b / color #cbd5e1 / border #475569`
- 진행중: `bg #1e3a5f / color #93c5fd / border #2563eb`
- 완료:   `bg #14352a / color #86efac / border #16a34a`
- 보류:   `bg #3a2814 / color #fbbf24 / border #b45309`
- font-weight 700 으로 강조

**기능 변경 없음** — CSS only.

---

## v0.9.7_78 (2026-05-20) — 작업/간트 스크롤바 정책 명확화

**요청** (재정의):
- 좌측(작업차트, `.left-pane`): **하단 가로 스크롤 유지**, **세로 스크롤 제거**
- 우측(간트차트, `.right-pane`): **하단 가로 + 세로 스크롤 모두 유지**

**수정** (global.css):
- v0.9.7_77 에서 우측까지 세로 숨긴 처리를 되돌림 — 우측은 `width:10px` 다시 적용 (가로+세로 모두 표시, 다크 톤)
- 좌측은 v0.9.7_71 설정 그대로 (`width: 0 !important; :vertical width 0`)

**기능 변경 없음** — CSS only.

---

## v0.9.7_77 (2026-05-20) — 우측 간트 패널 세로 스크롤바 숨김 (가로 유지)

**증상**: 좌측 작업표(`.left-pane`)는 v0.9.7_71에서 세로 숨김 처리됐으나, **우측 간트 패널(`.right-pane`)** 의 세로 스크롤바가 중앙에 노출 — 좌측과 vsync 되는 중복 스크롤바.

**수정** (global.css) — 좌측과 동일 처리:
- `.right-pane`: `scrollbar-width: thin`, `scrollbar-color: #64748b #0f172a`
- Webkit: `width: 0 !important; height: 10px !important`
- thumb `#64748b` (hover `#94a3b8`), 2px dark border
- corner 다크 톤

**기능 변경 없음** — CSS only.

---

## v0.9.7_76 (2026-05-20) — 검색 다중 단어 모두 하이라이트

**증상**: 기술자료 검색에서 "행정동 카메라" 처럼 2개 칩으로 검색해도 snippet에서 첫 번째 단어(`primary = filters[0]`)만 노란색으로 마킹됨.

**원인**: `makeSnippet(r.content, primary, 100)` — primary 단일 토큰만 전달.

**수정** (`ArticlesPage.tsx`):
- `makeSnippet`: q 를 공백/콤마로 split 해 다중 검색어 처리. 가장 먼저 등장하는 매칭 위치로 윈도우 잡고, 모든 검색어를 OR 정규식(`(term1|term2|...)`) 으로 하이라이트. 긴 단어 먼저 정렬해 부분 일치 충돌 방지.
- 검색 패널에서 호출 시 `filters.join(' ')` 로 모든 필터를 전달.

**기능 변경**: 검색 결과 본문 미리보기에서 검색한 모든 단어가 노란색으로 강조됨. 데이터/저장 영향 없음.

---

## v0.9.7_75 (2026-05-20) — 기술자료 검색 패널 (.kb-smpanel) 다크

**증상**: 검색 입력 → 본문 영역의 전용 검색 패널이 라이트 톤 (흰 배경 + 회색 텍스트).

**수정** (global.css):
- `.kb-smpanel`: `bg #0f172a`
- topbar `bg #1e293b`, border `#243044`
- chips 컨테이너 `bg #0f172a / border #334155`
- chip: `bg #1e3a5f / color #93c5fd`
- add 버튼/close 버튼/clear 버튼 다크
- meta bar `bg #1e293b`
- 결과 행 hover `#1e293b`, crumb/제목/snippet 다크 톤
- 검색 하이라이트 `bg #facc15 / color #0f172a`

**기능 변경 없음** — CSS only.

---

## v0.9.7_74 (2026-05-20) — 작업표 태그 셀 텍스트 가독성

**증상**: 작업 차트 태그 컬럼의 `.tags-text` (`#374151`) 와 `.tags-more` (`#64748b`) 가 다크 surface에서 어두움.

**수정** (global.css):
- `.tags-text`: `#e2e8f0`
- `.tags-more`: `#94a3b8`
- `.tags-empty`: `#64748b`

**기능 변경 없음** — CSS only.

---

## v0.9.7_73 (2026-05-20) — 헤더 접속자 칩 표시 수 5 → 20

**요청**: 접속 중 사용자 아바타 칩 최대 표시 개수를 5개에서 20개로.

**수정** (Layout.tsx):
- `onlineUsers.slice(0, 5)` → `slice(0, 20)`
- "+N명" 임계값도 20으로
- z-index 시작값 10 → 25 (20개 표시 시 깊이 보장)

**기능 변경 없음** — 로직 동일, 표시 수만 확장.

---

## v0.9.7_72 (2026-05-20) — 작업표 셀 popover/dropdown 일괄 다크

**대상**:
1. 우선순위 select (`.prio-pill-select`) — pill 자체 + option 다크
2. 태그 관리 드롭다운 (`.tags-dropdown`)
3. 상태 select (`.status-pill-select`) — option 색
4. 날짜 popover (`.dp-popover`) — 셀 클릭 달력
5. 담당자 드롭다운 (`.asgn-dropdown`)

**수정** (global.css `v0.9.7_72` 블록):
- `select option { background: #1e293b; color: #e2e8f0 }` — native select 옵션도 다크
- `.prio-pill` 변형 다크 톤(high `#3a1a1a/#fca5a5`, medium `#3a2814/#fbbf24`, low `#14352a/#86efac`)
- `.tags-dropdown / .dp-popover / .asgn-dropdown` surface `#1e293b`, 입력 `#0f172a`, hover `#243044`
- `.dp-cell`: 일/토 색, today 노랑 border, selected blue, in-range `#1e3a5f`
- `.asgn-dd-row.checked`: 녹색 다크 톤
- 모든 푸터 버튼/취소/적용 다크 변형, 의도 색 유지

**기능 변경 없음** — CSS only.

---

## v0.9.7_71 (2026-05-20) — 작업 차트 좌측 패널 하단 가로 스크롤바 복구

**증상**: v0.9.7_68에서 `scrollbar-width: none !important`로 Firefox 전체 숨김 + Webkit thumb 색이 어두워서 하단 가로 스크롤바가 거의 보이지 않음.

**수정** (global.css):
- `.left-pane`: `scrollbar-width: thin` (Firefox에서 가로 스크롤바 표시), `scrollbar-color: #64748b #0f172a`
- Webkit: `height: 10px` (가로 스크롤바 두께), thumb `#64748b` + 2px 다크 border (hover `#94a3b8`)
- `::-webkit-scrollbar:vertical { width: 0 }` 유지 (세로만 숨김)
- corner도 다크 톤

**기능 변경 없음** — CSS only.

---

## v0.9.7_70 (2026-05-20) — TaskModal / 항목 메뉴 / 프로젝트 패널 / PromptDialog 다크

**대상**:
1. 새 작업 / 작업 수정 모달 (`.tm-modal`) — 헤더/본문/입력/chip/태그/푸터 일괄 다크
2. 항목 드롭다운 (`.col-menu`) — 컬럼 보이기 메뉴
3. 프로젝트 표시/숨김 패널 (`.hidden-roots-panel`) — 상단 타이틀 `#93c5fd`, 상태 칩 다크 변형
4. PromptDialog/AlertDialog (`.pmt-modal`) — Save Snapshot / Snapshots 등에서 사용
5. 스냅샷 목록(`스냅샷 목록`) 타이틀 — `.hrp-title` 다크 색

**수정** (global.css `v0.9.7_70` 블록):
- 모달 surface `#1e293b`, 헤더 `#0f172a`, 본문 입력 `#0f172a`, border `#334155`
- chip 비활성 `#0f172a`, hover `#243044`, active blue 유지
- 태그 chip: `#1e3a5f / #93c5fd`
- danger/error 박스: 다크 적색
- 푸터 cancel 버튼: `#1e293b / #cbd5e1`, ok 버튼은 기존 blue 유지

**기능 변경 없음** — CSS only.

---

## v0.9.7_69 (2026-05-20) — 작업 차트 페이지 툴바 다크

**증상**: `.sticky-tools / .toolbar / .filter-bar` 가 `bg #fff / #f8fafc`로 라이트 그대로.

**수정** (global.css):
- `.sticky-tools / .toolbar`: `bg #1e293b`, border `#243044`, h2 `#f1f5f9`, divider `#334155`
- `.toolbar button`: `bg #0f172a / color #cbd5e1`, hover `#243044`
- `.toolbar button.danger`: `bg #1e293b / color #fca5a5 / border #7f1d1d`
- `.toolbar input[type=text] / select / .btn-refresh`: `bg #0f172a / color #e2e8f0 / border #334155`
- `.filter-bar`: `bg #1e293b / border #243044`, 입력/버튼 동일 톤
- `.filter-count` 칩: `bg #1e3a5f / color #93c5fd`
- 체크박스 accent-color blue

**기능 변경 없음** — CSS only.

---

## v0.9.7_68 (2026-05-20) — 작업/간트 사이 세로 스크롤바 강제 숨김

**증상**: v0.9.7_66 fix(`::-webkit-scrollbar:vertical { width: 0 }`) 후에도 좌측 패널 우측 세로 스크롤바가 계속 보임.

**수정** (global.css) — 더 강한 셀렉터 조합:
- `.left-pane`: `scrollbar-width: none !important` (Firefox)
- `.left-pane::-webkit-scrollbar { width: 0; height: 8px !important }` — 가로(height)만 살리고 세로(width) 0
- `.left-pane::-webkit-scrollbar:vertical { display: none !important }`

**기능 변경 없음** — CSS only.

---

## v0.9.7_67 (2026-05-20) — overdue 행 다크: 배경 강조 제거 (텍스트 색만 강조)

**요청**: 라이트 모드처럼 overdue 행 배경 빨간 처리 제거하고, 작업명 글자색만 빨갛게.

**수정** (global.css) — v0.9.7_57 / _65 에서 추가했던 overdue 배경 강조 제거:
- `.task-table tr.overdue td { background: #2a1414 }` 제거
- `.task-table tr.overdue:hover td { background: #3a1d1d }` 제거
- `.task-table tr.overdue td.col-sticky` 배경 강조 제거
- 추가: `.task-table tr.overdue .name-input { color: #f87171 !important; font-weight: 600 }` — 작업명만 빨강 강조 (light: `#dc2626`, dark: `#f87171` — 다크에서 더 잘 보이는 살구빛 적색)

**기능 변경 없음** — CSS only.

---

## v0.9.7_66 (2026-05-20) — split-pane 가운데 스크롤바 제거 + 스크롤 시 색 깜빡임 완화

**증상**:
1. 작업 차트와 간트 사이 (`.split-panes .left-pane` 우측 끝)에 세로 스크롤바가 새로 생김
2. 마우스 스크롤 시 작업명 컬럼이 흰색 → 다크로 깜빡임

**원인**:
1. v0.9.7_36 의 글로벌 다크 스크롤바 룰 `*::-webkit-scrollbar { width: 10px }` 이 1397~1398 라인의 `.left-pane::-webkit-scrollbar:vertical { width: 0 }` 을 덮어써서 숨겼던 세로 스크롤바가 다시 나타남.
2. sticky 셀(`col-name / col-sticky`)이 스크롤 중 한 프레임 동안 underlying td의 라이트 fallback 배경을 노출.

**수정** (global.css):
- 다크 `.split-panes .left-pane::-webkit-scrollbar:vertical { width: 0 !important }` — 다시 숨김. thumb/track도 다크 톤
- 다크 `.task-table td.col-sticky / .col-name`: `background-color #0f172a !important`, `transition: none !important`, `backface-visibility: hidden` — 깜빡임 완화

**기능 변경 없음** — CSS only.

---

## v0.9.7_65 (2026-05-20) — 작업표 td base bg(`white`) 다크 override

**증상**: leaf 행에서 sticky 컬럼은 v0.9.7_64로 다크 처리됐으나, **non-sticky 셀들(담당자/기간/시작일/종료일/태그/진행률/상태/비고/일정)은 여전히 흰색**.

**원인**: `.task-table th, .task-table td { background: white; ... color: #1e293b }` 베이스 규칙. 기존 다크 override는 border/color만 잡고 background는 누락.

**수정** (global.css):
- 다크 `.task-table td / .gantt-only-table td`: `bg #0f172a !important`
- `th`: `bg #1e293b / color #cbd5e1`
- tr hover/parent-row/overdue/selected 변종 td 전체 background override (selected는 `#1e3a5f`, overdue `#2a1414` 등 — 의도 유지)

**기능 변경 없음** — CSS only.

---

## v0.9.7_64 (2026-05-20) — 작업표 leaf 행 sticky 컬럼 흰색 fallback 수정

**증상**: 작업 차트의 leaf(자식) 행에서 `col-sticky` (좌측 고정 컬럼들) 셀이 흰색으로 표시됨. 원인은 `.task-table td.col-sticky { background: white }` 베이스 규칙에 다크 override가 빠져있었음 (기존엔 `.sticky-left` 클래스만 다크 처리됨 — 다른 클래스명).

**수정** (global.css):
- 다크 `.task-table td.col-sticky`: `bg #0f172a !important`
- hover: `#1e293b`
- parent-row hover: `#243044`

**기능 변경 없음** — CSS only.

---

## v0.9.7_63 (2026-05-20) — 작업표 담당자/기간/진행률 텍스트 가독성

**증상**: 작업 차트 행에서 담당자(`.asgn-names`) / 기간(`.col-dur`, `.col-dur-input`) / 진행률(`progress-text`) 글자가 `#374151 / #475569` 어두운 회색이라 다크 surface에서 흐림.

**수정** (global.css):
- `.asgn-names`: `#e2e8f0`, empty `#64748b`
- `.col-dur / .col-dur-input`: `#e2e8f0`, suffix(`일`) `#94a3b8`, disabled `#64748b`
- `.progress-text / .progress-num`: `#f1f5f9`
- `.progress-bar` 트랙: `#243044`

**기능 변경 없음** — CSS only.

---

## v0.9.7_62 (2026-05-20) — 작업표 date-display 셀 다크

**증상**: 작업 차트 일부 행의 시작일/종료일 셀이 흰색으로 표시됨. 원인은 `.task-table .date-display.active { background: #dbeafe }` (라이트 블루) 가 다크 테마에서 그대로 보였기 때문 + `.date-display:hover { background: #eff6ff }` 도 라이트.

**수정** (global.css):
- `.date-display`: `color #e2e8f0`
- `.date-display:hover`: `bg #1e3a5f / color #93c5fd`
- `.date-display.active`: `bg #1e3a5f / color #93c5fd`
- overdue 행: `color #fca5a5`
- `.parent-row td.col-sticky`: `bg #1e293b` (기존 라이트 fallback 제거)

**기능 변경 없음** — CSS only.

---

## v0.9.7_61 (2026-05-20) — 간트 바 라벨(% · 담당자) 다크 가독성

**증상**: 간트 바 우측 진행률·담당자 라벨(`gantt-pct / gantt-assignee`)이 `#475569 / #64748b` 어두운 회색이어서 다크 surface 위에서 안 보임.

**수정** (global.css):
- `.gantt-bar .gantt-pct`: `#e2e8f0`
- `.gantt-bar .gantt-assignee`: `#cbd5e1`
- `top-parent` 변종: `#f1f5f9`
- `parent` 변종: `#cbd5e1`
- `overdue` 변종: `#fca5a5` (text-shadow 제거)

**기능 변경 없음** — CSS only.

---

## v0.9.7_60 (2026-05-20) — 작업표 선택 행 다크 (td-level !important override)

**증상**: 작업 차트에서 일부 행이 라이트 블루(`#d6eaf8`) 톤으로 보임. 원인은 `.task-table tbody tr.selected td { background: #d6eaf8 !important }` 가 **td 레벨 !important**여서 기존 다크 override(`tr`레벨)가 specificity에서 밀림.

**수정** (global.css):
- 다크 selected td: `bg #1e3a5f / color #f1f5f9 !important` (동등 specificity + !important)
- selected.parent-row, sticky-left 셀, hover 변종 모두 동일 톤
- divider-row.selected 도 동일 적용

**기능 변경 없음** — CSS only.

---

## v0.9.7_59 (2026-05-20) — TasksPage 간트 헤더 셀 다크 가독성

**증상**: TasksPage 간트는 `.gantt-tick` 가 아닌 `.gantt-hcell` 사용. v0.9.7_58 의 `.gantt-tick.major` 변경이 이쪽엔 적용 안 됨 → `2026.10` 등 월 라벨이 여전히 `#6b7280` 회색으로 흐림.

**수정** (global.css):
- `.gantt-hcell`: `color #f1f5f9`, border `#243044`, bg `#1e293b`
- `.first-of-month`: `color #ffffff`, border-left `#475569`
- `.is-today`: `bg #2563eb / color #fff`
- 주말 컬럼 톤다운

**기능 변경 없음** — CSS only.

---

## v0.9.7_58 (2026-05-20) — 간트 헤더 월 라벨 가독성 강화

**증상**: 간트 차트 월 라벨(`2026.10` 등) 색이 `#93c5fd` (옅은 청색)인데 다크 surface(`#1e293b`)와 채도 차이가 작아 흐릿하게 보임.

**수정**: `.gantt-tick.major` 다크 — `color #f1f5f9 / font-weight 700` (slate-50, 거의 흰색) 으로 강화.

**참고 — 미수정 항목**:
- 작업 표의 기간 셀(`평일 기준(주말 제외)...`) 등 `title=` 속성 기반 툴팁은 **브라우저 native 툴팁**이라 CSS로 색을 바꿀 수 없음 (OS 테마 의존). 라이트 박스로 보이는 것은 정상.

**기능 변경 없음** — CSS only.

---

## v0.9.7_57 (2026-05-20) — 작업 차트: overdue 행 / 간트 헤더 / 상태 pill 다크

**증상 (다크)**:
1. 작업 차트의 overdue(지연) 행이 라이트 핑크(`#fdf2f2`) 그대로
2. 간트 차트 월/주 구분 헤더(`.gantt-header`, `.gantt-tick`) 라이트 톤
3. 상태 pill(`시작전 / 진행중 / 완료 / 보류`) 라이트 파스텔 배경 그대로

**수정** (global.css `v0.9.7_57` 블록):
- overdue 행: `bg #2a1414`, hover `#3a1d1d`, sticky-left 셀도 동일
- parent-row hover/selected 다크 보강
- 간트 헤더: `bg #1e293b`, tick `#cbd5e1`, major `#93c5fd`, border `#243044`, 주말 컬럼 톤다운
- 상태 pill — 다크 변형(의도 색 유지):
  - 시작전: `bg #1e293b / color #cbd5e1`
  - 진행중: `bg #1e3a5f / color #93c5fd`
  - 완료:   `bg #14352a / color #86efac`
  - 보류:   `bg #3a2814 / color #fbbf24`
- `status-pill-wrap` (편집 가능) 동일 적용

**기능 변경 없음** — CSS only.

---

## v0.9.7_56 (2026-05-20) — 공지 발송 모달 (.ac-modal) 다크

**증상**: 관리자 공지 발송 모달이 흰 배경 + 라이트 톤.

**수정** (global.css):
- 모달 본체 `bg #1e293b`, 헤더/푸터 border `#243044`
- 입력 필드 (제목/시간/사유/인사말/맺음말): `bg #0f172a / color #e2e8f0 / border #334155`
- 프리셋 칩(`.ac-preset-btn`): blue 다크 변형
- 미리보기(`.ac-preview`): `bg #0f172a / dashed border #334155`, 타이틀 `#93c5fd`
- 오류 박스: 적색 다크 톤
- `현재 공지 내리기`(danger) 버튼: 다크 적색

**기능 변경 없음** — CSS only.

---

## v0.9.7_55 (2026-05-20) — 캘린더 scope/view 버튼 다크 스타일 통일

**증상**: 캘린더의 `월/주` (`.cal-view-btn`) 가 다크 override 없어 라이트 톤 그대로. `.cal-scope-btn` 도 active 강조가 analytics scope-btn 보다 약함 (font-weight, hover 누락).

**수정** (global.css):
- `.cal-scope-btn / .cal-view-btn` 다크: `bg #1e293b / color #cbd5e1 / border-right #334155`
- hover: `#334155 / #f1f5f9`
- active: `bg #2563eb / color #fff / font-weight 700 / inset 1px ring #60a5fa` — 분석/리포트의 `.scope-btn.active` 와 동일
- `.cal-scope-group / .cal-view-toggle` border `#334155`
- `.cal-scope-select`: 다크 톤

캘린더 자체에 이미 MultiPicker 가 통합되어 있어 (그룹/팀/개인 선택 시 표시) 기능적으로는 분석/리포트와 동일. 시각 스타일만 정합화.

**기능 변경 없음** — CSS only.

---

## v0.9.7_54 (2026-05-20) — 연결할 작업 선택 모달 다크

**증상**: `.kb-task-picker` 가 라이트 그대로 — 흰 배경 + 회색 텍스트.

**수정** (global.css):
- `.kb-task-picker`: `bg #1e293b`
- 헤더 border `#243044`, 타이틀 `#f1f5f9`
- 검색 input: `bg #0f172a / color #e2e8f0 / border #334155`
- item 텍스트 `#cbd5e1`, hover `#1e3a5f / #93c5fd`

**기능 변경 없음** — CSS only.

---

## v0.9.7_53 (2026-05-20) — 수정 모드: 제목/태그 입력 + RichEditor 테이블 헤더 다크

**증상**:
- 기술자료 수정 모드의 제목(`.kb-title-input`) / 태그 입력(`.kb-tag-input`) 이 흰 배경
- RichEditor 본문 내부 마크다운 테이블의 `<th>` 가 라이트 배경(`#f8fafc`) 으로 다크에서 튐

**수정** (global.css):
- `.kb-title-input / .kb-tag-input`: `bg #0f172a / color #e2e8f0 / border #334155`
- `.rte-content table th / .kb-md-view table th`: `bg #1e293b / color #cbd5e1`
- ProseMirror 본문 텍스트 명도 보강 (`#e2e8f0`)

**기능 변경 없음** — CSS only.

---

## v0.9.7_52 (2026-05-20) — 기술자료 수정/메뉴/Confirm/프로젝트 관리 모달 다크

**대상**:
1. 기술자료 수정 페이지 — RichEditor(`.rte-*`) + 마크다운 툴바/textarea(`.kb-md-toolbar / .kb-md-textarea`)
2. 더보기(⋯) 드롭다운 메뉴 (`.kb-menu`)
3. 자료 삭제 확인 팝업 (`.confirm-modal`)
4. 프로젝트 관리 모달 (`.pm-modal`)

**수정** (global.css `v0.9.7_52` 블록) — 일관된 다크 팔레트:
- 모달/카드 surface `#1e293b`, 본문 `#0f172a`, border `#243044/#334155`
- 토글/탭/active blue `#2563eb`, danger `#dc2626`
- pm-table 헤더 `#0f172a`, hover `#243044`, code chip `#1e3a5f`
- 텍스트 명도 `#e2e8f0 / #cbd5e1 / #94a3b8`
- 편집 푸터 ghost 버튼, confirm 푸터 동일 톤

**기능 변경 없음** — CSS only.

---

## v0.9.7_51 (2026-05-20) — Mermaid 다이어그램 다크 + 트리 addroot 영역 보강

**증상**:
1. Mermaid 다이어그램이 `theme: 'default'` (라이트) 로 초기화되어 다크 페이지에서 흰 박스로 튐
2. 좌측 트리 하단 `.kb-tree-addroot` 컨테이너가 `bg #f8fafc` 라이트
3. addroot 버튼 dashed 테두리가 다크에서 어색

**수정**:
- `frontend/src/components/Mermaid.tsx`: `data-theme="dark"` 일 때 mermaid `theme: 'dark'` + 커스텀 themeVariables (pmtool 팔레트와 매칭). `MutationObserver` 로 테마 변경 감지 → 즉시 재렌더
- `global.css`: `.kb-tree-addroot` `bg #0f172a / border #243044`, addroot 버튼 `border-style: solid`
- `.kb-mermaid` 컨테이너 다크 배경 + error 박스 다크 변형

**기능 변경 없음** — UI/렌더 옵션만 조정.

---

## v0.9.7_50 (2026-05-20) — 기술자료 코드 블록(highlight.js) 다크 테마

**증상**: 마크다운 코드 블록이 `highlight.js/styles/github.css` (라이트) 를 사용 → `.hljs` 가 `bg #f6f8fa / color #24292e` 로 다크 페이지에 흰 박스로 튐.

**수정** (global.css `v0.9.7_50` 블록) — `html[data-theme="dark"]` 셀렉터로 hljs 토큰 색 일괄 매핑:
- `.hljs / pre code.hljs`: `bg #0b1220 / color #e2e8f0` !important
- 키워드 `#f87171`, 빌트인/타입 `#fbbf24`, 문자열/속성 `#86efac`, 숫자/변수 `#fcd34d`, 함수명 `#93c5fd`, 태그 `#f87171`, 속성/파라미터 `#c4b5fd`, 정규식 `#fda4af`
- 주석 `#64748b` italic

**기능 변경 없음** — CSS only.

---

## v0.9.7_49 (2026-05-20) — 기술자료 본문/첨부/댓글 영역 다크 보강

**증상**: 기술자료 페이지 본문(markdown view) 글자색이 어두워 안 보이고, 코드 블록(`pre`), 마크다운 테이블, 첨부 파일 리스트, 연결 작업, 댓글 입력창 등이 라이트 톤으로 남아 있음.

**수정** (global.css `v0.9.7_49` 블록):
- `.kb-md-view`: 본문 `#e2e8f0`, h1~h6 `#f1f5f9`, p/li/ul/ol `#cbd5e1`, strong `#f1f5f9`, link `#93c5fd`
- `blockquote`: `bg #1e293b`, border `#3b82f6`
- inline `code`: `bg #1e293b / color #f9a8d4`
- `pre`: `bg #0b1220` (더 어둡게), border `#243044`
- 마크다운 `table/th/td`: `border #243044`, th `bg #1e293b`
- 하위자료 섹션 (`.kb-children-table`): 헤더/본문/hover 모두 다크
- 첨부/작업링크 리스트: 구분선 `#243044`, hover `#1e293b`, link `#93c5fd`
- 댓글 row `bg #1e293b`, 입력창 `bg #0f172a`
- 섹션 헤더(`.kb-sec-head`, `.kb-children-head`) 및 추가 버튼 다크

**기능 변경 없음** — CSS only.

---

## v0.9.7_48 (2026-05-20) — 기술자료(ArticlesPage) 다크 전면 적용

**증상**: 기존 dark 오버라이드가 옛 클래스명(`.kb-list/.kb-detail/...`)만 잡아 실제 사용 중인 클래스(`.kb-page/.kb-topbar/.kb-tree-pane/.kb-article-pane/.kb-toc-pane`)에 적용 안 됨. 결과적으로 기술자료 페이지 전체가 라이트 톤.

**수정** (global.css `v0.9.7_48` 블록):
- 페이지 / 상단바 / breadcrumb / refresh 버튼 다크
- 검색 입력 + 드롭다운 + footer + Enter 칩 다크
- 좌측 트리: pane bg `#0f172a`, row hover `#1e293b`, selected `#1e3a5f / #93c5fd`, 아이콘/액션 버튼 다크
- 본문 article pane: `bg #0f172a`, sticky 헤더 다크, 메타/타이틀 밝게
- 우측 TOC(색인): `bg #0f172a`, item hover/active 다크 톤

**기능 변경 없음** — CSS only.

---

## v0.9.7_47 (2026-05-20) — 조직 관리 모달 다크 톤

**증상**: 조직 관리 팝업(`.om-modal`) 전체 라이트 — 헤더 파란 gradient, 트리 영역(`#fafbfc`), 노드/배지/액션 버튼 모두 밝음.

**수정** (global.css):
- 헤더: `linear-gradient(135deg, #0f172a, #1e3a5f)`
- 본체/폼: `bg #1e293b`, input `bg #0f172a`
- 트리: `bg #0f172a`, 노드 hover `#1e293b`, 최상위 노드 `#1e293b`, 편집 중 `#1e3a5f`
- 노드 이름/배지/branch line 다크 변환
- 액션 버튼: 추가(blue) / 수정(green) / 삭제(red) — 다크 변형으로 의도 색 유지 (`#1e3a5f / #14352a / #3a1a1a`)

**기능 변경 없음** — CSS only.

---

## v0.9.7_46 (2026-05-20) — 주요 지연 작업 영역 다크 (지연 강조 유지)

**증상**: `.wd-delay-list` 가 라이트 적색(`bg #fef5f5 / border #fecaca`) — 다크 테마에서 튐.

**수정** (global.css) — 다크 surface 위에서도 "지연 위험" 의도 유지하도록 깊은 적색 톤:
- `.wd-delay-list`: `bg #2a1414 / border #7f1d1d`
- `.wd-delay-title`: `#fca5a5`
- `.wd-delay-item border`: `#4a1d1d`
- `.wd-delay-name`: `#fecaca`
- `.wd-delay-days`: `#f87171`

**기능 변경 없음** — CSS only.

---

## v0.9.7_45 (2026-05-19) — 사용자 페이지 추가 다크 보강

**증상**:
1. `.wd-stat` (업무 현황) / `.wd-triple-card` (투입 일수) 타일이 `#f8f9fa` 라이트 배경
2. 사용자 목록 선택 행 `#d6eaf8` 가 너무 밝아 글씨 안 보임
3. 우측 wd-head (관/관리자/경영지원·Admin) 텍스트 `#1f2937` / `#7f8c8d` 가 어두움
4. 사용자 수정 모달(`.wm-modal`) 전체 라이트 테마

**수정** (global.css):
- `.wd-stat / .wd-triple-card`: `bg #1e293b / border #243044`, 라벨 `#94a3b8`, 값 `#f1f5f9`
- `.worker-list-table tr.selected`: `bg #1e3a5f / color #f1f5f9`
- `.wd-head / .wd-name / .wd-sub / .wd-position`: 밝게
- `.wm-modal`: `bg #1e293b`, 헤더 다크 gradient
- `.wm-field input/select`: `bg #0f172a / color #e2e8f0 / border #334155`
- `.wm-section-title`: `#93c5fd`
- `.wm-footer / .wm-btn-cancel`: 다크 톤

**기능 변경 없음** — CSS only.

---

## v0.9.7_44 (2026-05-19) — 사용자 페이지 우측 패널 다크 톤 (분석/리포트와 동일)

**증상**: 사용자 페이지 우측 `.hsplit-pane` (사용자 정보 / 담당 작업 테이블)이 라이트 톤 그대로 — 헤더(`#f1f3f5`), 행(`#fff`), 구분선 밝게.

**수정** (global.css):
- `.hsplit-pane / .hsplit-head`: `bg #1e293b`, 본문 `#0f172a`, border `#243044`, 글자 `#e2e8f0`
- `.worker-detail .wd-tasklist th`: `bg #1e293b / color #cbd5e1`
- `.worker-detail .wd-tasklist td`: `border #243044 / color #e2e8f0`
- `.overdue-row`: `bg #3a1a1a / color #fca5a5`
- `.wd-task-mgmt-tag / .wd-task-mgmt-count`: 보라 톤 (`#312e81 / #c4b5fd`) 다크 변형

**기능 변경 없음** — CSS only.

---

## v0.9.7_43 (2026-05-19) — 변경이력 페이지 헤더 타이틀 색

**증상**: `.history-title` (변경 이력 + 아이콘) color `#1e293b` 로 다크 배경에서 안 보임.

**수정**: `html[data-theme="dark"] .history-title { color: #e2e8f0 }` (svg 포함).

**기능 변경 없음** — CSS only.

---

## v0.9.7_42 (2026-05-19) — 상단 헤더 / 푸터 다크 톤

**증상**: 상단 헤더가 라이트 테마의 파란 gradient(`#1e3c72 → #2a5298`) 그대로.

**수정** (global.css):
- 헤더: `linear-gradient(135deg, #0f172a, #1e293b)` + 하단 border `#243044`
- 푸터: `bg #0f172a`, version `#cbd5e1`

**기능 변경 없음** — CSS only.

---

## v0.9.7_41 (2026-05-19) — 분석 페이지 KPI 카드(.pa-kpi) 다크 톤 통일

**증상**: 분석 페이지 상단 7개 KPI 카드(`.pa-kpi`)가 흰 배경(`background: white`)으로 남아 있어 다크 테마에 안 어울림.

**수정** (global.css):
- `.pa-kpi`: `bg #1e293b`, box-shadow 어둡게, `border-left 4px` 유지
- 카드 색: 기본 `#8b5cf6` / success `#22c55e` / warning `#facc15` / danger `#ef4444`
- 라벨 `#94a3b8`, 값 `#f1f5f9`, 보조 `#94a3b8`, 구분점 `#475569`
- danger/warning/success 카드 메인 값과 `.k-has-danger/.k-has-warn` 강조도 다크 톤 적용

**기능 변경 없음** — CSS only.

---

## v0.9.7_40 (2026-05-19) — 상단 stat-card 좌측 색구분선 복원 + 진행중/지연 값 색상

**증상 (다크)**:
- 상단 6개 stat-card 좌측 색구분선이 v0.9.7_30 `border-color: #334155` 일괄 적용으로 사라짐
- `.stat-value` 에 `!important` 가 걸려 있어 진행중(orange)/지연(red) 값 색상 override 가 무시됨

**수정** (global.css):
- `.stat-card` `border-left-width/style: 4px solid !important`
- 변종별 `border-left-color`: 전체 `#8b5cf6` / 완료 `#22c55e` / 진행중 `#facc15` / 지연 `#ef4444` / 평균 `#a855f7` / 사용자 `#22c55e`
- `.stat-card.orange .stat-value`: `#facc15 !important` (노랑)
- `.stat-card.red .stat-value`: `#ef4444 !important` (빨강)
- 기본 stat-value `!important` 제거

**기능 변경 없음** — CSS only.

---

## v0.9.7_39 (2026-05-19) — 마감리스트 외곽선 / 진행률 % 글자색

**증상**: 분석 페이지 마감 리스트 카드의 스크롤 컨테이너(`.pa-due-scroll`)가 `border #eef0f3` (거의 흰색) 으로 다크 위에서 밝게 보임. 또한 진행률 `.pa-pct` 가 `color: #475569` 로 어두움.

**수정** (global.css):
- `.pa-due-scroll`: `border #243044 / bg #0f172a`
- `.pa-due-card .pa-tbl td.col-progress .pa-pct`: `color #e2e8f0`
- `.pa-due-card .pa-tbl td.col-remain`: `color #cbd5e1` (red 클래스는 유지)

**기능 변경 없음** — CSS only.

---

## v0.9.7_38 (2026-05-19) — 분석 테이블 헤더 / 상태·우선순위 범례 다크

**증상**:
- `.pa-tbl thead th` 배경 `#1e293b` 가 본 행(`#0f172a`) 보다 밝아 헤더만 튐
- 상태/우선순위 분포 막대 하단 범례(`완료 840 / 진행중 / 보류 / 미시작`, `높음 / 보통 / 낮음`)가 inline `color: #7f8c8d` 로 어두움

**수정** (global.css):
- `.pa-tbl th / thead th`: `bg #0f172a / color #cbd5e1`
- 분석 카드 내부 inline-styled legend span: `color #cbd5e1` (selector: `.pa-card div[style*="justify-content"] > span`)

**기능 변경 없음** — CSS only.

---

## v0.9.7_37 (2026-05-19) — 다크 카드/테이블 외곽선 톤다운

**증상**: 분석 카드 외곽선 및 행 구분선이 `#334155`(슬레이트-700)로 너무 밝아 시각적으로 튐.

**수정** (global.css):
- `.pa-card / .pa-due-card / .report-card` 외곽선: `#243044` (어두운 슬레이트)
- `.pa-card h4` 헤더 underline 동일
- `.pa-tbl / .data-table / .period-half-table / .history-table / .board-table` 행 구분선: `#243044`

**기능 변경 없음** — CSS only.

---

## v0.9.7_36 (2026-05-19) — 다크 스크롤바 / 기간 네비 버튼

**증상 (다크)**:
- 스크롤바가 라이트 회색 — 다크 톤과 안 맞음
- `.pa-range-nav` `<`/`>`/`이번` 버튼이 inline `bg #fff / color #1e293b` — 다크 배경 위에 흰 박스로 튐
- 라벨 텍스트(`5/17 ~ 5/23`, `06월`) 색 `#475569` — 어두움

**수정** (global.css):
- 전역 `*::-webkit-scrollbar`: track `#0f172a`, thumb `#475569` (hover `#64748b`)
- Firefox: `scrollbar-color: #475569 #0f172a`
- `.pa-range-nav`: `color #cbd5e1`
- `.pa-range-nav button`: `bg #1e293b / color #e2e8f0 / border #334155` (`!important` — 인라인 스타일 override)

**기능 변경 없음** — CSS only.

---

## v0.9.7_35 (2026-05-19) — 어두운 회색 텍스트 다크 가독성 보강

**증상**: 분석 페이지 `.pa-card .stat-row` 라벨/값(`일평균 투입` 634.2h, `피크일 투입` 1247.0h) 글자색이 `#374151 / #2c3e50` 으로 다크 배경에서 거의 안 보임.

**수정** (global.css `v0.9.7_35` 블록) — 동일 어두운 톤(`#374151 / #2c3e50 / #475569`) 사용처 일괄 밝게:
- `.pa-card` 전체 & `.label/.val/.stat-row`: `color #e2e8f0`, val `#f1f5f9`
- `.bar-top-val / .bar-value`: `#cbd5e1`
- `.worker-detail` / `.wd-stat-value` / `.wd-delay-name` / `.workers-page .kpi strong`: `#e2e8f0`
- `.combined-table .ro-text / .assignee-cell .pill`: 밝게
- `.login-card label / .help-hint-body / code`: `#cbd5e1`

**기능 변경 없음** — CSS only.

---

## v0.9.7_34 (2026-05-19) — 게시판 / 변경이력 다크 배경

**증상**: 게시판/변경이력 페이지 테이블 컨테이너(`.board-list-wrap`, `.history-table-wrap`)가 흰 배경(`#fff`)으로 남아 있어 다크 테마에서 이질감.

**수정** (global.css):
- `.board-page / .history-page`: `bg #0f172a / color #e2e8f0`
- `.board-list-wrap / .history-table-wrap`: `bg #0f172a / border #334155`
- `.board-table thead th`: `bg #1e293b / color #cbd5e1`
- `.board-table td`: `bg #0f172a`, hover `#1e293b`, 구분선 `#334155`

**기능 변경 없음** — CSS only.

---

## v0.9.7_33 (2026-05-19) — 다크 테이블 줄무늬 제거 (단일 어두운 배경)

**요청**: 분석 페이지 테이블 행 배경이 두 톤(`#0f172a` / `#172033`)으로 번갈아 보임 → 어두운 단일색으로 통일. 다른 테이블도 동일.

**수정** (global.css):
- `.pa-tbl / .data-table / .period-half-table / .history-table` 다크 — `tr:nth-child(even)` 줄무늬 제거
- 모든 td 배경 `#0f172a` 통일, 구분선 `#334155`, hover `#1e293b`
- `.pa-tbl tr.over` (임박) 만 빨강 톤 유지

**기능 변경 없음** — CSS only.

---

## v0.9.7_32 (2026-05-19) — 분석 페이지 테이블 행 구분 가독성 (리포트 형태 적용)

**증상**: 분석 페이지의 `.pa-tbl` (마감 임박 / 피크 / WBS 등) 행 구분선이 다크 테마에서 거의 안 보임 (`border #1e293b` ≈ 본 surface).

**수정** (global.css `v0.9.7_32` 블록):
- 다크: `.pa-tbl td { border-bottom: 1px solid #334155 }` — 연한 회색톤
- 다크 줄무늬: `.pa-tbl tbody tr:nth-child(even) td { background: #172033 }`
- 다크 hover: `#1e293b`, over(임박) 행 우선순위 유지
- 라이트: 줄무늬 `#fafbfc` + hover `#f1f5f9` — 리포트 페이지와 동일

**기능 변경 없음** — CSS only.

---

## v0.9.7_31 (2026-05-19) — 다크 테마 분석 페이지 적용

**증상**: 리포트 페이지(.reports-page)에는 v0.9.7_30 다크 테마가 적용되었으나, 분석 페이지(.pa-page)는 sticky 헤더(`background #f4f6f9`)와 조회 기간 라벨이 라이트 톤으로 남아 있음.

**수정** (global.css):
- `.pa-page / .workloadContainer`: `bg #0f172a / color #e2e8f0`
- `.pa-sticky-head`: `bg #0f172a / border #1e293b`, 자식 텍스트 `#e2e8f0`
- inline `color:#555` (조회 기간 라벨) → `#cbd5e1` 셀렉터에 `.pa-page` 추가

**기능 변경 없음** — CSS only.

---

## v0.9.7_30 (2026-05-19) — 다크 테마 사이드바 / 대시보드 / 조회기간 가독성

**증상 (다크 테마)**:
- 좌측 세로 사이드바(차트/캘린더/기술자료/사용자/분석/리포트/변경이력/게시판) 및 배경이 라이트 테마 그대로 (흰색)
- 상단 현황정보 카드(stat-card) 주변 배경이 회색(`#f4f6f9`) — 다크 톤과 어울리지 않음
- 리포트/분석 페이지의 "조회 기간:" 라벨과 date input 값이 어두운 배경에 어두운 글씨로 보임

**수정 (global.css 끝부분 v0.9.7_30 블록 추가)**:
- `.app-shell / .app-body / .app-main`: `background #0f172a`
- `.dashboard`: `background #0f172a`
- `.stat-card`: `bg #1e293b / color #e2e8f0`, 라벨/서브 `#94a3b8`, 값 `#f1f5f9`, active outline `#60a5fa`
- `.sidebar`: `bg #0f172a / border #1e293b`
- `.sidebar-item`: 기본 `color #94a3b8`, 호버 `bg #1e293b`, 라벨 `#cbd5e1`
- `.sidebar-item.active`: 기존 blue gradient 유지 (다크에서도 명확)
- `input[type="date"]` (전역 다크): `bg #1e293b / color #e2e8f0 / border #334155 !important`
- ReportsPage / AnalyticsPage 의 inline `color:#555` 라벨 텍스트 → `#cbd5e1` 로 강제

**기능 변경 없음** — CSS only.

---

## v0.9.7_29 (2026-05-19) — 다크 테마 scope 버튼 + MultiPicker 가독성
**증상 (다크 테마)**:
- 분석/리포트 전체/그룹/팀/개인 버튼 배경이 밝음, 활성 표시 약함
- MultiPicker 드롭다운에서 체크박스 옆 라벨 텍스트가 어두워 안 보임 → 정렬 어긋난 것처럼 보임

**수정**:
- `.scope-btn` (비활성): `bg #1e293b / color #cbd5e1`, 호버 `#334155`
- `.scope-btn.active`: `bg #2563eb / color #fff / font-weight 700 / inset 1px ring #60a5fa` — 명확한 활성 표시
- `.cal-scope-btn` 도 동일
- `.multi-picker-item-label`, `.multi-picker-item` `color: #e2e8f0` — 텍스트 가시화

## v0.9.7_28 (2026-05-19) — 우선순위 높음 [중요] 강조 제거
v0.9.7_20~_25 의 우선순위 강조 (A4 [중요] 텍스트 + B4 간트 줄무늬) 전체 제거.
- `TasksPage` 작업명 옆 `<span className="hi-prio-marker">[중요]</span>` 삭제
- `gantt-bar` 의 `hi-prio` 클래스 부여 로직 삭제
- CSS `.hi-prio-marker`, `.gantt-bar.hi-prio` / `::after` 삭제
- 다크 테마 `.hi-prio-marker` 오버라이드도 삭제

## v0.9.7_27 (2026-05-19) — 다크 테마 가독성 보강
**보고된 누락 영역**:
- 작업표 input 텍스트 (작업명/담당자/태그 등) 흐릿함
- 캘린더 셀 작업 텍스트 안 보임
- 분석 페이지 마감 임박 / 피크 부하 표 빈 칸처럼 보임
- 사용자 상세 라벨/값 흐릿
- KB 기술자료 본문 라이트 배경 잔존

**수정 (`html[data-theme="dark"]` 오버라이드 추가)**:
- `.task-table .name-input`, `.ro-text`, td/select — 명시 `color: #e2e8f0 !important`
- 캘린더: `.cal-day`, `.cal-day-num`, `.cal-week`, `.cal-bar`, `.cal-chip-end`, `.cal-more` 다크
- `.pa-tbl` (마감 임박/피크/WBS): 헤더/셀 다크
- `.worker-detail`, `.wd-label/value`, `.wd-stat-card` 다크
- `.kb-detail`, `.kb-article` 본문/사이드/TOC/comment/version 다크
- `.task-link` → `#93c5fd`
- `.stat-card` 색상 (green/orange/red 분기 유지)
- `.pd-row` / `.legend` / `.history-table` / 게시판
- divider 행 `#1e293b`, 흐릿한 회색 텍스트

## v0.9.7_26 (2026-05-19) — 다크 테마 추가
**기능**: 헤더 우측 새 토글 버튼 (🌙 / ☀️) — 클릭으로 라이트/다크 전환.
- `localStorage.pmtool.theme` 에 영속 (재로그인/새로고침 후에도 유지)
- `<html data-theme="dark">` 속성 토글 → CSS 가 색상 자동 swap

**적용 영역**:
- 카드/표면 (report-card / pa-card / stat-card / modal 등)
- 작업표 / 데이터테이블 (헤더, 행, 호버, 선택, sticky 컬럼)
- MultiPicker / ConfirmDialog / AnnouncementModal / TaskModal / HelpHint
- 입력 (input/select/textarea) + date picker `color-scheme: dark`
- 간트 행 / 가로 패널
- 진행률 바 트랙
- 캘린더 셀
- KB/게시판 표면
- `[중요]` 갈색 → 다크 배경용 주황 (`#fb923c`) 으로 톤업

**유지 (테마 무관)**:
- 헤더 그라데이션 (`#1e3c72 → #2a5298`) — 양 테마에서 잘 보임
- 강조 색 (primary 파랑, danger 빨강, warn 주황)
- 진행률 바 fill 색 (HSL gradient)

## v0.9.7_25 (2026-05-18) — [중요] 색 빨강 → 진한 갈색
- `.hi-prio-marker` color: `#dc2626` → `#78350f` (진한 갈색)

## v0.9.7_24 (2026-05-18) — 우선순위 높음 마커 [중요] 텍스트
스티커 이미지 → 단순 텍스트 `[중요]` (빨강 #dc2626, 굵은 800).

## v0.9.7_23 (2026-05-18) — 우선순위 높음 스티커 컴팩트 (가로 1/5)
- 텍스트 "IMPORTANT" → "!" (12px 폭, 약 1/5)
- 스티커 스타일 (주황 배경 + 검정 테두리 + 회전) 그대로 유지
- title 툴팁에 "우선순위: 높음 (IMPORTANT)" 으로 의미 전달

## v0.9.7_22 (2026-05-18) — 우선순위 높음 마커 → IMPORTANT 스티커
- 빨간 ! 원 배지 → 주황 배경 + 검정 테두리 + 검정 굵은 글자 "IMPORTANT"
- 살짝 회전(-6deg) + 미세한 그림자로 스티커 느낌
- CSS-only (이미지 의존 없음, 작은 inline 마커)

## v0.9.7_21 (2026-05-18) — 우선순위 높음 아이콘 🔥 → 빨간 ! 원형 배지
- 작업명 옆 마커를 emoji 🔥 → 빨간 원형 ! 배지로 변경
- `.hi-prio-marker` CSS: 14px 원형, 배경 #dc2626, 흰 굵은 ! 텍스트

## v0.9.7_20 (2026-05-18) — 우선순위 높음 작업 강조 (A4 + B4)
**A4 — 작업명 옆 🔥 아이콘**:
- `task.priority === 'high'` 이고 구분선 아닌 경우 작업명 앞에 🔥 아이콘 표시
- `.hi-prio-marker` 클래스 + 미세 빨간 drop-shadow

**B4 — 간트 바 대각선 줄무늬 + outline**:
- `.gantt-bar.hi-prio` 클래스 추가 시 빨간 outline + 반투명 빨강 대각선 줄무늬 overlay
- `::after` pseudo 로 stripe 적용 → 진행률 색과 충돌 없음
- 줄무늬 옅음 (alpha 0.22) — 시각적 노이즈 최소

## v0.9.7_19 (2026-05-12) — 신규 작업 시작일 기본값 세분화
- 최상위 → 오늘
- 상위 있음 → **max(오늘, 상위.start)**
  - 상위.start ≤ 오늘: 오늘
  - 상위.start > 오늘: 상위.start
- 종료일 = 시작일 + 1
- 적용: `openNewTask`, `addInlineTask`

## v0.9.7_18 (2026-05-12) — 인라인 작업 추가 시 ReferenceError fix
v0.9.7_17 에서 `tomorrowStr` 변수 제거 누락 — 인라인 setState 부분에 stale 참조 남음.
`addInlineTask` 의 optimistic full task 객체도 `startStr` / `endStr` 사용하도록 수정.

## v0.9.7_17 (2026-05-12) — 신규 작업 시작일 기본값 변경
**변경**:
- 상위 작업 있음 → 시작일 = 상위.start
- 최상위 (parentId=null) → 시작일 = 오늘
- 종료일 = 시작일 +1 (기존 동작 유지)

**영향**:
- `openNewTask(parentId)` — 모달 신규 (+ 새 작업 / + 하위로 / + 아래에 → 모달)
- `addInlineTask(parentId, afterId)` — 인라인 추가 (테이블 + 버튼)

## v0.9.7_16 (2026-05-12) — 진행률 바 0%쪽 더 연하게
v0.9.7_15 의 색 농도 범위 조정:
- 0% lightness 90/70 → **96/82** (더 연함)
- 100% lightness 50/40 → 50/37 (거의 유지, 살짝 더 진함)

## v0.9.7_15 (2026-05-12) — 진행률 바 색상 농도 가변 (1% 연한색 → 100% 진한색)
**변경**: `.progress-fill` 의 background 를 `--p` (0~100) CSS 변수 기반 HSL gradient 로 계산.
- 진행률 낮을수록 lightness 높음 (연함)
- 진행률 높을수록 lightness 낮음 (진함)
- `linear-gradient(left, lighter, darker)` 효과 유지

각 진행률 바 사이트에 `style={{ '--p': prog }}` 추가:
- TasksPage / ReportsPage (상세 분석 + 사용자별) / WorkersPage (요약 + 상세)

## v0.9.7_14 (2026-05-12) — 리포트 투입공수: 조직 선택 시 정상기준 = 조직 전체 인원
**문제**: 주별 투입공수 차트에서 조직(그룹/팀) 선택 시 정상투입 기준(50h × N) 의 N 이 "실제 업무 투입된 인원수" 로 잡혀 일부만 일했을 때 capacity 가 작게 표시됨.

**수정**: `otThresholdFor(p)` 가 scope 별로 분기.
- scope='all': 기존 동작 (실제 투입 인원수)
- 그룹/팀/개인 선택: `visibleWorkerIds.size` (선택 범위 전체 멤버 수)

**효과**: 10명 팀에서 5명만 일해도 정상 capacity = 50h × 10 = 500h 로 표시 → 초과 판정 정확.

## v0.9.7_13 (2026-05-12) — MultiPicker 닫기 버튼 한 줄 유지
좁은 너비 picker (작업차트 툴바 내 등) 에서 "닫기" 가 두 줄로 wrap 되는 문제.
- `.multi-picker-actions` `flex-wrap: nowrap`
- 모든 actions 버튼 `white-space: nowrap`, `flex-shrink: 0`
- 닫기 padding 12px → 10px (살짝 좁힘)

## v0.9.7_12 (2026-05-12) — 리포트 페이지 진입 시 디폴트 분석 단위 주별
- `useState<Period>('month')` → `useState<Period>('week')`

## v0.9.7_11 (2026-05-12) — 리포트 그룹/팀 cascade 방어적 동기화
**증상**: 리포트에서 A팀 deselect 후 그 팀 멤버(aa)가 selectedWorkerIds 에서 자동 제거되지 않는 케이스 보고 (분석에서는 정상).

**원인 분석**: 핸들러 (`handleTeamSelectionChange`) 코드는 분석과 byte-identical 이지만, edge case (초기 init 직후 / scope 전환 / 캐시 등) 에서 cascade 가 안 도는 경우 가능.

**수정**: `useEffect` 로 `selectedTeamOrgIds` / `selectedGroupOrgIds` 변경 감지 → `selectedWorkerIds` 중 더 이상 유효하지 않은 (선택 조직 외) 워커 자동 제거 — 핸들러 cascade 의 안전망.

## v0.9.7_10 (2026-05-12) — 사용자별 업무 수행 내역 좌우 1/2 폭 테이블 2개
v0.9.7_9 의 상세 분석 패턴을 "사용자별 업무 수행 내역" 카드에도 동일 적용.
- N명 → 좌 ⌈N/2⌉ + 우 ⌊N/2⌋
- 헤더 라벨 축약 (할당 작업 → 작업, 진행중 → 진행, 총 공수 → 총h, 초과근무(h) → 초과h)
- 평균 진행률 정렬 (flex + minWidth 34px)

## v0.9.7_9 (2026-05-12) — 리포트 상세 분석 좌우 1/2 폭 테이블 2개
**변경**: 카드 레이아웃 → 원본 8컬럼 테이블 복원 + 좌우 분할.
- 기간 N개 → 좌 ⌈N/2⌉ + 우 ⌊N/2⌋ 로 분할 (월별 12 → 6+6, 주별 52 → 26+26)
- 각 테이블 `flex: 1 1 0` 로 1/2 폭
- 헤더 라벨 축약 (`활성 작업` → `활성`, `총 투입(h)` → `총h`, `초과근무(h)` → `초과h`) 으로 좁은 폭 대응
- < 900px 에서는 세로 stack

## v0.9.7_8 (2026-05-12) — 리포트 상세 분석 좌우 2 column 분할
**변경**: `.period-detail-list` 에 CSS multi-column 적용.
- `column-count: 2`, `column-gap: 24px`, `column-rule: 1px solid #e2e8f0`
- `pd-row` 에 `break-inside: avoid` — 행이 컬럼 경계에 잘리지 않음
- 화면 < 900px 에서는 1 column 으로 (반응형)

**효과**: 12 rows → 좌 6 + 우 6 으로 세로 공간 절약. 한 화면에 모든 기간 한눈에 확인.

## v0.9.7_7 (2026-05-12) — 리포트 상세 분석 기간 컬럼 한 줄로
- `pLabel(p)` → `pLabelText(p)` — 주별도 한 줄 `"05.10~05.16"` 표시
- `pd-period` minWidth/maxWidth 80px → 110px (한 줄 들어가도록)

## v0.9.7_6 (2026-05-12) — 리포트 상세 분석 영역 카드 2줄 레이아웃
**변경**: 기존 8컬럼 테이블 → **기간별 2줄 카드** 레이아웃.

각 기간 항목 구조:
```
[기간(좌)] | 활성 · 시작 · 완료 · 인원      (line 1)
           | 총투입 · 초과 · 진행률(bar)    (line 2)
```

장점:
- 좁은 화면에서도 한 줄에 모든 컬럼 강제 표시되지 않음 (가독성)
- 라벨(`활성 5`) 명시로 헤더 의존도 ↓
- 짝수 행 배경(`#fafbfc`) 으로 스캐닝 용이

**영향 파일**: `frontend/src/pages/ReportsPage.tsx`, `frontend/src/styles/global.css` (`period-detail-list` 외)

## v0.9.7_5 (2026-05-12) — 리포트 상세 분석: 진행률 정렬 + 주별 2줄
**1. 평균 진행률 컬럼 정렬**: 50% / 100% 등 자릿수가 달라도 바와 % 텍스트 위치 고정.
- `inline-flex` + `justifyContent: 'flex-end'` 로 우측 정렬
- % 텍스트 `minWidth: 34px, textAlign: right` 로 고정 폭 → 바 위치 안정

**2. 주별 상세 분석 기간 컬럼 2줄 표시**:
- `pLabelText` (한 줄 `"05.10~05.16"`) → `pLabel` (두 줄 `"05.10\n~05.16"`) 변경
- 가로 폭 절약, 가독성 향상

## v0.9.7_4 (2026-05-12) — 변경이력 일시 UTC → 로컬 타임존 표시 (9시간 차 수정)
**원인**: 백엔드 `Instant.toString()` 이 UTC ISO 문자열 (예: `2026-05-12T05:29:33Z`) 반환. 프론트엔드 일시 표시가 단순 문자열 슬라이스 (`replace('T',' ').slice(0,19)`) 만 사용 → UTC 시간을 KST 처럼 표시 → 운영 서버에서 9시간 차 발생.

**수정**: 모든 일시 표시 함수를 `new Date(iso)` 파싱 → 사용자 로컬 타임존 표시로 변경.

**영향 파일**:
- `utils/fmt.ts` 공용 `fmtDateTime(iso, withSeconds)` 추가
- `HistoryPage.tsx` 변경이력 일시
- `ArticlesPage.tsx` KB 게시일/수정일/댓글/버전
- `AttachmentsModal.tsx` 첨부파일 등록일
- `TasksPage.tsx` 스냅샷 생성일

## v0.9.7_3 (2026-05-12) — 리포트 페이지 scope 버튼 색상 통일 (분석 기준)
**원인**: 리포트 페이지의 툴바가 `<div className="toolbar">` 로 감싸져 있어 `.toolbar button:not(.primary):not(.danger):not(.warn)` CSS 가 `.scope-btn` 색상을 override. 분석 페이지는 inline div 라 영향 없음.

**수정**: 리포트 페이지 툴바를 분석 페이지와 동일한 inline `<div style={{...}}>` 로 변경. `.toolbar` 클래스 제거로 scope-btn 본래 색상(active 시 짙은 파랑) 적용.

## v0.9.7_2 (2026-05-12) — MultiPicker 닫기 시점에만 commit (체크박스마다 새로고침 회피)
**문제**: 분석/리포트 페이지의 사용자/조직 MultiPicker 에서 체크박스 토글마다 부모 상태 업데이트 → 페이지 데이터 reload → 새로고침 느낌.

**수정**:
- `MultiPicker` 에 내부 `draft` 상태 추가 — 팝업 열린 동안 변경 누적
- 체크박스 토글 / 전체 선택 / 지우기 는 draft 만 변경
- **닫기 시점**에만 `onChange(draft)` 호출 (부모 한 번 재렌더)
- 닫기 트리거: 닫기 버튼 클릭 / 외부 클릭 / ESC

**UI 변경**:
- 우상단 `×` 닫기 제거
- actions 행에 `닫기` 버튼 추가 (오른쪽 정렬, 강조 색)
- `전체 선택` / `지우기` 버튼은 작게 (`flex: 0 0 auto`)

**효과**: 사용자가 5명 체크 시 reload 5번 → **1번** (닫기 시점). 분석/리포트 페이지 동일 효과 (공용 컴포넌트).

## v0.9.7_1 (2026-05-12) — 마이너 버전 업 · perf 최적화 누적 배포
v0.9.6 누적 perf 최적화를 묶어 v0.9.7 으로 마이너 버전업.

주요 변경 (v0.9.6_81 ~ _93 누적):
- **응답 슬림화**: `/api/tasks?slim=1` — desc/actualHours/completedAt 제외
- **단일 fetch**: TasksPage 3 fetch → 1 fetch (roots 클라이언트 추출)
- **IndexedDB SWR**: 모든 페이지 캐시 hit 즉시 표시 (TasksPage/Analytics/Reports/Calendar/Workers)
  - aux 데이터 (workers/summary/orgs/workload) 도 SWR
  - version 단축 → fresh fetch 불필요 시 skip
  - 데이터 동일 검사 → 재렌더 0
- **useDeferredValue + isComputing**: 무거운 useMemo 차단 우회, placeholder flash 회피
- **LazyMount**: 화면 밖 섹션 마운트 지연 (AnalyticsPage rootStats)
- **Option E 서버 사이드 집계**: `GET /api/analytics/dashboard` (27 KB / 0.85s)
- **AnalyticsPage UI dashboard 치환**: KPI/분포/리스트 카드 dashboard 우선
- **작업표 스크롤 가속**: `content-visibility` / `overscroll-behavior` / OVERSCAN ↑ / SVG culling
- **분석 카드 네비**: ‹ › 이번 버튼 핸들러 안정화

호환성: 기존 API 전부 호환, DB 스키마 변경 없음.

## v0.9.6_93 (2026-05-12) — [perf/work] 작업표 스크롤 가속 (A+B+D+G)
**A. `content-visibility: auto`** (`.task-table tbody tr`)
- 브라우저가 화면 밖 행의 컴포지팅/레이아웃 skip (Chrome 85+)
- `contain-intrinsic-size: 0 26px` (ROW_H) — placeholder 크기로 스크롤바 jitter 방지

**B. `overscroll-behavior: contain`** (`.split-panes .left-pane`, `.right-pane`)
- 스크롤 체이닝 방지 — 행 끝까지 갔을 때 부모 스크롤로 새는 것 방지

**D. OVERSCAN 15 → 30**
- 가상 스크롤 양옆 여유 행 ↑ → 스크롤 시 새 행 그리는 빈도 ↓

**G. SVG 의존선 viewport culling**
- 의존선 양 끝 row 가 모두 가시 범위 밖이면 화살표 생략 (±50 row 여유)
- `useEffect` deps 에 `vRange` 추가 — 스크롤 시 culling 재계산

**R5 검증**: 금지 영역 무관 — CSS + virtual scroll 영역만 변경.

## v0.9.6_92 (2026-05-12) — perf/work 머지 (perf 최적화 master 반영)
perf/work 브랜치의 v0.9.6_81~_91 변경을 master 에 일괄 머지:
- v0.9.6_82 ~ _84: IndexedDB SWR (TasksPage/AnalyticsPage/ReportsPage/CalendarPage/WorkersPage)
- v0.9.6_85 ~ _86: useDeferredValue + computing flag (placeholder flash 회피)
- v0.9.6_87: LazyMount + AnalyticsPage 섹션 분리 (rootStats lazy)
- v0.9.6_88: SWR version 단축 → fresh fetch skip
- v0.9.6_89: Option E — `/api/analytics/dashboard` 서버 사이드 집계 (27 KB / 0.85s)
- v0.9.6_90: aux 데이터 SWR (workers/summary/orgs/workload)
- v0.9.6_91: AnalyticsPage UI dashboard 응답으로 치환

master 의 v0.9.6_81 (분석 카드 네비 버튼 안정화) 도 함께 포함.

## v0.9.6_91 (2026-05-12) — [perf/work] AnalyticsPage UI 를 dashboard 응답으로 치환
**적용 범위**:
- KPI 카드 (이번 주 마감 / 이번 달 마감) → `dashboard.dueWeekKpi` / `dueMonthKpi` 우선
- 작업 상태 분포 / 우선순위 분포 → `dashboard.byStatus` / `byPriority` 우선
- 지연 작업 / 이번주/이번달 업무 리스트 카드 → `dashboard.overdueList` / `dueThisWeek.list` / `dueThisMonth.list` 우선
- 각 항목 dashboard 없으면 로컬 `data` useMemo fallback (graceful degradation)

**dashboard fetch**:
- `useEffect` 로 `scopeWorkerIds` / `weekOffset` / `monthOffset` 변경 시 재호출
- `withAuxSWR` 로 SWR 캐싱 (cache key: workerIds + offsets)

**backend 수정** (`AnalyticsService.dashboard`):
- KPI (`dueWeekKpi`, `dueMonthKpi`) 는 항상 "이번" 기준 (offset 무관) — 상단 대시보드 일관성
- LIST (`dueThisWeek`, `dueThisMonth`) 는 offset 적용

**효과**: dashboard 응답 27 KB 도착 시점에 KPI/분포/리스트 카드 모두 표시 → 무거운 12,900 작업 fetch 완료 전에 페이지 가시화.

## v0.9.6_90 (2026-05-12) — [perf/work] aux 데이터 SWR 캐싱 (두 번째 로딩 깜빡임 제거)
**문제**: tasks 캐시 hit 후에도 보조 데이터 (workers/summary/orgs/workload) 가 늦게 도착 → setState → 재렌더 → "한 번 더 로딩" 느낌.

**수정**:
- `utils/tasksCache.ts` 에 `withAuxSWR(opts)` + `loadAux/saveAux` 추가
- IndexedDB DB 버전 1→2 (objectStore `aux_data` 추가)
- 분석/리포트/캘린더/사용자 페이지의 workers/orgs/summary/workload fetch 를 `withAuxSWR` 로 치환
- fresh 데이터가 캐시와 동일하면 setState skip (재렌더 0)

**효과**: 캐시 hit 시 모든 데이터(tasks + workers + summary + orgs) 가 즉시 표시. 백그라운드 fresh fetch 가 데이터 변경 없으면 추가 재렌더 없음.

## v0.9.6_89 (2026-05-12) — [perf/work] Option E: Analytics 서버 사이드 집계
**구현**: 백엔드에서 분석 대시보드 stats 를 모두 집계한 후 작은 페이로드만 반환.

**신규 API**: `GET /api/analytics/dashboard?workerIds=&weekOffset=&monthOffset=&listLimit=`

응답 구조 (`AnalyticsDashboardDto`):
- 전체/root/leaf 카운트
- `byStatus`, `byPriority` (leaf 분포)
- 지연 총수 + 지연 list (top N)
- `dueWeekKpi` (KPI: 종료일 in 범위) + `dueMonthKpi`
- `dueThisWeek` (overlap 기준) + `dueThisMonth`
- 주/달 범위 일자

**측정 결과 (12,900 작업)**:
- 응답 크기: **27 KB** (vs 기존 4.5 MB tasks fetch — **170배 작음**)
- 응답 시간: **0.85초** (vs 기존 ~3초 — **4배 빠름**)

**구현 파일**:
- 신규: `dto/AnalyticsDashboardDto.java` (record 기반 DTO)
- `service/AnalyticsService.java`: `dashboard()` 메서드 + 헬퍼 (countDueEndInRange, listDueOverlap, listTopN)
- `controller/AnalyticsController.java`: `/dashboard` 엔드포인트
- 프론트엔드: `api/client.ts` `analyticsDashboardApi.get(opts)` 신규

**SQL 구조**:
- 상태/우선순위 분포: `GROUP BY status/priority`
- 카운트: 단일 SUM(CASE WHEN ...) 쿼리
- Top N 리스트: 재귀 CTE 로 root 추적 + LIMIT N
- workerIds 필터: `WHERE t.id IN (SELECT task_id FROM task_assignments WHERE worker_id IN ...)`

**Frontend 통합**: 추가 작업 (다음 step) — AnalyticsPage `data` useMemo 의 KPI/due 부분을 dashboard 응답으로 치환.

## v0.9.6_88 (2026-05-12) — [perf/work] SWR fresh fetch 불필요 시 skip (재렌더 방지)
**문제**: SWR 가 항상 cache hit 후 fresh fetch 도 실행 → 응답 도착 시 setTasks 한 번 더 → 페이지 "재갱신" 느낌. 캐시와 데이터 동일해도 React 재렌더 발생.

**수정**:
1. **version 단축**: cache hit 후 `/api/tasks/version` 만 호출. 캐시 version 과 동일하면 **fresh fetch 자체 skip**.
2. **데이터 동일 검사**: fetch 후에도 캐시와 동일하면 (length + 첫/마지막 id 비교) setTasks skip.

영향:
- `utils/tasksCache.ts` `withTasksSWR` 강화 (분석/리포트/캘린더/사용자 페이지)
- `TasksPage.load()` 직접 캐시 사용 부분도 동일 적용

**효과**: 캐시 hit + 데이터 변경 없음 시 추가 재렌더 0 → 진입 후 자동 "갱신" 사라짐.

## v0.9.6_87 (2026-05-12) — [perf/work] AnalyticsPage 섹션 분리 + LazyMount
**구현**: Option B+C (섹션 분리 + IntersectionObserver lazy 마운트)

1. **LazyMount 컴포넌트 신규** (`components/LazyMount.tsx`)
   - IntersectionObserver 기반, 화면 진입 시 자식 마운트
   - rootMargin 으로 미리 마운트 가능
   - 한 번 마운트되면 unmount 안 함 (스크롤 백 시 깜빡임 방지)

2. **AnalyticsPage `data` useMemo 분리**
   - 무거운 `rootStats` (1000+ root 순회) 를 별도 useMemo 로 추출
   - `rootStatsReady` 플래그로 LazyMount 진입 전까지 계산 skip
   - WBS 최상위 진행 현황 섹션을 LazyMount 로 래핑
   - 화면 진입 전: "계산 중..." 안내, 진입 후: 한 번에 표시

**효과**:
- 첫 paint 까지 무거운 root 순회 (수십~수백 ms) 회피 → 위 KPI/리스트 빠르게 보임
- 스크롤 안 하면 root 통계 영원히 계산 안 됨 (off-screen 비용 0)

## v0.9.6_86 (2026-05-12) — [perf/work] placeholder flash 제거 (부드러운 전환)
**문제**: v0.9.6_85 의 `useDeferredValue` 가 첫 paint 에 빈 stats(0/0/0) 를 잠깐 표시 → flash → 다음 프레임에 실제값으로 갱신. 사용자 거슬림.

**수정**: `isComputing = tasks !== deferredTasks` 체크로 deferred 가 catch-up 중일 때 loading 화면 유지.
- AnalyticsPage / ReportsPage: `if (loading || isComputing) return <Loading />`
- 결과: 로딩 화면 → 한번에 stats 표시 (placeholder 0 노출 없음)

UX 효과:
- 로딩 화면 약간 길어짐 (deferred catch-up 시간 추가)
- 대신 flash 없음 → 깔끔

## v0.9.6_85 (2026-05-12) — [perf/work] cache hit 후 무거운 useMemo 차단 해소
**원인**: 분석/리포트는 `setLoading(false)` 후에도 `data` useMemo 가 12,900 작업으로 1~2초 차단 → 첫 paint 늦음 → 캐시 hit 효과 사라짐.

**수정**:
- AnalyticsPage / ReportsPage: `useDeferredValue(tasks)` 적용 → 첫 paint 는 빈 placeholder 로 즉시, 다음 프레임에서 stats 채워짐
- WorkersPage: SWR 캐싱 추가 (이전 미적용)

## v0.9.6_84 (2026-05-12) — [perf/work] SWR cache hit 시 loading 즉시 해제
**증상**: v0.9.6_83 적용 후 분석/리포트/캘린더에서 cache hit 이 안 보임. 원인은 `setLoading(false)` 가 `await withTasksSWR()` **뒤** 에 위치하여 cache hit `onData` 호출 후에도 페이지가 "로딩 중..." 표시.

**수정**: 3개 페이지 `onData` 콜백에서 `setLoading(false)` 직접 호출 → cache hit 시 즉시 페이지 표시.

## v0.9.6_83 (2026-05-12) — [perf/work] SWR 캐싱 다른 페이지로 확장
v0.9.6_82 의 SWR 캐싱을 다른 페이지에도 적용:
- AnalyticsPage (분석)
- ReportsPage (리포트)
- CalendarPage (캘린더)

공용 헬퍼 `withTasksSWR(opts)` 신규 (`utils/tasksCache.ts`):
- 캐시 hit 시 즉시 onData(cache=true) → 첫 paint 빠름
- 백그라운드 fresh fetch → onData(cache=false)
- 캐시 키: filter+userId, version 비교, TTL 30분

추가로 모든 페이지의 tasksApi.listAll() 호출에 `slim=true` 적용.

**효과**: 분석/리포트/캘린더 두 번째 진입 시 즉시 표시 (TasksPage 와 동일).

## v0.9.6_82 (2026-05-12) — [perf/work] IndexedDB SWR 캐싱
**Task 5**: IndexedDB 기반 stale-while-revalidate.

**효과**:
- 두 번째 진입 시 캐시 hit → **즉시 첫 paint** (네트워크 대기 X)
- 백그라운드에서 fresh fetch 후 갱신 (사용자 모름)
- 캐시 키: filter + userId; TTL 30분 또는 server version 변경 시 stale

**구현**:
- `frontend/src/utils/tasksCache.ts` 신규 (IndexedDB 헬퍼)
- TasksPage `load()`: 캐시 → 즉시 setTasks → fetch → version 비교 → 갱신
- 캐시 무효화: `/api/tasks/version` 으로 서버 변경 감지

**Task 4 (DB 인덱스)**: 현재 인덱스 (`idx_sort`, `idx_dates`, `idx_status_end`, `idx_parent` 등) 이미 잘 구성됨 — EXPLAIN 결과 적절. 신규 인덱스 효과 미미해서 skip.

## v0.9.6_81 (2026-05-12) — 분석 카드 네비 버튼 핸들러 안정화 + perf 작업 시작 마커
**문제**: 분석 페이지 이번주/이번달 카드의 `‹` `›` `이번` 버튼이 일부 동작 안 되는 케이스 보고.
원인: union 타입 `sec.setNavOffset` 사용 + 함수형 setState 조합이 일부 환경에서 unreliable.

**수정**: 핸들러를 `sec.key` 기반 explicit 분기로 단순화. 각 버튼이 `setWeekOffset`/`setMonthOffset` 를 직접 호출. `e.stopPropagation()` 추가.

(perf/work 브랜치도 동일 버전 — master 머지 후 작업 시작 마커였음)

## v0.9.6_80 (2026-05-12) — 재로그인 시 leftover overlay 잔재 정리
**증상**: 재로그인 후 화면이 어둡게(dimmed) 보이는 경우가 있음. 원인은 이전 세션의 modal/overlay 상태 또는 body 잔재 클래스(`col-resizing`)가 정리되지 않은 채 남아 있을 가능성.

**수정**: `Layout.tsx` 의 user 변경 useEffect 에 명시적 정리 추가:
- `setAnnounce(null)` — 이전 announcement 객체 정리
- `setComposerOpen(false)` — composer 모달 정리
- `document.body.classList.remove('col-resizing')` — drag 잔재 클래스 정리
- `document.body.style.cursor = ''` — 커서 잔재 정리

이전과 동일하게 새 사용자의 announcement dismissed 리스트는 localStorage 에서 다시 로드.

## v0.9.6_79 (2026-05-12) — 프로그램 이름 변경: Project Manager → Job Manager
- `Layout.tsx` 상단 헤더 브랜드명
- `LoginPage.tsx` 로그인 화면 제목
- `index.html` 브라우저 탭 title

## v0.9.6_78 (2026-05-12) — 분석 카드 네비게이션 버튼 텍스트 노출 수정
**문제**: v0.9.6_77 의 `‹`/`›`/`이번` 버튼이 안 보임. 원인은 전역 `button { color: white }` 가 inline 흰 배경 버튼에 적용되어 흰 텍스트 → 안 보임.

**수정**: 버튼 inline style 에 `color: '#1e293b'`, 화살표 가독성 위해 `fontSize: 14, fontWeight: 600` 명시.

## v0.9.6_77 (2026-05-12) — 분석 이번주/이번달 업무 카드 prev/next 네비게이션
**기능 추가**:
- 분석 "이번 주 업무" 카드 헤더에 `‹` `›` 버튼 + 주 범위(MM/DD~MM/DD) 표시 → 전 주/다음 주 전환
- "이번 달 업무" 카드 헤더에 `‹` `›` 버튼 + 월 표시(MM월) → 전 달/다음 달 전환
- offset ≠ 0 일 때 "이번" 버튼 추가 — 한 번에 현재로 복귀
- 카드 라벨 동적 변경: "이번 주" / "지난 주" / "다음 주" / "N주 전" 등

**구현**:
- `weekOffset`, `monthOffset` state 추가 (기본 0)
- `data` useMemo 에서 list 카드 범위를 offset 적용해 계산 (KPI 카드는 기존 "이번" 유지)
- 카드 헤더에 nav 컨트롤 인라인 렌더

**영향 파일**: `frontend/src/pages/AnalyticsPage.tsx`

## v0.9.6_76 (2026-05-12) — Reports 투입공수: 범위 밖 공동담당자 시간 제외
**문제**: 개인/팀/그룹 필터 시 task 자체는 좁혀졌지만, task 내 `assignments` 는 공동담당자(범위 밖 인원) 포함된 채로 합산됨 → `hoursPerDay` 와 `workerIds.size` 가 범위 밖 인원까지 포함 → 정상 임계값(50h × 인원) 도 부풀려 임계 초과 안 되는 것처럼 보임.

예: 개인 김노윤 선택 시 김노윤 8h + 박철수 8h 공유 작업 → hoursPerDay=16h, workerIds={김노윤,박철수}, threshold=100h. 김노윤의 실제 50h 한도와 무관하게 표시.

**수정**: 데이터 집계 loop 에서 `assignments` 를 `visibleWorkerIds` 기준으로 필터링.
- 범위 밖 인원의 시간 제외 → hoursPerDay 는 범위 내 인원 시간 합만
- workerIds 도 범위 내 인원만 → threshold = 50h × 범위 내 인원수
- 개인 1명 선택 시 정확히 50h 한도

**영향 파일**: `frontend/src/pages/ReportsPage.tsx`

## v0.9.6_75 (2026-05-12) — Reports 작업 현황 작업당 1버킷 카운팅 (분석 unique 카운트와 일치)
**문제**: v0.9.6_74 에서 막대 위 숫자를 `active+started+completed` 합으로 변경했으나, 한 작업이 시작/완료/활성에 모두 해당하면 중복 카운트되어 분석 페이지의 unique overlap 카운트와 불일치.

**수정**: 작업당 **1버킷 만** 카운트 (중복 제거, 우선순위 완료 > 작업중 > 시작):
- 종료 주차 & status='completed' → 완료
- 시작 주차 & status='not-started' → 시작
- 그 외 overlap 주차 → 작업중

**효과**: 각 기간의 막대 위 총합 = 그 기간 overlap 작업 수 = 분석 페이지 "이번 주/달 업무" 카운트와 일치.

**부가**:
- 차트 범례 "활성 작업" → "작업중"
- 카드 도움말 메시지 새 카운팅 방식 반영
- 막대 hover 툴팁에 "작업당 1버킷, 중복 없음" 명시

## v0.9.6_74 (2026-05-12) — Reports 주별/월별 작업 현황 막대 숫자: 활성→총합
**변경**: Reports 페이지 "${기간} 작업 현황" 차트 막대 위 숫자가 활성(`s.active`) 만 표시되던 것을 활성+시작+완료 **총합** 으로 변경 (막대 자체가 3색 누적이므로 시각적 높이와 일치).
- 툴팁에 활성/시작/완료 내역 함께 표시
- 영향 파일: `frontend/src/pages/ReportsPage.tsx`

## v0.9.6_73 (2026-05-08) — 모달 저장 경로에도 reverse cascade 적용
**문제**: 모달 저장은 `handleSubmitTask` → `tasksApi.update` 경로로 별도 흐름. `patchTask` 의 reverse cascade 사전 확인을 거치지 않아, 모달에서 선행작업 지정 후 저장해도 규칙이 트리거되지 않음.

**수정**:
- `handleSubmitTask` (수정 모드) 에 reverse cascade 사전 확인 추가
- 새 start / 새 predecessors 기준으로 `computeReverseCascadePlan` 실행
- plan 비어있지 않으면 팝업 → 취소 시 `tasksApi.update` 도 호출 안 함
- 확인 시 update + `applyReverseCascadePlan` 실행

**R5 검증**: 직렬 await · DB/권한/순서 무관

## v0.9.6_72 (2026-05-08) — Reverse cascade 팝업 취소 시 모든 변경 abort
**문제**: 팝업이 사용자 변경 적용 **이후** 표시되어, 취소해도 후속작업 변경은 이미 저장됨.

**수정**:
- 팝업을 사용자 변경 **이전**으로 이동 (patchTask, shiftTaskDates 양쪽)
- `confirmReverseCascade(plan)` 헬퍼 — Promise<boolean> 반환
- 취소 시 setTasks/tasksApi.patch/cascade 모두 실행되지 않음 (early return)
- 확인 시 사용자 변경 + cascade 모두 적용
- 팝업 메시지 "취소 시 모든 변경이 적용되지 않습니다" 명시

**R5 검증**: leaf 직렬 await 유지 · DB/권한/순서 무관

## v0.9.6_71 (2026-05-08) — Reverse cascade 사용자 확인 팝업 추가
**기능**:
- 후속작업 시작/선행지정 변경으로 reverse cascade 가 트리거될 때, 영향받는 선행작업 목록을 팝업으로 표시
- 사용자가 "조정" 클릭 시에만 적용; "취소" 시 후속작업 변경만 유지

**구현**:
- `cascadePredecessorsByStartChange` → 3단계 분리:
  1. `computeReverseCascadePlan` — dry-run BFS, plan 계산 (patch 없음)
  2. plan 비어있지 않으면 `ConfirmDialog` 로 변경 요약 표시 (Promise<boolean> wrap)
  3. 확인 시 `applyReverseCascadePlan` — 직렬 patch
- 팝업 메시지: 선행작업명, 원본 일정, 조정 후 일정 표시

**R5 검증**: leaf 직렬 await · 재귀 회피 · DB/권한 무관

## v0.9.6_70 (2026-05-08) — 선행작업 지정 시 reverse cascade + parent predecessor 처리
**문제**:
1. 후속작업의 `predecessors` 지정 시 기존엔 후속을 forward push 했음 (`adjustStartForPredecessors`) — 사용자 요청은 반대 방향(선행 pull-back)
2. 선행작업이 parent 인 경우, 직접 start/end patch 해도 backend 가 자식 기반으로 재계산 → 무시됨

**수정**:
- `patchTask` 의 `predecessors` 변경 → forward push 제거
- 대신 reverse cascade 트리거 (후속 현재 start 기준)
- root 의 새 predecessors override 파라미터 추가 (taskById stale closure 회피)
- `cascadePredecessorsByStartChange` 가 parent predecessor 의 leaf 자손을 직렬 shift (R5 #1/#2 회피)
- parent 의 자손도 로컬 즉시 반영 후 leaf 만 직렬 patch

**R5 검증**: leaf 직렬 await · 재귀 회피 · DB/권한 무관

## v0.9.6_69 (2026-05-08) — 간트 바 이동 시 상위 바 즉시 반응 (UI 반응성 개선)
**문제**: cascade 추가 후 `shiftTaskDates` → leaf 직렬 patch + 양방향 cascade + `await load()` 가 누적되어 부모 바 갱신까지 체감 지연.

**개선**:
- 신규 `applyParentUpdates(res)` 헬퍼 — patch 응답의 `parentUpdates` 를 즉시 setTasks 에 반영 (부모 바 즉시 갱신)
- `shiftTaskDates` leaf patch loop, forward/reverse cascade 모두 적용
- 끝부분 `await load()` → `load()` (background, fire-and-forget) — UI 즉시 반응

**R5 검증**:
- ✅ leaf/cascade patch 직렬 await 유지 (R5 #1/#2)
- ✅ 기능 동작 동일 (parentUpdates 는 backend 가 이미 반환하던 데이터, 무시하던 것을 활용)
- ✅ DB·권한·순서 변경 영향 없음

## v0.9.6_68 (2026-05-08) — FS+0 → FS+1 (1일 간격 유지)
**규칙 변경**: 선행/후속 사이 최소 1일 간격 유지 (전엔 같은 날 허용 FS+0)
- Forward (push 후속): 후속.시작 = 선행.종료 + 1
- Reverse (pull 선행): 선행.종료 = 후속.시작 − 1
- Skip 조건: `선행.종료 + 1 ≤ 후속.시작` 만족 시 변경 없음
- 영향: `cascadeDependentsByEndChange`, `cascadePredecessorsByStartChange`, `adjustStartForPredecessors`

**R5 검증**: 직렬 await · 재귀 회피 · DB/권한/순서 무관

## v0.9.6_67 (2026-05-07) — 선행/후속 cascade 양방향 + FS+0 규칙
**규칙 변경 (FS+1 → FS+0)**:
- 후속.시작 ≥ 선행.종료 (같은 날 허용; 기존 +1day 제약 완화)
- 영향: `cascadeDependentsByEndChange`, `adjustStartForPredecessors`

**Reverse cascade 추가 (역방향)**:
- 후속작업의 시작이 선행작업의 종료보다 앞으로 조정될 경우, 선행작업을 자동으로 앞으로 끌어옴
- 선행.종료 := 후속.시작; 선행.시작 := 선행.시작 - delta (duration 유지)
- transitive: 선행의 선행까지 BFS
- 적용 경로: 인라인 시작일 편집, 간트 바 드래그 (모달 저장 등)

**R5 검증**:
- ✅ 직렬 await (R5 #1/#2 race 회피)
- ✅ 재귀 무한루프 회피 — cascade 내부는 직접 `tasksApi.patch`
- ✅ DB·권한·순서 변경 영향 없음

## v0.9.6_66 (2026-05-07) — 작업 트리 leaf/parent 아이콘 정렬 수정
- `.task-table .leaf-spacer/.indent-spacer` width 14px → 18px (`.toggle` width 와 일치)
- 같은 레벨에서 하위 작업이 있는 행(chevron 18px) 과 없는 행(spacer) 의 작업명 시작 위치 일치

## v0.9.6_65 (2026-05-07) — 선행작업(predecessor) 이동 시 후속작업 자동 cascade
**기능 변경 (master)**:
- 선행작업의 시작/종료가 변경되면 후속작업이 자동으로 따라 이동 (FS+1 규칙)
- 후속작업의 시작일은 항상 선행작업의 종료일 + 1 이상 (이미 만족하면 변경 없음)
- duration 유지 — 후속작업 길이는 보존, 시작일만 앞으로 밀림
- transitive: 후속의 후속까지 BFS 로 cascade
- 적용 범위:
  - 인라인 시작/종료일 편집 (`patchTask` 경유)
  - 간트 바 드래그 / 모달 저장 (`shiftTaskDates` 경유)
  - 선행작업 추가 변경 (`adjustStartForPredecessors` — 기존)

**R5 검증**:
- ✅ 후속 patch 직렬 await (R5 #1/#2 race 회피)
- ✅ patchTask 재진입 회피 — cascade 내부는 직접 `tasksApi.patch` 호출
- ✅ DB·권한·순서 변경 영향 없음

## v0.9.6_64 (2026-05-07) — 변경이력 페이지에 "최상위 루트" 컬럼 추가
- `HistoryPage.tsx`: 작업 # 와 작업명 사이에 "최상위 루트" 컬럼 신설
  - 작업이 루트 자체면 `(자체 루트)` 라벨 (회색 italic) 표시
  - 작업이 삭제됐거나 루트 추적 실패 시 `-` 표시
- 백엔드 `TaskService.getChangeLog`: 페이지 로그의 task → 최상위 루트 매핑을
  단일 재귀 CTE 한 번에 조회 (페이지 한 화면당 LIMIT 20 → 풋프린트 미미)
- DTO: `rootId` / `rootName` 필드 추가

> 메모: master 와 perf/work 가 동시에 build 번호를 진행하므로 충돌 회피 위해
> master 는 _63 을 건너뛰고 _64 로 bump (_63 = perf/work 의 passive scroll 커밋).

## v0.9.6_63 (2026-05-06) — [perf/work] 전역 scroll 리스너 `passive: true`
**브랜치:** `perf/work` — UI 반응성 향상 최소 단위 작업.
- `TasksPage.tsx` 작업 ⋯ 메뉴 popup 외부 스크롤 감지 리스너 → `{ capture: true, passive: true }`
- `RichEditor.tsx` selection-position update 리스너 (scroll/resize) → `passive: true`
- 두 핸들러 모두 `preventDefault()` 호출하지 않으므로 passive 안전, R5 무관.

## v0.9.6_62 (2026-05-06) — v0.9.6_57 기능 회귀 (전체 롤백)
사용자 요청 — _58/_59/_60 변경 모두 체감 이상으로 v0.9.6_57 동작 상태로 회귀.

되돌린 항목:
- _59 검색 debounce 제거 (즉시 반영으로 복귀)
- _59 roots_only 분리 fetch 제거 (load() 내 dual `Promise.all` 복귀)
- _60 useCallback 래퍼 제거 (toggleCollapse / expandAll / collapseAll / openEditTask 일반 함수로)

유지:
- ✅ _50 manualChunks 코드 스플리팅
- ✅ _50 정적 자산 immutable 캐시 (Spring `WebConfig`)
- ✅ _57 의 모든 기능 (스냅샷, 역할 기반 cascade, MultiPicker UX 개선 등)

## v0.9.6_61 (2026-05-06) — v0.9.6_58 변경 surgical revert (체감 회귀 해소)
다음 항목만 되돌림 — 스크롤 시 sticky 깨짐/jank/메모리 부담 의심:
- `.task-table tbody tr { contain: layout paint style }` 제거
- `.task-table tbody { contain: layout paint }` 제거
- `.split-panes .left-pane` / `.right-pane` `will-change: scroll-position` + `contain: paint` 제거
- 가상 스크롤 OVERSCAN 25→**15**, STEP 5 양자화 제거 (기존 동작으로)

유지 (회귀 우려 없는 좋은 변경):
- ✅ _50 정적 자산 immutable 캐시
- ✅ _59 검색 디바운스 (필요 시 추후 단축)
- ✅ _59 roots_only 1회 fetch
- ✅ _60 useCallback prep (toggleCollapse, expandAll, collapseAll, openEditTask)

## v0.9.6_60 (2026-05-06) — TaskRow 추출 사전작업 (Phase 1) + TDZ 핫픽스
### 핫픽스
- handleDelete 의 useCallback deps 가 `collectDescendantsAndLeaves` (line 2262 에서 선언) 를 line 1889 의 deps 배열에서 참조 → TDZ ReferenceError → 페이지 로드 실패
- 수정: handleDelete 는 useCallback 미적용으로 원복 (다른 useCallback 들은 deps 가 안전)


### 정직한 평가
- "TaskRow 추출 + React.memo" 는 290+ 행 JSX + 30+ 부모 closures 가 얽혀 있어 한 세션에 안전 완료가 어려움
- Phase 1 (이번): 핵심 handler 들에 `useCallback` 적용 → 향후 row 컴포넌트가 안정 prop reference 로 memo 작동 가능하도록 사전 정비
- Phase 2 (다음 세션): 별도 파일 `TaskTableRow.tsx` 로 추출, props 인터페이스 정의, 커스텀 비교자

### 이번 변경
- `useCallback`: `toggleCollapse`, `expandAll`, `collapseAll`, `openEditTask`, `handleDelete`
- 다른 핸들러들도 점진 이전 예정 (handleResetBaseline, openAsgnDD, onDragStart, addInlineTask, indent/outdent, patchTask 등)
- 동작 변경 없음. 직접적 perf 효과는 미미하지만 Phase 2 의 토대.

## v0.9.6_59 (2026-05-06) — 차트 추가 성능 개선
### 1. 검색 입력 250ms 디바운스
- 이전: 키 입력마다 즉시 API 재호출(`buildFilter` 변경 → load 트리거)
- 변경: `debouncedSearch` 상태 + 250ms `setTimeout` 으로 합산
- 효과: 빠르게 타이핑해도 API 1번만 호출, 메인스레드 부담 감소

### 2. 모든 root 프로젝트 1회만 fetch
- 이전: 매 filter 변경 시 `tasksApi.listAll(roots_only)` 추가 호출 (메인 + 보조 두 번)
- 변경: 마운트 시 1회만 fetch (`loadAllRoots`), 이후 filter 변경에도 재호출 없음
- 효과: filter 조작 시 API 부하 절반, 응답 시간 단축
- (allRootProjects 는 parent dropdown / hidden roots 패널 용으로, 날짜 필터 영향 받으면 안 됨 → 분리가 맞음)

## v0.9.6_58 (2026-05-06) — 차트 스크롤 성능 개선
### 1. CSS containment / paint 격리
- `.task-table tbody tr` `contain: layout paint style` — 행 단위 reflow/repaint 격리
- `.task-table tbody` `contain: layout paint`
- `.split-panes .left-pane` / `.right-pane` `contain: paint` + `will-change: scroll-position` → GPU 합성 레이어로 분리, 스크롤 시 메인스레드 부담 감소

### 2. 가상 스크롤 setState 빈도 5배 감소
- OVERSCAN 15 → **25** (오프스크린 prebuffer 확대)
- vRange 양자화 STEP=5: 5행 단위로만 setState → 빠른 스크롤 시 React render 횟수 1/5
- 두 곳(스크롤 핸들러 + tree 길이 변경 useEffect) 동기 적용

### 효과
- 1000+ 작업에서 스크롤 시 페이지 노출 매끄러움
- 합성 레이어로 분리되어 다른 영역(toolbar, header) 의 reflow 영향 받지 않음
- 기능 변경 없음 (R5 준수)

## v0.9.6_57 (2026-05-06) — 인라인 "+" 작업 추가 500 에러 수정 + 실패 알림
- **버그 수정**: `POST /api/tasks/reorder` 가 프론트의 배열 본문을 역직렬화 못 해 500 발생
  - `TaskController.reorder` 시그니처: `Map<String, List<...>>` → `Object` 후 List/Map 분기 처리
  - 프론트가 `[{id,sortOrder,parentId}, ...]` 배열로 보내고 있었음 (배포본 v0.9.4_68 부터 잠재 버그)
  - 발현 조건: 형제 작업의 `sort_order` 동률 → 인라인 "+" 시 reorder 호출 → 500 → 작업 추가 실패
  - 운영 사례: "POM-API UI 대응 API 개발" 작업에서 "+" 무반응
- **UX 개선**: `addInlineTask` 실패 시 `console.error` 만 → `alert()` 로 사용자 통보
  - `작업 추가 실패 (HTTP 500)\n<서버 메시지>` 형식

## v0.9.6_56 (2026-05-06) — 리포트 페이지 조회 필터 추가 + 설명 1,500자 알림
- `ReportsPage`: AnalyticsPage 와 동일한 조회 필터 툴바 이식
  - 조회 기간(`taskStartFrom`/`taskStartTo`) — 기본 3개월 전 ~ 미지정
  - scope 버튼: 전체/그룹/팀/개인 (역할별 허용 scope 제한)
  - 그룹/팀/개인 MultiPicker (cascade 선택)
  - 권한별 scope·picker 옵션 + 초기 scope 자동 적용 (admin→all, 그룹장→group, 팀장→team, 일반→personal)
  - localStorage 영속화 prefix `pmtool.reports.` (분석 페이지와 분리)
  - 빈 결과 시에도 툴바 노출 (사용자가 scope 재조정 가능)
- `TaskModal` 설명 1,500자 도달 시 `alert()` 팝업 안내 — 한 번만 표시 (1500 미만으로 줄였다가 다시 도달하면 재노출)

## v0.9.6_55 (2026-05-06) — 작업 모달 설명 영역 확대 + 1,500자 제한
- `TaskModal` 설명 textarea: `rows=2` → `rows=6` (3배 확대), `min-height` 44px → 132px
- `maxLength=1500` 추가 — 한글/영문 모두 1,500자까지 입력
- 라벨 우측에 실시간 글자 수 카운터(`현재/1500`) 표시
- 안내 문구 갱신: "선택" → "선택 · 최대 1,500자"

## v0.9.6_54 (2026-04-30) — 차트 상태 필터: 전체 선택 기본 + 전체 해제 시 빈 결과
- `fStatuses` 초기값: `[]` → **`ALL_STATUSES`** (시작전/진행중/완료/보류 모두)
- 상태 필터를 항상 적용 — 빈 배열일 때 모든 leaf 가 fail → 차트가 빔
- 카드 프리셋 'all' / 'overdue' 핸들러도 `ALL_STATUSES` 로 변경 (기존: `[]`)
- 결과: 사용자가 picker 에서 모두 해제하면 잡 리스트가 0개

## v0.9.6_53 (2026-04-30) — MultiPicker actions 우측 여백
- searchable=false 인 picker(예: 상태 picker) 에서 actions 행("전체 선택" 등) 과 X 닫기 버튼이 겹치던 문제
- `.multi-picker-actions` padding `0 6px 4px` → `4px 28px 4px 6px` (우측 여백 28px)
- 결과: 어떤 picker 든 X 가 actions 행 위에 깔끔하게 표시

## v0.9.6_52 (2026-04-30) — MultiPicker X 버튼 정리 + 분석 로딩 오류
### 1. MultiPicker 닫기 X 개선
- 18×18, 원형 hover, 색상/배경 차분히 정리
- `.multi-picker-search` 우측 여백(28px) 추가 → 검색창과 X 가 더 이상 겹치지 않음

### 2. 분석 페이지 로딩 오류 수정 (TDZ ReferenceError)
- 원인: 역할 기반 init `useEffect` 의 deps `[..., groupRootOrgId, descendantOrgIds]` 가 두 변수 선언 이전에 평가되어 ReferenceError → 페이지 로딩 실패
- 수정: useEffect 위치를 `groupRootOrgId` useMemo 정의 이후로 이동 (캘린더와 동일 패턴)

## v0.9.6_51 (2026-04-30) — 차트 scope 비어있을 때 빈 결과
- 이전: 'personal'/'team'/'group' scope 에서 선택값이 0개면 `presetFilteredTasks` (전체) 를 반환 → 사용자가 모두 해제했는데 모든 작업 노출
- 변경: 비어있으면 `[]` 반환 → 차트가 비어 있음 (예상 동작)
- 'all' scope 는 그대로 전체 표시

## v0.9.6_50 (2026-04-30) — 페이지 로딩 속도 개선
### 1. 정적 자산 immutable 캐시 (1년)
- `WebConfig.addResourceHandlers()` 추가
- `/assets/**` (vite 해시 파일명) 에 `Cache-Control: max-age=31536000, immutable`
- 재방문 시 디스크 캐시에서 즉시 로드 (네트워크 0)
- index.html 은 캐시 안 함(빌드마다 자동 갱신)

### 2. Vite 청크 분리 강화
- 신규 청크: `mermaid`, `cytoscape`, `katex`, `axios`, `zustand`
- 한 페이지에서만 쓰던 무거운 라이브러리가 다른 페이지 진입 시 더 이상 다운로드되지 않음
- ArticlesPage 진입 시만 mermaid/cytoscape 받고, TasksPage 는 받지 않음
- chunkSizeWarningLimit 500→700 (의도된 큰 청크 경고 완화)

### 영향
- 첫 진입: 청크 분리로 초기 페이지 다운로드량 감소
- 재방문/재로딩: immutable 캐시로 거의 즉시 표시
- 페이지 전환: 이미 받은 공용 청크 재사용

## v0.9.6_49 (2026-04-30) — 로그인 cascade 초기 선택 — 하위까지 전체 채움
세 페이지(차트/캘린더/분석) 동일 정책:
- **그룹장**: 소속 그룹 + 그 산하 모든 팀 + 모든 워커 자동 선택
- **팀장**: 소속 그룹 + 자기 팀 + 그 팀의 모든 워커 자동 선택
- **팀원**: 소속 그룹 + 자기 팀 + 본인만 선택
- **관리자**: 변경 없음

이전(v0.9.6_47): 팀장 worker 비움, 그룹장 team/worker 비움 → 사용자 spec("이하 팀/팀원 모두 선택") 불충족
- effect: orgs / workers 로드 완료 대기 후 cascade 계산 → 권한 범위 전체 펼쳐 표시
- 사용자가 deselect 가능

## v0.9.6_48 (2026-04-30) — MultiPicker 라벨/카운트 정확도 + 닫기 X + 단위
### 1. 라벨 카운트 정확도 (off-by-one 해소)
- 이전: `selected.length` (state 기준) → 옵션에 보이지 않는 stale ID 도 포함되어 +1 오차
- 변경: `selectedOptions.length` (실제 보이는 매칭 수) 기준
- 1개일 때 "OOO 외 1개" → **"OOO"** (이름만)
- N개일 때 "OOO 외 (N-1)단위"

### 2. 단위 prop `unit` 추가 (기본 "개")
- 사용자 picker(workers) 에 `unit="명"` 적용 → "이상호 외 4명" 처럼 표시
- 차트/캘린더/분석 personal scope picker 모두 적용

### 3. 팝업 우측 상단 닫기 X 버튼
- `.multi-picker-close` (22×22, hover 회색) — 클릭 시 팝업 닫음

## v0.9.6_47 (2026-04-30) — 로그인 시 cascade 초기 선택 정책 통일
세 페이지(차트/캘린더/분석) 모두 동일한 정책:
- **그룹장**: 그룹만 선택 (groupIds=[group root], team=[], worker=[])
- **팀장**: 그룹 + 팀 선택 (groupIds=[group root], teamIds=[user.orgId], worker=[])
- **팀원**: 그룹 + 팀 + 본인 선택 (groupIds=[group root], teamIds=[user.orgId], workerIds=[user.id])
- **관리자**: 변경 없음 (자유 선택)

이전: 일관성 부족(팀장 workerIds 자동 채움, 그룹장 team/worker 채움 등) → 사용자 spec 에 맞춰 정리

## v0.9.6_46 (2026-04-30) — 차트 toolbar 비관리자 stale localStorage 강제 리셋
- 원인: TasksPage 의 chartScope*Ids 가 로그인 시 권한 검증 없이 localStorage 의 stale 값을 그대로 사용 → 팀원(이상호) 로그인인데 "이상호 외 1개" 같은 잘못된 다중 선택 노출
- 수정: 신규 effect `chartScopeRoleApplied` (one-shot ref) — orgs 로드 완료 + user 준비 시 1회 실행
  - 그룹장: chartScopeGroupIds=[자기 그룹 root], chartScopeTeamIds=[user.orgId], chartScopeWorkerIds=[user.id]
  - 팀장: chartScopeGroupIds=[], chartScopeTeamIds=[user.orgId], chartScopeWorkerIds=[user.id]
  - 팀원: chartScopeGroupIds=[], chartScopeTeamIds=[], chartScopeWorkerIds=[user.id]
  - 관리자: 변경 없음
- 그룹 root 탐색은 orgs 의 parentId 체인을 따라 root 직전 노드 식별

## v0.9.6_45 (2026-04-30) — "더보기" 기준을 toolbar 선택 인원 전체로
- 이전: 로그인 본인(currentUser)만 기준
- 변경: chartScope 별 toolbar 선택값을 사용
  - personal: chartScopeWorkerIds (선택된 사용자들)
  - team: chartScopeTeamIds 의 자손 org → 그 org 의 모든 워커
  - group: chartScopeGroupIds 의 자손 org → 그 org 의 모든 워커
  - all 또는 선택 비어있음 → 로그인 본인
- tooltip 갱신: "툴바에서 선택된 인원(전체/그룹/팀/개인)이 root 또는 leaf 로 포함된 프로젝트의 모든 항목 보기"

## v0.9.6_44 (2026-04-30) — 캘린더/분석 비관리자 로그인 시 stale localStorage 강제 리셋
- 원인: `initialScopeApplied` 가 localStorage 'scope' 존재 여부로 결정되어, 이전 세션(예: 관리자) 의 stale `selectedWorkerIds`/`selectedTeamOrgIds`/`selectedGroupOrgIds` 가 새 사용자(팀원 등) 에게 그대로 노출 ("1개 선택" 인데 picker 옵션엔 본인밖에 없어 빈 라벨 표시)
- 수정: 항상 첫 진입 시 init 효과를 실행하고, **비관리자**는 권한 범위 외 selection 을 강제로 본인 기준으로 리셋
  - 그룹장: 자기 그룹/팀/계정만
  - 팀장: 자기 팀/계정만, group 비움
  - 팀원: 자기 자신만, group/team 비움
- 관리자만 localStorage scope 우선 (자유 선택 유지)

## v0.9.6_43 (2026-04-30) — 캘린더 로딩 오류 수정 (TDZ)
- v0.9.6_40 에서 추가한 역할 기반 init useEffect 의 deps 배열 `[..., groupRootOrgId]` 가 `groupRootOrgId` 선언 전에 평가되어 TDZ ReferenceError 발생 → 캘린더 페이지 로딩 실패
- useEffect 위치를 `groupRootOrgId` useMemo 정의 이후로 이동 (`allowedScopes`/`orgById`/`descendantOrgIds`/`groupRootOrgId` 다음)
- 동작 변경 없음

## v0.9.6_42 (2026-04-30) — "더보기" 라벨로 정리
- 차트 toolbar 체크박스 라벨: "본인 포함 프로젝트 전체" → **"더보기"**
- tooltip: "본인이 root 또는 leaf 로 포함된 프로젝트의 모든 항목 보기"
- 기능 동일 (root·leaf 어디든 본인 담당 작업이 있으면 그 root 의 전체 트리 노출)

## v0.9.6_41 (2026-04-30) — "본인 포함 프로젝트 전체" 라벨 정리
- 차트 toolbar 체크박스 라벨: "내 업무 포함 프로젝트" → **"본인 포함 프로젝트 전체"**
- title tooltip: "본인이 포함된 프로젝트(root)의 모든 항목(자손 포함) 보기"
- 동작 변경 없음 (라벨/문구만)

## v0.9.6_40 (2026-04-30) — 권한별 보기/편집 정책 정비
### 분석/캘린더 — 보기 범위 권한별 제한
- 로그인 시 역할에 따라 scope + 기본 선택값 자동 설정 (1회)
  - 관리자 → 전체
  - 그룹장 → 그룹 (자기 그룹 자동 선택, 그룹 picker 에 자기 그룹만)
  - 팀장 → 팀 (자기 팀 자동 선택, 팀 picker 에 자기 팀만)
  - 팀원 → 개인 (자기 자신만, 타인 선택 불가)
- scope 버튼: 권한 허용 항목만 노출 (`allowedScopes` 필터)
- picker 옵션: 권한 범위 밖 옵션 숨김 (`*ForRole` 메모)

### 차트 — 편집 권한 정책 변경
- `editableWorkerIds`:
  - 관리자/그룹장/팀장 → null (모든 업무 편집 가능)
  - 팀원 → 본인만 (조상 체인 검사로 root 담당이면 자손까지 자동 편집 가능)
- 결과: "root 담당자는 하위 모두 수정, 그 외는 본인만, 팀장 이상은 모든 업무 편집" 정책 충족

### 차트 — "내 업무 포함 프로젝트" 토글
- 본인이 어디든 담당으로 들어간 root 프로젝트 + 모든 자손을 함께 노출
- chartScope 보다 우선 적용
- localStorage 영속(`pmtool.tasks.showMyProjects`)

## v0.9.6_39 (2026-04-30) — 캘린더/분석 scope picker 동작을 차트와 동일화
- 캘린더/분석에 있던 "scope 가 비어 있으면 본인 조직/계정으로 자동 재채움" useEffect 제거
- 결과: 차트와 동일하게 사용자가 모두 해제하면 빈 상태 유지
- localStorage 영속분만 초기 로드에 적용
- 차트 / 캘린더 / 분석 세 페이지의 선택/해제 UX 완전 일치

## v0.9.6_38 (2026-04-30) — 캘린더/분석 scope picker 계층 cascade
### 캘린더
- `handleGroupSelectionChange`, `handleTeamSelectionChange` 적용
- 그룹 체크 → 하위 팀 + 멤버 자동 추가, 해제 → 자동 제거
- 팀 체크/해제 → 산하 멤버 자동 add/remove

### 분석
- 단일 select(`SearchableSelect`) → **`MultiPicker`** (체크박스 복수)
- 상태: `selectedGroupOrgId/...` → `selectedGroupOrgIds/...` (배열, 단일값 키 자동 마이그레이션)
- 동일 cascade 핸들러 적용
- `teamOrgs`, `filteredWorkers`, `scopeWorkerIds` 모두 배열 기반 합집합 계산

### 결과
- 차트 / 캘린더 / 분석 세 페이지 모두 동일한 다중 선택 + 계층 cascade UX

## v0.9.6_37 (2026-04-29) — 차트 scope MultiPicker 계층 cascade
- 그룹 체크 → 그 그룹의 하위 팀(`chartScopeTeamIds`) + 그 산하 모든 워커(`chartScopeWorkerIds`) 자동 추가
- 그룹 체크 해제 → 동일 범위 자동 제거
- 팀 체크/해제 → 그 팀 산하 워커도 자동 add/remove
- `handleGroupSelectionChange`, `handleTeamSelectionChange` 헬퍼로 양방향 cascade 처리

## v0.9.6_36 (2026-04-29) — 스냅샷 다이얼로그 한글화 + 관리자 전용
- 다이얼로그 버튼: `Save/Cancel/Delete` → **저장/취소/삭제**
- 스냅샷 toolbar 영역 (Save Snapshot, Snapshots, 배지) 전체를 `effectiveRole === 'admin'` 일 때만 노출
- 비관리자는 UI 자체가 안 보이고 API 도 호출 불가
  - (서버 측 권한 가드는 추후 권장 — 현재는 클라이언트 측 가시성만)

## v0.9.6_35 (2026-04-29) — Snapshot 영문/한글 정리
- 버튼명만 영문 유지: **Save Snapshot / Snapshots / Snapshot: name / Save / Cancel / Delete**
- 그 외 라벨/안내/타이틀/툴팁/배지 모두 한글:
  - 드롭다운 제목: 스냅샷 목록 / 라이브 (현재) / 저장된 스냅샷이 없습니다
  - 다이얼로그 타이틀: 스냅샷 보관 / 스냅샷 삭제 / 알림 / 오류
  - 메시지: "보관할 스냅샷 이름을 입력하세요." / "이 스냅샷을 삭제하시겠습니까?" / "스냅샷 보관 완료" 등
  - 배지: 스냅샷

## v0.9.6_34 (2026-04-29) — Snapshot 마무리 다듬기
### 1. 백엔드 500 에러 수정
- `task_snapshots.milestone/is_divider` (TINYINT) 가 JDBC 에서 Boolean 으로 반환되어 `(Number)` 캐스팅 실패
- `asBool(Object)` 헬퍼로 Boolean/Number 모두 안전 처리

### 2. 버튼 룩 정리
- "📦 보관"/"📋 스냅샷" → 일반 toolbar 버튼 스타일 (`Lock` 아이콘 + 텍스트)
- 라벨 영문 변경: **Save Snapshot / Snapshots / Snapshot / Live (current)** 등

### 3. 내부 모달 (window.alert/prompt/confirm 제거)
- 신규 컴포넌트 `PromptDialog`, `AlertDialog`
- 보관 입력, 에러 알림, 삭제 확인 모두 통일된 in-page 모달
- 스타일: `.pmt-modal*` (TaskModal 톤과 유사)

## v0.9.6_33 (2026-04-29) — 데이터 스냅샷(보관) 기능
### DB 스키마 추가
- `snapshots` (id, name, description, created_at, created_by, task_count)
- `task_snapshots` (snapshot_id+task_id 복합 PK, tasks 의 모든 필드 미러)
- `assignment_snapshots` (snapshot_id+task_id+worker_id 복합 PK)
- 마이그레이션: `migrations/v0.9.6_snapshots.sql` (idempotent)
- `snapshots` 삭제 시 자식 테이블 ON DELETE CASCADE

### 백엔드
- 신규 `SnapshotService` / `SnapshotController`
  - `POST /api/snapshots` — 현재 tasks/assignments 통째 복제 (INSERT ... SELECT)
  - `GET /api/snapshots` — 목록 (최신순)
  - `GET /api/snapshots/{id}/tasks` — 스냅샷 시점 tasks + assignments
  - `DELETE /api/snapshots/{id}`

### 프론트엔드
- 차트 toolbar 에 "📦 보관" 버튼 + "📋 스냅샷 (N)" 드롭다운
- 드롭다운: 라이브 / 스냅샷 목록(이름·생성시각·건수·🗑)
- 스냅샷 선택 시 read-only 모드:
  - `editableTaskIds = ∅` → 인라인 편집 모두 차단
  - "새 작업"/"내보내기"/"가져오기" 버튼 disabled
  - 라이브 reload 차단 (`load()` 가 activeSnapshotId 검사)
  - 우측에 "🔒 스냅샷" 배지 노출
- "라이브" 클릭 시 정상 모드 복귀 (재로드)

### API client
- `snapshotsApi` 추가 (list / create / getTasks / remove)

### 운영 배포 시 주의
- 스키마 변경 동반 → `python deploy_update.py --migrate migrations/v0.9.6_snapshots.sql`

## v0.9.6_32 (2026-04-29) — 사용자 picker 축소 + 완료 숨기기 제거
### 1. 차트/캘린더 scope picker 박스 폭 1/2
- 차트: 그룹 220→110, 팀 240→120, 개인 260→130
- 캘린더: 그룹 200→100, 팀 220→110, 개인 240→120
- 모두 `showClear={false}` 로 "지우기" 버튼 비활성

### 2. "완료 숨기기" 제거
- 상태 필터 (`fStatuses`) 의 "완료" 제외 선택과 기능 중복 → UI/state/로직 모두 제거
- 카드 프리셋(`view=*`) 핸들러도 setFHideCompleted 호출 제거

## v0.9.6_31 (2026-04-29) — 상태 picker 추가 정리
- `MultiPicker` 새 prop: `showClear` (기본 true), `popoverWidth`
- 차트 상태 picker 적용:
  - 라벨 "모든 상태" → **"상태"** (placeholder/emptyLabel)
  - "지우기" 버튼 비활성 (`showClear={false}`) — 전체 해제로 갈음
  - 펼친 팝업 너비 240 → **120 (1/2)**

## v0.9.6_30 (2026-04-29) — 모든 상태 박스 폭 축소
- `MultiPicker` 모든 상태 width 150 → 75 (1/2)
- 펼친 팝업은 여전히 min-width 240 으로 보장
- 기능 변경 없음 (R5 준수)

## v0.9.6_29 (2026-04-29) — 상태 필터 복수 선택
- `MultiPicker` 를 generic 으로 확장 (`number | string` value 지원)
- 기존 단일 select "모든 상태" → MultiPicker 로 교체 (체크박스, 검색 비활성)
- 상태 state: `fStatus: string` → `fStatuses: TaskStatus[]` 로 변경
- 필터 매칭: `fStatuses.includes(t.status)` (복수 OR)
- 카드 프리셋(진행중/지연/완료) 도 새 배열 형태로 호환
- 기능 변경 없음 (R5 준수)

## v0.9.6_28 (2026-04-29) — 모든 상태 필터 클라이언트 후처리로 정상화
- 원인: API 의 `status` 필터가 ancestor/descendant include 정책과 충돌해, 매칭과 무관한 작업이 함께 노출
- 수정: `status` API 필터 제거 → `dateScopedTasks` 메모에서 leaf 자체 status 기준으로 매칭
  - 시작·종료 검색과 동일 로직 (매칭 leaf + 그 모든 조상만 keep)
  - 마일스톤·구분선은 통과
- 효과: "진행중" / "완료" 등 선택 시 그 leaf 와 그것을 가진 root/중간부모만 정확히 표시

## v0.9.6_27 (2026-04-29) — 차트/캘린더 scope 드롭다운 → 체크박스 복수 선택
### 신규 컴포넌트 `MultiPicker`
- 검색 가능한 체크박스 리스트 + 전체선택/지우기 액션
- 선택 1개 → 라벨 표기, 2개 이상 → "이름 외 N개"
- 외부 클릭으로 닫힘, 키워드 검색 지원

### 적용 위치
- TasksPage 차트 toolbar — 그룹/팀/개인 선택 모두 복수 가능
- CalendarPage scope toolbar — 동일

### 상태/영속화
- 단일값 키(예: `chartGroupId`) → 배열 키(`chartGroupIds`) 로 마이그레이션 (기존 값이 있으면 1회 변환 후 정리)
- localStorage 영속화 유지

### 필터 로직
- scopedTasks / scopeWorkerIds — 선택된 모든 그룹/팀의 자손 org 합집합으로 계산
- 그룹 다중 선택 시 팀 dropdown 도 합집합으로 확장, 팀 다중 → 개인도 동일

## v0.9.6_26 (2026-04-29) — 간트 진행률·담당자 라벨 위치 보정
- `.gantt-pct` 위치 `right: -30px` → `left: calc(100% + 4px)` 로 변경
- 이전: 긴 담당자 이름이 추가될 때 텍스트가 좌측으로 자라 바를 덮어 겹침
- 변경: 텍스트가 항상 바의 오른쪽 끝부터 시작해 우측으로 확장 → 바 위 겹침 해소
- top-parent / parent 변형도 동일 적용

## v0.9.6_25 (2026-04-29) — 간트 바 진행률 옆 담당자 표시
- `.gantt-pct` 옆에 `· 이름1, 이름2…` 형태로 담당자 노출 (`.gantt-assignee`)
- 담당자 없는 작업은 변화 없음
- CSS: 회색(#64748b), font-weight 500, 좌측 여백 3px

## v0.9.6_24 (2026-04-29) — 상위숨기기 leaf 판정 정확도 개선
- 이전: leaf 여부를 필터 거친 `arr` 의 자식 카운트로 판정 → 완료숨기기/scope/날짜 등으로 자식이 일시적으로 빠진 parent 가 leaf 로 오판되어 평면 결과에 노출 (예: AMS서비스팀 + 완료숨기기 시 [부산 사하구] 잘못 표시)
- 변경: 원본 `tasks` (API 전체 응답) 에서 부모 ID 집합을 만들어 판정 → DB 에 자식 1개라도 있으면 leaf 가 아님
- 영향 범위: 상위 숨기기 ON 모드만. 다른 동작은 무관

## v0.9.6_23 (2026-04-29) — 시작/종료 검색 범위 = leaf 기준 + 조상만 동반
- 이전: 날짜 범위 밖 leaf 가 부모(범위 안) 의 descendant 로 끌려와 노출
- 변경: 클라이언트에서 leaf 자체의 날짜만 평가
  - leaf start ∈ [fStartFrom, fStartTo] 그리고 leaf end ∈ [fEndFrom, fEndTo] 모두 만족해야 매칭
  - 매칭 leaf 의 모든 조상(root + 중간 부모) 만 동반 노출
  - 매칭 leaf 가 없는 root 는 표시 안 됨
- 시작/종료 두 검색 모두 동일 로직 적용
- 마일스톤/구분선은 leaf 판정에서 항상 통과

## v0.9.6_22 (2026-04-29) — 상위 숨기기 시 leaf 순서 = 트리 DFS 순서 유지
- 이전: 평면화된 leaf 들이 `sortOrder` → `id` 로 재정렬되어 다른 프로젝트 leaf 가 섞임
- 변경: `buildTree` 로 트리 DFS 순서를 1회 계산 → 그 순서대로 leaf 추출 + 인덱스를 sortOrder 로 부여
- 결과: "상위 숨기기" 미체크 상태에서 보이던 leaf 의 위→아래 순서가 평면 모드에서도 동일하게 유지 (같은 프로젝트 leaf 끼리 모여 보임)
- 기능 변경 없음 (R5 준수) — 표시 순서 보정만

## v0.9.6_21 (2026-04-29) — 토글 필터 클라이언트 후처리 + 완료숨기기 정상화
### 변경
- 4개 체크박스(완료숨기기 / 지연만 / 마일스톤만 / 상위숨기기) 를 **클라이언트 후처리** 로 통일
  - 이전: 일부는 API 의 `hide_completed/overdue/milestone` 으로 전달 → 백엔드 ancestor/descendant include 정책과 충돌해 완료숨기기 시 일부 행이 그대로 남던 버그
  - 변경: API 에서 제거, `finalTasks` 메모에서 순서대로 적용
    1. 마일스톤만 → 2. 지연만 → 3. 완료숨기기(progress≥100 || status=completed 제거) → 4. 상위숨기기(자식 있는 작업 제외 + 평면화)
- "상위숨기기 + 완료숨기기" 조합도 정상 동작 (먼저 완료 leaf 가 빠지고, 자식 카운트 재계산 후 부모 제거 판정)

## v0.9.6_20 (2026-04-29) — 상위숨기기 시 접기/펼치기 비활성
- `fHideParents` 활성 시 toolbar 의 접기/펼치기 버튼 disabled
- title tooltip 으로 비활성 사유 안내

## v0.9.6_19 (2026-04-29) — 접기/펼치기 동작 복구
- 원인: tree memo 가 chartScope!='all' 일 때 collapsed 를 빈 Set 으로 강제 override → 사용자의 collapse 토글이 무시됨
- 수정: tree 는 항상 실제 collapsed 상태 사용
- 자동 펼침은 chartScope/하위선택 **변경 시점에만 1회** 실행 (scopedTasks 의존성 제거 → 사용자 수동 토글과 충돌 안 함)

## v0.9.6_18 (2026-04-29) — 상위 작업 dropdown 누락 수정
- 원인: `parentCandidates` 가 `tasks.filter(parentId==null)` 만 사용 → 시작일 필터(기본 3개월) 로 인해 일부 root 가 화면 task 목록에 빠지면 dropdown 에서도 누락
- 수정: `allRootProjects` (roots_only API 결과) 와 합쳐 dedup 으로 모든 root 를 표시
- 현재 parentId 도 두 소스 모두에서 검색해 누락 방지

## v0.9.6_17 (2026-04-29) — 상위(root + 중간부모) 숨기기 토글
- 차트 필터바에 `상위 숨기기` 체크박스 추가 (`fHideParents`, localStorage 영속)
- ON 시: 자식이 있는 작업(root + 중간 부모) 모두 숨기고 **leaf 만 평면 리스트** 로 표시
- 마일스톤·구분선도 표시에서 제외
- chartScope 와 무관하게 항상 사용 가능 (전체/그룹/팀/개인 모두)

## v0.9.6_16 (2026-04-29) — scope 시 중간 부모도 그대로 표시
- 이전(v0.9.6_15): matched leaf 의 parentId 를 root 로 reparent → 정보 왜곡
- 수정: 중간 부모를 모두 keep 셋에 포함, parentId 변형 없이 원래 트리 구조 그대로 보존
- root 자동 펼침 동작은 유지

## v0.9.6_15 (2026-04-29) — scope 시 leaf 트리 노출 + start_from 복구
### 1. start_from 동작 복구
- v0.9.6_14 의 start_from 자동 해제 롤백 — 기본 3개월 시작일 필터 정상 적용

### 2. 차트 scope(그룹/팀/개인) — 매칭 leaf 가 안 보이던 버그 수정
- 원인: 중간 부모를 숨기면서 leaf 의 `parentId` 가 keep 셋에 없어 트리가 끊기고 leaf 가 렌더 안 됨
- 수정: matched leaf 의 `parentId` 를 root.id 로 **reparent** 해 트리 연결 보존
- 추가: scope 활성 시 root 자동 펼침 (collapsed=∅) — leaf 가 즉시 보이도록

## v0.9.6_14 (rolled back)
- 결함으로 v0.9.6_15 에서 롤백.

## v0.9.6_13 (2026-04-29) — 차트 툴바 입력/버튼 크기 통일
- `.filter-bar` 내 select / input[date] / 검색 / 버튼 모두 height 26px, font 12px, padding/radius 통일
- 날짜 input 의 작은 사이즈를 cal-scope 버튼/드롭다운(26px) 기준으로 정렬
- 체크박스 14×14, separator 22px 로 균형 조정
- 기능 변경 없음 (R5 준수)

## v0.9.6_12 (2026-04-29) — 차트 툴바 정리
- 필터 바 순서 변경: **검색 → 전체/그룹/팀/개인 → 모든 상태** → 날짜 범위 → 체크박스
- "모든 우선순위", "담당자 전체" 드롭다운 제거 (state 는 보존하되 UI 만 제거)
- 기능 변경 없음 (R5 준수)

## v0.9.6_11 (2026-04-29) — 신규 기본 1일 + 기간 자동갱신 + 차트 scope 필터
### 1. 신규 작업 기본 기간 1일
- `TaskModal` 신규 생성 시 default end = start = 오늘 (이전: 다음날)
- 사용하지 않게 된 `tomorrow()` 제거

### 2. 차트 기간 컬럼 자동 갱신
- `col-dur` 입력 (uncontrolled defaultValue) 가 종료일 외부 변경에도 즉시 반영되도록 `key={task.id-start-end}` 추가 → 변경 시 remount

### 3. 차트 toolbar scope 필터 (전체/그룹/팀/개인)
- 분석 페이지와 동일 UI: 4-버튼 + 선택 dropdown
- 정책: 매칭(담당자가 선택 범위 내)되는 leaf + 그 root 만 표시
  - 사용자가 "포함된 작업의 전체 트리"가 아닌 **매칭 + root** 만 노출
  - 중간 부모/형제/관련없는 leaf 는 숨김
- localStorage 영속화 (`pmtool.tasks.chartScope/chartGroupId/chartTeamId/chartWorkerId`)
- 그룹 선택 시 팀 dropdown 은 그 하위만, 팀/그룹 선택 시 개인 dropdown 도 그 범위 내 인원만 (분석 페이지 정책과 동일)

### 기능 변경 없음 (R5 준수)

## v0.9.6_10 (2026-04-28) — 기간 정렬 키 종료일로 변경
- 담당작업 리스트 정렬에서 "기간" 컬럼은 종료일 기준 (이전: 시작일)
- 기능 변경 없음 (R5 준수)

## v0.9.6_9 (2026-04-28) — 담당작업 리스트 컬럼 정렬
- WorkersPage 담당 작업 표 헤더 클릭 시 정렬 (오름차순 → 내림차순 토글)
- 정렬 가능 컬럼: 프로젝트 / 작업명 / 담당자 / 기간(시작일) / 작업일(평일수) / 작업시간(h/일×평일) / 진행률 / 상태
- 활성 컬럼에 ▲/▼ 아이콘 표시
- 기능 변경 없음 (R5 준수)

## v0.9.6_8 (2026-04-28) — 운영 배포
- 0.9.6_1 이후 누적 변경분(0.9.6_2 ~ 0.9.6_8) 운영 반영
  - `_2` 차트 ⋯ 메뉴 hover→click
  - `_3` task_progress_history 60일 보관 + 자동 삭제 (TaskHistoryRetentionJob)
  - `_4` 부모 progress/status 자동 집계 + Analytics 이번 주/달 overlap 기준
  - `_5` KPI 카드 가변 폰트 + 리스트 ? 설명 동기화
  - `_6` KPI 카드 → "이번 주/달 마감" 종료일 기준
  - `_7` 담당자 업무현황 (관리 N) 부가 표기
  - `_8` 담당작업 리스트 (M) 태그 + 카운트 포맷
- 스키마 변경 없음 (`task_progress_history` 테이블 기존 그대로)
- 배포 후 자동 backfill 권장: `POST /api/tasks/recalc-parents` (부모 progress 정상화)
 — 담당작업 리스트에 (M) 태그 + 카운트 포맷 변경
- 담당 작업 리스트에 leaf + 관리(부모) 작업을 합본으로 표시 (`assignedListAll`)
- 관리 작업의 작업명 앞에 보라색 `(M)` 태그 (`.wd-task-mgmt-tag`)
- 헤더 "담당 작업 (975)" 옆에 보라색 `(관리 25)` 카운트 추가
- 업무 현황 4개 카드 표기 변경: `(25 관리업무 수)` → **`(관리 25)`**
- 통계(stats) 산정은 기존 leaf 기준 유지 — 관리 카운트만 부가 표시
- 기능 변경 없음 (R5 준수)

## v0.9.6_7 (2026-04-28) — 담당자 업무 현황: "(관리업무 수)" 추가
- 차트의 leaf 외 모든 작업(=root + 중간 부모)을 **관리 업무** 로 정의
- `WorkersPage` 담당자 상세 → 업무 현황 4개 카드(전체할당/진행중/완료/지연) 의 숫자 뒤에 `(N 관리업무 수)` 회색 부가 표기
- 신규 메모 `assignedManagementTasks` (해당 담당자에게 할당된 부모 작업 필터)
- stats 에 `mgmtTotal/mgmtInProg/mgmtDone/mgmtOverdue` 추가
- CSS `.wd-stat-mgmt` (11px, 회색) 추가
- 기능 변경 없음 (R5 준수)

## v0.9.6_6 (2026-04-28) — KPI 카드 "이번 주 마감" / "이번 달 마감" 으로 분리
- KPI 카드 라벨 변경: 이번 주 업무 → **이번 주 마감**, 이번 달 업무 → **이번 달 마감**
- 산출 기준 변경 (KPI 카드만): 종료일이 이번 주(일~토) / 이번 달(1일~말일) 범위 내
  - `endsInRange(t, sMs, eMs)` 헬퍼 추가
- HelpHint 설명도 위 기준으로 업데이트
- 하단 리스트 카드(이번 주 업무 / 이번 달 업무) 는 기존 overlap 기준 유지 → 진행 중인 모든 작업 표시
- 기능 변경 없음 (R5 준수)

## v0.9.6_5 (2026-04-28) — KPI 카드 가변 폰트 + 리스트 카드 ?설명 동기화
### 1. KPI 카드 폰트 가변 — 한 줄 유지
- `.pa-kpi` container query (`container-type: inline-size`)
- `.pa-kpi .k-value`: `clamp(15px, 2.0cqw + 12px, 26px)` — 카드 폭에 따라 자동 축소
- `.pa-kpi .k-row`: `flex-wrap: nowrap` + `min-width: 0` + `overflow: hidden`
- 미지원 브라우저 fallback: `@media` width breakpoint (1400/1200) 기반 사이즈 다운
- "이번 달 업무 - 28/75 완료/세부업무" 등이 더 이상 줄바꿈 안 함

### 2. 리스트 카드(이번 주/이번 달) ? 설명을 overlap 기준으로 변경
- 이전: "종료일이 오늘부터 7일/30일 이내"
- 변경: "작업 수행 기간(start ~ end)이 이번 주(일~토) / 이번 달 과 겹치는 업무"
- KPI 카드 HelpHint 와 일관성 확보

### 기능 변경 없음 (R5 준수)

## v0.9.6_4 (2026-04-28) — 부모 progress/status 자동 집계 + 이번주/이번달 overlap
### 1. 부모 작업 progress/status DB 자동 재계산
- 신규 `recalculateParentProgress(taskId)` — 부모 → 조부모 체인을 따라 leaf 자손 progress 평균을 부모 DB 에 저장
- status: avg≥100→completed, avg>0→in-progress, else→not-started
- 호출 지점: `create` / `update` / `patch` / `delete` 후 (직렬 — R5 #1·#2 race 방지)
- delete 후 자손이 모두 사라진 부모는 0% / not-started 로 정리 (`recalcParentProgressFromParent`)
- 기존 누적 stale 데이터 정리용 관리자 backfill 엔드포인트 추가:
  - `POST /api/tasks/recalc-parents` (body: `{"authRole":"admin"}`)
- 효과: scope 필터로 자식이 화면에서 제외되어도 root DB 값이 정확하므로 "지연 작업" 등에서 잘못 분류되지 않음 (예: 신한울원전 케이스 해소)

### 2. 분석 — 이번 주/이번 달 overlap 기준
- 기존: 종료일이 오늘+7일/+30일 이내
- 변경: **작업 수행 기간(start~end)이 이번 주(일~토) / 이번 달(1일~말일) 과 겹치는 작업**
- HelpHint 산출방식 설명도 같이 수정

## v0.9.6_3 (2026-04-28) — 변경이력 보관 60일 + 자동 삭제
### task_progress_history 보관 정책
- 신규 컴포넌트 `TaskHistoryRetentionJob`
  - 기동 시 1회 + 매일 03:10 KST cron 으로 60일 초과 행 일괄 삭제
  - `pmtool.history.retentionDays` 프로퍼티로 조정 가능 (기본 60)
- `TaskProgressHistoryRepository` 에 `deleteByChangedAtBefore(cutoff)` 추가 (벌크 delete, @Modifying/@Transactional)
- 운영 영향 없음: 스키마 변경 없음(기존 `task_progress_history` 테이블 그대로), 자동 정리만 추가

## v0.9.6_2 (2026-04-28) — 차트 ⋯ 메뉴 hover → click 으로 변경
- `TaskRowMenu` 의 mouseenter/mouseleave 자동 펼침/지연 닫기 제거
- 클릭으로만 토글 (외부 클릭/스크롤로 닫힘 동작은 유지)
- 사용하지 않게 된 `scheduleClose` 헬퍼 정리
- 기능 변경 없음 (R5 준수)

## v0.9.6_1 (2026-04-28) — 마이너 버전업 + 운영 배포
- 0.9.5 → 0.9.6 마이너 버전업
- 누적 변경분 운영 반영 (캘린더 기능군 / 차트 기간 편집 / 간트 z-index / 분석·캘린더 계층 필터·영속화 등)
- 스키마 변경 없음 → 데이터 보존 배포

## v0.9.5_49 (2026-04-27) — 완료처리: 클릭일의 달력일 위치 기반 진행률
### 공식 변경
- 기존: 평일(workday) 기준 → 주말 포함 룰 때문에 사용자 직관과 불일치
- 변경: **달력일(calendar day) 기준** 위치 / 전체 기간 × 100
- 시작/종료/기간 변경 없음
- 기준일에 따라 status 자동:
  - 기준일 ≥ 종료일 → progress=100, status='completed'
  - 시작일 ≤ 기준일 < 종료일 → 비율 계산, status='in-progress'
  - 기준일 < 시작일 → progress=0, status='not-started'
- 과거/오늘/미래 구분 없이 동일 룰 — 클릭한 날짜만 기준
- 예 (1~10일 기간):
  - 클릭=2일 → 2/10=20% (진행중)
  - 클릭=9일 → 9/10=90% (진행중)
  - 클릭=10일 → 10/10=100% (완료)

### chip 완료 표시도 동일 기준
- `completedThroughDate` 가 progress(%) 를 달력일 위치로 환산해 chip 완료 경계 산출
- 진행률 70% / 10일 작업 → 7일째 까지 완료 (8~10일은 미완료 표시 유지)

### 기능 변경 없음 (R5 준수)

## v0.9.5_48 (2026-04-27) — 완료처리 기준 = 클릭한 chip 의 날짜
### 클릭한 날짜가 진행률 계산 기준
- 기존: 항상 "오늘" 기준 → 미래 chip 클릭 시도 0% 처리됨
- 변경: 클릭한 chip 의 날짜를 `detailClickDate` 상태로 저장하고 완료처리 시 해당 날짜를 기준으로 계산
- 공식 (기준일 = refISO):
  - refISO ≥ 종료일 → progress=100, status='completed'
  - 시작일 ≤ refISO < 종료일 → progress = round(start..refISO 평일 / 총 평일 × 100)
  - refISO < 시작일 → progress=0
- 예: 10평일 작업, 미래 chip(7일차) 클릭 후 완료처리 → 70% 진행률
- 작업 상세 팝업에 "선택일" 라인 추가로 어떤 기준 적용되는지 노출
- 모든 닫기/취소/수정 액션에서 `detailClickDate` 도 같이 초기화

### 기능 변경 없음 (R5 준수)

## v0.9.5_47 (2026-04-27) — 완료처리 정밀도/미래 작업/담당자 툴팁
### 1. `completedThroughDate` 정밀도 보정
- `Math.floor` → `Math.round`. 짧은 작업의 라운딩 손실로 첫날도 미완료로 보이던 문제 해결
- progress < 100 일 때 done==total 로 라운딩되는 경우 `done = total - 1` 로 cap → 미완료 잔여 일자가 미래에 그대로 보존 (이후 일자가 잘못 완료 표시되던 버그 수정)

### 2. 완료처리 — 미래 작업도 동일 로직 적용
- 오늘 < 시작일 케이스에서 알림 차단 제거
- progress = 0 (수행 평일 없음), status='not-started' 으로 처리
- 시작/종료 포함 모든 시점에서 동일 공식 적용

### 3. 캘린더 chip 툴팁에 담당자 추가
- `tooltipFor` 가 `담당자: 이름1 (Nh/일), 이름2…` 라인을 포함

### 기능 변경 없음 (R5 준수)

## v0.9.5_46 (2026-04-27) — 완료처리 진행률만 갱신 + 완료일 취소선
### 1. 완료처리 동작 재정의 (날짜 변경 없음)
- 오늘 ≥ 종료일 → progress=100, status='completed'
- 시작일 ≤ 오늘 < 종료일 → progress = round(start..today 평일 / 총 평일 × 100), status='in-progress'
  - 예: 10평일 작업, 오늘이 5일차 → 50%
  - 예: 10평일 작업, 오늘이 10일차(=종료일) → 100% + 완료
- 오늘 < 시작일 → 알림 후 변경 없음
- start / end 는 절대 수정하지 않음

### 2. 캘린더 chip — 완료된 날짜는 작업명에 취소선
- `.cal-bar-label-name.done { text-decoration: line-through }` 추가
- 진행률 기반 완료일(`completedThroughDate`) 이전(포함) 일자의 chip 작업명에 취소선 적용

### 기능 변경 없음 (R5 준수)

## v0.9.5_45 (2026-04-27) — 완료처리 동작 단순화
- 완료처리 = 항상 progress=100, status='completed'
- 종료일이 오늘 이후면 오늘로 단축 (당일까지 수행한 것으로 처리)
- 시작일이 오늘 이후면 시작일도 오늘로 당김 (start ≤ end 보장)
- 시작 전 작업이라도 완료처리 가능 (이전: 알림 후 차단)
- 기능 변경 없음 (R5 준수) — 단일 patch

## v0.9.5_44 (2026-04-27) — 간트 z-index/캘린더 진행률·완료처리·정렬
### 1. 간트차트: 주말 cell + 월 1일/오늘 겹침 시 배경이 바를 덮는 버그 수정
- `.gantt-grid-col.first-of-month` / `.is-today` 의 `z-index: 5` 제거 → 배경(주말 cream 등)이 자연스럽게 바 아래로
- 구분선/오늘 좌측선은 `::before` 가상 요소로 z-index 6 에 분리 그려서 바 위에 유지
- 결과: 주말+월 1일이 겹치는 셀(예: 11/1 일요일)에서도 바 색상/내용이 정상 노출

### 2. 캘린더 chip 종료일 우측 정렬
- `.cal-bar-label` 을 flex 로 전환 → 잡명은 좌측(ellipsis), 종료일(`~MM-DD`)은 우측 고정
- "+N개 더보기" 팝오버와 동일한 레이아웃

### 3. 캘린더 일별 chip 상태 — 진행률 반영
- 신규 헬퍼 `completedThroughDate(task)` — `start + (총 평일 × progress/100) 평일` 후 날짜
- chip 의 그날짜가 ≤ 완료일 이면 `'completed'` 상태(녹색)로 표시
- 진행률 50% 면 일정의 앞 절반은 완료, 뒷 절반은 진행중/지연 등 기본 상태로 분리 표시

### 4. 캘린더 작업 상세 — "완료처리" 버튼
- 좌측 녹색 버튼 추가
- 동작:
  - 오늘 ≥ 종료일 → progress=100, status='completed'
  - 오늘 < 종료일 → progress = round(start..today 평일 / start..end 평일 × 100), status='in-progress'
  - 오늘 < 시작일 → 경고 후 무시
- 처리 후 `load()` 로 즉시 반영

### 기능 변경 없음 (R5 준수)
- 권한/병렬화/DB 호출 영향 없음 — UI/렌더 + 단일 patch

## v0.9.5_43 (2026-04-27) — 간트차트 월 구분선 정렬
- 원인: `.gantt-hcell` 의 `box-sizing` 미설정(기본 content-box) → `first-of-month` 의 `border-left:1px` 가 셀 폭을 1px 넓힘 → 그 이후 셀이 1px 씩 우측으로 밀려, 본문 grid-col(`left: i*cellPx`) 과 헤더 위치가 어긋남 (다음 달 1일 부근에서 누적된 차이가 시각적으로 드러남)
- 수정: `.gantt-hcell { box-sizing: border-box }` — border-left 가 width 안쪽으로 계산되어 누적 오프셋 제거
- 결과: 10/1, 11/1 등 모든 월 구분선이 본문 grid-col 과 정확히 정렬
- 기능 변경 없음 (R5 준수)

## v0.9.5_42 (2026-04-27) — 캘린더/분석 범위 필터: 계층 필터 + 영속화
### 1. 캘린더 (`CalendarPage`)
- 그룹 선택 → 팀 dropdown 은 그 그룹의 하위 팀만, 미선택 시 전체 팀
- 팀(또는 그룹) 선택 → 개인 dropdown 은 그 범위 내 인원만
- scope / 그룹 / 팀 / 개인 선택값 `localStorage('pmtool.calendar.*')` 에 영속화 — 페이지 재진입·로그아웃 후에도 유지
- 영속값이 있으면 역할 기반 기본 scope 자동 설정을 건너뜀

### 2. 분석 (`AnalyticsPage`)
- 동일 정책: 그룹 선택 시 팀 목록 = 그 그룹 하위, 팀/그룹 선택 시 개인 목록 = 그 범위 인원
- `localStorage('pmtool.analytics.*')` 영속화

### 기능 변경 없음 (R5 준수)
- 권한/병렬화/DB 호출 영향 없음 — UI 필터링 + 클라이언트 영속화 추가만

## v0.9.5_41 (2026-04-27) — 월별 휠 이동 1달 → 2주
- 월 보기 그리드를 **롤링 5주 윈도우** 로 변경 (앵커 주를 가운데 3번째 주로 배치)
- 휠 동작: `viewMode==='month'` → 앵커 ±14일 (2주 단위 슬라이딩)
- 좌/우 chevron 버튼은 기존대로 1달 단위 이동 유지 (앵커 = 그 달 1일 → 1일이 가운데 주에 위치)
- 기능 변경 없음 (R5 준수)

## v0.9.5_40 (2026-04-27) — 캘린더 폰트 -1, 월 5 lane, 주 줄간격 +
- 폰트 -1: weekhead 13→12, day-num 12→11, chip 12.5→11.5, 더보기 11.5→10.5
- 월 보기 lane 4 → 5 (`MAX_LANES_MONTH=5`), 더보기 위치 102→122, rowMinHeight 124→144
- 주 보기 LANE_HEIGHT 분리: `LANE_HEIGHT_WEEK=22` (월 20 유지) — 주 보기만 줄간격 여유
- 주 보기 더보기 위치 22+25×22 으로 보정
- 기능 변경 없음 (R5 준수)

## v0.9.5_39 (2026-04-27) — 주 보기 lane 25 + chip 폰트 +1
- `MAX_LANES_WEEK` 20 → 25 (주 보기 일별 표시 lane 수)
- `.cal-bar` (잡 chip) 11.5 → 12.5px
- `.cal-more.cal-more-week` 위치 22+25×20 으로 보정
- 기능 변경 없음 (R5 준수)

## v0.9.5_38 (2026-04-27) — 캘린더 수정 즉시 반영
- `onSubmitTask` 가 부분 응답으로 state merge 만 하던 것 → API 호출 후 `load()` 재실행으로 전체 동기화
- 부모 날짜 재계산·assignments·진행률 등 서버 측 변경분이 새로고침 없이 즉시 반영
- 기능 변경 없음 (R5 준수)

## v0.9.5_37 (2026-04-27) — 상태 pill 크기 통일 + 캘린더 수정 버그
### 1. 차트 상태 pill — root/leaf 동일 크기
- 기존: root 는 `.status-pill` (padding 2px 10px), leaf 는 `.status-pill-wrap` (select 포함, 더 넓음)
- 통일: 양쪽 모두 `min-width: 60px`, `padding: 2px 8px` 로 폭 일치, `box-sizing: border-box`
- `.status-pill-select { width: auto }` 로 select 자체 폭 통제

### 2. 캘린더 작업 수정 → 신규 생성되는 버그 수정
- 원인: `onSubmitTask` 가 `payload.id` 로 신규/수정 판단했으나, TaskModal 의 onSubmit 페이로드에는 id 가 없음 → 항상 신규 분기
- 수정: `editingTask?.id ?? payload.id` 로 판정 (TasksPage 와 동일 패턴)

### 기능 변경 없음 (R5 준수)

## v0.9.5_36 (2026-04-27) — 캘린더 5주 고정 + 폰트 +1
### 1. 월별 보기 5주(35칸) 고정
- 기존 6주(42칸) → 5주(35칸)
- 6주에 걸친 달은 첫 주(이전 달 끝)를 1주 뒤로 당겨 마지막 날까지 35칸 안에 표시
- `rowMinHeight` 124px (헤더22 + 4 lane×20 + 더보기 + 여백)

### 2. 캘린더 폰트 +1
- `.cal-weekhead-cell` 12 → 13
- `.cal-day-num` 11 → 12
- `.cal-bar` (chip) 10.5 → 11.5, 높이 16 → 18
- `.cal-more` (+N 더보기) 10.5 → 11.5
- `LANE_HEIGHT` 18 → 20 (chip 18 + gap 2)
- 월 보기 더보기 위치 top 94 → 102, 주 보기 top 22+20×18 → 22+20×20

### 기능 변경 없음 (R5 준수)
- 권한/병렬화/DB 호출 영향 없음 — 순수 렌더 레이어

## v0.9.5_35 (2026-04-27) — 주말 표시/통계 규칙 변경 + 주 보기 +N 더보기 위치 수정
### 1. 주말 포함 규칙 변경 (`utils/workdays.ts`)
- 신규 `isCountedDay(date, start, end)` 헬퍼
- 평일은 항상 카운트
- 주말 cell 은 다음 조건일 때만 카운트:
  - 시작일(=토 또는 일) 본인
  - 종료일(=토 또는 일) 본인
  - 시작일이 토 → 다음날(일) 도 포함
  - 종료일이 일 → 직전(토) 도 포함
- 시작일~종료일 사이 그 외 주말은 제외
- `weekdaysBetween` / `addWeekdays` 모두 위 규칙 사용 (통계·차트 기간·캘린더 chip·자동 종료일 동일 기준)

### 2. CalendarPage chip 렌더링도 동일 규칙 적용
- 월/주 보기 chip 렌더 + overflow 카운트 모두 `isCountedDay` 로 판정

### 3. 주 보기 "+N개 더보기" 위치 버그 수정
- `.cal-day .cal-more` (top:94px, 월 전용) specificity 가 `.cal-more-week` 보다 높아서 주 보기에서 위치가 어긋남
- `.cal-day .cal-more.cal-more-week` 로 specificity 동등화 → 정상적으로 lane 20 아래 위치

### 기능 변경 없음 (R5 준수)
- 권한/병렬화/DB 호출 영향 없음 — 순수 렌더/계산 레이어

## v0.9.5_34 (2026-04-27) — 차트/모달 기간 편집 가능 + 하위 최대 종료일 검증
### 1. 차트(TasksPage) 기간 컬럼 편집 가능
- 기존: 읽기 전용 (`5일` 표시만)
- 변경: 입력 가능한 number input — Enter 또는 blur 시 시작일 기준으로 종료일 재계산
- root/parent 잡: 하위 작업의 최대 종료일보다 짧게 설정 시 alert + 원복
- 마일스톤·시작일 없음·권한 없음일 때 disabled

### 2. TaskModal 기간 입력 — 하위 검증 추가
- `maxDescendantEnd` prop 추가
- 기간 입력 시 계산된 종료일이 하위 최대 종료일보다 빠르면 alert + 무시

### 3. workdays.ts 공용 함수 추가
- `addWeekdays(start, n)` — 시작일 + n평일 후 종료일 ('YYYY-MM-DD')
- TasksPage / TaskModal 둘 다 사용

### 기능 변경 없음 (R5 준수)
- 권한/병렬화/DB 호출 영향 없음 — 단일 patch 호출, 직렬

## v0.9.5_33 (2026-04-27) — "+N개 더보기" 팝오버 종료일 표시
- 캘린더 더보기 팝오버의 잡 항목 우측에 종료일(MM-DD) 추가
- `.cal-pop-name` flex 1 + `.cal-pop-end` 우측 정렬 (회색, tabular-nums)
- 기능 변경 없음 (R5 준수)

## v0.9.5_32 (2026-04-27) — 캘린더 single-day chip 전환 + 주말 제외 + 종료일 표시
### 표시 방식 변경
- **multi-day 가로막대 → 일자별 single-day chip**: 같은 작업이 여러 날에 걸쳐도 각 날짜별 독립 chip 으로 렌더
- **주말(토/일) chip 비표시**: 작업 기간에 주말이 포함되어도 토·일 cell 에는 chip 미렌더 (overflow `+N 더보기` 카운트도 제외)
- **chip 스타일 변경**:
  - 배경색 제거 (transparent)
  - 좌측 세로 막대(border-left, 상태 색상) 유지
  - hover 시 옅은 회색 배경
- **잡 이름 뒤 종료일(MM-DD) 표시**: `잡이름 ~MM-DD` 형식, 흐린 회색

### CSS 추가
- `.cal-chip { background: transparent !important; ... }`
- `.cal-chip-end { color: #94a3b8; ... }`

### 기능 변경 없음 (R5 준수)
- 권한/병렬화/DB 호출 영향 없음 — 순수 렌더 레이어

## v0.9.5_31 (2026-04-27) — 캘린더 빈 lane 우선 채움
### 일자별 빈자리 충전 로직
- 기존: 멀티데이 lane 이 4개를 초과한 작업은 모두 "+N개 더보기" 로 숨김 → 같은 주 다른 날에 빈 lane 이 있어도 표시 안 됨
- 변경:
  1. 1차로 multi-day bar 를 greedy 로 lane 0..3 에 배정 (변경 없음)
  2. 2차로 overflow 된 작업을 **일자별 빈 lane** 에 single-day chip 으로 채움
  3. 채울 자리가 없는 일자만 `dayHiddenCount` 증가 → "+N개 더보기" 표시
- 효과: 사용자 첨부 케이스에서 11일에 빈 lane 2개가 있으면 "+3 더보기" 가 "+1 더보기" 로 줄고 2개 작업이 그 자리에 표시됨

### 기능 변경 없음 (R5 준수)
- 권한/병렬화/DB 호출 영향 없음 — 순수 렌더 패킹 알고리즘 변경

## v0.9.5_30 (2026-04-27) — 캘린더 툴팁에 root 잡 이름 표시
### 캘린더 마우스오버 툴팁 강화
- `CalendarPage` 에 `tooltipFor(task)` 헬퍼 추가 — 조상 체인의 root 잡 이름을 `[root]` 형태로 첫 줄에 표시
- 월간 멀티데이 바, 주간 멀티데이 바, "+N개 더보기" 팝오버 항목 모두 동일 툴팁 사용
- 툴팁 형식:
  ```
  [루트 잡 이름]
  ◆ 잡 이름 (마일스톤이면 ◆)
  YYYY-MM-DD ~ YYYY-MM-DD
  ```
- root === 본인 인 경우 첫 줄 생략

### 기능 변경 없음 (R5 준수)
- 권한/병렬화/DB 호출 순서 영향 없음 — 순수 렌더 레이어

## v0.9.5_29 (2026-04-24) — DatePopover 기간 하이라이트 + 차트 기간 컬럼 + 자동 종료일
### 1. DatePopover 작업 기간 시각화
- `DatePopover` 에 `rangeStart`/`rangeEnd` props 추가
- 시작일과 종료일은 진한 파랑 (`#93c5fd`), 사이 기간은 옅은 파랑 (`#dbeafe`) 으로 강조
- `DateCell` 에서 `task.start`/`task.end` 를 그대로 전달 → 어느 셀을 열어도 작업 전체 기간이 한 눈에 보임
### 2. 작업 차트 "기간" 컬럼 신설
- 시작일 앞에 신규 컬럼 `col-dur` (기본 너비 60px) — 평일 기준 일수 (`weekdaysBetween(start, end)`) `{N}일`
- 우측 정렬 + tabular-nums + 툴팁 "평일 기준(주말 제외) 기간"
### 3. TaskModal 자동 종료일 산정
- 시작일/종료일 옆에 **기간(평일) 입력란** 추가
- 숫자 입력 → 시작일에서 N개 평일이 되는 날을 자동 계산해 `end` 채움 (주말 자동 건너뜀)
- 마일스톤이거나 시작일 비어 있으면 비활성

## v0.9.5_28 (2026-04-24) — 주 보기 multi-day bar + 사이드바 메뉴 정리
### 캘린더
- 주 보기에서도 **multi-day(연속 일자) 작업을 가로 막대**로 표시 (월 보기와 동일 lane overlay 시스템 사용)
  - `MAX_LANES_WEEK = 20` — 주 보기 lane 수
  - `MAX_LANES_MONTH = 4` — 월 보기 그대로
  - 일별 초과 시 "+N개 더보기" 팝오버 동일하게 동작
- 휠 네비게이션 단순화: 주 보기 컬럼 내부 스크롤 양보 로직 제거 (이제 컬럼 자체 스크롤 없음, grid-week 레벨에서 스크롤)
### 사이드바 메뉴
- 캘린더 아이콘 위치 이동: 게시판 아래 → **차트(작업) 다음**
- "작업" 라벨 → **"차트"** 로 변경 (title 도 "작업 차트 / 간트" 로 보강)

## v0.9.5_27 (2026-04-24) — 캘린더 주 보기 20개 한도 + 휠 네비게이션
- 주 보기: 컬럼별 **최대 20개** 노출, 초과 시 "+N개 더보기" (월 보기와 동일 팝오버 사용)
- 휠 네비게이션 주 보기에도 적용 — 위→이전주, 아래→다음주
- 컬럼 내부 스크롤이 끝나기 전에는 휠을 컬럼에 양보 (스크롤 → 도달 → 주 이동)

## v0.9.5_26 (2026-04-24) — 캘린더 주 보기 컬럼 리스트 + 월 보기 휠 네비
### 주 보기
- 기존 가로 7컬럼 + bar overlay (4 lane 제한) → **각 컬럼 세로 리스트** 로 단순화
  - 컬럼별 그 날의 모든 작업을 위→아래로 나열, 컬럼 자체 세로 스크롤 (`cal-wcol-list { overflow-y: auto }`)
  - "+N개 더보기" 제거 (전체 노출)
  - 컬럼 헤더에 큰 날짜 숫자, 오늘은 파란 원
### 월 보기 휠 네비게이션
- 그리드에 `onWheel` 핸들러 추가
  - **아래(`deltaY > 0`)** → 다음 달
  - **위(`deltaY < 0`)** → 이전 달
- 300ms throttle 로 빠른 스크롤 방지 (`wheelLockRef`)
- 주 보기에서는 휠 동작 없음 (원래 컬럼 스크롤 우선)

## v0.9.5_25 (2026-04-24) — 캘린더 leaf 만 노출 + 더보기 자연스러운 스타일
### Leaf-only 필터
- 자식이 1개라도 있는 부모 작업은 캘린더 노출에서 **제외**
- `parentIds = Set<id where another task.parentId === id>` 계산 후 filter 에 추가
- 결과: 실제 수행 단위인 leaf 작업만 일자 셀에 표시 (상위 컨테이너 라벨 노이즈 제거)
### "+N개 더보기" 스타일/위치 정리
- 기존 파란색 라이트 박스 → **배경 투명**, 일반 항목처럼 자연스럽게 (회색 텍스트, hover 시 옅은 회색)
- **월 보기**: 4개 lane(상단 22~76px) 바로 아래(top: 94px)에 절대 배치 — 자리에 떠 있는 것처럼 보임
- 셀 `min-height` 100 → 120 (4 lane + 더보기 + 여유 공간 확보)

## v0.9.5_24 (2026-04-24) — 캘린더 주 보기 가로 + 더보기 팝오버 스타일
### 주 보기 가로 레이아웃
- 기존 세로(7행) → **가로 7컬럼**(일~토)로 변경 (월 보기와 동일한 그리드, 1주만 렌더)
- 같은 lane 패킹 + bar overlay 그대로 사용
### "+N개 더보기" 팝오버 (구글 캘린더 스타일)
- 기존 중앙 모달 → **클릭한 셀 위치에 작은 팝오버**
- 240px 폭, 요일/날짜 표시 + 작업 리스트 (점 + 이름)
- 외부 클릭 시 닫힘 (투명 backdrop)
- 작업 클릭 시 세부 팝업으로 전환

## v0.9.5_23 (2026-04-24) — 캘린더 개선 + 분석 작업명 클릭 이동
### 캘린더 일별 표시
- 일별 잡을 **최대 4개** 표시, 초과 시 **"+N개 더보기"** 칩
- 더보기 클릭 → 그 날의 **모든 작업 리스트 모달** (상태색 + 부모체인 + 기간)
- **잡 겹침 버그 수정**: 단일일 chip 과 multi-day bar 가 별도 트리/위치에서 그려져 겹치던 문제
  - 모든 작업을 통합된 lane(주 단위) 시스템으로 처리 → 한 셀에서 절대 겹치지 않음
  - 각 lane 18px, lane 0~3 표시, lane 4+ 는 hidden + +N 카운트
### 작업 세부 팝업
- **상위 잡명 체인**(`Project › SubProject › Task`) 표시 — 부모 체인 모두 노출
- **지연 여부 뱃지** (`지연` 빨강) — 일정 행 옆 표시
- 상태 라벨도 한글화 (완료/진행중/지연/보류/미시작)
### 보기 모드 토글 (월/주)
- 상단 **월/주** 버튼 신설 — `viewMode: 'month' | 'week'`
- **주 보기**: 일~토 **세로** 7행 레이아웃 (각 행 = 1일, 작업 칩 가로 펼침)
- 주 보기에서도 동일하게 4개 노출 + 더보기 가능
### 오늘 버튼 텍스트 색
- `.cal-today-btn` 에 `color: #1e293b` 명시 → 백그라운드 흰색에서 보이지 않던 문제 해소
### AnalyticsPage 작업명 클릭 → 작업페이지 이동
- 위험 작업 테이블의 작업명 셀 + 루트 작업 통계 행에 `<a class="task-link" onClick={() => navigate('/tasks?id=' + id)}>` 추가
- 신규 CSS `.task-link` (파란색 + 호버 밑줄)

## v0.9.5_22 (2026-04-24) — 캘린더 페이지 신규 추가
### 라우팅
- 좌측 네비 게시판 아래 **캘린더** 메뉴 (lucide `CalendarDays` 아이콘)
- `/calendar` 라우트, lazy load
### 페이지 (`pages/CalendarPage.tsx`)
- 월간 그리드 (7×6, 6주) — 이전/다음 달 잔여일 회색 표시
- 상단 툴바: 오늘 / 이전·다음 달 / 월 라벨 / scope 그룹 / 새로고침
- 작업 표시 정책 (요청대로):
  - **단일일** 작업(start === end): 시작일 셀에 chip 으로 표시
  - **여러 날** 걸침: **가로 막대**로 셀 사이 연결 (multi-day bar). 주 단위로 lane greedy 패킹
- 색상: **상태별** (완료=녹색, 진행중=파랑, 지연=빨강, 보류=주황, 미시작=회색)
- 마우스 드래그로 일정 이동 — 가로/세로 이동 모두 지원, 마우스 업 시 patch 적용
- 빈 셀 클릭 → 신규 작업 모달 (start/end = 클릭한 날짜)
- 작업 클릭 → **세부 정보 팝업**: 일정/상태/진행률/우선순위/담당자/연결 작업/설명 + 수정/닫기 버튼
  - 수정 → 기존 `TaskModal` 재사용
- Scope (분석 페이지와 동일):
  - 역할별 초기 scope: admin → 전체 / 그룹장 → 그룹 / 팀장 → 팀 / 팀원 → 개인
  - scope 별 worker id 필터 → tasks 의 assignments 와 매칭

## v0.9.5_21 (2026-04-24) — 진행률 바/숫자 간격 1px 로 타이트하게
- 기존: `margin-left: auto` 로 숫자가 셀 오른쪽 끝으로 붙어 바와 벌어짐
- 변경:
  - `.wd-progress-cell`: `display: inline-flex; gap: 1px`
  - `.wd-progress-num`: `margin-left: auto` 제거, 자체 `text-align: right` + `min-width: 4ch` 로 자릿수별 위치 동일
- 결과: 바 바로 옆 1px 간격에 오른쪽 정렬된 숫자 (`25%` / `100%` 줄 맞춤)

## v0.9.5_20 (2026-04-24) — 담당 작업 "진행률" 컬럼 정렬 보정
- 증상: 진행률 바 뒤 `25%` / `100%` 자릿수 차이로 숫자 위치가 들쭉날쭉
- 수정:
  - 셀 내부를 flex 컨테이너(`.wd-progress-cell`)로 분리
  - **바**(`.wd-progress-bar`, 60px 고정) **왼쪽**, **숫자**(`.wd-progress-num`, `margin-left: auto`) **오른쪽** 정렬
  - 둘 사이 `gap: 10px` (약 한 자릿수 폭)
  - 숫자에 `tabular-nums` + `min-width: 3ch` → 자릿수 달라도 위치 동일

## v0.9.5_19 (2026-04-24) — 담당 작업 테이블 정렬 정리
- 기본 정렬: 헤더/본문 모두 **가운데 정렬** (기존 헤더는 center, 본문은 left 였음)
- **프로젝트(첫 컬럼) 만 좌측 정렬** — `th:first-child, td:first-child { text-align: left }`
- 작업일/작업시간 셀에 남아있던 인라인 `text-align: right` 제거 (`tabular-nums` 는 유지)

## v0.9.5_18 (2026-04-24) — 담당자 팝업 위치: 이름 옆 + 작업표 하단 내로 제한
- 증상: Windows 작업 표시줄 뒤로 팝업 하단이 가려져 적용/취소 버튼 클릭 불가
- 수정:
  - 팝업 위치 기준: **클릭한 셀의 오른쪽 옆**(이름 옆), 오른쪽 공간 부족 시 좌측으로 플립
  - 세로 경계: **`leftPaneRef`(작업표 좌측 패널)의 bottom**을 상한으로 사용 — 가로 스크롤바/작업표시줄 아래 숨김 방지
  - 팝업의 `maxHeight` 를 런타임 계산한 `bottomLimit - top` 으로 설정 (기존 CSS 100vh 대신)
  - 위/아래/좌/우 모두 경계 클램프

## v0.9.5_17 (2026-04-24) — 담당자 팝업 뷰포트 클램프 (푸터 버튼 가려짐 수정)
- 증상: 담당자 선택 팝업의 사용자 목록이 길 때 하단이 브라우저 바깥으로 나가 **적용/취소 버튼이 클릭 불가**
- 수정:
  - `.asgn-dropdown` 에 `max-height: calc(100vh - 16px)` — 팝업 자체가 뷰포트를 초과하지 않음
  - `.asgn-dd-list` 를 고정 `max-height: 360px` → `flex: 1 1 auto; min-height: 0` 로 변경 → 목록이 남은 공간만 차지하고 내부 스크롤
  - `openAsgnDD()` 의 위치 계산을 **available space 기반**(spaceBelow/spaceAbove)으로 재작성, 가로도 8px 마진 클램프
- 결과: 팝업이 어디서 열리든 푸터 버튼(적용/취소)이 항상 보이고 클릭 가능

## v0.9.5_16 (2026-04-24) — "선행" 명칭을 "연결" 로 통일
- 작업표 컬럼 헤더 **선행** → **연결** (`{ key: 'col-pred', label: '연결' }`)
- TaskModal 작업 등록/수정 모달의 **선행 작업** → **연결 작업**
- 내부 필드명(`predecessors`) 및 DB 스키마는 그대로 유지 — UI 용어만 변경
- 분석 페이지의 "일정 선행"(SPI > 1.1) 용어는 별개 개념이므로 유지

## v0.9.5_15 (2026-04-24) — 담당자 작업시간 입력: 스피너 제거, 1~24 정수 클램프
- 대상: 작업표 담당자 팝업(`asgn-hours-in`), TaskModal 담당자 시간(`tm-hours`)
- 변경:
  - `<input type="number" step=0.5>` → `<input type="text" inputMode="numeric">` — 증감 버튼(spinner) 제거
  - 입력 시 정수만 필터(`[^0-9]` 제거), 1 미만 → 1, 24 초과 → 24 로 즉시 클램프
  - 빈 값은 0 으로 잠시 유지하고, 포커스 아웃 시 1~24 범위로 보정
- 보조 CSS: `.no-spin` 클래스 — 혹시라도 type=number 가 남는 곳에서도 스피너 숨김

## v0.9.5_14 (2026-04-24) — 백엔드 집계(`v_worker_load`)도 주말 제외로 통일
### 마이그레이션 (idempotent)
- `migrations/v0.9.5_weekdays.sql` 신규
  - MariaDB 스토어드 함수 `WEEKDAYS_BETWEEN(s DATE, e DATE)` 정의
    · 경계 포함, 주말(WEEKDAY ≥ 5) 제외 — 프런트 `weekdaysBetween()` 과 동일 공식
  - `v_worker_load` 뷰 재생성 — `TO_DAYS(end) - TO_DAYS(start) + 1` → `WEEKDAYS_BETWEEN(start, end)`
    · `total_hours / completed_hours` 수치가 평일 기준으로 재계산됨 (구조/컬럼명 동일)
- 로컬 적용 완료: docker exec 로 직접 실행
### 검증
- `WEEKDAYS_BETWEEN` 단위 테스트
  - Mon–Fri(5일) = 5 ✓
  - Sat–Sun(2일) = 0 ✓
  - Mon–Sun(7일) = 5 ✓
  - 2026-04-01 ~ 04-30 = 22 ✓
  - 역순(s > e) = 0 ✓
- `/api/analytics/workload` 응답 정상 (예: 관리자 total=2271.0h)
### 배포 시 주의
- 운영 배포 시 `python deploy_update.py --migrate migrations/v0.9.5_weekdays.sql --yes` 로 적용 필요
- R1/R2: DB 데이터 변경 없음 (뷰/함수 재정의만), 백업은 스크립트가 자동 수행

## v0.9.5_13 (2026-04-24) — 통계/분석/리포트 전반에 주말 제외 기준 통일
### 공용 유틸 신설
- `utils/workdays.ts` — `weekdaysBetween(start, end)` 단일 구현
  - 경계 포함, 주말(토·일) 제외, 문자열/Date 모두 입력 가능
### 적용처
- **AnalyticsPage**: 전체 진행률 가중치(`daysBetween` → `weekdaysBetween`) → SPI 등 일정 대비 지표도 평일 기준
- **ReportsPage**: 작업자별 주간 예상시간(`days × hpd`)을 평일 기준으로 재계산
- **WorkersPage**: 기존 로컬 함수 → 공용 util 사용(중복 제거), 담당 작업 "작업일/작업시간" 은 이미 평일 기준이었음
### UI
- 담당 작업 테이블 헤더(`프로젝트/작업명/기간/작업일/작업시간/진행률/상태`) **가운데 정렬** (`.wd-tasklist th { text-align: center }`)
### 참고
- 백엔드 `v_worker_load` 뷰는 calendar-day 기반 → 별도 후속 마이그레이션 필요 (본 버전에서는 프론트 집계만 통일)

## v0.9.5_12 (2026-04-24) — 담당 작업 표에 "작업일" 컬럼 추가
- 기간 뒤에 **작업일** 컬럼 신설 — `weekdaysBetween(start, end)` (평일 합계, 주말 제외, 경계 포함)
- 표시: `{N}일` (0이면 `-`)
- colSpan 도 7 → 8 (팀장/그룹장) / 6 → 7 (일반) 로 보정

## v0.9.5_11 (2026-04-24) — 담당 작업 "작업시간" 을 기간 내 총 시간으로
- 기존: `{hoursPerDay}h/일` (하루 할당 시간)
- 변경: **`hoursPerDay × 기간 내 평일수`** → 작업 전체 동안의 **총 시간** (`{N}h`)
- 평일 계산: `weekdaysBetween(start, end)` — 주말(토·일) 제외, 경계 포함
- 0 이면 `-` 표시, 툴팁에는 `{h}h/일 × {n}일 (평일 기준)` 내역 노출

## v0.9.5_10 (2026-04-24) — 담당자 상세 "담당 작업" 표에 작업시간 컬럼 추가
- WorkersPage 우측 상세 > 담당 작업 테이블의 `기간` 뒤에 **작업시간** 컬럼 신설
- 값: 해당 담당자의 이 작업 `assignments[workerId].hours` — `{N}h/일` 표기, 0이면 `-`
- 우측 정렬 + `tabular-nums` (숫자 정렬 깔끔하게)
- 빈 상태 colSpan 도 6 → 7 (팀장/그룹장) 또는 5 → 6 (일반) 로 보정

## v0.9.5_9 (2026-04-24) — 작업 차트 하단 페이지네이션 제거 (연속 스크롤)
### 배경
- 계측 결과 buildTree / overdueDescendantCount / arrows 모두 1ms 미만 → 페이징 없이도 체감 부하 증가 없음
- 테이블/간트 모두 이미 `vRange` 기반 가상 스크롤 사용 중 → DOM 개수도 유지됨
### 변경
- `ROOTS_PER_PAGE` 상수, `page` state, `pageInfo` / `pagedTasks` memo, 페이지 변경 스크롤 리셋/경계 보정 effect 삭제
- `buildTree` 입력과 `overdueDescendantCount` 계산 소스를 `pagedTasks` → **`presetFilteredTasks`** 로 교체
- 하단 `.tasks-pager` JSX 제거
- v0.9.5_8 에 일시 추가한 `[PERF][...]` 계측 로그 모두 롤백
### 영향
- 전체 프로젝트/작업을 **하나의 연속 스크롤**로 탐색 가능
- 페이지 경계에 묻히던 작업 노출 문제 해소
- 필터 적용 시에도 즉시 전체 결과가 트리로 보임

## v0.9.5_8 (2026-04-24) — `/api/tasks` 조용한 5000건 절삭 제거 (listAll 도입)
### 문제
- `TaskService.list` 의 `Math.min(limit, 5000)` 하드캡으로 5000건 초과 데이터가 **경고 없이 사라짐**
- 클라이언트 호출처가 `limit: 5000` / `limit: 2000` 을 명시해도 결과가 절삭됨
- 영향: Analytics/Reports 집계 왜곡, 엑셀 import 시 기존 작업 중복 검사 누락, 작업 트리 일부 누락
### 수정 (백엔드)
- 하드캡 **5000 → 50000** (OOM 안전 밸브로 남김, 평시 충분)
### 수정 (프런트 — `tasksApi.listAll()` 신규)
- 내부 배치 페이징(5000씩 offset 증가)으로 **total 기준 전부 수집**
- 첫 요청 후 `total` > `items.length` 이면 추가 페이지 병렬 fetch (GET 읽기라 race 무관)
### 호출처 마이그레이션 (7곳)
- `TasksPage.tsx` main load (`list → listAll`) · 엑셀 export (`list → listAll`)
- `AnalyticsPage.tsx` — scope 집계용 tasks 로드
- `ReportsPage.tsx` — 주간/월간 보고서 기초 데이터
- `WorkersPage.tsx` — 담당자별 workload
- `ArticlesPage.tsx` — 작업 링크 picker cache
- `utils/excelIo.ts` — 엑셀 import 충돌 검사
- 남은 `list(limit:N)` 지시 없음 (grep 0건 확인)
### 효과
- 5000건을 넘는 프로젝트 규모에서도 집계/렌더 정확성 보장
- 일반적인 환경에서는 첫 페이지만 fetch (기존과 동일한 I/O)

## v0.9.5_7 (2026-04-24) — 상단 접속자 초과 표시 `+` → `+N`
- 기존: 6명 이상 접속 시 마지막 아바타 뒤에 `+` 만 표시
- 변경: **`+N`** (초과 인원 수) 로 구체적 표기 — 예: 8명 접속 시 `+3`
- `.online-chip.more` 스타일 조정: 폰트 10px, padding 0 4px, width: auto, border-radius 11px (알약 형태)

## v0.9.5_6 (2026-04-24) — Presence 아바타 깜빡임 제거 (탭 throttle 내성)
### 증상
- 같은 작업에 머물러 있는데도 아바타 아이콘이 주기적으로 나타났다 사라짐
### 원인 (추정)
- 브라우저가 백그라운드 탭의 `setInterval` 을 throttle → 15s 간격 heartbeat 가 1/min 수준까지 지연 → 서버 측 30s 만료 기준을 초과해 entry 제거 → 브로드캐스트로 아바타 사라짐 → 탭 복귀 시 다시 heartbeat → 다시 나타남
- 또한 `sendHeartbeat` 가 `userName` 변화에 의존해 재생성되며 setInterval 이 매번 재설정되던 부수 효과
### 수정
- **Backend**
  - `EXPIRE_MS` 30s → **90s** (탭 throttle 에 대한 관용도)
  - 30s 주기 `forceBroadcast()` 추가 — 변경이 없어도 전체 스냅샷을 주기적으로 푸시(클라이언트 drift 보정)
- **Frontend (`usePresence`)**
  - heartbeat 간격 15s → **20s** (backend 여유와 일관되게)
  - `visibilitychange` + `focus` 이벤트 리스너 → 탭 복귀 시 즉시 heartbeat
  - `userName` 을 `nameRef` 로 고정 → `sendHeartbeat` identity 안정화 (setInterval 재설정 방지)

## v0.9.5_5 (2026-04-24) — Presence 정리 (페이지 이탈/로그아웃 반영)
### 증상
- 다른 페이지로 이동하거나 로그아웃해도 작업표 아바타가 사라지지 않음
### 원인
1. `heartbeat`가 값의 존재 여부를 구분 못 함 — `taskId: null`을 보내도 merge 로직이 기존 값을 유지
2. 로그아웃 시 `/api/presence/leave` 미호출
### 수정
- **Backend**
  - 컨트롤러: `body.containsKey("taskId")` 로 키 존재 여부 판정 → `taskIdPresent` 플래그로 서비스에 전달
  - 서비스: 필드가 **있으면** 값 적용(null 포함), **없으면** 기존 값 유지 → 명시적 초기화 가능
- **Frontend**
  - `usePresence.publish(taskId, mode, articleId)` 인자:
    - 생략 → 키를 payload 에서 제외 (값 유지)
    - `null` 전달 → 키를 명시적으로 `null` 로 전송 (값 비움)
  - TasksPage unmount effect 추가 → `publishPresence(null, 'view')` 로 taskId 해제
  - `usePresence` 가 `leave()` 함수 노출
  - Layout `handleLogout` 에서 `presenceLeave()` 선호출 → 즉시 온라인 목록에서 제거

## v0.9.5_4 (2026-04-24) — Presence heartbeat 충돌/깜빡임 수정
### 증상
- 작업표 행의 다른 사용자 배지가 1명만 표시되거나 번갈아 깜빡임
- 페이지 이동 시 상단 온라인 사용자 아바타가 사라졌다 다시 나타남
### 원인
1. Layout 과 TasksPage 두 곳에서 각각 `usePresence` heartbeat 를 보내 서로 덮어쓰기 (`taskId=null` 과 `taskId=5` 가 교대)
2. 컴포넌트 언마운트 시 `leave()` 를 호출해 SSE 구독자에게 오프라인 상태 브로드캐스트 후 즉시 재가입
### 수정
- **백엔드**: `PresenceService.heartbeat` 를 **merge 방식**으로 변경
  - `null` 로 전달된 필드는 기존 entry 의 값을 보존
  - Layout baseline heartbeat(taskId=null)가 TasksPage 가 설정한 taskId 를 덮어쓰지 않음
- **프론트**: `usePresence` unmount cleanup 에서 `leave()` 호출 제거
  - 페이지 이동에서는 오프라인 전환 없음
  - 실제 탭/창 닫기는 `pagehide`/`beforeunload` 이벤트로만 leave 발생
- `readOnly` 옵션 유지 (필요 시 구독 전용)

## v0.9.5_3 (2026-04-24) — 상단 바에 접속 사용자 아바타 배지
- 상단 헤더(`.app-header`) **업데이트 시각 왼쪽**에 현재 접속 사용자 아바타 표시
- 스타일:
  - 22px 원형, 이니셜 문자, 좌측 1/3 씩 겹침(`margin-left: -7px`)
  - hover 시 1.08배 확대 + z-index 상단으로
  - 자기 자신은 노란 배경(amber) + 테두리로 구분
- 개수 규칙:
  - **최대 5명** 아바타 표시
  - 6명 이상이면 5번째 뒤에 **"+"** 칩 (남은 인원 수 툴팁)
- `Layout` 에서 `usePresence` 하나 더 구독 (lastSeen 최신 순 정렬, userId 중복 제거)

## v0.9.5_2 (2026-04-24) — 실시간 Presence (다른 사용자 작업 위치 표시)
### 백엔드 (SSE)
- `PresenceService` (인메모리 Map) + `@EnableScheduling`
  - 30초 미갱신 시 자동 만료, 10초 주기 sweep
  - 변경 발생 시 전체 SSE 구독자에게 브로드캐스트
- `PresenceController`
  - `GET /api/presence/stream` — SSE 스트림 (event: presence, data: 현재 스냅샷)
  - `POST /api/presence/heartbeat` — `{userId, userName, taskId?, mode?, articleId?}`
  - `POST /api/presence/leave` — 페이지 이탈/로그아웃 즉시 제거
  - `GET /api/presence/snapshot` — 관리/디버그 REST 조회
### 프런트 (hook + UI)
- `hooks/usePresence.ts` — SSE 구독 + 15초 주기 heartbeat + pagehide/beforeunload 시 sendBeacon 으로 leave
- `PresenceBadges` 컴포넌트 — 이니셜 아바타 칩 (보는 중 파란색, 편집 중 노란색 + 테두리), 초과분 `+N`
### TasksPage 통합
- 작업 선택(`selectedId`) 시 자동 heartbeat (mode=view)
- `openEditTask` 시 mode=edit 브로드캐스트, 모달 닫힘 시 view 복귀
- **작업표**: 작업명 옆에 현재 같은 작업을 보고/편집 중인 다른 사용자 아바타
- **간트**: 각 행 오른쪽 끝에 compact 아바타 (최대 2명 + `+N`)
- 모든 로그인 사용자에게 표시 (scope 필터 없음 — 전체 공개)

## v0.9.5_1 (2026-04-24) — 마이너 버전 올림 (0.9.4 → 0.9.5)
- 지난 v0.9.4_30 ~ v0.9.4_68 축적 변경을 마이너 릴리스로 통합
  · 기술자료(KB) Phase 1~2 전체 + 트리 재정렬 + 전역 검색 + 공유 링크
  · 리치 에디터(tiptap) + 표 편집 + Mermaid/PlantUML 렌더
  · 간트 오늘 중앙 정렬 / 분석 지연 정의 통일
  · 작업표 ⋯ 드롭다운 (호버 오픈, KB 링크 인디케이터, 자료 보기 조건부 활성화)
  · 지연 표시 통일 (작업명 단일 빨강)
  · ArticlesPage 번들 43% 감량
- 기능 추가 없음 — **버전업만**

## v0.9.4_68 (2026-04-23) — ⋯ 버튼 링크 인디케이터 dot 크기 축소
- v0.9.4_67 의 파란 dot 6px → **4px** (2/3 크기)
- 흰색 ring 도 1.5px → 1px 로 비례 축소
- 버튼 배경/호버 색상은 유지

## v0.9.4_67 (2026-04-23) — ⋯ 버튼에 기술자료 링크 인디케이터
- 링크가 등록된 task 는 ⋯ 버튼에 **파란 배경 + 우상단 파란 점(dot)** 표시
  - 아이콘 색상 `#2563eb`, 배경 `#eff6ff`, hover `#dbeafe`
  - 우상단 6px 파란 점 + 흰색 1.5px ring 으로 시인성 확보
  - `title` 툴팁도 "메뉴 · 기술자료 연결됨" 으로 변경
- 링크가 없는 task 는 기존과 동일한 회색 ⋯

## v0.9.4_66 (2026-04-23) — 작업표 ⋯ 메뉴 호버 오픈
- 기존: ⋯ 버튼 **클릭** 시에만 팝업 노출
- 변경: ⋯ 영역(셀) **마우스 오버** 시 팝업 자동 오픈, 이탈 시 **200ms 지연 닫힘**
  - 팝업 내부로 이동할 동안 닫히지 않도록 `onMouseEnter → cancelCloseTimer`
  - 팝업 자체에서도 `onMouseLeave → scheduleClose`
  - 기존 클릭 토글(열기/닫기)은 호환 유지

## v0.9.4_65 (2026-04-23) — ⋯ 메뉴 "자료 보기" 조건부 활성화
- 기존: "자료 보기" 클릭 후 연결이 없으면 토스트 안내 (사후 감지)
- 변경: **기술자료 링크가 등록된 task 에만 활성화**, 나머지는 회색 비활성 + 툴팁
- 구현:
  - 신규 backend API `GET /api/kb/task-links/task-ids` — `{ taskIds: number[] }` 반환 (링크 1개 이상 보유한 task ID 집합)
  - `KbService.distinctLinkedTaskIds()` → `SELECT DISTINCT task_id FROM kb_article_task_links`
  - 프런트: `linkedTaskIds: Set<number>` 로 TasksPage 에서 관리, `pm:tasks-changed` 이벤트 시 재조회
  - `TaskRowMenu` 신규 prop `hasKbLinks: boolean` → 버튼 `disabled` 속성 + `title` 보강
  - `.trm-item:disabled` 스타일 (opacity 0.45 + not-allowed 커서)

## v0.9.4_64 (2026-04-23) — 간트 지연 표시 통일 (배경 제거 + 최상위 라벨 빨강)
- 간트 **행의 붉은 배경**(`.gantt-row.overdue { background: rgba(254,202,202,0.15) }`) 제거
- 간트 `.gantt-parent-label` (최상위 작업명 표시) 색상: 하위 지연 존재 또는 자체 지연이면 `#dc2626` + weight 700
- `gantt-row` className 에 `has-overdue-descendant` 추가 (overdueDescendantCount Map 기준) — 테이블과 동일 규칙

## v0.9.4_63 (2026-04-23) — 지연 작업명 색상 단일화
- 지연 개수(ovc-N) 구분 제거 — 하위 지연 존재 OR 리프 자체 지연이면 **단일 빨강** `#dc2626` (weight 600)
- 종료일 빨강(기존) 과 동일 톤으로 시각 통일

## v0.9.4_62 (2026-04-23) — 지연 작업명 색상 2단계로 단순화
- 3단계 → **2단계** 정리:
  - 하위 지연 **1개** → 중간 빨강 (`#ef4444`, weight 600)
  - 하위 지연 **2개 이상** 또는 **리프 자체 지연** → 완전 빨강 (`#b91c1c`, weight 700)

## v0.9.4_61 (2026-04-23) — 지연 표시 방식 변경 (막대 제거 → 작업명 3단계 빨강)
- 좌측 세로 붉은 막대(리프/상위 모두) 제거
- **작업명 텍스트 색상**으로 3단계 강조:
  - **연한 빨강** (`#fca5a5`) · font-weight 500 — 하위 지연 **1개**
  - **중간 빨강** (`#ef4444`) · font-weight 600 — 하위 지연 **2개**
  - **찐한 빨강** (`#991b1b`) · font-weight 700 — 하위 지연 **3개 이상** 또는 **리프 자체 지연**
- 종료일 빨강 굵은 글씨는 유지
- 기존 `ovc-N` 클래스는 그대로 활용

## v0.9.4_60 (2026-04-23) — 지연 붉은 줄 간격 0 (3px × N)
- 패턴: 3px 빨강 + **0px 투명 간격** (사이클 3px) → 카운트만큼 한 덩어리로 두꺼운 바
- `linear-gradient` 대신 `box-shadow: inset Npx 0 0 #ef4444` 단일 속성으로 단순화
- ovc-1=3px / ovc-2=6px / ovc-3=9px / ovc-4=12px / ovc-5=15px

## v0.9.4_59 (2026-04-23) — 지연 붉은 줄 굵기 통일 (3px)
- v0.9.4_58 의 멀티 바 패턴이 2px 로 가늘게 보이던 문제
- 단일 바와 동일한 **3px** 로 통일, 간격 2px → 패턴 사이클 5px
- `background-size` 재계산: ovc-1=3, 2=8, 3=13, 4=18, 5=23

## v0.9.4_58 (2026-04-23) — 상위 작업의 지연 자손 수만큼 붉은 줄(최대 5)
- 기존: 상위에 지연 자손이 있으면 단일 붉은 바 1줄
- 변경: **지연 자손 수만큼 세로 붉은 줄**을 좌측에 표시
  - 1줄 → 최대 **5줄**(초과 시 5줄로 캡)
  - 각 줄 2px 빨강 + 2px 투명 간격
- 구현:
  - `hasOverdueDescendant: Set` → **`overdueDescendantCount: Map<id, number>`** 로 변경
  - tr 클래스에 `ovc-1 ~ ovc-5` 부여 (`Math.min(count, 5)`)
  - CSS `linear-gradient` 로 5줄 패턴 생성 + `ovc-N` 별 `background-size` 로 실제 노출 줄 수 제한
- 행 자체가 지연(리프)인 경우는 기존대로 3px 단일 바 유지

## v0.9.4_57 (2026-04-23) — 접힌 상위 작업에도 지연 붉은 바 표시
- 문제: v0.9.4_56 에서 접힌(collapsed) 상위 작업에는 붉은 바가 사라지는 현상
- 원인: `hasOverdueDescendant` 를 `tree`(접힘 반영) + `rowMeta`(가시 행만) 기준으로 계산 → 접힌 가지 내부의 지연이 누락
- 수정: `pagedTasks`(전체 페이지 작업, 접힘 무관) 기준으로 재계산
  - `childrenOfMap` 으로 leaf 여부 판정 + `computedProgress` 로 effectiveStatus 산출 → `rowMeta` 와 동일한 지연 판정 규칙 적용
  - 지연된 task 의 parentId 체인을 거슬러 올라가며 Set 에 수집 (접힘 여부 무관)

## v0.9.4_56 (2026-04-23) — 지연 표시 변경 (배경 제거 + 상위 작업에도 좌측 바)
- 지연 작업 행의 **분홍 배경(#fef2f2) 제거** — 행 배경은 일반 상태 유지
- 유지: 좌측 세로 **3px 붉은 바**(`box-shadow: inset 3px 0 0 #ef4444`) + 종료일 셀 붉은 굵은 글씨
- **상위 작업(부모/루트)에도 같은 붉은 바 추가** — 자손 중 지연이 한 건이라도 있으면 표시
  - `TasksPage`에 `hasOverdueDescendant` Set 계산 (rowMeta 변경 시 1회 메모) — 지연된 task 의 parentId 체인을 거슬러 올라가며 수집
  - `tr.has-overdue-descendant td:first-child` CSS 선택자로 바 스타일 재사용
- `tr.overdue td.col-sticky` 핑크 배경 규칙 삭제

## v0.9.4_55 (2026-04-23) — 불필요 코드 정리 + 성능 개선 (ArticlesPage 43% 감량)
### 데드 코드 정리
- 제거된 작업 링크 입력 폼의 잔여 상태 3종 (`taskLinkInput`/`taskLinkSuggestOpen`/`taskLinkFeedback`) 및 관련 CSS 블록
- `handleSavePublish` 내 폐기된 taskLinkInput 커밋 분기 삭제 (태그 pending commit만 유지)
- `type Node` (KbArticle 기반)가 DOM `Node` 와 충돌 → **`type KbNode`** 로 전역 리네임 (22개 지점 일괄 변경)
- 미사용 기호 제거: `runSearch`, `clearFilters`, `clearViewPreset`, `setViewStore`, `shortDate`, `collectLeafDescendants`, `estHeight`, `effTasks`, `DAY_MS`, `Heading1~4` 아이콘
- TypeScript 에러/경고 **0건** 확인
- `plantuml-encoder` 모듈 타입 선언(`vite-env.d.ts`) 추가
### 성능 / 번들 감량
- `Mermaid`, `PlantUML` 컴포넌트를 `React.lazy` 로 동적 import → 뷰어에서 다이어그램 블록을 만날 때만 로드
- `<Suspense fallback>` 로 "다이어그램 로딩 중…" 안내
- **ArticlesPage 청크 1,555KB → 885KB (gzip 437→272KB, 약 43% 감소)**
  - Mermaid 612KB 별도 청크로 분리

## v0.9.4_54 (2026-04-23) — 편집 UI 정리 (작업 링크 폼 제거 + 제목 옆 저장·돌아가기)
- **작업 링크 입력 폼 제거**: 태그 입력 행에 있던 "작업 링크 입력 (ID 또는 이름, Enter)" 입력·자동완성·칩 UI 삭제
  - 작업↔자료 링크 편집은 이제 **TaskModal 의 기술자료 링크 섹션**(v0.9.4_51) 단일 진입점으로 일원화
  - 뷰 모드 상단 메타행의 🔗 작업 링크 칩 표시는 유지 (읽기 전용)
- **제목 옆 "저장 및 게시 / 돌아가기" 버튼 추가** (편집 모드)
  - 기존 본문 하단 푸터의 같은 두 버튼은 유지 → 상·하 어디서든 저장/취소 가능
  - 파란색 `저장 및 게시` primary + 흰색 `돌아가기` 보조 버튼 스타일

## v0.9.4_53 (2026-04-23) — 기술자료 저장시 작업 링크 유실 방지
- 증상: 편집 모드에서 작업 링크를 입력/선택하고 "저장 및 게시" 후 상단 메타행에 링크 칩이 보이지 않는 경우
- 원인 추정 2가지:
  1. 사용자가 입력창에 텍스트만 채운 채(칩 확정 없이) 저장 → addTaskLink 미호출
  2. race: addTaskLink 직후 저장이 먼저 끝나 setTaskLinks 가 누락
- 수정 (`handleSavePublish`):
  - 저장 전 **남아있는 태그 입력**(tagInput)과 **작업 링크 입력**(taskLinkInput)을 자동 커밋
  - 저장 직후 `kbApi.articleLinks(selected.id)` 를 한 번 더 호출해 **최신 링크 상태 재조회** → 뷰 모드 진입 시 누락 없음

## v0.9.4_52 (2026-04-23) — 기술자료 편집시 작업 링크 입력 + 뷰 모드 칩
### 편집 모드
- 기존 태그 입력 옆에 **"작업 링크 입력 (ID 또는 이름, Enter)"** 입력 추가
  - 숫자만 입력 → 해당 task id 로 바로 연결
  - 이름 입력 → `allTasksCache` 에서 매칭 검색, 정확 일치 우선 → 부분 일치
  - 입력 중 **자동완성 드롭다운** (상위 8건) — 작업 ID + 이름 표시, 클릭/Enter 로 확정
  - 이미 연결된 작업은 자동완성에서 제외
- 현재 연결된 작업 칩(🔗 작업명)이 입력 옆에 나열, 칩 클릭 시 **제거** (X 아이콘)
- 에디트 모드 진입/자료 선택 시 작업 목록(`tasksApi.list`)을 자동 프리로드
### 뷰 모드
- 태그/공개범위 행에 **🔗 작업 링크 칩** 추가 (청록 배경)
- 클릭 시 `/tasks?id={taskId}` 로 이동
### TasksPage
- `?id=<id>` 쿼리 진입 시 해당 작업을 **선택만** (기존 `?edit=` 와 달리 모달 자동 오픈은 하지 않음)
  - 기술자료의 링크 칩 클릭 시 사용

## v0.9.4_51 (2026-04-23) — 작업 등록/수정 모달에 기술자료 링크 폼 추가
- **TaskModal 에 기술자료 링크 섹션 신설** (태그 섹션 아래)
  - 연결된 자료 목록: `GEN-A-55 · 제목` 칩 형태로 표시, `×` 클릭으로 제거
  - 검색 인풋 (debounce 300ms): 제목·refCode 로 검색 → 드롭다운에서 선택 시 즉시 추가
  - 이미 연결된 자료는 검색 결과에서 제외
- **저장 시 링크 동기화**: `onSubmit` 후 `initialLinkedIds` 와 비교하여
  - 추가분: `kbApi.linkTask(aid, taskId)`
  - 제거분: `kbApi.unlinkTask(aid, taskId)`
  - 모두 `Promise.all` 병렬 처리 (각각 catch 로 안전)
- **수정 모드(isEdit) 전용**: 신규 작업은 id 미확정 → 안내 문구만 표시 ("작업 생성 후 수정 화면에서 연결 가능")
- 구분선(divider) 은 숨김
- 스타일: `.tm-kb-links`, `.tm-kb-chip`, `.tm-kb-dropdown` 등 신규 CSS

## v0.9.4_50 (2026-04-23) — ⋯ 메뉴 "링크 복사" 가 작업 수정 링크 생성
- 기존: `/tasks?id={id}` — 목록 진입만 됨 (수정 모달은 사용자가 추가로 클릭해야 함)
- 변경: `/tasks?edit={id}` — 링크 공유받은 사람이 접속 시 **자동으로 해당 작업 수정 모달이 열림**
- TasksPage 에 `edit` 쿼리 파라미터 처리 useEffect 추가:
  - tasks 로드 완료 후 해당 id 의 작업을 찾아 `setEditingTask` + `setShowModal(true)`
  - 처리 후 URL 쿼리 즉시 정리 (재진입 가능)
- 토스트 문구: "작업 링크가 복사되었습니다" → "작업 수정 링크가 복사되었습니다"

## v0.9.4_49 (2026-04-23) — ⋯ 팝업 내부 스크롤 조작 시 닫힘 방지
- 증상: 하단 작업 선택 시 팝업이 높이 제한으로 **내부 스크롤**이 생기는데, 스크롤바 조작(클릭·드래그) 시 팝업이 닫혀 스크롤 불가
- 원인: 전역 `scroll` 리스너(capture: true)가 팝업 내부 스크롤 이벤트도 수신 → 팝업을 닫음
- 수정: `onScroll` 이 팝업(`popRef`) 내부에서 발생한 스크롤이면 **무시**. 외부 요소(페이지·테이블·모달 등) 스크롤 시에만 닫힘 유지

## v0.9.4_48 (2026-04-23) — 작업 행 ⋯ 메뉴에서 파일 첨부 제거 (기술자료로 대체)
- **파일 첨부 기능 제거**: 기술자료(KB) 기능 도입으로 작업 행 수준의 파일 첨부가 중복 — 메뉴에서 삭제
- 제거된 항목:
  - 팝업 메뉴의 `파일 첨부` 버튼 + 위쪽 구분선
  - ⋯ 버튼 우상단의 첨부 개수 배지 (`attCount` sup)
  - `AttachmentsModal` 마운트 (TasksPage 측)
- TaskRowMenu props 정리: `attCount`, `onAttach` 제거
- 관련 state 비활성: `attCounts`, `attTask` 상태 및 `attachmentsApi.counts()` 로더 제거
- 하위 호환: `AttachmentsModal` 컴포넌트/백엔드 API 자체는 유지 (다른 경로에서 재사용 가능)

## v0.9.4_47 (2026-04-23) — ⋯ 메뉴 글자 진하게 + 항목 크기 추가 축소
- **글자 진하게**: color `#1e293b` → `#0f172a`, font-weight `300` → `600`
- **항목 크기 추가 2/3 축소**: padding `8px 12px` → `5px 8px`, line-height `1.3` → `1.25`, gap `10px` → `8px`
- 삭제 항목: 글자색 `#dc2626` → `#b91c1c` (더 진한 빨강), font-weight `600` 적용

## v0.9.4_46 (2026-04-23) — ⋯ 메뉴 항목 컴팩트 + 텍스트 단축
- **항목 높이 2/3 축소**: padding 12px 14px → 8px 12px, line-height 1.4 → 1.3
- **라벨 단축**:
  - 작업 링크 복사 → **링크 복사**
  - 기술 자료 보기 → **자료 보기**
- 나머지 항목(파일 첨부, 수정, 삭제, 베이스라인 재설정, 이 프로젝트 숨기기)는 동일

## v0.9.4_45 (2026-04-23) — ⋯ 메뉴 Portal 렌더 (stacking context 탈출)
- 증상: 메뉴가 올바른 좌표에 뜨지만, **작업명(col-name) 컬럼 뒤로 숨어** 안 보임
- 원인: 메뉴가 `<td class="col-att col-sticky">` 내부에 렌더되는데, sticky 셀이 `z-index: 2` 로 **stacking context** 를 생성. 팝업의 `z-index: 9999` 는 이 컨텍스트 내부에서만 유효. DOM 순서상 뒤에 위치한 col-name 도 `z-index: 2` 라 팝업을 덮어버림
- 수정: `createPortal(..., document.body)` 로 팝업을 **document.body 직접 자식** 으로 렌더 → 모든 stacking context 바깥으로 빼내 `z-index: 9999` 가 페이지 전체 기준으로 적용

## v0.9.4_44 (2026-04-23) — ⋯ 메뉴 항상 클릭 위치와 같은 Y (끌어올리기 제거)
- 증상: 직전 버전이 `top + estHeight > vpH - 8` 조건으로 끌어올리기(clamp) 하여, 뷰포트 아래쪽 버튼은 모두 동일한 y 로 "고정" 표시됨. 클릭 위치와 동떨어진 위치에 나타나서 혼란
- 수정 (`TaskRowMenu.openMenu`):
  - 세로 클램프 제거 — **top = r.top** 항상 유지
  - 대신 `availH = max(80, vpH - top - 8)` 계산 → 메뉴 `maxHeight` 로 적용
  - 메뉴 높이가 가용 공간을 초과하면 **내부 스크롤** 로 표시
- 결과: 어느 행의 ⋯ 를 눌러도 **클릭한 버튼과 같은 Y** 에서 메뉴가 열림. 아래쪽 공간이 좁으면 메뉴 안에 스크롤바

## v0.9.4_43 (2026-04-23) — ⋯ 메뉴: 같은 Y + 삭제 배경 통일
- **메뉴 세로 위치**: 클릭한 ⋯ 버튼과 **동일한 Y** (바로 옆). 하단 초과 시에만 위로 클램프
- **삭제 항목 배경 수정**: 기존 `button.danger` 의 빨간 배경(`#e74c3c`)이 덮여 다른 항목과 달리 보이던 문제 → `.trm-item.danger { background: transparent }` 명시. 호버 시만 연한 빨강(`#fef2f2`) 배경

## v0.9.4_42 (2026-04-23) — 작업 ⋯ 메뉴 항상 위로 플립
- 요청: `...` 클릭 시 버튼 바로 **위쪽** 에 메뉴가 뜨도록 통일 (아래/위 분기 없이)
- 수정: `top = max(8, r.top - estHeight - 4)` — 모든 행에서 동일하게 위로 플립
- 가로 위치(좌/우)는 기존 로직 유지

## v0.9.4_41 (2026-04-23) — 작업 행 ⋯ 팝업 메뉴 위치 버그 수정
- 증상 (관리자 계정): ⋯ 클릭 시 메뉴가 클릭 버튼이 아닌 **고정된 위치**에 표시되고, 중간~아래쪽 행에선 메뉴가 아래로 숨어 안 보임
- 원인:
  1. `estHeight = 360` 이 실제 메뉴 높이(~300px)보다 크게 추정 → 뷰포트 아래쪽 버튼은 전부 `top = vpH - 360 - 8` 로 동일 위치로 클램핑됨
  2. 메뉴를 항상 버튼 아래로 펼치기만 해서 하단 행 ⋯ 클릭 시 뷰포트 밖으로 나가 안 보임
- 수정 (`TaskRowMenu.openMenu`):
  - `estHeight` 축약: `min(300, 36*8 + 16)` — 실제 항목 ~8개 기준
  - 세로 배치 로직 개선:
    - 아래 공간 충분 OR 위쪽보다 크면 → 버튼 top 기준 **아래로** 펼침
    - 부족하면 → **버튼 위로 플립** (메뉴 하단이 버튼 top 바로 위)
  - 뷰포트 초과 시 안전 클램프 (`top >= 8`)

## v0.9.4_40 (2026-04-23) — 작업표 ⋯ 드롭다운 위치·스타일 개선
- **우측 배치**: ⋯ 버튼 **오른쪽**으로 팝업 (기존 아래로 → 우측으로). 우측 공간 부족 시 왼쪽으로 전환
- 세로 위치는 버튼 상단 기준으로 맞추고, 하단 초과 시 뷰포트 안으로 클램프 → 최상위(가장 위) 행의 ⋯ 클릭 시에도 팝업이 **항상 보임**
- **삭제 항목 스타일**: 글씨만 빨강(`#dc2626`), 배경은 호버 시에도 흰색, 글꼴 **가늘게**(`font-weight: 300`)
- **행 간 간격 2배**: `.trm-item` 패딩 `6px 10px` → `12px 14px`, 구분선 여백도 증가

## v0.9.4_39 (2026-04-23) — 작업표 ⋯ 드롭다운 뷰포트 경계 처리
- 하단 가까이 있는 행에서 메뉴가 아래로 펼쳐져 화면 밑에 묻히는 문제
- 수정:
  - 오픈 시 버튼의 위/아래 여유 공간을 비교해 **위로 플립** (space above/below + 추정 높이)
  - 우측 잘림 방지를 위해 `left` 값도 viewport 폭에 맞춰 조정
  - `.task-rowmenu-pop` 에 `max-height: calc(100vh - 24px); overflow-y: auto` 추가 — 극단적으로 긴 메뉴도 내부 스크롤

## v0.9.4_38 (2026-04-23) — 작업표 ⋯ 드롭다운 클리핑 수정
- 원인: `.left-pane`의 `overflow-x/y` 로 absolute 포지션 드롭다운이 잘려 보이지 않음 (메뉴가 "올라오지 않음")
- 수정:
  - `TaskRowMenu` 팝업을 **`position: fixed`** 로 전환 → 컨테이너 overflow 영향 없음
  - `openMenu()` 에서 버튼의 `getBoundingClientRect()` 로 좌표 계산 후 설정
  - `z-index: 9999`
  - 스크롤 발생 시 자동 닫힘 (좌표가 어긋나지 않도록)

## v0.9.4_37 (2026-04-23) — 기술자료 "자료 링크 복사" 명칭 + 작업표 ⋯ 드롭다운
### 기술자료
- "자료 ID 복사" → **"자료 링크 복사"** (기능 동일)
  - 브레드크럼 복사 버튼, ⋯ 메뉴 항목 모두 변경
### 작업표 (TasksPage)
- 기존 "자료"(📎) 컬럼과 "액션" 컬럼을 **하나의 ⋯ 드롭다운 컬럼**으로 통합
  - 컬럼 헤더: `⋯` (기존 "자료"/"액션" 제거)
  - `col-act` 컬럼 정의 및 렌더 케이스 완전 제거
- `TaskRowMenu` 드롭다운 항목
  - **작업 링크 복사** — `{origin}/tasks?id={taskId}` 복사 + 완료 토스트
  - **기술 자료 보기** — 연결된 KB 자료가 있으면 `/articles?id={articleId}` 로 이동 (없으면 안내 토스트)
  - **파일 첨부** — 기존 첨부 모달 오픈 (카운트 배지 유지)
  - **수정 / 삭제** (edit 권한)
  - **베이스라인 재설정** (admin)
  - **이 프로젝트 숨기기** (depth 0 root)
- ArticlesPage URL 핸들러: 기존 `?ref=` 뿐 아니라 **`?id=NNN`** 도 지원 → task 쪽에서 articleId 로 바로 링크 가능
- 첨부 개수 배지는 ⋯ 버튼 우상단 `sup` 로 유지

## v0.9.4_36 (2026-04-23) — "자료 ID 복사" → 공유 가능한 링크로
- 기존: refCode 문자열(예: `GEN-A-21`)만 클립보드에 복사 → 수신자가 수동으로 검색해야 함
- 변경: **`{origin}/articles?ref={refCode}`** 형태의 URL 을 복사
  - 수신자가 링크를 열면 해당 자료로 **자동 진입** (프로젝트 전환 + 자료 선택)
  - URL 정리: 진입 후 `?ref` 쿼리는 `history.replaceState` 로 제거
- 백엔드 신규 API: `GET /api/kb/articles/by-ref/{ref}` — refCode 로 자료 1건 조회
- 복사 완료 시 하단 중앙 **토스트** 표시 ("공유 링크가 클립보드에 복사되었습니다", 1.8s)
- 메뉴 항목명은 기존 "자료 ID 복사" 유지

## v0.9.4_35 (2026-04-23) — 기술자료 트리 위치 변경 (드래그앤드롭 재정렬)
- 기존: 노드를 다른 노드 위로 드래그하면 **자식으로 이동**만 가능
- 변경: 행 내부를 3 구역으로 나눠 위치 제어
  - **상단 25%** → 대상 **위에 형제**로 삽입 (before)
  - **중앙 50%** → 대상의 **자식으로 이동** (into, 기존 동작 유지)
  - **하단 25%** → 대상 **아래에 형제**로 삽입 (after)
- 시각 표시: `before`/`after` 는 상·하단에 2px 네이비 인디케이터 라인, `into` 는 기존 파란 배경 + 점선 테두리
- 재정렬 시 형제 목록 전체의 `sortOrder`를 10 단위로 일괄 갱신 (**직렬 for-await** 적용 — CLAUDE R5 규칙)
- 트리 빈 영역에 드롭 시 **루트로 이동**
- 자기 자신/후손 쪽 이동은 차단

## v0.9.4_34 (2026-04-23) — 기술자료 트리 최상위(루트) 추가 버튼
- v0.9.4_27 에서 상단 "+ 새 자료" 버튼을 제거한 이후, 최상위(루트) 자료/폴더를 추가할 UI 가 없던 문제
- 좌측 트리 하단에 `.kb-tree-addroot` 영역 추가
  - `+ 자료 추가` — 최상위 문서 생성 (제목 "제목 없음" + 편집 모드 자동 진입)
  - `폴더 추가` — 최상위 폴더 생성 (제목 "새 폴더")
- 기존 하위에서 `⋯` 메뉴의 "하위 자료 추가" 기능은 유지

## v0.9.4_33 (2026-04-23) — 분석 "지연 프로젝트" 정의를 백엔드와 통일
- 문제: 상단 대시보드(backend `overdue_root`)와 분석 페이지 하단 카드(client 집계, 개인/팀/그룹 scope)의 "지연 프로젝트" 정의가 달라, 전체가 개인보다 작게 나오는 역전 발생 가능
  - 기존 client: `root 자신 status <> 'completed' AND root.end < 오늘`
  - 기존 backend: `root.end < 오늘 AND 하위 leaf 중 미완료가 하나 이상`
- 수정: client `overdueRoot` 를 backend 규칙과 동일하게 재구현
  - scope 로 필터된 `leaf` 를 root 별로 그룹화
  - root 판정: `root.end < 오늘 AND (leaf 중 status <> 'completed' 존재 OR leaf 가 없으면 root.status <> 'completed')`
- 결과: 전체 ≥ 개인/팀/그룹 의 집합 관계가 복원됨. 상·하단 카드 간 수치 역전 해소.

## v0.9.4_32 (2026-04-23) — 간트 오늘 센터링 로직을 실제 사용처(TasksPage)로 이동
- 지난 v0.9.4_30/31 은 `GanttChart.tsx` 를 수정했으나, 실 화면의 간트는 `TasksPage.tsx` 내장 렌더러가 그림 → 효과 없음
- `TasksPage.scrollToToday` 를 **오늘 - 14일** 기준에서 **오늘 가로 중앙**(`todayX - clientWidth/2`) 으로 변경
- 초기 스크롤 로직을 `setTimeout 100ms` + `useEffect` → **`useLayoutEffect`** (페인트 직전) 로 변경
  - `clientWidth === 0` 인 동안에는 skip → 첫 실제 렌더에서 즉시 중앙 정렬
- "오늘" 버튼 툴팁: `오늘 날짜 기준(-14일)으로 간트 차트 이동` → `오늘을 간트 차트 중앙으로 이동`

## v0.9.4_31 (2026-04-23) — 간트 오늘 센터링 깜빡임 제거
- `useEffect` → `useLayoutEffect` 로 변경: React 가 DOM 을 그리기 직전(페인트 전)에 `scrollLeft`를 세팅
- `scrollTo({ behavior: 'auto' })` → `scrollLeft = target` 로 단순화 (smooth 애니메이션 제거)
- 결과: 초기 진입 시 scrollLeft=0 으로 한 번 보였다가 중앙으로 이동하는 깜빡임 없음

## v0.9.4_30 (2026-04-23) — 간트 차트 오늘 위치 자동 센터링
- `GanttChart` 마운트 시 "오늘"의 가로 위치(`todayOffset * colW`)가 뷰포트 가로 중앙에 오도록 `wrapRef.scrollTo({ left: target })`
- `todayOffset`이 범위 밖이면 스크롤 안 함
- 한 번만 자동 센터링(`didCenterRef`) — 사용자가 수동으로 스크롤한 뒤에는 덮어쓰지 않음
- 줌(zoom) 변경 시에는 다시 센터링하도록 플래그 리셋

## v0.9.4_29 (2026-04-20) — 검색 드롭다운 오버플로 + 검색 패널 렌더 수정
### 검색 드롭다운 잘림 수정
- 기존 `left: 0; right: 0` 고정폭 → 내용 길이에 맞춰 확장 (`width: max-content; min-width: 640px; max-width: 880px`)
- 오른쪽 정렬(`right: 0`) 로 변경 — 검색창이 우상단에 있을 때 창 밖으로 나가지 않음
- 스니펫/제목에 `overflow-wrap: break-word` 로 한글·파이프 표 내용도 줄바꿈
### 검색 전용 패널 결과 렌더 수정
- 기존: 본문 pane(`overflow-y: auto` + 패딩)의 flex column 안에서 smpanel 이 적절한 높이를 갖지 못해 결과 영역이 0 높이로 스크롤 불능
- 수정:
  - 검색 모드일 때 pane 에 `.kb-article-pane-search` 부가 → `padding: 0; overflow: hidden; gap: 0`
  - `.kb-smpanel { flex: 1 1 auto; min-height: 0; width/height: 100% }`
  - `.kb-smp-results { flex: 1 1 auto; min-height: 0; overflow-y: auto }` 로 내부 스크롤만 동작

## v0.9.4_28 (2026-04-20) — 검색 전용 패널 (본문 영역 차지) + 필터 칩
### 검색창
- 좌측 돋보기 아이콘 제거, 우측에 **검색 실행 버튼**(파란 돋보기) 추가
- 박스 `min-width: 480px`, `flex: 1`로 확장
- Enter / 돋보기 클릭 / 드롭다운 하단 "모든 결과 표시" 클릭 → **검색 전용 패널 진입**
### 검색 전용 패널 (본문 영역)
- 상단: 필터 칩(파란색) 나열, 각 칩 우측 `×`로 제거
- 칩 옆 `+` 버튼 / 입력란 "텍스트 검색 또는 필터 추가" 에 Enter 입력으로 새 필터 추가
- 여러 필터를 공백 조인해 FULLTEXT(natural language) 조회 (100건)
- 결과: `프로젝트 / <프로젝트명> / 기술 자료 / <refCode>` 브레드크럼 + 제목(폴더/문서 아이콘) + 우측 업데이트 시각(초 단위) + 본문 발췌(검색어 하이라이트)
- 패널 상단 우측 `×` 버튼으로 닫기 → 기존 자료 뷰 복귀
- "관련성을 기준으로 정렬하여 N개 결과 표시" 헤더

## v0.9.4_27 (2026-04-20) — 메타 행 통합 / 상단 정리 / 전역 검색 드롭다운
### 상단 메타 행 통합
- 기존에 작성자 행 밑에 별도 `kb-article-tags` 행(태그/공개범위)이 있어 공개범위가 중복 표시되던 문제
- 뷰 모드에서는 meta 행에 **태그 + 공개범위 뱃지**를 병합 (공개범위는 오른쪽 끝 정렬)
- 편집 모드는 기존 `kb-article-tags` 행(태그 입력 + 공개범위 select)을 그대로 유지
### 상단 바
- "+ 새 자료" 버튼 제거 — 하위 자료 추가/트리 자료 생성으로 이동
### 전역 검색 드롭다운
- 기존 모달(`kb-search-overlay`) 제거, 검색창 하단 **앵커 드롭다운**으로 대체
- 타이핑 중 250ms 디바운스로 자동 검색 (`projectId=null`로 **전역 검색**)
- 각 결과 행:
  - 상단: `프로젝트 / <프로젝트명> / 기술 자료 / <refCode>` 브레드크럼
  - 제목 + 아이콘(폴더/문서) + 우측 `업데이트 YYYY-MM-DD HH:mm`
  - 본문 발췌(snippet) + 검색어 **하이라이트**(`<mark>`)
- 하단 "모든 결과 표시" 링크 + `Enter` 키 힌트
- 결과 클릭 시 해당 프로젝트로 자동 전환 + 자료 선택
- 검색창 외부 클릭 시 닫힘, `X` 지우기 버튼, Esc 키로 닫기

## v0.9.4_26 (2026-04-20) — Mermaid 전처리 강화 (Syntax error 재발 방지)
- 이전 버전의 `%% 주석 삽입` 전처리가 class 블록 내부에서 mermaid 파서 오류를 유발하던 문제
- 수정:
  - turndown 이 섞어 넣은 `\\`, `\_`, `\*` 등 마크다운 이스케이프를 Mermaid 전처리 단계에서도 원복
  - `&nbsp;` 빈 줄 라인 제거
  - class 블록 **내부**의 비메소드/비필드 설명 라인은 주석화 하지 않고 **삭제** (mermaid 는 `{}` 내부에 주석 허용 안 함)
  - 메소드/필드 판정: `+/-/#/~` 가시성 prefix, `(...)` 포함, `name : Type` 형태
  - class 블록 **바깥**의 단순 설명 텍스트만 선택적으로 `%% ...` 주석화

## v0.9.4_25 (2026-04-20) — 다이어그램 내부 마크다운 이스케이프 원복
- 원인: 리치 에디터 저장 경로에서 turndown 이 `\`, `_`, `*`, `[`, `]` 등을 마크다운 이스케이프 → PlantUML/Mermaid 원문에 `\\n`, `AUDIO\_TRANS` 같은 문자열이 섞여 파서 에러
- 수정: `wrapDiagramBlocks()`에서 자동 감싸는 다이어그램 본문에 `unescapeDiagramLines()` 적용
  - `\\`, `\_`, `\*`, `\{`, `\}`, `\[`, `\]`, `\(`, `\)`, `\#`, `\+`, `\-`, `\.`, `\!`, `\>`, `\~`, `\|`, `` \` `` 되돌림
  - 빈 단락 보존용으로 끼워진 `&nbsp;` 라인 제거
- `\@startuml` / `\@enduml` 처럼 `@`가 이스케이프된 경우도 시작/종료 감지

## v0.9.4_24 (2026-04-20) — 다이어그램 자동 감싸기 (fenced code block 없이도 렌더)
- 리치 에디터에서 `@startuml ... @enduml` 또는 `classDiagram`/`flowchart`/`sequenceDiagram` 등을 일반 문단으로 작성해 저장하면, 마크다운에는 ``` 펜스 없이 들어가 렌더되지 않던 문제
- `wrapDiagramBlocks()` 전처리 추가:
  - `@start{uml|mindmap|salt|wbs|gantt|yaml|json} ... @end...`를 만나면 ` ```plantuml ` 블록으로 자동 감쌈
  - Mermaid 키워드(`classDiagram|flowchart|sequenceDiagram|graph [TD|LR|…]|gantt|stateDiagram|erDiagram|journey|pie|mindmap|timeline`)로 시작하는 블록을 빈 줄 전까지 ` ```mermaid ` 로 감쌈
  - 이미 fenced 된 코드블럭 내부는 건드리지 않음
- 본문 뷰 + 버전 미리보기 양쪽 적용

## v0.9.4_23 (2026-04-20) — 트리 상태 기억 + Mermaid 파서 관대 전처리
### 좌측 트리 상태 저장
- 확장 노드(`expanded` Set) → `localStorage['pmtool_kb_expanded_v1']`
- 선택 자료(`selectedId`) → `localStorage['pmtool_kb_selectedId_v1']`
- 마운트 시 복원, 변경 시 즉시 저장 → 재진입 시 동일 상태 유지
### Mermaid preprocess
- 파서 오류(`Expecting 'NEWLINE', ... got 'DEPENDENCY'`)의 흔한 원인 2가지 자동 보정
  - 제네릭 표기 `<T>` / `<K,V>` → mermaid 문법 `~T~` / `~K,V~` 로 변환
  - `class X { ... }` 내부의 설명 텍스트 라인(메소드/필드 형식이 아닌 한글 설명 등)을 `%%` 주석으로 변환 → 파서 오류 방지
- `@types`처럼 비교 연산자로 오인될 수 있는 케이스는 영문자/숫자/_ 뒤일 때만 치환

## v0.9.4_22 (2026-04-20) — Mermaid + PlantUML 다이어그램 렌더링
### Mermaid
- `mermaid` 패키지 추가, `components/Mermaid.tsx` 신설 — 런타임 SVG 렌더
- ReactMarkdown code 컴포넌트 오버라이드: ` ```mermaid ` 또는 `classDiagram|flowchart|sequenceDiagram|graph [TD|LR|…]|gantt|stateDiagram|erDiagram|journey|pie|mindmap|timeline` 키워드로 시작하는 코드블럭을 자동 감지 → `<Mermaid />`로 렌더
- 렌더 실패 시 원본 코드와 에러 메시지를 표시하는 fallback
### PlantUML
- `plantuml-encoder` 패키지 추가, `components/PlantUML.tsx` 신설
- `@startuml ... @enduml`이 없으면 자동으로 감쌈
- `https://www.plantuml.com/plantuml/svg/{encoded}` 에 `<img>` 로 요청해 렌더
- 언어 태그: ` ```plantuml `, ` ```puml `, ` ```uml ` + `@startuml|mindmap|salt|wbs|gantt|yaml|json` 시작 자동 감지
- 서버 접근 실패 시 에러 블록 표시

## v0.9.4_21 (2026-04-20) — TOC 스크롤 동작 수정 + 하위 자료 아바타 제거
### 색인(TOC) 클릭 → 본문 해당 위치 스크롤
- 원인: `scrollIntoView`가 창 단위로 동작해 sticky 헤더에 가려지거나 동작 안 됨 + ReactMarkdown 슬러그 생성 방식과 `extractToc`의 슬러그가 불일치 (복합 인라인 마크업이 있는 경우)
- 수정:
  - `scrollToHeading`: `.kb-article-pane`에서 `pane.scrollTo()`로 직접 스크롤, sticky 헤더 높이를 빼서 대상이 가리지 않도록
  - `childrenToText()` 헬퍼 — React children 재귀 평탄화로 텍스트만 추출 → `slugifyText()`로 통일된 id 생성
  - ReactMarkdown h1~h4 컴포넌트 모두 동일한 슬러그 로직 사용
  - `extractToc`도 h4까지 지원, 슬러그 규칙 통일
  - CSS `scroll-margin-top: 100px`로 sticky 헤더 보정
### 하위 자료 아바타 제거
- 작성자 앞의 주황색 원형 이니셜 아바타(🅾️ 표시) 삭제 — 이름만 표시

## v0.9.4_20 (2026-04-20) — 자료 뷰 레이아웃 개선 (빈 본문 축소 + 하위자료 테이블 + 메타 확장)
### 상단 메타
- `작성자: <이름> <4개월 전>` + `업데이트한 사람: <이름> <14일 전>` 형태로 확장 (updatedById가 비면 createdById 폴백)
- `formatRelative()` 추가 — 방금 전/분/시간/일/개월/년 전
- 각 항목 title 속성에 초 단위 정확한 일시 (`YYYY-MM-DD HH:mm:ss`)
### 빈 본문 영역 축소
- 본문이 비어있을 때 `.kb-article-body-empty` 클래스 부여
- `min-height: 0`, 여백 축소 → 안내 한 줄만 표시, 바로 아래 하위 자료 섹션 배치
### 하위 자료 테이블 개선
- 컬럼: `이름 | 작성자 | Last Updated`
- 작성자 셀: 원형 아바타 배지 (`.kb-avatar`) + 이름 (updatedById → createdById 폴백)
- Last Updated: 초 단위까지 표시, title에도 동일
- 이름 셀에 Star 아이콘(즐겨찾기 시각 표시)

## v0.9.4_19 (2026-04-20) — 자료 메타 표시 개선
- 작성자: `#46` (사용자 ID) → 해당 사용자의 **이름**으로 표시 (workers 맵에서 조회)
  - `workersApi.list()` 결과를 `workerMap: Map<id, name>`으로 보관
  - 매핑 실패 시 기존 `#ID` 폴백 유지
- 업데이트 시각: `2026-04-22` (날짜만) → **`2026-04-22 14:35:27`** (초 단위)
  - `updatedAt.replace('T', ' ').slice(0, 19)`

## v0.9.4_18 (2026-04-20) — 헤더 고정 + 공백/다중 엔터 저장 보존
### 자료 헤더 sticky 고정
- meta(작성자/업데이트/공개범위) · 제목줄 · 태그/공개범위를 `.kb-article-header-sticky`로 묶음
- `position: sticky; top: -24px`로 스크롤 시 상단 고정, 하단 경계선으로 분리

### 엔터·공백 저장 오류 수정
- 원인: 에디터의 빈 `<p></p>`가 turndown에서 사라져, 연속 Enter로 만든 공백 줄이 저장 후 모두 소실
- 수정: turndown 커스텀 룰 추가
  - `emptyParagraph`: 비어있는 `<p>`는 `\n\n&nbsp;\n\n`로 변환 → 뷰어에서도 공백 줄 유지
  - `br`: `<br>`(Shift+Enter 줄바꿈)을 markdown hard break(`  \n`)로 변환
- 뷰어의 `remark-breaks` + `white-space: pre-wrap`(최상위 단락)과 조합되어 다중 엔터·공백이 그대로 보임

## v0.9.4_17 (2026-04-20) — 뷰어 리스트 렌더/아이콘 위치/표 버튼 가시성
### 뷰어 리스트 렌더
- 원인: `white-space: pre-wrap`을 `li`에도 걸어둬 marked/remark-breaks가 생성한 공백이 그대로 출력 → 번호 마커와 내용이 줄바꿈되고 큰 간격
- 수정:
  - `white-space: pre-wrap`은 최상위 단락(`.kb-md-view > p`)에만 적용
  - `.kb-md-view li > p { margin: 0; display: inline; white-space: normal }` — 리스트 내부 단락은 tight 렌더
  - `.kb-md-view li { margin: 2px 0; white-space: normal }`
### 편집/더보기 버튼 위치
- `.kb-article-title-row`를 `justify-content: flex-start`로 변경, 제목을 `flex: 0 1 auto`로 만들어 아이콘 버튼이 제목 바로 오른쪽에 붙도록 수정
- 버튼 그룹에 `margin-left: 4px`로 살짝 간격
### TableBubble 가시성
- `transform: translate(4px, 4px)` — 표 좌상단 셀 안쪽에 배치 (기존 -30px로 컨테이너 바깥으로 나가 가려짐)
- `z-index: 50`으로 격상해 주변 요소(경계선/스크롤바)에 가리지 않음

## v0.9.4_16 (2026-04-20) — TableBubble 동작 복구 + 편집 푸터 정렬
### TableBubble 플로팅 ⚙ 버튼 수정
- 버그: 초기 렌더 시 컨테이너 ref가 붙기 전에 위치 측정이 실패하여 버튼이 뜨지 않음
- 수정: `.rte-content-wrap` 래퍼 ref를 부모(RichEditor)에서 생성하여 prop으로 전달
- 표 위치 탐색 로직을 ProseMirror API(`view.nodeDOM(tablePos)`) 기반으로 재작성 — 선택된 표를 정확히 찾음
- 바꿔쓴 이벤트: `selectionUpdate`, `transaction`, `focus` + window scroll/resize에서 위치 갱신
- 스타일: `transform: translate(-30px, -6px)`로 표 좌상단 바깥에 배치
### 편집 푸터 재배치
- 좌측 정렬로 변경 (`justify-content: flex-start`)
- 버튼 순서: **저장 및 게시 → 돌아가기** (기존 반대)

## v0.9.4_15 (2026-04-20) — 기술자료 본문 영역 겹침 해소
- `.kb-article-body`의 `flex: 1` → `flex: 0 0 auto`로 변경해 본문이 자연 높이를 가지도록 수정
  - 기존: 본문 컨테이너가 flex 확장되면서 하위 섹션(하위 자료/첨부/연결 작업/댓글)과 시각적으로 겹치는 현상
  - 수정 후: 본문이 내용 길이만큼 늘어나고, 그 아래로 하위 섹션이 정상 스택
- `.kb-md-view` 표 관련 중복 CSS 제거 — 앞서 추가한 `width: 100%; table-layout: fixed` 규칙이 확실히 적용되도록
- `.kb-article-body { width: 100%; overflow: visible }` 명시로 자식 콘텐츠 잘림 방지

## v0.9.4_14 (2026-04-20) — 기술자료 UX 다듬기
### 표 편집 UX
- 표 좌상단에 ⚙ 플로팅 버튼 추가 (`TableBubble`) — 커서가 표 안에 있을 때 표 위에 떠서 바로 메뉴 호출
  - 메뉴 항목: 위/아래 행 삽입, 왼쪽/오른쪽 열 삽입, 행/열 삭제, 셀 병합·분할, 헤더 토글, 표 삭제
- 본문 내 표는 가로폭 100% 고정, `table-layout: fixed`로 균등 분배, 셀 `word-break: break-word`
### 뷰어 여백·줄바꿈 보존
- Markdown 렌더에 `remark-breaks` 추가 → 단일 개행도 `<br>`로 반영
- `.kb-md-view p/li`에 `white-space: pre-wrap` → 공백·탭·연속 공백 보존
- 에디터에서도 `marked` `breaks: true`로 동기화
### 편집 액션 이동
- 제목줄의 "저장 및 게시 / 취소" 버튼을 본문 **하단 푸터**로 이동
- "취소" → "돌아가기" 명칭 변경
- 푸터: 우측 정렬, 상단 구분선, 버튼 확대(`btn-ghost`, `btn-primary-lg`)

## v0.9.4_13 (2026-04-20) — 리치 에디터 표 편집 메뉴 추가
- RichEditor 툴바에 "표 편집" 드롭다운(⚙) 추가
  - 위/아래에 행 삽입, 왼쪽/오른쪽에 열 삽입
  - 행 삭제, 열 삭제
  - 셀 병합/분할, 헤더 행 토글
  - 표 삭제 (빨간색 강조)
- 표 안에 커서가 있을 때만 활성화 (그 외에는 안내 툴팁 표시)
- `global.css`에 `.rte-table-menu`, `.rte-tm-item`, `.rte-tm-sep` 스타일 추가

## v0.9.4_12 (2026-04-20) — 기술자료 WYSIWYG 리치 에디터 도입
### 에디터 전면 교체 (tiptap 기반)
- 기존 Markdown 툴바 + textarea를 `RichEditor` 컴포넌트로 교체
- 의존성 추가: `@tiptap/react`, `@tiptap/starter-kit`, `@tiptap/extension-{link,image,underline,table,table-row,table-header,table-cell,text-style,color}`, `marked`, `turndown`, `@types/turndown`
- 툴바 기능
  - 블록 스타일: 일반 텍스트 / 제목 1~4 드롭다운
  - 인라인 서식: 굵게 / 기울임 / 취소선
  - 글자색 팔레트 (검정/빨강/주황/노랑/초록/파랑/보라/회색 + 기본)
  - 인용 / 인라인 코드 / 링크 / 글머리 기호 / 번호 목록 / 구분선 / 코드 블록 / 표(3×3) / 이미지 URL
- 모드 토글: 시각적(WYSIWYG) ↔ 마크다운(raw textarea)
  - 시각적 → 마크다운 전환 시 `turndown`으로 HTML→MD 변환 (취소선/표 커스텀 룰)
  - 마크다운 → 시각적 전환 시 `marked`로 MD→HTML 변환
- 저장 포맷은 기존과 동일하게 Markdown 유지 (뷰어 react-markdown 그대로 사용)
- `ArticlesPage` 내 기존 helper (`wrapSelection`/`prefixLine`/`insertLink`, `editorTextareaRef`) 및 lucide 아이콘 임포트 정리
- 스타일: `global.css`에 `.rte-*` 클래스와 ProseMirror 콘텐츠 스타일 추가

## v0.9.4_11 (2026-04-22) — 기술자료 Phase 2 (파트 #7~#10) 일괄 반영
### #7 Markdown 에디터 툴바 (tiptap 대안, 경량 구현)
- 편집 모드 textarea 위에 서식 버튼 툴바 추가
- H1/H2, 굵게(`**`), 기울임(`*`), 인라인 코드(`` ` ``), 목록(`- `), 인용(`> `), 링크(`[text](url)`), 코드 블록(` ``` `)
- `wrapSelection` / `prefixLine` 유틸로 선택 영역 래핑 또는 라인 시작 prefix 삽입
- 커서 위치 복원 (requestAnimationFrame)
### #8 트리 드래그앤드롭 이동
- 좌측 트리 행에 `draggable` + drop handler
- 드래그 하이라이트(`drag-over` 클래스, 파란 outline)
- 자기 자신 / 후손 위로 이동 차단 (순환 방지)
- 드롭 후 `kbApi.move` 호출 + 트리 리로드
### #9 변경 이력 (버전 관리)
- DB: `kb_article_versions` 테이블 신규 (idempotent 마이그레이션 `v0.9.4_kb_versions.sql`)
  - 컬럼: id, article_id, version_no, title, content, changed_by_id, changed_by_name, changed_at
- 백엔드: `saveVersionSnapshot` — update 호출 시 제목/본문 변경 감지되면 기존 상태를 버전으로 기록
- API: `GET /api/kb/articles/{id}/versions`, `GET /api/kb/versions/{id}`, `POST /api/kb/versions/{id}/restore`
- UI: 자료 상세 ⋯ 메뉴에 "변경 이력" → 모달
  - 좌측: 버전 리스트 (v1, v2, ... · 작성자 · 시각 · 문자 수)
  - 우측: 선택 버전 미리보기 (Markdown 렌더)
  - 복원 버튼 — ConfirmDialog 확인 후 `restoreVersion` 호출 (현재 상태도 새 버전으로 보존)
### #10 FULLTEXT 검색 활용
- 검색 쿼리 ≥ 3글자: `MATCH(title, content) AGAINST IN NATURAL LANGUAGE MODE` 관련도 순
- 쿼리 < 3글자: LIKE 폴백 (FULLTEXT 최소 토큰 길이 제약 대응)
- FULLTEXT 실행 실패 시 LIKE 폴백 재시도 (방어)
### 그 외
- CSS: `.kb-md-toolbar`, `.kb-tree-row.drag-over`, `.kb-ver-modal` 풀 스타일

## v0.9.4_10 (2026-04-22) — 기술자료 빈 본문 안내 메시지 + 자동 편집 조건 조정
- 제목만 저장 후 본문이 비어 있을 때 뷰 모드 유지 (이전에는 자동으로 편집 모드 재진입)
  - "신규 생성 직후(autoEditIdRef)" 조건만 자동 편집 유지, "초안 대상 자동 진입" 제거
- 빈 본문 안내 메시지 변경
  - 이전: "본문이 비어 있습니다. [편집 시작] 버튼"
  - 현재: "이 자료는 비어 있습니다. 내용을 추가하려면 **여기**를 클릭하십시오."
  - "여기" 링크 클릭 → 편집 모드 진입
- CSS: `.kb-empty-link` 파란 밑줄 링크 스타일

## v0.9.4_9 (2026-04-22) — 기술자료 Phase 1 (파트 #1~#6) 일괄 반영
### 1. 파일 첨부
- 백엔드: `KbService.uploadAttachment/listAttachments/getAttachment/deleteAttachment` (AttachmentService 패턴 재사용, `pmtool.upload-dir/kb/` 하위 저장)
- 컨트롤러: `POST /api/kb/articles/{id}/attachments` (multipart), `GET .../attachments`, `GET /api/kb/attachments/{id}/download`, `DELETE /api/kb/attachments/{id}`
- 프론트 API (kb.ts): `listAttachments`, `uploadAttachment`, `attachmentDownloadUrl`, `deleteAttachment`
- UI: 자료 본문 아래 "첨부 파일 N" 섹션 — 파일 추가 버튼 / 리스트(이름·크기·업로더·일시) / 다운로드·삭제 / ConfirmDialog 삭제 확인
### 2. 태그 UI
- 편집 모드: 태그 칩 인라인 편집 (쉼표/Enter 로 추가, 백스페이스/클릭으로 제거)
- 뷰 모드: `#태그` 칩 리스트 + "태그 없음" 안내
- 저장 시 `editTags` 가 update 페이로드에 포함
### 3. 즐겨찾기 UI
- 제목 왼쪽 ★ 버튼 — 클릭 시 `kbApi.toggleFavorite` + UI 즉시 반영
- 초기 로드 시 사용자 즐겨찾기 목록 가져와 별 색상 반영 (주황)
### 4. 댓글
- 백엔드: `KbService.listComments/createComment/deleteComment` + 컨트롤러 3개 엔드포인트
- 프론트: 본문 아래 "댓글 N" 섹션 — 목록(작성자·일시·본문) + textarea 입력 (Ctrl+Enter 등록) + 본인/관리자 삭제 버튼
### 5. 작업 ↔ 자료 링크 UI
- 본문 아래 "연결된 작업 N" 섹션 — 연결 리스트(#id · 작업명 · ×) + "작업 연결" 버튼으로 모달
- 모달: 작업명/ID 검색 가능한 리스트 (이미 연결된 작업 제외, 최대 40건)
- 작업 정보는 `tasksApi.list` 에서 가져와 `taskById` 맵으로 매칭
### 6. 공개 범위 UI
- 편집 모드: 태그줄 우측에 드롭다운 (전체 공개 / 그룹 공개 / 팀 공개 / 비공개)
- 뷰 모드: 동일 위치에 아이콘 배지 (🌐/👥/🔒)
- 저장 시 `editVisibility` 가 update 페이로드에 포함
### 그 외
- 공통 `.kb-sec-head / .kb-sec-add / .kb-sec-empty` 스타일 (섹션 3종에 재사용)
- 인쇄(PDF) CSS 에 새 섹션들 숨김 추가

## v0.9.4_8 (2026-04-22) — 초안 대상 자료 클릭 시 에디터 자동 진입
- 트리에서 **본문이 비어있는 문서**(생성 후 한 번도 게시/업데이트되지 않은 초안 대상)를 선택하면 뷰어 대신 **편집 모드**로 바로 진입
- 판정 조건: `kind === 'article' && (!content || content.trim() === '')`
- 폴더 클릭은 영향 없음
- 신규 생성 직후 자동 편집 진입(`autoEditIdRef`)과 함께 작동

## v0.9.4_7 (2026-04-22) — 기술자료 추가/삭제 UX 개선
- **추가**: 브라우저 native `prompt()` 제거 → **"제목 없음"** (또는 "새 폴더") 기본 제목으로 즉시 생성 후 좌측 트리에 바로 노출
  - 생성 직후 자동으로 편집 모드 진입 → 제목 입력창 포커스 상태에서 바로 타이핑 가능
  - `autoEditIdRef` 로 상세 로드 useEffect 와 동기화
- **삭제**: 브라우저 native `confirm()` → 공용 **`ConfirmDialog`** 사용
  - 제목 "자료 삭제" + 하위 자료 개수 안내 + 취소/삭제(빨강) 버튼
  - Enter = 삭제, Esc = 취소

## v0.9.4_6 (2026-04-22) — 기술자료 프로젝트 관리 UI (관리자 전용)
- 좌측 트리 상단 프로젝트 선택기 옆에 **⚙ 프로젝트 관리** 버튼 추가 (관리자만 노출)
- 클릭 시 `ProjectManagerModal` 오픈:
  - 기존 프로젝트 목록 (코드 · 이름 · 설명 · 액션)
  - 인라인 수정 (이름/코드/설명)
  - 삭제 (하위 자료 포함 확인 프롬프트)
  - 하단 + 새 프로젝트 추가 폼 (코드/이름/설명)
  - 코드는 대문자 자동 변환 (예: `ams` → `AMS`)
- 생성/수정/삭제 후 자동 목록 갱신
- 삭제된 프로젝트를 보고 있었으면 첫 번째 프로젝트로 자동 전환

## v0.9.4_5 (2026-04-22) — 기술자료 좌측 트리 정리
- 브레드크럼에서 프로젝트 선택 드롭다운 제거 → 좌측 트리 패널 상단으로 이동
- 좌측 하단의 **+ 폴더 / + 문서** 버튼 제거 (상단 "새 자료" 버튼 + 트리 행 호버 액션 + 루트 안내 버튼으로 충분)
- **새로고침 버튼** 을 하단에서 **프로젝트 선택기 오른쪽**으로 이동 (아이콘만, 28×28)

## v0.9.4_4 (2026-04-22) — 기술자료 브레드크럼 단순화
- 상단 경로에서 "프로젝트 /" 텍스트 제거 (프로젝트 선택 드롭다운 자체가 의미 전달)
- 결과: `📖 [GenAMS ▾] / 기술자료 / ...` 로 간결화

## v0.9.4_3 (2026-04-22) — 기술자료 자료 상세 액션 메뉴 + 하위 자료 섹션
- **자료 상세 상단 "더보기(⋯)" 드롭다운 메뉴 신규**
  - 하위 자료 추가 — 현재 자료 밑에 새 문서 생성 + 좌측 트리 펼쳐 즉시 선택
  - 자료 ID 복사 — refCode (예: GEN-A-55) 클립보드 복사
  - 파일 첨부... — (다음 버전 예정 알림)
  - PDF로 내보내기... — 브라우저 인쇄 다이얼로그로 PDF 저장
  - Markdown으로 내보내기... — 기존 export/md 엔드포인트
- **본문 아래 "하위 자료 N" 섹션 신규**
  - 현재 자료의 직계 child 목록을 테이블로 표시 (이름 · 자료번호 · 업데이트)
  - 빈 상태일 때 "등록된 하위 자료가 없습니다" 안내
  - 우상단 "+ 추가" 버튼 — 하위 자료 추가 (메뉴와 동일 동작)
  - 행 클릭 시 해당 하위 자료로 이동
- 하위 자료 추가 시 좌측 트리의 부모 노드 자동 펼침 (`handleCreate` 기존 동작)
- 인쇄 CSS (`@media print`) 추가 — PDF 저장 시 아티클 본문만 출력

## v0.9.4_2 (2026-04-22) — 상단 카드 프리셋 필터 정확도 개선 (Option A + B)
- 증상: 진행중/지연 카드 클릭 시 리스트 수가 카드 요약(N 프로젝트 · M 세부업무)과 불일치
  - 지연 클릭: 완료된 형제 작업까지 노출되어 리스트가 과다
  - 진행중 클릭: DB status='in-progress' 기준이라 0% 루트도 포함되어 요약 5개 + 1개 더 노출
- **Option A — 프리셋 뷰에서 `include_descendants=false`**
  - 진행중/지연/완료 카드 클릭 시 server `include_descendants` 끔
  - 지연 뷰: 완료된 형제 leaf 더 이상 노출 안 됨 → 카드 수와 정확히 매칭
- **Option B — 진행중 뷰 추가 클라이언트 필터**
  - `presetFilteredTasks` 메모 신설: 진행중 뷰에서 root 의 `computedProgress ∈ (0, 100)` 인 것만 허용
  - 요약 정의(서버 SQL `avg_prog > 0 AND avg_prog < 100`)와 완전 일치
  - 0% 루트 제외되어 카드 "5 프로젝트"와 리스트 수 일치
- 일반 조회(카드 클릭 없이 수동 필터)는 `include_descendants=true` 유지 → 트리 일관성 정책 그대로

## v0.9.4_1 (2026-04-22) — 기술자료(Knowledge Base) MVP 골격
- **좌측 사이드바 2번째 위치에 "기술자료" 메뉴 신설** (BookOpen 아이콘, `/articles`)
- **DB 스키마 신설** (`migrations/v0.9.4_kb.sql`, idempotent):
  - `kb_projects` (지식베이스 전용 공간 — GEN/POM/VIX 3개 시드 자동 등록)
  - `kb_articles` (문서 + 폴더 트리, project 별 자동 채번 `GEN-A-55` 형식)
  - `kb_article_tags` / `kb_article_favorites` / `kb_article_attachments` / `kb_article_comments` / `kb_article_task_links`
  - FULLTEXT 인덱스 (title, content)
- **백엔드**:
  - 엔티티: `KbProject`, `KbArticle`, `KbArticleTag`, `KbArticleTaskLink`
  - Repository 4개
  - `KbService` — 프로젝트/문서 CRUD, 트리 조회, 초안 저장/게시, 이동·삭제(재귀), 태그, 검색(LIKE), 작업 링크, 즐겨찾기
  - `KbController` — `/api/kb/*` 엔드포인트 전체 (프로젝트·문서·검색·태그·링크·즐겨찾기·MD export)
- **프론트엔드** (`ArticlesPage.tsx`):
  - 3-pane 레이아웃 (좌 트리 · 중 뷰어/에디터 · 우 TOC)
  - 상단 바: 브레드크럼 (프로젝트 선택 드롭다운 포함), 자료 검색, 새 자료 버튼
  - 트리: 제목별 필터 · 접기/펼치기 · 호버 액션(하위추가/삭제) · 문서/폴더 아이콘 구분
  - 뷰어: `react-markdown` + GFM + `rehype-highlight` (코드 문법 하이라이팅)
  - 에디터: 기본 Markdown textarea (tiptap 은 다음 반복에 도입 예정)
  - 자동 TOC: H1~H3 추출, 클릭 시 해당 섹션 스크롤
  - 전역 검색 오버레이 (제목·본문 LIKE 검색)
  - Markdown 내보내기 (`/api/kb/articles/{id}/export/md`)
  - `자료 ID 복사` (GEN-A-55 → 클립보드)
- **초기 시드**: GenAMS (GEN) · POM · VIXWin (VIX)
- **프론트 의존성 추가**: `react-markdown`, `remark-gfm`, `rehype-highlight`, `highlight.js`

## v0.9.3_46 (2026-04-22) — 분석 "전체" scope 일관성 수정
- 증상: 팀원·팀장 계정으로 분석 페이지에서 "전체" 버튼 선택 시, 상단 KPI 는 전역인데 **하단 상태/우선순위 분포부터** 개인/팀 기준으로 집계됨
- 원인: `scopeWorkerIds` 의 `scope === 'all'` 분기에 **역할 기반 fallback**(admin/group-leader 만 null, 나머지는 팀/개인 필터)이 남아 있었음. 명시적 "전체" 선택 의도와 불일치.
- 수정: `scope === 'all'` 이면 역할 무관 `null` 반환 → 모든 하위 계산(상태/우선순위 분포, 팀 로드, 위험 작업 등)이 전역 데이터 기준으로 일관 표시
- 초기 진입 시 역할별 기본 scope 자동 선택(팀원→개인 등) 동작은 유지 (v0.9.3_27 정책)

## v0.9.3_45 (2026-04-22) — 삭제 커스텀 대화상자 · 날짜 커스텀 달력 팝오버
- **공용 ConfirmDialog 컴포넌트 신규**
  - 브라우저 기본 `confirm()` 대체 (디자인 통일, 제목/본문/버튼 커스터마이즈)
  - Props: `title`, `message`, `okLabel`, `cancelLabel`, `danger` (빨간 확인 버튼)
  - Enter = 확인, Esc = 취소, 바깥 클릭 = 취소
- **작업 삭제 대화상자 적용**
  - 기존 native confirm → 커스텀 모달로 교체
  - 제목 "작업 삭제", 본문에 작업명 + 하위 개수 + 되돌릴 수 없음 안내
  - 버튼: **취소 / 삭제** (danger 스타일)
- **커스텀 날짜 달력 팝오버 DatePopover 신규**
  - 네이티브 `<input type="date">` 대신 자체 구현 달력
  - 월 네비게이션 (◀ / ▶), 요일 헤더 (일요일 빨강/토요일 파랑)
  - 오늘 날짜 주황 테두리 강조, 선택일 네이비 채움
  - 하단 버튼: **오늘 / 취소 / 변경**
    - 오늘: 선택을 오늘로 이동 (아직 적용 안 함)
    - 취소: 변경 없이 닫기
    - 변경: 선택 값 확정 + 닫기 + onChange 호출
  - Enter = 변경, Esc = 취소, 바깥 클릭 = 취소
- DateCell 이 DatePopover 를 사용하도록 교체

## v0.9.3_44 (2026-04-22) — 모든 작업 추가 경로에 종료일 = 시작일+1 일괄 적용
- `addInlineTask` 도 종료일을 `start + 1일` 로 변경 (기존 start == end)
- 적용된 4개 경로:
  - "+새 작업" (상단 버튼) — `openNewTask(null)`  [v0.9.3_42 에서 적용됨]
  - "+아래에" (상단 버튼) — `addInlineTask` [이번 적용]
  - "+하위로" (상단 버튼) — `addInlineTask` [이번 적용]
  - 행 인라인 "+" — `addInlineTask` [이번 적용]

## v0.9.3_43 (2026-04-22) — 날짜 편집을 네이티브 input 토글 방식으로 전환
- 이전 오버레이 방식은 네이티브 input UI(연/월/일 필드)가 숨겨져 사용자가 불편함
- **DateCell 컴포넌트 신규** — 평상시 짧은 텍스트(26.04.14) / 클릭 시 `<input type="date">` 로 전환
  - 포커스 자동 + 가능한 브라우저에서 `showPicker()` 자동 호출
  - blur 또는 Esc 로 표시 모드로 복귀
- 기존 onChange 핸들러(shiftTaskDates / changeParentEnd / delta 계산) 그대로 전달
- CSS: 호버 시 파란 배경 힌트, 편집 중엔 파란 테두리 + 미세한 그림자
- 이전 `.date-cell-wrap` / `.date-overlay` CSS 제거, `.date-display` / `.date-input-native` 로 교체

## v0.9.3_42 (2026-04-22) — 신규 작업 종료일 기본값 · 날짜 편집 오버레이 수정
- **신규 작업 기본 종료일 = 시작일 + 1일**
  - `openNewTask` 에서 `end = addDays(today, 1)` 로 초기화
  - TaskModal 기본값도 `today()` → `tomorrow()` 로 동일
- **날짜 편집 오버레이 수정** — 단축 포맷 도입 후 클릭이 라벨에 먹혀 피커가 안 열리던 문제 해결
  - `.date-overlay` 에 `z-index: 2` 명시로 라벨 위에 위치
  - 라벨은 `pointer-events: none` 유지 → 모든 클릭이 투명 input 으로 전달
  - input 글자/커서 색 transparent 로 원 포맷 숨김 (피커만 네이티브 UI 표시)

## v0.9.3_41 (2026-04-22) — 작업 차트 4종 개선
- **"+ 새 작업" 최상단 삽입**
  - 모달로 신규 root 작업 생성 시 기존 root 의 최소 sortOrder - 10 으로 계산 → 목록 맨 위에 위치
- **페이지네이션 (23개/page, root 기준)**
  - `ROOTS_PER_PAGE = 23`, `page` state 도입
  - `filteredTasks` → sort + slice 해서 현재 페이지 root 만 `pagedTasks` 로 내려보냄
  - 페이지 변경 시 자동 맨 위로 스크롤
  - 하단 페이지네이션 UI (`.tasks-pager`): 처음/이전/N/M (프로젝트 범위)/다음/마지막
- **드래그앤드롭 정확도 개선 (한 칸 아래로 밀리는 버그 수정)**
  - 커서의 행 내 상/하반부 위치(`overHalf`)를 감지
  - 상반부 → 대상 앞에 삽입, 하반부 → 대상 뒤에 삽입 (사용자 시각적 의도 그대로)
  - 이전: 드래그 방향(up/down)으로만 판정 → 아래로 드래그 시 항상 대상 뒤에 삽입되어 "한 칸 아래" 현상
- **구분선도 담당자 지정/표시/수정 복원**
  - 백엔드 `TaskService`: 구분선 생성/수정 시 assignments 저장 허용 (이전엔 무시)
  - TaskModal: 구분선 모드에서도 담당자 섹션 표시 (이전엔 숨김)
  - TasksPage 구분선 행의 담당자 컬럼(`col-asgn`) 에도 이름 표시 + 클릭 시 편집 드롭다운
  - **그룹 노출 원리**: 자동 자기-할당 + 기존 visibleWorkerIds 범위 필터 재사용 → "생성한 계정의 그룹 기준" 자연 반영

## v0.9.3_40 (2026-04-22) — 작업 차트 시작일/종료일 축약 포맷
- 작업 차트의 시작일·종료일 컬럼도 `2026-04-14` → **`26.04.14`** 표시
- 공간 절약용 `shortDate()` 헬퍼 (TasksPage 전용) 추가
- 편집 가능한 날짜 셀은 **투명 `<input type="date">` 오버레이** 패턴 적용:
  - 표시: 짧은 포맷 텍스트 (span.date-label)
  - 클릭 시: 네이티브 date picker 열림 (`.date-overlay` 투명 input 에 focus → 피커 표시)
  - 변경 시 기존 로직 그대로 (shiftTaskDates / changeParentEnd / patchTask)
- 지연(overdue) 행의 종료일 빨간 글씨 스타일은 `.date-label` 에도 동일 적용
- 호버 시 점선 밑줄로 "클릭 가능" 힌트
- 기존 읽기 전용 `ro-text` 도 shortDate 포맷

## v0.9.3_39 (2026-04-22) — 날짜 표기 포맷 원복
- `26. 4. 4.` → `26.04.04` (v0.9.3_37 포맷으로 원복)
- 컬럼 폭도 v0.9.3_37 값으로 원복 (기간 118, 프로젝트 18%, 진행률 88)

## v0.9.3_38 (2026-04-22) — 날짜 표기 포맷 변경
- 분석 페이지 축약 날짜 포맷: `26.04.04` → **`26. 4. 4.`**
  - 월/일 0패딩 제거, 각 부분 사이 ". ", 끝에 "."
  - 예: `2026-04-27` → `26. 4. 27.`
- 기간 컬럼 폭 재조정 (118 → 140px), 프로젝트 18% → 16%, 진행률 88 → 84px

## v0.9.3_37 (2026-04-22) — 분석 마감 리스트 공간 최적화
- **날짜 표기 축약**: `2026-04-04` → `26.04.04` (YY.MM.DD)
  - 분석 페이지 `shortDate()` 헬퍼 신규, `rangeStr` 내부 적용
  - 마감 임박 위험 작업 테이블 `{tk.end}` · 피크 부하 날짜 컬럼에도 일괄 적용
- **셀 padding 축소** (3등분 카드 전용): 5px 6px → 3px 3px — 공간 확보로 기간 잘림 방지
- **컬럼 폭 미세 조정** (3등분 카드): 프로젝트 20→18%, 기간 140→118px, 잔여 72→66px, 진행률 90→88px

## v0.9.3_36 (2026-04-22) — 이번 주/달 업무 리스트 타이틀 완료/전체 표기
- 3등분 리스트 카드 타이틀 변경:
  - `이번 주 업무 (6)` → `이번 주 업무 (1/6)` (완료/전체)
  - `이번 달 업무 (24)` → `이번 달 업무 (3/24)`
- `지연 작업` 카드는 기존 형식 유지 (완료 개념 없음 — 모두 미완료)
- HelpHint 안내에 "(완료/전체) 형식" 설명 추가

## v0.9.3_35 (2026-04-22) — 마감 리스트 노출 행 5 → 7
- `.pa-due-scroll` max-height 158 → 210px (7행 + 헤더)

## v0.9.3_34 (2026-04-22) — 마감 리스트 진행률 한 줄 · 완료/전체 표기 · 5행 스크롤
- **진행률 셀 한 줄 유지** (100% 여도 줄바꿈 없음)
  - 진행률 바 56 → 46px, `.col-progress` 를 flex 로 구성 + `white-space: nowrap`
- **상단 KPI 카드 세부업무 "완료/전체" 형식** (이전: 전체 개수만)
  - "이번 주 업무": `dueThisWeekDone / dueThisWeek.length` — 예: `1/6`
  - "이번 달 업무": `dueThisMonthDone / dueThisMonth.length`
  - 라벨도 "세부업무" → "완료/세부업무" 로 명확화
- **지연/이번 주/이번 달 3등분 리스트를 5행까지만 보이고 이후 내부 스크롤**
  - `.pa-due-scroll` 래퍼 `max-height: 158px` (헤더 28 + 5 × 26)
  - thead 는 스티키로 고정
  - 전체 데이터 조회 가능하되 화면은 일정 높이 유지

## v0.9.3_33 (2026-04-22) — "이번 주/달 마감" → "이번 주/달 업무" + 모든 상태 포함
- 카드 라벨 변경
  - "이번 주 마감" → **"이번 주 업무"**
  - "이번 달 마감" → **"이번 달 업무"**
  - 상단 KPI, 3등분 리스트 카드, HelpHint 모두 통일
- 집계 로직 변경
  - 이전: `status ≠ completed AND end_date 범위 내` (미완료만)
  - 현재: `end_date 범위 내` (**완료 포함 모든 상태**)
- 기존 "마감 임박 위험 작업(7일)" 섹션은 "미완료 + 낮은 진행률 Top 8" 성격이 유지되도록 riskTasks 별도 계산 분리
- 빈 상태 메시지도 "마감 작업이 없습니다" → "업무가 없습니다" 로 수정

## v0.9.3_32 (2026-04-22) — 분석 마감 리스트 텍스트 스타일 통일
- 3개 카드(지연/이번주/이번달)의 셀 텍스트가 기본 `.pa-tbl` 스타일(11px, 일반 굵기, 단일 회색톤)로 통일
- 기존 compact 오버라이드(`.pa-tbl-compact`, 10px, 2가지 색상, 굵은 잔여)를 제거
- **잔여 컬럼은 "지연 작업" 카드에서만 빨간색(`#dc2626`)** 나머지 카드는 일반색 유지
- table-layout: fixed + col-ellipsis 로 좁은 폭에서 긴 텍스트 말줄임 적용

## v0.9.3_31 (2026-04-22) — 분석 마감 리스트 컬럼 분리 · 프로젝트명 조회 버그 수정
- **컬럼 분리**: "작업명·기간" 을 한 셀에 2줄로 넣었던 것을 → **각기 다른 컬럼(한 줄)** 로 분리 복원. 요청 스펙 준수.
- **프로젝트 명 조회 버그 수정**
  - 원인: root 조상 탐색에 `effTasks`(scope 필터 결과)만 사용 → 상위 작업이 scope 에 안 보일 경우 조상 체인이 끊어져 '-' 표시
  - 수정: `allTasks` (unfiltered) 기반으로 root 조상 이름 조회 → 담당자와 무관하게 항상 최상위 프로젝트명 표시
- CSS `table-layout: fixed` 로 좁은 3등분 레이아웃에서 ellipsis 안정화

## v0.9.3_30 (2026-04-22) — 분석 마감 리스트 3종 가로 3등분 레이아웃
- 지연 / 이번 주 / 이번 달 마감 카드를 **한 줄 3등분** 으로 나란히 배치
- 각 카드 내부 테이블 compact 화: 작업명과 기간을 한 셀에 2줄로 표시 (`작업명` 위, `기간` 아래 작게)
- 컬럼 구성 유지: 프로젝트 · 작업명·기간 · 잔여 · 진행률
- CSS `.pa-row-3`, `.pa-tbl-compact` 추가

## v0.9.3_29 (2026-04-22) — 완료 카드 클릭 · 분석 페이지 마감 리스트 3종 추가
- **완료 카드 클릭 가능**
  - 상단 통계 카드 중 완료도 진행중/지연과 동일하게 클릭 가능
  - 클릭 → `/tasks?view=completed` → `fStatus='completed'`, 완료 숨기기 해제
  - active 상태 녹색 테두리·좌측 바 강조
- **분석 페이지: 상태/우선순위 분포 아래에 리스트 카드 3종 신규 추가**
  - `지연 작업` — 오래 지연된 순
  - `이번 주 마감` — 마감 임박 순
  - `이번 달 마감` — 마감 임박 순
  - 컬럼 구성: **프로젝트 · 작업명 · 기간(시작~종료) · 잔여 · 진행률** (스펙 그대로)
  - 잔여: 음수면 빨간색 "N일 초과" / 0이면 "오늘" / 양수면 "N일 남음"
  - 진행률 색상: <50% 빨강 / <80% 주황 / 그 이상 녹색
  - 각 리스트 상위 50개 표시, 초과 시 전체 건수 하단 안내
  - 마일스톤·구분선 제외 (v0.9.3_27 정책 유지)

## v0.9.3_28 (2026-04-22) — 분석 scope 대상 검색 가능 드롭다운
- 기존 `<select>` 로는 항목이 많을 때 찾기 불편 (특히 개인 수십 명)
- 신규 공용 `SearchableSelect` 컴포넌트 도입 (라이브러리 없이 순수 React)
  - 포커스 시 전체 목록, 타이핑으로 label·sub·keywords 부분 매칭
  - 키보드 지원: ↑/↓ 이동, Enter 선택, Esc 취소
  - 바깥 클릭 감지로 닫힘
- 분석 페이지 3곳 교체:
  - 그룹 선택 (그룹명 검색)
  - 팀 선택 (팀명 + 상위 그룹명 보조표시, 둘 다로 검색)
  - 사용자 선택 (이름 + 직급·소속 보조표시, loginId 로도 검색)
- CSS `.ss-*` 스타일 추가 (기존 디자인과 통일)

## v0.9.3_27 (2026-04-22) — 분석 기본 scope 역할별 · 구분선 전체 제외
- **분석 페이지 진입 시 역할 기반 기본 scope 자동 설정**
  - 관리자 → `전체`
  - 그룹장 → `그룹` (본인 소속 그룹)
  - 팀장 → `팀` (본인 소속 팀)
  - 팀원 → `개인` (본인)
  - 초기 1회만 적용 (`initialScopeApplied` ref) — 사용자가 수동 변경 시 이후 유지
- **구분선(divider) 을 모든 분석/리포트/현황 집계에서 제외**
  - 프론트:
    - `AnalyticsPage.effTasks` 에 `!t.isDivider` 추가
    - `ReportsPage.effTasks` 에 `!t.isDivider` 추가
    - `WorkersPage.assignedTasks` (업무 현황) 에 milestone + divider 필터 추가
  - 백엔드 SQL 뷰 갱신 (마이그레이션 `v0.9.3_divider_exclude_views.sql`):
    - `v_leaf_tasks`: `is_divider = 0` 및 leaf 판정에도 divider 제외
    - `v_overdue_tasks`: 마일스톤/구분선 제외
    - `v_worker_load`: 새 `v_leaf_tasks` 기준으로 자동 반영
  - 기존 `AnalyticsService.summary()` SQL 은 이미 `is_divider = 0` 조건 포함 (v0.9.3_16)

## v0.9.3_26 (2026-04-22) — 카드 active 표시 · 전체작업 리셋 · 분석 빈상태 일관성
- **상단 카드 active 시각화**
  - `Zustand` 경량 store(`useViewStore`) 신규: Layout/TasksPage 간 현재 view 공유
  - 선택된 카드: 테마 색상(파랑/주황/빨강) outline + 좌측 3px 바 + 그림자 강조 + 살짝 떠오름
- **전체 작업 클릭 오류 수정**
  - 이전: `/tasks` 로만 이동 → 직전 진행중/지연 필터가 그대로 남아 있어 "전체" 로 보이지 않음
  - 현재: `/tasks?view=all` 로 이동 + 모든 필터(status/priority/assignee/date/hide_completed/overdue/milestone) 기본값으로 리셋
  - `fStartFrom` 은 기본값(3개월 전)으로 복원
- **분석 페이지 Scope 필터로 0건일 때 표시 일관성**
  - 이전: 일반 사용자(예: 김단아)가 분석 진입 → 본인 담당 작업 0건이면 "등록된 작업이 없습니다" 전체 빈화면
  - 현재: DB 자체에 작업이 없을 때만 빈화면. Scope 필터로 0건인 경우는 **KPI 카드 전부 0 으로 표시** (차트/리스트 영역도 동일 레이아웃 유지)
- 사용자가 수동으로 필터 초기화 버튼 클릭 시 store view 도 함께 해제 → 카드 강조 자동 제거

## v0.9.3_25 (2026-04-22) — 분석 Scope 세부 대상 선택 · 상단 카드 프리셋 버그 수정
- **상단 카드 프리셋(진행중/지연) 버그 수정**
  - 이전: `useRef`로 첫 진입 시에만 적용 → 재클릭/재진입 시 필터 반영 안 됨
  - 현재: `view` 쿼리파라미터가 있을 때마다 적용 후 URL 정리 → 매 클릭 정상 동작
  - 또한 **기간 필터(startFrom/To, endFrom/To) 자동 해제** → 헤더 summary(전역 기준)와 결과 수 일치
- **분석 페이지 Scope 대상 드롭다운 추가**
  - `그룹` 선택 시: 전체 그룹 목록(depth 1 org) 드롭다운 (예: AI연구소, GenAMS개발그룹 등)
  - `팀` 선택 시: 전체 팀 목록(depth 2 org) 드롭다운 (그룹명 · 팀명 형식)
  - `개인` 선택 시: 전체 사용자 목록 드롭다운 (이름 · 직급 · 소속 표시)
  - 초기값은 현재 사용자 본인의 그룹/팀/자신으로 자동 설정
  - 선택된 대상의 하위 조직 전체를 포함하여 담당자 집합 계산
- CSS `.scope-select` 스타일 추가

## v0.9.3_24 (2026-04-22) — 상단 카드 클릭 이동 · 분석 페이지 Scope 선택
- **상단 통계 카드 클릭 이동 (Layout)**
  - `전체 작업` 클릭 → `/tasks` (기본 상태)
  - `진행중` 클릭 → `/tasks?view=inprogress` → status='in-progress' 필터 자동 적용
  - `지연` 클릭 → `/tasks?view=overdue` → 지연만 체크박스 자동 on
  - `완료`는 클릭 불가 (요청 사양)
  - 클릭 후 URL 쿼리파라미터는 자동 정리 (재접속 시 중복 적용 방지)
  - 호버 시 살짝 떠오르는 효과
- **분석 페이지 Scope 선택 추가** (전체/그룹/팀/개인)
  - `전체`: 역할 기반 기본 동작 (admin=전체, 팀장=팀, 사용자=본인)
  - `그룹`: "그룹 레벨 조상 하위 전체" 담당자가 포함된 작업만 분석
  - `팀`: 현재 소속 org 및 하위 담당자가 포함된 작업만 분석
  - `개인`: 본인이 담당자로 포함된 작업만 분석
  - Scope 선택 시 **공통 KPI 3개(전체/진행률/지연)도 로컬 집계로 전환** (해당 범위 스냅샷). `전체` 일 때만 서버 summary 사용
- CSS: `.scope-group`, `.scope-btn` 버튼 그룹, `.stat-card.clickable` 호버 효과 추가

## v0.9.3_23 (2026-04-22) — 분석 페이지 KPI 를 상단 대시보드와 일치 (Option C)
- 증상: 상단 헤더 요약(29 프로젝트/64%/지연 1)과 분석 페이지 요약(32 프로젝트/55%/지연 20)이 달라 혼란
- 원인: 두 영역이 서로 다른 데이터 소스·공식 사용 (서버 SQL recursive CTE vs 클라이언트 기간 가중 JS 계산)
- **수정**: 분석 페이지가 **동일한 서버 summary API**(`/api/analytics/summary`) 를 추가 호출하여 공통 카드의 값을 서버 기준으로 대체
  - `전체 작업` 프로젝트/세부업무 → `summary.total_root / total_leaf`
  - `전체 진행률` → `summary.avg_progress` (프로젝트 기준 평균, 기간 무관)
  - `지연 작업` 프로젝트/세부업무 → `summary.overdue_root / overdue_leaf`
  - `일정 대비(SPI)` 는 기간 기반 지표이므로 새 `overallProgress` 로 재계산
- **기간 필터 유지 영역**: `이번 주/달 마감`, `피크 동시 작업`, `위험 작업 리스트`, `상태/우선순위 분포`, `팀 로드` 등은 로컬 계산 유지 (조회 기간 필터 영향 받음)
- HelpHint 안내 문구도 "전역 기준" 명시로 갱신

## v0.9.3_22 (2026-04-22) — 작업 트리 일관성 보장 (include_descendants)
- **증상 ([오산시, Smart AI] 케이스)**: 하위 작업을 완료 처리 → 하위가 필터(기간) 밖으로 탈락 → 부모는 보이는데 자식이 감춰져 **부모가 리프처럼 표시**되고 진행률/상태가 0/not-started 로 보임
- **근본 원인**: `include_ancestors=true`는 조상만 포함, **후손은 포함하지 않음** → 필터 통과한 부모의 자식이 필터에서 걸러지면 트리 구조가 깨짐
- **수정**:
  - 백엔드: `TaskFilter` 에 `includeDescendants` 플래그 추가, `TaskController` 쿼리 파라미터 `include_descendants` 수용
  - `TaskService.listMain`: 재귀 CTE로 필터 통과한 행의 **모든 하위 자동 포함** (필터 조건 무시)
  - 프론트: `buildFilter` 기본값 `include_descendants: true` 지정
- 결과: 부모가 보이면 자식 전부 보임 → 트리 일관성 유지, 부모 진행률/상태 정상 계산
- 기존 동작 영향 없음 (include_ancestors 와 독립적으로 작동, 기본 true 지정으로 프론트 자동 활성화)

## v0.9.3_21 (2026-04-21) — 화면 속도/성능 개선 (안전 영역만)
- **CLAUDE.md R5 금지 영역은 전부 건드리지 않음** — shiftTaskDates/간트 드래그 직렬 유지, visibleWorkerIds/editableWorkerIds 로직 동일, effectiveRole 우선순위 유지
- **filteredTasks: 루트 ID 캐싱**
  - 이전: 각 task 마다 `getRootId()` 조상 체인을 중복 순회 → O(n × depth)
  - 이후: `rootIdCache` 도입, 루트까지 walk한 **경로 전체**를 캐싱하여 두 번째 호출부터 O(1) — 전체 O(n) 수렴
- **patchTask parentUpdates: find() → Map.get()**
  - O(n × m) → O(n + m). 상위 작업 date 재계산 응답 반영 속도 개선
- **computedProgress: 구분선 집계 제외**
  - 상위 작업 진행률 계산 시 divider 를 skip (정확성 + 미미한 연산 절감)
- **CSS: `.gantt-body` 에 `contain: layout paint`**
  - 간트 바 이동/드래그 시 문서 리플로우 범위를 body 내부로 격리 → 간트 영역 외부 레이아웃 재계산 생략
- 기능 변경 없음 (비회귀) — 권한/권한 범위/우선순위/기본 동작 모두 동일

## v0.9.3_20 (2026-04-21) — 구분선 기본 라벨/배경 정돈
- 구분선 placeholder 및 빈 이름 기본값: 두꺼운 실선(`━━━━━━━━━━━━━`) 사용
  - 입력 예시: `━━━━━ 1분기 · 기획 ━━━━━`
  - 빈 입력 시 렌더 기본: `━━━━━━━━━━━━━`
- 라벨 칩 배경 제거 (`#e2e8f0` → 투명) — 행 배경만 유지하고 글자는 텍스트만 깔끔하게
- 호버/선택 상태에 따라 글자 색만 변경 (배경 강조 제거)

## v0.9.3_19 (2026-04-21) — 구분선 행 높이/호버 효과 정돈
- **높이 일치**: 일반 작업 행과 동일하게 `height: 26px; padding: 0 6px` 로 통일 (이전: `height:auto` 로 축소됨)
- **호버 시 전체 행 반전**: 마우스 오버 시 모든 셀(sticky 포함)이 진한 회색(`#cbd5e1`)으로 덮여 구분선 영역 명확 표시
- 라벨 칩도 호버 시 반전 (회색 → 흰 글씨)
- 선택 + 호버 복합 상태별 색상 분리 정의

## v0.9.3_18 (2026-04-21) — 구분선 레이아웃 단순화
- 액션 외 모든 컬럼은 공백 셀
- 수정/삭제 버튼은 이름 칸 인라인이 아닌 **액션(col-act) 컬럼 위치**로 이동 (일반 작업 행과 동일 열 정렬)
- col-name 에는 라벨만 남김

## v0.9.3_17 (2026-04-21) — 구분선 폭/이름 처리 개선
- **폭 일치**: 이전에 `colSpan` 으로 col-name 이후 모든 컬럼을 합쳐 일반 작업 행과 폭이 어긋남 → 일반 행과 **동일한 컬럼 구조**로 렌더 (나머지 셀은 빈 `<td class="divider-empty">`)
- **구분선 이름 공백 허용**: 모달에서 `name.trim()` 검사 제거 (divider 만), 저장 시에도 trim 하지 않음. "── 상반기 ──" 같은 공백 포함 라벨 그대로 저장
- **라벨 크기**: 셀 폭 전체 대신 **텍스트 길이만큼만** 칩 스타일(회색 배경, 3px 라운드)로 표시. CSS `white-space: pre` 로 연속 공백 그대로 렌더

## v0.9.3_16 (2026-04-21) — 구분선(divider) 항목 추가
- **목적**: 작업 목록의 시각적 구분용 항목. "한 줄 띄기 / 섹션 구분" 성격
- **성질**: 작업이 아님 → 일정·상태·진행률·담당자·집계 모두 없음, 이름만 있음
- **DB 변경** (idempotent, 데이터 보존):
  - `tasks.is_divider TINYINT(1) DEFAULT 0` 컬럼 추가
  - `idx_is_divider` 인덱스 추가
  - 마이그레이션: `migrations/v0.9.3_divider.sql`
- **백엔드**:
  - `Task.isDivider`, `TaskDto.isDivider`, `TaskRequest.isDivider` 추가
  - 생성/수정/패치 시 구분선 처리 (마일스톤과 상호 배타, status/progress/completedAt 강제 초기화)
  - `recalculateParentDates` 에서 구분선은 부모 MIN/MAX 집계에서 제외 (COALESCE로 방어)
  - `AnalyticsService` 모든 집계 쿼리에 `AND is_divider = 0` 추가
  - `overdue=true` 필터에도 `AND t.is_divider = 0` 추가
- **프론트엔드**:
  - 모달: "구분선" 체크박스 추가 (최상단) — ON 시 설명/상태/우선순위/진행률/일정/선행/마일스톤/담당자/태그 전부 숨김, 이름·상위작업만 표시
  - 모달 타이틀 및 이름 라벨이 구분선 모드에서 문구 변경
  - TasksPage: 구분선 행은 `<tr class="divider-row">` 로 별도 렌더
    - 이름 컬럼 이후 colSpan 으로 합쳐 가로선 + 중앙 라벨 표시
    - 수정/삭제 아이콘 inline 제공
  - 간트: 구분선은 바 렌더 생략
  - `rowMeta.overdue` 에서 구분선 제외

## v0.9.3_15 (2026-04-21) — 공지 버튼 스타일 정돈
- 이전: 공지 게시 중일 때 버튼 전체가 노란색으로 바뀌어 다른 헤더 버튼과 이질적
- 수정: 다른 헤더 버튼과 동일 스타일 유지, 활성 시 **우상단 빨간 펄스 점 배지**로만 표시
- 아이콘 visibility 개선 (투명도 조정)

## v0.9.3_14 (2026-04-21) — 공지 dismissed 상태를 사용자별로 분리
- **증상**: 관리자가 공지 발송 후 본인이 닫음 → 같은 브라우저에서 일반 계정 로그인 시 공지가 노출되지 않음
- **원인**: `localStorage.pm_tool_announce_dismissed_v1` 키가 브라우저 전역으로 공유 → 한 사용자가 닫은 공지 ID를 다른 사용자도 "이미 닫음"으로 인식
- **수정** (`Layout.tsx`):
  - dismissed 저장 키를 사용자별로 분리: `pm_tool_announce_dismissed_v1_{userId}`
  - 사용자 변경 시 useEffect 로 해당 사용자의 dismissed 리스트 로드 (기존 state 초기화)
- 결과: 같은 브라우저에서 여러 계정을 사용해도 각자 공지를 처음 한 번씩 정상 노출

## v0.9.3_13 (2026-04-21) — 관리자 공지 발송 기능
- **배경**: 프로그램 업데이트 · 서비스 중지 등 안내를 실시간으로 접속 사용자에게 전달할 필요
- **백엔드** (`AnnouncementController`, `AnnouncementService`):
  - `GET  /api/announcements/current` — 현재 활성 공지 조회 (없으면 204)
  - `POST /api/announcements` — 관리자 발송 (authRole=admin 아니면 403)
  - `DELETE /api/announcements/current` — 관리자 내리기
  - 인메모리 저장 (DB 저장 없음, 서버 재시작 시 자동 소멸)
- **프론트**:
  - 공지 모달 (`AnnouncementModal`) — 접속 사용자에게 화면 중앙 팝업, 닫기/확인 버튼
  - 공지 작성기 (`AnnouncementComposer`) — 관리자 전용, 제목/기간(datetime-local)/사유 입력
  - 인사말 · 맺음말 자동 합성 (편집 가능, 기본값: "안녕하세요…" / "이용에 불편을 드려 죄송합니다…")
  - 실시간 미리보기, 프리셋 제목 4종 (서비스 점검/프로그램 업데이트/긴급 공지/서비스 일시 중지)
  - 폴링: 로그인 사용자에 대해 30초 주기 현재 공지 조회
  - 닫은 공지 ID 는 `localStorage.pm_tool_announce_dismissed_v1` 에 저장 — 같은 공지 중복 노출 방지
  - 헤더 우측 상단 📢 "공지" 버튼 (관리자만 노출) — 현재 게시 중이면 노란색 강조
- 별도 게시판/DB 테이블 없이 경량 구조 (서비스 중지 안내 수준에 최적화)

## v0.9.3_12 (2026-04-21) — 마일스톤도 진행률/상태 지정 가능
- **변경 전**: 마일스톤은 `status` / `progress` 를 설정할 수 없게 UI 비활성화 (`—` 표시). 리포트/분석에서 마일스톤이 작업 통계로 잡히지만 내부 값 관리는 불가능했음
- **변경 후**:
  - 마일스톤도 진행률 입력 가능 (테이블 셀 클릭 → 숫자 입력)
  - 마일스톤도 상태 드롭다운 편집 가능 (시작전/진행중/완료/보류)
  - 기간은 여전히 **1일 (start = end)** 유지 — 모달에서 마일스톤 ON 시 end=start 자동 동기화
  - 마일스톤 토글 시 기존 상태/진행률 **유지** (이전: 시작전/0%로 리셋)
- **수정 파일**:
  - `TaskModal.tsx`: 상태 칩 그룹 · 진행률 입력 비활성화 제거, 리셋 로직 제거
  - `TasksPage.tsx`: col-prog / col-stat 의 milestone 전용 `—` 분기 제거 (일반 편집 경로 사용)
- 간트 바의 마일스톤(◆) 모양 자체는 유지 (진행률은 테이블 셀에서 표시·편집)
- 지연(overdue) 표시는 이전 버전(0.9.3_11)에서 이미 마일스톤 제외 처리됨 — 영향 없음

## v0.9.3_11 (2026-04-21) — 마일스톤은 지연(overdue) 표시에서 제외
- **증상**: 마일스톤(상태 개념 없음)도 종료일이 지나면 붉은색 overdue 로 표시되어 부적절
- **수정 (프론트)**: `rowMeta.overdue` 계산식에 `!task.milestone` 추가
  - 행(row), 간트 바(gantt-row), 진행률 셀(progress-cell) 의 overdue 스타일 모두 한 곳에서 제어됨 → 1곳 수정으로 전부 반영
- **수정 (백엔드)**: `overdue=true` 필터 조건에도 `t.milestone = 0` 추가 (UI와 필터 결과 일관성)
- 통계 카드(`/api/analytics/summary`)의 overdue 집계는 이미 `WHERE t.milestone = 0` 처리되어 있어 변경 없음

## v0.9.3_10 (2026-04-21) — 보류(on-hold) 작업도 완료와 동일 필터 정책 적용
- 직전 v0.9.3_9 에서 완료 작업만 "기간 내면 노출" 정책이었음
- **보류(on-hold) 작업도 동일 정책 적용**: 기간 내면 노출, 기간 밖이면 미노출
- 정리된 최종 정책 (`include_incomplete=true` + startFrom 지정 시):
  - **진행중 / 시작전**: 기간 무관 항상 노출
  - **완료 / 보류**: 작업 기간(end_date)이 조회 시작점 이후면 노출
- SQL 변경 (`TaskService.java` 2곳):
  - `(t.end_date >= ? OR t.status <> 'completed')` → `(t.end_date >= ? OR t.status NOT IN ('completed','on-hold'))`

## v0.9.3_9 (2026-04-21) — include_incomplete 필터: 완료 작업 기간 겹침 기준 수정
- **증상**: [LH공사] 하위 작업(start=2026-01-16, end=2026-01-21)을 완료 처리하면 목록에서 사라짐. startFrom=2026-01-21 기준 시작일이 5일 빨라서 탈락
- **원인**: `listMain` / `listRootsOnly` 의 `include_incomplete=true` 분기에서 `t.start_date >= startFrom` 으로 구현되어 있어 **시작일만** 판정 → 완료 작업의 종료일이 기간 안에 있어도 탈락
- **의도 (재확인)**:
  - 미완료: 기간 무관 노출
  - **완료: 작업 기간(start~end)이 조회 기간과 겹치면 노출**
- **수정** (`TaskService.java` 2곳):
  - `AND (t.start_date >= ? OR t.status <> 'completed')` → `AND (t.end_date >= ? OR t.status <> 'completed')`
  - `end_date >= startFrom` 은 "작업이 조회 시작점 시점에도 아직 진행 중이었다" 를 의미 → 구간 겹침 판정
- 위 예시 기준: end=2026-01-21 >= startFrom=2026-01-21 → 통과 → 완료 후에도 목록 유지

## v0.9.3_8 (2026-04-21) — 인라인 작업 추가 시 sortOrder 동률 자동 해소
- **증상 (운영)**: 루트 프로젝트들의 `sort_order` 가 동일 값(예: 390)인 상태에서 "+"를 클릭하면 바로 아래가 아니라 동률 그룹의 **맨 끝**에 삽입됨
- **원인**: `addInlineTask` 중간 삽입 계산 `(current + next) / 2` 가 두 값이 같으면 같은 값 반환 → 새 작업이 동률 그룹에 합류 → id 기준 정렬로 맨 끝 배치
- **수정** (`frontend/src/pages/TasksPage.tsx`):
  - 클릭 시점에 형제 간 `sortOrder` 동률 감지 → 즉시 `tasksApi.reorder`로 `0, 10, 20, …` 재부여
  - 미드포인트 계산 결과가 여전히 인접값과 같아지면(플로트 정밀도 극단) 재배열 후 재계산
  - 마지막 추가 시 증가폭 `+1` → `+10` 으로 변경하여 여유 간격 확보
- 금지 영역 영향 없음 (CLAUDE.md R5 #1/#2/#3/#4/#5/#6/#7 모두 무관)
- 운영 DB는 별도로 일회성 정리(0.9.3_7 이후 정리 스크립트로 완료)

## v0.9.3_7 (2026-04-21) — 담당자 드롭다운 scope 적용 · 팀명 표시 개선
- **담당자 선택 드롭다운 scope 적용**: 기존에 전체 사용자를 보여주던 문제 수정
  - `openAsgnDD` 에서 `visibleWorkerIds` (본인 소속 그룹 범위) 로 필터링
  - 단, **이미 배정된 사용자가 범위 밖이더라도 목록에 유지** (해제/유지 판단을 위해)
  - 권한 로직(visibleWorkerIds / editableWorkerIds)은 CLAUDE.md R5 금지 영역 #3 원칙에 따라 동일 로직 유지
- **팀명 표시**: 신규 사용자(department NULL, orgId만 설정)의 경우 팀명이 안 보이던 문제 수정
  - `org_id → 팀명(leaf)` 매핑 추가 (`orgLeafNameById`)
  - 드롭다운 표시: `(팀명 || 역할 || '-')` 우선순위 — 예: "조은비 과장 (AI솔루션개발팀)"
  - 검색도 팀명 기반으로 동작

## v0.9.3_6 (2026-04-21) — 사용자 정보 표시 개선 · 용어 통일 (작업자 → 사용자)
- **사용자 상세 패널**: "작업자 ID (내부 숫자 PK)" → "로그인 ID (login_id)" 로 표기 변경
  - `loginId` 미지정 시 빨간색 "(미지정)" 으로 안내
- **용어 통일**: UI 전반의 "작업자" → "사용자" 로 일괄 변경
  - 좌측 네비, 상단 통계카드, 사용자 페이지 (목록/상세/모달), 히스토리, 리포트, 작업 페이지 안내문 등
  - Excel 내보내기 시트명: `작업자` → `사용자` (신규 파일)
  - Excel 가져오기: 신규 `사용자` 시트 우선, 과거 `작업자` 시트도 하위 호환 수용
- 코드/CSS 주석도 함께 통일 (내부 일관성)

## v0.9.3_5 (2026-04-21) — 로그인 ID 필수화 · 동명이인 로그인 안내
- **작업자 등록 시 로그인 ID 필수화**
  - 프론트: 모달 저장 버튼 클릭 시 `loginId` 공란이면 `alert` + 에러 메시지
  - 프론트: 라벨에 빨간 `*` 표시 추가, 저장 직전 디바운스 상태가 idle이면 즉시 중복 확인 후 충돌 시 alert
  - 백엔드: `WorkerService.create()` 는 `loginId` 빈 값이면 400, `update()` 도 명시적으로 빈 값 전달 시 거부
- **로그인 페이지: 동명이인 안내**
  - `AuthController.login()` 이름 기반 매칭 시 동일 이름이 2명 이상이면 HTTP 409 + 안내 메시지 반환
  - 프론트 `LoginPage` 는 409 응답 시 서버 메시지를 그대로 표시 (예: "동일한 이름의 사용자가 2명 등록되어 있습니다. 로그인 ID를 입력해 주세요.")
  - 기존: 이름으로 로그인 시 `findByName().or(findByLoginId())` → UNIQUE 제약 없으므로 내부적으로 1명만 반환되어 혼란 가능했음

## v0.9.3_4 (2026-04-21) — 새 작업자 추가 시 빈 로그인ID 충돌 수정
- **증상**: 새 작업자 추가 시 로그인 ID를 비워두면 `Duplicate entry '' for key 'login_id'` 저장 실패
- **원인**: `workers.login_id` 컬럼에 UNIQUE 제약 존재. 빈 문자열(`''`)은 NULL이 아니라 정상 값으로 취급되어 두 번째 빈 값부터 중복 충돌
- **수정**: `WorkerService.apply()` 에서 `login_id`를 `trim()` 후 비어 있으면 `null`로 정규화. `password`도 동일 처리.
- MariaDB UNIQUE는 다수 NULL 허용하므로 로그인 ID를 지정하지 않는 작업자 다수 등록 가능

## v0.9.3_3 (2026-04-21) — 프로젝트 표시/숨김 패널에 "전체 해제" 버튼
- 최상위 프로젝트 표시/숨김 패널 하단에 **"전체 해제"** 버튼 추가 (기존 "전체 표시" 앞에 배치)
- 동작: 모든 루트 프로젝트의 체크를 해제 → `hiddenRoots` 에 전체 추가 (전체 숨기기)
- 기존 "전체 표시" / "완료 숨기기" 버튼은 유지

## v0.9.3_2 (2026-04-21) — 새작업/수정 모달 태그 입력 추가 · 저장 로직 점검
- **새 작업 / 작업 수정 모달**: 태그 입력 UI 추가
  - 기존에는 프론트 모달에 태그 입력란이 없어 사용자가 신규 생성 시 태그를 붙일 수 없었음
  - `TaskModal.tsx`: 태그 state + 입력창(쉼표/Enter로 구분) 추가, 칩 클릭/백스페이스로 제거
  - 제출 직전 미확정 입력 버퍼를 자동 커밋 (사용자 실수 방지)
- **백엔드 전체 수정(PUT) 에서 태그 저장 누락 수정**: `TaskService.update()` 에 `saveTags(id, d.tags())` 추가
  - 기존에는 PUT 경로에서 태그가 무시되어 수정 모달로는 태그 변경 불가했음
  - (PATCH 경로는 이미 정상 동작하고 있었음)
- **모달 폼 검증 강화**: 시작일/종료일 미입력 시 저장 버튼 클릭해도 명확한 에러 메시지 노출
- **날짜 저장 관련**: 백엔드 생성/수정 경로 모두 정상 확인 (API 테스트 통과) — 브라우저 캐시로 이전 번들이 표시될 경우 강력 새로고침 필요

## v0.9.3_1 (2026-04-20) — 베이스라인(계획 일정) 도입 · 관리자 재설정
- **DB 스키마 변경** (idempotent, 운영 데이터 보존): `tasks` 테이블에 4개 컬럼 추가
  - `planned_start DATE` / `planned_end DATE` — 최초 계획 일정 (베이스라인)
  - `completed_at TIMESTAMP` — 실제 완료 시점 (status→completed 전환 시 자동 기록)
  - `actual_hours DECIMAL(6,2)` — 실제 투입 시간
  - 인덱스 추가: `idx_planned_end`, `idx_completed_at`
  - 기존 데이터 백필: `planned_*` = 현재 `start/end_date`, 완료 작업의 `completed_at` = `updated_at`
- **자동 기록 로직**:
  - 작업 생성 시 `planned_start/end` ← `start/end_date` 복사 (이후 불변)
  - status 전환 `completed`로 PATCH/PUT 시 `completed_at = NOW()` 자동 기록
  - status가 `completed`에서 다른 값으로 되돌려지면 `completed_at` NULL 해제
- **관리자 전용 베이스라인 재설정** (`POST /api/tasks/{id}/baseline`):
  - body: `{"authRole":"admin","cascade":true}`
  - `planned_start/end` = 현재 `start/end_date` 로 덮어씀
  - `cascade=true` (기본): 재귀 CTE로 모든 하위 작업에도 동일 적용
  - admin이 아니면 403
  - 작업 차트 액션 컬럼에 🎯 아이콘 버튼 추가 (관리자에게만 노출)
- **TaskDto**: `plannedStart`, `plannedEnd`, `completedAt`, `actualHours` 필드 추가 (목록 응답 반영)

## v0.9.2_8 (2026-04-20) — 작업 트리 접기 상태 유지
- **작업/간트 페이지**: 접어둔(collapsed) 작업 노드 ID를 `localStorage.pm_tool_collapsed_v1`에 저장 → 페이지 재접속/새로고침 후에도 접기 상태가 유지됨
- 기존: 매 진입마다 전체 펼침 초기화
- 저장 키: `pm_tool_collapsed_v1` (기존 `pm_tool_hidden_roots_v1`과 동일 방식)

## v0.9.2_7 (2026-04-20) — 필터 버그 수정
- **작업 목록 필터 버그 수정**: `milestone`, `overdue`, `hide_completed`, `include_ancestors`, `include_incomplete`, `roots_only` 등 모든 boolean 쿼리 파라미터
  - 원인: Controller 에서 `"1".equals(overdue)` 처럼 "1" 만 true로 판정 → 프론트가 `true` 문자열 전송 시 false로 처리되어 필터 무효화
  - 수정: 공용 `truthy()` 헬퍼 도입 — `"1"/"true"/"yes"/"y"/"on"` 모두 true (대소문자 무시)
  - 영향: 작업 차트 "마일스톤만" / "지연만" / "완료 숨기기" 체크박스 정상 동작

## v0.9.2_6 (2026-04-20) — 긴급 핫픽스
- **`>` (하위로) 버튼이 500 에러로 실패하던 버그 수정**
  - 원인: v0.9.2_4 에서 추가한 `isDescendantOf` 의 `Stream.findFirst().orElse(null)` 가
    parent_id=NULL 인 root 를 조회할 때 `[null]` 리스트를 반환 → `Optional.of(null)` NullPointerException
  - 수정: `List.get(0)` + 수동 null 처리로 변경

## v0.9.2_5 (2026-04-20)
- 작업명 옆 `>` / `<` 인라인 레벨 변경 버튼 동작 신뢰성 개선
  - `siblings.indexOf(t)` (참조 비교) → `siblings.findIndex(s => s.id === id)` (id 비교)로 변경 — state/ref 미스매치 방어
  - patchTask 실패 시 사용자에게 구체적 에러 메시지 표시 (silent failure 제거)
  - 작업 목록 동기화되지 않은 경우 안내 (새로고침 유도)

## v0.9.2_4 (2026-04-20)
- **자기참조(self-reference) 및 순환 참조 방지 로직 추가**
  - 원인: 특정 경로로 작업의 `parent_id`가 자기 자신이 되어 `buildTree`에서 누락, 화면에 표시 안 됨 (운영 id=127 사례)
  - 백엔드 `TaskService.update`: `parentId == id` 차단 + 자손을 상위로 지정하는 경우도 차단 (`isDescendantOf` 헬퍼)
  - 백엔드 `TaskService.patch`: `parentId` 필드 변경 시 동일 검증
  - 프론트 `TaskModal.handleSubmit`: 수정 시 자기 자신 상위 지정 차단
- 운영 서버 DB 정리: id=127 `parent_id: 127 → NULL` (옵션 A, 백업: `tasks-before-fix-20260420-151751.sql.gz`)

## v0.9.2_3 (2026-04-20)
- 로그인 페이지 "자동 로그인" 체크박스와 글씨 간격 확실히 확보 (gap + span padding-left)

## v0.9.2_2 (2026-04-20)
- 로그인 페이지 정리
  - 자동 로그인 체크박스와 글씨 간격 개선 (gap 6→10px)
  - 계정 예시를 dummy(`gdhong 또는 홍길동 / 1234 — 일반 사용자`)로 변경 (실제 계정 정보 노출 방지)

## v0.9.2_1 (2026-04-20) — Minor 버전업
- v0.9.1 시리즈(v0.9.1_17 ~ v0.9.1_36) 누적 통합 릴리즈
- 조직 3레벨 체계(인텔리빅스 > 그룹 > 팀) · 모달 드래그 · 권한 확장 · UI 콤팩트화 · 성능 최적화 포함

## v0.9.1_36 (2026-04-20)
- **CLAUDE.md R5 규칙 신설**: 성능 개선 이력 검토 필수 + 과거 오류 유발 금지 영역 7가지 명시
- 성능 최적화 (기능 변경 없음, 금지 영역 회피)
  - **stickyStyle 메모화**: 행 × 열마다 객체 생성 → `stickyStyleByKey` useMemo로 공유
  - **행 height 인라인 제거**: `style={{ height: ROW_H }}` → 이미 있는 td CSS로 처리
  - **buildCells todayMs 숫자 비교**: `fmtISO(cur) === todayFmt` 문자열 비교 → `getTime()` 숫자 비교 (셀 수백 × 문자열 포매팅 제거)
  - **rowMeta 사전계산**: prog/effectiveStatus/overdue를 Map으로 한 번 계산하여 테이블/간트 양쪽에서 공유 (중복 계산 제거)
  - **assignmentsDisplay 메모**: 담당자 names/detail 문자열을 `useMemo` 1회 구축, 렌더에서는 조회만 (행당 3회 → 1회)
  - **간트 헤더/그리드 셀 인라인 style 축소**: 정적 속성(display/font/border/background 등)을 CSS 클래스로 이전, 동적 `width/left` 만 inline 유지

## v0.9.1_35 (2026-04-20)
- 게시판 툴바 **좌측 정렬**, 버튼 순서 `글쓰기` → `새로고침`

## v0.9.1_34 (2026-04-20)
- 게시판 페이지 상단 안내 박스(`개선요청 / Q&A 게시판 ...`) 제거

## v0.9.1_33 (2026-04-20)
- **최상위 조직/레벨명 "경영진" → "인텔리빅스"** 로 변경
  - DB: organizations.id=43 `경영진` → `인텔리빅스`
  - 프론트: 레벨 라벨(ORG_LEVEL_NAMES / levelNames), 소속 힌트, 최상위 옵션 라벨 모두 변경
- DB 스키마 변경 없음, 데이터만 rename (idempotent SQL)

## v0.9.1_32 (2026-04-20)
- 화면 표시에서 **"경영진" 최상위 레벨 숨김** (조직 관리 모달은 유지)
  - 상단 헤더 사용자 소속 경로 (Layout `orgPath`)
  - 작업자 목록·상세 소속 경로 (`orgFullName`, `getOrgPath`)
  - 작업자 등록/수정 모달의 소속 조직 드롭다운에서 경영진 option 제외
  - 예: "경영진 > GenAMS개발그룹 > AMS엔진팀" → **"GenAMS개발그룹 > AMS엔진팀"**

## v0.9.1_31 (2026-04-20)
- 툴바 "항목" 버튼을 "접기" 바로 다음(구조조정 섹션 내)으로 이동

## v0.9.1_30 (2026-04-20)
- 작업차트 툴바 버튼 순서 조정: "화살표 숨기기" 버튼을 "간트 숨기기" 바로 다음으로 이동

## v0.9.1_29 (2026-04-20)
- **모달 드래그 이동 지원** (`useDraggable` 훅 신설)
  - 헤더 드래그로 모달 전체를 브라우저 영역 내 자유 이동
  - 적용 모달: 작업 등록/수정 (TaskModal), 조직 관리 (OrgManageModal), 작업자 등록/수정 (WorkerModal), 도움말 팝업 (HelpHint)
  - 입력/버튼 위 클릭은 드래그에서 제외 (정상 입력 유지)
- 작업 수정 모달에서 **현재 상위 작업명 표시 버그 수정**
  - 이전: 최상위(root) 작업만 상위 select에 나오고, 현재 parent가 root가 아니면 빈 값으로 표시
  - 수정: root 목록 + 현재 작업의 parent(있으면 root 아니어도) 포함

## v0.9.1_28 (2026-04-20)
- 작업 모달 추가 개선
  - 섹션 타이틀(`기본 정보 / 속성 / 일정 & 계층 / 담당자`) **제거** — 의미 없어 단순화
  - **상태 칩 한 줄로 고정** (nowrap) — 시작전/진행중/완료/보류 4개 항상 한 줄
  - 상하 행간 축소 (body gap 12 → 8px, padding 14 → 12px)
  - **진행률: 슬라이더 → 숫자 입력(%)** — 정확한 값 입력, tabular-nums, 상태 색상 반영

## v0.9.1_27 (2026-04-20)
- 작업 등록/수정 모달 **콤팩트 & 프로페셔널 리디자인**
  - 모달 폭 640px → **600px**, 폰트 13px → 12px 기준, padding/gap 전반 축소
  - 헤더: 그라데이션 → **중성 회색 배경 + 블루 아이콘 강조**, 제목 15px → 13px
  - 섹션 제목 도입 (`기본 정보 / 속성 / 일정 & 계층 / 담당자`) — 작은 upper-case 라벨 + 수평선
  - 버튼: 하단 푸터 축소(`padding 8px 22px` → `6px 20px`), 호버 강조 완화
  - Chip/Input/Slider 높이 축소 — 밀도 30% 상승, 전체 높이 크게 감소
  - 담당자 카드: `padding 12px` → `8px 10px`, 행 간격 6→4px
  - 체크박스/힌트 마이너한 간격 개선

## v0.9.1_26 (2026-04-20)
- 작업 차트 툴바 **수정 버튼 추가** (삭제 버튼 앞)
  - 선택된 작업의 편집 모달 열기 (F2 단축키와 동일 동작)
- 삭제 경고창 강화
  - 하위 작업 수 명시, 되돌릴 수 없음 안내 문구 추가
  - 예: `⚠️ 정말 삭제하시겠습니까? / 작업: "..." (#123) / 하위 작업 5건 함께 삭제 / 되돌릴 수 없음`

## v0.9.1_25 (2026-04-20)
- **작업 차트 조회/편집 권한 범위 정정** — "같은 그룹" 정의를 정확히 반영
  - 이전: "내 조직 + 하위 조직" (팀원이면 자기 팀만 → 사용자 요구와 다름)
  - 변경: **"내 조직의 그룹 레벨(경영진 바로 아래 조직) 하위 전체"**
    - 예: 이상호(AMS엔진팀) → GenAMS개발그룹 전체(데이터/엔진/클라우드/서비스팀) 가시/편집
  - `visibleWorkerIds` / `editableWorkerIds` 동일 로직 적용

## v0.9.1_24 (2026-04-20)
- 성능 최적화 (기능 변경 없음, race condition 유발 영역은 제외)
  - **간트 행 인라인 style 대부분 CSS 클래스로 이동**: `position/width/height/border-bottom/box-sizing` 을 `.gantt-row`로 통합, 동적 `top` 값만 inline 유지 → 수백 행 × 매 렌더 객체 생성 대폭 감소
  - **담당자 드롭다운 draft.find() → Map 조회**: O(N·M) → O(N+M), 체크/시간 변경 반응성 개선
  - **rootStatusCache.set 조건부 호출**: 값이 달라졌을 때만 set (불필요 쓰기 제거)
  - **CSS 유니버설 셀렉터 제거**: 리사이즈 중 `body.col-resizing .split-panes *` 삭제 — body 커서만으로 충분, 수천 노드 재계산 방지
- 과거 race condition 유발 영역(`shiftTaskDates`/간트 드래그 리프 patch)은 건드리지 않음

## v0.9.1_23 (2026-04-20)
- 새 작업 모달 담당자 추가 시 기본 할당 시간 4h → **8h** 로 변경 (풀타임 기준)

## v0.9.1_22 (2026-04-20)
- 새 작업 등록 버그 2건 수정
  - **담당자 덮어쓰기 버그**: 모달에서 타인을 담당자로 지정해도 생성 직후 `setAssignments([{ workerId: user.id }])`가 호출되어 로그인 사용자로 덮어씌워지던 문제
    - 수정: 사용자가 명시적으로 담당자를 지정한 경우 그 값을 그대로 저장, 비어있을 때만 본인을 기본 담당자로 지정
  - **상위 작업 선택 박스 필터링**: 모든 작업이 나오던 것을 **최상위(root) 작업만** 표시하도록 수정

## v0.9.1_21 (2026-04-20)
- 조직 관리 모달 입력 폼 레이아웃 수정 — "추가" 버튼 잘림 현상 해결
  - `.om-form-row` flex-wrap 허용
  - 상위 선택 select 를 전체 너비(한 줄) 사용 (긴 `[레벨] 이름` 수용)
  - 조직명 input 최소 160px 확보, 버튼은 잘리지 않음

## v0.9.1_20 (2026-04-20)
- 작업자 수정 모달 **소속 조직 드롭다운 비어있는 버그 수정**
  - 원인: 재귀 트리 빌드가 parent_id=NULL(경영진)부터 시작하는데, 그룹장의 visibleOrgs에는 경영진이 없어 전체 비어버림
  - 수정: 전체 orgs 기준 depth 계산 + 경로 순 정렬 후 flat 렌더 (visibleOrgs만 option으로 노출)
- **조직관리 버튼 사라짐 버그 수정**
  - 원인: 5개 페이지(Workers/Tasks/Reports/Analytics/History)의 `effectiveRole` 판정이
    `role` 값을 먼저 체크하여 `auth_role='admin'` 이지만 `role='그룹장'`인 계정이 group-leader로 분류됨
  - 수정: `authRole === 'admin'` 우선 검사 (시스템 권한이 최우선)
  - 영향 계정: msso(소민수) 등 시스템 관리자 권한이 있는 그룹장/팀장

## v0.9.1_19 (2026-04-20)
- **작업 차트 조회 권한 확장** (편집 권한과 일치)
  - 일반 사용자(member) 조회 범위: 본인만 → **같은 그룹(조직+하위 전체) 소속원 작업**
  - 담당자 없는 공용 작업도 조회 대상에 포함 (조상 체인에도 담당자 없는 경우)
  - visibleWorkerIds와 editableWorkerIds 로직 일치

## v0.9.1_18 (2026-04-20)
- 조직 관리 3레벨 체계 도입 (경영진 > 그룹 > 팀)
  - 조직 등록 시 최대 3레벨 깊이 제한 (초과 시 경고)
  - 조직 수정 시 하위 자손 깊이 고려한 상위 변경 검증
  - 조직 관리 모달에 레벨 칩(경영진/그룹/팀) 색상 구분 표시
  - 상위 선택 드롭다운에 `[레벨] 이름` 접두사 표시
  - 3레벨 초과 가능한 조직은 "+ 하위" 버튼 숨김
  - "최상위 그룹" → "최상위 (경영진)" 라벨 변경
- 작업자 모달 소속 조직 선택 UI 개선
  - 트리 순서 정렬 + `[경영진/그룹/팀]` 레벨 라벨 표시
  - 안내 문구 "경영진 > 그룹 > 팀" 추가

## v0.9.1_17 (2026-04-20)
- 작업 차트 권한 확장 (작업 효율 개선)
  - 일반 사용자(member)도 같은 그룹(내 조직 + 하위 조직 전체) 소속원 관련 작업 편집 가능 (team-leader와 동일 레벨로 통일)
  - 담당자가 지정되지 않은 작업은 로그인한 모든 사용자가 등록/수정/삭제 가능 (admin 제한 해제)
  - 최상위 작업 담당자가 같은 그룹 소속이면 하위 전체 편집 가능 (기존 로직 유지)

## v0.9.1_16 (2026-04-17)
- 간트 차트 월별 기준선 굵기 2px → 1px (헤더/본문 세로 구분선)

## v0.9.1_15 (2026-04-17)
- 마일스톤 간트 바 디자인 회귀 — 회전된 다이아몬드 사각형 유지, 색상만 `#ef4444` 붉은색 계열

## v0.9.1_14 (2026-04-17)
- 간트 차트 마일스톤 바 디자인 변경
  - 회전된 빨간 사각형(rotate 45°) → 작업명 옆 `◆` 아이콘과 동일한 모양/색상 (`#e74c3c`)
  - CSS `::before content: '◆'` 로 구현, hover 시 그림자 강조

## v0.9.1_13 (2026-04-17)
- 마일스톤 작업의 진행률/상태 숨김 및 입력 차단
  - 작업 차트: `col-prog` / `col-stat` 에서 마일스톤이면 `—` 표시 (편집 불가)
  - 작업 모달(TaskModal): 상태/진행률 필드 비활성화 + 안내 문구
  - 마일스톤 체크 켤 때 상태 'not-started', 진행률 0으로 초기화

## v0.9.1_12 (2026-04-17)
- **마일스톤 작업을 통계/분석/리포트에서 제외**
  - 백엔드 `AnalyticsService.summary` SQL에 `milestone = 0` 조건 추가 (전체/프로젝트/세부업무/지연/완료/진행중 모든 집계)
  - 재귀 CTE root 계산에도 반영 (milestone root 제외, milestone leaf 집계 제외)
  - 분석 페이지 `AnalyticsPage` — `effTasks = tasks.filter(t => !t.milestone)` 필터 적용
  - 리포트 페이지 `ReportsPage` — 동일 필터 적용
- 작업/간트 차트 표시에는 마일스톤 계속 표시 (기능 변경 없음)

## v0.9.1_11 (2026-04-17)
- 리프(하위) 작업 종료일 변경 시 시작일 이전 금지 검증 추가 (경고 후 취소)

## v0.9.1_10 (2026-04-17)
- 상위 작업 시작일/종료일 변경 오류 수정
  - **원인**: 리프 patch를 `Promise.all` 병렬 처리하여 backend `recalculateParentDates` 레이스 발생
    - 두 리프가 동시에 부모 MIN/MAX 재계산 → 한쪽이 구값으로 덮어씀 가능성
  - **조치**: `shiftTaskDates`, 간트 드래그 이동 모두 **리프 직렬 patch**로 복귀
  - 리프가 하나도 없는 작업의 경우 자기 자신 직접 patch (방어 로직 추가)

## v0.9.1_9 (2026-04-17)
- 리프(하위) 작업 날짜 편집 로직 보강
  - 시작일 변경 시 종료일도 같은 delta로 자동 이동 (기간 유지)
  - 종료일 변경 시 시작일 유지 (기간 변경) — 기존 동작 유지

## v0.9.1_8 (2026-04-17)
- 작업 차트 상위 작업 시작일/종료일 편집 허용
  - 상위 **시작일** 변경: delta만큼 자기 + 모든 하위 shift (기간 유지)
  - 상위 **종료일** 변경: 자기 종료일만 변경 (시작일/하위 불변, 기간 확장)
  - 하위 최대 종료일보다 이전, 자기 시작일보다 이전으로 종료일 설정 불가
- 분석 페이지 KPI 색상 강조 (값 > 0일 때만)
  - 지연 작업: 붉은색 `#dc2626`
  - 이번 주 마감: 주황색 `#f39c12`
- 성능 최적화 (기능 변경 없음)
  - `shiftTaskDates` / 간트 드래그 이동의 리프 patch 병렬화 (`for..await` → `Promise.all`)
  - col-date-e 인라인 핸들러 `changeParentEnd` useCallback 추출 (대형 트리 클로저 생성 감소)
  - `collectDescendantsAndLeaves` 단일 DFS 통합 (기존 2회 → 1회)
  - `fmtDateTime` 모듈 상수 함수로 추출 (Layout 렌더마다 재생성 방지)

## v0.9.1_7 (2026-04-17)
- 상단 요약 대시보드 카드 색상 강조 (값 > 0일 때만)
  - **지연** 카드: 숫자 붉은색 `#dc2626` (프로젝트/세부업무 각각 독립)
  - **진행중** 카드: 숫자 주황색 `#f39c12`
  - 값이 0일 때는 기본 진한 색상 유지
- 분석 페이지 KPI 카드 색상 강조
  - **지연 작업**: 값 > 0일 때 숫자 붉은색 `#dc2626`
  - **이번 주 마감**: 값 > 0일 때 숫자 주황색 `#f39c12`
- 푸터 가독성 개선 (`#0f172a` 거의 검정 톤)

## v0.9.1_6 (2026-04-17)
- HelpHint 도움말 팝업 렌더링 버그 수정
  - 스크롤 컨테이너 내부 overflow에 갇혀 일부만 보이던 문제
  - `createPortal`로 `document.body` 직속 렌더링으로 변경
  - 작업상태 분포 / 우선순위 분포 / 마감 임박 위험 작업 등 모든 `?` 정상 동작

## 백업 정책 변경 (2026-04-17)
- 배포 백업 보관 개수 **10 → 1** (디스크 공간 절약)
- `deploy_update.py`: `BACKUP_KEEP = 1`
- CLAUDE.md R2: "직전 1셋만 보관" 으로 명시

## 배포 규칙 강화 (2026-04-17)
- **운영 배포 R1/R2/R3 규칙 정립** (CLAUDE.md)
  - R1: 운영 DB 데이터 보존 원칙 (명시적 삭제 요청 시 예외)
  - R2: 배포 직전 자동 DB + JAR 백업 의무
  - R3: 스키마 변경은 idempotent SQL로 JAR 교체 전에 적용
- `deploy_update.py` 전면 개선
  - 배포 전 DB `mariadb-dump` gzip 백업 → `~/pmtool/backups/db-*.sql.gz`
  - 현재 JAR 백업 → `~/pmtool/backups/jar-*.jar`
  - 최근 10개 백업만 유지 (자동 정리)
  - `--migrate <file.sql>` 옵션: idempotent SQL을 JAR 교체 전에 적용
  - 실패 시 롤백 명령 안내 출력
  - 배포 후 tasks/workers 행 수 표시 (보존 확인)
- `migrations/ensure_schema.sql` 신규 — 운영 DB 스키마 점검/보정 idempotent 스크립트
  - `CREATE TABLE IF NOT EXISTS task_tags` 포함 (오늘 누락 발견된 이슈 보정)

## 문서화 (2026-04-17)
- `DB_SCHEMA.md` 신규 작성 — 전체 11개 테이블 + 3개 뷰 구조, 관계, 인덱스 문서화
- `CLAUDE.md` 신규 작성 — DB 스키마 변경 시 문서 동기화 규칙 정의

## v0.9.1_5 (2026-04-17)
- 하단 푸터 버전 정보 가독성 개선 (#94a3b8→#475569, 10→11px, weight 400→600)
- 상단 요약 "프로젝트(root)" 카운트 버그 수정
  - 원인: root 작업의 progress/status 컬럼이 하위 변경 시 자동 갱신되지 않음
  - 해결: 재귀 CTE로 하위 leaf 평균 progress 기반 상태 동적 계산
  - completed_root: leaf 평균 ≥ 100%
  - in_progress_root: 0% < leaf 평균 < 100%
  - overdue_root: 종료일 초과 + 하위 미완료 존재
  - avg_progress: 각 root의 avg_prog 평균 (여전히 프로젝트 기준)

## v0.9.1_4 (2026-04-17)
- 헤더 레이아웃 재배치
  - 로그인 사용자 정보를 로고 옆(좌측)으로 이동 (구분선, 이름·직급·조직·역할)
  - 우측에 "업데이트: YYYY-MM-DD HH:MM:SS" 마지막 데이터 갱신 시각 표시
- 대시보드 자동 폴링 주기 10초 → **60초**로 완화 (서버 부하 감소)
- 작업 변경 이벤트(`pm:tasks-changed`) 발생 시 즉시 갱신은 유지

## v0.9.1_3 (2026-04-17)
- UI 개선
  - 분석/리포트 페이지 각 항목에 도움말(?) 아이콘 추가 (산출 방식 팝업)
  - 도움말 팝업 톤다운 (그레이 톤, 굵기 완화)
  - 상단 요약 프로젝트/세부업무 split 표시 (전체/완료/진행중/지연)
  - 평균 진행률은 최상위(root) 프로젝트 기준으로 변경
  - 분석/변경이력/게시판 페이지 헤더 고정, 리스트 영역만 스크롤
  - 새로고침 버튼 디자인 통일(.btn-refresh) 적용 (변경이력/분석/작업자/리포트/게시판/작업차트)
  - 작업차트 새로고침 버튼 우측 끝으로 이동
  - 작업차트/간트차트 행 정렬 픽셀 단위 정확히 맞춤 (icon-btn 26→22px, 헤더 26px border-box)
  - 작업 트리 접기/펼치기 토글을 Lucide ChevronRight/Down 아이콘으로 교체
  - 전역 폰트 가독성 개선 (text-rendering optimizeLegibility, 자간/굵기/색상 조정)
- 마일스톤 기능 보강
  - 마일스톤 다이아몬드 바 마우스 드래그 이동 허용 (리사이즈는 여전히 불가)
  - 시작일/종료일 편집 시 자동으로 같은 값 동기화
  - 모달에서 마일스톤 체크 시 end→start 동기화
- 성능 최적화 (기능 변경 없음)
  - TasksPage: parentCandidates BFS O(n²)→O(n), childrenOfMap 활용
  - TasksPage: 테이블 전체 너비 tableTotalWidth useMemo 캐시
  - AnalyticsPage: rootStats 단일 패스 집계 (kids.filter ×3 → for-loop)
  - ReportsPage: workerStats 역인덱스 leafByWorker 선계산 (O(w×n)→O(n+w))
  - WorkersPage: POS_RANK 모듈 상수화, workerById Map, orgChildrenMap 기반 getDescendantOrgIds O(n²)→O(n)
  - CSS: sidebar-item transition: all → 명시적 속성 (리페인트 감소)

## v0.9.1_2 (2026-04-17)
- 툴바 항목 버튼 위치 변경 (프로젝트 버튼 다음으로 이동)
- 자료 컬럼 아이콘 디자인 변경 (icon-btn 스타일, 액션 컬럼과 통일)
- # 컬럼 폰트 크기 축소 (큰 ID 번호 대비)

## v0.9.1_1 (2026-04-17)
- UI 디자인 개선 (최신 트렌드 적용)
  - 사이드바: 흰색 배경, 활성 메뉴 블루 그라데이션+그림자, 둥근 사각형(10px)
  - 툴바: 흰색 배경, 페이지명 추가, 버튼 블루 그라데이션+그림자, 구분선 추가
  - 대시보드 요약 카드 1.5배 확대
  - 하단 푸터 흰색 배경
  - 상태 컬럼: dot+텍스트 pill 뱃지 (진행중=파랑, 완료=초록, 미시작=회색, 지연=빨강)
  - 우선순위 컬럼: 보더 pill 뱃지 (높음=빨강, 보통=주황, 낮음=초록)
  - 액션 컬럼: 심플 아이콘 버튼 (투명 배경, hover 시 연한 색)
  - 진행률 퍼센트 우측 정렬
- 태그 기능 추가 (고객/거래처/요청자 자유 입력)
- 작업명 인라인 레벨 변경 버튼 (< >) 추가
- #, 자료, 작업명 컬럼 고정 (숨기기/드래그 불가, 좌우 스크롤 sticky)
- 간트 스크롤 범위: filteredTasks 기준 시작일-7일 ~ 종료일+7일
- 필터 초기화 버튼 제거
- 성능 최적화: tagsDD stale closure 방지, 키보드 가드, 죽은 CSS 제거

## v0.9.0_10 (2026-04-16)
- 작업 태그 기능 추가 (고객/거래처/요청자 등 자유 입력)
  - DB: task_tags 테이블 추가 (V7 마이그레이션)
  - 백엔드: TaskTag 엔티티, Repository, Service, Controller 엔드포인트
  - 프론트: 작업차트 '태그' 컬럼 추가 (종료일 다음 위치)
  - 태그별 한 줄씩 표시, 마우스 오버 시 툴팁
  - 클릭 시 드롭다운: 새 태그 추가, 기존 태그 제안(자동완성), 삭제, 적용/취소

## v0.9.0_9 (2026-04-16)
- 성능 최적화 (기능 변경 없음)
  - TasksPage: canEditTask 매 행 조상탐색 → editableTaskIds Set 사전계산
  - TasksPage: 죽은 useMemo 제거, toggleColVisibility useCallback 래핑
  - TasksPage: sticky 컬럼 CSS 셀렉터 최적화 (.col-sticky 클래스)
  - CSS: [style*="sticky"] → .col-sticky, transition: all → 명시적 속성
  - CSS: 중복/빈 규칙 삭제, gantt-bar.dragging will-change 추가
  - BoardPage: URL.createObjectURL 메모리 누수 수정
  - WorkersPage: 드래그 리스너 재등록 방지 (ref 패턴), childCount O(n²)→O(n)
  - Layout: handleLogout useCallback 래핑

## v0.9.0_8 (2026-04-16)
- 간트 드래그 버그 수정 (mouseup 미동작, 최상위 바 미이동, 하위 리사이즈 원복)
- 상위 작업 담당자가 하위 작업 편집 가능 (조상 체인 권한 검사)
- 담당자 드롭다운 직급 표시, 이름 정렬 기능, 레이아웃 타이트화
- 상위 작업 바 이동 시 기간 변경/최상위 미반영 버그 수정 (leaf-only 순차 패치)
- 진행률 막대 색상: 완료=녹색, 최상위=진한파랑, 지연=빨강
- 간트 스크롤 범위: filteredTasks 기준 시작일-7일 ~ 종료일+7일
- 하단 푸터 바 추가 (버전/배포일자 표시)
- 좌측 사이드바 + 하단 바 흰색 계열로 변경
- #, 자료, 작업명 컬럼 고정 (숨기기/드래그 불가, 좌우 스크롤 시 sticky)

## v0.9.0_7 (2026-04-16)
- 간트 상위 작업 바 드래그 이동 시 모든 하위 작업도 동일 일수만큼 연동 이동
- 드래그 미리보기에 자손 바도 실시간 반영

## v0.9.0_6 (2026-04-16)
- 간트 차트 바 마우스 드래그 조작: 이동(기간 유지, 시작/종료일 이동), 좌/우 가장자리 드래그로 기간 축소/확대
- 드래그 중 실시간 미리보기 (바 위치/크기 즉시 반영)
- 헤더 DB명 제거, 버전/업데이트 날짜 표시
- (+) 인라인 추가 sortOrder 중간값 계산 수정

## v0.9.0_5 (2026-04-16)
- 작업명 우측에 (+) 인라인 추가 버튼 (행 hover 시 표시, 클릭 시 해당 작업 아래에 새 작업 생성)

## v0.9.0_4 (2026-04-16)
- 작업 차트 컬럼 드래그앤드롭 순서 변경 기능 추가
- 컬럼 순서 localStorage 저장 (새로고침 후 유지)
- 항목 메뉴에 '컬럼 순서 초기화' 버튼 추가
- # 컬럼은 항상 첫 번째 위치 고정

## v0.9.0_3 (2026-04-16)
- 작업 차트 컬럼 숨기기/표시 토글 기능 추가 (localStorage 저장)
- 첨부파일 컬럼 타이틀 '자료'로 변경

## v0.9.0_2 (2026-04-16)
- 작업 차트 첨부파일(📎) 컬럼을 작업명 앞으로 이동

## v0.9.0_1 (2026-04-16)
- 작업 트리 순환 참조 방지 (buildTree, getRootId, computedProgress, collect 모두 보호)
- 배포 서버 DB 자기참조 데이터 수정 (task 121: parent_id=121 → NULL)
- Maximum call stack size exceeded 오류 해결

## v0.9.0_0 (2026-04-15)
- 작업자 역할 기반 편집 권한 (본인/팀장/그룹장/관리자)
- 로그인 ID 중복체크 (실시간 + 서버 검증)
- 새작업 모달 생성 시 로그인 사용자 자동 담당자 지정
- 게시판 (개선요청/Q&A) 기능 전체 구현
  - 익명 게시, 댓글 (작성자+관리자), CRUD
  - 이미지 첨부 (드래그앤드롭/붙여넣기/클릭)
  - 등록/수정 팝업 모달 전환
  - 게시글/댓글 삭제 (작성자+관리자)
  - 댓글 수정 기능
  - 목록 분류 필터 제거 (전체 표시, 등록 시에만 분류 선택)
- 게시판 버튼 가독성 개선 (새로고침/수정/삭제/목록)
- 이미지 업로드 경로 절대경로 전환 (Tomcat 임시 디렉토리 오류 수정)
- 이미지 저장 시 filename NOT NULL 제약 오류 수정
- 하위 작업 일정 변경 시 상위 작업 자동 반영 (생성/수정/삭제 모두)
- 상위 작업 일정 반영 속도 최적화 (단일 SQL + 프론트 즉시 반영)
- 172.16.4.197 배포 서버 적용 완료
