create table public.mercator_contacts (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('customer', 'supplier')),
  name text not null check (char_length(btrim(name)) between 1 and 160),
  email text not null default '' check (char_length(email) <= 254),
  status text not null default 'new' check (status in ('new', 'active', 'closed')),
  created_at timestamptz not null default now()
);

create table public.mercator_correspondence (
  id uuid primary key default gen_random_uuid(),
  contact_id uuid not null references public.mercator_contacts(id),
  direction text not null check (direction in ('incoming', 'outgoing')),
  note text not null check (char_length(btrim(note)) between 1 and 2000),
  follow_up date,
  created_at timestamptz not null default now()
);
create index on public.mercator_correspondence (contact_id);

create table public.mercator_agent_tasks (
  id uuid primary key default gen_random_uuid(),
  agent text not null references public.mercator_agents(agent),
  instruction text not null check (char_length(btrim(instruction)) between 1 and 2000),
  status text not null default 'queued' check (status in ('queued', 'running', 'done', 'blocked')),
  report text not null default '' check (char_length(report) <= 8000),
  created_at timestamptz not null default now(),
  check (status not in ('done', 'blocked') or char_length(btrim(report)) > 0)
);
create index on public.mercator_agent_tasks (agent, status, created_at);

alter table public.mercator_contacts enable row level security;
alter table public.mercator_correspondence enable row level security;
alter table public.mercator_agent_tasks enable row level security;

revoke all on public.mercator_contacts, public.mercator_correspondence,
  public.mercator_agent_tasks from public, anon, authenticated;
grant select on public.mercator_contacts, public.mercator_correspondence,
  public.mercator_agent_tasks to authenticated;
grant insert (kind, name, email), update (status) on public.mercator_contacts to authenticated;
grant insert (contact_id, direction, note, follow_up) on public.mercator_correspondence to authenticated;
grant insert (agent, instruction), update (status, report) on public.mercator_agent_tasks to authenticated;

create policy member_read on public.mercator_contacts for select to authenticated
  using (exists (select 1 from public.mercator_members where user_id = (select auth.uid())));
create policy member_insert on public.mercator_contacts for insert to authenticated
  with check (exists (select 1 from public.mercator_members where user_id = (select auth.uid())));
create policy member_update on public.mercator_contacts for update to authenticated
  using (exists (select 1 from public.mercator_members where user_id = (select auth.uid())))
  with check (exists (select 1 from public.mercator_members where user_id = (select auth.uid())));
create policy member_read on public.mercator_correspondence for select to authenticated
  using (exists (select 1 from public.mercator_members where user_id = (select auth.uid())));
create policy member_insert on public.mercator_correspondence for insert to authenticated
  with check (exists (select 1 from public.mercator_members where user_id = (select auth.uid())));
create policy member_read on public.mercator_agent_tasks for select to authenticated
  using (exists (select 1 from public.mercator_members where user_id = (select auth.uid())));
create policy member_insert on public.mercator_agent_tasks for insert to authenticated
  with check (exists (select 1 from public.mercator_members where user_id = (select auth.uid())));

-- Set mercator_agent in app_metadata on each dedicated runtime account through Auth Admin.
create policy runtime_read on public.mercator_agent_tasks for select to authenticated
  using (agent = (select auth.jwt()->'app_metadata'->>'mercator_agent'));
create policy runtime_update on public.mercator_agent_tasks for update to authenticated
  using (agent = (select auth.jwt()->'app_metadata'->>'mercator_agent') and status in ('queued', 'running'))
  with check (agent = (select auth.jwt()->'app_metadata'->>'mercator_agent') and status in ('running', 'done', 'blocked'));
