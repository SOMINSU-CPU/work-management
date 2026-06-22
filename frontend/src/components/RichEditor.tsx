import { useEffect, useMemo, useState, useRef } from 'react';
import { EditorContent, useEditor, type Editor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { Link } from '@tiptap/extension-link';
import { Image } from '@tiptap/extension-image';
// [v0.9.7_150] 이미지 width 속성 보존 + 우하단 드래그 핸들로 크기조절 가능한 확장.
//   - addAttributes: width(px or %), height(auto) 속성 추가 — HTML 의 width="..." style="width:..." 양쪽 파싱.
//   - renderHTML: 저장 시 width 속성 보존 → DB 마크다운(HTML) 라운드트립 유지.
//   - Markdown 변환: turndown 의 img 룰은 src/alt 만 사용하지만, 본 페이지에선 HTML 그대로 유지되는 경우 width 보존.
const ResizableImage = Image.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      width: {
        default: null,
        parseHTML: (el: HTMLElement) => {
          const w = el.getAttribute('width') || (el.style.width || '').replace('px','').replace('%','');
          return w || null;
        },
        renderHTML: (attrs: { width?: string | number | null }) => {
          if (!attrs.width) return {};
          const w = String(attrs.width);
          const isPct = w.endsWith('%');
          const val = isPct ? w : (/\d+$/.test(w) ? w + 'px' : w);
          return { style: `width: ${val}; height: auto;` };
        },
      },
    };
  },
});
import { Underline } from '@tiptap/extension-underline';
import { Table } from '@tiptap/extension-table';
import { TableRow } from '@tiptap/extension-table-row';
import { TableCell } from '@tiptap/extension-table-cell';
import { TableHeader } from '@tiptap/extension-table-header';
import { TextStyle } from '@tiptap/extension-text-style';
import { Color } from '@tiptap/extension-color';
import { marked } from 'marked';
import TurndownService from 'turndown';
import {
  Bold, Italic, Strikethrough, Quote, Code, Link2, List, ListOrdered,
  Minus, Table as TableIcon, Image as ImageIcon, Type,
  Settings, Trash2,
  ArrowUpToLine, ArrowDownToLine, ArrowLeftToLine, ArrowRightToLine,
  Eraser,
} from 'lucide-react';

interface Props {
  /** 초기 Markdown. 내부에서 HTML 로 변환 후 편집. */
  value: string;
  /** 저장 시 Markdown 으로 변환된 값을 반환. */
  onChange: (md: string) => void;
  placeholder?: string;
  minHeight?: number;
  /** [v0.9.7_113] 이미지 파일 업로드 핸들러 — 클립보드 paste / drag-drop / 툴바 모두 사용. URL 반환. */
  uploadImage?: (file: File) => Promise<string>;
}

// Turndown 설정: GFM 규칙 포함
const td = new TurndownService({
  headingStyle: 'atx', codeBlockStyle: 'fenced', bulletListMarker: '-',
});
// 취소선 보존
td.addRule('strike', { filter: ['s', 'del', 'strike'] as (keyof HTMLElementTagNameMap)[], replacement: (c) => `~~${c}~~` });
// 빈 단락: 공백 줄 보존 (tiptap Enter 반복 → <p></p>)
td.addRule('emptyParagraph', {
  filter: (node) => node.nodeName === 'P' && !(node.textContent || '').trim() && !(node as HTMLElement).querySelector('img, br'),
  replacement: () => '\n\n&nbsp;\n\n',
});
// <br> 보존 (같은 단락 내 줄바꿈)
td.addRule('br', {
  filter: 'br',
  replacement: () => '  \n',
});
// [v0.9.7_150] 이미지: width 속성/style 있는 경우 raw HTML 로 보존 (markdown ![]() 형태로 가면 width 손실).
//   width 없으면 기본 markdown 변환 사용.
td.addRule('imageWithSize', {
  filter: (node) => {
    if (node.nodeName !== 'IMG') return false;
    const el = node as HTMLImageElement;
    return !!(el.getAttribute('width') || (el.style && el.style.width));
  },
  replacement: (_content, node) => {
    const el = node as HTMLImageElement;
    const src = el.getAttribute('src') || '';
    const alt = (el.getAttribute('alt') || '').replace(/"/g, '&quot;');
    const w = el.getAttribute('width') || (el.style.width || '');
    const isPct = w.endsWith('%');
    const styleW = isPct ? w : (/\d+$/.test(w) ? w + 'px' : w);
    return `<img src="${src}" alt="${alt}" style="width: ${styleW}; height: auto;" />`;
  },
});
// 표 변환 (기본은 다루지 않음)
td.addRule('table', {
  filter: 'table',
  replacement: (_content, node) => {
    const rows = Array.from((node as HTMLTableElement).querySelectorAll('tr'));
    if (rows.length === 0) return '';
    const cellsOf = (tr: HTMLTableRowElement) =>
      Array.from(tr.querySelectorAll('th,td')).map((td2) => td2.textContent?.trim() || '');
    const header = cellsOf(rows[0] as HTMLTableRowElement);
    const sep = header.map(() => '---');
    const body = rows.slice(1).map((r) => cellsOf(r as HTMLTableRowElement));
    const toLine = (cells: string[]) => `| ${cells.join(' | ')} |`;
    return '\n' + [toLine(header), toLine(sep), ...body.map(toLine)].join('\n') + '\n';
  },
});

function mdToHtml(md: string): string {
  try {
    return marked.parse(md || '', { async: false, gfm: true, breaks: true }) as string;
  } catch { return md; }
}
function htmlToMd(html: string): string {
  try { return td.turndown(html || ''); } catch { return html; }
}

export default function RichEditor({ value, onChange, placeholder, minHeight = 360, uploadImage }: Props) {
  const [mode, setMode] = useState<'visual' | 'markdown'>('visual');
  const [mdValue, setMdValue] = useState(value);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const contentWrapRef = useRef<HTMLDivElement | null>(null);
  const initialHtml = useMemo(() => mdToHtml(value), []);    // mount 1회만

  // [v0.9.7_113] 이미지 파일 처리 헬퍼 — paste/drop 모두 사용
  const handleImageFile = async (file: File) => {
    if (!file.type.startsWith('image/')) return;
    if (!uploadImage) return; // 업로더 없음 → 무시
    try {
      const url = await uploadImage(file);
      if (url) editorRef.current?.chain().focus().setImage({ src: url, alt: file.name }).run();
    } catch (e) {
      console.error('이미지 업로드 실패:', e);
      alert('이미지 업로드 실패: ' + (e as Error).message);
    }
  };
  const editorRef = useRef<Editor | null>(null);

  const editor = useEditor({
    extensions: [
      StarterKit.configure({}),
      Underline,
      Link.configure({ openOnClick: false, HTMLAttributes: { rel: 'noreferrer', target: '_blank' } }),
      ResizableImage,
      TextStyle,
      Color,
      Table.configure({ resizable: true, HTMLAttributes: { class: 'rte-table' } }),
      TableRow, TableHeader, TableCell,
    ],
    content: initialHtml,
    onUpdate: ({ editor }) => {
      // 시각적 → Markdown 변환해 부모로 전달
      const html = editor.getHTML();
      const md = htmlToMd(html);
      setMdValue(md);
      onChange(md);
    },
    editorProps: {
      // [v0.9.7_113] 클립보드 / 드래그 이미지 paste/drop 처리
      handlePaste: (_view, event) => {
        const items = event.clipboardData?.items;
        if (!items) return false;
        const imgs: File[] = [];
        for (const it of items) {
          if (it.kind === 'file' && it.type.startsWith('image/')) {
            const f = it.getAsFile();
            if (f) imgs.push(f);
          }
        }
        if (imgs.length === 0) return false;
        if (!uploadImage) {
          alert('이미지 업로드가 비활성화된 상태입니다.');
          return true; // 텍스트 paste 방지
        }
        event.preventDefault();
        Promise.all(imgs.map((f) => handleImageFile(f)));
        return true;
      },
      handleDrop: (_view, event, _slice, moved) => {
        if (moved) return false;
        const files = event.dataTransfer?.files;
        if (!files || files.length === 0) return false;
        const imgs = Array.from(files).filter((f) => f.type.startsWith('image/'));
        if (imgs.length === 0) return false;
        if (!uploadImage) return false;
        event.preventDefault();
        Promise.all(imgs.map((f) => handleImageFile(f)));
        return true;
      },
    },
  });
  // editor 인스턴스 ref 동기화 (handleImageFile 에서 사용)
  useEffect(() => { editorRef.current = editor; }, [editor]);

  // 외부에서 value 가 바뀐 경우 (예: 버전 복원) HTML 재설정
  useEffect(() => {
    if (!editor) return;
    // 편집 중 re-render 방지: mdValue 와 value 가 다를 때만 교체
    const md = htmlToMd(editor.getHTML());
    if (md !== value) {
      editor.commands.setContent(mdToHtml(value), { emitUpdate: false });
      setMdValue(value);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, editor]);

  const switchMode = (next: 'visual' | 'markdown') => {
    if (next === mode) return;
    if (next === 'markdown') {
      // 시각 → 마크다운: 현재 HTML 을 MD 로
      if (editor) {
        const md = htmlToMd(editor.getHTML());
        setMdValue(md);
        onChange(md);
      }
    } else {
      // 마크다운 → 시각: MD 를 HTML 로
      if (editor) {
        editor.commands.setContent(mdToHtml(mdValue), { emitUpdate: false });
        onChange(mdValue); // MD 값 유지
      }
    }
    setMode(next);
  };

  if (!editor) return <div className="rte-loading">에디터 로딩...</div>;

  return (
    <div className="rte-root">
      <div className="rte-toolbar" role="toolbar">
        {/* 머리글 스타일 드롭다운 */}
        <BlockStyleSelect editor={editor} disabled={mode === 'markdown'} />
        <span className="rte-sep" />

        <ToolBtn icon={<Bold size={14} />} title="굵게 (Ctrl+B)"
          active={editor.isActive('bold')}
          onClick={() => editor.chain().focus().toggleBold().run()} disabled={mode === 'markdown'} />
        <ToolBtn icon={<Italic size={14} />} title="기울임 (Ctrl+I)"
          active={editor.isActive('italic')}
          onClick={() => editor.chain().focus().toggleItalic().run()} disabled={mode === 'markdown'} />
        <ToolBtn icon={<Strikethrough size={14} />} title="취소선"
          active={editor.isActive('strike')}
          onClick={() => editor.chain().focus().toggleStrike().run()} disabled={mode === 'markdown'} />
        {/* 색상: 팔레트 */}
        <ColorPicker editor={editor} disabled={mode === 'markdown'} />
        <span className="rte-sep" />

        <ToolBtn icon={<Quote size={14} />} title="인용"
          active={editor.isActive('blockquote')}
          onClick={() => editor.chain().focus().toggleBlockquote().run()} disabled={mode === 'markdown'} />
        <ToolBtn icon={<Code size={14} />} title="인라인 코드"
          active={editor.isActive('code')}
          onClick={() => editor.chain().focus().toggleCode().run()} disabled={mode === 'markdown'} />
        <ToolBtn icon={<Link2 size={14} />} title="링크"
          active={editor.isActive('link')}
          onClick={() => {
            const prev = editor.getAttributes('link').href || '';
            const url = window.prompt('링크 URL', prev);
            if (url == null) return;
            if (url === '') editor.chain().focus().unsetLink().run();
            else editor.chain().focus().extendMarkRange('link').setLink({ href: url }).run();
          }} disabled={mode === 'markdown'} />
        <span className="rte-sep" />

        <ToolBtn icon={<List size={14} />} title="글머리 기호 목록"
          active={editor.isActive('bulletList')}
          onClick={() => editor.chain().focus().toggleBulletList().run()} disabled={mode === 'markdown'} />
        <ToolBtn icon={<ListOrdered size={14} />} title="번호 매기기 목록"
          active={editor.isActive('orderedList')}
          onClick={() => editor.chain().focus().toggleOrderedList().run()} disabled={mode === 'markdown'} />
        <ToolBtn icon={<Minus size={14} />} title="구분선"
          onClick={() => editor.chain().focus().setHorizontalRule().run()} disabled={mode === 'markdown'} />
        <span className="rte-sep" />

        <ToolBtn icon={<span style={{ fontSize: 11, fontWeight: 700 }}>{'</>'}</span>} title="코드 블록"
          active={editor.isActive('codeBlock')}
          onClick={() => editor.chain().focus().toggleCodeBlock().run()} disabled={mode === 'markdown'} />
        <ToolBtn icon={<TableIcon size={14} />} title="표 삽입 3×3"
          onClick={() => editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()}
          disabled={mode === 'markdown'} />
        <TableMenu editor={editor} disabled={mode === 'markdown'} />
        <ToolBtn icon={<ImageIcon size={14} />} title={uploadImage ? '이미지 삽입 (파일 또는 URL — 클립보드 붙여넣기/드래그도 가능)' : '이미지 URL 삽입'}
          onClick={() => {
            if (uploadImage) {
              // 파일 선택
              const inp = document.createElement('input');
              inp.type = 'file';
              inp.accept = 'image/*';
              inp.onchange = async () => {
                const f = inp.files?.[0];
                if (f) await handleImageFile(f);
              };
              inp.click();
            } else {
              const url = window.prompt('이미지 URL');
              if (url) editor.chain().focus().setImage({ src: url }).run();
            }
          }} disabled={mode === 'markdown'} />

        <div style={{ flex: 1 }} />

        {/* 모드 토글 */}
        <div className="rte-mode-toggle">
          <button className={`rte-mode-btn${mode === 'visual' ? ' active' : ''}`} onClick={() => switchMode('visual')}>시각적</button>
          <button className={`rte-mode-btn${mode === 'markdown' ? ' active' : ''}`} onClick={() => switchMode('markdown')}>마크다운</button>
        </div>
      </div>

      {mode === 'visual' ? (
        <div className="rte-content-wrap" ref={contentWrapRef}>
          <EditorContent
            editor={editor}
            className="rte-content"
            style={{ minHeight }}
            onClick={() => editor.commands.focus()}
          />
          <TableBubble editor={editor} wrapRef={contentWrapRef} />
          <ImageBubble editor={editor} wrapRef={contentWrapRef} />
        </div>
      ) : (
        <textarea
          ref={textareaRef}
          className="rte-mdtext"
          style={{ minHeight }}
          value={mdValue}
          placeholder={placeholder}
          onChange={(e) => { setMdValue(e.target.value); onChange(e.target.value); }}
        />
      )}
    </div>
  );
}

function ToolBtn({ icon, title, active, onClick, disabled }: {
  icon: React.ReactNode; title: string; active?: boolean; onClick: () => void; disabled?: boolean;
}) {
  return (
    <button
      className={`rte-btn${active ? ' active' : ''}`}
      title={title}
      onMouseDown={(e) => { e.preventDefault(); if (!disabled) onClick(); }}
      disabled={disabled}
      type="button"
    >{icon}</button>
  );
}

function BlockStyleSelect({ editor, disabled }: { editor: Editor; disabled?: boolean }) {
  const getCur = () => {
    if (editor.isActive('heading', { level: 1 })) return 'h1';
    if (editor.isActive('heading', { level: 2 })) return 'h2';
    if (editor.isActive('heading', { level: 3 })) return 'h3';
    if (editor.isActive('heading', { level: 4 })) return 'h4';
    return 'p';
  };
  const [cur, setCur] = useState(getCur());
  useEffect(() => {
    const onUpd = () => setCur(getCur());
    editor.on('selectionUpdate', onUpd);
    editor.on('transaction', onUpd);
    return () => { editor.off('selectionUpdate', onUpd); editor.off('transaction', onUpd); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor]);
  return (
    <select
      className="rte-block-select"
      value={cur}
      disabled={disabled}
      onChange={(e) => {
        const v = e.target.value;
        const chain = editor.chain().focus();
        if (v === 'p') chain.setParagraph().run();
        else chain.toggleHeading({ level: Number(v.replace('h', '')) as 1 | 2 | 3 | 4 }).run();
      }}
    >
      <option value="p">일반 텍스트</option>
      <option value="h1">머리글 1</option>
      <option value="h2">머리글 2</option>
      <option value="h3">머리글 3</option>
      <option value="h4">머리글 4</option>
    </select>
  );
}

/** 활성 표 좌상단에 떠있는 ⚙ 드롭다운 */
function TableBubble({ editor, wrapRef }: { editor: Editor; wrapRef: React.RefObject<HTMLDivElement | null> }) {
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const [open, setOpen] = useState(false);
  const bubbleRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const update = () => {
      try {
        const wrap = wrapRef.current;
        if (!wrap) { setPos(null); return; }
        if (!editor.isActive('table')) { setPos(null); setOpen(false); return; }
        // 선택된 셀이 속한 표 찾기
        const { state } = editor;
        const { $from } = state.selection;
        let tablePos = -1;
        for (let d = $from.depth; d > 0; d--) {
          if ($from.node(d).type.name === 'table') { tablePos = $from.before(d); break; }
        }
        const view = editor.view;
        let el: HTMLElement | null = null;
        if (tablePos >= 0) {
          const dom = view.nodeDOM(tablePos) as HTMLElement | null;
          if (dom) {
            el = dom.tagName === 'TABLE' ? dom : (dom.querySelector('table') as HTMLElement | null);
          }
        }
        if (!el) el = wrap.querySelector('.ProseMirror table') as HTMLElement | null;
        if (!el) { setPos(null); return; }
        const wrapRect = wrap.getBoundingClientRect();
        const tRect = el.getBoundingClientRect();
        setPos({ top: tRect.top - wrapRect.top + wrap.scrollTop, left: tRect.left - wrapRect.left + wrap.scrollLeft });
      } catch { setPos(null); }
    };
    update();
    editor.on('selectionUpdate', update);
    editor.on('transaction', update);
    editor.on('focus', update);
    // perf: passive=true → 스크롤 즉시 처리 (jank 감소)
    window.addEventListener('scroll', update, { capture: true, passive: true });
    window.addEventListener('resize', update, { passive: true });
    return () => {
      editor.off('selectionUpdate', update);
      editor.off('transaction', update);
      editor.off('focus', update);
      window.removeEventListener('scroll', update, { capture: true } as any);
      window.removeEventListener('resize', update);
    };
  }, [editor, wrapRef]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (bubbleRef.current && !bubbleRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  if (!pos) return null;
  const run = (fn: () => void) => { fn(); setOpen(false); };
  return (
    <div ref={bubbleRef} className="rte-tbubble" style={{ top: pos.top, left: pos.left }}>
      <button
        className="rte-tbubble-btn"
        title="표 편집"
        onMouseDown={(e) => { e.preventDefault(); setOpen((v) => !v); }}
        type="button"
      >
        <Settings size={14} />
      </button>
      {open && (
        <div className="rte-table-menu">
          <button className="rte-tm-item" onMouseDown={(e) => { e.preventDefault(); run(() => editor.chain().focus().addRowBefore().run()); }}>
            <ArrowUpToLine size={13} /> 위에 행 삽입
          </button>
          <button className="rte-tm-item" onMouseDown={(e) => { e.preventDefault(); run(() => editor.chain().focus().addRowAfter().run()); }}>
            <ArrowDownToLine size={13} /> 아래에 행 삽입
          </button>
          <button className="rte-tm-item" onMouseDown={(e) => { e.preventDefault(); run(() => editor.chain().focus().addColumnBefore().run()); }}>
            <ArrowLeftToLine size={13} /> 왼쪽에 열 삽입
          </button>
          <button className="rte-tm-item" onMouseDown={(e) => { e.preventDefault(); run(() => editor.chain().focus().addColumnAfter().run()); }}>
            <ArrowRightToLine size={13} /> 오른쪽에 열 삽입
          </button>
          <div className="rte-tm-sep" />
          <button className="rte-tm-item" onMouseDown={(e) => { e.preventDefault(); run(() => editor.chain().focus().deleteRow().run()); }}>
            <Minus size={13} /> 행 삭제
          </button>
          <button className="rte-tm-item" onMouseDown={(e) => { e.preventDefault(); run(() => editor.chain().focus().deleteColumn().run()); }}>
            <Minus size={13} style={{ transform: 'rotate(90deg)' }} /> 열 삭제
          </button>
          <button className="rte-tm-item" onMouseDown={(e) => { e.preventDefault(); run(() => editor.chain().focus().mergeOrSplit().run()); }}>
            <Eraser size={13} /> 셀 병합/분할
          </button>
          <button className="rte-tm-item" onMouseDown={(e) => { e.preventDefault(); run(() => editor.chain().focus().toggleHeaderRow().run()); }}>
            <Type size={13} /> 헤더 행 토글
          </button>
          <div className="rte-tm-sep" />
          <button className="rte-tm-item danger" onMouseDown={(e) => { e.preventDefault(); run(() => editor.chain().focus().deleteTable().run()); }}>
            <Trash2 size={13} /> 표 삭제
          </button>
        </div>
      )}
    </div>
  );
}

// [v0.9.7_150] 이미지 선택 시 위치 상단에 width 프리셋 + 삭제 버블 표시
function ImageBubble({ editor, wrapRef }: { editor: Editor; wrapRef: React.RefObject<HTMLDivElement | null> }) {
  const [pos, setPos] = useState<{ top: number; left: number; width: number } | null>(null);
  useEffect(() => {
    const update = () => {
      try {
        const wrap = wrapRef.current;
        if (!wrap) { setPos(null); return; }
        if (!editor.isActive('image')) { setPos(null); return; }
        // 선택된 image node 의 DOM 위치
        const { state } = editor;
        const { from } = state.selection;
        const view = editor.view;
        const dom = view.nodeDOM(from) as HTMLElement | null;
        const imgEl: HTMLElement | null = dom?.tagName === 'IMG'
          ? dom
          : (dom?.querySelector?.('img') as HTMLElement | null) || (wrap.querySelector('.ProseMirror img.ProseMirror-selectednode') as HTMLElement | null);
        if (!imgEl) { setPos(null); return; }
        const wrapRect = wrap.getBoundingClientRect();
        const r = imgEl.getBoundingClientRect();
        setPos({
          top: r.top - wrapRect.top + wrap.scrollTop,
          left: r.left - wrapRect.left + wrap.scrollLeft,
          width: r.width,
        });
      } catch { setPos(null); }
    };
    update();
    editor.on('selectionUpdate', update);
    editor.on('transaction', update);
    window.addEventListener('scroll', update, { capture: true, passive: true });
    window.addEventListener('resize', update, { passive: true });
    return () => {
      editor.off('selectionUpdate', update);
      editor.off('transaction', update);
      window.removeEventListener('scroll', update, { capture: true } as any);
      window.removeEventListener('resize', update);
    };
  }, [editor, wrapRef]);

  if (!pos) return null;
  const setWidth = (w: string | null) => {
    editor.chain().focus().updateAttributes('image', { width: w }).run();
  };
  const del = () => editor.chain().focus().deleteSelection().run();
  return (
    <div className="rte-img-bubble" style={{ top: Math.max(0, pos.top - 32), left: pos.left }}>
      <button type="button" className="rte-img-btn" onMouseDown={(e) => { e.preventDefault(); setWidth('25%'); }}>25%</button>
      <button type="button" className="rte-img-btn" onMouseDown={(e) => { e.preventDefault(); setWidth('50%'); }}>50%</button>
      <button type="button" className="rte-img-btn" onMouseDown={(e) => { e.preventDefault(); setWidth('75%'); }}>75%</button>
      <button type="button" className="rte-img-btn" onMouseDown={(e) => { e.preventDefault(); setWidth('100%'); }}>100%</button>
      <button type="button" className="rte-img-btn" onMouseDown={(e) => { e.preventDefault(); setWidth(null); }} title="원본 크기로">원본</button>
      <span className="rte-img-sep" />
      <button type="button" className="rte-img-btn danger" onMouseDown={(e) => { e.preventDefault(); del(); }} title="이미지 삭제">
        <Trash2 size={12} />
      </button>
    </div>
  );
}

function TableMenu({ editor, disabled }: { editor: Editor; disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  const [inTable, setInTable] = useState(false);
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const upd = () => setInTable(editor.isActive('table'));
    upd();
    editor.on('selectionUpdate', upd);
    editor.on('transaction', upd);
    return () => { editor.off('selectionUpdate', upd); editor.off('transaction', upd); };
  }, [editor]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  const isDisabled = disabled || !inTable;
  const run = (fn: () => void) => { fn(); setOpen(false); };

  return (
    <div className="rte-color-wrap" ref={ref}>
      <button
        className={`rte-btn${inTable ? ' active' : ''}`}
        title={inTable ? '표 편집' : '표 안에 커서가 있어야 사용할 수 있습니다'}
        onMouseDown={(e) => { e.preventDefault(); if (!isDisabled) setOpen((v) => !v); }}
        disabled={isDisabled}
        type="button"
      >
        <Settings size={14} />
      </button>
      {open && (
        <div className="rte-table-menu">
          <button className="rte-tm-item" onMouseDown={(e) => { e.preventDefault(); run(() => editor.chain().focus().addRowBefore().run()); }}>
            <ArrowUpToLine size={13} /> 위에 행 삽입
          </button>
          <button className="rte-tm-item" onMouseDown={(e) => { e.preventDefault(); run(() => editor.chain().focus().addRowAfter().run()); }}>
            <ArrowDownToLine size={13} /> 아래에 행 삽입
          </button>
          <button className="rte-tm-item" onMouseDown={(e) => { e.preventDefault(); run(() => editor.chain().focus().addColumnBefore().run()); }}>
            <ArrowLeftToLine size={13} /> 왼쪽에 열 삽입
          </button>
          <button className="rte-tm-item" onMouseDown={(e) => { e.preventDefault(); run(() => editor.chain().focus().addColumnAfter().run()); }}>
            <ArrowRightToLine size={13} /> 오른쪽에 열 삽입
          </button>
          <div className="rte-tm-sep" />
          <button className="rte-tm-item" onMouseDown={(e) => { e.preventDefault(); run(() => editor.chain().focus().deleteRow().run()); }}>
            <Minus size={13} /> 행 삭제
          </button>
          <button className="rte-tm-item" onMouseDown={(e) => { e.preventDefault(); run(() => editor.chain().focus().deleteColumn().run()); }}>
            <Minus size={13} style={{ transform: 'rotate(90deg)' }} /> 열 삭제
          </button>
          <button className="rte-tm-item" onMouseDown={(e) => { e.preventDefault(); run(() => { editor.chain().focus().mergeOrSplit().run(); }); }}>
            <Eraser size={13} /> 셀 병합/분할
          </button>
          <button className="rte-tm-item" onMouseDown={(e) => { e.preventDefault(); run(() => editor.chain().focus().toggleHeaderRow().run()); }}>
            <Type size={13} /> 헤더 행 토글
          </button>
          <div className="rte-tm-sep" />
          <button className="rte-tm-item danger" onMouseDown={(e) => { e.preventDefault(); run(() => editor.chain().focus().deleteTable().run()); }}>
            <Trash2 size={13} /> 표 삭제
          </button>
        </div>
      )}
    </div>
  );
}

function ColorPicker({ editor, disabled }: { editor: Editor; disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);
  const colors = ['#1e293b', '#64748b', '#dc2626', '#f59e0b', '#16a34a', '#2563eb', '#7c3aed', '#be185d'];
  return (
    <div className="rte-color-wrap" ref={ref}>
      <button className="rte-btn" title="글자색" onMouseDown={(e) => { e.preventDefault(); if (!disabled) setOpen((v) => !v); }} disabled={disabled} type="button">
        <Type size={14} />
      </button>
      {open && (
        <div className="rte-color-menu">
          {colors.map((c) => (
            <button
              key={c}
              className="rte-color-cell"
              style={{ background: c }}
              title={c}
              onMouseDown={(e) => {
                e.preventDefault();
                editor.chain().focus().setColor(c).run();
                setOpen(false);
              }}
            />
          ))}
          <button
            className="rte-color-reset"
            onMouseDown={(e) => {
              e.preventDefault();
              editor.chain().focus().unsetColor().run();
              setOpen(false);
            }}
          >기본</button>
        </div>
      )}
    </div>
  );
}
