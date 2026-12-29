import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Plus,
  Mic,
  Send,
  Calendar,
  ArrowRight,
  Check,
  Play,
  X,
  CheckCircle2,
  Clock,
  Flame,
  CalendarCheck2,
  Target,
  BarChart3,
  Bot,
  Smile,
  GripVertical,
  LayoutGrid,
  RotateCcw,
  ArrowLeft,
  Maximize2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  useDailyProgress,
  useDoitMutations,
  useFocusSessions,
  usePlans,
  useTasks,
} from '../hooks/useDoitData';
import { ProductivityDetailModal } from '../components/ProductivityDetailModal';
import { FocusHeatmapWidget } from '../components/FocusHeatmapWidget';
import { FocusHeatmapModal } from '../components/FocusHeatmapModal';
import type { TaskPriority } from '../types/doit';

type WidgetId = 'assistant' | 'schedule' | 'current_plan' | 'productivity' | 'momentum' | 'heatmap';

const DEFAULT_WIDGET_ORDER: WidgetId[] = [
  'assistant',
  'schedule',
  'current_plan',
  'productivity',
  'momentum',
  'heatmap',
];

const WIDGET_COL_SPAN: Record<WidgetId, string> = {
  assistant: 'lg:col-span-5 xl:col-span-5',
  schedule: 'lg:col-span-7 xl:col-span-7',
  current_plan: 'lg:col-span-5 xl:col-span-4',
  productivity: 'lg:col-span-7 xl:col-span-5',
  momentum: 'lg:col-span-12 xl:col-span-3',
  heatmap: 'lg:col-span-12 xl:col-span-12',
};

const LAYOUT_STORAGE_KEY = 'doit_overview_layout_v2';

export const OverviewPage: React.FC = () => {
  const { displayName } = useAuth();
  const navigate = useNavigate();
  const { data: tasks = [] } = useTasks();
  const { data: plans = [] } = usePlans();
  const { data: progress } = useDailyProgress();
  const { data: sessions = [] } = useFocusSessions();
  const { createTask, updateTask } = useDoitMutations();

  const [input, setInput] = useState('');
  const [showAddModal, setShowAddModal] = useState(false);
  const [showProductivityModal, setShowProductivityModal] = useState(false);
  const [showHeatmapModal, setShowHeatmapModal] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newMinutes, setNewMinutes] = useState(30);
  const [newPriority, setNewPriority] = useState<TaskPriority>('medium');

  // Reorderable widget state (drag-and-drop + select-to-swap for desktop & mobile)
  const [widgetOrder, setWidgetOrder] = useState<WidgetId[]>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(LAYOUT_STORAGE_KEY) || 'null');
      if (
        Array.isArray(saved) &&
        saved.length === DEFAULT_WIDGET_ORDER.length &&
        DEFAULT_WIDGET_ORDER.every((id) => saved.includes(id))
      ) {
        return saved as WidgetId[];
      }
    } catch {
      // ignore invalid storage
    }
    return DEFAULT_WIDGET_ORDER;
  });
  const [arrangeMode, setArrangeMode] = useState(false);
  const [selectedWidget, setSelectedWidget] = useState<WidgetId | null>(null);
  const [draggedWidget, setDraggedWidget] = useState<WidgetId | null>(null);
  const [dragOverWidget, setDragOverWidget] = useState<WidgetId | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(LAYOUT_STORAGE_KEY, JSON.stringify(widgetOrder));
    } catch {
      // ignore storage errors
    }
  }, [widgetOrder]);

  const swapWidgets = (a: WidgetId, b: WidgetId) => {
    if (a === b) return;
    setWidgetOrder((prev) => {
      const next = [...prev];
      const idxA = next.indexOf(a);
      const idxB = next.indexOf(b);
      if (idxA === -1 || idxB === -1) return prev;
      [next[idxA], next[idxB]] = [next[idxB], next[idxA]];
      return next;
    });
  };

  const shiftWidget = (id: WidgetId, delta: -1 | 1) => {
    setWidgetOrder((prev) => {
      const idx = prev.indexOf(id);
      const target = idx + delta;
      if (idx === -1 || target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      [next[idx], next[target]] = [next[target], next[idx]];
      return next;
    });
  };

  const handleWidgetSelectInArrange = (id: WidgetId) => {
    if (!arrangeMode) return;
    if (!selectedWidget) {
      setSelectedWidget(id);
    } else if (selectedWidget === id) {
      setSelectedWidget(null);
    } else {
      swapWidgets(selectedWidget, id);
      setSelectedWidget(null);
    }
  };

  const activeTasks = tasks.filter((t) => t.status !== 'cancelled');
  const completedCount =
    progress?.completed_tasks ?? activeTasks.filter((t) => t.status === 'completed').length;
  const totalCount = progress?.total_tasks ?? activeTasks.length;
  const completionPct =
    progress?.completion_percentage ??
    (totalCount ? Math.round((completedCount / totalCount) * 100) : 0);
  const focusMinutes = progress?.focus_minutes ?? 0;
  const upcomingTasks = activeTasks.filter((t) => t.status !== 'completed');
  const inProgressTask =
    upcomingTasks.find((t) => t.status === 'in_progress') ?? upcomingTasks[0] ?? null;
  const pendingOthers = upcomingTasks.filter((t) => t.id !== inProgressTask?.id).slice(0, 2);

  const currentPlan = plans[0] ?? null;
  const planTotal = currentPlan?.tasks.length ?? 0;
  const planDone = currentPlan?.tasks.filter((t) => t.status === 'completed').length ?? 0;
  const planPct = planTotal ? Math.round((planDone / planTotal) * 100) : 0;
  const planNext = currentPlan?.tasks.find((t) => t.status !== 'completed') ?? null;

  const toggleComplete = (id: string, currentStatus: string) => {
    updateTask.mutate({
      id,
      patch: { status: currentStatus === 'completed' ? 'pending' : 'completed' },
    });
  };

  const handleQuickChat = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed) return;
    navigate(`/assistant?replan=${encodeURIComponent(trimmed)}`);
  };

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    await createTask.mutateAsync({
      title: newTitle.trim(),
      estimated_minutes: newMinutes,
      priority: newPriority,
    });
    setNewTitle('');
    setNewMinutes(30);
    setNewPriority('medium');
    setShowAddModal(false);
  };

  const getGreeting = () => {
    const hr = new Date().getHours();
    if (hr < 12) return 'Good Morning';
    if (hr < 17) return 'Good Afternoon';
    return 'Good Evening';
  };

  const statusMessage =
    completionPct >= 100 && totalCount > 0
      ? { headline: 'All done today!', sub: 'Amazing execution.' }
      : completionPct >= 40
        ? { headline: "You're on track!", sub: 'Keep going!' }
        : { headline: 'Start small!', sub: 'One focus block at a time.' };

  const renderWidget = (id: WidgetId) => {
    const isSelected = selectedWidget === id;
    const isDragOver = dragOverWidget === id && draggedWidget !== id;
    const idx = widgetOrder.indexOf(id);

    const wrapperProps = {
      draggable: arrangeMode,
      onDragStart: () => setDraggedWidget(id),
      onDragEnd: () => {
        setDraggedWidget(null);
        setDragOverWidget(null);
      },
      onDragOver: (e: React.DragEvent) => {
        if (!arrangeMode) return;
        e.preventDefault();
        setDragOverWidget(id);
      },
      onDrop: (e: React.DragEvent) => {
        e.preventDefault();
        if (draggedWidget && draggedWidget !== id) {
          swapWidgets(draggedWidget, id);
        }
        setDraggedWidget(null);
        setDragOverWidget(null);
      },
      onClick: () => {
        if (arrangeMode) handleWidgetSelectInArrange(id);
      },
    };

    const arrangeBar = arrangeMode ? (
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex items-center justify-between gap-2 pb-2.5 mb-2 border-b border-white/15 text-[11px]"
      >
        <button
          type="button"
          onClick={() => handleWidgetSelectInArrange(id)}
          className={`flex items-center gap-1.5 font-semibold cursor-grab active:cursor-grabbing ${
            isSelected ? 'text-[#F8E074]' : 'text-white/75'
          }`}
        >
          <GripVertical className="w-3.5 h-3.5" />
          {isSelected ? 'Selected — tap another to swap' : 'Drag or tap to select'}
        </button>
        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={idx === 0}
            onClick={() => shiftWidget(id, -1)}
            title="Move earlier"
            className="w-6 h-6 rounded-full bg-white/10 hover:bg-white/20 disabled:opacity-30 flex items-center justify-center text-white cursor-pointer"
          >
            <ArrowLeft className="w-3 h-3" />
          </button>
          <button
            type="button"
            disabled={idx === widgetOrder.length - 1}
            onClick={() => shiftWidget(id, 1)}
            title="Move later"
            className="w-6 h-6 rounded-full bg-white/10 hover:bg-white/20 disabled:opacity-30 flex items-center justify-center text-white cursor-pointer"
          >
            <ArrowRight className="w-3 h-3" />
          </button>
        </div>
      </div>
    ) : null;

    const ringClass = isSelected
      ? 'ring-2 ring-[#F8E074] scale-[1.01]'
      : isDragOver
        ? 'ring-2 ring-dashed ring-[#C8D6FA]'
        : arrangeMode
          ? 'ring-1 ring-white/25 cursor-pointer hover:ring-[#F8E074]/60'
          : '';

    if (id === 'assistant') {
      return (
        <div
          key={id}
          {...wrapperProps}
          className={`${WIDGET_COL_SPAN[id]} glass-panel rounded-[26px] p-5 flex flex-col justify-between gap-4 transition-all ${ringClass}`}
        >
          {arrangeBar}
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-white">DOIT Assistant</h2>
          </div>

          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-2xl bg-[#2F313E] border border-white/25 text-[#F8E074] flex items-center justify-center shrink-0 shadow-md">
              <Bot className="w-5 h-5" />
            </div>
            <div className="glass-inner rounded-2xl rounded-tl-sm px-4 py-3 text-sm text-white/90 leading-relaxed">
              Hi there! What would you like to accomplish today?
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() =>
                !arrangeMode &&
                navigate(
                  `/assistant?replan=${encodeURIComponent(
                    'Help me plan my day with realistic time blocks.'
                  )}`
                )
              }
              className="text-xs font-medium text-white/90 bg-white/10 hover:bg-white/20 border border-white/15 px-3.5 py-2 rounded-full transition cursor-pointer"
            >
              Plan my day
            </button>
            <button
              type="button"
              onClick={() => !arrangeMode && setShowAddModal(true)}
              className="text-xs font-medium text-white/90 bg-white/10 hover:bg-white/20 border border-white/15 px-3.5 py-2 rounded-full transition cursor-pointer"
            >
              Create a task
            </button>
            <button
              type="button"
              onClick={() => !arrangeMode && navigate('/focus')}
              className="text-xs font-medium text-[#2B2D3A] bg-[#F8E074] hover:brightness-105 px-3.5 py-2 rounded-full transition cursor-pointer"
            >
              Start Focus
            </button>
          </div>

          <form
            onSubmit={handleQuickChat}
            className="flex items-center gap-2 rounded-full border border-white/20 bg-[#3B3D4B]/70 px-3.5 py-2"
          >
            <button
              type="button"
              onClick={() => !arrangeMode && navigate('/assistant')}
              title="Speak with Sarvam Saaras v4"
              className="w-8 h-8 rounded-full flex items-center justify-center text-white/75 hover:text-[#F8E074] transition cursor-pointer shrink-0"
            >
              <Mic className="w-4 h-4" />
            </button>
            <input
              type="text"
              disabled={arrangeMode}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Type or speak..."
              className="flex-1 bg-transparent text-sm text-white placeholder:text-white/55 focus:outline-none min-w-0"
            />
            <button
              type="submit"
              disabled={arrangeMode}
              title="Send to DOIT"
              className="w-8 h-8 rounded-full bg-white text-[#2F313E] hover:bg-[#F8E074] flex items-center justify-center transition cursor-pointer shrink-0"
            >
              <Send className="w-3.5 h-3.5" />
            </button>
          </form>
        </div>
      );
    }

    if (id === 'schedule') {
      return (
        <div
          key={id}
          {...wrapperProps}
          className={`${WIDGET_COL_SPAN[id]} glass-panel rounded-[26px] p-5 flex flex-col gap-4 transition-all ${ringClass}`}
        >
          {arrangeBar}
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Calendar className="w-4 h-4 text-[#C8D6FA]" />
              <h2 className="text-base font-semibold text-white">Today&apos;s Schedule</h2>
            </div>
            <button
              type="button"
              onClick={() => !arrangeMode && navigate('/tasks')}
              className="text-xs font-medium text-white/75 hover:text-white flex items-center gap-1 transition cursor-pointer"
            >
              View All <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {upcomingTasks.length === 0 ? (
            <div className="glass-inner rounded-2xl p-8 text-center text-sm text-white/65 my-auto">
              All caught up! Add a task or ask DOIT to plan your next sprint.
            </div>
          ) : (
            <div className="relative pl-6 flex flex-col gap-3">
              <div className="absolute left-[9px] top-4 bottom-4 w-[2px] bg-white/15" />

              {inProgressTask && (
                <div className="relative">
                  <span className="absolute -left-[22px] top-1/2 -translate-y-1/2 w-3.5 h-3.5 rounded-full bg-[#F8E074] ring-4 ring-[#F8E074]/20" />
                  <div className="rounded-2xl bg-[#F8E074]/18 border border-[#F8E074]/35 px-4 py-3.5 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-9 h-9 rounded-xl bg-[#F8E074] text-[#2B2D3A] flex items-center justify-center shrink-0">
                        <Play className="w-4 h-4 fill-current ml-0.5" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-[11px] font-semibold text-[#F8E074]">
                          {inProgressTask.status === 'in_progress' ? 'In Progress' : 'Up Next'} ·{' '}
                          {inProgressTask.estimated_minutes} min
                        </p>
                        <p className="text-sm font-semibold text-white truncate">
                          {inProgressTask.title}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => !arrangeMode && navigate(`/focus?taskId=${inProgressTask.id}`)}
                      className="bg-white text-[#2F313E] hover:bg-[#F8E074] font-semibold text-xs px-4 py-2 rounded-full flex items-center gap-1.5 transition shrink-0 cursor-pointer"
                    >
                      Continue <Play className="w-3 h-3 fill-current" />
                    </button>
                  </div>
                </div>
              )}

              {pendingOthers.map((task) => (
                <div key={task.id} className="relative">
                  <span className="absolute -left-[20px] top-1/2 -translate-y-1/2 w-2.5 h-2.5 rounded-full bg-white/45" />
                  <div className="glass-inner rounded-2xl px-4 py-3.5 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <button
                        type="button"
                        onClick={() => !arrangeMode && toggleComplete(task.id, task.status)}
                        title="Mark completed"
                        className="w-6 h-6 rounded-full border border-white/30 hover:border-[#F8E074] hover:text-[#F8E074] text-transparent flex items-center justify-center transition shrink-0 cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                      <div className="min-w-0">
                        <p className="text-[11px] text-white/55 capitalize">{task.status}</p>
                        <p className="text-sm font-medium text-white truncate">{task.title}</p>
                      </div>
                    </div>
                    <span className="flex items-center gap-1 text-xs text-white/70 shrink-0">
                      <Clock className="w-3.5 h-3.5" /> {task.estimated_minutes} min
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      );
    }

    if (id === 'current_plan') {
      return (
        <div
          key={id}
          {...wrapperProps}
          className={`${WIDGET_COL_SPAN[id]} glass-panel rounded-[26px] p-5 flex flex-col justify-between gap-4 transition-all ${ringClass}`}
        >
          {arrangeBar}
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Target className="w-4 h-4 text-[#F8E074]" />
              <h2 className="text-base font-semibold text-white">My Current Plan</h2>
            </div>
            <button
              type="button"
              onClick={() => !arrangeMode && navigate('/plans')}
              className="text-xs font-medium text-white/70 hover:text-white flex items-center gap-1 transition cursor-pointer"
            >
              View Plan <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {currentPlan ? (
            <>
              <div>
                <p className="text-sm font-semibold text-white">{currentPlan.title}</p>
                <div className="flex items-center gap-3 mt-3">
                  <div className="flex-1 h-2 rounded-full bg-white/15 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#F8E074] transition-all"
                      style={{ width: `${planPct}%` }}
                    />
                  </div>
                  <span className="text-xs font-semibold text-white/80 shrink-0">
                    {planDone}/{planTotal} tasks
                  </span>
                </div>
              </div>
              <p className="text-xs text-white/70 truncate">
                {planNext
                  ? `Next: ${planNext.title} · ${planNext.estimated_minutes} min`
                  : 'Plan completed!'}
              </p>
            </>
          ) : (
            <div className="text-xs text-white/65 py-4">
              No active plan yet. Ask DOIT Assistant to generate one!
            </div>
          )}
        </div>
      );
    }

    if (id === 'productivity') {
      return (
        <div
          key={id}
          {...wrapperProps}
          onClick={() => {
            if (arrangeMode) {
              handleWidgetSelectInArrange(id);
            } else {
              setShowProductivityModal(true);
            }
          }}
          className={`${WIDGET_COL_SPAN[id]} glass-panel rounded-[26px] p-5 flex flex-col justify-between gap-3 transition-all cursor-pointer hover:bg-white/10 group ${ringClass}`}
        >
          {arrangeBar}
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-[#C8D6FA]" />
              <h2 className="text-base font-semibold text-white">Productivity Overview</h2>
            </div>
            <span className="inline-flex items-center gap-1.5 text-[11px] font-medium px-3 py-1 rounded-full glass-pill text-white/85 group-hover:bg-white group-hover:text-[#2F313E] transition">
              <Maximize2 className="w-3 h-3" /> Details
            </span>
          </div>

          <div className="glass-inner rounded-2xl p-3.5 relative">
            <div className="absolute top-3 left-[58%] -translate-x-1/2 bg-white text-[#2B2D3A] text-[10px] font-bold px-2.5 py-0.5 rounded-full shadow">
              {focusMinutes}m · {Math.round(completionPct)}%
            </div>
            <svg viewBox="0 0 360 95" className="w-full h-[95px]" fill="none">
              <defs>
                <linearGradient id="overviewGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#F8E074" stopOpacity="0.3" />
                  <stop offset="100%" stopColor="#F8E074" stopOpacity="0" />
                </linearGradient>
              </defs>
              <line x1="0" y1="20" x2="360" y2="20" stroke="rgba(255,255,255,0.08)" />
              <line x1="0" y1="52" x2="360" y2="52" stroke="rgba(255,255,255,0.08)" />
              <line x1="0" y1="84" x2="360" y2="84" stroke="rgba(255,255,255,0.08)" />
              <path
                d="M 12 72 C 45 50, 70 42, 105 56 C 140 68, 172 34, 210 34 C 248 34, 278 62, 308 46 C 328 36, 342 26, 350 22 L 350 92 L 12 92 Z"
                fill="url(#overviewGrad)"
              />
              <path
                d="M 12 72 C 45 50, 70 42, 105 56 C 140 68, 172 34, 210 34 C 248 34, 278 62, 308 46 C 328 36, 342 26, 350 22"
                stroke="#F8E074"
                strokeWidth="2.4"
                strokeLinecap="round"
              />
              <circle cx="210" cy="34" r="4.5" fill="#F8E074" stroke="#ffffff" strokeWidth="2" />
              <circle cx="105" cy="56" r="3" fill="#464854" stroke="#F8E074" strokeWidth="2" />
              <circle cx="308" cy="46" r="3" fill="#464854" stroke="#F8E074" strokeWidth="2" />
            </svg>
            <div className="flex justify-between text-[10px] text-white/55 px-1">
              <span>Mon</span>
              <span>Tue</span>
              <span>Wed</span>
              <span className="text-[#F8E074] font-semibold">Thu</span>
              <span>Fri</span>
              <span>Sat</span>
              <span>Sun</span>
            </div>
          </div>
          <p className="text-[11px] text-white/55 text-center">
            Click to inspect every minute of your {sessions.length} focus session(s)
          </p>
        </div>
      );
    }

    if (id === 'heatmap') {
      return (
        <div
          key={id}
          {...wrapperProps}
          className={`${WIDGET_COL_SPAN[id]} glass-panel rounded-[26px] p-5 flex flex-col gap-3 transition-all ${ringClass}`}
        >
          {arrangeBar}
          <FocusHeatmapWidget
            sessions={sessions}
            arrangeMode={arrangeMode}
            onExpand={() => setShowHeatmapModal(true)}
          />
        </div>
      );
    }

    // momentum
    return (
      <div
        key={id}
        {...wrapperProps}
        className={`${WIDGET_COL_SPAN[id]} glass-panel rounded-[26px] p-5 flex flex-col justify-center items-center text-center gap-2.5 bg-gradient-to-br from-[#F8E074]/18 to-transparent transition-all ${ringClass}`}
      >
        {arrangeBar && <div className="w-full">{arrangeBar}</div>}
        <div className="w-11 h-11 rounded-full bg-[#F8E074]/25 text-[#F8E074] flex items-center justify-center">
          <Smile className="w-6 h-6" />
        </div>
        <h3 className="text-lg font-bold text-white leading-snug">{statusMessage.headline}</h3>
        <p className="text-xs text-white/75">{statusMessage.sub}</p>
      </div>
    );
  };

  return (
    <div className="flex flex-col gap-5">
      {/* Greeting Row + Arrange Widgets & New Task CTAs */}
      <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 px-0.5">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
            {getGreeting()}, {displayName}!
          </h1>
          <p className="text-white/75 mt-0.5 text-sm">
            Turn your intentions into action today.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {arrangeMode && (
            <button
              type="button"
              onClick={() => {
                setWidgetOrder(DEFAULT_WIDGET_ORDER);
                setSelectedWidget(null);
              }}
              className="glass-pill text-white/85 hover:bg-white/20 text-xs font-medium px-3.5 py-2.5 rounded-full flex items-center gap-1.5 transition cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Reset
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setArrangeMode((m) => !m);
              setSelectedWidget(null);
            }}
            className={`text-xs font-semibold px-4 py-2.5 rounded-full flex items-center gap-1.5 transition cursor-pointer ${
              arrangeMode
                ? 'bg-[#F8E074] text-[#2B2D3A] shadow-md'
                : 'glass-pill text-white/90 hover:bg-white/20'
            }`}
          >
            <LayoutGrid className="w-3.5 h-3.5" />
            {arrangeMode ? 'Done Arranging' : 'Arrange Widgets'}
          </button>
          <button
            type="button"
            onClick={() => navigate('/assistant')}
            className="bg-white text-[#2F313E] hover:bg-[#F8E074] transition font-semibold text-sm px-5 py-2.5 rounded-full shadow-lg flex items-center gap-2 cursor-pointer"
          >
            <Plus className="w-4 h-4 stroke-[2.5]" />
            New Task
          </button>
        </div>
      </section>

      {arrangeMode && (
        <div className="glass-inner rounded-2xl px-4 py-2.5 text-xs text-[#F8E074] flex items-center justify-between gap-2">
          <span>
            Customize mode active: <strong>drag any widget</strong> onto another,{' '}
            <strong>click two widgets to swap</strong>, or use the ← / → arrows. Your layout saves automatically.
          </span>
        </div>
      )}

      {/* Row 1: 4-Column KPI Stat Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="glass-panel rounded-[24px] p-4 flex flex-col justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-[#F8E074]/20 text-[#F8E074] flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-xl sm:text-2xl font-bold text-white leading-tight">
                {completedCount} / {totalCount}
              </p>
              <p className="text-xs text-white/65 truncate">Tasks Completed</p>
            </div>
          </div>
          <div className="w-full h-1.5 rounded-full bg-white/15 overflow-hidden">
            <div
              className="h-full rounded-full bg-[#F8E074] transition-all"
              style={{ width: `${completionPct}%` }}
            />
          </div>
        </div>

        <div
          onClick={() => setShowProductivityModal(true)}
          className="glass-panel rounded-[24px] p-4 flex flex-col justify-between gap-3 cursor-pointer hover:bg-white/10 transition"
        >
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-[#C8D6FA]/20 text-[#C8D6FA] flex items-center justify-center shrink-0">
              <Clock className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-xl sm:text-2xl font-bold text-white leading-tight">
                {focusMinutes} min
              </p>
              <p className="text-xs text-white/65 truncate">Focus Time</p>
            </div>
          </div>
          <svg viewBox="0 0 120 18" className="w-full h-4" fill="none">
            <path
              d="M 2 14 C 20 12, 30 6, 48 10 C 66 14, 82 5, 118 3"
              stroke="#C8D6FA"
              strokeWidth="2"
              strokeLinecap="round"
            />
          </svg>
        </div>

        <div className="glass-panel rounded-[24px] p-4 flex flex-col justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-amber-400/20 text-[#F8E074] flex items-center justify-center shrink-0">
              <Flame className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-xl sm:text-2xl font-bold text-white leading-tight">
                {Math.round(completionPct)}%
              </p>
              <p className="text-xs text-white/65 truncate">Daily Progress</p>
            </div>
          </div>
          <div className="w-full h-1.5 rounded-full bg-white/15 overflow-hidden">
            <div
              className="h-full rounded-full bg-[#F8E074] transition-all"
              style={{ width: `${completionPct}%` }}
            />
          </div>
        </div>

        <div
          onClick={() => navigate('/tasks')}
          className="glass-panel rounded-[24px] p-4 flex flex-col justify-between gap-3 cursor-pointer hover:bg-white/10 transition"
        >
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-white/15 text-white flex items-center justify-center shrink-0">
              <CalendarCheck2 className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-xl sm:text-2xl font-bold text-white leading-tight">
                {upcomingTasks.length}
              </p>
              <p className="text-xs text-white/65 truncate">Upcoming Today</p>
            </div>
          </div>
          <span className="text-[11px] text-white/55">
            {upcomingTasks.length === 0 ? 'Clear schedule' : 'Tap to view tasks →'}
          </span>
        </div>
      </section>

      {/* Rearrangeable Bento Grid */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {widgetOrder.map((widgetId) => renderWidget(widgetId))}
      </section>

      {/* Detailed Productivity Analytics Modal */}
      <ProductivityDetailModal
        open={showProductivityModal}
        onClose={() => setShowProductivityModal(false)}
        sessions={sessions}
        progress={progress}
      />

      {/* Expanded Month-by-Month Focus Streak Heatmap Modal */}
      <FocusHeatmapModal
        open={showHeatmapModal}
        onClose={() => setShowHeatmapModal(false)}
        sessions={sessions}
      />

      {/* Quick Add Task Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="glass-panel rounded-[26px] p-6 w-full max-w-md flex flex-col gap-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-white">New Task</h3>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="w-8 h-8 rounded-full hover:bg-white/10 flex items-center justify-center text-white/75 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateTask} className="flex flex-col gap-3.5">
              <input
                type="text"
                required
                autoFocus
                placeholder="What do you want to finish?"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                className="glass-inner rounded-2xl px-4 py-3 text-sm text-white placeholder:text-white/50 focus:outline-none"
              />

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-white/65 block mb-1">Duration (min)</label>
                  <input
                    type="number"
                    min={5}
                    max={480}
                    value={newMinutes}
                    onChange={(e) => setNewMinutes(Number(e.target.value) || 30)}
                    className="w-full glass-inner rounded-xl px-3 py-2.5 text-sm text-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="text-xs text-white/65 block mb-1">Priority</label>
                  <select
                    value={newPriority}
                    onChange={(e) => setNewPriority(e.target.value as TaskPriority)}
                    className="w-full bg-[#3A3C4A] border border-white/15 rounded-xl px-3 py-2.5 text-sm text-white focus:outline-none"
                  >
                    <option value="high">High</option>
                    <option value="medium">Medium</option>
                    <option value="low">Low</option>
                  </select>
                </div>
              </div>

              <button
                type="submit"
                disabled={createTask.isPending}
                className="mt-1 bg-white text-[#2F313E] hover:bg-[#F8E074] font-semibold text-sm py-3 rounded-full transition cursor-pointer"
              >
                {createTask.isPending ? 'Adding...' : 'Create Task'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
