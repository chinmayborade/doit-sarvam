export type TaskStatus = 'pending' | 'in_progress' | 'completed' | 'blocked' | 'cancelled';
export type TaskPriority = 'low' | 'medium' | 'high';
export type HorizonType = 'hours' | 'days' | 'weeks' | 'months';
export type BlockerCategory =
  | 'lack_of_time'
  | 'task_complexity'
  | 'missing_information'
  | 'low_motivation'
  | 'external_interruption'
  | 'other';

export interface Task {
  id: string;
  plan_id?: string | null;
  parent_task_id?: string | null;
  title: string;
  description: string;
  status: TaskStatus;
  priority: TaskPriority;
  estimated_minutes: number;
  milestone_label?: string;
  scheduled_date?: string | null;
  scheduled_start?: string | null;
  deadline?: string | null;
  sort_order?: number;
  completed_at?: string | null;
  created_at?: string;
}

export interface DraftTaskItem {
  title: string;
  description: string;
  estimated_minutes: number;
  priority: TaskPriority;
  sort_order: number;
  milestone_label?: string;
  scheduled_date?: string | null;
}

export interface DraftPlan {
  title: string;
  goal: string;
  available_minutes: number;
  horizon_type?: HorizonType;
  duration_label?: string;
  tasks: DraftTaskItem[];
  conflict_note?: string | null;
  is_replan?: boolean;
  superseded_plan_id?: string | null;
}

export interface TaskPlan {
  id: string;
  title: string;
  goal: string;
  available_minutes: number;
  horizon_type?: HorizonType;
  duration_label?: string;
  status: string;
  created_at: string;
  tasks: Task[];
}

export interface ToolActivity {
  tool_name: string;
  status: 'pending' | 'succeeded' | 'failed' | 'awaiting_approval';
  summary: string;
  result?: Record<string, unknown> | null;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  draft_plan?: DraftPlan | null;
  tool_activities?: ToolActivity[];
  plan_approved?: boolean;
}

export interface ConversationSummary {
  id: string;
  title: string;
  created_at: string;
}

export interface FocusSession {
  id: string;
  task_id: string;
  task_title?: string;
  task_priority?: TaskPriority;
  started_at: string;
  ended_at?: string | null;
  planned_minutes: number;
  actual_minutes?: number | null;
  status: 'active' | 'paused' | 'completed' | 'abandoned';
}

export interface Reminder {
  id: string;
  task_id?: string | null;
  message: string;
  remind_at: string;
  status: 'scheduled' | 'delivered' | 'dismissed' | 'cancelled';
}

export interface DailyProgress {
  date: string;
  total_tasks: number;
  completed_tasks: number;
  pending_tasks: number;
  in_progress_tasks: number;
  blocked_tasks: number;
  focus_minutes: number;
  completion_percentage: number;
}

export interface PrismTaskAnalysis {
  model: string;
  risk_score: number;
  risk_label: string;
  needs_breakdown: boolean;
  needs_breakdown_probability: number;
  friction_type: string;
  friction_probability: number;
  recommendation: string;
}

export interface PrismBlockerTriage {
  model: string;
  blocker_category: string;
  blocker_probability: number;
  needs_replan: boolean;
  needs_replan_probability: number;
  urgency_label: string;
  urgency_score: number;
  suggested_action: string;
}
