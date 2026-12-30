-- Security hardening and make-up duty support.
-- Safe to re-run after the original schema.sql on the same Supabase project.

create or replace function public.current_role()
returns public.app_role
language sql stable security definer
set search_path = ''
as $$
  select p.role from public.profiles p where p.id = auth.uid()
$$;

create or replace function public.current_team()
returns uuid
language sql stable security definer
set search_path = ''
as $$
  select p.team_id from public.profiles p where p.id = auth.uid()
$$;

create or replace function public.is_class_leader()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select coalesce(public.current_role() in ('class_leader'::public.app_role, 'teacher'::public.app_role), false)
$$;

create or replace function public.is_teacher()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select coalesce(public.current_role() = 'teacher'::public.app_role, false)
$$;

-- Add fields for next-week make-up duty tracking without deleting existing rows.
alter table public.makeup_duties
  add column if not exists requested_for_week date,
  add column if not exists assigned_date date,
  add column if not exists assigned_by uuid references public.profiles(id),
  add column if not exists completed_at timestamptz,
  add column if not exists confirmed_by uuid references public.profiles(id),
  add column if not exists confirmed_at timestamptz,
  add column if not exists overdue boolean not null default false;

create table if not exists public.makeup_duty_assignees (
  id uuid primary key default gen_random_uuid(),
  makeup_duty_id uuid not null references public.makeup_duties(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  unique (makeup_duty_id, student_id)
);

alter table public.teams enable row level security;
alter table public.profiles enable row level security;
alter table public.duties enable row level security;
alter table public.makeup_duties enable row level security;
alter table public.makeup_duty_assignees enable row level security;
alter table public.notifications enable row level security;
alter table public.notification_preferences enable row level security;
alter table public.push_tokens enable row level security;

-- Drop the policy names created below as well, so re-running this migration is safe.
drop policy if exists "teams readable by authenticated" on public.teams;
drop policy if exists "class administrators manage teams" on public.teams;
drop policy if exists "profiles visible by scope" on public.profiles;
drop policy if exists "duties visible by scope" on public.duties;
drop policy if exists "leaders create duties" on public.duties;
drop policy if exists "authorized users update duties" on public.duties;
drop policy if exists "class administrators delete duties" on public.duties;
drop policy if exists "makeup visible by team" on public.makeup_duties;
drop policy if exists "class administrators manage makeup" on public.makeup_duties;
drop policy if exists "makeup assignees visible by team" on public.makeup_duty_assignees;
drop policy if exists "class administrators manage makeup assignees" on public.makeup_duty_assignees;
drop policy if exists "users read own notifications" on public.notifications;
drop policy if exists "users mark own notifications" on public.notifications;
drop policy if exists "users manage own preferences" on public.notification_preferences;
drop policy if exists "users manage own push tokens" on public.push_tokens;

-- Remove every prior policy on the protected tables so permissive policies cannot OR together.
drop policy if exists "teams readable by authenticated" on public.teams;
drop policy if exists "class leader manages teams" on public.teams;
drop policy if exists "profiles visible to class" on public.profiles;
drop policy if exists "class leader manages profiles" on public.profiles;
drop policy if exists "user updates own profile" on public.profiles;
drop policy if exists "duties visible by role" on public.duties;
drop policy if exists "authenticated class can view duty schedule" on public.duties;
drop policy if exists "leaders create duties" on public.duties;
drop policy if exists "leaders or assignee update duties" on public.duties;
drop policy if exists "class leader deletes duties" on public.duties;
drop policy if exists "makeup visible to class" on public.makeup_duties;
drop policy if exists "class leader manages makeup" on public.makeup_duties;
drop policy if exists "class administrators manage makeup" on public.makeup_duties;
drop policy if exists "makeup assignees visible to class" on public.makeup_duty_assignees;
drop policy if exists "class leaders manage makeup assignees" on public.makeup_duty_assignees;
drop policy if exists "users read own notifications" on public.notifications;
drop policy if exists "users mark own notifications" on public.notifications;
drop policy if exists "users manage own preferences" on public.notification_preferences;
drop policy if exists "users manage own push tokens" on public.push_tokens;

create policy "teams readable by authenticated"
on public.teams for select to authenticated using (auth.uid() is not null);
create policy "class administrators manage teams"
on public.teams for all to authenticated
using (public.is_class_leader()) with check (public.is_class_leader());

create policy "profiles visible by scope"
on public.profiles for select to authenticated
using (
  id = auth.uid()
  or public.is_class_leader()
  or (team_id is not null and team_id = public.current_team())
);

-- Profile creation, role changes and team changes are handled by trusted admin workflows,
-- never by a browser client using the user's own session.
revoke insert, update, delete on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;

create policy "duties visible by scope"
on public.duties for select to authenticated
using (
  public.is_class_leader()
  or (public.current_role() = 'team_leader'::public.app_role and team_id = public.current_team())
  or (public.current_role() = 'member'::public.app_role and assignee_id = auth.uid())
);

create policy "leaders create duties"
on public.duties for insert to authenticated
with check (
  public.is_class_leader()
  or (public.current_role() = 'team_leader'::public.app_role and team_id = public.current_team())
);

create policy "authorized users update duties"
on public.duties for update to authenticated
using (
  public.is_class_leader()
  or (public.current_role() = 'team_leader'::public.app_role and team_id = public.current_team())
  or (public.current_role() = 'member'::public.app_role and assignee_id = auth.uid())
)
with check (
  public.is_class_leader()
  or (public.current_role() = 'team_leader'::public.app_role and team_id = public.current_team())
  or (public.current_role() = 'member'::public.app_role and assignee_id = auth.uid())
);

create policy "class administrators delete duties"
on public.duties for delete to authenticated
using (public.is_class_leader());

create policy "makeup visible by team"
on public.makeup_duties for select to authenticated
using (public.is_class_leader() or team_id = public.current_team());

create policy "class administrators manage makeup"
on public.makeup_duties for all to authenticated
using (public.is_class_leader())
with check (public.is_class_leader());

create policy "makeup assignees visible by team"
on public.makeup_duty_assignees for select to authenticated
using (
  public.is_class_leader()
  or exists (
    select 1 from public.makeup_duties m
    where m.id = makeup_duty_id and m.team_id = public.current_team()
  )
);

create policy "class administrators manage makeup assignees"
on public.makeup_duty_assignees for all to authenticated
using (public.is_class_leader())
with check (public.is_class_leader());

create policy "users read own notifications"
on public.notifications for select to authenticated using (user_id = auth.uid());
create policy "users mark own notifications"
on public.notifications for update to authenticated
using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "users manage own preferences"
on public.notification_preferences for all to authenticated
using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "users manage own push tokens"
on public.push_tokens for all to authenticated
using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Validate assignee/team consistency and protect privileged duty fields from non-admin edits.
create or replace function public.guard_duty_changes()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  assignee_team uuid;
  actor_role public.app_role;
begin
  if tg_op = 'INSERT' and not public.is_class_leader() then
    new.created_by := auth.uid();
    new.confirmed := false;
    new.excused := false;
    new.status := 'todo'::public.duty_status;
  end if;
  if new.assignee_id is not null then
    select p.team_id into assignee_team
    from public.profiles p where p.id = new.assignee_id;
    if assignee_team is distinct from new.team_id then
      raise exception 'Người được phân công phải thuộc đúng tổ của nhiệm vụ.';
    end if;
  end if;

  if tg_op = 'UPDATE' then
    actor_role := public.current_role();
    if not public.is_class_leader() then
      if actor_role = 'team_leader'::public.app_role
         and old.team_id = public.current_team()
         and new.team_id = old.team_id
         and new.id = old.id
         and new.duty_date = old.duty_date
         and new.week_key = old.week_key
         and new.task_name = old.task_name
         and new.assignee_id is not distinct from old.assignee_id
         and new.confirmed = old.confirmed
         and new.excused = old.excused
         and new.created_by is not distinct from old.created_by
         and new.created_at = old.created_at then
        null; -- Team leaders may update progress and notes, not confirmation or assignment.
      elsif actor_role = 'member'::public.app_role
         and old.assignee_id = auth.uid()
         and new.assignee_id = old.assignee_id
         and new.team_id = old.team_id
         and new.id = old.id
         and new.duty_date = old.duty_date
         and new.week_key = old.week_key
         and new.task_name = old.task_name
         and new.confirmed = old.confirmed
         and new.excused = old.excused
         and new.created_by is not distinct from old.created_by
         and new.created_at = old.created_at then
        null; -- Members may update only their own progress and notes.
      else
        raise exception 'Bạn không có quyền thay đổi các thông tin được bảo vệ của nhiệm vụ.';
      end if;
    end if;
    new.updated_at := now();
  end if;
  return new;
end;
$$;

drop trigger if exists duties_guard_changes on public.duties;
create trigger duties_guard_changes
before insert or update on public.duties
for each row execute function public.guard_duty_changes();

-- Explicit table grants; RLS remains the row-level authorization boundary.
grant select on public.teams, public.duties, public.makeup_duties, public.makeup_duty_assignees,
  public.notifications, public.notification_preferences, public.push_tokens to authenticated;
grant insert, update, delete on public.teams, public.duties to authenticated;
grant insert, update, delete on public.makeup_duties, public.makeup_duty_assignees to authenticated;
grant update on public.notifications to authenticated;
grant insert, update, delete on public.notification_preferences, public.push_tokens to authenticated;

-- Do not expose the aggregate view as a way to bypass the caller's row policies.
create or replace view public.weekly_team_violations
with (security_invoker = true) as
select team_id, week_key, count(*)::int as violation_count
from public.duties
where confirmed = true and excused = false and status <> 'done'
group by team_id, week_key;

grant execute on function public.current_role() to authenticated;
grant execute on function public.current_team() to authenticated;
grant execute on function public.is_class_leader() to authenticated;
grant execute on function public.is_teacher() to authenticated;
