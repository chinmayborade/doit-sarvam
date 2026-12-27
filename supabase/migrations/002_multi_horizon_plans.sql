-- Multi-horizon task breakdown support (Months -> Weeks -> Days -> Hours)
ALTER TABLE public.task_plans
  ADD COLUMN IF NOT EXISTS horizon_type text NOT NULL DEFAULT 'hours'
    CHECK (horizon_type IN ('hours', 'days', 'weeks', 'months')),
  ADD COLUMN IF NOT EXISTS duration_label text NOT NULL DEFAULT '';

ALTER TABLE public.tasks
  ADD COLUMN IF NOT EXISTS milestone_label text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS scheduled_date date;

CREATE INDEX IF NOT EXISTS idx_tasks_user_scheduled_date
  ON public.tasks (user_id, scheduled_date)
  WHERE scheduled_date IS NOT NULL;
