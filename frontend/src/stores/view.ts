import { create } from 'zustand';

/**
 * 상단 통계 카드 → 작업 차트 연동용 view 상태.
 *  - 'all'        전체 작업 카드 (기본 진입, 필터 리셋)
 *  - 'inprogress' 진행중 카드
 *  - 'overdue'    지연 카드
 *  - null         사용자가 수동 필터 조작 시 해제됨
 */
export type TasksView = 'all' | 'inprogress' | 'overdue' | 'completed' | null;

interface ViewState {
  view: TasksView;
  setView: (v: TasksView) => void;
}

export const useViewStore = create<ViewState>((set) => ({
  view: null,
  setView: (v) => set({ view: v }),
}));
