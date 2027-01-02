-- Evaluate duty reminder dates in Vietnam local time (UTC+7).
create or replace function public.generate_duty_reminders()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  inserted_count integer := 0;
  affected integer := 0;
  local_today date := (now() at time zone 'Asia/Ho_Chi_Minh')::date;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  insert into public.notifications(user_id,title,body,category,event_key)
  select d.assignee_id,
    case when d.duty_date = local_today then 'Hôm nay bạn có lịch trực nhật' else 'Nhắc lịch trực nhật ngày mai' end,
    case when d.duty_date = local_today
      then 'Hôm nay đến lượt bạn trực nhật. Hãy hoàn thành nhiệm vụ và cập nhật trạng thái.'
      else 'Ngày mai bạn được phân công trực nhật. Hãy chuẩn bị và xem lại nhiệm vụ.'
    end,
    'schedule',
    (case when d.duty_date = local_today then 'duty-today:' else 'duty-tomorrow:' end) || d.id::text
  from public.duties d
  where d.assignee_id is not null
    and d.status <> 'done'
    and d.duty_date in (local_today, local_today + 1)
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
    and d.duty_date < local_today
  on conflict (event_key) where event_key is not null do nothing;
  get diagnostics affected = row_count;
  inserted_count := inserted_count + affected;

  return inserted_count;
end;
$$;

revoke all on function public.generate_duty_reminders() from public, anon;
grant execute on function public.generate_duty_reminders() to authenticated;
