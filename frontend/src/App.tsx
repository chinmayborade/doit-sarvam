import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider, useAuth } from './context/AuthContext';
import { PreferencesProvider } from './context/PreferencesContext';
import { LayoutShell } from './components/LayoutShell';
import { OverviewPage } from './pages/OverviewPage';
import { AssistantPage } from './pages/AssistantPage';
import { TasksPage } from './pages/TasksPage';
import { PlansPage } from './pages/PlansPage';
import { FocusPage } from './pages/FocusPage';
import { SettingsPage } from './pages/SettingsPage';
import { AuthPage } from './pages/AuthPage';

const queryClient = new QueryClient();

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { error: Error | null }
> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  render() {
    if (this.state.error) {
      return (
        <div className="min-h-dvh flex items-center justify-center p-6">
          <div className="glass-panel rounded-[28px] p-6 max-w-md w-full flex flex-col gap-3 text-center">
            <h2 className="text-lg font-bold text-white">Something went wrong</h2>
            <p className="text-xs text-white/75 break-words">{this.state.error.message}</p>
            <button
              type="button"
              onClick={() => {
                try {
                  sessionStorage.clear();
                } catch {
                  // ignore
                }
                window.location.href = '/';
              }}
              className="mt-1 bg-[#F8E074] text-[#2F313E] font-semibold text-xs py-2.5 px-5 rounded-full cursor-pointer"
            >
              Reload DOIT
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const ProtectedRoutes: React.FC = () => {
  const { user, loading, isDemoMode } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center text-white/80 text-sm">
        Loading DOIT workspace...
      </div>
    );
  }

  if (!user && !isDemoMode) {
    return <AuthPage />;
  }

  return (
    <Routes>
      <Route element={<LayoutShell />}>
        <Route path="/" element={<OverviewPage />} />
        <Route path="/assistant" element={<AssistantPage />} />
        <Route path="/tasks" element={<TasksPage />} />
        <Route path="/plans" element={<PlansPage />} />
        <Route path="/focus" element={<FocusPage />} />
        <Route path="/settings" element={<SettingsPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
};

export const App: React.FC = () => {
  return (
    <AppErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <PreferencesProvider>
          <AuthProvider>
            <BrowserRouter>
              <ProtectedRoutes />
            </BrowserRouter>
          </AuthProvider>
        </PreferencesProvider>
      </QueryClientProvider>
    </AppErrorBoundary>
  );
};

export default App;
