import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Circle,
  Clock,
  Play,
  Target,
  ChevronDown,
  ChevronRight,
  CalendarRange,
} from 'lucide-react';
import type { HorizonType, TaskPriority } from '../types/doit';

export interface NodeTaskItem {
  id?: string;
  title: string;
  description?: string;
  estimated_minutes: number;
  priority: TaskPriority;
  status?: string;
  milestone_label?: string;
  scheduled_date?: string | null;
}

interface Props {
  title: string;
  totalMinutes: number;
  horizonType?: HorizonType;
  durationLabel?: string;
  tasks: NodeTaskItem[];
  onToggleTask?: (task: NodeTaskItem) => void;
  onFocusTask?: (task: NodeTaskItem) => void;
}

const PRIORITY_DOT: Record<TaskPriority, string> = {
  high: 'bg-[#F8E074]',
  medium: 'bg-[#C8D6FA]',
  low: 'bg-white/50',
};

function formatDuration(mins: number): string {
  if (mins >= 60) {
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return m > 0 ? `${h}h ${m}m` : `${h}h`;
  }
  return `${mins}m`;
}

export const PlanNodeGraph: React.FC<Props> = ({
  title,
  totalMinutes,
  horizonType,
  durationLabel,
  tasks,
  onToggleTask,
  onFocusTask,
}) => {
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});

  // Group tasks by milestone_label when multi-horizon labels exist
  const grouped = useMemo(() => {
    const hasMilestones = tasks.some((t) => Boolean(t.milestone_label && t.milestone_label.trim()));
    if (!hasMilestones) return null;

    const groups: Array<{ label: string; items: Array<{ task: NodeTaskItem; index: number }> }> = [];
    const indexByLabel = new Map<string, number>();

    tasks.forEach((task, index) => {
      const label = (task.milestone_label || 'General').trim();
      const existing = indexByLabel.get(label);
      if (existing !== undefined) {
        groups[existing].items.push({ task, index });
      } else {
        indexByLabel.set(label, groups.length);
        groups.push({ label, items: [{ task, index }] });
      }
    });
    return groups;
  }, [tasks]);

  const toggleGroup = (label: string) => {
    setCollapsedGroups((prev) => ({ ...prev, [label]: !prev[label] }));
  };

  const renderTaskNode = (task: NodeTaskItem, idx: number) => {
    const isDone = task.status === 'completed';
    return (
      <div key={task.id || idx} className="relative flex items-center">
        {/* Horizontal branch connector */}
        <div className="absolute -left-6 top-1/2 -translate-y-1/2 w-6 h-[2px] bg-white/25" />
        <span
          className={`absolute -left-[29px] top-1/2 -translate-y-1/2 w-2.5 h-2.5 rounded-full ring-4 ring-[#464854]/60 ${
            isDone ? 'bg-emerald-300' : PRIORITY_DOT[task.priority]
          }`}
        />

        {/* Sub-Task Node Card */}
        <div
          className={`flex-1 rounded-2xl px-3.5 py-2.5 border transition flex items-center justify-between gap-2.5 ${
            isDone
              ? 'bg-white/5 border-white/10 opacity-70'
              : 'bg-[#3B3D4B]/75 border-white/15 hover:border-[#F8E074]/45'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            {onToggleTask ? (
              <button
                type="button"
                onClick={() => onToggleTask(task)}
                className="shrink-0 cursor-pointer"
                title={isDone ? 'Mark pending' : 'Mark completed'}
              >
                {isDone ? (
                  <CheckCircle2 className="w-4 h-4 text-[#F8E074]" />
                ) : (
                  <Circle className="w-4 h-4 text-white/40 hover:text-[#F8E074]" />
                )}
              </button>
            ) : (
              <span className="text-[10px] font-bold w-5 h-5 rounded-full bg-white/10 text-[#F8E074] flex items-center justify-center shrink-0">
                {idx + 1}
              </span>
            )}

            <div className="min-w-0">
              <p
                className={`text-xs font-semibold truncate ${
                  isDone ? 'line-through text-white/55' : 'text-white'
                }`}
              >
                {task.title}
              </p>
              {task.description && (
                <p className="text-[11px] text-white/55 truncate">{task.description}</p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="text-[11px] text-white/75 bg-white/10 px-2 py-0.5 rounded-full flex items-center gap-1">
              <Clock className="w-2.5 h-2.5" /> {formatDuration(task.estimated_minutes)}
            </span>
            {onFocusTask && !isDone && (
              <button
                type="button"
                onClick={() => onFocusTask(task)}
                title="Start Focus on this sub-task"
                className="w-6 h-6 rounded-full bg-[#F8E074] text-[#2B2D3A] hover:brightness-105 flex items-center justify-center cursor-pointer"
              >
                <Play className="w-3 h-3 fill-current ml-0.5" />
              </button>
            )}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="flex flex-col items-stretch py-1">
      {/* Root Goal Node */}
      <div className="self-start rounded-2xl bg-[#F8E074]/18 border border-[#F8E074]/50 px-4 py-2.5 flex items-center gap-3 shadow-md max-w-full">
        <div className="w-8 h-8 rounded-xl bg-[#F8E074] text-[#2B2D3A] flex items-center justify-center shrink-0">
          <Target className="w-4 h-4" />
        </div>
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <p className="text-xs font-bold text-white truncate">{title}</p>
            {(durationLabel || (horizonType && horizonType !== 'hours')) && (
              <span className="text-[10px] font-semibold uppercase tracking-wide px-2 py-0.5 rounded-full bg-white/15 text-[#F8E074]">
                {durationLabel || horizonType}
              </span>
            )}
          </div>
          <p className="text-[11px] text-[#F8E074] font-medium">
            {tasks.length} steps · {formatDuration(totalMinutes)} total focus
          </p>
        </div>
      </div>

      {/* Multi-Horizon Collapsible Tree OR Flat Tree */}
      {grouped ? (
        <div className="relative ml-5 pl-5 pt-3 flex flex-col gap-3">
          <div className="absolute left-0 top-0 bottom-5 w-[2px] bg-gradient-to-b from-[#F8E074]/60 via-white/25 to-white/10" />

          {grouped.map((group) => {
            const isCollapsed = Boolean(collapsedGroups[group.label]);
            const groupMins = group.items.reduce((s, x) => s + x.task.estimated_minutes, 0);
            const groupDone = group.items.filter((x) => x.task.status === 'completed').length;

            return (
              <div key={group.label} className="relative flex flex-col">
                <div className="absolute -left-5 top-4 w-5 h-[2px] bg-white/25" />

                <button
                  type="button"
                  onClick={() => toggleGroup(group.label)}
                  className="self-start flex items-center gap-2 rounded-xl bg-[#C8D6FA]/15 hover:bg-[#C8D6FA]/25 border border-[#C8D6FA]/35 px-3 py-1.5 text-left transition cursor-pointer"
                >
                  {isCollapsed ? (
                    <ChevronRight className="w-3.5 h-3.5 text-[#C8D6FA]" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5 text-[#C8D6FA]" />
                  )}
                  <CalendarRange className="w-3.5 h-3.5 text-[#C8D6FA]" />
                  <span className="text-xs font-semibold text-white">{group.label}</span>
                  <span className="text-[10px] text-white/65 ml-1">
                    {groupDone}/{group.items.length} · {formatDuration(groupMins)}
                  </span>
                </button>

                {!isCollapsed && (
                  <div className="relative ml-4 pl-6 pt-2.5 flex flex-col gap-2">
                    <div className="absolute left-0 top-0 bottom-4 w-[2px] bg-white/20" />
                    {group.items.map(({ task, index }) => renderTaskNode(task, index))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="relative ml-5 pl-6 pt-3 flex flex-col gap-2.5">
          <div className="absolute left-0 top-0 bottom-5 w-[2px] bg-gradient-to-b from-[#F8E074]/60 via-white/25 to-white/10" />
          {tasks.map((task, idx) => renderTaskNode(task, idx))}
        </div>
      )}
    </div>
  );
};
