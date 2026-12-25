-- ============================================================================
-- DOIT - AI — Initial Database Schema & Row Level Security (Supabase Postgres)
-- Aligned with PRD v1.0 Section 9 (Database Requirements)
-- ============================================================================

create extension if not exists "pgcrypto";

-- ----------------------------------------------------------------------------
-- 1. users (linked 1:1 with Supabase auth.users)
-- ----------------------------------------------------------------------------
create table if not exists public.users (
    id uuid primary key references auth.users(id) on delete cascade,
    name text not null default '',
    email text not null,
    preferred_language text not null default 'en-IN',
    timezone text not null default 'Asia/Kolkata',
    created_at timestamptz not null default now()
);

-- Automatically provision public.users profile when a user signs up via Supabase Auth
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
    insert into public.users (id, name, email)
    values (
        new.id,
        coalesce(new.raw_user_meta_data->>'name', split_part(new.email, '@', 1)),
        new.email
    )
    on conflict (id) do nothing;
    return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
    after insert on auth.users
    for each row execute function public.handle_new_user();

-- ----------------------------------------------------------------------------
-- 2. conversations
-- ----------------------------------------------------------------------------
create table if not exists public.conversations (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references public.users(id) on delete cascade,
    title text not null default 'New Conversation',
    created_at timestamptz not null default now()
);

create index if not exists idx_conversations_user_id on public.conversations(user_id, created_at desc);

-- ----------------------------------------------------------------------------
-- 3. messages
-- ----------------------------------------------------------------------------
create table if not exists public.messages (
    id uuid primary key default gen_random_uuid(),
    conversation_id uuid not null references public.conversations(id) on delete cascade,
    role text not null check (role in ('user', 'assistant', 'system', 'tool')),
    content text not null,
    metadata jsonb not null default '{}'::jsonb,
    created_at timestamptz not null default now()
);

create index if not exists idx_messages_conversation_id on public.messages(conversation_id, created_at asc);

-- ----------------------------------------------------------------------------
-- 4. task_plans
-- ----------------------------------------------------------------------------
create table if not exists public.task_plans (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references public.users(id) on delete cascade,
    title text not null,
    goal text not null,
    available_minutes integer not null check (available_minutes > 0),
    status text not null default 'draft' check (status in ('draft', 'approved', 'active', 'completed', 'superseded', 'cancelled')),
    created_at timestamptz not null default now()
);

create index if not exists idx_task_plans_user_id on public.task_plans(user_id, created_at desc);

-- ----------------------------------------------------------------------------
-- 5. tasks
-- ----------------------------------------------------------------------------
create table if not exists public.tasks (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references public.users(id) on delete cascade,
    plan_id uuid references public.task_plans(id) on delete set null,
    parent_task_id uuid references public.tasks(id) on delete set null,
    title text not null,
    description text not null default '',
    status text not null default 'pending' check (status in ('pending', 'in_progress', 'completed', 'blocked', 'cancelled')),
    priority text not null default 'medium' check (priority in ('low', 'medium', 'high')),
    estimated_minutes integer not null default 30 check (estimated_minutes > 0),
    scheduled_start timestamptz,
    deadline timestamptz,
    sort_order integer not null default 0,
    completed_at timestamptz,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create index if not exists idx_tasks_user_status on public.tasks(user_id, status);
create index if not exists idx_tasks_plan_id on public.tasks(plan_id, sort_order);
create index if not exists idx_tasks_scheduled_start on public.tasks(user_id, scheduled_start);

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
    new.updated_at = now();
    return new;
end;
$$;

drop trigger if exists trg_tasks_updated_at on public.tasks;
create trigger trg_tasks_updated_at
    before update on public.tasks
    for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 6. tool_executions (auditable tool log + idempotency enforcement)
-- ----------------------------------------------------------------------------
create table if not exists public.tool_executions (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references public.users(id) on delete cascade,
    conversation_id uuid references public.conversations(id) on delete set null,
    tool_name text not null,
    arguments jsonb not null default '{}'::jsonb,
    result jsonb not null default '{}'::jsonb,
    status text not null default 'pending' check (status in ('pending', 'succeeded', 'failed', 'awaiting_approval', 'rejected')),
    approval_status text not null default 'auto' check (approval_status in ('auto', 'pending', 'approved', 'rejected')),
    idempotency_key text,
    created_at timestamptz not null default now()
);

create index if not exists idx_tool_executions_user on public.tool_executions(user_id, created_at desc);
create unique index if not exists uq_tool_executions_user_idempotency
    on public.tool_executions(user_id, idempotency_key)
    where idempotency_key is not null;

-- ----------------------------------------------------------------------------
-- 7. focus_sessions
-- ----------------------------------------------------------------------------
create table if not exists public.focus_sessions (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references public.users(id) on delete cascade,
    task_id uuid not null references public.tasks(id) on delete cascade,
    started_at timestamptz not null default now(),
    ended_at timestamptz,
    planned_minutes integer not null check (planned_minutes > 0),
    actual_minutes integer check (actual_minutes is null or actual_minutes >= 0),
    status text not null default 'active' check (status in ('active', 'paused', 'completed', 'abandoned'))
);

create index if not exists idx_focus_sessions_user on public.focus_sessions(user_id, started_at desc);
create index if not exists idx_focus_sessions_task on public.focus_sessions(task_id);

-- ----------------------------------------------------------------------------
-- 8. reminders
-- ----------------------------------------------------------------------------
create table if not exists public.reminders (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references public.users(id) on delete cascade,
    task_id uuid references public.tasks(id) on delete set null,
    message text not null,
    remind_at timestamptz not null,
    status text not null default 'scheduled' check (status in ('scheduled', 'delivered', 'dismissed', 'cancelled')),
    created_at timestamptz not null default now()
);

create index if not exists idx_reminders_user_time on public.reminders(user_id, remind_at asc);

-- ============================================================================
-- Row Level Security (RLS)
-- ============================================================================
alter table public.users enable row level security;
alter table public.conversations enable row level security;
alter table public.messages enable row level security;
alter table public.task_plans enable row level security;
alter table public.tasks enable row level security;
alter table public.tool_executions enable row level security;
alter table public.focus_sessions enable row level security;
alter table public.reminders enable row level security;

-- users
create policy "Users can view own profile" on public.users
    for select using (auth.uid() = id);
create policy "Users can update own profile" on public.users
    for update using (auth.uid() = id);
create policy "Users can insert own profile" on public.users
    for insert with check (auth.uid() = id);

-- conversations
create policy "Users can manage own conversations" on public.conversations
    for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- messages (scoped via parent conversation ownership)
create policy "Users can manage own conversation messages" on public.messages
    for all using (
        exists (
            select 1 from public.conversations c
            where c.id = messages.conversation_id
              and c.user_id = auth.uid()
        )
    )
    with check (
        exists (
            select 1 from public.conversations c
            where c.id = messages.conversation_id
              and c.user_id = auth.uid()
        )
    );

-- task_plans
create policy "Users can manage own task plans" on public.task_plans
    for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- tasks
create policy "Users can manage own tasks" on public.tasks
    for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- tool_executions
create policy "Users can manage own tool executions" on public.tool_executions
    for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- focus_sessions
create policy "Users can manage own focus sessions" on public.focus_sessions
    for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- reminders
create policy "Users can manage own reminders" on public.reminders
    for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
