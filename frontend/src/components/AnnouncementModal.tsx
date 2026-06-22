import { Megaphone } from 'lucide-react';
import type { Announcement } from '../api/client';

interface Props {
  a: Announcement;
  onClose: () => void;
}

/**
 * 접속 사용자에게 화면 중앙에 공지 표시.
 * 닫기 시 onClose 호출 (부모가 dismissedIds 에 추가)
 */
export default function AnnouncementModal({ a, onClose }: Props) {
  return (
    <div className="announce-overlay" role="dialog" aria-modal="true">
      <div className="announce-modal">
        <div className="announce-header">
          <Megaphone size={18} style={{ marginRight: 6, verticalAlign: -3 }} />
          <span className="announce-title">{a.title || '서비스 공지'}</span>
          <button className="announce-close" onClick={onClose} aria-label="닫기">×</button>
        </div>
        <div className="announce-body">
          {a.body.split('\n').map((line, i) => (
            <p key={i} className={line.trim() === '' ? 'announce-spacer' : ''}>{line}</p>
          ))}
        </div>
        <div className="announce-foot">
          <span className="announce-meta">
            {a.createdBy ? `— ${a.createdBy}` : ''}
            {a.createdAt ? ` · ${new Date(a.createdAt).toLocaleString('ko-KR')}` : ''}
          </span>
          <button className="announce-confirm" onClick={onClose}>확인</button>
        </div>
      </div>
    </div>
  );
}
