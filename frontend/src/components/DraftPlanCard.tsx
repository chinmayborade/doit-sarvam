import React, { useState } from 'react';
import { CheckCircle2, Clock, Trash2, AlertTriangle, Check, GitBranch, List } from 'lucide-react';
import { PlanNodeGraph } from './PlanNodeGraph';
import type { DraftPlan, DraftTaskItem } from '../types/doit';

interface Props {
  initialPlan: DraftPlan;
  approved?: boolean;
  saving?: boolean;
  onApprove: (editedPlan: DraftPlan) => Promise<void>;
}

export const DraftPlanCard: React.FC<Props> = ({
  initialPlan,
  approved = false,
  saving = false,
  onApprove,
}) => {
  const [title, setTitle] = useState(initialPlan.title);
  const [tasks, setTasks] = useState<DraftTaskItem[]>(initialPlan.tasks);
  const [viewMode, setViewMode] = useState<'nodes' | 'edit'>('nodes');
  const totalMinutes = tasks.reduce((sum, t) => sum + (Number(t.estimated_minutes) || 0), 0);
  const exceedsBudget =
    (!initialPlan.horizon_type || initialPlan.horizon_type === 'hours') &&
    totalMinutes > initialPlan.available_minutes;

  const updateItem = (idx: number, patch: Partial<DraftTaskItem>) => {
    setTasks((prev) => prev.map((item, i) => (i === idx ? { ...item, ...patch } : item)));
  };

  const removeItem = (idx: number) => {
    if (tasks.length <= 1) return;
    setTasks((prev) => prev.filter((_, i) => i !== idx));
  };

  return (
    <div className="mt-3 w-full max-w-[700px] glass-inner rounded-2xl p-5 border border-[#F8E074]/40 flex flex-col gap-3.5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex-1 min-w-0">
          {approved || viewMode === 'nodes' ? (
            <h3 className="font-semibold text-white">{title}</h3>
          ) : (
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full bg-transparent font-semibold text-white border-b border-white/15 focus:border-[#F8E074] focus:outline-none pb-0.5"
            />
          )}
          <p className="text-xs text-white/65 mt-0.5">
            {initialPlan.duration_label
              ? `${initialPlan.duration_label} · ${totalMinutes}m total focus`
              : `${totalMinutes}m planned / ${initialPlan.available_minutes}m available`}
            {initialPlan.is_replan ? ' · Adapted Plan' : ''}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="glass-pill rounded-full p-0.5 flex items-center gap-0.5">
            <button
              type="button"
              onClick={() => setViewMode('nodes')}
              className={`text-[10px] font-semibold px-2.5 py-1 rounded-full flex items-center gap-1 transition cursor-pointer ${
                viewMode === 'nodes' ? 'bg-white text-[#2F313E]' : 'text-white/75'
              }`}
            >
              <GitBranch className="w-3 h-3" /> Nodes
            </button>
            <button
              type="button"
              onClick={() => setViewMode('edit')}
              className={`text-[10px] font-semibold px-2.5 py-1 rounded-full flex items-center gap-1 transition cursor-pointer ${
                viewMode === 'edit' ? 'bg-white text-[#2F313E]' : 'text-white/75'
              }`}
            >
              <List className="w-3 h-3" /> Edit
            </button>
          </div>
          <span
            className={`text-[11px] font-semibold px-2.5 py-1 rounded-full shrink-0 ${
              approved
                ? 'bg-emerald-400/20 text-emerald-200'
                : 'bg-[#F8E074]/20 text-[#F8E074]'
            }`}
          >
            {approved ? 'Saved' : 'Draft'}
          </span>
        </div>
      </div>

      {!approved && (
        <div className="text-xs text-[#F8E074]/95 bg-[#F8E074]/10 border border-[#F8E074]/25 rounded-xl px-3.5 py-2">
          Step 2: Review your node plan below (switch to <strong>Edit</strong> to tweak any step or duration), then click <strong>Approve &amp; Save Plan</strong> to launch Focus Mode.
        </div>
      )}

      {(initialPlan.conflict_note || exceedsBudget) && (
        <div className="flex items-start gap-2 text-xs text-amber-200 bg-amber-500/15 border border-amber-300/25 rounded-xl px-3 py-2">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>
            {initialPlan.conflict_note ||
              `Total duration (${totalMinutes}m) exceeds your ${initialPlan.available_minutes}m window. Switch to Edit to trim durations before approving.`}
          </span>
        </div>
      )}

      {viewMode === 'nodes' ? (
        <PlanNodeGraph
          title={title}
          totalMinutes={totalMinutes}
          horizonType={initialPlan.horizon_type}
          durationLabel={initialPlan.duration_label}
          tasks={tasks}
        />
      ) : (
        <div className="flex flex-col gap-2">
          {tasks.map((t, idx) => (
            <div
              key={idx}
              className="flex items-center gap-2 text-xs bg-white/5 rounded-xl px-3 py-2"
            >
              <input
                type="text"
                disabled={approved}
                value={t.title}
                onChange={(e) => updateItem(idx, { title: e.target.value })}
                className="flex-1 min-w-0 bg-transparent text-white/95 font-medium focus:outline-none disabled:opacity-80"
              />
              <div className="flex items-center gap-1 shrink-0 text-white/75">
                <Clock className="w-3 h-3" />
                <input
                  type="number"
                  min={5}
                  max={480}
                  disabled={approved}
                  value={t.estimated_minutes}
                  onChange={(e) =>
                    updateItem(idx, { estimated_minutes: Math.max(5, Number(e.target.value) || 5) })
                  }
                  className="w-12 bg-white/10 rounded-md px-1.5 py-0.5 text-center text-white focus:outline-none disabled:opacity-75"
                />
                <span>m</span>
              </div>
              {!approved && tasks.length > 1 && (
                <button
                  type="button"
                  onClick={() => removeItem(idx)}
                  title="Remove step"
                  className="text-white/45 hover:text-rose-300 transition cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {approved ? (
        <div className="flex items-center justify-center gap-1.5 text-xs font-semibold text-emerald-200 py-1.5">
          <Check className="w-4 h-4" /> Tasks saved to your workspace
        </div>
      ) : (
        <button
          type="button"
          disabled={saving}
          onClick={() =>
            void onApprove({
              ...initialPlan,
              title: title.trim() || initialPlan.title,
              tasks,
            })
          }
          className="w-full py-2.5 rounded-full bg-white text-[#2B2D3A] hover:bg-[#F8E074] disabled:opacity-50 font-semibold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer"
        >
          <CheckCircle2 className="w-4 h-4" />
          {saving ? 'Saving to workspace...' : 'Approve & Save Plan'}
        </button>
      )}
    </div>
  );
};
