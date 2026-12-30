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
returns public.app_role language sql stable security definer set search_path=public
as $$ select role from public.profiles where id=auth.uid() $$;
create or replace function public.current_team()
returns uuid language sql stable security definer set search_path=public
as $$ select team_id from public.profiles where id=auth.uid() $$;
create or replace function public.is_class_leader()
returns boolean language sql stable security definer set search_path=public
as $$ select coalesce(public.current_role()='class_leader',false) $$;
create or replace function public.is_teacher()
returns boolean language sql stable security definer set search_path=public
as $$ select coalesce(public.current_role()='teacher',false) $$;

alter table public.teams enable row level security;
alter table public.profiles enable row level security;
alter table public.duties enable row level security;
alter table public.makeup_duties enable row level security;
alter table public.notifications enable row level security;
alter table public.notification_preferences enable row level security;
alter table public.push_tokens enable row level security;

create policy "teams readable by authenticated" on public.teams for select to authenticated using (true);
create policy "class leader manages teams" on public.teams for all to authenticated using (public.is_class_leader()) with check (public.is_class_leader());
create policy "profiles visible to class" on public.profiles for select to authenticated using (true);
create policy "class leader manages profiles" on public.profiles for all to authenticated using (public.is_class_leader()) with check (public.is_class_leader());
create policy "user updates own profile" on public.profiles for update to authenticated using (id=auth.uid()) with check (id=auth.uid());
create policy "duties visible by role" on public.duties for select to authenticated using (
  public.is_class_leader() or public.is_teacher() or team_id=public.current_team()
);
create policy "leaders create duties" on public.duties for insert to authenticated with check (
  public.is_class_leader() or (public.current_role()='team_leader' and team_id=public.current_team())
);
create policy "leaders or assignee update duties" on public.duties for update to authenticated using (
  public.is_class_leader() or (public.current_role()='team_leader' and team_id=public.current_team()) or assignee_id=auth.uid()
) with check (
  public.is_class_leader() or (public.current_role()='team_leader' and team_id=public.current_team()) or assignee_id=auth.uid()
);
create policy "class leader deletes duties" on public.duties for delete to authenticated using (public.is_class_leader());
create policy "makeup visible to class" on public.makeup_duties for select to authenticated using (
  public.is_class_leader() or public.is_teacher() or team_id=public.current_team()
);
create policy "class leader manages makeup" on public.makeup_duties for all to authenticated using (public.is_class_leader()) with check (public.is_class_leader());
create policy "users read own notifications" on public.notifications for select to authenticated using (user_id=auth.uid());
create policy "users mark own notifications" on public.notifications for update to authenticated using (user_id=auth.uid()) with check (user_id=auth.uid());
create policy "users manage own preferences" on public.notification_preferences for all to authenticated using (user_id=auth.uid()) with check (user_id=auth.uid());
create policy "users manage own push tokens" on public.push_tokens for all to authenticated using (user_id=auth.uid()) with check (user_id=auth.uid());

-- Count only confirmed, non-excused failures. A week is flagged after > 3.
create or replace view public.weekly_team_violations as
select team_id, week_key, count(*)::int as violation_count
from public.duties
where confirmed=true and excused=false and status <> 'done'
group by team_id, week_key;

-- Create profile automatically after an admin creates an Auth user.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path=public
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
