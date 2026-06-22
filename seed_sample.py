#!/usr/bin/env python3
"""Seed 3-level sample project with worker assignments on remote PMTool."""
import json, sys, urllib.request

sys.stdout.reconfigure(encoding='utf-8')
API = 'http://localhost:8765/api'

def post(path, data):
    body = json.dumps(data, ensure_ascii=False).encode('utf-8')
    req = urllib.request.Request(f'{API}{path}', data=body, method='POST',
                                 headers={'Content-Type': 'application/json'})
    with urllib.request.urlopen(req, timeout=10) as r:
        return json.loads(r.read())

def get(path):
    with urllib.request.urlopen(f'{API}{path}', timeout=10) as r:
        return json.loads(r.read())

# Get workers
workers = get('/workers')
print(f'Workers: {len(workers)}')
# Pick workers for assignment (use first few team members)
w_map = {w['name']: w['id'] for w in workers}
for n, wid in list(w_map.items())[:8]:
    print(f'  {n} (id={wid})')

def assign(task_id, worker_names, hours=8):
    assignments = []
    for name in worker_names:
        wid = w_map.get(name)
        if wid:
            assignments.append({'workerId': wid, 'hours': hours})
    if assignments:
        post(f'/tasks/{task_id}/assignments', {'assignments': assignments})

def create(name, parent_id=None, **kw):
    d = {'name': name, 'status': kw.get('status', 'not-started'),
         'priority': kw.get('priority', 'medium'),
         'start': kw.get('start', ''), 'end': kw.get('end', ''),
         'progress': kw.get('progress', 0)}
    if parent_id:
        d['parentId'] = parent_id
    res = post('/tasks', d)
    tid = res['id']
    print(f'  {"  "*kw.get("level",0)}[{tid}] {name}')
    return tid

print('\n=== Creating 3-level sample project ===\n')

# Level 1
L1 = create('AMS 플랫폼 고도화', status='in-progress', priority='high',
            start='2026-04-14', end='2026-08-29', progress=0, level=0)

# Level 2-1: 요구분석 (완료)
L2_1 = create('1. 요구분석', L1, status='completed', priority='high',
              start='2026-04-14', end='2026-05-09', progress=100, level=1)

# Level 3 under 요구분석
t = create('현행 시스템 분석', L2_1, status='completed', priority='high',
           start='2026-04-14', end='2026-04-22', progress=100, level=2)
assign(t, ['최형준', '고영호'], 8)

t = create('사용자 요구사항 수집', L2_1, status='completed', priority='high',
           start='2026-04-21', end='2026-04-29', progress=100, level=2)
assign(t, ['소민수', '최형준', '조영식'], 6)

t = create('요구사항 정의서 작성', L2_1, status='completed', priority='medium',
           start='2026-04-28', end='2026-05-09', progress=100, level=2)
assign(t, ['최형준'], 8)

# Level 2-2: 설계 (진행중)
L2_2 = create('2. 설계', L1, status='in-progress', priority='high',
              start='2026-05-12', end='2026-06-13', progress=25, level=1)

t = create('시스템 아키텍처 설계', L2_2, status='in-progress', priority='high',
           start='2026-05-12', end='2026-05-23', progress=60, level=2)
assign(t, ['소민수', '고영호'], 8)

t = create('DB 스키마 설계', L2_2, status='in-progress', priority='high',
           start='2026-05-19', end='2026-05-30', progress=40, level=2)
assign(t, ['김태현', '전재덕'], 8)

t = create('API 인터페이스 설계', L2_2, status='not-started', priority='medium',
           start='2026-05-26', end='2026-06-06', progress=0, level=2)
assign(t, ['이상호', '조영식'], 8)

t = create('UI/UX 화면 설계', L2_2, status='not-started', priority='medium',
           start='2026-06-02', end='2026-06-13', progress=0, level=2)
assign(t, ['박진호', '전영진'], 6)

# Level 2-3: 개발
L2_3 = create('3. 개발', L1, status='not-started', priority='high',
              start='2026-06-16', end='2026-08-07', progress=0, level=1)

t = create('백엔드 API 개발', L2_3, status='not-started', priority='high',
           start='2026-06-16', end='2026-07-11', progress=0, level=2)
assign(t, ['고영호', '김태현', '이상호'], 8)

t = create('프론트엔드 UI 개발', L2_3, status='not-started', priority='high',
           start='2026-06-23', end='2026-07-18', progress=0, level=2)
assign(t, ['박진호', '전영진', '조영식'], 8)

t = create('데이터 마이그레이션', L2_3, status='not-started', priority='medium',
           start='2026-07-14', end='2026-07-25', progress=0, level=2)
assign(t, ['전재덕', '김태현'], 6)

t = create('연동 테스트', L2_3, status='not-started', priority='medium',
           start='2026-07-21', end='2026-08-07', progress=0, level=2)
assign(t, ['고영호', '이상호', '박진호'], 4)

# Level 2-4: 테스트/배포
L2_4 = create('4. 테스트 및 배포', L1, status='not-started', priority='medium',
              start='2026-08-10', end='2026-08-29', progress=0, level=1)

t = create('통합 테스트', L2_4, status='not-started', priority='high',
           start='2026-08-10', end='2026-08-19', progress=0, level=2)
assign(t, ['최형준', '고영호', '김태현', '이상호'], 8)

t = create('사용자 검수(UAT)', L2_4, status='not-started', priority='medium',
           start='2026-08-18', end='2026-08-25', progress=0, level=2)
assign(t, ['소민수', '최형준'], 4)

t = create('운영 서버 배포', L2_4, status='not-started', priority='high',
           start='2026-08-25', end='2026-08-29', progress=0, level=2)
assign(t, ['고영호', '박진호'], 8)

# Verify
print('\n=== Verification ===')
result = get('/tasks?limit=100')
print(f'Total tasks: {result["total"]}')
for task in result['items']:
    depth = 0
    pid = task.get('parentId')
    while pid:
        depth += 1
        parent = next((t for t in result['items'] if t['id'] == pid), None)
        pid = parent.get('parentId') if parent else None
    assignees = ', '.join(a.get('workerName', str(a['workerId'])) for a in (task.get('assignments') or []))
    print(f'  {"  "*depth}[L{depth+1}] {task["name"]}  ({task["status"]}, {task["progress"]}%)  {f"← {assignees}" if assignees else ""}')

print(f'\n✅ Done! http://localhost:8765/')
