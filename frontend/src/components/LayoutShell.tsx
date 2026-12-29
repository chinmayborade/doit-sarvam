import React, { useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  Home,
  MessageSquare,
  CheckSquare,
  CalendarDays,
  Clock,
  Settings,
  LogOut,
  Search,
  Bell,
  ChevronDown,
  Download,
  Check,
  Bot,
  X,
  Moon,
  Sun,
  PanelLeftClose,
  PanelLeftOpen,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { usePreferences } from '../context/PreferencesContext';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { useReminders } from '../hooks/useDoitData';

const navItems = [
  { to: '/', label: 'Overview', icon: Home, end: true },
  { to: '/assistant', label: 'AI Assistant', icon: MessageSquare },
  { to: '/tasks', label: 'My Tasks', icon: CheckSquare },
  { to: '/plans', label: 'My Plans', icon: CalendarDays },
  { to: '/focus', label: 'Focus', icon: Clock },
  { to: '/settings', label: 'Settings', icon: Settings },
];

export const LayoutShell: React.FC = () => {
  const { displayName, signOut, isDemoMode } = useAuth();
  const { theme, toggleTheme } = usePreferences();
  const { isInstalled, isIOS, promptInstall } = usePWAInstall();
  const { data: reminders = [] } = useReminders();
  const navigate = useNavigate();
  const [searchQuery, setSearchQuery] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  const [showInstallGuide, setShowInstallGuide] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('doit_sidebar_collapsed_v1');
      return saved === null ? true : saved === '1';
    } catch {
      return true;
    }
  });

  const toggleSidebar = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('doit_sidebar_collapsed_v1', next ? '1' : '0');
      } catch {
        // ignore
      }
      return next;
    });
  };

  const initials = displayName.slice(0, 2).toUpperCase();

  const handleInstallClick = async () => {
    const result = await promptInstall();
    if (result === 'manual') {
      setShowInstallGuide(true);
    }
  };

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim()) return;
    navigate(`/tasks`);
  };

  return (
    <div className="min-h-dvh w-full p-2.5 pb-24 sm:p-4 lg:p-6 flex justify-center">
      <div className="w-full max-w-[1440px] flex gap-5">
        {/* Left Collapsible Glassmorphic Sidebar (Desktop & Tablet) */}
        <aside
          className={`hidden md:flex flex-col justify-between shrink-0 glass-panel rounded-[28px] min-h-[calc(100dvh-3rem)] transition-all duration-300 ${
            sidebarCollapsed ? 'w-[76px] p-3 items-center' : 'w-[228px] p-4'
          }`}
        >
          <div className={`flex flex-col gap-6 ${sidebarCollapsed ? 'items-center w-full' : ''}`}>
            {/* Brand Header + Collapse Toggle */}
            <div
              className={`flex items-center pt-1 ${
                sidebarCollapsed ? 'flex-col gap-3' : 'justify-between px-1.5'
              }`}
            >
              <div
                onClick={() => navigate('/')}
                title="DOIT-AI Overview"
                className="flex items-center gap-3 cursor-pointer"
              >
                <div className="w-9 h-9 rounded-2xl bg-[#F8E074] text-[#2B2D3A] flex items-center justify-center shadow-md shrink-0">
                  <Check className="w-5 h-5 stroke-[3]" />
                </div>
                {!sidebarCollapsed && (
                  <div className="leading-tight">
                    <span className="font-bold tracking-tight text-white text-lg block">
                      DOIT-AI
                    </span>
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-white/55">
                      Sarvam Agent
                    </span>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={toggleSidebar}
                title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
                className="w-8 h-8 rounded-xl hover:bg-white/15 flex items-center justify-center text-white/75 hover:text-white transition cursor-pointer shrink-0"
              >
                {sidebarCollapsed ? (
                  <PanelLeftOpen className="w-4 h-4" />
                ) : (
                  <PanelLeftClose className="w-4 h-4" />
                )}
              </button>
            </div>

            {/* Nav Links */}
            <nav className={`flex flex-col gap-1.5 ${sidebarCollapsed ? 'items-center w-full' : ''}`}>
              {navItems.map(({ to, label, icon: Icon, end }) => (
                <NavLink
                  key={to}
                  to={to}
                  end={end}
                  title={sidebarCollapsed ? label : undefined}
                  className={({ isActive }) =>
                    `flex items-center rounded-2xl text-sm font-medium transition-all ${
                      sidebarCollapsed
                        ? 'w-11 h-11 justify-center'
                        : 'gap-3 px-3.5 py-2.5'
                    } ${
                      isActive
                        ? 'bg-white text-[#2F313E] font-semibold shadow-md'
                        : 'text-white/80 hover:text-white hover:bg-white/10'
                    }`
                  }
                >
                  <Icon className="w-[18px] h-[18px] shrink-0" />
                  {!sidebarCollapsed && <span>{label}</span>}
                </NavLink>
              ))}
            </nav>
          </div>

          {/* Bottom Mascot Card & Logout */}
          <div className={`flex flex-col gap-3 ${sidebarCollapsed ? 'items-center w-full' : ''}`}>
            {sidebarCollapsed ? (
              <button
                type="button"
                onClick={() => navigate('/focus')}
                title="Quick Focus"
                className="w-11 h-11 rounded-2xl bg-[#F8E074]/20 border border-[#F8E074]/35 text-[#F8E074] hover:bg-[#F8E074] hover:text-[#2B2D3A] flex items-center justify-center transition cursor-pointer"
              >
                <Bot className="w-5 h-5" />
              </button>
            ) : (
              <div className="glass-inner rounded-2xl p-3.5 text-center flex flex-col items-center gap-2">
                <div className="w-11 h-11 rounded-2xl bg-[#F8E074]/20 border border-[#F8E074]/35 text-[#F8E074] flex items-center justify-center">
                  <Bot className="w-6 h-6" />
                </div>
                <p className="text-xs font-semibold text-white/90 leading-snug">
                  Let&apos;s get things done!
                </p>
                <button
                  type="button"
                  onClick={() => navigate('/focus')}
                  className="text-[11px] font-semibold text-[#2B2D3A] bg-[#F8E074] hover:brightness-105 px-3.5 py-1 rounded-full transition cursor-pointer"
                >
                  Quick Focus
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => void signOut()}
              title="Logout"
              className={`flex items-center justify-center rounded-2xl text-xs font-semibold text-rose-200 bg-rose-400/12 hover:bg-rose-400/22 border border-rose-300/20 transition cursor-pointer ${
                sidebarCollapsed ? 'w-11 h-11' : 'gap-2 w-full py-2.5'
              }`}
            >
              <LogOut className="w-4 h-4 shrink-0" />
              {!sidebarCollapsed && <span>Logout</span>}
            </button>
          </div>
        </aside>

        {/* Right Main Area: Top Header + Route Canvas */}
        <div className="flex-1 min-w-0 flex flex-col gap-5">
          {/* Top Bar */}
          <header className="relative z-30 flex items-center justify-between gap-3 px-0.5">
            {/* Mobile Brand Mark */}
            <div
              onClick={() => navigate('/')}
              className="flex md:hidden items-center gap-2 shrink-0 cursor-pointer"
            >
              <div className="w-9 h-9 rounded-xl bg-[#F8E074] text-[#2B2D3A] flex items-center justify-center shadow-sm">
                <Check className="w-5 h-5 stroke-[3]" />
              </div>
              <span className="font-bold text-white text-base">DOIT</span>
            </div>

            {/* Search Input Bar */}
            <form
              onSubmit={handleSearch}
              className="hidden sm:flex flex-1 max-w-md glass-pill rounded-full px-4 py-2.5 items-center gap-2.5"
            >
              <Search className="w-4 h-4 text-white/65 shrink-0" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search tasks, plans..."
                className="flex-1 bg-transparent text-sm text-white placeholder:text-white/55 focus:outline-none min-w-0"
              />
            </form>

            {/* Right Controls: Theme Toggle, Mobile-Only PWA Install, Bell, User Avatar */}
            <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
              {/* Calm Light / Dark Mode Pill Toggle */}
              <button
                type="button"
                onClick={toggleTheme}
                title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
                className="glass-pill rounded-full p-1 flex items-center gap-1 cursor-pointer"
              >
                <span
                  className={`w-7 h-7 rounded-full flex items-center justify-center transition ${
                    theme === 'dark'
                      ? 'bg-white text-[#2F313E] shadow-sm'
                      : 'text-white/65'
                  }`}
                >
                  <Moon className="w-3.5 h-3.5" />
                </span>
                <span
                  className={`w-7 h-7 rounded-full flex items-center justify-center transition ${
                    theme === 'light'
                      ? 'bg-[#2F313E] text-[#F8E074] shadow-sm'
                      : 'text-white/65'
                  }`}
                >
                  <Sun className="w-3.5 h-3.5" />
                </span>
              </button>

              {!isInstalled && (
                <button
                  type="button"
                  onClick={() => void handleInstallClick()}
                  className="inline-flex md:hidden items-center gap-1.5 text-xs font-semibold px-3 py-2 rounded-full bg-white text-[#2F313E] hover:bg-[#F8E074] shadow-md transition cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Install</span>
                </button>
              )}

              {isDemoMode && (
                <span className="hidden lg:inline-flex items-center text-[11px] font-medium px-3 py-1.5 rounded-full bg-[#F8E074]/20 border border-[#F8E074]/35 text-[#F8E074]">
                  Preview
                </span>
              )}

              <button
                type="button"
                onClick={() => navigate('/tasks')}
                title="Reminders & notifications"
                className="relative w-10 h-10 rounded-full glass-pill flex items-center justify-center text-white/85 hover:bg-white/20 transition cursor-pointer"
              >
                <Bell className="w-4 h-4" />
                {reminders.length > 0 && (
                  <span className="absolute top-2 right-2.5 w-2 h-2 rounded-full bg-[#F8E074]" />
                )}
              </button>

              <div className="relative">
                <button
                  type="button"
                  onClick={() => setMenuOpen((o) => !o)}
                  className="flex items-center gap-1.5 glass-pill rounded-full p-1 pr-2.5 hover:bg-white/20 transition cursor-pointer"
                >
                  <div className="w-8 h-8 rounded-full bg-[#F8E074] text-[#2B2D3A] font-bold text-xs flex items-center justify-center shadow-sm">
                    {initials}
                  </div>
                  <ChevronDown className="w-3.5 h-3.5 text-white/75" />
                </button>

                {menuOpen && (
                  <>
                    <div
                      className="fixed inset-0 z-40"
                      onClick={() => setMenuOpen(false)}
                    />
                    <div
                      className={`absolute right-0 mt-2 w-48 rounded-2xl p-2 z-50 flex flex-col gap-1 backdrop-blur-xl border shadow-2xl ${
                        theme === 'light'
                          ? 'bg-white/95 border-slate-300/60'
                          : 'bg-[#2E303D]/95 border-white/20'
                      }`}
                    >
                      <div className="px-3 py-1.5 border-b border-white/15">
                        <p className="text-xs font-semibold text-white truncate">{displayName}</p>
                        <p className="text-[10px] text-white/60">DOIT Workspace</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setMenuOpen(false);
                          navigate('/settings');
                        }}
                        className="text-left text-xs text-white/90 hover:bg-white/15 rounded-xl px-3 py-2 transition cursor-pointer"
                      >
                        Settings
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setMenuOpen(false);
                          void signOut();
                        }}
                        className="text-left text-xs text-rose-200 hover:bg-rose-400/20 rounded-xl px-3 py-2 flex items-center gap-1.5 transition cursor-pointer"
                      >
                        <LogOut className="w-3.5 h-3.5" /> Logout
                      </button>
                    </div>
                  </>
                )}
              </div>
            </div>
          </header>

          {/* Active Route Canvas */}
          <main className="flex-1 min-w-0">
            <Outlet />
          </main>
        </div>

        {/* Fixed Floating Mobile Bottom Dock (PWA safe-area aware) */}
        <nav
          aria-label="Mobile Navigation"
          className="md:hidden fixed bottom-3 left-3 right-3 z-50 glass-pill rounded-full px-3 py-2 flex items-center justify-around shadow-2xl"
          style={{ marginBottom: 'env(safe-area-inset-bottom)' }}
        >
          {navItems.slice(0, 5).map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              title={label}
              className={({ isActive }) =>
                `w-11 h-11 rounded-full flex items-center justify-center transition active:scale-95 ${
                  isActive ? 'bg-white text-[#343644] shadow-md' : 'text-white/80'
                }`
              }
            >
              <Icon className="w-[19px] h-[19px]" />
            </NavLink>
          ))}
        </nav>
        {/* Manual PWA Install Guide Modal (iOS Safari / browsers without beforeinstallprompt) */}
        {showInstallGuide && (
          <div
            className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-end sm:items-center justify-center p-4"
            onClick={() => setShowInstallGuide(false)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="glass-panel rounded-[26px] p-5 w-full max-w-sm flex flex-col gap-3.5"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-white">Install DOIT-AI App</h3>
                <button
                  type="button"
                  onClick={() => setShowInstallGuide(false)}
                  className="w-8 h-8 rounded-full hover:bg-white/15 flex items-center justify-center text-white/75 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="text-xs text-white/80 leading-relaxed">
                {isIOS
                  ? 'On iPhone/iPad Safari: tap the Share button at the bottom of your screen, then choose "Add to Home Screen".'
                  : 'In your mobile browser menu (⋮), tap "Install app" or "Add to Home screen" to launch DOIT-AI like a native app.'}
              </p>
              <button
                type="button"
                onClick={() => setShowInstallGuide(false)}
                className="bg-white text-[#2F313E] hover:bg-[#F8E074] font-semibold text-xs py-2.5 rounded-full transition cursor-pointer"
              >
                Got it
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
