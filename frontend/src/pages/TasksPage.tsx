import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Clock,
  AlertCircle,
  CheckCircle2,
  Circle,
  PlayCircle,
  Plus,
  Trash2,
  Play,
  Sparkles,
  Gauge,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { doitApi } from '../lib/doitApi';
import { useDoitMutations, useTasks } from '../hooks/useDoitData';
import type { PrismTaskAnalysis, Task, TaskPriority, TaskStatus } from '../types/doit';

const columns: { status: TaskStatus; title: string; icon: React.ReactNode; badge: string }[] = [
  { status: 'pending', title: 'Pending', icon: <Circle className="w-4 h-4 text-[#C8D6FA]" />, badge: 'bg-[#C8D6FA]/20 text-[#C8D6FA]' },
  { status: 'in_progress', title: 'In Progress', icon: <PlayCircle className="w-4 h-4 text-[#F8E074]" />, badge: 'bg-[#F8E074]/20 text-[#F8E074]' },
  { status: 'completed', title: 'Completed', icon: <CheckCircle2 className="w-4 h-4 text-emerald-300" />, badge: 'bg-emerald-400/20 text-emerald-200' },
  { status: 'blocked', title: 'Blocked', icon: <AlertCircle className="w-4 h-4 text-rose-300" />, badge: 'bg-rose-400/20 text-rose-200' },
];

export const TasksPage: React.FC = () => {
  const navigate = useNavigate();
  const { isDemoMode } = useAuth();
  const { data: tasks = [] } = useTasks();
  const { createTask, updateTask, deleteTask } = useDoitMutations();

  const [title, setTitle] = useState('');
  const [minutes, setMinutes] = useState(30);
  const [priority, setPriority] = useState<TaskPriority>('medium');
  const [riskByTask, setRiskByTask] = useState<Record<string, PrismTaskAnalysis>>({});
  const [analyzingId, setAnalyzingId] = useState<string | null>(null);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    await createTask.mutateAsync({
      title: title.trim(),
      estimated_minutes: minutes,
      priority,
    });
    setTitle('');
  };

  const handleAnalyzeRisk = async (task: Task) => {
    setAnalyzingId(task.id);
    try {
      if (isDemoMode) {
        await new Promise((r) => setTimeout(r, 300));
        const high = task.estimated_minutes >= 45;
        setRiskByTask((prev) => ({
          ...prev,
          [task.id]: {
            model: 'sarvam-prism',
            risk_score: high ? 3.2 : 1.4,
            risk_label: high ? 'high' : 'low',
            needs_breakdown: high,
            needs_breakdown_probability: high ? 0.86 : 0.24,
            friction_type: high ? 'overwhelm' : 'other',
            friction_probability: high ? 0.81 : 0.78,
            recommendation: high
              ? 'This task feels big. Split it into a tiny 2-minute starter step so getting started feels effortless.'
              : 'Looks manageable! Jump straight into Focus Mode and knock it out.',
          },
        }));
        return;
      }

      const res = await doitApi.analyzeTaskRisk({
        title: task.title,
        description: task.description,
        estimated_minutes: task.estimated_minutes,
        priority: task.priority,
      });
      setRiskByTask((prev) => ({ ...prev, [task.id]: res }));
    } catch {
      // keep UI clean on error
    } finally {
      setAnalyzingId(null);
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 px-1">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-white">My Tasks</h1>
          <p className="text-sm text-white/70 mt-1">
            Check Procrastination Risk with <span className="text-[#F8E074] font-medium">sarvam-prism</span> or jump straight into Focus Mode.
          </p>
        </div>

        {/* Inline Quick Task Form */}
        <form
          onSubmit={handleAdd}
          className="glass-panel rounded-full p-1.5 flex items-center gap-2 max-w-xl w-full md:w-auto"
        >
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Quick add task..."
            className="flex-1 bg-transparent px-3.5 py-1.5 text-sm text-white placeholder:text-white/55 focus:outline-none min-w-0"
          />
          <input
            type="number"
            min={5}
            max={480}
            value={minutes}
            onChange={(e) => setMinutes(Number(e.target.value) || 30)}
            title="Estimated minutes"
            className="w-14 bg-white/10 rounded-full px-2 py-1.5 text-xs text-center text-white focus:outline-none"
          />
          <select
            value={priority}
            onChange={(e) => setPriority(e.target.value as TaskPriority)}
            className="bg-[#3A3C4A] rounded-full px-2.5 py-1.5 text-xs text-white focus:outline-none"
          >
            <option value="high">High</option>
            <option value="medium">Med</option>
            <option value="low">Low</option>
          </select>
          <button
            type="submit"
            disabled={createTask.isPending}
            className="bg-white text-[#2F313E] hover:bg-[#F8E074] font-semibold text-xs px-4 py-2 rounded-full flex items-center gap-1 transition cursor-pointer shrink-0"
          >
            <Plus className="w-3.5 h-3.5" /> Add
          </button>
        </form>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        {columns.map((col) => {
          const items = tasks.filter((t) => t.status === col.status);
          return (
            <div key={col.status} className="glass-panel rounded-[26px] p-4 flex flex-col gap-3 min-h-[340px]">
              <div className="flex items-center justify-between px-1">
                <div className="flex items-center gap-2">
                  {col.icon}
                  <h2 className="font-semibold text-sm text-white">{col.title}</h2>
                </div>
                <span className={`text-xs font-semibold px-2.5 py-0.5 rounded-full ${col.badge}`}>
                  {items.length}
                </span>
              </div>

              <div className="flex flex-col gap-3">
                {items.length === 0 && (
                  <p className="text-xs text-white/40 text-center py-8">No tasks here</p>
                )}
                {items.map((item) => {
                  const risk = riskByTask[item.id];
                  const isHighRisk = risk && (risk.risk_label === 'high' || risk.risk_label === 'very_high' || risk.needs_breakdown);

                  return (
                    <div key={item.id} className="glass-inner rounded-2xl p-3.5 flex flex-col gap-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-sm font-medium text-white leading-snug">{item.title}</p>
                        <button
                          type="button"
                          onClick={() => deleteTask.mutate(item.id)}
                          title="Delete task"
                          className="text-white/35 hover:text-rose-300 transition cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <div className="flex items-center justify-between text-[11px] text-white/65">
                        <span className="uppercase tracking-wide font-semibold text-[#F8E074]">
                          {item.priority}
                        </span>
                        <span className="flex items-center gap-1">
                          <Clock className="w-3 h-3" /> {item.estimated_minutes}m
                        </span>
                      </div>

                      {/* Sarvam Prism Risk Meter Output */}
                      {risk && (
                        <div
                          className={`rounded-xl p-2.5 text-[11px] flex flex-col gap-1.5 border ${
                            isHighRisk
                              ? 'bg-amber-400/15 border-amber-300/35 text-amber-100'
                              : 'bg-emerald-400/12 border-emerald-300/25 text-emerald-100'
                          }`}
                        >
                          <div className="flex items-center justify-between font-semibold">
                            <span className="flex items-center gap-1 capitalize">
                              <Gauge className="w-3.5 h-3.5" />
                              {risk.risk_label.replace('_', ' ')} risk
                            </span>
                            <span>{Math.round(risk.needs_breakdown_probability * 100)}% split</span>
                          </div>
                          <p className="text-[10px] opacity-85 leading-snug">
                            Friction: <strong className="capitalize">{risk.friction_type.replace('_', ' ')}</strong> ({Math.round(risk.friction_probability * 100)}%) — {risk.recommendation}
                          </p>
                          {risk.needs_breakdown && (
                            <button
                              type="button"
                              onClick={() =>
                                navigate(
                                  `/assistant?replan=${encodeURIComponent(
                                    `Sarvam Prism flagged "${item.title}" (${item.estimated_minutes}m) as ${risk.risk_label} procrastination risk (${risk.friction_type}). Break it into a 2-minute micro-step and smaller subtasks.`
                                  )}`
                                )
                              }
                              className="self-start mt-0.5 text-[10px] font-semibold bg-[#F8E074] text-[#2B2D3A] px-2.5 py-1 rounded-full flex items-center gap-1 cursor-pointer"
                            >
                              <Sparkles className="w-3 h-3" /> Split into 2-min step
                            </button>
                          )}
                        </div>
                      )}

                      <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/10">
                        <select
                          value={item.status}
                          onChange={(e) =>
                            updateTask.mutate({
                              id: item.id,
                              patch: { status: e.target.value as TaskStatus },
                            })
                          }
                          className="bg-[#343644] text-white/90 text-[11px] rounded-lg px-2 py-1 border border-white/10 focus:outline-none"
                        >
                          <option value="pending">Pending</option>
                          <option value="in_progress">In Progress</option>
                          <option value="completed">Completed</option>
                          <option value="blocked">Blocked</option>
                        </select>

                        <div className="flex items-center gap-2">
                          {item.status !== 'completed' && (
                            <button
                              type="button"
                              disabled={analyzingId === item.id}
                              onClick={() => void handleAnalyzeRisk(item)}
                              title="Analyze Procrastination Risk with Sarvam Prism"
                              className="text-[11px] font-medium text-[#C8D6FA] hover:text-white flex items-center gap-1 cursor-pointer disabled:opacity-50"
                            >
                              <Gauge className="w-3 h-3" />
                              {analyzingId === item.id ? '...' : 'Risk'}
                            </button>
                          )}
                          {item.status !== 'completed' && (
                            <button
                              type="button"
                              onClick={() => navigate(`/focus?taskId=${item.id}`)}
                              className="text-[11px] font-semibold text-[#F8E074] hover:underline flex items-center gap-1 cursor-pointer"
                            >
                              <Play className="w-3 h-3 fill-current" /> Focus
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
        })}
      </div>
    </div>
  );
};
