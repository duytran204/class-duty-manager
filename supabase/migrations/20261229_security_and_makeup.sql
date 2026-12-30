-- Non-destructive additions for the recovered schema.
-- Review on a test Supabase project before applying to a live class database.

-- Give the teacher the same class-administration capability as class_leader.
create or replace function public.is_class_leader()
returns boolean language sql stable security definer set search_path=public
as $$ select coalesce(public.current_role() in ('class_leader','teacher'), false) $$;

-- Duty roster is visible to every authenticated member of this class.
drop policy if exists "duties visible by role" on public.duties;
create policy "authenticated class can view duty schedule"
on public.duties for select to authenticated using (true);

-- Prevent a user from editing their own role/team via the broad old policy.
drop policy if exists "user updates own profile" on public.profiles;

-- Add fields for next-week make-up duty tracking without deleting existing rows.
alter table public.makeup_duties
  add column if not exists requested_for_week date,
  add column if not exists assigned_date date,
  add column if not exists assigned_by uuid references public.profiles(id),
  add column if not exists completed_at timestamptz,
  add column if not exists confirmed_by uuid references public.profiles(id),
  add column if not exists confirmed_at timestamptz,
  add column if not exists overdue boolean not null default false;

-- Keep make-up assignments separate from regular duties.
create table if not exists public.makeup_duty_assignees (
  id uuid primary key default gen_random_uuid(),
  makeup_duty_id uuid not null references public.makeup_duties(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  unique (makeup_duty_id, student_id)
);
alter table public.makeup_duty_assignees enable row level security;

drop policy if exists "makeup assignees visible to class" on public.makeup_duty_assignees;
create policy "makeup assignees visible to class"
on public.makeup_duty_assignees for select to authenticated
using (exists (
  select 1 from public.makeup_duties m
  where m.id=makeup_duty_id and
    (public.is_class_leader() or m.team_id=public.current_team())
));

drop policy if exists "class leaders manage makeup assignees" on public.makeup_duty_assignees;
create policy "class leaders manage makeup assignees"
on public.makeup_duty_assignees for all to authenticated
using (public.is_class_leader()) with check (public.is_class_leader());

drop policy if exists "class leader manages makeup" on public.makeup_duties;
create policy "class administrators manage makeup"
on public.makeup_duties for all to authenticated
using (public.is_class_leader()) with check (public.is_class_leader());

-- Profile writes must be performed through trusted admin workflows.
revoke insert, update, delete on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
