import React, { useMemo } from 'react';
import { Flame, Maximize2, CalendarDays } from 'lucide-react';
import type { FocusSession } from '../types/doit';

export interface DayFocusSummary {
  dateKey: string;
  minutes: number;
  sessionsCount: number;
  taskTitles: string[];
}

export function toLocalDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function aggregateFocusByDay(sessions: FocusSession[]): {
  byDay: Map<string, DayFocusSummary>;
  currentStreak: number;
  bestStreak: number;
  activeDays: number;
  totalMinutes: number;
} {
  const byDay = new Map<string, DayFocusSummary>();

  for (const s of sessions) {
    if (!s.started_at) continue;
    const mins = Math.max(0, Number(s.actual_minutes ?? s.planned_minutes ?? 0));
    if (mins <= 0) continue;
    const dt = new Date(s.started_at);
    if (Number.isNaN(dt.getTime())) continue;
    const key = toLocalDateKey(dt);
    const existing = byDay.get(key) || {
      dateKey: key,
      minutes: 0,
      sessionsCount: 0,
      taskTitles: [],
    };
    existing.minutes += mins;
    existing.sessionsCount += 1;
    if (s.task_title && !existing.taskTitles.includes(s.task_title)) {
      existing.taskTitles.push(s.task_title);
    }
    byDay.set(key, existing);
  }

  const sortedKeys = Array.from(byDay.keys()).sort();
  let bestStreak = 0;
  let running = 0;
  let prevTime: number | null = null;

  for (const key of sortedKeys) {
    const [y, m, d] = key.split('-').map(Number);
    const curTime = Date.UTC(y, m - 1, d);
    if (prevTime !== null && curTime - prevTime === 86400000) {
      running += 1;
    } else {
      running = 1;
    }
    if (running > bestStreak) bestStreak = running;
    prevTime = curTime;
  }

  // Current streak: count backwards from today (or yesterday if not focused yet today)
  const today = new Date();
  const todayKey = toLocalDateKey(today);
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  const yesterdayKey = toLocalDateKey(yesterday);

  let currentStreak = 0;
  let cursor: Date | null = byDay.has(todayKey)
    ? new Date(today)
    : byDay.has(yesterdayKey)
      ? yesterday
      : null;

  while (cursor && byDay.has(toLocalDateKey(cursor))) {
    currentStreak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }

  let totalMinutes = 0;
  byDay.forEach((v) => {
    totalMinutes += v.minutes;
  });

  return {
    byDay,
    currentStreak,
    bestStreak,
    activeDays: byDay.size,
    totalMinutes,
  };
}

export function getHeatCellClass(minutes: number): string {
  if (minutes <= 0) return 'bg-white/10 border-white/10';
  if (minutes < 25) return 'bg-[#F8E074]/30 border-[#F8E074]/35';
  if (minutes < 60) return 'bg-[#F8E074]/55 border-[#F8E074]/60';
  if (minutes < 120) return 'bg-[#F8E074]/80 border-[#F8E074]/85';
  return 'bg-[#F8E074] border-[#F8E074] shadow-[0_0_8px_rgba(248,224,116,0.45)]';
}

interface Props {
  sessions: FocusSession[];
  onExpand: () => void;
  arrangeMode?: boolean;
}

export const FocusHeatmapWidget: React.FC<Props> = ({
  sessions,
  onExpand,
  arrangeMode = false,
}) => {
  const stats = useMemo(() => aggregateFocusByDay(sessions), [sessions]);

  // Build last 12 weeks (84 days) aligned to end today
  const weeks = useMemo(() => {
    const today = new Date();
    const totalDays = 84;
    const start = new Date(today);
    start.setDate(today.getDate() - (totalDays - 1));
    // Align to Sunday start
    start.setDate(start.getDate() - start.getDay());

    const cols: Array<Array<{ dateKey: string; minutes: number; label: string }>> = [];
    const cursor = new Date(start);
    while (cursor <= today || cols.length < 12) {
      const col: Array<{ dateKey: string; minutes: number; label: string }> = [];
      for (let d = 0; d < 7; d++) {
        const key = toLocalDateKey(cursor);
        const mins = stats.byDay.get(key)?.minutes ?? 0;
        const label = cursor.toLocaleDateString(undefined, {
          month: 'short',
          day: 'numeric',
        });
        col.push({ dateKey: key, minutes: mins, label });
        cursor.setDate(cursor.getDate() + 1);
      }
      cols.push(col);
      if (cols.length >= 14) break;
    }
    return cols;
  }, [stats.byDay]);

  return (
    <div
      onClick={() => {
        if (!arrangeMode) onExpand();
      }}
      className="h-full flex flex-col justify-between gap-3.5 cursor-pointer group"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-xl bg-[#F8E074]/20 text-[#F8E074] flex items-center justify-center shrink-0">
            <CalendarDays className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-white">Focus Streak Heatmap</h2>
            <p className="text-[11px] text-white/60">Click to explore month-by-month streaks</p>
          </div>
        </div>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            if (!arrangeMode) onExpand();
          }}
          className="glass-pill px-2.5 py-1 rounded-full text-[11px] font-semibold text-white/85 group-hover:bg-[#F8E074] group-hover:text-[#2F313E] flex items-center gap-1 transition cursor-pointer shrink-0"
        >
          <Maximize2 className="w-3 h-3" /> Months
        </button>
      </div>

      {/* Compact Streak Strip */}
      <div className="grid grid-cols-3 gap-2">
        <div className="glass-inner rounded-xl px-3 py-2">
          <span className="text-[10px] text-white/55 block">Current Streak</span>
          <span className="text-sm font-bold text-[#F8E074] flex items-center gap-1">
            <Flame className="w-3.5 h-3.5" /> {stats.currentStreak}d
          </span>
        </div>
        <div className="glass-inner rounded-xl px-3 py-2">
          <span className="text-[10px] text-white/55 block">Best Streak</span>
          <span className="text-sm font-bold text-white">{stats.bestStreak}d</span>
        </div>
        <div className="glass-inner rounded-xl px-3 py-2">
          <span className="text-[10px] text-white/55 block">Active Days</span>
          <span className="text-sm font-bold text-[#C8D6FA]">{stats.activeDays}</span>
        </div>
      </div>

      {/* Rolling 12-Week Daily Grid */}
      <div className="overflow-x-auto pb-1">
        <div className="flex items-center gap-1.5 min-w-max">
          {weeks.map((col, wIdx) => (
            <div key={wIdx} className="flex flex-col gap-1.5">
              {col.map((cell) => (
                <div
                  key={cell.dateKey}
                  title={`${cell.label}: ${cell.minutes} min focused`}
                  className={`w-3.5 h-3.5 rounded-[4px] border transition ${getHeatCellClass(
                    cell.minutes
                  )}`}
                />
              ))}
            </div>
          ))}
        </div>
      </div>

      <div className="flex items-center justify-between text-[10px] text-white/55">
        <span>Last 12 weeks</span>
        <div className="flex items-center gap-1">
          <span>Less</span>
          <span className="w-2.5 h-2.5 rounded-[3px] bg-white/10" />
          <span className="w-2.5 h-2.5 rounded-[3px] bg-[#F8E074]/30" />
          <span className="w-2.5 h-2.5 rounded-[3px] bg-[#F8E074]/60" />
          <span className="w-2.5 h-2.5 rounded-[3px] bg-[#F8E074]" />
          <span>More</span>
        </div>
      </div>
    </div>
  );
};
