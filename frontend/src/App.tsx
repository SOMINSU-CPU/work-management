import React, { Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import Layout from './components/Layout';
import LoginPage from './pages/LoginPage';
import { useAuthStore } from './stores/auth';

const TasksPage = React.lazy(() => import('./pages/TasksPage'));
const ArticlesPage = React.lazy(() => import('./pages/ArticlesPage'));
const GanttPage = React.lazy(() => import('./pages/GanttPage'));
const WorkersPage = React.lazy(() => import('./pages/WorkersPage'));
const AnalyticsPage = React.lazy(() => import('./pages/AnalyticsPage'));
const ReportsPage = React.lazy(() => import('./pages/ReportsPage'));
const HistoryPage = React.lazy(() => import('./pages/HistoryPage'));
const BoardPage = React.lazy(() => import('./pages/BoardPage'));
const CalendarPage = React.lazy(() => import('./pages/CalendarPage'));
const TrashPage = React.lazy(() => import('./pages/TrashPage'));

function RequireAuth({ children }: { children: React.ReactNode }) {
  const user = useAuthStore((s) => s.user);
  if (!user) return <Navigate to="/login" replace />;
  return <>{children}</>;
}


const LazyFallback = <div style={{ padding: 32, textAlign: 'center', color: '#95a5a6' }}>로딩 중...</div>;

class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { error: Error | null }
> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  render() {
    if (this.state.error) {
      return (
        <div style={{ padding: 32, color: '#e74c3c' }}>
          <h3>오류 발생</h3>
          <pre style={{ whiteSpace: 'pre-wrap', fontSize: 13 }}>{this.state.error.message}</pre>
          <pre style={{ whiteSpace: 'pre-wrap', fontSize: 11, color: '#888' }}>{this.state.error.stack}</pre>
          <button onClick={() => this.setState({ error: null })}>다시 시도</button>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route
        path="/"
        element={
          <RequireAuth>
            <Layout />
          </RequireAuth>
        }
      >
        <Route index element={<Navigate to="/tasks" replace />} />
        <Route path="tasks" element={<ErrorBoundary><Suspense fallback={LazyFallback}><TasksPage /></Suspense></ErrorBoundary>} />
        <Route path="articles" element={<ErrorBoundary><Suspense fallback={LazyFallback}><ArticlesPage /></Suspense></ErrorBoundary>} />
        <Route path="gantt" element={<Suspense fallback={LazyFallback}><GanttPage /></Suspense>} />
        <Route path="workers" element={<Suspense fallback={LazyFallback}><WorkersPage /></Suspense>} />
        <Route path="analytics" element={<Suspense fallback={LazyFallback}><AnalyticsPage /></Suspense>} />
        <Route path="reports" element={<Suspense fallback={LazyFallback}><ReportsPage /></Suspense>} />
        <Route path="history" element={<Suspense fallback={LazyFallback}><HistoryPage /></Suspense>} />
        <Route path="board" element={<Suspense fallback={LazyFallback}><BoardPage /></Suspense>} />
        <Route path="calendar" element={<ErrorBoundary><Suspense fallback={LazyFallback}><CalendarPage /></Suspense></ErrorBoundary>} />
        <Route path="trash" element={<ErrorBoundary><Suspense fallback={LazyFallback}><TrashPage /></Suspense></ErrorBoundary>} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
