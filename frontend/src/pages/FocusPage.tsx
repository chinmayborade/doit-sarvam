import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Play, Pause, CheckCircle2, AlertTriangle, Sparkles, X, Gauge, Mic, MicOff } from 'lucide-react';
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
  const [searchParams] = useSearchParams();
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
  // Always start paused when redirected from planning/assistant until the user explicitly presses or says "Start"
  const [paused, setPaused] = useState(arrivedReady);
  const [voiceFeedback, setVoiceFeedback] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [showBlockerModal, setShowBlockerModal] = useState(false);
  const [blockerNote, setBlockerNote] = useState('');
  const [triaging, setTriaging] = useState(false);
  const [triageResult, setTriageResult] = useState<PrismBlockerTriage | null>(null);
  const [celebration, setCelebration] = useState<FocusCelebration | null>(null);
  const [isCelebrating, setIsCelebrating] = useState(false);

  const activeTask = useMemo(() => {
    const id = activeSession?.task_id || selectedTaskId || queryTaskId || unfinishedTasks[0]?.id;
    return tasks.find((t) => t.id === id) ?? unfinishedTasks[0] ?? null;
  }, [activeSession, selectedTaskId, queryTaskId, tasks, unfinishedTasks]);

  const activePlanGoal = useMemo(() => {
    if (!activeTask?.plan_id) return '';
    return plans.find((p) => p.id === activeTask.plan_id)?.goal ?? '';
  }, [activeTask, plans]);

  useEffect(() => {
    if (!activeSession || paused) return;
    const interval = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(interval);
  }, [activeSession, paused]);

  const plannedMinutes = activeSession?.planned_minutes ?? activeTask?.estimated_minutes ?? 25;
  const elapsedMinutes = useMemo(() => {
    if (!activeSession) return 0;
    const startedMs = new Date(activeSession.started_at).getTime();
    return Math.max(0, Math.floor((nowMs - startedMs) / 60000));
  }, [activeSession, nowMs]);

  const sessionStatus: 'ready' | 'running' | 'paused' = !activeSession
    ? 'ready'
    : paused
      ? 'paused'
      : 'running';

  const nextTask = useMemo(() => {
    if (!activeTask) return null;
    return unfinishedTasks.find((t) => t.id !== activeTask.id) ?? null;
  }, [activeTask, unfinishedTasks]);

  const secondsLeft = useMemo(() => {
    if (!activeSession) return plannedMinutes * 60;
    const startedMs = new Date(activeSession.started_at).getTime();
    const elapsedSec = Math.max(0, Math.floor((nowMs - startedMs) / 1000));
    return Math.max(0, plannedMinutes * 60 - elapsedSec);
  }, [activeSession, nowMs, plannedMinutes]);

  const mins = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const secs = String(secondsLeft % 60).padStart(2, '0');

  const handleStart = async () => {
    if (!activeTask) return;
    setPaused(false);
    setCelebration(null);
    setNowMs(Date.now());
    await startFocus.mutateAsync({
      task_id: activeTask.id,
      planned_minutes: Math.min(240, Math.max(5, activeTask.estimated_minutes || 25)),
    });
  };

  const handleComplete = async () => {
    if (!activeSession || !activeTask) return;
    const completedTitle = activeTask.title;
    const completedPlanned = plannedMinutes;
    const fallbackActual = Math.max(1, elapsedMinutes);
    const remainingCount = Math.max(0, unfinishedTasks.length - 1);
    const upcomingTitle = nextTask?.title ?? '';

    const finished = await finishFocus.mutateAsync({
      sessionId: activeSession.id,
      markTaskCompleted: true,
    });
    const actualMinutes = Math.max(1, finished?.actual_minutes || fallbackActual);

    setIsCelebrating(true);
    try {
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
        message: `Great work! You stayed focused for ${actualMinutes} minutes and completed "${completedTitle}".`,
        actualMinutes,
        plannedMinutes: completedPlanned,
      });
    } finally {
      setIsCelebrating(false);
    }
  };

  // Voice command control: say "start" / "shuru" / "chalo" to begin, or "pause" / "stop" to pause
  const { isRecording, isTranscribing, startRecording, stopRecording } = useVoice({
    language,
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

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
      <div className={`${showSidePanel ? 'xl:col-span-7' : 'xl:col-span-12'} glass-panel rounded-[28px] p-6 sm:p-10 flex flex-col items-center justify-center text-center min-h-[540px] gap-6`}>
      <span className="text-xs font-semibold uppercase tracking-widest px-3.5 py-1.5 rounded-full bg-[#F8E074]/20 text-[#F8E074]">
        Focus Mode · Persistent Single-Task Timer
      </span>

      {arrivedReady && (!activeSession || paused) && activeTask && (
        <div className="glass-inner rounded-2xl px-4 py-2.5 text-xs text-[#F8E074] max-w-md">
          Your plan is ready! Timer is paused — press <strong>Start Focus</strong> or tap the mic and say <strong>&ldquo;Start&rdquo;</strong> / <strong>&ldquo;Shuru karo&rdquo;</strong>.
        </div>
      )}

      {voiceFeedback && (
        <span className="text-xs text-white/75">{voiceFeedback}</span>
      )}

      {!activeSession && unfinishedTasks.length > 0 && (
        <select
          value={activeTask?.id ?? ''}
          onChange={(e) => setSelectedTaskId(e.target.value)}
          className="bg-[#343644] text-white text-sm rounded-full px-4 py-2 border border-white/15 focus:outline-none max-w-md w-full"
        >
          {unfinishedTasks.map((t) => (
            <option key={t.id} value={t.id}>
              {t.title} ({t.estimated_minutes}m)
            </option>
          ))}
        </select>
      )}

      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-white">
          {activeTask ? activeTask.title : 'All tasks completed!'}
        </h1>
        {activeTask && (
          <p className="text-sm text-white/65 mt-1">
            Planned {plannedMinutes} min · {activeTask.priority} priority
          </p>
        )}
      </div>

      {/* Countdown Dial */}
      <div className="glass-inner w-56 h-56 sm:w-64 sm:h-64 rounded-full flex flex-col items-center justify-center border-2 border-[#F8E074]/40 shadow-2xl">
        <span className="text-5xl sm:text-6xl font-bold tracking-tight text-white tabular-nums">
          {mins}:{secs}
        </span>
        <span className="text-xs text-white/55 mt-2">
          {activeSession ? (paused ? 'Paused' : 'Session synced & active') : 'Ready when you are'}
        </span>
      </div>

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
            onClick={() =>
              navigate(
                `/assistant?replan=${encodeURIComponent(
                  `Give me a quick 2-minute micro-step to start "${activeTask.title}".`
                )}`
              )
            }
            className="text-xs text-white/80 bg-white/10 hover:bg-white/20 border border-white/15 px-4 py-2 rounded-full flex items-center gap-1.5 transition cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5 text-[#F8E074]" /> Ask DOIT for a micro-step
          </button>
        </div>
      )}

      {/* Sarvam Prism Blocker Triage Modal */}
      {showBlockerModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4 text-left">
          <div className="glass-panel rounded-[26px] p-6 w-full max-w-md flex flex-col gap-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold text-white">What&apos;s blocking you?</h3>
                <p className="text-[11px] text-white/60">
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
                placeholder="Tell DOIT in English, Hinglish, Hindi, or Marathi (e.g., 'Yaar ye DP problem bahut hard lag raha hai aur sirf 40 min bache hain')..."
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
                  <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-white/10 text-white">
                    {Math.round(triageResult.blocker_probability * 100)}% probability
                  </span>
                </div>
                <div className="flex items-center gap-3 text-[11px] text-white/75">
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

      {/* Dynamically Spawned Task-Expert Voice Agent & Web Resource Finder */}
      {showSidePanel && (
        <div className="xl:col-span-5">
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
  );
};
