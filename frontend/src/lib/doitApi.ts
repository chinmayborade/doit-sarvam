import { apiFetch } from './api';
import type {
  ConversationSummary,
  DailyProgress,
  DraftPlan,
  FocusSession,
  PrismBlockerTriage,
  PrismTaskAnalysis,
  Reminder,
  Task,
  TaskPlan,
  TaskPriority,
  TaskStatus,
  ToolActivity,
} from '../types/doit';

export interface ChatApiResponse {
  conversation_id: string | null;
  reply: string;
  draft_plan?: DraftPlan | null;
  tool_activities: ToolActivity[];
}

export const doitApi = {
  // Chat & Conversations
  sendChat: (payload: {
    message: string;
    conversation_id?: string | null;
    language?: string;
    coach_persona?: string;
  }) =>
    apiFetch<ChatApiResponse>('/api/chat', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  listConversations: () => apiFetch<ConversationSummary[]>('/api/conversations'),

  getConversation: (id: string) =>
    apiFetch<{ id: string; title: string; messages: Array<{ id: string; role: string; content: string; created_at: string; metadata?: Record<string, unknown> }> }>(
      `/api/conversations/${id}`
    ),

  // Plans
  listPlans: () => apiFetch<TaskPlan[]>('/api/plans'),

  approvePlan: (payload: {
    title: string;
    goal: string;
    available_minutes: number;
    horizon_type?: 'hours' | 'days' | 'weeks' | 'months';
    duration_label?: string;
    tasks: DraftPlan['tasks'];
    idempotency_key: string;
    superseded_plan_id?: string | null;
  }) =>
    apiFetch<TaskPlan>('/api/plans', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  createPlanFromDocument: (
    file: File,
    availableMinutes = 120,
    language = 'en-IN',
    instructions = ''
  ) => {
    const form = new FormData();
    form.append('file', file);
    form.append('available_minutes', String(availableMinutes));
    form.append('language', language);
    if (instructions.trim()) form.append('instructions', instructions.trim());
    return apiFetch<{ job_id: string; extracted_summary: string; draft_plan: DraftPlan }>(
      '/api/plans/from-document',
      { method: 'POST', body: form }
    );
  },

  // Tasks
  listTasks: (status?: TaskStatus) =>
    apiFetch<Task[]>(status ? `/api/tasks?status=${status}` : '/api/tasks'),

  createTask: (payload: {
    title: string;
    description?: string;
    priority?: TaskPriority;
    estimated_minutes?: number;
    deadline?: string | null;
  }) =>
    apiFetch<Task>('/api/tasks', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateTask: (
    id: string,
    payload: Partial<{
      title: string;
      description: string;
      status: TaskStatus;
      priority: TaskPriority;
      estimated_minutes: number;
    }>
  ) =>
    apiFetch<Task>(`/api/tasks/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  completeTask: (id: string) =>
    apiFetch<Task>(`/api/tasks/${id}/complete`, { method: 'POST' }),

  deleteTask: (id: string) =>
    apiFetch<{ deleted: boolean; id: string }>(`/api/tasks/${id}`, { method: 'DELETE' }),

  // Focus Sessions
  getActiveFocus: () => apiFetch<FocusSession | null>('/api/focus/active'),

  listFocusSessions: (limit = 50) =>
    apiFetch<FocusSession[]>(`/api/focus/sessions?limit=${limit}`),

  startFocus: (payload: { task_id: string; planned_minutes: number }) =>
    apiFetch<FocusSession>('/api/focus/start', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  finishFocus: (
    sessionId: string,
    payload: { mark_task_completed?: boolean; mark_task_blocked?: boolean; status?: 'completed' | 'abandoned' }
  ) =>
    apiFetch<FocusSession>(`/api/focus/${sessionId}/finish`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // Reminders
  listReminders: () => apiFetch<Reminder[]>('/api/reminders'),

  createReminder: (payload: { message: string; remind_at: string; task_id?: string | null }) =>
    apiFetch<Reminder>('/api/reminders', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  cancelReminder: (id: string) =>
    apiFetch<Reminder>(`/api/reminders/${id}`, { method: 'DELETE' }),

  // Progress
  getDailyProgress: () => apiFetch<DailyProgress>('/api/progress/daily'),

  // Sarvam Prism Decisions API
  analyzeTaskRisk: (payload: {
    title: string;
    description?: string;
    estimated_minutes?: number;
    priority?: TaskPriority;
  }) =>
    apiFetch<PrismTaskAnalysis>('/api/prism/analyze-task', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  triageBlocker: (payload: { task_title: string; blocker_note: string }) =>
    apiFetch<PrismBlockerTriage>('/api/prism/triage-blocker', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // Focus Mode Dynamic Task-Expert Mini-Agent & Live Web Resources
  askFocusExpert: (payload: {
    task_title: string;
    task_description?: string;
    plan_goal?: string;
    planned_minutes?: number;
    elapsed_minutes?: number;
    session_status?: string;
    next_task_title?: string;
    question: string;
    history?: Array<{ role: string; content: string }>;
    language?: string;
    coach_persona?: string;
  }) =>
    apiFetch<{
      expert_role: string;
      answer: string;
      runtime: string;
      session_id?: string | null;
      follow_up_questions: string[];
    }>(
      '/api/focus/expert/ask',
      { method: 'POST', body: JSON.stringify(payload) }
    ),

  getFocusResources: (payload: { task_title: string; plan_goal?: string }) =>
    apiFetch<{
      query: string;
      articles: Array<{ title: string; url: string; source: string; snippet: string }>;
      videos: Array<{ title: string; url: string; source: string; snippet: string }>;
      related_topics: string[];
    }>('/api/focus/expert/resources', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getFocusVoiceConfig: () =>
    apiFetch<{ pipecat_ready: boolean; pipeline: string; sample_rate: number }>(
      '/api/focus/voice/config'
    ),

  celebrateFocusTask: (payload: {
    task_title: string;
    planned_minutes: number;
    actual_minutes: number;
    next_task_title?: string;
    remaining_tasks_count?: number;
    language?: string;
    coach_persona?: string;
    include_audio?: boolean;
  }) =>
    apiFetch<{
      message: string;
      actual_minutes: number;
      planned_minutes: number;
      audio_base64?: string | null;
      content_type: string;
    }>('/api/focus/expert/celebrate', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
};
