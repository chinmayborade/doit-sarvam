import React, { useMemo, useState } from 'react';
import { X, Flame, CalendarDays, Clock, Trophy, ChevronLeft, ChevronRight } from 'lucide-react';
import {
  aggregateFocusByDay,
  getHeatCellClass,
  toLocalDateKey,
  type DayFocusSummary,
} from './FocusHeatmapWidget';
import type { FocusSession } from '../types/doit';

interface Props {
  open: boolean;
  onClose: () => void;
  sessions: FocusSession[];
}

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

export const FocusHeatmapModal: React.FC<Props> = ({ open, onClose, sessions }) => {
  const currentYear = new Date().getFullYear();
  const [year, setYear] = useState(currentYear);
  const [selectedDay, setSelectedDay] = useState<DayFocusSummary | null>(null);

  const stats = useMemo(() => aggregateFocusByDay(sessions), [sessions]);

  const monthsData = useMemo(() => {
    return MONTH_NAMES.map((name, monthIndex) => {
      const firstDay = new Date(year, monthIndex, 1);
      const startOffset = firstDay.getDay();
      const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();

      let monthMinutes = 0;
      let monthActiveDays = 0;
      let bestMonthStreak = 0;
      let runningStreak = 0;

      const cells: Array<{
        key: string;
        dayNum: number | null;
        summary: DayFocusSummary | null;
      }> = [];

      for (let i = 0; i < startOffset; i++) {
        cells.push({ key: `pad-${monthIndex}-${i}`, dayNum: null, summary: null });
      }

      for (let d = 1; d <= daysInMonth; d++) {
        const dt = new Date(year, monthIndex, d);
        const dateKey = toLocalDateKey(dt);
        const summary = stats.byDay.get(dateKey) ?? null;
        if (summary && summary.minutes > 0) {
          monthMinutes += summary.minutes;
          monthActiveDays += 1;
          runningStreak += 1;
          if (runningStreak > bestMonthStreak) bestMonthStreak = runningStreak;
        } else {
          runningStreak = 0;
        }
        cells.push({ key: dateKey, dayNum: d, summary });
      }

      return {
        name,
        monthIndex,
        monthMinutes,
        monthActiveDays,
        bestMonthStreak,
        cells,
      };
    });
  }, [stats.byDay, year]);

  if (!open) return null;

  const totalHours = (stats.totalMinutes / 60).toFixed(1);

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-md flex items-center justify-center p-3 sm:p-6"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="glass-panel rounded-[28px] p-5 sm:p-7 w-full max-w-6xl max-h-[90dvh] flex flex-col gap-5 overflow-hidden"
      >
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-white/10 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-[#F8E074]/20 text-[#F8E074] flex items-center justify-center">
              <CalendarDays className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-xl font-bold text-white">Month-by-Month Focus Streak</h2>
              <p className="text-xs text-white/65">
                Every day you focused across {year} — click any date to inspect sessions
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="glass-pill rounded-full px-2 py-1 flex items-center gap-2">
              <button
                type="button"
                onClick={() => setYear((y) => y - 1)}
                className="w-7 h-7 rounded-full hover:bg-white/15 flex items-center justify-center text-white cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="text-sm font-bold text-white px-1">{year}</span>
              <button
                type="button"
                onClick={() => setYear((y) => y + 1)}
                className="w-7 h-7 rounded-full hover:bg-white/15 flex items-center justify-center text-white cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="w-9 h-9 rounded-full hover:bg-white/15 flex items-center justify-center text-white/80 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 shrink-0">
          <div className="glass-inner rounded-2xl p-3.5">
            <span className="text-xs text-white/60 flex items-center gap-1.5">
              <Flame className="w-3.5 h-3.5 text-[#F8E074]" /> Current Streak
            </span>
            <p className="text-2xl font-bold text-[#F8E074] mt-1">{stats.currentStreak} days</p>
          </div>
          <div className="glass-inner rounded-2xl p-3.5">
            <span className="text-xs text-white/60 flex items-center gap-1.5">
              <Trophy className="w-3.5 h-3.5 text-[#C8D6FA]" /> Longest Streak
            </span>
            <p className="text-2xl font-bold text-white mt-1">{stats.bestStreak} days</p>
          </div>
          <div className="glass-inner rounded-2xl p-3.5">
            <span className="text-xs text-white/60 flex items-center gap-1.5">
              <CalendarDays className="w-3.5 h-3.5 text-emerald-300" /> Active Focus Days
            </span>
            <p className="text-2xl font-bold text-white mt-1">{stats.activeDays} days</p>
          </div>
          <div className="glass-inner rounded-2xl p-3.5">
            <span className="text-xs text-white/60 flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-[#F8E074]" /> Total Focused
            </span>
            <p className="text-2xl font-bold text-white mt-1">{totalHours} hrs</p>
          </div>
        </div>

        {/* Selected Day Inspector */}
        {selectedDay && (
          <div className="glass-inner rounded-2xl px-4 py-3 border border-[#F8E074]/40 flex flex-wrap items-center justify-between gap-3 shrink-0">
            <div>
              <p className="text-xs font-bold text-[#F8E074]">{selectedDay.dateKey}</p>
              <p className="text-sm text-white mt-0.5">
                <strong>{selectedDay.minutes} min</strong> focused across{' '}
                <strong>{selectedDay.sessionsCount}</strong> session
                {selectedDay.sessionsCount === 1 ? '' : 's'}
                {selectedDay.taskTitles.length > 0
                  ? ` · ${selectedDay.taskTitles.join(', ')}`
                  : ''}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSelectedDay(null)}
              className="text-xs text-white/65 hover:text-white cursor-pointer"
            >
              Clear
            </button>
          </div>
        )}

        {/* 12-Month Calendar Heatmap Grid */}
        <div className="flex-1 overflow-y-auto pr-1 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {monthsData.map((m) => (
            <div key={m.name} className="glass-inner rounded-2xl p-3.5 flex flex-col gap-2.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-white">{m.name}</h3>
                <span className="text-[11px] font-semibold text-[#F8E074]">
                  {m.monthMinutes}m · {m.bestMonthStreak}d streak
                </span>
              </div>

              <div className="grid grid-cols-7 gap-1 text-center">
                {WEEKDAYS.map((w, i) => (
                  <span key={i} className="text-[10px] text-white/45 font-semibold">
                    {w}
                  </span>
                ))}
                {m.cells.map((cell) => {
                  if (cell.dayNum === null) {
                    return <span key={cell.key} className="h-6" />;
                  }
                  const mins = cell.summary?.minutes ?? 0;
                  const isSelected = selectedDay?.dateKey === cell.key;
                  return (
                    <button
                      key={cell.key}
                      type="button"
                      onClick={() =>
                        setSelectedDay(
                          cell.summary ?? {
                            dateKey: cell.key,
                            minutes: 0,
                            sessionsCount: 0,
                            taskTitles: [],
                          }
                        )
                      }
                      title={`${m.name} ${cell.dayNum}, ${year}: ${mins} min focused`}
                      className={`h-6 rounded-md border text-[10px] font-semibold flex items-center justify-center transition cursor-pointer ${getHeatCellClass(
                        mins
                      )} ${mins >= 60 ? 'text-[#2B2D3A]' : 'text-white/80'} ${
                        isSelected ? 'ring-2 ring-white' : ''
                      }`}
                    >
                      {cell.dayNum}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
