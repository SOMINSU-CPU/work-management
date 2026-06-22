import { useEffect, useRef, useState } from 'react';
import mermaid from 'mermaid';

let lastTheme: 'default' | 'dark' | null = null;
function ensureInit() {
  // 매 렌더마다 현재 테마 확인 — 변경되었으면 재초기화 (mermaid 는 마지막 호출 옵션만 유효)
  const isDark = typeof document !== 'undefined' && document.documentElement.dataset.theme === 'dark';
  const wantTheme: 'default' | 'dark' = isDark ? 'dark' : 'default';
  if (lastTheme === wantTheme) return;
  mermaid.initialize({
    startOnLoad: false,
    theme: wantTheme,
    securityLevel: 'loose',
    fontFamily: 'inherit',
    themeVariables: isDark ? {
      // 다크 톤 미세조정 — pmtool 다크 팔레트와 어울리도록
      darkMode: true,
      background: '#0f172a',
      primaryColor: '#1e293b',
      primaryTextColor: '#e2e8f0',
      primaryBorderColor: '#475569',
      secondaryColor: '#243044',
      tertiaryColor: '#1e3a5f',
      lineColor: '#94a3b8',
      textColor: '#e2e8f0',
      mainBkg: '#1e293b',
      nodeBorder: '#475569',
      clusterBkg: '#0b1220',
      clusterBorder: '#475569',
      titleColor: '#f1f5f9',
      edgeLabelBackground: '#1e293b',
    } : undefined,
  });
  lastTheme = wantTheme;
}

let counter = 0;

/**
 * Mermaid classDiagram 관대 전처리:
 *  - `<T>`, `<K,V>` 같은 제네릭 → `~T~`, `~K,V~` (mermaid 제네릭 문법)
 *  - `class Foo { 설명 ... +method(...) }` 형태에서 `{` 직후 한줄 설명은 주석(%%)으로 변환
 *    → 파서 오류 방지 (mermaid는 클래스 본문에 설명 텍스트를 허용하지 않음)
 */
function preprocessMermaid(src: string): string {
  // 0) 마크다운 이스케이프 역변환 (turndown 이 섞어놓은 `\_`, `\*`, `\\` 등)
  let out = src.replace(/\\([\\`*_{}\[\]()#+\-.!>~|])/g, '$1');
  // 0.5) 에디터가 삽입한 &nbsp; 빈 줄 제거
  out = out.split('\n').filter((ln) => ln.trim() !== '&nbsp;').join('\n');
  // 1) 제네릭: 단어 뒤 <...> 를 ~...~ 로 (비교 연산자와 구분: 영문자/숫자/_ 뒤일 때만)
  out = out.replace(/([A-Za-z0-9_])<([A-Za-z0-9_ ,?]+)>/g, (_m, a, b) => `${a}~${b}~`);
  // 2) class 본문의 비메소드 설명 라인 제거 (mermaid 는 class 블록 내부에 주석/설명을 허용 안 함)
  const lines = out.split('\n');
  const result: string[] = [];
  let inClassBody = false;
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const trimmed = raw.trim();
    if (/^class\s+\S.*\{\s*$/.test(trimmed)) { inClassBody = true; result.push(raw); continue; }
    if (inClassBody && trimmed === '}') { inClassBody = false; result.push(raw); continue; }
    if (inClassBody) {
      // 클래스 본문 내부에서는 method/field 패턴만 유지, 나머지는 삭제
      // 메소드 패턴: 가시성(+-#~) 으로 시작 또는 `name(...)` 형태 또는 `name : Type`
      const isMethodOrField =
        /^[+\-#~]/.test(trimmed) ||
        /\(.*\)/.test(trimmed) ||
        /^\S+\s*:\s*\S+/.test(trimmed);
      if (!trimmed || !isMethodOrField) {
        // 설명 라인 등은 건너뜀
        continue;
      }
      // 메소드 라인에서 markdown-style 인라인 코드 백틱 제거
      result.push(raw.replace(/`/g, ''));
      continue;
    }
    // class 블록 바깥의 설명 텍스트는 `%%` 주석화 (최상위에서는 허용)
    if (trimmed && !trimmed.startsWith('%%') && !/^(classDiagram|direction\s|class\s|<<|>>|[A-Za-z_][\w<~>]*\s*(--|\.\.|<\||\|>|\*--|o--|--\*|--o|\{|:))/.test(trimmed) && !/[{}()<>|:\-~*]/.test(trimmed)) {
      result.push(`%% ${trimmed}`);
      continue;
    }
    result.push(raw);
  }
  return result.join('\n');
}

interface Props { code: string; }

export default function Mermaid({ code }: Props) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [error, setError] = useState<string | null>(null);
  // 테마 변경 감지 → 다이어그램 재렌더
  const [themeTick, setThemeTick] = useState(0);
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const obs = new MutationObserver(() => setThemeTick((t) => t + 1));
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => obs.disconnect();
  }, []);

  useEffect(() => {
    let cancelled = false;
    ensureInit();
    const id = `mmd-${Date.now()}-${++counter}`;
    const processed = preprocessMermaid(code);
    (async () => {
      try {
        const { svg } = await mermaid.render(id, processed);
        if (!cancelled && ref.current) {
          ref.current.innerHTML = svg;
          setError(null);
        }
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e));
      }
    })();
    return () => { cancelled = true; };
  }, [code, themeTick]);

  if (error) {
    return (
      <div className="kb-mermaid-error">
        <div className="kb-mermaid-err-title">Mermaid 렌더 실패</div>
        <pre>{error}</pre>
        <pre className="kb-mermaid-err-code">{code}</pre>
      </div>
    );
  }
  return <div className="kb-mermaid" ref={ref} />;
}
