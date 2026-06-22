// PMTool 사용자 매뉴얼 PPT (세로 레이아웃)
const pptxgen = require('pptxgenjs');

const pres = new pptxgen();
pres.author = 'PMTool';
pres.company = 'PMTool';
pres.title = 'PMTool 사용자 매뉴얼';

// 세로(portrait) 레이아웃: 7.5" x 10"
pres.defineLayout({ name: 'PORTRAIT', width: 7.5, height: 10 });
pres.layout = 'PORTRAIT';

// ── 팔레트 (Midnight Executive + PMTool 톤) ──
const C = {
  navy: '1E3C72',        // 주 헤더색
  blue: '2A5298',        // 그라데이션 보조
  light: 'F4F6F9',       // 배경
  white: 'FFFFFF',
  text: '1E293B',
  muted: '64748B',
  accent: '3B82F6',
  green: '16A34A',
  orange: 'F39C12',
  red: 'DC2626',
  purple: '8E44AD',
  cyan: '16A085',
  border: 'E2E8F0',
};

const W = 7.5, H = 10;

// ── 공용 헬퍼 ──
function addHeaderBar(slide, page, sectionName) {
  // 상단 네이비 바
  slide.addShape(pres.shapes.RECTANGLE, {
    x: 0, y: 0, w: W, h: 0.55, fill: { color: C.navy }, line: { type: 'none' },
  });
  slide.addText('PMTool 사용자 매뉴얼', {
    x: 0.3, y: 0.12, w: 4, h: 0.3, fontSize: 11, color: C.white, bold: true,
    fontFace: 'Malgun Gothic', margin: 0,
  });
  slide.addText(sectionName || '', {
    x: 4.3, y: 0.12, w: 2.5, h: 0.3, fontSize: 10, color: 'CADCFC', align: 'right',
    fontFace: 'Malgun Gothic', margin: 0,
  });
  // 하단 푸터
  slide.addShape(pres.shapes.LINE, {
    x: 0.3, y: H - 0.35, w: W - 0.6, h: 0,
    line: { color: C.border, width: 0.5 },
  });
  slide.addText(`v0.9.1_16 · 로컬(http://localhost:8765)`, {
    x: 0.3, y: H - 0.32, w: 5, h: 0.25, fontSize: 8.5, color: C.muted,
    fontFace: 'Malgun Gothic', margin: 0,
  });
  if (page) {
    slide.addText(String(page), {
      x: W - 0.8, y: H - 0.32, w: 0.5, h: 0.25, fontSize: 8.5, color: C.muted,
      align: 'right', fontFace: 'Malgun Gothic', margin: 0,
    });
  }
}

function addTitle(slide, title, subtitle) {
  slide.addText(title, {
    x: 0.4, y: 0.75, w: W - 0.8, h: 0.55, fontSize: 24, bold: true, color: C.navy,
    fontFace: 'Malgun Gothic', margin: 0,
  });
  // 포인트 언더라인
  slide.addShape(pres.shapes.RECTANGLE, {
    x: 0.4, y: 1.32, w: 0.5, h: 0.04, fill: { color: C.accent }, line: { type: 'none' },
  });
  if (subtitle) {
    slide.addText(subtitle, {
      x: 0.4, y: 1.42, w: W - 0.8, h: 0.3, fontSize: 11, color: C.muted,
      fontFace: 'Malgun Gothic', margin: 0,
    });
  }
}

// ── 카드(아이콘 원 + 제목 + 설명) ──
function addFeatureCard(slide, x, y, w, h, emoji, title, desc, accentColor) {
  slide.addShape(pres.shapes.RECTANGLE, {
    x, y, w, h,
    fill: { color: C.white },
    line: { color: C.border, width: 0.75 },
    shadow: { type: 'outer', color: '000000', blur: 4, offset: 1, angle: 90, opacity: 0.06 },
  });
  // 좌측 컬러 바
  slide.addShape(pres.shapes.RECTANGLE, {
    x, y, w: 0.08, h,
    fill: { color: accentColor || C.accent }, line: { type: 'none' },
  });
  // 이모지(아이콘 대용)
  slide.addText(emoji, {
    x: x + 0.2, y: y + 0.1, w: 0.5, h: 0.4, fontSize: 18,
    fontFace: 'Segoe UI Emoji', margin: 0,
  });
  // 제목
  slide.addText(title, {
    x: x + 0.75, y: y + 0.08, w: w - 0.9, h: 0.3, fontSize: 12, bold: true, color: C.text,
    fontFace: 'Malgun Gothic', margin: 0,
  });
  // 설명
  slide.addText(desc, {
    x: x + 0.75, y: y + 0.38, w: w - 0.9, h: h - 0.45, fontSize: 9.5, color: C.muted,
    fontFace: 'Malgun Gothic', margin: 0, valign: 'top',
  });
}

// ═══════════════════════════════════════════════════════════════════════════
// S01. 표지
// ═══════════════════════════════════════════════════════════════════════════
{
  const s = pres.addSlide();
  s.background = { color: C.navy };
  // 배경 강조 도형
  s.addShape(pres.shapes.RECTANGLE, {
    x: 0, y: 0, w: W, h: 0.05, fill: { color: C.accent }, line: { type: 'none' },
  });
  // 메인 제목
  s.addText('PMTool', {
    x: 0.5, y: 2.8, w: W - 1, h: 1, fontSize: 64, bold: true, color: C.white,
    fontFace: 'Segoe UI', align: 'left', charSpacing: -2,
  });
  s.addText('사용자 매뉴얼', {
    x: 0.5, y: 3.9, w: W - 1, h: 0.7, fontSize: 32, bold: true, color: 'CADCFC',
    fontFace: 'Malgun Gothic',
  });
  // 포인트 라인
  s.addShape(pres.shapes.RECTANGLE, {
    x: 0.5, y: 4.7, w: 1.5, h: 0.06, fill: { color: C.accent }, line: { type: 'none' },
  });
  s.addText('프로젝트 / 일정 / 작업자 통합 관리 도구', {
    x: 0.5, y: 4.85, w: W - 1, h: 0.4, fontSize: 14, color: 'CADCFC',
    fontFace: 'Malgun Gothic',
  });
  // 하단 정보
  s.addText([
    { text: '로컬 개발 버전 · ', options: { color: 'CADCFC' } },
    { text: 'v0.9.1_16', options: { bold: true, color: C.white } },
  ], { x: 0.5, y: H - 1.4, w: W - 1, h: 0.3, fontSize: 12, fontFace: 'Malgun Gothic' });
  s.addText('http://localhost:8765', {
    x: 0.5, y: H - 1.05, w: W - 1, h: 0.3, fontSize: 11, color: 'CADCFC',
    fontFace: 'Consolas',
  });
  s.addText('2026-04-18', {
    x: 0.5, y: H - 0.7, w: W - 1, h: 0.3, fontSize: 10, color: '8BA4D4',
    fontFace: 'Malgun Gothic',
  });
}

// ═══════════════════════════════════════════════════════════════════════════
// S02. 목차
// ═══════════════════════════════════════════════════════════════════════════
{
  const s = pres.addSlide();
  s.background = { color: C.light };
  addHeaderBar(s, 2, '목차');
  addTitle(s, '목차', 'Contents');

  const items = [
    ['01', '시스템 개요 & 화면 구성', '3'],
    ['02', '로그인 · 헤더 · 사이드바', '4'],
    ['03', '상단 요약 대시보드', '5'],
    ['04', '작업 / 간트 페이지 개요', '6'],
    ['05', '작업 트리 & 컬럼 조작', '7'],
    ['06', '작업 생성 · 편집 · 삭제', '8'],
    ['07', '일정(시작/종료일) 편집 규칙', '9'],
    ['08', '담당자 · 상태 · 진행률 · 태그', '10'],
    ['09', '마일스톤', '11'],
    ['10', '간트 차트 사용법', '12'],
    ['11', '분석 페이지', '13'],
    ['12', '리포트 페이지', '14'],
    ['13', '작업자 관리', '15'],
    ['14', '변경 이력 · 게시판', '16'],
    ['15', '도움말(?) · 팁 · FAQ', '17'],
  ];

  const colX = [0.5, 3.95];
  items.forEach((it, i) => {
    const col = i < 8 ? 0 : 1;
    const row = i < 8 ? i : i - 8;
    const x = colX[col];
    const y = 1.85 + row * 0.72;

    // 번호 원
    s.addShape(pres.shapes.OVAL, {
      x, y, w: 0.55, h: 0.55, fill: { color: C.navy }, line: { type: 'none' },
    });
    s.addText(it[0], {
      x, y, w: 0.55, h: 0.55, fontSize: 12, bold: true, color: C.white,
      fontFace: 'Segoe UI', align: 'center', valign: 'middle', margin: 0,
    });
    // 제목
    s.addText(it[1], {
      x: x + 0.7, y: y + 0.05, w: 2.5, h: 0.3, fontSize: 11.5, bold: true, color: C.text,
      fontFace: 'Malgun Gothic', margin: 0,
    });
    s.addText(`p.${it[2]}`, {
      x: x + 0.7, y: y + 0.32, w: 2.5, h: 0.22, fontSize: 9, color: C.muted,
      fontFace: 'Malgun Gothic', margin: 0,
    });
  });
}

// ═══════════════════════════════════════════════════════════════════════════
// S03. 시스템 개요 & 화면 구성
// ═══════════════════════════════════════════════════════════════════════════
{
  const s = pres.addSlide();
  s.background = { color: C.light };
  addHeaderBar(s, 3, '01. 시스템 개요');
  addTitle(s, '시스템 개요', 'PMTool 은 무엇을 하는 도구인가');

  const intro = [
    { text: 'PMTool', options: { bold: true, color: C.navy } },
    { text: ' 은 프로젝트/작업 단위로 일정과 진행 상황을 관리하고,\n팀원의 업무 부하·공수를 분석할 수 있는 ', options: { color: C.text } },
    { text: 'WBS 기반 일정관리 도구', options: { bold: true, color: C.text } },
    { text: '입니다.', options: { color: C.text } },
  ];
  s.addText(intro, {
    x: 0.5, y: 1.9, w: W - 1, h: 0.9, fontSize: 13, fontFace: 'Malgun Gothic',
    paraSpaceAfter: 4,
  });

  // 기능 카드 6개 (2열 x 3행)
  const cards = [
    ['📋', '작업 관리', 'WBS 트리, 간트차트, 담당자 배정, 진행률', C.accent],
    ['📊', '분석 & 리포트', '기간별 통계, 초과근무, 작업자 부하', C.purple],
    ['👥', '작업자 관리', '조직/역할/권한 기반 접근 제어', C.green],
    ['📜', '변경 이력', '작업의 모든 수정 추적 및 검색', C.orange],
    ['💬', '게시판', '개선요청/Q&A, 이미지 첨부', C.cyan],
    ['🔔', '실시간 대시보드', '프로젝트/세부업무 상태 요약', C.red],
  ];
  cards.forEach((c, i) => {
    const col = i % 2, row = Math.floor(i / 2);
    addFeatureCard(s, 0.5 + col * 3.3, 3.0 + row * 1.35, 3.1, 1.2, c[0], c[1], c[2], c[3]);
  });

  s.addText('대상 사용자', {
    x: 0.5, y: 7.2, w: W - 1, h: 0.3, fontSize: 12, bold: true, color: C.navy,
    fontFace: 'Malgun Gothic', margin: 0,
  });
  s.addText([
    { text: '팀원', options: { bullet: true, breakLine: true, color: C.text } },
    { text: '팀장 · 그룹장 (조직 단위 관리)', options: { bullet: true, breakLine: true, color: C.text } },
    { text: '관리자 (전체 권한)', options: { bullet: true, color: C.text } },
  ], {
    x: 0.7, y: 7.55, w: W - 1.2, h: 1.2, fontSize: 11, fontFace: 'Malgun Gothic',
    paraSpaceAfter: 2,
  });
}

// ═══════════════════════════════════════════════════════════════════════════
// S04. 로그인 · 헤더 · 사이드바
// ═══════════════════════════════════════════════════════════════════════════
{
  const s = pres.addSlide();
  s.background = { color: C.light };
  addHeaderBar(s, 4, '02. 시작하기');
  addTitle(s, '로그인 · 화면 레이아웃', '브라우저에서 http://localhost:8765 접속');

  // Step 1: 로그인
  s.addShape(pres.shapes.RECTANGLE, {
    x: 0.5, y: 1.9, w: W - 1, h: 1.5, fill: { color: C.white }, line: { color: C.border, width: 0.75 },
  });
  s.addText('STEP 1. 로그인', {
    x: 0.7, y: 2.0, w: W - 1.4, h: 0.3, fontSize: 11, bold: true, color: C.navy,
    fontFace: 'Malgun Gothic', margin: 0,
  });
  s.addText([
    { text: '아이디', options: { bold: true } },
    { text: ' (login_id) 와 ', options: {} },
    { text: '비밀번호', options: { bold: true } },
    { text: ' 입력 후 로그인 버튼', options: {} },
  ], {
    x: 0.7, y: 2.35, w: W - 1.4, h: 0.35, fontSize: 11, color: C.text, fontFace: 'Malgun Gothic',
  });
  s.addText('권한 레벨은 관리자가 부여합니다. (admin / leader / member)', {
    x: 0.7, y: 2.7, w: W - 1.4, h: 0.3, fontSize: 10, color: C.muted, italic: true,
    fontFace: 'Malgun Gothic',
  });
  s.addText('계정이 없으면 관리자에게 요청 → 작업자 관리 페이지에서 추가', {
    x: 0.7, y: 3.0, w: W - 1.4, h: 0.3, fontSize: 10, color: C.muted,
    fontFace: 'Malgun Gothic',
  });

  // Step 2: 화면 구성
  s.addShape(pres.shapes.RECTANGLE, {
    x: 0.5, y: 3.6, w: W - 1, h: 5.5, fill: { color: C.white }, line: { color: C.border, width: 0.75 },
  });
  s.addText('STEP 2. 화면 레이아웃 (4 영역)', {
    x: 0.7, y: 3.7, w: W - 1.4, h: 0.3, fontSize: 11, bold: true, color: C.navy,
    fontFace: 'Malgun Gothic', margin: 0,
  });

  // 도식
  const sx = 0.8, sy = 4.1, sw = W - 1.4, sh = 3.0;
  // 상단 헤더
  s.addShape(pres.shapes.RECTANGLE, {
    x: sx, y: sy, w: sw, h: 0.5, fill: { color: C.navy }, line: { type: 'none' },
  });
  s.addText('① 헤더 — 로고 · 사용자 정보 · 업데이트 시각 · 로그아웃', {
    x: sx + 0.1, y: sy + 0.12, w: sw - 0.2, h: 0.3, fontSize: 9.5, color: C.white,
    fontFace: 'Malgun Gothic', margin: 0, bold: true,
  });
  // 상단 대시보드
  s.addShape(pres.shapes.RECTANGLE, {
    x: sx, y: sy + 0.55, w: sw, h: 0.7, fill: { color: 'EDF2F7' }, line: { color: C.border },
  });
  s.addText('② 요약 대시보드 — 전체/완료/진행중/지연/평균진행률/작업자', {
    x: sx + 0.1, y: sy + 0.72, w: sw - 0.2, h: 0.35, fontSize: 9.5, color: C.text,
    fontFace: 'Malgun Gothic', margin: 0,
  });
  // 좌측 사이드바
  s.addShape(pres.shapes.RECTANGLE, {
    x: sx, y: sy + 1.3, w: 0.6, h: sh - 1.3, fill: { color: C.white }, line: { color: C.border },
  });
  s.addText('③\n사이드\n메뉴', {
    x: sx, y: sy + 1.5, w: 0.6, h: 0.8, fontSize: 9, color: C.text, align: 'center',
    fontFace: 'Malgun Gothic', bold: true, margin: 0,
  });
  // 본문
  s.addShape(pres.shapes.RECTANGLE, {
    x: sx + 0.65, y: sy + 1.3, w: sw - 0.65, h: sh - 1.3,
    fill: { color: C.white }, line: { color: C.border },
  });
  s.addText('④ 본문 — 선택한 페이지 (작업/분석/리포트/작업자/변경이력/게시판)', {
    x: sx + 0.8, y: sy + 1.5, w: sw - 0.9, h: 0.5, fontSize: 10, color: C.text,
    fontFace: 'Malgun Gothic', margin: 0,
  });

  s.addText([
    { text: '💡  ', options: { color: C.orange } },
    { text: '상단 업데이트 시각은 ', options: { color: C.text } },
    { text: '1분마다 자동', options: { bold: true, color: C.navy } },
    { text: ' 갱신됩니다. 작업 편집 즉시 반영도 이벤트로 동작.', options: { color: C.text } },
  ], {
    x: 0.7, y: 8.5, w: W - 1.4, h: 0.5, fontSize: 10, fontFace: 'Malgun Gothic',
  });
}

// ═══════════════════════════════════════════════════════════════════════════
// S05. 상단 요약 대시보드
// ═══════════════════════════════════════════════════════════════════════════
{
  const s = pres.addSlide();
  s.background = { color: C.light };
  addHeaderBar(s, 5, '03. 요약 대시보드');
  addTitle(s, '상단 요약 대시보드', '한눈에 보는 프로젝트 상태');

  // 카드 시연 — 6카드
  const dash = [
    { name: '전체 작업', v1: '82', v2: '1,168', c: C.navy },
    { name: '완료', v1: '2', v2: '73', c: C.green },
    { name: '진행중', v1: '45', v2: '1,071', c: C.orange },
    { name: '지연', v1: '9', v2: '16', c: C.red },
  ];
  dash.forEach((d, i) => {
    const col = i % 2, row = Math.floor(i / 2);
    const x = 0.5 + col * 3.3, y = 1.9 + row * 1.35;
    s.addShape(pres.shapes.RECTANGLE, {
      x, y, w: 3.1, h: 1.2, fill: { color: C.white }, line: { color: C.border, width: 0.75 },
    });
    s.addShape(pres.shapes.RECTANGLE, {
      x, y, w: 0.08, h: 1.2, fill: { color: d.c }, line: { type: 'none' },
    });
    s.addText(d.name, {
      x: x + 0.2, y: y + 0.15, w: 2.8, h: 0.3, fontSize: 10, bold: true,
      color: C.muted, fontFace: 'Malgun Gothic', margin: 0,
      charSpacing: 1,
    });
    // 값
    const valColor = (d.name === '지연' || d.name === '진행중') ? d.c : C.text;
    s.addText([
      { text: d.v1, options: { bold: true, fontSize: 22, color: valColor } },
      { text: ' 프로젝트', options: { fontSize: 10, color: C.muted } },
      { text: '  ·  ', options: { fontSize: 12, color: 'CBD5E1' } },
      { text: d.v2, options: { bold: true, fontSize: 22, color: valColor } },
      { text: ' 세부업무', options: { fontSize: 10, color: C.muted } },
    ], {
      x: x + 0.2, y: y + 0.5, w: 2.8, h: 0.6, fontFace: 'Malgun Gothic', margin: 0,
    });
  });

  // 평균/작업자
  s.addShape(pres.shapes.RECTANGLE, {
    x: 0.5, y: 4.65, w: 3.1, h: 1.2, fill: { color: C.white }, line: { color: C.border, width: 0.75 },
  });
  s.addShape(pres.shapes.RECTANGLE, {
    x: 0.5, y: 4.65, w: 0.08, h: 1.2, fill: { color: C.purple }, line: { type: 'none' },
  });
  s.addText('평균 진행률', {
    x: 0.7, y: 4.8, w: 2.8, h: 0.3, fontSize: 10, bold: true, color: C.muted,
    fontFace: 'Malgun Gothic', margin: 0,
  });
  s.addText([
    { text: '30%', options: { bold: true, fontSize: 22, color: C.text } },
    { text: '  프로젝트 기준', options: { fontSize: 10, color: C.muted } },
  ], {
    x: 0.7, y: 5.15, w: 2.8, h: 0.6, fontFace: 'Malgun Gothic', margin: 0,
  });

  s.addShape(pres.shapes.RECTANGLE, {
    x: 3.8, y: 4.65, w: 3.1, h: 1.2, fill: { color: C.white }, line: { color: C.border, width: 0.75 },
  });
  s.addShape(pres.shapes.RECTANGLE, {
    x: 3.8, y: 4.65, w: 0.08, h: 1.2, fill: { color: C.cyan }, line: { type: 'none' },
  });
  s.addText('작업자', {
    x: 4.0, y: 4.8, w: 2.8, h: 0.3, fontSize: 10, bold: true, color: C.muted,
    fontFace: 'Malgun Gothic', margin: 0,
  });
  s.addText('27', {
    x: 4.0, y: 5.15, w: 2.8, h: 0.6, bold: true, fontSize: 22, color: C.text,
    fontFace: 'Malgun Gothic', margin: 0,
  });

  // 산출 기준 박스
  s.addShape(pres.shapes.RECTANGLE, {
    x: 0.5, y: 6.2, w: W - 1, h: 3.2,
    fill: { color: C.white }, line: { color: C.border, width: 0.75 },
  });
  s.addText('산출 방식 (마일스톤 제외)', {
    x: 0.7, y: 6.3, w: W - 1.4, h: 0.3, fontSize: 12, bold: true, color: C.navy,
    fontFace: 'Malgun Gothic', margin: 0,
  });
  const rows = [
    ['전체 작업', '프로젝트(parent_id IS NULL) · 세부업무(leaf)'],
    ['완료/진행중', 'status 값 기준 (leaf 단위)'],
    ['프로젝트 완료', '하위 leaf 평균 진행률 ≥ 100%'],
    ['프로젝트 진행중', '0% < 하위 leaf 평균 < 100%'],
    ['지연', 'end_date < 오늘 AND status ≠ completed'],
    ['평균 진행률', '최상위 프로젝트별 (하위 leaf 평균)의 평균'],
    ['작업자', 'task_assignments의 고유 worker_id'],
  ];
  rows.forEach((r, i) => {
    s.addText(r[0], {
      x: 0.7, y: 6.75 + i * 0.35, w: 2, h: 0.3, fontSize: 10, bold: true, color: C.text,
      fontFace: 'Malgun Gothic', margin: 0,
    });
    s.addText(r[1], {
      x: 2.75, y: 6.75 + i * 0.35, w: W - 3.2, h: 0.3, fontSize: 9.5, color: C.muted,
      fontFace: 'Malgun Gothic', margin: 0,
    });
  });
}

// ═══════════════════════════════════════════════════════════════════════════
// S06. 작업/간트 페이지 개요
// ═══════════════════════════════════════════════════════════════════════════
{
  const s = pres.addSlide();
  s.background = { color: C.light };
  addHeaderBar(s, 6, '04. 작업 / 간트');
  addTitle(s, '작업 / 간트 페이지 개요', '메인 작업 관리 화면');

  // 툴바
  s.addShape(pres.shapes.RECTANGLE, {
    x: 0.5, y: 1.9, w: W - 1, h: 0.5, fill: { color: C.white }, line: { color: C.border },
  });
  s.addText('① 툴바 — 작업 CRUD · 레벨 이동 · 프로젝트 필터 · 간트 보기 · 항목 · 새로고침', {
    x: 0.7, y: 2.0, w: W - 1.4, h: 0.3, fontSize: 10, color: C.text, bold: true,
    fontFace: 'Malgun Gothic', margin: 0,
  });

  // 필터 바
  s.addShape(pres.shapes.RECTANGLE, {
    x: 0.5, y: 2.55, w: W - 1, h: 0.5, fill: { color: C.white }, line: { color: C.border },
  });
  s.addText('② 필터바 — 검색 / 담당자 / 상태 / 우선순위 / 기간 / 마일스톤만', {
    x: 0.7, y: 2.65, w: W - 1.4, h: 0.3, fontSize: 10, color: C.text,
    fontFace: 'Malgun Gothic', margin: 0,
  });

  // 메인 영역
  s.addShape(pres.shapes.RECTANGLE, {
    x: 0.5, y: 3.2, w: W - 1, h: 4.5, fill: { color: C.white }, line: { color: C.border },
  });
  // 좌측 테이블
  s.addShape(pres.shapes.RECTANGLE, {
    x: 0.6, y: 3.3, w: 3.1, h: 4.3, fill: { color: 'F8FAFC' }, line: { color: C.border },
  });
  s.addText('③ 작업 차트 (WBS 트리)', {
    x: 0.7, y: 3.4, w: 2.9, h: 0.25, fontSize: 10, bold: true, color: C.navy,
    fontFace: 'Malgun Gothic', margin: 0,
  });
  s.addText([
    { text: '#, 자료, 작업명', options: { bullet: true, breakLine: true, bold: true, fontSize: 9 } },
    { text: '(고정/sticky)', options: { breakLine: true, color: C.muted, fontSize: 8.5 } },
    { text: '담당자 · 일정 · 태그', options: { bullet: true, breakLine: true, fontSize: 9 } },
    { text: '진행률 · 상태 · 우선순위', options: { bullet: true, breakLine: true, fontSize: 9 } },
    { text: '선행 · 액션', options: { bullet: true, fontSize: 9 } },
  ], {
    x: 0.75, y: 3.7, w: 2.9, h: 2.2, fontFace: 'Malgun Gothic', paraSpaceAfter: 2,
  });

  // 분할자
  s.addShape(pres.shapes.RECTANGLE, {
    x: 3.72, y: 3.3, w: 0.05, h: 4.3, fill: { color: C.border }, line: { type: 'none' },
  });

  // 우측 간트
  s.addShape(pres.shapes.RECTANGLE, {
    x: 3.8, y: 3.3, w: 3.1, h: 4.3, fill: { color: 'FAFBFC' }, line: { color: C.border },
  });
  s.addText('④ 간트 차트', {
    x: 3.9, y: 3.4, w: 2.9, h: 0.25, fontSize: 10, bold: true, color: C.navy,
    fontFace: 'Malgun Gothic', margin: 0,
  });
  // 간트 헤더 mock
  s.addShape(pres.shapes.RECTANGLE, {
    x: 3.9, y: 3.75, w: 2.9, h: 0.3, fill: { color: 'F1F3F5' }, line: { color: C.border },
  });
  s.addText('4/1 · 4/8 · 4/15 · 4/22 · 4/29', {
    x: 3.9, y: 3.78, w: 2.9, h: 0.25, fontSize: 7.5, color: C.muted,
    fontFace: 'Consolas', align: 'center', margin: 0,
  });
  // 간트 바
  const bars = [
    { y: 4.2, x: 3.95, w: 2.5, c: C.accent },
    { y: 4.4, x: 4.2, w: 2.0, c: C.green },
    { y: 4.6, x: 4.5, w: 1.6, c: C.orange },
    { y: 4.8, x: 3.95, w: 1.0, c: '93C5FD' },
    { y: 5.0, x: 4.7, w: 1.3, c: C.red },
  ];
  bars.forEach(b => {
    s.addShape(pres.shapes.RECTANGLE, {
      x: b.x, y: b.y, w: b.w, h: 0.15, fill: { color: b.c }, line: { type: 'none' },
    });
  });
  // 마일스톤 ◆
  s.addShape(pres.shapes.RECTANGLE, {
    x: 5.3, y: 5.22, w: 0.15, h: 0.15, fill: { color: C.red }, line: { type: 'none' },
    rotate: 45,
  });
  s.addText([
    { text: '오늘 기준 ', options: { color: C.muted, fontSize: 8 } },
    { text: '−7일 ~ +7일', options: { bold: true, color: C.text, fontSize: 8.5 } },
    { text: ' 범위로 자동 스크롤', options: { color: C.muted, fontSize: 8 } },
  ], {
    x: 3.9, y: 6.8, w: 2.9, h: 0.5, fontFace: 'Malgun Gothic',
  });

  // 하단 팁
  s.addText([
    { text: '💡 ', options: { color: C.orange } },
    { text: '두 차트는 ', options: {} },
    { text: '행 기준으로 정렬 동기', options: { bold: true, color: C.navy } },
    { text: '되어 있어 스크롤이 함께 움직입니다.', options: {} },
  ], {
    x: 0.5, y: 7.85, w: W - 1, h: 0.4, fontSize: 10.5, color: C.text, fontFace: 'Malgun Gothic',
  });
  s.addText([
    { text: '💡 ', options: { color: C.orange } },
    { text: '자료/작업명 컬럼은 ', options: {} },
    { text: '좌우 스크롤에도 고정(sticky)', options: { bold: true, color: C.navy } },
    { text: '되어 항상 보입니다.', options: {} },
  ], {
    x: 0.5, y: 8.35, w: W - 1, h: 0.4, fontSize: 10.5, color: C.text, fontFace: 'Malgun Gothic',
  });
  s.addText([
    { text: '💡 ', options: { color: C.orange } },
    { text: '컬럼 ', options: {} },
    { text: '숨기기/표시 · 드래그 순서 변경', options: { bold: true, color: C.navy } },
    { text: ' 가능 (툴바 "항목" 버튼)', options: {} },
  ], {
    x: 0.5, y: 8.85, w: W - 1, h: 0.4, fontSize: 10.5, color: C.text, fontFace: 'Malgun Gothic',
  });
}

// ═══════════════════════════════════════════════════════════════════════════
// S07. 작업 트리 & 컬럼 조작
// ═══════════════════════════════════════════════════════════════════════════
{
  const s = pres.addSlide();
  s.background = { color: C.light };
  addHeaderBar(s, 7, '05. 트리 & 컬럼');
  addTitle(s, '작업 트리 & 컬럼 조작', 'WBS 트리 구조 · 컬럼 커스터마이즈');

  // WBS 트리 예시
  s.addShape(pres.shapes.RECTANGLE, {
    x: 0.5, y: 1.9, w: W - 1, h: 3.3, fill: { color: C.white }, line: { color: C.border, width: 0.75 },
  });
  s.addText('WBS 트리 구조', {
    x: 0.7, y: 2.0, w: W - 1.4, h: 0.3, fontSize: 12, bold: true, color: C.navy,
    fontFace: 'Malgun Gothic', margin: 0,
  });

  const tree = [
    [0, '▼', '프로젝트 A (상위)', '진행중'],
    [1, '▼', '설계 단계', '완료'],
    [2, '  ', '요구사항 분석', '완료'],
    [2, '  ', '아키텍처 설계', '완료'],
    [1, '▼', '개발 단계', '진행중'],
    [2, '  ', '프론트엔드', '진행중'],
    [2, '  ', '백엔드 API', '진행중'],
    [2, '◆', '1차 릴리즈 (마일스톤)', '—'],
    [1, '▶', '테스트 단계 (접힘)', '미시작'],
  ];
  tree.forEach((t, i) => {
    const indent = t[0] * 0.35;
    s.addText(t[1], {
      x: 0.7 + indent, y: 2.4 + i * 0.28, w: 0.25, h: 0.25, fontSize: 10,
      color: t[1] === '◆' ? C.red : C.accent,
      fontFace: 'Malgun Gothic', margin: 0, bold: true,
    });
    s.addText(t[2], {
      x: 1.0 + indent, y: 2.4 + i * 0.28, w: 3.5 - indent, h: 0.25, fontSize: 10.5,
      color: t[1] === '◆' ? C.red : C.text,
      bold: t[0] <= 1, fontFace: 'Malgun Gothic', margin: 0,
    });
    const statColor = t[3] === '완료' ? C.green : t[3] === '진행중' ? C.accent : C.muted;
    s.addText(t[3], {
      x: 5.5, y: 2.4 + i * 0.28, w: 1.5, h: 0.25, fontSize: 9, color: statColor,
      fontFace: 'Malgun Gothic', margin: 0, align: 'right',
    });
  });

  // 조작 안내 2열
  const op = [
    ['◀▶', '상위/하위 레벨', '작업명 앞의 < > 버튼 또는 Tab / Shift+Tab'],
    ['▼▶', '접기/펼치기', '트리 토글 아이콘 클릭'],
    ['+', '인라인 추가', '행 hover 시 (+) 클릭 → 아래 형제 작업'],
    ['🖱', '행 드래그', '# 컬럼 드래그로 순서 변경'],
    ['📌', '고정 컬럼', '#, 자료, 작업명 은 항상 좌측 고정'],
    ['🔀', '컬럼 순서', '헤더 드래그로 위치 이동, 설정 자동 저장'],
  ];
  op.forEach((o, i) => {
    const col = i % 2, row = Math.floor(i / 2);
    const x = 0.5 + col * 3.3, y = 5.45 + row * 1.15;
    s.addShape(pres.shapes.RECTANGLE, {
      x, y, w: 3.1, h: 1.0, fill: { color: C.white }, line: { color: C.border, width: 0.75 },
    });
    s.addShape(pres.shapes.OVAL, {
      x: x + 0.15, y: y + 0.17, w: 0.65, h: 0.65, fill: { color: 'E0E7FF' }, line: { type: 'none' },
    });
    s.addText(o[0], {
      x: x + 0.15, y: y + 0.17, w: 0.65, h: 0.65, fontSize: 13, color: C.navy, bold: true,
      align: 'center', valign: 'middle', fontFace: 'Segoe UI', margin: 0,
    });
    s.addText(o[1], {
      x: x + 0.9, y: y + 0.15, w: 2.1, h: 0.3, fontSize: 10.5, bold: true, color: C.text,
      fontFace: 'Malgun Gothic', margin: 0,
    });
    s.addText(o[2], {
      x: x + 0.9, y: y + 0.45, w: 2.1, h: 0.5, fontSize: 9, color: C.muted,
      fontFace: 'Malgun Gothic', margin: 0, valign: 'top',
    });
  });
}

// ═══════════════════════════════════════════════════════════════════════════
// S08. 작업 생성 · 편집 · 삭제
// ═══════════════════════════════════════════════════════════════════════════
{
  const s = pres.addSlide();
  s.background = { color: C.light };
  addHeaderBar(s, 8, '06. CRUD');
  addTitle(s, '작업 생성 · 편집 · 삭제', '툴바 버튼 · 모달 · 인라인 편집');

  const ops = [
    { title: '새 작업', keys: 'Ctrl+N', desc: '모달 열기 → 이름·기간·담당자 입력 후 저장', color: C.accent },
    { title: '아래에 추가', keys: '선택 후 클릭', desc: '현재 작업과 같은 레벨의 아래 형제로 추가', color: C.green },
    { title: '하위로 추가', keys: '선택 후 클릭', desc: '현재 작업의 하위 자식으로 추가', color: C.cyan },
    { title: '삭제', keys: 'Del', desc: '확인 후 작업 + 모든 하위 작업 삭제 (CASCADE)', color: C.red },
    { title: '수정 (모달)', keys: 'F2 또는 액션 ✎', desc: '모달에서 전체 필드 상세 편집', color: C.orange },
    { title: '인라인 편집', keys: '셀 클릭', desc: '작업명 · 날짜 · 담당자 · 태그 등 셀 직접 편집', color: C.purple },
  ];
  ops.forEach((o, i) => {
    const y = 1.95 + i * 1.15;
    s.addShape(pres.shapes.RECTANGLE, {
      x: 0.5, y, w: W - 1, h: 1.0, fill: { color: C.white }, line: { color: C.border, width: 0.75 },
    });
    s.addShape(pres.shapes.RECTANGLE, {
      x: 0.5, y, w: 0.1, h: 1.0, fill: { color: o.color }, line: { type: 'none' },
    });
    s.addText(o.title, {
      x: 0.75, y: y + 0.12, w: 3, h: 0.32, fontSize: 13, bold: true, color: C.text,
      fontFace: 'Malgun Gothic', margin: 0,
    });
    // 단축키 pill
    s.addShape(pres.shapes.RECTANGLE, {
      x: W - 2.3, y: y + 0.15, w: 1.6, h: 0.3,
      fill: { color: 'F1F5F9' }, line: { color: C.border, width: 0.5 },
    });
    s.addText(o.keys, {
      x: W - 2.3, y: y + 0.15, w: 1.6, h: 0.3, fontSize: 9, color: C.navy,
      align: 'center', valign: 'middle', bold: true,
      fontFace: 'Consolas', margin: 0,
    });
    s.addText(o.desc, {
      x: 0.75, y: y + 0.48, w: W - 1.4, h: 0.5, fontSize: 10.5, color: C.muted,
      fontFace: 'Malgun Gothic', margin: 0, valign: 'top',
    });
  });

  s.addText([
    { text: '⚠️  ', options: { color: C.orange } },
    { text: '삭제', options: { bold: true, color: C.red } },
    { text: ' 는 하위 작업까지 모두 제거합니다. 필요 시 상태를 ', options: {} },
    { text: '보류(on-hold)', options: { bold: true, color: C.orange } },
    { text: ' 로 바꾸는 것을 권장.', options: {} },
  ], {
    x: 0.5, y: 8.9, w: W - 1, h: 0.5, fontSize: 10, color: C.text, fontFace: 'Malgun Gothic',
  });
}

// ═══════════════════════════════════════════════════════════════════════════
// S09. 일정(시작/종료일) 편집 규칙
// ═══════════════════════════════════════════════════════════════════════════
{
  const s = pres.addSlide();
  s.background = { color: C.light };
  addHeaderBar(s, 9, '07. 일정 규칙');
  addTitle(s, '일정 편집 규칙', '작업 유형별 시작일 · 종료일 변경 동작');

  // 테이블 헤더
  const tbl = [
    { type: '작업 유형', col1: '시작일 변경', col2: '종료일 변경' },
    { type: '상위 작업 (부모)', col1: 'delta만큼 자기+하위 전체 shift\n(기간 유지)', col2: '자기 종료일만 변경\n(시작일·하위 불변)\n하위 최대 종료일 이전 금지' },
    { type: '하위(리프) 작업', col1: '종료일도 delta 이동\n(기간 유지)', col2: '자기 종료일만 변경\n시작일 이전 금지' },
    { type: '마일스톤', col1: 'start = end 동기화', col2: 'start = end 동기화' },
  ];

  let ty = 1.95;
  tbl.forEach((r, i) => {
    const h = i === 0 ? 0.5 : 1.35;
    const bg = i === 0 ? C.navy : (i % 2 === 1 ? 'F8FAFC' : C.white);
    const tc = i === 0 ? C.white : C.text;
    s.addShape(pres.shapes.RECTANGLE, {
      x: 0.5, y: ty, w: 2.2, h, fill: { color: bg }, line: { color: C.border, width: 0.5 },
    });
    s.addShape(pres.shapes.RECTANGLE, {
      x: 2.7, y: ty, w: 2.4, h, fill: { color: bg }, line: { color: C.border, width: 0.5 },
    });
    s.addShape(pres.shapes.RECTANGLE, {
      x: 5.1, y: ty, w: W - 5.6, h, fill: { color: bg }, line: { color: C.border, width: 0.5 },
    });
    s.addText(r.type, {
      x: 0.6, y: ty, w: 2.0, h, fontSize: i === 0 ? 11 : 10.5, bold: true, color: tc,
      valign: 'middle', fontFace: 'Malgun Gothic', margin: 0,
    });
    s.addText(r.col1, {
      x: 2.8, y: ty + 0.05, w: 2.2, h, fontSize: i === 0 ? 11 : 9.5, bold: i === 0,
      color: tc, valign: 'middle', fontFace: 'Malgun Gothic', margin: 0, paraSpaceAfter: 0,
    });
    s.addText(r.col2, {
      x: 5.2, y: ty + 0.05, w: W - 5.8, h, fontSize: i === 0 ? 11 : 9.5, bold: i === 0,
      color: tc, valign: 'middle', fontFace: 'Malgun Gothic', margin: 0, paraSpaceAfter: 0,
    });
    ty += h;
  });

  // 시각 예시
  s.addText('예시 1) 상위 작업 시작일 +3일 변경 → 하위 작업 전체 +3일 shift', {
    x: 0.5, y: 6.8, w: W - 1, h: 0.3, fontSize: 11, bold: true, color: C.navy,
    fontFace: 'Malgun Gothic', margin: 0,
  });
  // 간이 도식 (변경 전/후)
  s.addShape(pres.shapes.RECTANGLE, {
    x: 0.6, y: 7.2, w: 2.4, h: 0.25, fill: { color: '93C5FD' }, line: { type: 'none' },
  });
  s.addText('상위 (4/1~4/20)', { x: 0.6, y: 7.2, w: 2.4, h: 0.25, fontSize: 8, color: C.white, bold: true, align: 'center', valign: 'middle', margin: 0, fontFace: 'Malgun Gothic' });
  s.addShape(pres.shapes.RECTANGLE, { x: 0.8, y: 7.5, w: 1.0, h: 0.2, fill: { color: '60A5FA' }, line: { type: 'none' } });
  s.addShape(pres.shapes.RECTANGLE, { x: 1.9, y: 7.5, w: 1.0, h: 0.2, fill: { color: '60A5FA' }, line: { type: 'none' } });
  s.addText('→', { x: 3.05, y: 7.3, w: 0.3, h: 0.3, fontSize: 16, bold: true, color: C.accent, align: 'center', valign: 'middle', margin: 0 });
  s.addShape(pres.shapes.RECTANGLE, {
    x: 3.5, y: 7.2, w: 2.4, h: 0.25, fill: { color: '3B82F6' }, line: { type: 'none' },
  });
  s.addText('상위 (4/4~4/23)', { x: 3.5, y: 7.2, w: 2.4, h: 0.25, fontSize: 8, color: C.white, bold: true, align: 'center', valign: 'middle', margin: 0, fontFace: 'Malgun Gothic' });
  s.addShape(pres.shapes.RECTANGLE, { x: 3.7, y: 7.5, w: 1.0, h: 0.2, fill: { color: C.accent }, line: { type: 'none' } });
  s.addShape(pres.shapes.RECTANGLE, { x: 4.8, y: 7.5, w: 1.0, h: 0.2, fill: { color: C.accent }, line: { type: 'none' } });

  s.addText([
    { text: '💡 ', options: { color: C.orange } },
    { text: '상위 종료일만 줄이면서 하위 최대 종료일보다 이전으로 설정하면 ', options: {} },
    { text: '경고 후 변경 취소', options: { bold: true, color: C.red } },
    { text: '됩니다.', options: {} },
  ], {
    x: 0.5, y: 8.5, w: W - 1, h: 0.5, fontSize: 10.5, color: C.text, fontFace: 'Malgun Gothic',
  });
  s.addText([
    { text: '💡 ', options: { color: C.orange } },
    { text: '간트 바 드래그 이동도 동일한 규칙이 적용됩니다.', options: {} },
  ], {
    x: 0.5, y: 9.0, w: W - 1, h: 0.3, fontSize: 10.5, color: C.text, fontFace: 'Malgun Gothic',
  });
}

// ═══════════════════════════════════════════════════════════════════════════
// S10. 담당자 · 상태 · 진행률 · 태그
// ═══════════════════════════════════════════════════════════════════════════
{
  const s = pres.addSlide();
  s.background = { color: C.light };
  addHeaderBar(s, 10, '08. 속성 편집');
  addTitle(s, '담당자 · 상태 · 진행률 · 태그', '인라인 편집으로 빠르게');

  const items = [
    {
      icon: '👤', title: '담당자 (다중 배정)', color: C.accent,
      items: ['담당자 셀 클릭 → 드롭다운으로 작업자 선택', '한 작업에 여러 명 배정 가능', '각 담당자별 일일 투입 시간(h/일) 지정', '기본값 4.0h/일'],
    },
    {
      icon: '🟢', title: '상태 (Status)', color: C.green,
      items: ['미시작 · 진행중 · 완료 · 보류', '상태 pill 클릭 → 드롭다운 선택', '완료로 변경 시 진행률 100% 자동 동기화', '진행률 100% → 상태 완료 자동 동기화'],
    },
    {
      icon: '📊', title: '진행률 (0~100%)', color: C.purple,
      items: ['진행률 셀 클릭 → 숫자 입력', '막대그래프로 시각화', '상위 작업 진행률은 하위 평균 (자동)', '완료 = 100%, 진행중 = 0 < p < 100'],
    },
    {
      icon: '🏷️', title: '태그 (자유 텍스트)', color: C.cyan,
      items: ['고객/거래처/요청자 등 라벨링', '태그 셀 클릭 → 추가/삭제', '첫 태그만 표시, 나머지는 +N 으로', '마우스 오버 시 전체 태그 툴팁'],
    },
  ];

  items.forEach((it, i) => {
    const y = 1.95 + i * 1.8;
    s.addShape(pres.shapes.RECTANGLE, {
      x: 0.5, y, w: W - 1, h: 1.65, fill: { color: C.white }, line: { color: C.border, width: 0.75 },
    });
    s.addShape(pres.shapes.OVAL, {
      x: 0.7, y: y + 0.2, w: 0.7, h: 0.7, fill: { color: it.color }, line: { type: 'none' },
    });
    s.addText(it.icon, {
      x: 0.7, y: y + 0.2, w: 0.7, h: 0.7, fontSize: 18,
      fontFace: 'Segoe UI Emoji', align: 'center', valign: 'middle', margin: 0,
    });
    s.addText(it.title, {
      x: 1.55, y: y + 0.18, w: W - 2.1, h: 0.32, fontSize: 13, bold: true, color: C.text,
      fontFace: 'Malgun Gothic', margin: 0,
    });
    s.addText(it.items.map((t, idx) => ({
      text: t, options: { bullet: true, breakLine: idx < it.items.length - 1, fontSize: 9.5 },
    })), {
      x: 1.55, y: y + 0.55, w: W - 2.1, h: 1.0, color: C.text,
      fontFace: 'Malgun Gothic', paraSpaceAfter: 1,
    });
  });
}

// ═══════════════════════════════════════════════════════════════════════════
// S11. 마일스톤
// ═══════════════════════════════════════════════════════════════════════════
{
  const s = pres.addSlide();
  s.background = { color: C.light };
  addHeaderBar(s, 11, '09. 마일스톤');
  addTitle(s, '마일스톤 (Milestone)', '프로젝트 주요 지점 표시');

  // 개념
  s.addShape(pres.shapes.RECTANGLE, {
    x: 0.5, y: 1.9, w: W - 1, h: 1.5, fill: { color: C.white }, line: { color: C.border, width: 0.75 },
  });
  // 다이아몬드 데모
  s.addShape(pres.shapes.RECTANGLE, {
    x: 0.9, y: 2.35, w: 0.5, h: 0.5, fill: { color: C.red }, line: { type: 'none' }, rotate: 45,
  });
  s.addText('마일스톤이란?', {
    x: 2.0, y: 2.05, w: W - 2.5, h: 0.35, fontSize: 14, bold: true, color: C.navy,
    fontFace: 'Malgun Gothic', margin: 0,
  });
  s.addText([
    { text: '특정 일자에 발생하는 ', options: { color: C.text } },
    { text: '이정표 이벤트', options: { bold: true, color: C.text } },
    { text: ' (예: 킥오프, 중간점검, 1차 릴리즈).\n기간이 아닌 ', options: { color: C.text } },
    { text: '하루짜리', options: { bold: true, color: C.text } },
    { text: ' 작업으로, ', options: { color: C.text } },
    { text: '시작일 = 종료일', options: { bold: true, color: C.red } },
    { text: '을 항상 유지합니다.', options: { color: C.text } },
  ], {
    x: 2.0, y: 2.45, w: W - 2.5, h: 0.9, fontSize: 11, fontFace: 'Malgun Gothic',
  });

  // 생성 방법
  s.addShape(pres.shapes.RECTANGLE, {
    x: 0.5, y: 3.6, w: W - 1, h: 2.2, fill: { color: C.white }, line: { color: C.border, width: 0.75 },
  });
  s.addText('생성 방법', {
    x: 0.7, y: 3.7, w: W - 1.4, h: 0.3, fontSize: 12, bold: true, color: C.navy,
    fontFace: 'Malgun Gothic', margin: 0,
  });
  s.addText([
    { text: '작업 모달에서 "마일스톤으로 표시" 체크박스', options: { bullet: { type: 'number' }, breakLine: true } },
    { text: '시작일·종료일이 같은 값으로 고정', options: { bullet: { type: 'number' }, breakLine: true } },
    { text: '상태·진행률 필드는 비활성화 (입력 불가)', options: { bullet: { type: 'number' }, breakLine: true } },
    { text: '작업 차트에서는 ', options: { bullet: { type: 'number' } } },
    { text: '◆', options: { color: C.red, bold: true } },
    { text: ' 아이콘 + 이름 표시', options: {} },
  ], {
    x: 0.8, y: 4.05, w: W - 1.4, h: 1.7, fontSize: 11, color: C.text,
    fontFace: 'Malgun Gothic', paraSpaceAfter: 4,
  });

  // 동작 규칙
  s.addShape(pres.shapes.RECTANGLE, {
    x: 0.5, y: 6.0, w: W - 1, h: 3.3, fill: { color: C.white }, line: { color: C.border, width: 0.75 },
  });
  s.addText('동작 규칙', {
    x: 0.7, y: 6.1, w: W - 1.4, h: 0.3, fontSize: 12, bold: true, color: C.navy,
    fontFace: 'Malgun Gothic', margin: 0,
  });
  const rules = [
    ['✓', '시작일 변경 → 종료일 자동 동일', C.green],
    ['✓', '종료일 변경 → 시작일 자동 동일', C.green],
    ['✓', '간트 바를 드래그하여 이동 가능 (기간 변경 없음)', C.green],
    ['✗', '리사이즈(기간 변경) 불가', C.red],
    ['✗', '진행률/상태는 가지지 않음', C.red],
    ['✗', '상단 요약 / 분석 / 리포트 통계에서 제외됨', C.red],
  ];
  rules.forEach((r, i) => {
    s.addShape(pres.shapes.OVAL, {
      x: 0.8, y: 6.5 + i * 0.43, w: 0.3, h: 0.3, fill: { color: r[2] }, line: { type: 'none' },
    });
    s.addText(r[0], {
      x: 0.8, y: 6.5 + i * 0.43, w: 0.3, h: 0.3, fontSize: 11, bold: true, color: C.white,
      align: 'center', valign: 'middle', margin: 0,
    });
    s.addText(r[1], {
      x: 1.2, y: 6.5 + i * 0.43, w: W - 1.7, h: 0.3, fontSize: 11, color: C.text,
      valign: 'middle', fontFace: 'Malgun Gothic', margin: 0,
    });
  });
}

// ═══════════════════════════════════════════════════════════════════════════
// S12. 간트 차트 사용법
// ═══════════════════════════════════════════════════════════════════════════
{
  const s = pres.addSlide();
  s.background = { color: C.light };
  addHeaderBar(s, 12, '10. 간트');
  addTitle(s, '간트 차트 사용법', '드래그 이동 · 리사이즈 · 줌 · 의존성');

  // 줌 & 보기
  const groups = [
    {
      title: '보기 옵션',
      items: [
        ['줌 레벨', '일별 / 주별 / 월별 / 분기별'],
        ['오늘 버튼', '오늘 기준 -14일 위치로 자동 스크롤'],
        ['화살표', '선행작업 의존성 화살표 표시/숨김'],
        ['간트 표시/숨기기', '우측 간트 패널 토글'],
      ],
      color: C.accent,
    },
    {
      title: '바 조작 (드래그)',
      items: [
        ['이동 (grab)', '바 가운데 잡고 드래그 → 기간 유지, 상·하위 동기'],
        ['왼쪽 리사이즈', '바 왼쪽 끝 핸들 → 시작일 변경 (하위 leaf만)'],
        ['오른쪽 리사이즈', '바 오른쪽 끝 핸들 → 종료일 변경'],
        ['마일스톤 ◆', '이동만 가능 (기간 변경 없음)'],
      ],
      color: C.orange,
    },
  ];

  let gy = 1.95;
  groups.forEach((g, gi) => {
    s.addShape(pres.shapes.RECTANGLE, {
      x: 0.5, y: gy, w: W - 1, h: 2.9, fill: { color: C.white }, line: { color: C.border, width: 0.75 },
    });
    s.addShape(pres.shapes.RECTANGLE, {
      x: 0.5, y: gy, w: 0.1, h: 2.9, fill: { color: g.color }, line: { type: 'none' },
    });
    s.addText(g.title, {
      x: 0.75, y: gy + 0.1, w: W - 1.4, h: 0.35, fontSize: 13, bold: true, color: C.text,
      fontFace: 'Malgun Gothic', margin: 0,
    });
    g.items.forEach((it, i) => {
      const iy = gy + 0.55 + i * 0.52;
      s.addText(it[0], {
        x: 0.8, y: iy, w: 2.0, h: 0.3, fontSize: 10.5, bold: true, color: C.navy,
        fontFace: 'Malgun Gothic', margin: 0,
      });
      s.addText(it[1], {
        x: 2.85, y: iy, w: W - 3.3, h: 0.5, fontSize: 10, color: C.muted,
        fontFace: 'Malgun Gothic', margin: 0, valign: 'top',
      });
    });
    gy += 3.05;
  });

  // 색상 범례
  s.addShape(pres.shapes.RECTANGLE, {
    x: 0.5, y: 8.2, w: W - 1, h: 1.15, fill: { color: C.white }, line: { color: C.border, width: 0.75 },
  });
  s.addText('막대 색상 의미', {
    x: 0.7, y: 8.28, w: W - 1.4, h: 0.3, fontSize: 11, bold: true, color: C.navy,
    fontFace: 'Malgun Gothic', margin: 0,
  });
  const legend = [
    { c: C.accent, name: '진행중 / 일반' },
    { c: C.green, name: '완료' },
    { c: C.red, name: '지연' },
    { c: '93C5FD', name: '상위(부모)' },
  ];
  legend.forEach((l, i) => {
    const col = i % 2, row = Math.floor(i / 2);
    const x = 0.7 + col * 3.2, y = 8.65 + row * 0.28;
    s.addShape(pres.shapes.RECTANGLE, {
      x, y, w: 0.4, h: 0.18, fill: { color: l.c }, line: { type: 'none' },
    });
    s.addText(l.name, {
      x: x + 0.5, y: y - 0.02, w: 2.3, h: 0.25, fontSize: 9.5, color: C.text,
      fontFace: 'Malgun Gothic', margin: 0,
    });
  });
  // 마일스톤
  s.addShape(pres.shapes.RECTANGLE, {
    x: 3.9, y: 8.65 + 0.28, w: 0.18, h: 0.18, fill: { color: C.red }, line: { type: 'none' }, rotate: 45,
  });
  s.addText('마일스톤', {
    x: 4.2, y: 8.63 + 0.28, w: 2.0, h: 0.25, fontSize: 9.5, color: C.text,
    fontFace: 'Malgun Gothic', margin: 0,
  });
}

// ═══════════════════════════════════════════════════════════════════════════
// S13. 분석 페이지
// ═══════════════════════════════════════════════════════════════════════════
{
  const s = pres.addSlide();
  s.background = { color: C.light };
  addHeaderBar(s, 13, '11. 분석');
  addTitle(s, '분석 페이지', '프로젝트 KPI · 상태·우선순위 분포 · 부하');

  // KPI 7개 요약
  s.addText('핵심 KPI 7종 (상단 고정)', {
    x: 0.5, y: 1.95, w: W - 1, h: 0.3, fontSize: 12, bold: true, color: C.navy,
    fontFace: 'Malgun Gothic', margin: 0,
  });
  const kpi = [
    '전체 작업 (프로젝트·세부업무)',
    '전체 진행률 (기간 가중 평균)',
    '일정 대비 SPI (%)',
    '지연 작업',
    '이번 주 마감 (7일)',
    '이번 달 마감 (30일)',
    '피크 동시 작업',
  ];
  kpi.forEach((k, i) => {
    const col = i % 2, row = Math.floor(i / 2);
    const x = 0.5 + col * 3.3, y = 2.3 + row * 0.55;
    s.addShape(pres.shapes.RECTANGLE, {
      x, y, w: 3.1, h: 0.45, fill: { color: C.white }, line: { color: C.border, width: 0.5 },
    });
    s.addText(String(i + 1), {
      x: x + 0.1, y: y + 0.05, w: 0.35, h: 0.35, fontSize: 10, bold: true, color: C.navy,
      align: 'center', valign: 'middle', margin: 0, fontFace: 'Segoe UI',
    });
    s.addText(k, {
      x: x + 0.5, y: y + 0.05, w: 2.6, h: 0.35, fontSize: 10, color: C.text,
      valign: 'middle', fontFace: 'Malgun Gothic', margin: 0,
    });
  });

  // 차트 섹션
  s.addShape(pres.shapes.RECTANGLE, {
    x: 0.5, y: 4.8, w: W - 1, h: 4.3, fill: { color: C.white }, line: { color: C.border, width: 0.75 },
  });
  s.addText('하단 섹션 (스크롤)', {
    x: 0.7, y: 4.9, w: W - 1.4, h: 0.3, fontSize: 12, bold: true, color: C.navy,
    fontFace: 'Malgun Gothic', margin: 0,
  });
  const sections = [
    ['📊', '작업 상태 분포', '완료/진행중/보류/미시작 비율 막대'],
    ['⚡', '우선순위 분포', '높음/보통/낮음 비율 막대'],
    ['⚠️', '마감 임박 위험 작업 (7일)', '진행률 낮은 순 Top 8'],
    ['📈', '피크 부하 구간 (Top 5)', '일자별 동시 작업 최대일'],
    ['📋', '최상위 작업별 진행 현황', '각 프로젝트의 하위/완료/지연/진행률'],
  ];
  sections.forEach((sec, i) => {
    const y = 5.3 + i * 0.75;
    s.addShape(pres.shapes.OVAL, {
      x: 0.75, y: y + 0.12, w: 0.45, h: 0.45, fill: { color: 'E0E7FF' }, line: { type: 'none' },
    });
    s.addText(sec[0], {
      x: 0.75, y: y + 0.12, w: 0.45, h: 0.45, fontSize: 14,
      align: 'center', valign: 'middle', fontFace: 'Segoe UI Emoji', margin: 0,
    });
    s.addText(sec[1], {
      x: 1.35, y: y + 0.1, w: W - 2, h: 0.3, fontSize: 11, bold: true, color: C.text,
      fontFace: 'Malgun Gothic', margin: 0,
    });
    s.addText(sec[2], {
      x: 1.35, y: y + 0.38, w: W - 2, h: 0.3, fontSize: 9.5, color: C.muted,
      fontFace: 'Malgun Gothic', margin: 0,
    });
  });

  s.addText([
    { text: '💡 ', options: { color: C.orange } },
    { text: '각 항목 옆 ', options: {} },
    { text: '(?) 아이콘', options: { bold: true, color: C.navy } },
    { text: ' 클릭 → 산출 방식 팝업 확인', options: {} },
  ], {
    x: 0.5, y: 9.25, w: W - 1, h: 0.4, fontSize: 10.5, color: C.text, fontFace: 'Malgun Gothic',
  });
}

// ═══════════════════════════════════════════════════════════════════════════
// S14. 리포트 페이지
// ═══════════════════════════════════════════════════════════════════════════
{
  const s = pres.addSlide();
  s.background = { color: C.light };
  addHeaderBar(s, 14, '12. 리포트');
  addTitle(s, '리포트 페이지', '주/월/분기/년별 집계 · 초과근무');

  // 분석 단위 선택
  s.addShape(pres.shapes.RECTANGLE, {
    x: 0.5, y: 1.9, w: W - 1, h: 0.9, fill: { color: C.white }, line: { color: C.border, width: 0.75 },
  });
  s.addText('분석 단위 선택', {
    x: 0.7, y: 2.0, w: W - 1.4, h: 0.3, fontSize: 11, bold: true, color: C.navy,
    fontFace: 'Malgun Gothic', margin: 0,
  });
  ['주별', '월별', '분기별', '년별'].forEach((p, i) => {
    s.addShape(pres.shapes.RECTANGLE, {
      x: 0.7 + i * 1.6, y: 2.35, w: 1.4, h: 0.35,
      fill: { color: i === 1 ? C.navy : C.white }, line: { color: C.border, width: 0.75 },
    });
    s.addText(p, {
      x: 0.7 + i * 1.6, y: 2.35, w: 1.4, h: 0.35, fontSize: 10, bold: true,
      color: i === 1 ? C.white : C.text,
      align: 'center', valign: 'middle', fontFace: 'Malgun Gothic', margin: 0,
    });
  });

  const cards = [
    { title: '기간별 작업 현황', desc: '기간별 시작/완료/진행중 건수를 막대그래프로 표시. 세부업무(leaf) 기준.', color: C.accent },
    { title: '기간별 투입 공수', desc: 'Σ(일 공수 × 기간 일수). 초과근무는 주 50h/인 × 주 수 × 인원 임계값 기준. 빨간색이 초과분.', color: C.orange },
    { title: '기간별 상세 분석', desc: '표 형태: 시작/완료/진행/투입인원/총 공수/초과/평균 진행률.', color: C.purple },
    { title: '작업자별 업무 수행 내역', desc: '각 작업자별 담당 작업 수, 공수, 초과근무(개인별 주 50h 기준), 평균 진행률.', color: C.green },
  ];
  cards.forEach((c, i) => {
    const y = 3.0 + i * 1.55;
    s.addShape(pres.shapes.RECTANGLE, {
      x: 0.5, y, w: W - 1, h: 1.4, fill: { color: C.white }, line: { color: C.border, width: 0.75 },
    });
    s.addShape(pres.shapes.RECTANGLE, {
      x: 0.5, y, w: 0.1, h: 1.4, fill: { color: c.color }, line: { type: 'none' },
    });
    s.addText(`${i + 1}. ${c.title}`, {
      x: 0.75, y: y + 0.15, w: W - 1.4, h: 0.4, fontSize: 13, bold: true, color: C.text,
      fontFace: 'Malgun Gothic', margin: 0,
    });
    s.addText(c.desc, {
      x: 0.75, y: y + 0.55, w: W - 1.4, h: 0.8, fontSize: 10.5, color: C.muted,
      fontFace: 'Malgun Gothic', margin: 0, valign: 'top',
    });
  });

  s.addText([
    { text: '⚠️  초과근무', options: { bold: true, color: C.red } },
    { text: ' 기준은 리포트 카드마다 다릅니다:\n  · 기간별 공수: ', options: {} },
    { text: '팀 전체 평균', options: { bold: true } },
    { text: ' (주 50h × 주 수 × 인원)\n  · 작업자별: ', options: {} },
    { text: '개인 주 50h 초과분', options: { bold: true } },
    { text: ' (더 엄격, 실제 노무 규제와 유사)', options: {} },
  ], {
    x: 0.5, y: 9.2, w: W - 1, h: 0.65, fontSize: 9.5, color: C.text, fontFace: 'Malgun Gothic',
    paraSpaceAfter: 1,
  });
}

// ═══════════════════════════════════════════════════════════════════════════
// S15. 작업자 관리
// ═══════════════════════════════════════════════════════════════════════════
{
  const s = pres.addSlide();
  s.background = { color: C.light };
  addHeaderBar(s, 15, '13. 작업자');
  addTitle(s, '작업자 관리', '조직·역할·권한 + 부하 시각화');

  // 좌/우 분할
  s.addShape(pres.shapes.RECTANGLE, {
    x: 0.5, y: 1.9, w: W - 1, h: 3.0, fill: { color: C.white }, line: { color: C.border, width: 0.75 },
  });
  s.addText('조직 & 작업자 목록 (좌측)', {
    x: 0.7, y: 2.0, w: W - 1.4, h: 0.3, fontSize: 12, bold: true, color: C.navy,
    fontFace: 'Malgun Gothic', margin: 0,
  });
  s.addText([
    { text: '조직 트리 (상위→하위)', options: { bullet: true, breakLine: true } },
    { text: '선택 조직의 소속 작업자 목록', options: { bullet: true, breakLine: true } },
    { text: '이름·직급·역할·조직 경로 표시', options: { bullet: true, breakLine: true } },
    { text: '관리자만 CRUD (추가/편집/삭제) 가능', options: { bullet: true } },
  ], {
    x: 0.9, y: 2.4, w: W - 1.6, h: 2.4, fontSize: 11, color: C.text,
    fontFace: 'Malgun Gothic', paraSpaceAfter: 2,
  });

  s.addShape(pres.shapes.RECTANGLE, {
    x: 0.5, y: 5.1, w: W - 1, h: 3.0, fill: { color: C.white }, line: { color: C.border, width: 0.75 },
  });
  s.addText('선택 작업자 상세 (우측)', {
    x: 0.7, y: 5.2, w: W - 1.4, h: 0.3, fontSize: 12, bold: true, color: C.navy,
    fontFace: 'Malgun Gothic', margin: 0,
  });
  s.addText([
    { text: '프로필 · 로그인 ID · 권한', options: { bullet: true, breakLine: true } },
    { text: '할당된 작업 목록 (팀장은 팀원 작업까지)', options: { bullet: true, breakLine: true } },
    { text: '일별 부하 막대그래프 (주당)', options: { bullet: true, breakLine: true } },
    { text: '총 공수 / 진행중 / 완료 / 지연 통계', options: { bullet: true } },
  ], {
    x: 0.9, y: 5.6, w: W - 1.6, h: 2.4, fontSize: 11, color: C.text,
    fontFace: 'Malgun Gothic', paraSpaceAfter: 2,
  });

  // 권한 매트릭스
  s.addShape(pres.shapes.RECTANGLE, {
    x: 0.5, y: 8.3, w: W - 1, h: 1.2, fill: { color: C.white }, line: { color: C.border, width: 0.75 },
  });
  s.addText('권한 범위', {
    x: 0.7, y: 8.38, w: W - 1.4, h: 0.3, fontSize: 11, bold: true, color: C.navy,
    fontFace: 'Malgun Gothic', margin: 0,
  });
  const perm = [
    ['멤버', '본인 관련 작업만', C.muted],
    ['팀장', '같은 팀 + 본인', C.accent],
    ['그룹장', '본인 + 하위 조직 전체', C.orange],
    ['관리자', '전체', C.red],
  ];
  perm.forEach((p, i) => {
    const col = i % 2, row = Math.floor(i / 2);
    const x = 0.75 + col * 3.3, y = 8.72 + row * 0.33;
    s.addShape(pres.shapes.OVAL, {
      x, y, w: 0.15, h: 0.15, fill: { color: p[2] }, line: { type: 'none' },
    });
    s.addText(`${p[0]}: ${p[1]}`, {
      x: x + 0.25, y: y - 0.05, w: 3.0, h: 0.3, fontSize: 10, color: C.text,
      fontFace: 'Malgun Gothic', margin: 0,
    });
  });
}

// ═══════════════════════════════════════════════════════════════════════════
// S16. 변경 이력 · 게시판
// ═══════════════════════════════════════════════════════════════════════════
{
  const s = pres.addSlide();
  s.background = { color: C.light };
  addHeaderBar(s, 16, '14. 이력 & 게시판');
  addTitle(s, '변경 이력 · 게시판', '추적 · 커뮤니케이션');

  // 변경이력
  s.addShape(pres.shapes.RECTANGLE, {
    x: 0.5, y: 1.9, w: W - 1, h: 3.5, fill: { color: C.white }, line: { color: C.border, width: 0.75 },
  });
  s.addShape(pres.shapes.RECTANGLE, {
    x: 0.5, y: 1.9, w: 0.1, h: 3.5, fill: { color: C.navy }, line: { type: 'none' },
  });
  s.addText('📜 변경 이력', {
    x: 0.75, y: 2.0, w: W - 1.4, h: 0.35, fontSize: 14, bold: true, color: C.text,
    fontFace: 'Malgun Gothic', margin: 0,
  });
  s.addText([
    { text: '누가 · 언제 · 어떤 필드를 · 어떻게 바꿨는가 모두 기록', options: { bullet: true, breakLine: true } },
    { text: '기간 / 작업자 / 작업명 필터 제공', options: { bullet: true, breakLine: true } },
    { text: '페이지네이션 (작업 많아도 빠르게 탐색)', options: { bullet: true, breakLine: true } },
    { text: 'create / update / delete 유형별 색상 구분', options: { bullet: true, breakLine: true } },
    { text: '이전 값 → 변경 값 한눈에 비교', options: { bullet: true, breakLine: true } },
    { text: '작업 삭제 후에도 이력은 보존', options: { bullet: true } },
  ], {
    x: 0.85, y: 2.45, w: W - 1.6, h: 2.9, fontSize: 10.5, color: C.text,
    fontFace: 'Malgun Gothic', paraSpaceAfter: 2,
  });

  // 게시판
  s.addShape(pres.shapes.RECTANGLE, {
    x: 0.5, y: 5.6, w: W - 1, h: 3.8, fill: { color: C.white }, line: { color: C.border, width: 0.75 },
  });
  s.addShape(pres.shapes.RECTANGLE, {
    x: 0.5, y: 5.6, w: 0.1, h: 3.8, fill: { color: C.cyan }, line: { type: 'none' },
  });
  s.addText('💬 게시판 (개선요청 / Q&A)', {
    x: 0.75, y: 5.7, w: W - 1.4, h: 0.35, fontSize: 14, bold: true, color: C.text,
    fontFace: 'Malgun Gothic', margin: 0,
  });
  s.addText([
    { text: '분류: 개선요청 / Q&A', options: { bullet: true, breakLine: true } },
    { text: '상태: open / resolved / closed', options: { bullet: true, breakLine: true } },
    { text: '이미지 드래그&드롭 · 붙여넣기 · 클릭 업로드', options: { bullet: true, breakLine: true } },
    { text: '댓글: 게시글 작성자 + 관리자만 작성 가능', options: { bullet: true, breakLine: true } },
    { text: '본인 글만 수정/삭제 (관리자는 예외)', options: { bullet: true, breakLine: true } },
    { text: '본인 글에는 "내 글" 뱃지 표시', options: { bullet: true, breakLine: true } },
    { text: '익명 투고 불가 — 로그인한 계정으로 작성', options: { bullet: true } },
  ], {
    x: 0.85, y: 6.2, w: W - 1.6, h: 3.1, fontSize: 10.5, color: C.text,
    fontFace: 'Malgun Gothic', paraSpaceAfter: 2,
  });
}

// ═══════════════════════════════════════════════════════════════════════════
// S17. 팁 & FAQ
// ═══════════════════════════════════════════════════════════════════════════
{
  const s = pres.addSlide();
  s.background = { color: C.light };
  addHeaderBar(s, 17, '15. 팁 & FAQ');
  addTitle(s, '도움말 · 팁 · FAQ', '알아두면 더 편리한 기능');

  // 도움말 설명
  s.addShape(pres.shapes.RECTANGLE, {
    x: 0.5, y: 1.9, w: W - 1, h: 1.3, fill: { color: C.white }, line: { color: C.border, width: 0.75 },
  });
  s.addShape(pres.shapes.OVAL, {
    x: 0.7, y: 2.15, w: 0.8, h: 0.8, fill: { color: '3B82F6' }, line: { type: 'none' },
  });
  s.addText('?', {
    x: 0.7, y: 2.15, w: 0.8, h: 0.8, fontSize: 30, bold: true, color: C.white,
    align: 'center', valign: 'middle', margin: 0, fontFace: 'Segoe UI',
  });
  s.addText('분석·리포트의 (?) 아이콘', {
    x: 1.7, y: 2.0, w: W - 2.2, h: 0.35, fontSize: 13, bold: true, color: C.navy,
    fontFace: 'Malgun Gothic', margin: 0,
  });
  s.addText('각 항목의 산출 로직(SQL·공식)을 팝업으로 보여줍니다. 데이터 해석이 헷갈릴 때 참고하세요.', {
    x: 1.7, y: 2.4, w: W - 2.2, h: 0.8, fontSize: 11, color: C.muted,
    fontFace: 'Malgun Gothic', margin: 0, valign: 'top',
  });

  // FAQ 카드
  const faq = [
    ['Q', '마일스톤이 통계에 안 보여요', 'A', '정상입니다. 마일스톤은 통계/분석/리포트에서 자동 제외됩니다 (기간 없는 이벤트이기 때문).'],
    ['Q', '상위 작업의 진행률은 어떻게 계산되나요?', 'A', '하위 리프(leaf)들의 진행률 평균입니다. 직접 편집 불가 — 하위가 바뀌면 자동 업데이트됩니다.'],
    ['Q', '상위 작업 종료일을 줄일 수가 없어요', 'A', '하위 작업 중 가장 늦은 종료일보다 이전으로는 설정할 수 없습니다. 하위 일정을 먼저 조정하세요.'],
    ['Q', '대시보드가 바로 안 바뀝니다', 'A', '자동 폴링은 1분 주기입니다. 즉시 보려면 화면 우측 상단 새로고침 또는 해당 페이지 새로고침 버튼을 누르세요.'],
    ['Q', '로그아웃 되면 작업 중이던 내용은?', 'A', '작업 차트는 인라인 편집 즉시 저장됩니다. 단, 작업 모달(수정 창)은 "저장" 버튼을 눌러야 반영됩니다.'],
  ];
  faq.forEach((f, i) => {
    const y = 3.4 + i * 1.15;
    s.addShape(pres.shapes.RECTANGLE, {
      x: 0.5, y, w: W - 1, h: 1.05, fill: { color: C.white }, line: { color: C.border, width: 0.75 },
    });
    // Q
    s.addShape(pres.shapes.OVAL, {
      x: 0.65, y: y + 0.12, w: 0.35, h: 0.35, fill: { color: C.accent }, line: { type: 'none' },
    });
    s.addText('Q', {
      x: 0.65, y: y + 0.12, w: 0.35, h: 0.35, fontSize: 11, bold: true, color: C.white,
      align: 'center', valign: 'middle', margin: 0, fontFace: 'Segoe UI',
    });
    s.addText(f[1], {
      x: 1.1, y: y + 0.12, w: W - 1.6, h: 0.35, fontSize: 11, bold: true, color: C.text,
      fontFace: 'Malgun Gothic', margin: 0,
    });
    // A
    s.addText(f[3], {
      x: 1.1, y: y + 0.5, w: W - 1.6, h: 0.55, fontSize: 9.5, color: C.muted,
      fontFace: 'Malgun Gothic', margin: 0, valign: 'top',
    });
  });
}

// ═══════════════════════════════════════════════════════════════════════════
// S18. 마지막 슬라이드
// ═══════════════════════════════════════════════════════════════════════════
{
  const s = pres.addSlide();
  s.background = { color: C.navy };
  s.addShape(pres.shapes.RECTANGLE, {
    x: 0, y: 0, w: W, h: 0.05, fill: { color: C.accent }, line: { type: 'none' },
  });
  s.addText('Thank You', {
    x: 0.5, y: 3.5, w: W - 1, h: 1, fontSize: 56, bold: true, color: C.white,
    fontFace: 'Segoe UI', align: 'center', charSpacing: -1,
  });
  s.addShape(pres.shapes.RECTANGLE, {
    x: (W - 1.5) / 2, y: 4.7, w: 1.5, h: 0.06, fill: { color: C.accent }, line: { type: 'none' },
  });
  s.addText('문의 · 제안은 "개선요청/Q&A 게시판"을 이용해 주세요', {
    x: 0.5, y: 4.9, w: W - 1, h: 0.4, fontSize: 12, color: 'CADCFC',
    fontFace: 'Malgun Gothic', align: 'center',
  });
  s.addText([
    { text: 'PMTool  ', options: { bold: true, color: C.white, fontSize: 14 } },
    { text: 'v0.9.1_16', options: { color: 'CADCFC', fontSize: 14 } },
  ], {
    x: 0.5, y: 8.5, w: W - 1, h: 0.4, fontFace: 'Malgun Gothic', align: 'center',
  });
  s.addText('로컬 개발 환경 · http://localhost:8765', {
    x: 0.5, y: 8.9, w: W - 1, h: 0.4, fontSize: 11, color: '8BA4D4',
    fontFace: 'Consolas', align: 'center',
  });
  s.addText('문서 작성일 2026-04-18', {
    x: 0.5, y: 9.3, w: W - 1, h: 0.3, fontSize: 10, color: '8BA4D4',
    fontFace: 'Malgun Gothic', align: 'center',
  });
}

// 저장
pres.writeFile({ fileName: 'PMTool_사용자매뉴얼.pptx' })
  .then(f => console.log('✓ Created:', f))
  .catch(e => { console.error('✗ Error:', e); process.exit(1); });
