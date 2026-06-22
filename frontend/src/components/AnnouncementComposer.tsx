import { useMemo, useState } from 'react';
import { announcementsApi } from '../api/client';
import { useAuthStore } from '../stores/auth';

interface Props {
  onClose: () => void;
  onPublished: () => void;
}

const DEFAULT_GREETING = '안녕하세요, PMTool을 이용해 주시는 사용자 여러분.';
const DEFAULT_CLOSING = '이용에 불편을 드려 죄송합니다. 양해 부탁드립니다.';
const PRESET_TITLES = ['서비스 점검 안내', '프로그램 업데이트 안내', '긴급 공지', '서비스 일시 중지 안내'];

/**
 * 관리자 공지 작성기 — 기간/사유 입력 + 인사말/맺음말 자동 합성.
 */
export default function AnnouncementComposer({ onClose, onPublished }: Props) {
  const user = useAuthStore((s) => s.user);
  const [title, setTitle] = useState(PRESET_TITLES[0]);
  const [periodFrom, setPeriodFrom] = useState('');
  const [periodTo, setPeriodTo] = useState('');
  const [reason, setReason] = useState('');
  const [greeting, setGreeting] = useState(DEFAULT_GREETING);
  const [closing, setClosing] = useState(DEFAULT_CLOSING);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const composedBody = useMemo(() => {
    const lines: string[] = [];
    if (greeting.trim()) { lines.push(greeting.trim()); lines.push(''); }
    if (periodFrom || periodTo) {
      lines.push('아래 기간 동안 서비스가 일시 중지됩니다.');
      lines.push('');
      lines.push(`• 중지 기간: ${periodFrom || '미정'} ~ ${periodTo || '미정'}`);
    }
    if (reason.trim()) {
      lines.push(`• 사유: ${reason.trim()}`);
    }
    if (closing.trim()) {
      lines.push('');
      lines.push(closing.trim());
    }
    return lines.join('\n');
  }, [greeting, periodFrom, periodTo, reason, closing]);

  const handlePublish = async () => {
    if (!composedBody.trim()) { setErr('본문이 비어 있습니다. 기간·사유를 입력하거나 인사말을 넣어주세요.'); return; }
    setSaving(true); setErr(null);
    try {
      await announcementsApi.publish({
        authRole: user?.authRole || '',
        title: title.trim(),
        body: composedBody,
        periodFrom, periodTo, reason,
        createdBy: user?.name || '관리자',
      });
      onPublished();
      onClose();
    } catch (e: any) {
      setErr(e?.response?.data?.message || '발송 실패');
    } finally {
      setSaving(false);
    }
  };

  const handleClearCurrent = async () => {
    if (!confirm('현재 게시 중인 공지를 내리시겠습니까?')) return;
    setSaving(true); setErr(null);
    try {
      await announcementsApi.clear(user?.authRole || '');
      onPublished();
      onClose();
    } catch (e: any) {
      setErr(e?.response?.data?.message || '실패');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="ac-modal" onClick={(e) => e.stopPropagation()}>
        <div className="ac-header">
          <h3>📢 공지 발송</h3>
          <button className="tm-close" onClick={onClose}>×</button>
        </div>
        <div className="ac-body">
          <div className="ac-field">
            <label>제목</label>
            <input type="text" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="공지 제목" />
            <div className="ac-presets">
              {PRESET_TITLES.map((p) => (
                <button key={p} type="button" className="ac-preset-btn" onClick={() => setTitle(p)}>{p}</button>
              ))}
            </div>
          </div>
          <div className="ac-row2">
            <div className="ac-field">
              <label>중지 시작</label>
              <input type="datetime-local" value={periodFrom} onChange={(e) => setPeriodFrom(e.target.value)} />
            </div>
            <div className="ac-field">
              <label>중지 종료</label>
              <input type="datetime-local" value={periodTo} onChange={(e) => setPeriodTo(e.target.value)} />
            </div>
          </div>
          <div className="ac-field">
            <label>사유</label>
            <input type="text" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="예: 프로그램 업데이트, 서버 점검 등" />
          </div>
          <div className="ac-field">
            <label>인사말 <span className="ac-hint">(선택)</span></label>
            <input type="text" value={greeting} onChange={(e) => setGreeting(e.target.value)} />
          </div>
          <div className="ac-field">
            <label>맺음말 <span className="ac-hint">(선택)</span></label>
            <input type="text" value={closing} onChange={(e) => setClosing(e.target.value)} />
          </div>

          <div className="ac-preview-wrap">
            <label className="ac-preview-label">미리보기</label>
            <div className="ac-preview">
              <div className="ac-preview-title">{title || '(제목 없음)'}</div>
              {composedBody.split('\n').map((l, i) => (
                <p key={i} className={l.trim() === '' ? 'ac-preview-spacer' : ''}>{l}</p>
              ))}
            </div>
          </div>
          {err && <div className="ac-error">{err}</div>}
        </div>
        <div className="ac-foot">
          <button className="ac-danger" onClick={handleClearCurrent} disabled={saving}>현재 공지 내리기</button>
          <div style={{ flex: 1 }} />
          <button className="tm-btn-cancel" onClick={onClose} disabled={saving}>취소</button>
          <button className="tm-btn-submit" onClick={handlePublish} disabled={saving}>
            {saving ? '발송 중...' : '발송'}
          </button>
        </div>
      </div>
    </div>
  );
}
