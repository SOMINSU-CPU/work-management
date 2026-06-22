import json, datetime, os, sys
import openpyxl
from openpyxl.styles import Font, Alignment, PatternFill, Border, Side
from collections import Counter

sys.stdout.reconfigure(encoding='utf-8')

path = 'C:/Users/msso/.claude/projects/C--dev-pmtool/5fbd8432-71fe-4096-82c7-6fc4dedfb271.jsonl'
results = []
with open(path, 'r', encoding='utf-8') as f:
    for line in f:
        line = line.strip()
        if not line:
            continue
        try:
            obj = json.loads(line)
        except:
            continue
        if obj.get('type') != 'user':
            continue
        ts = obj.get('timestamp', '')
        msg = obj.get('message', {})
        if isinstance(msg, dict):
            content = msg.get('content', '')
        elif isinstance(msg, str):
            content = msg
        else:
            continue
        if isinstance(content, list):
            parts = []
            for c in content:
                if isinstance(c, dict) and c.get('type') == 'text':
                    parts.append(c.get('text', ''))
            content = chr(10).join(parts)
        t = content.strip()
        if not t:
            continue
        if t.startswith('/') or t.startswith('<local-command') or t.startswith('<task-notification') or t.startswith('<command-name>') or t.startswith('Stop hook feedback') or t.startswith('[Image:') or t.startswith('This session is being continued'):
            continue
        if ts:
            dt = datetime.datetime.fromisoformat(ts.replace('Z', '+00:00')).astimezone(datetime.timezone(datetime.timedelta(hours=9)))
            date_str = dt.strftime('%Y-%m-%d')
            time_str = dt.strftime('%H:%M')
        else:
            date_str = '?'
            time_str = '?'

        # Categorize
        cat = '기능개발'
        if '질문' in t[:5] or t.startswith('질문.'):
            cat = '질문'
        elif any(k in t for k in ['오류', '버그', '안나옴', '안됨', '안보이', '실패', '안나오']):
            cat = '버그수정'
        elif any(k in t for k in ['속도', '성능', '최적화']):
            cat = '성능최적화'
        elif any(k in t for k in ['색상', '색을', '색으로', '밝은', '계열로', '간격', '여백', '폭을', '줄여', '좁혀', '콤팩트', '가독성', '디자인', '배경']):
            cat = 'UI/UX개선'

        results.append((date_str, time_str, t, cat))

# Create workbook
wb = openpyxl.Workbook()
ws = wb.active
ws.title = '요청 이력'

# Styles
header_font = Font(name='맑은 고딕', bold=True, size=11, color='FFFFFF')
header_fill = PatternFill(start_color='2B579A', end_color='2B579A', fill_type='solid')
header_align = Alignment(horizontal='center', vertical='center', wrap_text=True)
cell_font = Font(name='맑은 고딕', size=10)
cell_align = Alignment(vertical='top', wrap_text=True)
center_align = Alignment(horizontal='center', vertical='top')
thin_border = Border(
    left=Side(style='thin', color='D0D0D0'),
    right=Side(style='thin', color='D0D0D0'),
    top=Side(style='thin', color='D0D0D0'),
    bottom=Side(style='thin', color='D0D0D0'),
)

# Title row
ws.merge_cells('A1:E1')
title_cell = ws['A1']
title_cell.value = 'PMTool 프로젝트 요청 이력 (2026-04-09 ~ 2026-04-14, 총 {}건)'.format(len(results))
title_cell.font = Font(name='맑은 고딕', bold=True, size=14, color='2B579A')
title_cell.alignment = Alignment(horizontal='center', vertical='center')
ws.row_dimensions[1].height = 35

# Headers
headers = ['#', '날짜', '시간', '분류', '요청 원문']
ws.row_dimensions[2].height = 25
for col, h in enumerate(headers, 1):
    cell = ws.cell(row=2, column=col, value=h)
    cell.font = header_font
    cell.fill = header_fill
    cell.alignment = header_align
    cell.border = thin_border

# Column widths
ws.column_dimensions['A'].width = 6
ws.column_dimensions['B'].width = 13
ws.column_dimensions['C'].width = 8
ws.column_dimensions['D'].width = 12
ws.column_dimensions['E'].width = 100

# Category colors
cat_fills = {
    '기능개발': PatternFill(start_color='E8F5E9', end_color='E8F5E9', fill_type='solid'),
    '버그수정': PatternFill(start_color='FFF3E0', end_color='FFF3E0', fill_type='solid'),
    'UI/UX개선': PatternFill(start_color='E3F2FD', end_color='E3F2FD', fill_type='solid'),
    '성능최적화': PatternFill(start_color='F3E5F5', end_color='F3E5F5', fill_type='solid'),
    '질문': PatternFill(start_color='FFF9C4', end_color='FFF9C4', fill_type='solid'),
}
cat_fonts = {
    '기능개발': Font(name='맑은 고딕', size=9, color='2E7D32'),
    '버그수정': Font(name='맑은 고딕', size=9, color='E65100'),
    'UI/UX개선': Font(name='맑은 고딕', size=9, color='1565C0'),
    '성능최적화': Font(name='맑은 고딕', size=9, color='7B1FA2'),
    '질문': Font(name='맑은 고딕', size=9, color='F57F17'),
}

# Date group alternating bg
date_fills = [
    PatternFill(start_color='FFFFFF', end_color='FFFFFF', fill_type='solid'),
    PatternFill(start_color='F8F9FA', end_color='F8F9FA', fill_type='solid'),
]

prev_date = ''
date_idx = 0
for i, (date_str, time_str, text, cat) in enumerate(results, 1):
    row = i + 2
    if date_str != prev_date:
        date_idx = 1 - date_idx
        prev_date = date_str
    bg = date_fills[date_idx]

    # Number
    c = ws.cell(row=row, column=1, value=i)
    c.font = cell_font
    c.alignment = center_align
    c.border = thin_border
    c.fill = bg

    # Date
    c = ws.cell(row=row, column=2, value=date_str)
    c.font = cell_font
    c.alignment = center_align
    c.border = thin_border
    c.fill = bg

    # Time
    c = ws.cell(row=row, column=3, value=time_str)
    c.font = cell_font
    c.alignment = center_align
    c.border = thin_border
    c.fill = bg

    # Category
    c = ws.cell(row=row, column=4, value=cat)
    c.font = cat_fonts.get(cat, cell_font)
    c.alignment = center_align
    c.border = thin_border
    c.fill = cat_fills.get(cat, bg)

    # Request text
    c = ws.cell(row=row, column=5, value=text)
    c.font = cell_font
    c.alignment = cell_align
    c.border = thin_border
    c.fill = bg

    # Row height based on text lines
    lines = max(2, min(8, text.count('\n') + 1))
    ws.row_dimensions[row].height = lines * 15

# ── Summary sheet ──
ws2 = wb.create_sheet('요약')
ws2.column_dimensions['A'].width = 15
ws2.column_dimensions['B'].width = 12
ws2.column_dimensions['C'].width = 18

ws2.merge_cells('A1:C1')
ws2['A1'].value = '요청 분류별 요약'
ws2['A1'].font = Font(name='맑은 고딕', bold=True, size=13, color='2B579A')
ws2.row_dimensions[1].height = 30

cat_counts = Counter(r[3] for r in results)
date_counts = Counter(r[0] for r in results)

bold_font = Font(name='맑은 고딕', bold=True, size=10)
ws2.cell(row=3, column=1, value='분류').font = bold_font
ws2.cell(row=3, column=2, value='건수').font = bold_font
row_num = 4
for cat_name, cnt in sorted(cat_counts.items(), key=lambda x: -x[1]):
    ws2.cell(row=row_num, column=1, value=cat_name).font = cell_font
    ws2.cell(row=row_num, column=2, value=cnt).font = cell_font
    row_num += 1

row_num += 1
ws2.cell(row=row_num, column=1, value='합계').font = bold_font
ws2.cell(row=row_num, column=2, value=len(results)).font = bold_font

row_num += 2
ws2.merge_cells(f'A{row_num}:C{row_num}')
ws2.cell(row=row_num, column=1, value='날짜별 요약').font = Font(name='맑은 고딕', bold=True, size=13, color='2B579A')
row_num += 1
ws2.cell(row=row_num, column=1, value='날짜').font = bold_font
ws2.cell(row=row_num, column=2, value='건수').font = bold_font
ws2.cell(row=row_num, column=3, value='작업 시간대').font = bold_font
row_num += 1
for date in sorted(date_counts.keys()):
    times = [t[1] for t in results if t[0] == date]
    ws2.cell(row=row_num, column=1, value=date).font = cell_font
    ws2.cell(row=row_num, column=2, value=date_counts[date]).font = cell_font
    ws2.cell(row=row_num, column=3, value=f'{min(times)} ~ {max(times)}').font = cell_font
    row_num += 1

# Freeze panes
ws.freeze_panes = 'A3'

# Save
out_path = 'C:/dev/pmtool/PMTool_요청이력.xlsx'
wb.save(out_path)
print(f'Saved: {out_path}')
print(f'Total: {len(results)} requests')
