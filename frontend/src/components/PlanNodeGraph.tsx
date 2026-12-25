import React from 'react';
import { CheckCircle2, Circle, Clock, Play, Target } from 'lucide-react';
import type { TaskPriority } from '../types/doit';

export interface NodeTaskItem {
  id?: string;
  title: string;
  description?: string;
  estimated_minutes: number;
  priority: TaskPriority;
  status?: string;
}

interface Props {
  title: string;
  totalMinutes: number;
  tasks: NodeTaskItem[];
  onToggleTask?: (task: NodeTaskItem) => void;
  onFocusTask?: (task: NodeTaskItem) => void;
}

const PRIORITY_DOT: Record<TaskPriority, string> = {
  high: 'bg-[#F8E074]',
  medium: 'bg-[#C8D6FA]',
  low: 'bg-white/50',
};

export const PlanNodeGraph: React.FC<Props> = ({
  title,
  totalMinutes,
  tasks,
  onToggleTask,
  onFocusTask,
}) => {
  return (
    <div className="flex flex-col items-stretch py-1">
      {/* Root Goal Node */}
      <div className="self-start rounded-2xl bg-[#F8E074]/18 border border-[#F8E074]/50 px-4 py-2.5 flex items-center gap-3 shadow-md max-w-full">
        <div className="w-8 h-8 rounded-xl bg-[#F8E074] text-[#2B2D3A] flex items-center justify-center shrink-0">
          <Target className="w-4 h-4" />
        </div>
        <div className="min-w-0">
          <p className="text-xs font-bold text-white truncate">{title}</p>
          <p className="text-[10px] text-[#F8E074] font-medium">
            {tasks.length} sub-tasks · {totalMinutes} min total
          </p>
        </div>
      </div>

      {/* Branched Sub-Task Nodes */}
      <div className="relative ml-5 pl-6 pt-3 flex flex-col gap-2.5">
        {/* Vertical trunk line */}
        <div className="absolute left-0 top-0 bottom-5 w-[2px] bg-gradient-to-b from-[#F8E074]/60 via-white/25 to-white/10" />

        {tasks.map((task, idx) => {
          const isDone = task.status === 'completed';
          return (
            <div key={task.id || idx} className="relative flex items-center">
              {/* Curved branch connector */}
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
                      <p className="text-[10px] text-white/55 truncate">{task.description}</p>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-[10px] text-white/70 bg-white/10 px-2 py-0.5 rounded-full flex items-center gap-1">
                    <Clock className="w-2.5 h-2.5" /> {task.estimated_minutes}m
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
        })}
      </div>
    </div>
  );
};
