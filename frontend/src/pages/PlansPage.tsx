import React, { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Sparkles,
  Clock,
  ArrowRight,
  CheckCircle2,
  Circle,
  Play,
  Target,
  FileUp,
  GitBranch,
  List,
} from 'lucide-react';
import { usePreferences } from '../context/PreferencesContext';
import { doitApi } from '../lib/doitApi';
import { useDoitMutations, usePlans } from '../hooks/useDoitData';
import { DraftPlanCard } from '../components/DraftPlanCard';
import { PlanNodeGraph } from '../components/PlanNodeGraph';
import type { DraftPlan } from '../types/doit';

const STARTER_TEMPLATES: { label: string; subtitle: string; plan: DraftPlan }[] = [
  {
    label: '2-Hour Interview Prep',
    subtitle: '4 focused blocks · 120 min',
    plan: {
      title: '2-Hour Interview Prep',
      goal: 'Revise core concepts, solve 2 coding questions, and practice pitch in 2 hours',
      available_minutes: 120,
      tasks: [
        { title: 'Review job description & key topics', description: '', estimated_minutes: 15, priority: 'high', sort_order: 0 },
        { title: 'Revise core technical concepts', description: '', estimated_minutes: 45, priority: 'high', sort_order: 1 },
        { title: 'Solve 2 timed coding questions', description: '', estimated_minutes: 45, priority: 'high', sort_order: 2 },
        { title: 'Practice 2-minute self introduction', description: '', estimated_minutes: 15, priority: 'medium', sort_order: 3 },
      ],
    },
  },
  {
    label: 'Deep Work Sprint',
    subtitle: '3 focused blocks · 90 min',
    plan: {
      title: 'Deep Work Sprint',
      goal: 'Ship one high-impact deliverable without distractions in 90 minutes',
      available_minutes: 90,
      tasks: [
        { title: 'Define exact done criteria (2-min micro-step)', description: '', estimated_minutes: 10, priority: 'high', sort_order: 0 },
        { title: 'Core uninterrupted build block', description: '', estimated_minutes: 50, priority: 'high', sort_order: 1 },
        { title: 'Test, clean up & wrap up', description: '', estimated_minutes: 30, priority: 'medium', sort_order: 2 },
      ],
    },
  },
  {
    label: 'Exam Chapter Revision',
    subtitle: '3 study blocks · 90 min',
    plan: {
      title: 'Exam Chapter Revision',
      goal: 'Master one chapter with active recall and practice problems',
      available_minutes: 90,
      tasks: [
        { title: 'Skim headings & key formulas', description: '', estimated_minutes: 20, priority: 'medium', sort_order: 0 },
        { title: 'Solve 5 practice questions closed-book', description: '', estimated_minutes: 45, priority: 'high', sort_order: 1 },
        { title: 'Review mistakes & write 1-page cheat sheet', description: '', estimated_minutes: 25, priority: 'medium', sort_order: 2 },
      ],
    },
  },
];

export const PlansPage: React.FC = () => {
  const navigate = useNavigate();
  const { language } = usePreferences();
  const { data: plans = [] } = usePlans();
  const { approvePlan, updateTask } = useDoitMutations();
  const [goalInput, setGoalInput] = useState('');
  const [horizonPreset, setHorizonPreset] = useState<'hours' | 'days' | 'weeks' | 'months'>('hours');
  const [horizonValue, setHorizonValue] = useState(2);
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const [docError, setDocError] = useState<string | null>(null);
  const [visionDraft, setVisionDraft] = useState<DraftPlan | null>(null);
  const [planView, setPlanView] = useState<'nodes' | 'list'>('nodes');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const computedMinutes =
    horizonPreset === 'hours'
      ? horizonValue * 60
      : horizonPreset === 'days'
        ? horizonValue * 120
        : horizonPreset === 'weeks'
          ? horizonValue * 600
          : horizonValue * 2400;

  const horizonLabel = `${horizonValue} ${horizonValue === 1 ? horizonPreset.slice(0, -1) : horizonPreset}`;

  const handleDocumentUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setDocError(null);
    setUploadingDoc(true);
    try {
      const res = await doitApi.createPlanFromDocument(
        file,
        Math.min(1440, computedMinutes),
        language,
        `Break this down over ${horizonLabel} (${horizonPreset} horizon) using milestone_label hierarchy.`
      );
      setVisionDraft(res.draft_plan);
    } catch (err) {
      setDocError(err instanceof Error ? err.message : 'Failed to parse document with Sarvam Vision.');
    } finally {
      setUploadingDoc(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleGenerate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!goalInput.trim()) return;
    navigate(
      `/assistant?replan=${encodeURIComponent(
        `Create a structured ${horizonLabel} execution plan (horizon_type="${horizonPreset}", duration_label="${horizonLabel}") broken into clear milestones (Months/Weeks/Days/Hours) for: ${goalInput.trim()}`
      )}`
    );
  };

  const handleUseTemplate = async (plan: DraftPlan) => {
    const saved = await approvePlan.mutateAsync(plan);
    const firstTaskId = saved?.tasks?.[0]?.id;
    navigate(firstTaskId ? `/focus?taskId=${firstTaskId}&ready=1` : '/focus?ready=1');
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3 px-1">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-white">My Execution Plans</h1>
          <p className="text-sm text-white/70 mt-1">
            Multi-step execution plans generated by DOIT — track progress and launch straight into Focus Mode.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="glass-pill rounded-full p-0.5 flex items-center gap-0.5">
            <button
              type="button"
              onClick={() => setPlanView('nodes')}
              className={`text-xs font-semibold px-3 py-1.5 rounded-full flex items-center gap-1 transition cursor-pointer ${
                planView === 'nodes' ? 'bg-white text-[#2F313E]' : 'text-white/75'
              }`}
            >
              <GitBranch className="w-3.5 h-3.5" /> Nodes
            </button>
            <button
              type="button"
              onClick={() => setPlanView('list')}
              className={`text-xs font-semibold px-3 py-1.5 rounded-full flex items-center gap-1 transition cursor-pointer ${
                planView === 'list' ? 'bg-white text-[#2F313E]' : 'text-white/75'
              }`}
            >
              <List className="w-3.5 h-3.5" /> List
            </button>
          </div>
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,.png,.jpg,.jpeg,.tif,.tiff,.docx"
            onChange={(e) => void handleDocumentUpload(e)}
            className="hidden"
          />
          <button
            type="button"
            disabled={uploadingDoc}
            onClick={() => fileInputRef.current?.click()}
            className="glass-pill text-white hover:bg-white/20 disabled:opacity-50 transition font-semibold text-xs px-4 py-2.5 rounded-full flex items-center gap-2 cursor-pointer"
          >
            <FileUp className="w-4 h-4 text-[#F8E074]" />
            {uploadingDoc ? 'Reading with Sarvam Vision...' : 'Upload PDF / Image'}
          </button>
          <button
            type="button"
            onClick={() => navigate('/assistant')}
            className="bg-white text-[#2F313E] hover:bg-[#F8E074] transition font-semibold text-sm px-5 py-2.5 rounded-full flex items-center gap-2 cursor-pointer"
          >
            <Sparkles className="w-4 h-4" /> Plan with AI
          </button>
        </div>
      </div>

      {docError && (
        <div className="glass-inner rounded-2xl px-4 py-2.5 text-xs text-rose-200 border border-rose-300/25">
          {docError}
        </div>
      )}

      {visionDraft && (
        <div className="glass-panel rounded-[26px] p-5 flex flex-col gap-2">
          <span className="text-xs font-semibold text-[#F8E074] flex items-center gap-1.5">
            <FileUp className="w-3.5 h-3.5" /> Extracted via Sarvam Vision (Document AI)
          </span>
          <DraftPlanCard
            initialPlan={visionDraft}
            saving={approvePlan.isPending}
            onApprove={async (edited) => {
              const saved = await approvePlan.mutateAsync(edited);
              setVisionDraft(null);
              const firstTaskId = saved?.tasks?.[0]?.id;
              navigate(firstTaskId ? `/focus?taskId=${firstTaskId}&ready=1` : '/focus?ready=1');
            }}
          />
        </div>
      )}

      {/* Inline Multi-Horizon Goal -> Plan Generator (Hours / Days / Weeks / Months) */}
      <form
        onSubmit={handleGenerate}
        className="glass-panel rounded-[26px] p-4 flex flex-col gap-3"
      >
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          <div className="flex items-center gap-2.5 flex-1 glass-inner rounded-full px-4 py-2.5">
            <Target className="w-4 h-4 text-[#F8E074] shrink-0" />
            <input
              type="text"
              value={goalInput}
              onChange={(e) => setGoalInput(e.target.value)}
              placeholder="Describe a goal to break into Hours, Days, Weeks, or Months (e.g., Master DSA in 3 months)..."
              className="flex-1 bg-transparent text-sm text-white placeholder:text-white/50 focus:outline-none min-w-0"
            />
          </div>
          <button
            type="submit"
            className="bg-[#F8E074] text-[#2F313E] hover:brightness-105 font-semibold text-xs px-5 py-3 rounded-full flex items-center justify-center gap-1.5 transition cursor-pointer shrink-0"
          >
            <Sparkles className="w-3.5 h-3.5" /> Generate {horizonLabel} Plan
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2.5 px-1">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-xs text-white/65 mr-1">Timeframe:</span>
            {(['hours', 'days', 'weeks', 'months'] as const).map((h) => (
              <button
                key={h}
                type="button"
                onClick={() => {
                  setHorizonPreset(h);
                  setHorizonValue(h === 'hours' ? 2 : h === 'days' ? 5 : h === 'weeks' ? 4 : 3);
                }}
                className={`text-xs font-semibold px-3 py-1 rounded-full capitalize transition cursor-pointer ${
                  horizonPreset === h
                    ? 'bg-white text-[#2F313E]'
                    : 'glass-pill text-white/80 hover:bg-white/20'
                }`}
              >
                {h}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <span className="text-xs text-white/65">Span:</span>
            <input
              type="number"
              min={1}
              max={horizonPreset === 'hours' ? 12 : horizonPreset === 'days' ? 30 : horizonPreset === 'weeks' ? 12 : 12}
              value={horizonValue}
              onChange={(e) => setHorizonValue(Math.max(1, Number(e.target.value) || 1))}
              className="w-16 bg-[#343644] text-white text-xs font-semibold text-center rounded-full px-2.5 py-1.5 border border-white/15 focus:outline-none"
            />
            <span className="text-xs text-[#F8E074] font-semibold capitalize">{horizonPreset}</span>
          </div>
        </div>
      </form>

      {plans.length === 0 ? (
        <div className="glass-panel rounded-[26px] p-6 flex flex-col gap-5">
          <div>
            <h2 className="text-base font-semibold text-white">No saved plans yet</h2>
            <p className="text-xs text-white/65 mt-1">
              Every multi-step plan you approve in <strong>AI Assistant</strong> appears here with progress tracking. Or launch a ready-made sprint template below:
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {STARTER_TEMPLATES.map((tpl) => (
              <div
                key={tpl.label}
                className="glass-inner rounded-2xl p-4 flex flex-col justify-between gap-3"
              >
                <div>
                  <h3 className="text-sm font-semibold text-white">{tpl.label}</h3>
                  <p className="text-xs text-white/60 mt-0.5">{tpl.subtitle}</p>
                </div>
                <button
                  type="button"
                  disabled={approvePlan.isPending}
                  onClick={() => void handleUseTemplate(tpl.plan)}
                  className="self-start text-xs font-semibold bg-white text-[#2F313E] hover:bg-[#F8E074] px-3.5 py-2 rounded-full flex items-center gap-1.5 transition cursor-pointer"
                >
                  <Play className="w-3 h-3 fill-current" /> Use &amp; Go to Focus
                </button>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {plans.map((plan) => {
            const total = plan.tasks.length;
            const done = plan.tasks.filter((t) => t.status === 'completed').length;
            const pct = total ? Math.round((done / total) * 100) : 0;
            const nextTask = plan.tasks.find((t) => t.status !== 'completed');

            return (
              <div key={plan.id} className="glass-panel rounded-[26px] p-5 flex flex-col gap-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <span className="text-[11px] font-semibold uppercase tracking-wider px-2.5 py-1 rounded-full bg-[#F8E074]/20 text-[#F8E074]">
                      {plan.status}
                    </span>
                    <h2 className="text-lg font-bold text-white mt-2">{plan.title}</h2>
                    <p className="text-xs text-white/65 mt-0.5">
                      {done}/{total} tasks completed · {pct}%
                    </p>
                  </div>
                  <span className="flex items-center gap-1 text-xs text-white/75 shrink-0">
                    <Clock className="w-3.5 h-3.5" /> {plan.available_minutes}m
                  </span>
                </div>

                <div className="w-full h-2 rounded-full bg-white/10 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#F8E074] transition-all"
                    style={{ width: `${pct}%` }}
                  />
                </div>

                {planView === 'nodes' ? (
                  <PlanNodeGraph
                    title={plan.title}
                    totalMinutes={plan.available_minutes}
                    horizonType={plan.horizon_type}
                    durationLabel={plan.duration_label}
                    tasks={plan.tasks}
                    onToggleTask={(t) => {
                      if (!t.id) return;
                      updateTask.mutate({
                        id: t.id,
                        patch: { status: t.status === 'completed' ? 'pending' : 'completed' },
                      });
                    }}
                    onFocusTask={(t) => {
                      if (t.id) navigate(`/focus?taskId=${t.id}&ready=1`);
                    }}
                  />
                ) : (
                  <div className="flex flex-col gap-1.5">
                    {plan.tasks.map((t) => {
                      const isDone = t.status === 'completed';
                      return (
                        <div
                          key={t.id}
                          className="flex items-center justify-between text-xs bg-white/5 rounded-xl px-3 py-2 gap-2"
                        >
                          <button
                            type="button"
                            onClick={() =>
                              updateTask.mutate({
                                id: t.id,
                                patch: { status: isDone ? 'pending' : 'completed' },
                              })
                            }
                            className="flex items-center gap-2 text-white/90 truncate cursor-pointer text-left"
                          >
                            {isDone ? (
                              <CheckCircle2 className="w-3.5 h-3.5 text-[#F8E074] shrink-0" />
                            ) : (
                              <Circle className="w-3.5 h-3.5 text-white/40 hover:text-[#F8E074] shrink-0" />
                            )}
                            <span className={isDone ? 'line-through text-white/50' : ''}>
                              {t.title}
                            </span>
                          </button>
                          <span className="text-white/60 shrink-0">{t.estimated_minutes}m</span>
                        </div>
                      );
                    })}
                  </div>
                )}

                {nextTask && (
                  <button
                    type="button"
                    onClick={() => navigate(`/focus?taskId=${nextTask.id}&ready=1`)}
                    className="self-start text-xs font-semibold text-white hover:text-[#F8E074] flex items-center gap-1.5 transition cursor-pointer"
                  >
                    Focus on &ldquo;{nextTask.title}&rdquo; <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
