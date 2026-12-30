-- Keep the workforce schedule and Payroll V2 classification as incentive_vl.
alter table public.leave_requests
  add column entitlement_code text,
  add column entitlement_year integer,
  add column entitlement_label text,
  add constraint leave_requests_entitlement_shape check (
    (entitlement_code is null and entitlement_year is null and entitlement_label is null)
    or (entitlement_code is not null and entitlement_year is not null and entitlement_label is not null
        and request_category = 'leave' and leave_type = 'incentive_vl')
  );

alter table public.work_schedules add column leave_entitlement_label text;

create function public.workforce_leave_entitlement(p_option text, p_work_date date)
returns table (code text, entitlement_year integer, label text)
language sql
immutable
set search_path = ''
as $function$
  select option.code, pg_catalog.date_part('year', p_work_date)::integer + option.year_offset, option.label
  from (values
    ('incentive_q4_previous', 'incentive_q4', 'Incentive VL Q4 (Previous Year)', -1),
    ('incentive_q1', 'incentive_q1', 'Incentive VL Q1', 0),
    ('incentive_q2', 'incentive_q2', 'Incentive VL Q2', 0),
    ('incentive_q3', 'incentive_q3', 'Incentive VL Q3', 0),
    ('incentive_q4', 'incentive_q4', 'Incentive VL Q4', 0),
    ('holiday_new_year', 'holiday_new_year', 'Holiday VL - New Year', 0),
    ('holiday_spring', 'holiday_spring', 'Holiday VL - Spring', 0),
    ('holiday_thanksgiving', 'holiday_thanksgiving', 'Holiday VL - Thanksgiving', 0),
    ('holiday_christmas', 'holiday_christmas', 'Holiday VL - Christmas', 0),
    ('holiday_new_years_eve', 'holiday_new_years_eve', 'Holiday VL - New Year''s Eve', 0)
  ) option(value, code, label, year_offset)
  where option.value = p_option and p_work_date >= date '2027-01-01';
$function$;

-- A half-day or specific-time approval uses the named entitlement once.
-- Preserve the existing duration fields for payroll and use a partial unique
-- index as the concurrency authority for the same employee, code and year.
create unique index leave_requests_active_entitlement_key
on public.leave_requests (user_id, entitlement_code, entitlement_year)
where entitlement_code is not null and status in ('pending', 'approved');

create function public.workforce_set_schedule_leave_entitlement_label()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  new.leave_entitlement_label := null;
  if new.is_leave and new.leave_request_id is not null then
    select request.entitlement_label into new.leave_entitlement_label
    from public.leave_requests request
    where request.id = new.leave_request_id and request.user_id = new.user_id and request.status = 'approved';
  end if;
  return new;
end;
$function$;

create trigger set_schedule_leave_entitlement_label
before insert or update of leave_request_id, leave_entitlement_label, is_leave, user_id
on public.work_schedules for each row execute function public.workforce_set_schedule_leave_entitlement_label();

revoke all on function public.workforce_leave_entitlement(text, date) from public, anon, authenticated;
revoke all on function public.workforce_set_schedule_leave_entitlement_label() from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.workforce_submit_leave_request(p_leave_type text, p_start_date date, p_end_date date, p_reason text)
 RETURNS leave_requests
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_profile_user_id uuid := public.workforce_current_profile_id();
  v_leave_type text := lower(trim(coalesce(p_leave_type, '')));
  v_reason text := nullif(trim(coalesce(p_reason, '')), '');
  v_result public.leave_requests%rowtype;
  v_entitlement record;
  v_constraint text;
begin
  if auth.uid() is null
     or v_profile_user_id is null
     or not public.workforce_current_user_is_active()
     or not (
       public.workforce_current_user_is_agent()
       or public.workforce_is_admin()
     ) then
    raise exception 'Authentication and an active workforce agent or administrator profile are required.';
  end if;

  if p_start_date is null or p_end_date is null then
    raise exception 'Start date and end date are required.';
  end if;

  if p_end_date < p_start_date then
    raise exception 'End date cannot be earlier than start date.';
  end if;

  select * into v_entitlement from public.workforce_leave_entitlement(v_leave_type, p_start_date);
  if v_entitlement.code is not null then
    v_leave_type := 'incentive_vl';
  elsif v_leave_type = 'incentive_vl' and p_end_date >= date '2027-01-01' then
    if p_start_date < date '2027-01-01' then
      raise exception 'Submit separate Incentive VL requests for work dates before and from January 1, 2027.';
    end if;
    raise exception 'Refresh Schedule Requests and choose a specific VL entitlement.';
  elsif v_leave_type not in ('incentive_vl', 'birthday_vl', 'leave_without_pay') then
    raise exception 'Select a valid leave type for the requested work date.';
  end if;

  if v_entitlement.code is not null and p_end_date <> p_start_date then
    raise exception 'A named VL entitlement covers one work date. Choose a separate entitlement for each full day.';
  end if;

  if v_reason is null then
    raise exception 'Explain the reason for this leave request.';
  end if;

  if exists (
    select 1
    from public.leave_requests request
    where request.user_id = v_profile_user_id
      and request.status in ('pending', 'approved')
      and daterange(request.start_date, request.end_date, '[]')
        && daterange(p_start_date, p_end_date, '[]')
  ) then
    raise exception 'A pending or approved leave request already overlaps these dates.';
  end if;

  insert into public.leave_requests (
    user_id,
    leave_type,
    start_date,
    end_date,
    reason,
    status,
    entitlement_code, entitlement_year, entitlement_label
  ) values (
    v_profile_user_id,
    v_leave_type,
    p_start_date,
    p_end_date,
    v_reason,
    'pending',
    v_entitlement.code, v_entitlement.entitlement_year, v_entitlement.label
  )
  returning * into v_result;

  return v_result;
exception when unique_violation then
  get stacked diagnostics v_constraint = constraint_name;
  if v_constraint = 'leave_requests_active_entitlement_key' then
    raise exception 'This leave entitlement is already Pending or Used.';
  end if;
  raise;
end;
$function$;

CREATE OR REPLACE FUNCTION public.workforce_submit_partial_leave_request(p_leave_type text, p_work_date date, p_leave_duration text, p_leave_half text, p_from_time time without time zone, p_to_time time without time zone, p_reason text)
 RETURNS leave_requests
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_user_id uuid := public.workforce_current_profile_id();
  v_leave_type text := lower(trim(coalesce(p_leave_type, '')));
  v_duration text := lower(trim(coalesce(p_leave_duration, '')));
  v_half text := lower(trim(coalesce(p_leave_half, '')));
  v_reason text := nullif(trim(coalesce(p_reason, '')), '');
  v_schedule public.work_schedules%rowtype;
  v_schedule_count integer := 0;
  v_timezone text;
  v_shift_start_local timestamp without time zone;
  v_leave_start_local timestamp without time zone;
  v_leave_end_local timestamp without time zone;
  v_leave_start timestamptz;
  v_leave_end timestamptz;
  v_schedule_minutes integer;
  v_leave_minutes integer;
  v_midpoint timestamptz;
  v_result public.leave_requests%rowtype;
  v_entitlement record;
  v_constraint text;
begin
  if auth.uid() is null
     or v_user_id is null
     or not public.workforce_current_user_is_active()
     or not public.workforce_current_user_is_agent() then
    raise exception 'Authentication and an active workforce agent profile are required.';
  end if;

  if p_work_date is null then
    raise exception 'A work date is required for partial-day leave.';
  end if;

  select * into v_entitlement from public.workforce_leave_entitlement(v_leave_type, p_work_date);
  if v_entitlement.code is not null then
    v_leave_type := 'incentive_vl';
  elsif v_leave_type = 'incentive_vl' and p_work_date >= date '2027-01-01' then
    raise exception 'Refresh Schedule Requests and choose a specific VL entitlement.';
  elsif v_leave_type not in ('incentive_vl', 'birthday_vl', 'leave_without_pay') then
    raise exception 'Select a valid leave type for the requested work date.';
  end if;

  if v_duration not in ('half_day', 'specific_time') then
    raise exception 'Select Half Day or Specific Time for this request.';
  end if;

  if v_duration = 'half_day' then
    if v_half not in ('first', 'second')
       or p_from_time is not null
       or p_to_time is not null then
      raise exception 'Select First Half or Second Half.';
    end if;
  elsif v_half <> ''
     or p_from_time is null
     or p_to_time is null then
    raise exception 'Specific Time requires From and To times.';
  end if;

  if v_reason is null then
    raise exception 'Explain the reason for this leave request.';
  end if;

  if length(v_reason) > 1000 then
    raise exception 'The request reason cannot exceed 1000 characters.';
  end if;

  select count(*)::integer
  into v_schedule_count
  from public.work_schedules schedule
  where schedule.user_id = v_user_id
    and schedule.shift_date = p_work_date
    and schedule.status in ('published', 'changed');

  if v_schedule_count <> 1 then
    raise exception 'Partial-day leave requires exactly one published timed work schedule on this date.';
  end if;

  select *
  into v_schedule
  from public.work_schedules schedule
  where schedule.user_id = v_user_id
    and schedule.shift_date = p_work_date
    and schedule.status in ('published', 'changed')
  for update;

  if not found then
    raise exception 'No published timed work schedule exists for this date.';
  end if;

  if v_schedule.is_rest_day
     or v_schedule.is_holiday
     or v_schedule.is_leave
     or v_schedule.is_absent
     or v_schedule.shift_start is null
     or v_schedule.shift_end is null then
    raise exception 'Half Day and Specific Time require a timed work schedule; Open Schedule, Rest Day, and other non-working schedules do not have a leave interval.';
  end if;

  v_timezone := coalesce(nullif(trim(v_schedule.timezone), ''), 'America/New_York');

  begin
    perform (p_work_date::timestamp at time zone v_timezone);
  exception
    when invalid_parameter_value then
      raise exception 'The selected schedule has an unsupported timezone.';
  end;

  if v_schedule.shift_end <= v_schedule.shift_start
     or v_schedule.shift_end - v_schedule.shift_start > interval '24 hours' then
    raise exception 'The selected schedule does not have a valid timed work period.';
  end if;

  v_shift_start_local := v_schedule.shift_start at time zone v_timezone;
  if v_shift_start_local::date <> p_work_date then
    raise exception 'The selected schedule start does not match its work date.';
  end if;

  v_schedule_minutes :=
    floor(extract(epoch from (v_schedule.shift_end - v_schedule.shift_start)) / 60)::integer;

  if v_schedule_minutes < 2 then
    raise exception 'The selected schedule is too short to split into a partial-day interval.';
  end if;

  if v_duration = 'half_day' then
    v_midpoint :=
      v_schedule.shift_start + make_interval(mins => v_schedule_minutes / 2);

    if v_half = 'first' then
      v_leave_start := v_schedule.shift_start;
      v_leave_end := v_midpoint;
    else
      v_leave_start := v_midpoint;
      v_leave_end := v_schedule.shift_end;
    end if;
  else
    v_leave_start_local := p_work_date + p_from_time;
    v_leave_end_local := p_work_date + p_to_time;

    -- A selected clock time earlier than the shift's local start belongs to
    -- the next calendar date of an overnight work period.
    if p_from_time < v_shift_start_local::time then
      v_leave_start_local := v_leave_start_local + interval '1 day';
    end if;
    if p_to_time < v_shift_start_local::time then
      v_leave_end_local := v_leave_end_local + interval '1 day';
    end if;

    v_leave_start := v_leave_start_local at time zone v_timezone;
    v_leave_end := v_leave_end_local at time zone v_timezone;

    if (v_leave_start at time zone v_timezone) is distinct from v_leave_start_local
       or (v_leave_end at time zone v_timezone) is distinct from v_leave_end_local then
      raise exception 'The selected time does not exist in the schedule timezone.';
    end if;

    if v_leave_end <= v_leave_start then
      raise exception 'Requested leave end must be later than its start.';
    end if;

    if v_leave_start < v_schedule.shift_start
       or v_leave_end > v_schedule.shift_end then
      raise exception 'The requested leave interval must fit within the scheduled shift.';
    end if;
  end if;

  v_leave_minutes :=
    floor(extract(epoch from (v_leave_end - v_leave_start)) / 60)::integer;

  if v_leave_minutes <= 0 then
    raise exception 'The requested leave interval must be at least one minute.';
  end if;

  if exists (
    select 1
    from public.leave_requests request
    where request.user_id = v_user_id
      and request.status in ('pending', 'approved')
      and daterange(request.start_date, request.end_date, '[]')
        && daterange(p_work_date, p_work_date, '[]')
  ) then
    raise exception 'A pending or approved leave request already overlaps this date.';
  end if;

  insert into public.leave_requests (
    user_id,
    leave_type,
    start_date,
    end_date,
    reason,
    status,
    request_category,
    request_type,
    leave_duration,
    leave_half,
    requested_schedule_id,
    requested_schedule_start,
    requested_schedule_end,
    requested_schedule_timezone,
    requested_leave_start,
    requested_leave_end,
    requested_leave_minutes,
    entitlement_code, entitlement_year, entitlement_label
  ) values (
    v_user_id,
    v_leave_type,
    p_work_date,
    p_work_date,
    v_reason,
    'pending',
    'leave',
    v_leave_type,
    v_duration,
    case when v_duration = 'half_day' then v_half else null end,
    v_schedule.id,
    v_schedule.shift_start,
    v_schedule.shift_end,
    v_timezone,
    v_leave_start,
    v_leave_end,
    v_leave_minutes,
    v_entitlement.code, v_entitlement.entitlement_year, v_entitlement.label
  )
  returning * into v_result;

  return v_result;
exception when unique_violation then
  get stacked diagnostics v_constraint = constraint_name;
  if v_constraint = 'leave_requests_active_entitlement_key' then
    raise exception 'This leave entitlement is already Pending or Used.';
  end if;
  raise;
end;
$function$;

-- Add display metadata to the two existing V2 readers and to new payslip
-- descriptions. Fail on an unexpected definition instead of replacing any
-- current eligibility, amounts, frozen snapshots or approval behavior.
do $migration$
declare
  v_function regprocedure;
  v_definition text;
  v_select constant text := 'coalesce(nullif(schedule.leave_type, ''''), request.leave_type) as leave_type,';
  v_object constant text := '''source_schedule_id'', leave_date.schedule_id
  ) order by leave_date.work_date)';
  v_description constant text := 'coalesce(nullif(v_item ->> ''leave_type'', ''''), ''Paid leave'') || '' — ''';
begin
  foreach v_function in array array[
    'public.payroll_v2_get_individual_payslip_data(uuid,uuid)'::regprocedure,
    'public.payroll_v2_employee_calculation_payload(uuid,uuid)'::regprocedure
  ] loop
    v_definition := pg_catalog.pg_get_functiondef(v_function);
    if split_part(v_definition, v_select, 2) = '' or split_part(v_definition, v_select, 3) <> ''
       or split_part(v_definition, v_object, 2) = '' or split_part(v_definition, v_object, 3) <> '' then
      raise exception 'Unexpected paid-leave definition in %', v_function;
    end if;
    v_definition := replace(v_definition, v_select, v_select || E'\n      request.entitlement_label,');
    v_definition := replace(v_definition, v_object, '''source_schedule_id'', leave_date.schedule_id
  ) || case when leave_date.entitlement_label is not null
       then jsonb_build_object(''entitlement_label'', leave_date.entitlement_label) else ''{}''::jsonb end
    order by leave_date.work_date)');
    execute v_definition;
  end loop;

  v_definition := pg_catalog.pg_get_functiondef('public.payroll_v2_calculate_employee(uuid,uuid)'::regprocedure);
  if split_part(v_definition, v_description, 2) = '' or split_part(v_definition, v_description, 3) <> '' then
    raise exception 'Unexpected payroll V2 paid-leave item description';
  end if;
  execute replace(v_definition, v_description,
    'coalesce(nullif(v_item ->> ''entitlement_label'', ''''), nullif(v_item ->> ''leave_type'', ''''), ''Paid leave'') || '' — ''');
end;
$migration$;
