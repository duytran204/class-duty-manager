-- Durable in-app notifications for duty assignment, completion, confirmation and reminders.
alter table public.notifications
  add column if not exists event_key text;

create unique index if not exists notifications_event_key_uidx
  on public.notifications(event_key)
  where event_key is not null;

create or replace function public.notify_duty_events()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  recipient record;
begin
  if tg_op = 'INSERT' then
    if new.assignee_id is not null then
      insert into public.notifications(user_id,title,body,category,event_key)
      values (
        new.assignee_id,
        'Bạn được phân công trực nhật',
        'Bạn được phân công trực nhật ngày ' || to_char(new.duty_date,'DD/MM/YYYY') || '. Hãy xem nhiệm vụ và hoàn thành đúng lịch.',
        'schedule',
        'assigned:' || new.id::text || ':' || new.assignee_id::text
      ) on conflict (event_key) where event_key is not null do nothing;
    end if;
    return new;
  end if;

  if tg_op = 'UPDATE' then
    if new.assignee_id is not null and new.assignee_id is distinct from old.assignee_id then
      insert into public.notifications(user_id,title,body,category,event_key)
      values (
        new.assignee_id,
        'Bạn có phân công trực nhật mới',
        'Bạn được phân công trực nhật ngày ' || to_char(new.duty_date,'DD/MM/YYYY') || '. Hãy kiểm tra lịch trực.',
        'schedule',
        'reassigned:' || new.id::text || ':' || new.assignee_id::text
      ) on conflict (event_key) where event_key is not null do nothing;
    end if;

    if new.status = 'done' and old.status is distinct from 'done' then
      for recipient in
        select p.id
        from public.profiles p
        where p.id <> coalesce(new.assignee_id, '00000000-0000-0000-0000-000000000000'::uuid)
          and (
            p.role in ('teacher'::public.app_role,'class_leader'::public.app_role)
            or (p.role = 'team_leader'::public.app_role and p.team_id = new.team_id)
          )
      loop
        insert into public.notifications(user_id,title,body,category,event_key)
        values (
          recipient.id,
          'Nhiệm vụ đã được báo hoàn thành',
          'Nhiệm vụ trực nhật của ' || (select t.name from public.teams t where t.id=new.team_id)
            || ' ngày ' || to_char(new.duty_date,'DD/MM/YYYY') || ' đang chờ xác nhận.',
          'completion',
          'completed:' || new.id::text || ':' || recipient.id::text
        ) on conflict (event_key) where event_key is not null do nothing;
      end loop;
    end if;

    if new.confirmed is true and old.confirmed is distinct from true and new.assignee_id is not null then
      insert into public.notifications(user_id,title,body,category,event_key)
      values (
        new.assignee_id,
        'Nhiệm vụ trực nhật đã được xác nhận',
        'Giáo viên hoặc tổ trưởng đã xác nhận nhiệm vụ trực nhật ngày ' || to_char(new.duty_date,'DD/MM/YYYY') || '.',
        'confirmation',
        'confirmed:' || new.id::text || ':' || new.assignee_id::text
      ) on conflict (event_key) where event_key is not null do nothing;
    end if;
  end if;
  return new;
end;
$$;

revoke all on function public.notify_duty_events() from public, anon, authenticated;

drop trigger if exists duties_notify_events on public.duties;
create trigger duties_notify_events
after insert or update of assignee_id, status, confirmed
on public.duties
for each row execute function public.notify_duty_events();

-- Idempotent reminders are generated when an authenticated user opens the app.
create or replace function public.generate_duty_reminders()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  inserted_count integer := 0;
  affected integer := 0;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  insert into public.notifications(user_id,title,body,category,event_key)
  select d.assignee_id,
    case when d.duty_date = current_date then 'Hôm nay bạn có lịch trực nhật' else 'Nhắc lịch trực nhật ngày mai' end,
    case when d.duty_date = current_date
      then 'Hôm nay đến lượt bạn trực nhật. Hãy hoàn thành nhiệm vụ và cập nhật trạng thái.'
      else 'Ngày mai bạn được phân công trực nhật. Hãy chuẩn bị và xem lại nhiệm vụ.'
    end,
    'schedule',
    (case when d.duty_date = current_date then 'duty-today:' else 'duty-tomorrow:' end) || d.id::text
  from public.duties d
  where d.assignee_id is not null
    and d.status <> 'done'
    and d.duty_date in (current_date, current_date + 1)
  on conflict (event_key) where event_key is not null do nothing;
  get diagnostics affected = row_count;
  inserted_count := inserted_count + affected;

  insert into public.notifications(user_id,title,body,category,event_key)
  select p.id,
    'Cảnh báo nhiệm vụ trực nhật chưa hoàn thành',
    'Nhiệm vụ trực nhật của ' || t.name || ' ngày ' || to_char(d.duty_date,'DD/MM/YYYY') || ' vẫn chưa hoàn thành.',
    'incomplete',
    'duty-overdue:' || d.id::text || ':' || p.id::text
  from public.duties d
  join public.teams t on t.id = d.team_id
  join public.profiles p on (
    p.id = d.assignee_id
    or p.role in ('teacher'::public.app_role,'class_leader'::public.app_role)
    or (p.role = 'team_leader'::public.app_role and p.team_id = d.team_id)
  )
  where d.assignee_id is not null
    and d.status <> 'done'
    and d.duty_date < current_date
  on conflict (event_key) where event_key is not null do nothing;
  get diagnostics affected = row_count;
  inserted_count := inserted_count + affected;

  return inserted_count;
end;
$$;

revoke all on function public.generate_duty_reminders() from public, anon;
grant execute on function public.generate_duty_reminders() to authenticated;
