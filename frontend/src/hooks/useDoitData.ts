import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../context/AuthContext';
import { doitApi } from '../lib/doitApi';
import type {
  DailyProgress,
  DraftPlan,
  FocusSession,
  Reminder,
  Task,
  TaskPlan,
  TaskPriority,
  TaskStatus,
} from '../types/doit';

const DEMO_TASKS_KEY = 'doit_demo_tasks_v1';
const DEMO_PLANS_KEY = 'doit_demo_plans_v1';
const DEMO_FOCUS_KEY = 'doit_demo_focus_v1';
const DEMO_SESSIONS_KEY = 'doit_demo_sessions_v1';
const DEMO_REMINDERS_KEY = 'doit_demo_reminders_v1';

const SEED_SESSIONS: FocusSession[] = [
  {
    id: 'demo-s1',
    task_id: 'demo-t1',
    task_title: 'Update resume highlights',
    task_priority: 'high',
    started_at: new Date(Date.now() - 3.5 * 3600 * 1000).toISOString(),
    ended_at: new Date(Date.now() - 2.75 * 3600 * 1000).toISOString(),
    planned_minutes: 45,
    actual_minutes: 45,
    status: 'completed',
  },
  {
    id: 'demo-s2',
    task_id: 'demo-t2',
    task_title: 'Revise system design patterns',
    task_priority: 'high',
    started_at: new Date(Date.now() - 2 * 3600 * 1000).toISOString(),
    ended_at: new Date(Date.now() - 1.25 * 3600 * 1000).toISOString(),
    planned_minutes: 45,
    actual_minutes: 40,
    status: 'completed',
  },
  {
    id: 'demo-s3',
    task_id: 'demo-t3',
    task_title: 'Finish project documentation',
    task_priority: 'medium',
    started_at: new Date(Date.now() - 45 * 60 * 1000).toISOString(),
    ended_at: new Date(Date.now() - 20 * 60 * 1000).toISOString(),
    planned_minutes: 30,
    actual_minutes: 25,
    status: 'completed',
  },
];

const SEED_TASKS: Task[] = [
  {
    id: 'demo-t1',
    plan_id: 'demo-p1',
    title: 'Update resume highlights',
    description: 'Tailor experience bullets for target roles',
    status: 'completed',
    priority: 'high',
    estimated_minutes: 45,
    sort_order: 0,
  },
  {
    id: 'demo-t2',
    plan_id: 'demo-p1',
    title: 'Revise system design patterns',
    description: 'Caching, queues & rate limiting notes',
    status: 'in_progress',
    priority: 'high',
    estimated_minutes: 60,
    sort_order: 1,
  },
  {
    id: 'demo-t3',
    plan_id: 'demo-p1',
    title: 'Finish project documentation',
    description: 'Architecture diagram & API spec README',
    status: 'pending',
    priority: 'medium',
    estimated_minutes: 45,
    sort_order: 2,
  },
];

const SEED_PLANS: TaskPlan[] = [
  {
    id: 'demo-p1',
    title: 'Interview & Docs Sprint',
    goal: 'Update resume, revise system design, and finish project docs in 3 hours',
    available_minutes: 180,
    status: 'active',
    created_at: new Date().toISOString(),
    tasks: SEED_TASKS,
  },
];

function readStore<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeStore<T>(key: string, val: T) {
  try {
    localStorage.setItem(key, JSON.stringify(val));
  } catch {
    // ignore storage quota errors
  }
}

export function useTasks() {
  const { isDemoMode } = useAuth();
  return useQuery<Task[]>({
    queryKey: ['tasks', isDemoMode],
    queryFn: async () => {
      if (isDemoMode) return readStore<Task[]>(DEMO_TASKS_KEY, SEED_TASKS);
      return doitApi.listTasks();
    },
  });
}

export function usePlans() {
  const { isDemoMode } = useAuth();
  return useQuery<TaskPlan[]>({
    queryKey: ['plans', isDemoMode],
    queryFn: async () => {
      if (isDemoMode) {
        const plans = readStore<TaskPlan[]>(DEMO_PLANS_KEY, SEED_PLANS);
        const tasks = readStore<Task[]>(DEMO_TASKS_KEY, SEED_TASKS);
        return plans.map((p) => ({
          ...p,
          tasks: tasks.filter((t) => t.plan_id === p.id),
        }));
      }
      return doitApi.listPlans();
    },
  });
}

export function useDailyProgress() {
  const { isDemoMode } = useAuth();
  return useQuery<DailyProgress>({
    queryKey: ['progress', isDemoMode],
    queryFn: async () => {
      if (isDemoMode) {
        const tasks = readStore<Task[]>(DEMO_TASKS_KEY, SEED_TASKS).filter(
          (t) => t.status !== 'cancelled'
        );
        const total = tasks.length;
        const completed = tasks.filter((t) => t.status === 'completed').length;
        return {
          date: new Date().toISOString().slice(0, 10),
          total_tasks: total,
          completed_tasks: completed,
          pending_tasks: tasks.filter((t) => t.status === 'pending').length,
          in_progress_tasks: tasks.filter((t) => t.status === 'in_progress').length,
          blocked_tasks: tasks.filter((t) => t.status === 'blocked').length,
          focus_minutes: completed * 45 + 25,
          completion_percentage: total ? Math.round((completed / total) * 1000) / 10 : 0,
        };
      }
      return doitApi.getDailyProgress();
    },
  });
}

export function useReminders() {
  const { isDemoMode } = useAuth();
  return useQuery<Reminder[]>({
    queryKey: ['reminders', isDemoMode],
    queryFn: async () => {
      if (isDemoMode) return readStore<Reminder[]>(DEMO_REMINDERS_KEY, []);
      return doitApi.listReminders();
    },
  });
}

export function useActiveFocus() {
  const { isDemoMode } = useAuth();
  return useQuery<FocusSession | null>({
    queryKey: ['focus-active', isDemoMode],
    queryFn: async () => {
      if (isDemoMode) return readStore<FocusSession | null>(DEMO_FOCUS_KEY, null);
      return doitApi.getActiveFocus();
    },
  });
}

export function useFocusSessions() {
  const { isDemoMode } = useAuth();
  return useQuery<FocusSession[]>({
    queryKey: ['focus-sessions', isDemoMode],
    queryFn: async () => {
      if (isDemoMode) return readStore<FocusSession[]>(DEMO_SESSIONS_KEY, SEED_SESSIONS);
      return doitApi.listFocusSessions();
    },
  });
}

export function useDoitMutations() {
  const { isDemoMode } = useAuth();
  const qc = useQueryClient();

  const invalidateAll = () => {
    void qc.invalidateQueries({ queryKey: ['tasks'] });
    void qc.invalidateQueries({ queryKey: ['plans'] });
    void qc.invalidateQueries({ queryKey: ['progress'] });
    void qc.invalidateQueries({ queryKey: ['focus-active'] });
    void qc.invalidateQueries({ queryKey: ['focus-sessions'] });
    void qc.invalidateQueries({ queryKey: ['reminders'] });
  };

  const createTask = useMutation({
    mutationFn: async (payload: {
      title: string;
      description?: string;
      priority?: TaskPriority;
      estimated_minutes?: number;
    }) => {
      if (isDemoMode) {
        const tasks = readStore<Task[]>(DEMO_TASKS_KEY, SEED_TASKS);
        const created: Task = {
          id: crypto.randomUUID(),
          title: payload.title,
          description: payload.description ?? '',
          status: 'pending',
          priority: payload.priority ?? 'medium',
          estimated_minutes: payload.estimated_minutes ?? 30,
          sort_order: tasks.length,
        };
        writeStore(DEMO_TASKS_KEY, [...tasks, created]);
        return created;
      }
      return doitApi.createTask(payload);
    },
    onSuccess: invalidateAll,
  });

  const updateTask = useMutation({
    mutationFn: async ({
      id,
      patch,
    }: {
      id: string;
      patch: Partial<{ title: string; status: TaskStatus; priority: TaskPriority; estimated_minutes: number }>;
    }) => {
      if (isDemoMode) {
        const tasks = readStore<Task[]>(DEMO_TASKS_KEY, SEED_TASKS);
        const next = tasks.map((t) => (t.id === id ? { ...t, ...patch } : t));
        writeStore(DEMO_TASKS_KEY, next);
        return next.find((t) => t.id === id)!;
      }
      return doitApi.updateTask(id, patch);
    },
    onSuccess: invalidateAll,
  });

  const deleteTask = useMutation({
    mutationFn: async (id: string) => {
      if (isDemoMode) {
        const tasks = readStore<Task[]>(DEMO_TASKS_KEY, SEED_TASKS);
        writeStore(
          DEMO_TASKS_KEY,
          tasks.filter((t) => t.id !== id)
        );
        return { deleted: true, id };
      }
      return doitApi.deleteTask(id);
    },
    onSuccess: invalidateAll,
  });

  const approvePlan = useMutation({
    mutationFn: async (plan: DraftPlan) => {
      const idempotency_key = `plan-${crypto.randomUUID()}`;
      if (isDemoMode) {
        const planId = crypto.randomUUID();
        const existingTasks = readStore<Task[]>(DEMO_TASKS_KEY, SEED_TASKS);
        const newTasks: Task[] = plan.tasks.map((item, idx) => ({
          id: crypto.randomUUID(),
          plan_id: planId,
          title: item.title,
          description: item.description,
          status: 'pending',
          priority: item.priority,
          estimated_minutes: item.estimated_minutes,
          milestone_label: item.milestone_label,
          scheduled_date: item.scheduled_date,
          sort_order: idx,
        }));
        writeStore(DEMO_TASKS_KEY, [...existingTasks, ...newTasks]);
        const existingPlans = readStore<TaskPlan[]>(DEMO_PLANS_KEY, SEED_PLANS);
        const savedPlan: TaskPlan = {
          id: planId,
          title: plan.title,
          goal: plan.goal,
          available_minutes: plan.available_minutes,
          horizon_type: plan.horizon_type,
          duration_label: plan.duration_label,
          status: 'active',
          created_at: new Date().toISOString(),
          tasks: newTasks,
        };
        writeStore(DEMO_PLANS_KEY, [savedPlan, ...existingPlans]);
        return savedPlan;
      }
      return doitApi.approvePlan({
        title: plan.title,
        goal: plan.goal,
        available_minutes: plan.available_minutes,
        horizon_type: plan.horizon_type,
        duration_label: plan.duration_label,
        tasks: plan.tasks,
        idempotency_key,
        superseded_plan_id: plan.superseded_plan_id,
      });
    },
    onSuccess: invalidateAll,
  });

  const startFocus = useMutation({
    mutationFn: async (payload: { task_id: string; planned_minutes: number }) => {
      if (isDemoMode) {
        const session: FocusSession = {
          id: crypto.randomUUID(),
          task_id: payload.task_id,
          started_at: new Date().toISOString(),
          planned_minutes: payload.planned_minutes,
          status: 'active',
        };
        writeStore(DEMO_FOCUS_KEY, session);
        const tasks = readStore<Task[]>(DEMO_TASKS_KEY, SEED_TASKS);
        writeStore(
          DEMO_TASKS_KEY,
          tasks.map((t) =>
            t.id === payload.task_id && t.status === 'pending' ? { ...t, status: 'in_progress' } : t
          )
        );
        return session;
      }
      return doitApi.startFocus(payload);
    },
    onSuccess: invalidateAll,
  });

  const finishFocus = useMutation({
    onMutate: async ({
      markTaskCompleted = false,
      markTaskBlocked = false,
    }: {
      sessionId: string;
      markTaskCompleted?: boolean;
      markTaskBlocked?: boolean;
    }) => {
      const prevActive = qc.getQueryData<FocusSession | null>(['focus-active']);
      qc.setQueryData(['focus-active'], null);
      if (prevActive?.task_id && (markTaskCompleted || markTaskBlocked)) {
        qc.setQueryData<Task[]>(['tasks'], (old) =>
          (old || []).map((t) =>
            t.id === prevActive.task_id
              ? { ...t, status: markTaskCompleted ? 'completed' : 'blocked' }
              : t
          )
        );
      }
    },
    mutationFn: async ({
      sessionId,
      markTaskCompleted = false,
      markTaskBlocked = false,
    }: {
      sessionId: string;
      markTaskCompleted?: boolean;
      markTaskBlocked?: boolean;
    }) => {
      if (isDemoMode) {
        const active = readStore<FocusSession | null>(DEMO_FOCUS_KEY, null);
        writeStore(DEMO_FOCUS_KEY, null);
        if (active && (markTaskCompleted || markTaskBlocked)) {
          const tasks = readStore<Task[]>(DEMO_TASKS_KEY, SEED_TASKS);
          writeStore(
            DEMO_TASKS_KEY,
            tasks.map((t) =>
              t.id === active.task_id
                ? { ...t, status: markTaskCompleted ? 'completed' : 'blocked' }
                : t
            )
          );
        }
        return active;
      }
      return doitApi.finishFocus(sessionId, {
        mark_task_completed: markTaskCompleted,
        mark_task_blocked: markTaskBlocked,
      });
    },
    onSuccess: invalidateAll,
  });

  const createReminder = useMutation({
    mutationFn: async (payload: { message: string; remind_at: string; task_id?: string | null }) => {
      if (isDemoMode) {
        const list = readStore<Reminder[]>(DEMO_REMINDERS_KEY, []);
        const created: Reminder = {
          id: crypto.randomUUID(),
          message: payload.message,
          remind_at: payload.remind_at,
          task_id: payload.task_id,
          status: 'scheduled',
        };
        writeStore(DEMO_REMINDERS_KEY, [...list, created]);
        return created;
      }
      return doitApi.createReminder(payload);
    },
    onSuccess: invalidateAll,
  });

  const cancelReminder = useMutation({
    mutationFn: async (id: string) => {
      if (isDemoMode) {
        const list = readStore<Reminder[]>(DEMO_REMINDERS_KEY, []);
        writeStore(
          DEMO_REMINDERS_KEY,
          list.filter((r) => r.id !== id)
        );
        return { id, status: 'cancelled' };
      }
      return doitApi.cancelReminder(id);
    },
    onSuccess: invalidateAll,
  });

  return {
    createTask,
    updateTask,
    deleteTask,
    approvePlan,
    startFocus,
    finishFocus,
    createReminder,
    cancelReminder,
  };
}
