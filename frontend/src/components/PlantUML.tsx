import { useMemo, useState } from 'react';
import plantumlEncoder from 'plantuml-encoder';

const SERVER = 'https://www.plantuml.com/plantuml';

interface Props { code: string; }

export default function PlantUML({ code }: Props) {
  const [failed, setFailed] = useState(false);
  const src = useMemo(() => {
    try {
      const src = code.trim();
      // @startuml / @enduml 블록이 없으면 감쌈
      const wrapped = /^@start/.test(src) ? src : `@startuml\n${src}\n@enduml`;
      const encoded = plantumlEncoder.encode(wrapped);
      return `${SERVER}/svg/${encoded}`;
    } catch {
      return '';
    }
  }, [code]);

  if (failed || !src) {
    return (
      <div className="kb-puml-error">
        <div className="kb-puml-err-title">PlantUML 렌더 실패 (서버 접근 불가 또는 문법 오류)</div>
        <pre>{code}</pre>
      </div>
    );
  }
  return (
    <div className="kb-puml">
      <img src={src} alt="PlantUML diagram" onError={() => setFailed(true)} />
    </div>
  );
}
