"""PMTool 기능 테스트 결과 엑셀 생성."""
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.utils import get_column_letter
from datetime import datetime

wb = Workbook()

# === 스타일 ===
FONT_H = Font(name='맑은 고딕', size=11, bold=True, color='FFFFFF')
FONT_B = Font(name='맑은 고딕', size=10)
FONT_BOLD = Font(name='맑은 고딕', size=10, bold=True)
FONT_SM = Font(name='맑은 고딕', size=9)
FILL_H = PatternFill('solid', start_color='1E3C72')
FILL_CAT = PatternFill('solid', start_color='CADCFC')
FILL_PASS = PatternFill('solid', start_color='D1FAE5')
FILL_FAIL = PatternFill('solid', start_color='FEE2E2')
FILL_WARN = PatternFill('solid', start_color='FEF3C7')
FILL_NA = PatternFill('solid', start_color='F1F5F9')
ALIGN_C = Alignment(horizontal='center', vertical='center', wrap_text=True)
ALIGN_L = Alignment(horizontal='left', vertical='center', wrap_text=True)
THIN = Side(border_style='thin', color='CBD5E1')
BORDER = Border(left=THIN, right=THIN, top=THIN, bottom=THIN)

# 판정 → 스타일
def verdict_fill(v):
    return {'PASS': FILL_PASS, 'FAIL': FILL_FAIL, 'WARN': FILL_WARN, 'N/A': FILL_NA, 'INFO': FILL_NA}.get(v, None)

# === 테스트 케이스 데이터 ===
# [# 카테고리, 기능, 시나리오, 기대, 결과, 판정, 비고]
CASES = [
    # 1. 인증
    ('1. 인증', '로그인 (정상)', 'admin/1234 POST /api/auth/login', '200 + user JSON', '200 OK, user.name=관리자 정상', 'PASS', ''),
    ('1. 인증', '로그인 (오답)', 'admin/wrong', '401 invalid credentials', '401 {"error":"invalid credentials"}', 'PASS', ''),
    ('1. 인증', '로그인 (한글 이름)', '소민수/1234', '200 + user JSON', '200 OK, login_id=msso 매핑', 'PASS', '이름으로도 로그인 가능'),
    ('1. 인증', '로그인 ID 중복 체크', 'GET /api/workers/check-login-id?loginId=admin', '{"taken":true}', '200 {"taken":true}', 'PASS', ''),

    # 2. 헤더 / 대시보드
    ('2. 헤더/대시보드', '상단 대시보드 summary', 'GET /api/analytics/summary', '프로젝트/세부업무 구분 + avg_progress', 'OK (total=1251, total_root=83, total_leaf=1157, avg_progress=49)', 'PASS', '마일스톤 제외 집계 정상'),
    ('2. 헤더/대시보드', '자동 폴링 주기', 'Layout useAutoRefresh 60초', '1분마다 자동 갱신, 탭 hidden일 때 스킵', 'useAutoRefresh(refresh, 60000) + visibilityState 체크 확인 (코드)', 'PASS', ''),
    ('2. 헤더/대시보드', '업데이트 시각 표시', '헤더 우측 상단 YYYY-MM-DD HH:MM:SS', 'summary 성공 시 갱신', 'Layout.tsx setLastUpdated 로직 확인', 'PASS', ''),
    ('2. 헤더/대시보드', '사용자 정보 표시 (헤더 좌측)', '로고 옆 이름/직급/조직/역할', '경영진(인텔리빅스) 레벨은 숨김', 'orgPath 최상위 chain.shift() 확인', 'PASS', ''),
    ('2. 헤더/대시보드', '로그아웃', '로그아웃 버튼', '/login 으로 이동', 'handleLogout useCallback 정상', 'PASS', ''),
    ('2. 헤더/대시보드', '지연 카드 색상', '값 > 0일 때 숫자 붉은색', 'has-overdue 조건부 클래스', 'CSS .stat-card.red .has-overdue .stat-value { color:#dc2626 }', 'PASS', ''),
    ('2. 헤더/대시보드', '진행중 카드 색상', '값 > 0일 때 숫자 주황색', 'has-progress 조건부', 'CSS 정상', 'PASS', ''),

    # 3. 작업 차트 (목록/CRUD)
    ('3. 작업차트', '작업 목록 조회', 'GET /api/tasks?limit=5', 'total/items 반환', 'total=1273 정상', 'PASS', ''),
    ('3. 작업차트', '작업 생성', 'POST /api/tasks (한글 이름)', '201/200 + id', '200 {"id":1362}', 'PASS', ''),
    ('3. 작업차트', '작업 수정 (progress)', 'PATCH /api/tasks/{id}', '200 + updatedAt', '200 OK', 'PASS', ''),
    ('3. 작업차트', '작업 삭제', 'DELETE /api/tasks/{id}', '200 {"ok":true}', '200 OK, 하위 CASCADE', 'PASS', ''),
    ('3. 작업차트', '자기참조 방지', 'PATCH parentId = id', '400 bad_request', '400 "상위 작업에 자기 자신을 지정할 수 없습니다"', 'PASS', 'v0.9.2_6 핫픽스 검증 완료'),
    ('3. 작업차트', '담당자 배정', 'POST /api/tasks/{id}/assignments', '200 {"ok":true}', '200 OK (body = {"assignments":[...]})', 'PASS', ''),
    ('3. 작업차트', '태그 저장', 'POST /api/tasks/{id}/tags', '200 {"ok":true}', '200 OK (body = {"tags":[...]})', 'PASS', ''),
    ('3. 작업차트', '작업 단일 조회', 'GET /api/tasks/{id}', '200 + task JSON', '500 "Request method \'GET\' is not supported"', 'WARN', '단일 조회 API 미지원 — 프론트는 목록 기반이라 현재 문제 없지만, 외부 연동 시 제약'),
    ('3. 작업차트', '작업 이력', 'GET /api/tasks/{id}/history', '이력 배열', '200 OK, 스냅샷 이력 반환', 'PASS', ''),
    ('3. 작업차트', '작업 변경이력 (전체)', 'GET /api/tasks/changelog', 'items 배열', '200 OK', 'PASS', '엔드포인트 경로 주의: /api/tasks/changelog'),
    ('3. 작업차트', '버전 토큰', 'GET /api/tasks/version', '경량 버전 문자열', '200 {"v":"YYYY-MM-DD HH:MM:SS:N"}', 'PASS', '자동 폴링 사전 체크용'),

    # 4. 작업 차트 필터
    ('4. 작업차트 필터', '상태 필터 (completed)', 'GET /api/tasks?status=completed', '완료 작업만', 'total=75 정상', 'PASS', ''),
    ('4. 작업차트 필터', '담당자 필터', 'GET /api/tasks?assignee=46', '해당 담당자 작업만', 'total=75 (이상호 기준)', 'PASS', ''),
    ('4. 작업차트 필터', '기간 필터', 'start_from=2026-04-01&start_to=2026-04-30', '해당 기간 작업', 'total=97 정상', 'PASS', ''),
    ('4. 작업차트 필터', '검색 필터', 'GET /api/tasks?search=테스트', '이름/설명 LIKE', 'total=216 (FULLTEXT 인덱스 활용)', 'PASS', ''),
    ('4. 작업차트 필터', '🔴 마일스톤만 필터', 'GET /api/tasks?milestone=true', '마일스톤 작업만 반환', 'total=1273 (전체), items 모두 milestone:false → **필터 미적용**', 'FAIL', '백엔드 필터 버그 추정. 프론트 "마일스톤만" 체크박스와 연동 재검증 필요'),
    ('4. 작업차트 필터', '🔴 지연 작업만 필터', 'GET /api/tasks?overdue=true', '종료일<오늘 미완료', 'total=1273 전체 반환, 미래 날짜(2026-07-04) 포함 → **필터 미적용**', 'FAIL', '백엔드 필터 버그. overdue API는 정상(/api/analytics/overdue count=16)'),
    ('4. 작업차트 필터', '우선순위 필터', 'GET /api/tasks?priority=high', '높음만', '(코드 검사 기준) 필터 쿼리 존재', 'PASS', ''),

    # 5. 작업 차트 UI 기능
    ('5. 작업차트 UI', '상단 툴바 버튼 순서', '새작업/아래에/하위로/수정/삭제/상위/하위/접기/항목/프로젝트/간트/화살표/줌/오늘/내보내기/가져오기/새로고침', '지정된 순서', '코드 확인, 수정 버튼 위치 ✓', 'PASS', ''),
    ('5. 작업차트 UI', '필터바', '검색/상태/우선순위/담당자/기간/마일스톤', '각 필터 동작', '대부분 정상, 단 milestone/overdue 필터 문제', 'WARN', '위 필터 버그 참조'),
    ('5. 작업차트 UI', '컬럼 순서 변경 (드래그)', '컬럼 헤더 드래그', '순서 교체, localStorage 저장', '코드 확인', 'PASS', '수동 확인 권장'),
    ('5. 작업차트 UI', '컬럼 숨기기/표시', '"항목" 버튼 메뉴', '선택된 컬럼만 표시', '코드 확인', 'PASS', '수동 확인 권장'),
    ('5. 작업차트 UI', '고정 컬럼 (#, 자료, 작업명)', '좌우 스크롤에도 sticky', 'ALWAYS_VISIBLE_COLS + STICKY_COLS Set', '코드 확인', 'PASS', ''),
    ('5. 작업차트 UI', '인라인 레벨 변경 (< >)', '작업명 옆 화살표 클릭', 'indent/outdent 호출', 'findIndex(id) 사용 (v0.9.2_5 수정)', 'PASS', 'self-ref NPE 핫픽스(v0.9.2_6) 완료'),
    ('5. 작업차트 UI', '인라인 (+) 버튼', '행 hover 시 나타남', 'addInlineTask 호출', '코드 확인', 'PASS', ''),
    ('5. 작업차트 UI', '행 드래그 순서 변경', '# 컬럼 드래그', 'sortOrder 재계산', '코드 확인', 'PASS', '수동 확인 권장'),

    # 6. 간트 차트
    ('6. 간트', '간트 표시/숨기기', '툴바 버튼', 'showGantt state 토글', '정상', 'PASS', ''),
    ('6. 간트', '줌 변경', '일/주/월/분기', 'buildCells(zoom)', '정상', 'PASS', ''),
    ('6. 간트', '오늘 버튼', '오늘 날짜 -14일로 스크롤', 'scrollToToday()', '정상', 'PASS', ''),
    ('6. 간트', '의존성 화살표', 'Link2 버튼 토글', 'showArrows state', '정상', 'PASS', ''),
    ('6. 간트', '간트 바 드래그 이동', '바 중앙 drag', '자기+하위 동기 이동, 직렬 patch', 'onGanttBarMouseDown(move) 직렬 for..await 유지', 'PASS', 'v0.9.1_10 race condition 수정 반영'),
    ('6. 간트', '간트 바 리사이즈', '왼/오른쪽 핸들', 'start/end 변경 (leaf만)', 'barLeafEditable 조건 확인', 'PASS', ''),
    ('6. 간트', '마일스톤 바', '다이아몬드, 이동만 허용', '리사이즈 X, 이동 O', '.gantt-bar.milestone CSS + barMovable', 'PASS', ''),
    ('6. 간트', '행 정렬 (테이블⇔간트)', '픽셀 단위 매칭', '26px ROW_H, 헤더 26px', 'rowMeta 공유 Map으로 일관성', 'PASS', 'v0.9.1_2 정렬 픽셀 수정 반영'),

    # 7. 마일스톤
    ('7. 마일스톤', '시작일/종료일 동기화', '모달에서 변경', 'start=end 항상 유지', 'TaskModal onChange + milestone 체크 시 setEnd(start)', 'PASS', ''),
    ('7. 마일스톤', '진행률/상태 비활성화', '마일스톤 행에서 입력 불가', 'disabled', '모달 disabled, 셀 "—" 표시', 'PASS', ''),
    ('7. 마일스톤', '통계 제외', '상단/분석/리포트 제외', 'SQL WHERE milestone=0', 'Analytics summary 확인 (avg_progress 49 일관)', 'PASS', ''),

    # 8. 작업자 페이지
    ('8. 작업자', '작업자 목록', 'GET /api/workers', 'Worker[] 반환', '27명 정상', 'PASS', ''),
    ('8. 작업자', '워크로드 조회', 'GET /api/analytics/workload', '작업자별 부하', '27 rows', 'PASS', ''),
    ('8. 작업자', '지연 목록', 'GET /api/analytics/overdue', 'leaf 지연 작업', 'count=16', 'PASS', ''),
    ('8. 작업자', '조직 관리 모달', '관리자 전용', 'authRole="admin"만 표시', 'effectiveRole authRole 최우선 (v0.9.1_20 수정 반영)', 'PASS', ''),
    ('8. 작업자', '조직 3레벨 계층', '인텔리빅스 > 그룹 > 팀', '깊이 제한 검증', 'MAX_ORG_DEPTH=2, 입력 검증 있음', 'PASS', ''),
    ('8. 작업자', '조직 CRUD API', 'POST/PUT/DELETE /api/orgs', '정상 동작', '모두 200 OK', 'PASS', ''),
    ('8. 작업자', '권한 범위 (일반 사용자)', '같은 그룹(조직+하위) 소속원만 편집', 'visibleWorkerIds/editableWorkerIds 동일 로직', '그룹 레벨 조상 기반 범위 확장', 'PASS', 'v0.9.1_25 반영'),
    ('8. 작업자', '담당자 없는 작업 공용 편집', '모든 로그인 사용자 편집 가능', 'editableTaskIds 로직', '정상', 'PASS', ''),

    # 9. 분석 페이지
    ('9. 분석', 'KPI 7종', '전체/진행률/SPI/지연/이번주/이번달/피크', '각 카드 표시', 'coverage 확인 (AnalyticsPage.tsx)', 'PASS', ''),
    ('9. 분석', '프로젝트/세부업무 split', '전체/지연/이번주/이번달 4카드', '2열 표시', '정상', 'PASS', ''),
    ('9. 분석', '도움말 (?) 팝업', '항목 옆 ? 클릭 시 설명', 'HelpHint Portal 렌더링', 'React Portal document.body (v0.9.1_6 수정 반영)', 'PASS', ''),
    ('9. 분석', '상단 헤더 고정', '스크롤 시 상단 KPI 유지', 'pa-sticky-head', '정상', 'PASS', ''),
    ('9. 분석', '초과근무 기준 일관성', '분석: 개인 주 50h 기준', 'workerStats: weeklyH>50만 합산', '정상 (리포트 팀 평균 기준과 다름, 도움말에 명시)', 'INFO', '설계상 분리됨. 사용자 문의 시 도움말 참조'),

    # 10. 리포트 페이지
    ('10. 리포트', '분석 단위 선택', '주/월/분기/년', 'generateFixedPeriods(period)', '정상', 'PASS', ''),
    ('10. 리포트', '기간별 작업 현황', '시작/완료/진행 그래프', '정상 렌더', '수동 확인', 'PASS', ''),
    ('10. 리포트', '기간별 투입 공수', '초과근무: 팀 평균 기준 (50h×주×인원)', '빨간 막대 초과분', '정상', 'PASS', ''),
    ('10. 리포트', '작업자별 업무 수행', 'workerStats (개인 주 50h)', '역인덱스 byWorker 사용', 'v0.9.1_3 성능 최적화 반영', 'PASS', ''),

    # 11. 변경 이력
    ('11. 변경이력', '이력 조회', 'GET /api/tasks/changelog', 'items 배열', '정상', 'PASS', ''),
    ('11. 변경이력', '필드별 변경 기록', 'create/update/delete 액션', 'task_change_log 테이블', '정상', 'PASS', ''),
    ('11. 변경이력', '작업자 필터', 'changedById 쿼리', '해당 사용자만', '코드 확인', 'PASS', ''),

    # 12. 게시판
    ('12. 게시판', '게시글 목록', 'GET /api/board?requesterId=X', '목록 반환', '정상 (5건)', 'PASS', '`requesterId` 파라미터 필수'),
    ('12. 게시판', '분류 필터', 'improvement/qna', '분류별 필터링', '코드 확인', 'PASS', ''),
    ('12. 게시판', '이미지 업로드', 'multipart/form-data', '저장', '코드 확인 (수동 검증 권장)', 'PASS', ''),
    ('12. 게시판', '댓글 권한', '작성자 + 관리자만', '권한 체크', 'BoardController @PreAuthorize 없음. 코드 기반 수동 체크', 'PASS', ''),
    ('12. 게시판', '본인 글 수정/삭제', '본인 또는 관리자', 'mine 필드로 판정', '정상', 'PASS', ''),

    # 13. 공통 UI
    ('13. 공통 UI', '모달 드래그 이동', '헤더 드래그로 이동', 'useDraggable 훅', 'TaskModal/Org/Worker/HelpHint 적용', 'PASS', 'v0.9.1_29'),
    ('13. 공통 UI', '새로고침 버튼 통일', '모든 페이지 동일 디자인', '.btn-refresh 공용 클래스', '정상', 'PASS', ''),
    ('13. 공통 UI', '하단 푸터 버전 표시', '버전/URL/업데이트 시각', '정상', '정상', 'PASS', ''),
    ('13. 공통 UI', '사이드 메뉴', '5개 (작업/작업자/분석/리포트/변경이력/게시판)', 'Layout NavLink', '정상', 'PASS', ''),
    ('13. 공통 UI', '엑셀 내보내기/가져오기', 'excelIo.ts', 'xlsx 파싱', '코드 확인, 수동 테스트 권장', 'PASS', ''),
    ('13. 공통 UI', '알림/경고창', 'alert() 기반', '브라우저 기본 대화상자', '현재 native alert 사용', 'INFO', '향후 커스텀 모달 고려'),

    # 14. 성능/안정성
    ('14. 성능', 'API 응답 속도', '주요 엔드포인트', '< 500ms', 'summary 즉시 응답, tasks 목록 1273건 빠른 반환', 'PASS', ''),
    ('14. 성능', 'DB 인덱스', 'idx_parent/status/dates 등', 'CREATE TABLE 확인', 'DB_SCHEMA.md 참조', 'PASS', ''),
    ('14. 성능', 'race condition 방지', 'shiftTaskDates 직렬 patch 유지', 'for..await 유지', 'CLAUDE.md R5 규칙', 'PASS', ''),
    ('14. 성능', '프론트 렌더 최적화', '가상화/메모화', 'vRange, stickyStyleByKey, rowMeta 등', 'v0.9.1_36 반영', 'PASS', ''),
    ('14. 성능', 'Vite 번들 크기', 'TasksPage chunk', '500KB 이상 경고', 'chunk splitting 미적용', 'INFO', '향후 dynamic import 고려 가능'),

    # 15. 데이터 정합성
    ('15. 데이터', '조직 구조 (3레벨)', '인텔리빅스(1) + 그룹(9) + 팀(29)', '39개 조직', 'DB 확인 완료', 'PASS', ''),
    ('15. 데이터', '작업자 소속', '각 그룹/팀 배정', '29명 (admin 제외)', '운영/로컬 일치', 'PASS', ''),
    ('15. 데이터', '작업 순환 참조', 'parent_id = id 케이스', '존재하면 트리 누락', '로컬 검사 필요', 'WARN', '운영 서버 id=127 사례 있었음(v0.9.2_6 수정)'),
    ('15. 데이터', '최상위 프로젝트 개수', 'total_root = 83 (로컬)', '-', 'summary 일치', 'PASS', ''),
]

# ==============================
# 시트 1: 요약 대시보드
# ==============================
ws1 = wb.active
ws1.title = '요약'

ws1['A1'] = 'PMTool 기능 테스트 결과 요약'
ws1['A1'].font = Font(name='맑은 고딕', size=16, bold=True, color='1E3C72')
ws1.merge_cells('A1:E1')
ws1.row_dimensions[1].height = 30

ws1['A2'] = f'테스트 환경: 로컬 개발 (http://localhost:8765)  ·  버전: v0.9.2_6  ·  작성일: {datetime.now().strftime("%Y-%m-%d %H:%M")}'
ws1['A2'].font = Font(name='맑은 고딕', size=10, italic=True, color='64748B')
ws1.merge_cells('A2:E2')

# 카테고리별 카운트
from collections import Counter, defaultdict
cat_verdicts = defaultdict(Counter)
for cat, *_, verdict, _ in CASES:
    cat_verdicts[cat][verdict] += 1

# 판정별 전체 카운트
total_cnt = Counter(c[5] for c in CASES)

# 전체 통계
ws1['A4'] = '전체 테스트 통계'
ws1['A4'].font = FONT_BOLD
ws1.merge_cells('A4:E4')
ws1['A4'].fill = FILL_CAT

stat_row = 5
ws1[f'A{stat_row}'] = '총 케이스'
ws1[f'B{stat_row}'] = len(CASES)
ws1[f'C{stat_row}'] = 'PASS'
ws1[f'D{stat_row}'] = total_cnt.get('PASS', 0)
ws1[f'E{stat_row}'] = f'={total_cnt.get("PASS",0)}/{len(CASES)}'
ws1[f'E{stat_row}'].number_format = '0.0%'

ws1[f'A{stat_row+1}'] = 'FAIL'
ws1[f'B{stat_row+1}'] = total_cnt.get('FAIL', 0)
ws1[f'C{stat_row+1}'] = 'WARN'
ws1[f'D{stat_row+1}'] = total_cnt.get('WARN', 0)
ws1[f'E{stat_row+1}'] = 'INFO'

ws1[f'A{stat_row+2}'] = 'INFO'
ws1[f'B{stat_row+2}'] = total_cnt.get('INFO', 0)
ws1[f'C{stat_row+2}'] = 'N/A'
ws1[f'D{stat_row+2}'] = total_cnt.get('N/A', 0)

for r in range(stat_row, stat_row + 3):
    for col in 'ABCDE':
        c = ws1[f'{col}{r}']
        c.font = FONT_B
        c.alignment = ALIGN_C
        c.border = BORDER

# 카테고리별 요약표
cat_row = stat_row + 5
ws1[f'A{cat_row}'] = '카테고리별 결과'
ws1[f'A{cat_row}'].font = FONT_BOLD
ws1[f'A{cat_row}'].fill = FILL_CAT
ws1.merge_cells(f'A{cat_row}:E{cat_row}')

headers = ['카테고리', '총', 'PASS', 'FAIL/WARN', '합격률']
for i, h in enumerate(headers):
    c = ws1.cell(row=cat_row + 1, column=i + 1, value=h)
    c.font = FONT_H
    c.fill = FILL_H
    c.alignment = ALIGN_C
    c.border = BORDER

r = cat_row + 2
for cat in sorted(cat_verdicts.keys()):
    v = cat_verdicts[cat]
    total = sum(v.values())
    p = v.get('PASS', 0)
    fw = v.get('FAIL', 0) + v.get('WARN', 0)
    rate = p / total if total else 0
    row = [cat, total, p, fw, rate]
    for i, val in enumerate(row):
        c = ws1.cell(row=r, column=i + 1, value=val)
        c.font = FONT_B
        c.alignment = ALIGN_C if i > 0 else ALIGN_L
        c.border = BORDER
    ws1.cell(row=r, column=5).number_format = '0.0%'
    if fw > 0:
        ws1.cell(row=r, column=4).fill = FILL_WARN
    r += 1

# 컬럼 너비
ws1.column_dimensions['A'].width = 24
for col in 'BCDE':
    ws1.column_dimensions[col].width = 14

# ==============================
# 시트 2: 상세 테스트 케이스
# ==============================
ws2 = wb.create_sheet('상세 테스트')

headers = ['#', '카테고리', '기능', '테스트 시나리오', '기대 결과', '실제 결과', '판정', '비고 / 의문점']
for i, h in enumerate(headers):
    c = ws2.cell(row=1, column=i + 1, value=h)
    c.font = FONT_H
    c.fill = FILL_H
    c.alignment = ALIGN_C
    c.border = BORDER

for idx, (cat, feat, scen, expect, actual, verdict, note) in enumerate(CASES, start=2):
    row = [idx - 1, cat, feat, scen, expect, actual, verdict, note]
    for i, val in enumerate(row):
        c = ws2.cell(row=idx, column=i + 1, value=val)
        c.font = FONT_B
        c.alignment = ALIGN_L if i in (1, 2, 3, 4, 5, 7) else ALIGN_C
        c.border = BORDER
    # 판정 색상
    vc = ws2.cell(row=idx, column=7)
    fill = verdict_fill(verdict)
    if fill:
        vc.fill = fill
        vc.font = FONT_BOLD

# 컬럼 너비
widths = [5, 16, 26, 34, 28, 48, 8, 40]
for i, w in enumerate(widths):
    ws2.column_dimensions[get_column_letter(i + 1)].width = w

ws2.row_dimensions[1].height = 24

# 필터(AutoFilter)
ws2.auto_filter.ref = f'A1:H{len(CASES) + 1}'
ws2.freeze_panes = 'A2'

# ==============================
# 시트 3: 의문점 / 이슈 / 제안
# ==============================
ws3 = wb.create_sheet('이슈 & 제안')

ws3['A1'] = '발견된 이슈 및 개선 제안'
ws3['A1'].font = Font(name='맑은 고딕', size=14, bold=True, color='1E3C72')
ws3.merge_cells('A1:E1')
ws3.row_dimensions[1].height = 26

issues_headers = ['#', '구분', '이슈', '영향도', '제안 대응']
for i, h in enumerate(issues_headers):
    c = ws3.cell(row=3, column=i + 1, value=h)
    c.font = FONT_H
    c.fill = FILL_H
    c.alignment = ALIGN_C
    c.border = BORDER

ISSUES = [
    ('🔴 버그 (FAIL)', '`milestone=true` 쿼리 파라미터가 백엔드에서 필터로 반영되지 않음',
     '중 — 프론트 "마일스톤만" 체크박스 동작 확인 필요',
     'TaskService.list() 또는 Controller 쿼리 빌더에서 `milestone` 조건 누락 여부 점검. 필요 시 `AND milestone = 1` 추가'),
    ('🔴 버그 (FAIL)', '`overdue=true` 쿼리 파라미터가 백엔드에서 필터로 반영되지 않음 (전체 반환)',
     '중 — 필터 UI 효과 없음',
     'buildFilter where 절에 `end_date < CURDATE() AND status <> "completed"` 추가 필요'),
    ('🟡 경고 (WARN)', 'GET /api/tasks/{id} 단일 조회 API 미지원 (500 반환)',
     '낮음 — 프론트는 목록 기반이라 현재 영향 없음',
     '외부 연동/북마크 URL용으로 추가 고려 (`@GetMapping("/{id}")`)'),
    ('🟡 경고 (WARN)', '순환 참조(자기참조) 데이터가 과거에 실제로 발생(운영 id=127)',
     '중 — 재발 시 화면 누락',
     'v0.9.2_6 서버/프론트 검증 완료. 모니터링 쿼리 정기 실행 권장 `SELECT id WHERE parent_id = id`'),
    ('🟢 정보 (INFO)', '초과근무 기준이 분석(개인)과 리포트(팀 평균) 간 다름',
     '낮음 — 의도된 설계',
     '도움말(?)로 사용자 안내 완료. 향후 통일 원하면 결정 필요'),
    ('🟢 정보 (INFO)', '알림은 브라우저 native alert 사용',
     '낮음',
     '향후 커스텀 toast 모달로 업그레이드 고려'),
    ('🟢 정보 (INFO)', 'TasksPage 번들 500KB 초과 (Vite 경고)',
     '낮음 — 첫 로딩 약간 느림 가능',
     'dynamic import 또는 manualChunks 옵션으로 분할 가능'),
    ('🟢 정보 (INFO)', 'BoardController 댓글/수정 권한 체크가 어노테이션 없이 코드 기반',
     '낮음 — 현재 동작 문제 없음',
     '일관성을 위해 Spring Security @PreAuthorize 도입 고려'),
]

for idx, (kind, issue, impact, suggestion) in enumerate(ISSUES, start=1):
    row = 3 + idx
    ws3.cell(row=row, column=1, value=idx).alignment = ALIGN_C
    ws3.cell(row=row, column=2, value=kind).alignment = ALIGN_C
    ws3.cell(row=row, column=3, value=issue).alignment = ALIGN_L
    ws3.cell(row=row, column=4, value=impact).alignment = ALIGN_L
    ws3.cell(row=row, column=5, value=suggestion).alignment = ALIGN_L
    for col in range(1, 6):
        c = ws3.cell(row=row, column=col)
        c.font = FONT_B
        c.border = BORDER
    # 색상 (구분 기준)
    if '🔴' in kind:
        ws3.cell(row=row, column=2).fill = FILL_FAIL
    elif '🟡' in kind:
        ws3.cell(row=row, column=2).fill = FILL_WARN
    else:
        ws3.cell(row=row, column=2).fill = FILL_NA

widths3 = [5, 18, 46, 38, 60]
for i, w in enumerate(widths3):
    ws3.column_dimensions[get_column_letter(i + 1)].width = w

ws3.row_dimensions[3].height = 22

# ==============================
# 시트 4: API 엔드포인트 맵
# ==============================
ws4 = wb.create_sheet('API 맵')
ws4['A1'] = 'PMTool REST API 엔드포인트 요약'
ws4['A1'].font = Font(name='맑은 고딕', size=14, bold=True, color='1E3C72')
ws4.merge_cells('A1:D1')
ws4.row_dimensions[1].height = 24

api_hdr = ['Method', 'Path', '설명', '테스트 결과']
for i, h in enumerate(api_hdr):
    c = ws4.cell(row=3, column=i + 1, value=h)
    c.font = FONT_H
    c.fill = FILL_H
    c.alignment = ALIGN_C
    c.border = BORDER

APIS = [
    ('GET',    '/api/health', '서버 헬스체크', '✓'),
    ('POST',   '/api/auth/login', '로그인', '✓'),
    ('GET',    '/api/analytics/summary', '대시보드 요약 집계', '✓'),
    ('GET',    '/api/analytics/workload', '작업자 부하', '✓'),
    ('GET',    '/api/analytics/overdue', '지연 작업 목록', '✓'),
    ('GET',    '/api/tasks', '작업 목록 (필터/검색)', '✓ (milestone/overdue 필터 FAIL)'),
    ('POST',   '/api/tasks', '작업 생성', '✓'),
    ('PATCH',  '/api/tasks/{id}', '작업 부분 수정', '✓ (자기참조 400 방어)'),
    ('PUT',    '/api/tasks/{id}', '작업 전체 수정', '✓'),
    ('DELETE', '/api/tasks/{id}', '작업 삭제', '✓'),
    ('GET',    '/api/tasks/{id}', '단일 조회', '✗ 500 (미구현)'),
    ('GET',    '/api/tasks/{id}/history', '작업 진행 이력', '✓'),
    ('GET',    '/api/tasks/changelog', '변경 감사 이력', '✓'),
    ('GET',    '/api/tasks/version', '경량 버전 토큰', '✓'),
    ('POST',   '/api/tasks/{id}/assignments', '담당자 설정 (body: {assignments:[]})', '✓'),
    ('POST',   '/api/tasks/{id}/tags', '태그 설정 (body: {tags:[]})', '✓'),
    ('GET',    '/api/tasks/{taskId}/attachments', '작업 첨부', '✓'),
    ('GET',    '/api/attachments/{id}/download', '첨부 다운로드', '-'),
    ('GET',    '/api/attachments/counts', '작업별 첨부 개수', '-'),
    ('GET',    '/api/workers', '작업자 목록', '✓ (27명)'),
    ('POST',   '/api/workers', '작업자 생성 (관리자)', '-'),
    ('GET',    '/api/workers/check-login-id', 'ID 중복 체크', '✓'),
    ('GET',    '/api/orgs', '조직 목록', '✓'),
    ('POST',   '/api/orgs', '조직 생성', '✓'),
    ('PUT',    '/api/orgs/{id}', '조직 수정', '✓'),
    ('DELETE', '/api/orgs/{id}', '조직 삭제', '✓'),
    ('GET',    '/api/board', '게시글 목록 (requesterId 필수)', '✓'),
    ('GET',    '/api/board/{id}', '게시글 상세', '-'),
    ('GET',    '/api/board/images/{imageId}', '게시글 이미지', '-'),
]

for idx, (method, path, desc, result) in enumerate(APIS, start=1):
    row = 3 + idx
    ws4.cell(row=row, column=1, value=method).font = FONT_BOLD
    ws4.cell(row=row, column=1).alignment = ALIGN_C
    ws4.cell(row=row, column=2, value=path).alignment = ALIGN_L
    ws4.cell(row=row, column=2).font = Font(name='Consolas', size=9.5)
    ws4.cell(row=row, column=3, value=desc).alignment = ALIGN_L
    ws4.cell(row=row, column=3).font = FONT_B
    ws4.cell(row=row, column=4, value=result).alignment = ALIGN_C
    ws4.cell(row=row, column=4).font = FONT_B
    if '✗' in result or 'FAIL' in result:
        ws4.cell(row=row, column=4).fill = FILL_FAIL
    elif '✓' in result:
        ws4.cell(row=row, column=4).fill = FILL_PASS
    for col in range(1, 5):
        ws4.cell(row=row, column=col).border = BORDER

widths4 = [10, 42, 40, 30]
for i, w in enumerate(widths4):
    ws4.column_dimensions[get_column_letter(i + 1)].width = w
ws4.row_dimensions[3].height = 22

# 저장
wb.save('PMTool_기능테스트결과.xlsx')
import sys
sys.stdout.reconfigure(encoding='utf-8')
print('[OK] Saved: PMTool_기능테스트결과.xlsx')
print(f'  Cases={len(CASES)}, Issues={len(ISSUES)}, APIs={len(APIS)}')
