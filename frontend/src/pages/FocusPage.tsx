import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Play,
  Pause,
  CheckCircle2,
  AlertTriangle,
  X,
  Gauge,
  Mic,
  MicOff,
  Maximize2,
  Minimize2,
  Plus,
  Minus,
  Bot,
  Volume2,
  VolumeX,
  Sparkles,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { usePreferences } from '../context/PreferencesContext';
import { doitApi } from '../lib/doitApi';
import { useActiveFocus, useDoitMutations, usePlans, useTasks } from '../hooks/useDoitData';
import { useVoice } from '../hooks/useVoice';
import { FocusExpertPanel, type FocusCelebration } from '../components/FocusExpertPanel';
import type { PrismBlockerTriage } from '../types/doit';

export const FocusPage: React.FC = () => {
  const navigate = useNavigate();
  const { isDemoMode } = useAuth();
  const { language, coachPersona } = usePreferences();
  const [searchParams, setSearchParams] = useSearchParams();
  const { data: tasks = [] } = useTasks();
  const { data: plans = [] } = usePlans();
  const { data: activeSession } = useActiveFocus();
  const { startFocus, finishFocus } = useDoitMutations();

  const unfinishedTasks = useMemo(
    () => tasks.filter((t) => t.status !== 'completed' && t.status !== 'cancelled'),
    [tasks]
  );

  const queryTaskId = searchParams.get('taskId');
  const arrivedReady = searchParams.get('ready') === '1';
  const [selectedTaskId, setSelectedTaskId] = useState<string>('');
  const [paused, setPaused] = useState(arrivedReady);
  const [voiceFeedback, setVoiceFeedback] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [extraMinutes, setExtraMinutes] = useState(0);

  // Immersive Fullscreen + Entry / Exit Bot Popups
  const [immersiveMode, setImmersiveMode] = useState(false);
  const [showEntryModal, setShowEntryModal] = useState(true);
  const [showExitConfirmModal, setShowExitConfirmModal] = useState(false);
  const intentionalExitRef = useRef(false);
  const immersiveRef = useRef(false);
  immersiveRef.current = immersiveMode;

  // Blocker Triage & Completion Celebration
  const [showBlockerModal, setShowBlockerModal] = useState(false);
  const [blockerNote, setBlockerNote] = useState('');
  const [triaging, setTriaging] = useState(false);
  const [triageResult, setTriageResult] = useState<PrismBlockerTriage | null>(null);
  const [celebration, setCelebration] = useState<FocusCelebration | null>(null);
  const [isCelebrating, setIsCelebrating] = useState(false);

  const activeTask = useMemo(() => {
    if (activeSession?.task_id) {
      return tasks.find((t) => t.id === activeSession.task_id) ?? unfinishedTasks[0] ?? null;
    }
    const candidateId = selectedTaskId || queryTaskId;
    if (candidateId) {
      const found = unfinishedTasks.find((t) => t.id === candidateId);
      if (found) return found;
    }
    return unfinishedTasks[0] ?? null;
  }, [activeSession, selectedTaskId, queryTaskId, tasks, unfinishedTasks]);

  // Reset extra minutes when switching to a different task
  useEffect(() => {
    setExtraMinutes(0);
  }, [activeTask?.id]);

  const activePlanGoal = useMemo(() => {
    if (!activeTask?.plan_id) return '';
    return plans.find((p) => p.id === activeTask.plan_id)?.goal ?? '';
  }, [activeTask, plans]);

  useEffect(() => {
    if (!activeSession || paused) return;
    const interval = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(interval);
  }, [activeSession, paused]);

  const basePlannedMinutes = activeSession?.planned_minutes ?? activeTask?.estimated_minutes ?? 25;
  const plannedMinutes = Math.min(240, Math.max(5, basePlannedMinutes + extraMinutes));

  const elapsedSeconds = useMemo(() => {
    if (!activeSession) return 0;
    const startedMs = new Date(activeSession.started_at).getTime();
    return Math.max(0, Math.floor((nowMs - startedMs) / 1000));
  }, [activeSession, nowMs]);

  const elapsedMinutes = Math.floor(elapsedSeconds / 60);

  const sessionStatus: 'ready' | 'running' | 'paused' = !activeSession
    ? 'ready'
    : paused
      ? 'paused'
      : 'running';

  const nextTask = useMemo(() => {
    if (!activeTask) return null;
    return unfinishedTasks.find((t) => t.id !== activeTask.id) ?? null;
  }, [activeTask, unfinishedTasks]);

  const totalSeconds = plannedMinutes * 60;
  const secondsLeft = Math.max(0, totalSeconds - elapsedSeconds);
  const progressRatio = totalSeconds > 0 ? Math.min(1, elapsedSeconds / totalSeconds) : 0;

  const mins = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const secs = String(secondsLeft % 60).padStart(2, '0');
  const remainingMinutesRounded = Math.max(1, Math.ceil(secondsLeft / 60));

  // Voice command control + Topic Expert Bot speech
  const { isRecording, isTranscribing, isSpeaking, startRecording, stopRecording, speak, stopSpeaking } =
    useVoice({
      language,
      coachPersona,
      isDemoMode,
      onTranscript: (text) => {
        const lower = text.toLowerCase();
        setVoiceFeedback(`Heard: "${text}"`);
        if (/\b(start|begin|resume|go|shuru|chalo|chal|सुरू|शुरू)\b/i.test(lower)) {
          if (!activeSession) {
            void handleStart();
          } else {
            setPaused(false);
          }
        } else if (/\b(pause|stop|hold|ruk|रोको|थांब)\b/i.test(lower)) {
          setPaused(true);
        }
      },
    });

  // Build encouraging anti-procrastination prompt spoken by Topic Expert Bot on Esc
  const exitPromptText = useMemo(() => {
    const title = activeTask?.title || 'your current task';
    if (language === 'hinglish' || language === 'hi-IN') {
      return `Kya aap sach mein "${title}" chhodna chahte hain? Come on, complete kar lo — bas ${remainingMinutesRounded} minute bache hain! Hum saath mein finish karenge.`;
    }
    if (language === 'mr-IN') {
      return `तुम्हाला खरंच "${title}" अर्धवट सोडायचं आहे का? चला, पूर्ण करूया — फक्त ${remainingMinutesRounded} मिनिटे उरली आहेत!`;
    }
    return `Are you sure you want to quit "${title}"? Come on, complete it — you only have ${remainingMinutesRounded} minutes left! Let's finish it together.`;
  }, [activeTask?.title, language, remainingMinutesRounded]);

  const enterFullScreenFocus = useCallback(async () => {
    intentionalExitRef.current = false;
    setShowEntryModal(false);
    setShowExitConfirmModal(false);
    setImmersiveMode(true);
    try {
      if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen();
      }
    } catch {
      // Browser may decline fullscreen in some environments; immersive overlay still activates
    }
  }, []);

  const triggerExitPrompt = useCallback(() => {
    setShowExitConfirmModal(true);
    void speak(exitPromptText);
  }, [exitPromptText, speak]);

  const confirmExitFocusMode = useCallback(async () => {
    intentionalExitRef.current = true;
    stopSpeaking();
    setShowExitConfirmModal(false);
    setImmersiveMode(false);
    if (activeSession) setPaused(true);
    try {
      if (document.fullscreenElement && document.exitFullscreen) {
        await document.exitFullscreen();
      }
    } catch {
      // ignore
    }
  }, [activeSession, stopSpeaking]);

  // Listen for Esc (both native fullscreenchange exit AND keydown Escape in immersive mode)
  useEffect(() => {
    const handleFullscreenChange = () => {
      if (!document.fullscreenElement && immersiveRef.current && !intentionalExitRef.current) {
        triggerExitPrompt();
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && immersiveRef.current && !showExitConfirmModal) {
        e.preventDefault();
        triggerExitPrompt();
      }
    };

    document.addEventListener('fullscreenchange', handleFullscreenChange);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [showExitConfirmModal, triggerExitPrompt]);

  // Exit fullscreen cleanly if user navigates away from FocusPage
  useEffect(() => {
    return () => {
      intentionalExitRef.current = true;
      stopSpeaking();
      if (document.fullscreenElement && document.exitFullscreen) {
        void document.exitFullscreen().catch(() => {});
      }
    };
  }, [stopSpeaking]);

  const handleAdjustTime = async (deltaMinutes: number) => {
    if (!activeTask) return;
    const nextPlanned = Math.min(240, Math.max(5, plannedMinutes + deltaMinutes));
    const appliedDelta = nextPlanned - plannedMinutes;
    if (appliedDelta === 0) return;

    setExtraMinutes((prev) => prev + appliedDelta);
    if (!isDemoMode) {
      try {
        await doitApi.updateTask(activeTask.id, { estimated_minutes: nextPlanned });
      } catch {
        // local timer already updated
      }
    }
  };

  const handleStart = async () => {
    if (!activeTask) return;
    setPaused(false);
    setCelebration(null);
    setNowMs(Date.now());
    await startFocus.mutateAsync({
      task_id: activeTask.id,
      planned_minutes: plannedMinutes,
    });
  };

  const handleComplete = async () => {
    if (!activeSession || !activeTask) return;
    const completedTitle = activeTask.title;
    const completedPlanned = plannedMinutes;
    const fallbackActual = Math.max(1, elapsedMinutes);
    const remainingCount = Math.max(0, unfinishedTasks.length - 1);
    const upcomingTask = nextTask;
    const upcomingTitle = upcomingTask?.title ?? '';

    // Instantly auto-advance Focus Mode & Topic Expert to the next task (0ms UI lag!)
    setExtraMinutes(0);
    setPaused(true);
    setSelectedTaskId(upcomingTask?.id ?? '');
    if (queryTaskId) {
      setSearchParams({}, { replace: true });
    }

    // Finish session and trigger spoken celebration concurrently
    const finishPromise = finishFocus.mutateAsync({
      sessionId: activeSession.id,
      markTaskCompleted: true,
    });

    setIsCelebrating(true);
    try {
      const finished = await finishPromise;
      const actualMinutes = Math.max(1, finished?.actual_minutes || fallbackActual);

      if (isDemoMode) {
        setCelebration({
          taskTitle: completedTitle,
          message: `Awesome job! You focused for ${actualMinutes} minutes and finished "${completedTitle}".`,
          actualMinutes,
          plannedMinutes: completedPlanned,
        });
      } else {
        const res = await doitApi.celebrateFocusTask({
          task_title: completedTitle,
          planned_minutes: completedPlanned,
          actual_minutes: actualMinutes,
          next_task_title: upcomingTitle,
          remaining_tasks_count: remainingCount,
          language,
          coach_persona: coachPersona,
          include_audio: true,
        });
        setCelebration({
          taskTitle: completedTitle,
          message: res.message,
          actualMinutes: res.actual_minutes,
          plannedMinutes: res.planned_minutes,
          audioBase64: res.audio_base64,
          contentType: res.content_type,
        });
      }
    } catch {
      setCelebration({
        taskTitle: completedTitle,
        message: `Great work! You stayed focused for ${fallbackActual} minutes and completed "${completedTitle}".`,
        actualMinutes: fallbackActual,
        plannedMinutes: completedPlanned,
      });
    } finally {
      setIsCelebrating(false);
    }
  };

  const handleDiagnoseWithPrism = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!blockerNote.trim() || !activeTask) return;
    setTriaging(true);
    try {
      if (isDemoMode) {
        await new Promise((r) => setTimeout(r, 350));
        setTriageResult({
          model: 'sarvam-prism',
          blocker_category: 'task_complexity',
          blocker_probability: 0.91,
          needs_replan: true,
          needs_replan_probability: 0.94,
          urgency_label: 'high',
          urgency_score: 2.3,
          suggested_action:
            'Break this task into 2–3 smaller sub-steps with DOIT and tackle only the easiest one next.',
        });
        return;
      }

      const res = await doitApi.triageBlocker({
        task_title: activeTask.title,
        blocker_note: blockerNote.trim(),
      });
      setTriageResult(res);
    } finally {
      setTriaging(false);
    }
  };

  const handleProceedToReplan = async () => {
    await confirmExitFocusMode();
    if (activeSession) {
      await finishFocus.mutateAsync({
        sessionId: activeSession.id,
        markTaskBlocked: true,
      });
    }
    const diag = triageResult
      ? `Sarvam Prism diagnosed blocker: ${triageResult.blocker_category} (${Math.round(
          triageResult.blocker_probability * 100
        )}% confidence, urgency: ${triageResult.urgency_label}). `
      : '';
    const prompt = `${diag}I got blocked on "${activeTask?.title ?? 'my current task'}": "${blockerNote.trim()}". Please break it down and replan my remaining tasks.`;
    setShowBlockerModal(false);
    setTriageResult(null);
    setBlockerNote('');
    navigate(`/assistant?replan=${encodeURIComponent(prompt)}`);
  };

  const showSidePanel = Boolean(activeTask || celebration || isCelebrating);

  // SVG progress ring math
  const ringSize = 276;
  const strokeWidth = 8;
  const radius = (ringSize - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - progressRatio);

  const wrapperClasses = immersiveMode
    ? 'fixed inset-0 z-40 overflow-y-auto p-4 sm:p-8 flex flex-col justify-center bg-[#5f6277]/95 backdrop-blur-2xl'
    : '';

  return (
    <div className={wrapperClasses}>
      {/* Immersive Full-Screen Top Bar */}
      {immersiveMode && (
        <div className="max-w-[1440px] w-full mx-auto flex items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-2.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#F8E074] animate-pulse" />
            <span className="text-xs font-semibold uppercase tracking-widest text-white/85">
              Immersive Focus Mode · Press Esc to Exit
            </span>
          </div>
          <button
            type="button"
            onClick={triggerExitPrompt}
            className="glass-pill px-4 py-2 rounded-full text-xs font-semibold text-white hover:bg-white/20 flex items-center gap-1.5 transition cursor-pointer"
          >
            <Minimize2 className="w-3.5 h-3.5" /> Exit Focus
          </button>
        </div>
      )}

      <div
        className={`grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch ${
          immersiveMode ? 'max-w-[1440px] w-full mx-auto flex-1' : ''
        }`}
      >
        <div
          className={`${
            showSidePanel ? 'order-1 xl:order-2 xl:col-span-7' : 'xl:col-span-12'
          } glass-panel rounded-[28px] p-6 sm:p-10 flex flex-col items-center justify-center text-center min-h-[560px] gap-5 relative overflow-hidden`}
        >
          {/* Top Status + Fullscreen Trigger */}
          <div className="w-full flex items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-widest px-3.5 py-1.5 rounded-full bg-[#F8E074]/20 text-[#F8E074]">
              Focus Mode · Single-Task Sanctuary
            </span>
            {!immersiveMode && activeTask && (
              <button
                type="button"
                onClick={() => void enterFullScreenFocus()}
                className="glass-pill px-3.5 py-1.5 rounded-full text-xs font-semibold text-white/90 hover:bg-white/20 flex items-center gap-1.5 transition cursor-pointer"
              >
                <Maximize2 className="w-3.5 h-3.5 text-[#F8E074]" /> Full Screen
              </button>
            )}
          </div>

          {arrivedReady && (!activeSession || paused) && activeTask && (
            <div className="glass-inner rounded-2xl px-4 py-2.5 text-xs text-[#F8E074] max-w-md">
              Your plan is ready! Timer is paused — press <strong>Start Focus</strong> or tap the
              mic and say <strong>&ldquo;Start&rdquo;</strong> /{' '}
              <strong>&ldquo;Shuru karo&rdquo;</strong>.
            </div>
          )}

          {voiceFeedback && <span className="text-xs text-white/75">{voiceFeedback}</span>}

          {!activeSession && unfinishedTasks.length > 0 && (
            <select
              value={activeTask?.id ?? ''}
              onChange={(e) => setSelectedTaskId(e.target.value)}
              className="bg-[#343644] text-white text-sm rounded-full px-4 py-2.5 border border-white/15 focus:outline-none max-w-md w-full"
            >
              {unfinishedTasks.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title} ({t.estimated_minutes}m)
                </option>
              ))}
            </select>
          )}

          <div>
            <h1 className="text-2xl sm:text-4xl font-bold text-white tracking-tight">
              {activeTask ? activeTask.title : 'All tasks completed!'}
            </h1>
            {activeTask && (
              <p className="text-sm text-white/70 mt-1.5">
                {plannedMinutes} min target · {elapsedMinutes} min focused · {activeTask.priority}{' '}
                priority
              </p>
            )}
          </div>

          {/* Immersive SVG Progress Countdown Dial */}
          <div className="relative flex items-center justify-center my-1">
            {sessionStatus === 'running' && (
              <div className="absolute inset-0 rounded-full bg-[#F8E074]/15 blur-2xl animate-pulse pointer-events-none" />
            )}
            <svg width={ringSize} height={ringSize} className="-rotate-90 drop-shadow-xl">
              <circle
                cx={ringSize / 2}
                cy={ringSize / 2}
                r={radius}
                fill="rgba(47, 49, 62, 0.45)"
                stroke="rgba(255,255,255,0.14)"
                strokeWidth={strokeWidth}
              />
              <circle
                cx={ringSize / 2}
                cy={ringSize / 2}
                r={radius}
                fill="none"
                stroke="#F8E074"
                strokeWidth={strokeWidth}
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={dashOffset}
                className="transition-all duration-700"
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-5xl sm:text-6xl font-bold tracking-tight text-white tabular-nums">
                {mins}:{secs}
              </span>
              <span className="text-xs text-white/65 mt-2">
                {activeSession
                  ? paused
                    ? 'Paused'
                    : 'Deep focus active'
                  : 'Ready when you are'}
              </span>
            </div>
          </div>

          {/* Time Adjustment Controls (+5 / +10 / +15 / -5 min) */}
          {activeTask && (
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                disabled={plannedMinutes <= 5}
                onClick={() => void handleAdjustTime(-5)}
                className="glass-pill px-3 py-1.5 rounded-full text-xs font-semibold text-white/85 hover:bg-white/20 disabled:opacity-35 flex items-center gap-1 transition cursor-pointer"
              >
                <Minus className="w-3.5 h-3.5" /> 5m
              </button>
              <button
                type="button"
                onClick={() => void handleAdjustTime(5)}
                className="glass-pill px-3.5 py-1.5 rounded-full text-xs font-semibold text-white hover:bg-[#F8E074] hover:text-[#2F313E] flex items-center gap-1 transition cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> 5m
              </button>
              <button
                type="button"
                onClick={() => void handleAdjustTime(10)}
                className="glass-pill px-3.5 py-1.5 rounded-full text-xs font-semibold text-white hover:bg-[#F8E074] hover:text-[#2F313E] flex items-center gap-1 transition cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> 10m
              </button>
              <button
                type="button"
                onClick={() => void handleAdjustTime(15)}
                className="glass-pill px-3.5 py-1.5 rounded-full text-xs font-semibold text-white hover:bg-[#F8E074] hover:text-[#2F313E] flex items-center gap-1 transition cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> 15m
              </button>
            </div>
          )}

          {/* Primary Controls */}
          <div className="flex flex-wrap items-center justify-center gap-3">
            {!activeSession ? (
              <button
                type="button"
                disabled={!activeTask || startFocus.isPending}
                onClick={() => void handleStart()}
                className="bg-white text-[#2F313E] hover:bg-[#F8E074] disabled:opacity-50 transition font-semibold text-sm px-7 py-3.5 rounded-full shadow-lg flex items-center gap-2 cursor-pointer"
              >
                <Play className="w-4 h-4 fill-current" />
                {startFocus.isPending ? 'Starting...' : 'Start Focus Session'}
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => setPaused((p) => !p)}
                  className="bg-white text-[#2F313E] hover:bg-[#F8E074] transition font-semibold text-sm px-6 py-3.5 rounded-full shadow-lg flex items-center gap-2 cursor-pointer"
                >
                  {paused ? <Play className="w-4 h-4 fill-current" /> : <Pause className="w-4 h-4" />}
                  {paused ? 'Resume' : 'Pause'}
                </button>

                <button
                  type="button"
                  disabled={finishFocus.isPending}
                  onClick={() => void handleComplete()}
                  className="bg-[#F8E074] text-[#2F313E] hover:brightness-105 transition font-semibold text-sm px-6 py-3.5 rounded-full flex items-center gap-2 cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" /> Complete Task
                </button>
              </>
            )}

            {activeTask && (
              <button
                type="button"
                disabled={isTranscribing}
                onClick={() => (isRecording ? stopRecording() : void startRecording())}
                title='Say "Start" or "Pause" (Sarvam Saaras v4)'
                className={`px-5 py-3.5 rounded-full text-sm font-semibold flex items-center gap-2 transition cursor-pointer ${
                  isRecording
                    ? 'bg-rose-500 text-white animate-pulse shadow-lg'
                    : 'glass-pill text-white hover:bg-white/20'
                }`}
              >
                {isRecording ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                {isRecording ? 'Listening...' : isTranscribing ? 'Processing...' : 'Say "Start"'}
              </button>
            )}
          </div>

          {/* Anti-Procrastination & Sarvam Prism Blocker Recovery */}
          {activeTask && (
            <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => {
                  setTriageResult(null);
                  setShowBlockerModal(true);
                }}
                className="text-xs text-rose-200 bg-rose-400/15 hover:bg-rose-400/25 border border-rose-300/25 px-4 py-2 rounded-full flex items-center gap-1.5 transition cursor-pointer"
              >
                <AlertTriangle className="w-3.5 h-3.5" /> I&apos;m Blocked — Diagnose with Prism
              </button>
              <button
                type="button"
                onClick={async () => {
                  await confirmExitFocusMode();
                  navigate(
                    `/assistant?replan=${encodeURIComponent(
                      `Give me a quick 2-minute micro-step to start "${activeTask.title}".`
                    )}`
                  );
                }}
                className="text-xs text-white/80 bg-white/10 hover:bg-white/20 border border-white/15 px-4 py-2 rounded-full flex items-center gap-1.5 transition cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5 text-[#F8E074]" /> Ask DOIT for a micro-step
              </button>
            </div>
          )}
        </div>

        {/* Dynamically Spawned Task-Expert Voice Agent & Web Resource Finder (Left on desktop) */}
        {showSidePanel && (
          <div className="order-2 xl:order-1 xl:col-span-5">
            <FocusExpertPanel
              task={activeTask}
              planGoal={activePlanGoal}
              plannedMinutes={plannedMinutes}
              elapsedMinutes={elapsedMinutes}
              sessionStatus={sessionStatus}
              nextTaskTitle={nextTask?.title ?? ''}
              celebration={celebration}
              isCelebrating={isCelebrating}
              onDismissCelebration={() => setCelebration(null)}
            />
          </div>
        )}
      </div>

      {/* 1. Entering Immersive Focus Mode Popup */}
      {showEntryModal && activeTask && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-md flex items-center justify-center p-4">
          <div className="glass-panel rounded-[28px] p-6 sm:p-7 w-full max-w-md flex flex-col gap-4 text-center">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-[#F8E074]/20 border border-[#F8E074]/40 text-[#F8E074] flex items-center justify-center">
              <Maximize2 className="w-7 h-7" />
            </div>
            <div>
              <h2 className="text-xl font-bold text-white">You&apos;re Entering Focus Mode</h2>
              <p className="text-sm text-white/75 mt-2 leading-relaxed">
                This will open in <strong>full screen</strong> so nothing distracts you from{' '}
                <strong className="text-[#F8E074]">&ldquo;{activeTask.title}&rdquo;</strong>.
                <br />
                Press <kbd className="px-2 py-0.5 rounded-md bg-white/15 text-white text-xs font-mono">Esc</kbd> anytime to exit.
              </p>
            </div>
            <div className="flex flex-col gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => void enterFullScreenFocus()}
                className="w-full bg-[#F8E074] text-[#2F313E] hover:brightness-105 font-bold text-sm py-3.5 rounded-full shadow-lg transition cursor-pointer"
              >
                Enter Full-Screen Focus
              </button>
              <button
                type="button"
                onClick={() => setShowEntryModal(false)}
                className="w-full glass-pill text-white/80 hover:text-white text-xs font-semibold py-2.5 rounded-full transition cursor-pointer"
              >
                Continue in Windowed Mode
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 2. Esc Pressed -> Topic Expert Bot Anti-Procrastination Exit Popup */}
      {showExitConfirmModal && (
        <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-md flex items-center justify-center p-4">
          <div className="glass-panel rounded-[28px] p-6 sm:p-7 w-full max-w-md flex flex-col gap-4 text-left border border-[#F8E074]/35">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-2xl bg-[#2F313E] border border-[#F8E074]/50 text-[#F8E074] flex items-center justify-center shrink-0">
                  <Bot className="w-6 h-6" />
                </div>
                <div>
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[#F8E074]">
                    Topic Expert Mentor
                  </span>
                  <h3 className="text-lg font-bold text-white leading-tight">
                    Wait — don&apos;t quit yet!
                  </h3>
                </div>
              </div>
              <button
                type="button"
                onClick={() => (isSpeaking ? stopSpeaking() : void speak(exitPromptText))}
                title={isSpeaking ? 'Mute voice' : 'Play voice nudge'}
                className="w-9 h-9 rounded-full glass-pill flex items-center justify-center text-white/85 hover:bg-white/20 cursor-pointer shrink-0"
              >
                {isSpeaking ? (
                  <VolumeX className="w-4 h-4 text-[#F8E074]" />
                ) : (
                  <Volume2 className="w-4 h-4" />
                )}
              </button>
            </div>

            <div className="glass-inner rounded-2xl p-4 text-sm text-white/95 leading-relaxed">
              &ldquo;{exitPromptText}&rdquo;
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => {
                  stopSpeaking();
                  void enterFullScreenFocus();
                }}
                className="flex-1 bg-[#F8E074] text-[#2F313E] hover:brightness-105 font-bold text-sm py-3 rounded-full shadow-lg transition cursor-pointer"
              >
                Stay &amp; Complete It
              </button>
              <button
                type="button"
                onClick={() => void confirmExitFocusMode()}
                className="sm:w-auto px-5 glass-pill text-rose-200 hover:bg-rose-400/20 border border-rose-300/25 font-semibold text-xs py-3 rounded-full transition cursor-pointer"
              >
                Yes, Exit Focus
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 3. Sarvam Prism Blocker Triage Modal */}
      {showBlockerModal && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-center justify-center p-4 text-left">
          <div className="glass-panel rounded-[26px] p-6 w-full max-w-md flex flex-col gap-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold text-white">What&apos;s blocking you?</h3>
                <p className="text-xs text-white/60">
                  Classified by <span className="text-[#F8E074]">sarvam-prism</span> Decisions API
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowBlockerModal(false)}
                className="w-8 h-8 rounded-full hover:bg-white/10 flex items-center justify-center text-white/75 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleDiagnoseWithPrism} className="flex flex-col gap-3">
              <textarea
                rows={3}
                required
                value={blockerNote}
                onChange={(e) => setBlockerNote(e.target.value)}
                placeholder="Tell DOIT in English, Hinglish, Hindi, or Marathi..."
                className="glass-inner rounded-2xl px-4 py-3 text-sm text-white placeholder:text-white/50 focus:outline-none resize-none"
              />

              {!triageResult && (
                <button
                  type="submit"
                  disabled={triaging}
                  className="bg-white text-[#2F313E] hover:bg-[#F8E074] disabled:opacity-50 font-semibold text-sm py-3 rounded-full flex items-center justify-center gap-2 transition cursor-pointer"
                >
                  <Gauge className="w-4 h-4" />
                  {triaging ? 'Diagnosing with Sarvam Prism...' : 'Diagnose Blocker'}
                </button>
              )}
            </form>

            {triageResult && (
              <div className="glass-inner rounded-2xl p-4 border border-[#F8E074]/40 flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wide text-[#F8E074] capitalize">
                    {triageResult.blocker_category.replace('_', ' ')}
                  </span>
                  <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-white/10 text-white">
                    {Math.round(triageResult.blocker_probability * 100)}% probability
                  </span>
                </div>
                <div className="flex items-center gap-3 text-xs text-white/75">
                  <span>
                    Replan needed:{' '}
                    <strong className="text-white">
                      {Math.round(triageResult.needs_replan_probability * 100)}%
                    </strong>
                  </span>
                  <span>·</span>
                  <span className="capitalize">
                    Urgency: <strong className="text-[#F8E074]">{triageResult.urgency_label}</strong>
                  </span>
                </div>
                <p className="text-xs text-white/85 leading-relaxed">
                  {triageResult.suggested_action}
                </p>
                <button
                  type="button"
                  onClick={() => void handleProceedToReplan()}
                  className="w-full bg-[#F8E074] text-[#2F313E] hover:brightness-105 font-semibold text-xs py-2.5 rounded-full flex items-center justify-center gap-1.5 transition cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" /> Replan Remaining Tasks with sarvam-105b
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
