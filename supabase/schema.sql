-- Class Duty Manager: run this in Supabase SQL Editor.
create extension if not exists pgcrypto;

create type public.app_role as enum ('class_leader','team_leader','member','teacher');
create type public.duty_status as enum ('todo','doing','done');
create type public.makeup_status as enum ('scheduled','doing','done','cancelled');

create table public.teams (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  leader_id uuid,
  created_at timestamptz not null default now()
);
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null,
  student_code text unique,
  team_id uuid references public.teams(id) on delete set null,
  role public.app_role not null default 'member',
  created_at timestamptz not null default now()
);
alter table public.teams add constraint teams_leader_fk foreign key (leader_id) references public.profiles(id) on delete set null;

create table public.duties (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams(id) on delete cascade,
  duty_date date not null,
  week_key date not null,
  task_name text not null check (task_name in ('Quét lớp','Lau bảng','Đổ rác','Lau bàn giáo viên','Sắp xếp bàn ghế')),
  assignee_id uuid references public.profiles(id) on delete set null,
  status public.duty_status not null default 'todo',
  confirmed boolean not null default false,
  excused boolean not null default false,
  note text,
  proof_url text,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index duties_date_idx on public.duties(duty_date);
create index duties_week_team_idx on public.duties(week_key,team_id);

create table public.makeup_duties (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams(id) on delete cascade,
  scheduled_date date,
  reason text,
  status public.makeup_status not null default 'scheduled',
  result_note text,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles(id) on delete cascade,
  title text not null,
  body text not null,
  category text not null default 'general',
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create table public.notification_preferences (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  schedule boolean not null default true,
  incomplete boolean not null default true,
  makeup boolean not null default true,
  reassignment boolean not null default true,
  new_schedule boolean not null default true,
  violation boolean not null default true
);
create table public.push_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  fcm_token text not null unique,
  device_label text,
  created_at timestamptz not null default now()
);

create or replace function public.current_role()
returns public.app_role language sql stable security definer set search_path=''
as $$ select p.role from public.profiles p where p.id=auth.uid() $$;
create or replace function public.current_team()
returns uuid language sql stable security definer set search_path=''
as $$ select p.team_id from public.profiles p where p.id=auth.uid() $$;
create or replace function public.is_class_leader()
returns boolean language sql stable security definer set search_path=''
as $$ select coalesce(public.current_role() in ('class_leader'::public.app_role,'teacher'::public.app_role),false) $$;
create or replace function public.is_teacher()
returns boolean language sql stable security definer set search_path=''
as $$ select coalesce(public.current_role()='teacher'::public.app_role,false) $$;

alter table public.teams enable row level security;
alter table public.profiles enable row level security;
alter table public.duties enable row level security;
alter table public.makeup_duties enable row level security;
alter table public.notifications enable row level security;
alter table public.notification_preferences enable row level security;
alter table public.push_tokens enable row level security;

create policy "teams readable by authenticated" on public.teams
for select to authenticated using (auth.uid() is not null);
create policy "class administrators manage teams" on public.teams
for all to authenticated using (public.is_class_leader()) with check (public.is_class_leader());
create policy "profiles visible by scope" on public.profiles
for select to authenticated using (
  id=auth.uid() or public.is_class_leader()
  or (team_id is not null and team_id=public.current_team())
);
create policy "duties visible by scope" on public.duties
for select to authenticated using (
  public.is_class_leader()
  or (public.current_role()='team_leader'::public.app_role and team_id=public.current_team())
  or (public.current_role()='member'::public.app_role and assignee_id=auth.uid())
);
create policy "leaders create duties" on public.duties
for insert to authenticated with check (
  public.is_class_leader()
  or (public.current_role()='team_leader'::public.app_role and team_id=public.current_team())
);
create policy "authorized users update duties" on public.duties
for update to authenticated using (
  public.is_class_leader()
  or (public.current_role()='team_leader'::public.app_role and team_id=public.current_team())
  or (public.current_role()='member'::public.app_role and assignee_id=auth.uid())
) with check (
  public.is_class_leader()
  or (public.current_role()='team_leader'::public.app_role and team_id=public.current_team())
  or (public.current_role()='member'::public.app_role and assignee_id=auth.uid())
);
create policy "class administrators delete duties" on public.duties
for delete to authenticated using (public.is_class_leader());
create policy "makeup visible by team" on public.makeup_duties
for select to authenticated using (public.is_class_leader() or team_id=public.current_team());
create policy "class administrators manage makeup" on public.makeup_duties
for all to authenticated using (public.is_class_leader()) with check (public.is_class_leader());
create policy "users read own notifications" on public.notifications
for select to authenticated using (user_id=auth.uid());
create policy "users mark own notifications" on public.notifications
for update to authenticated using (user_id=auth.uid()) with check (user_id=auth.uid());
create policy "users manage own preferences" on public.notification_preferences
for all to authenticated using (user_id=auth.uid()) with check (user_id=auth.uid());
create policy "users manage own push tokens" on public.push_tokens
for all to authenticated using (user_id=auth.uid()) with check (user_id=auth.uid());

revoke insert,update,delete on public.profiles from anon,authenticated;
grant select on public.profiles to authenticated;
grant select on public.teams,public.duties,public.makeup_duties,public.notifications,
  public.notification_preferences,public.push_tokens to authenticated;
grant insert,update,delete on public.teams,public.duties,public.makeup_duties to authenticated;
grant update on public.notifications to authenticated;
grant insert,update,delete on public.notification_preferences,public.push_tokens to authenticated;

create or replace function public.guard_duty_changes()
returns trigger language plpgsql security definer set search_path=''
as $$
declare assignee_team uuid; actor_role public.app_role;
begin
  if tg_op = 'INSERT' and not public.is_class_leader() then
    new.created_by := auth.uid();
    new.confirmed := false;
    new.excused := false;
    new.status := 'todo'::public.duty_status;
  end if;
  if new.assignee_id is not null then
    select p.team_id into assignee_team from public.profiles p where p.id=new.assignee_id;
    if assignee_team is distinct from new.team_id then
      raise exception 'Người được phân công phải thuộc đúng tổ của nhiệm vụ.';
    end if;
  end if;
  if tg_op='UPDATE' then
    actor_role:=public.current_role();
    if not public.is_class_leader() then
      if actor_role='team_leader'::public.app_role
        and old.team_id=public.current_team() and new.team_id=old.team_id
        and new.id=old.id and new.duty_date=old.duty_date and new.week_key=old.week_key
        and new.task_name=old.task_name and new.assignee_id is not distinct from old.assignee_id
        and new.confirmed=old.confirmed and new.excused=old.excused
        and new.created_by is not distinct from old.created_by and new.created_at=old.created_at then
        null;
      elsif actor_role='member'::public.app_role and old.assignee_id=auth.uid()
        and new.assignee_id=old.assignee_id and new.team_id=old.team_id
        and new.id=old.id and new.duty_date=old.duty_date and new.week_key=old.week_key
        and new.task_name=old.task_name and new.confirmed=old.confirmed
        and new.excused=old.excused and new.created_by is not distinct from old.created_by
        and new.created_at=old.created_at then
        null;
      else
        raise exception 'Bạn không có quyền thay đổi các thông tin được bảo vệ của nhiệm vụ.';
      end if;
    end if;
    new.updated_at:=now();
  end if;
  return new;
end; $$;
create trigger duties_guard_changes before insert or update on public.duties
for each row execute function public.guard_duty_changes();

-- Create profile automatically after an admin creates an Auth user.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path=''
as $$
begin
  insert into public.profiles(id,full_name,student_code,role)
  values(new.id, coalesce(new.raw_user_meta_data->>'full_name',split_part(new.email,'@',1)),
         new.raw_user_meta_data->>'student_code','member')
  on conflict(id) do nothing;
  return new;
end; $$;
create trigger on_auth_user_created after insert on auth.users
for each row execute procedure public.handle_new_user();

-- Initial four teams (profiles are linked after student accounts are created).
insert into public.teams(name) values ('Tổ 1'),('Tổ 2'),('Tổ 3'),('Tổ 4')
on conflict(name) do nothing;


-- Weekly planner: persist school days with no duty assignment.
create table public.duty_day_offs (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams(id) on delete cascade,
  duty_date date not null,
  week_key date not null,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (team_id, duty_date)
);
alter table public.duty_day_offs enable row level security;
create policy "duty days off visible by team" on public.duty_day_offs
for select to authenticated using (public.is_class_leader() or team_id=public.current_team());
create policy "leaders manage duty days off" on public.duty_day_offs
for insert to authenticated with check (
  public.is_class_leader()
  or (public.current_role()='team_leader'::public.app_role and team_id=public.current_team())
);
create policy "leaders update duty days off" on public.duty_day_offs
for update to authenticated using (
  public.is_class_leader()
  or (public.current_role()='team_leader'::public.app_role and team_id=public.current_team())
) with check (
  public.is_class_leader()
  or (public.current_role()='team_leader'::public.app_role and team_id=public.current_team())
);
create policy "leaders delete duty days off" on public.duty_day_offs
for delete to authenticated using (
  public.is_class_leader()
  or (public.current_role()='team_leader'::public.app_role and team_id=public.current_team())
);
grant select,insert,update,delete on public.duty_day_offs to authenticated;
