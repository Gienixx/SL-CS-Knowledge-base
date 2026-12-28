-- Prospective only. Existing callers of workforce_clock_in(uuid) cannot mint provenance.
begin;

-- Old open tabs send NULL for both unlinked work actions. Keep the legacy
-- scheduled route and its grants, and require a reload for ambiguous requests.
do $legacy_guard$
declare
  legacy regprocedure := 'public.workforce_clock_in(uuid)';
  definition text;
  guard_anchor text := E'  if p_schedule_id is null then\n    select exists (';
begin
  if (select md5(prosrc) from pg_proc where oid = legacy)
     is distinct from '04fe25bbd66a62b7839054ed67dd9e6a' then
    raise exception 'Unexpected one-argument clock-in baseline.';
  end if;
  definition := pg_get_functiondef(legacy);
  if strpos(definition, guard_anchor) = 0 then
    raise exception 'The existing clock-in schedule check was not found.';
  end if;
  execute replace(definition, guard_anchor,
    E'  if p_schedule_id is null then\n    raise exception using errcode = ''22023'', message = ''Refresh Attendance, then select your work session again.'';\n  end if;\n\n'
    || guard_anchor);
end
$legacy_guard$;

alter table public.attendance
  add column work_intent text,
  add column origin_attendance_id uuid references public.attendance(id),
  add column work_leave_request_id uuid references public.leave_requests(id),
  add constraint attendance_work_intent_shape check (
    case
      when work_intent is null or work_intent in ('scheduled', 'rest_day')
        then origin_attendance_id is null and work_leave_request_id is null
      when work_intent = 'additional'
        then origin_attendance_id is not null and origin_attendance_id <> id and work_leave_request_id is null
      when work_intent = 'work_on_vl'
        then work_leave_request_id is not null and origin_attendance_id is null
      else false
    end
  );
-- Same row policies as the existing attendance log. No client writes or new reference grants.
grant select (work_intent) on public.attendance to authenticated;

create function public.workforce_clock_in(
  p_schedule_id uuid, p_work_date date, p_intent text, p_context_id uuid
) returns public.attendance
language plpgsql security definer set search_path = ''
as $clock$
declare
  employee uuid := public.workforce_current_profile_id();
  zone_name text;
  today date;
  punched_at timestamptz;
  selected public.work_schedules%rowtype;
  prior public.attendance%rowtype;
  leave_id uuid;
  result public.attendance%rowtype;
begin
  if auth.uid() is null or employee is null or public.workforce_current_user_is_agent() is not true then
    raise exception using errcode = '42501', message = 'Active agent access required.';
  end if;
  perform pg_advisory_xact_lock(hashtext(employee::text)::bigint);
  select coalesce(nullif(timezone, ''), 'America/New_York') into strict zone_name
    from public.profiles where user_id = employee;
  punched_at := clock_timestamp();
  today := (punched_at at time zone zone_name)::date;
  if p_work_date is null or p_intent is null or p_work_date not between today - 1 and today + 1
     or today <> (now() at time zone zone_name)::date then
    raise exception 'Refresh the attendance date and select again.';
  end if;
  if exists (select from public.attendance a where a.user_id = employee
      and a.voided_at is null and a.clock_in is not null and a.clock_out is null) then
    raise exception 'You are already clocked in to another shift.';
  end if;

  if p_schedule_id is not null then
    select s.* into selected from public.work_schedules s
      where s.id = p_schedule_id and s.user_id = employee and s.shift_date = p_work_date
        and s.status in ('published','changed') and not s.is_leave and not s.is_absent
      for share;
    if not found or p_context_id is not null
       or p_intent <> (case when selected.is_rest_day then 'rest_day' else 'scheduled' end)
       or exists (select from public.attendance a where a.schedule_id = p_schedule_id
         and a.user_id = employee and a.voided_at is null and a.clock_in is not null) then
      raise exception 'Schedule selection has changed. Refresh and select again.';
    end if;
    -- Delegate all established schedule windows (including previous day and Open Schedule).
    result := public.workforce_clock_in(p_schedule_id);
    update public.attendance set work_intent = p_intent
      where id = result.id and work_date = p_work_date and user_id = employee
      returning * into strict result;
    return result;
  end if;

  if p_context_id is null or p_intent not in ('additional','work_on_vl') or p_work_date > today then
    raise exception 'Select a valid work session.';
  end if;
  -- Check the current release, not the chooser snapshot. Keep half-day, special and
  -- open shifts available. An attended shift cannot be used as a second session.
  if exists (
    select from public.work_schedules s where s.user_id = employee
      and s.status in ('published','changed') and not s.is_leave
      and (s.shift_date = p_work_date or
           (s.shift_date = today - 1 and s.shift_end > punched_at))
      and (s.is_absent or s.is_rest_day or s.is_holiday or s.shift_end is null
           or s.shift_end > punched_at or p_intent = 'work_on_vl')
      and not exists (select from public.attendance a where a.user_id = employee
        and a.schedule_id = s.id and a.voided_at is null and a.clock_in is not null)
  ) then
    raise exception 'An assigned shift or absence takes precedence. Refresh attendance.';
  end if;

  select a.* into prior from public.attendance a
    where a.user_id = employee and a.voided_at is null
      and a.clock_in is not null and a.clock_out is not null
      and (a.work_date = p_work_date or (p_intent = 'additional' and a.work_date = today))
    order by a.clock_out desc, a.id desc limit 1 for share;
  if p_intent = 'additional' then
    if prior.id is distinct from p_context_id or prior.work_date <> p_work_date
       or prior.clock_out > punched_at or prior.clock_out < prior.clock_in
       or prior.attendance_status <> 'present'
       or (prior.schedule_id is null and coalesce(prior.work_intent,'') not in ('additional','work_on_vl'))
       or (prior.schedule_id is not null and not exists (
         select from public.work_schedules s where s.id = prior.schedule_id
           and s.user_id = employee and s.shift_date = prior.work_date
           and s.status in ('published','changed','completed') and not s.is_leave and not s.is_absent
       )) then
      raise exception 'Select the latest completed work session.';
    end if;
    -- Yesterday requires actual work through midnight or a still-running overnight shift.
    if p_work_date <> today and (prior.clock_out at time zone zone_name)::date <> today
       and not exists (select from public.work_schedules s where s.id = prior.schedule_id
          and s.shift_start < punched_at and s.shift_end > punched_at) then
      raise exception 'An overnight continuation is required for the previous work date.';
    end if;
  else
    if p_work_date <> today or prior.id is not null then
      raise exception 'Work on VL must be the first session on the leave date.';
    end if;
    select r.id into leave_id from public.work_schedules s
      join public.leave_requests r on r.id = s.leave_request_id and r.user_id = s.user_id
      where s.id = p_context_id and s.user_id = employee and s.shift_date = today
        and s.is_leave and not s.is_absent and s.status in ('published','changed')
        and s.leave_type in ('incentive_vl','birthday_vl') and r.leave_type = s.leave_type
        and r.status = 'approved' and today between r.start_date and r.end_date
        and public.workforce_is_paid_leave_type(r.leave_type)
      for share of s,r;
    if not found then raise exception 'Select an approved paid VL date.'; end if;
  end if;

  -- A fresh row provides atomic INSERT audit evidence. Never repurpose a historical punch.
  insert into public.attendance (user_id, work_date, clock_in, attendance_status, review_status,
    created_by, updated_by, work_intent, origin_attendance_id, work_leave_request_id)
    values (employee, p_work_date, punched_at, 'present', 'pending',
      auth.uid(), auth.uid(), p_intent, prior.id, leave_id)
    returning * into result;
  return public.workforce_recalculate_attendance(result.id);
end
$clock$;
revoke all on function public.workforce_clock_in(uuid,date,text,uuid) from public, anon;
grant execute on function public.workforce_clock_in(uuid,date,text,uuid) to authenticated, service_role;

-- Internal to the V2 and Workforce Committed Hours readers. Do not alter
-- the readiness view used by legacy payroll or grant a new client data path.
create view public.payroll_v2_session_readiness with (security_invoker = true) as
select r.id, r.user_id, r.work_date, r.schedule_id, r.attendance_status,
      r.regular_minutes, r.total_overtime_minutes, r.review_status, a.work_intent,
      case when r.payroll_readiness_blockers = array['missing_schedule']::text[]
        and r.schedule_id is null and a.payroll_approved_at is not null
        and r.review_status in ('approved','locked') and r.attendance_status = 'present'
        and r.clock_in is not null and r.clock_out > r.clock_in
        and coalesce(a.billed_clock_out,r.clock_out) > coalesce(a.billed_clock_in,r.clock_in)
        and r.total_worked_minutes > 0 and r.regular_minutes = 0
        and r.rest_day_overtime_minutes = r.total_worked_minutes
        and (
          (a.work_intent = 'additional' and exists (
            select from public.attendance origin
            where origin.id = a.origin_attendance_id and origin.user_id = a.user_id
              and origin.work_date = a.work_date and origin.voided_at is null
              and origin.clock_in is not null and origin.clock_out <= a.clock_in
          )) or
          (a.work_intent = 'work_on_vl' and exists (
            select from public.leave_requests l
            join public.work_schedules marker on marker.leave_request_id = l.id
            where l.id = a.work_leave_request_id and l.user_id = a.user_id
              and l.status = 'approved' and a.work_date between l.start_date and l.end_date
              and l.leave_type in ('incentive_vl','birthday_vl')
              and public.workforce_is_paid_leave_type(l.leave_type)
              and marker.user_id = a.user_id and marker.shift_date = a.work_date
              and marker.is_leave and marker.leave_type = l.leave_type
              and marker.status in ('published','changed','completed')
          ))
        )
        then array_remove(r.payroll_readiness_blockers,'missing_schedule')
        else r.payroll_readiness_blockers end as v2_blockers
    from public.workforce_attendance_payroll_readiness r
    join public.attendance a on a.id = r.id;
revoke all on public.payroll_v2_session_readiness from public, anon, authenticated;
grant select on public.payroll_v2_session_readiness to service_role;

-- Patch the existing readers, retaining their signatures, grants, permission
-- checks, saved-record lifecycle, rate/leave rules and Committed Hours logic.
-- Abort on source drift. No shared readiness or legacy payroll changes.
do $migration$
declare
  reader regprocedure := 'public.payroll_v2_get_individual_payslip_data(uuid,uuid)';
  calculator regprocedure := 'public.payroll_v2_employee_calculation_payload(uuid,uuid)';
  commitments regprocedure := 'public.payroll_get_expected_committed_hours_summary(uuid,date,date)';
  definition text;
  leave_projection text;
  leave_start integer;
  leave_end integer;
begin
  if (select md5(prosrc) from pg_proc where oid = commitments) <> 'f15630629ea326869414ca52dcf98716'
    or (select md5(prosrc) from pg_proc where oid = reader) <> 'b929372f39fd9335eb89ea00fb009516'
    or (select md5(prosrc) from pg_proc where oid = calculator) <> '74d734bfbf5ffe49135d9312a18d79d0' then
    raise exception 'Unexpected V2 calculation baseline. Review before upgrading.';
  end if;
  -- Only change the qualifying input. Keep coverage, carryover, allocations,
  -- prior cutoff deductions and all paid-source checks on the existing path.
  definition := replace(pg_get_functiondef(commitments),
    'from public.workforce_attendance_payroll_readiness readiness',
    'from public.payroll_v2_session_readiness readiness');
  definition := replace(definition, 'and readiness.is_payroll_ready',
    'and cardinality(readiness.v2_blockers) = 0');
  if position('from public.payroll_v2_session_readiness readiness' in definition) = 0
    or position('cardinality(readiness.v2_blockers)' in definition) = 0 then
    raise exception 'Unexpected Committed Hours source.';
  end if;
  execute definition;

  definition := pg_get_functiondef(reader);
  definition := replace(definition, $old$      readiness.is_payroll_ready,
      coalesce(readiness.payroll_readiness_blockers, '{}'::text[]) as readiness_blockers
    from public.workforce_attendance_payroll_readiness readiness$old$,
    $sql$      cardinality(readiness.v2_blockers) = 0
        and readiness.review_status in ('approved','locked') as is_payroll_ready,
      readiness.v2_blockers as readiness_blockers
    from public.payroll_v2_session_readiness readiness$sql$);
  definition := replace(definition, $old$else 'Schedule not linked'
        end,$old$, $sql$when readiness.schedule_id is null and readiness.work_intent = 'additional' then 'Additional Work Session'
             when readiness.schedule_id is null and readiness.work_intent = 'work_on_vl' then 'Work on VL'
             when readiness.schedule_id is null then 'Unscheduled'
             else 'Open Schedule'
        end,$sql$);
  definition := replace(definition, $old$else initcap(replace(coalesce(readiness.attendance_status,$old$,
    $sql$when readiness.schedule_id is null and readiness.work_intent = 'work_on_vl' then 'Work on VL'
        when readiness.schedule_id is null and readiness.work_intent = 'additional' then 'Additional Work Session'
        else initcap(replace(coalesce(readiness.attendance_status,$sql$);
  definition := replace(definition, $old$else 'Mixed attendance (review)'$old$,
    $sql$when daily_base.all_sources_ready then array_to_string(daily_base.attendance_types, ' + ')
        else 'Mixed attendance (review)'$sql$);
  definition := replace(definition, $old$when schedule.is_rest_day then 'Rest Day'$old$,
    $sql$when schedule.is_rest_day then 'Rest Day Work'$sql$);
  definition := replace(definition, $old$when 'Rest Day' = any(daily_base.attendance_types) then 'Rest Day'$old$,
    $sql$when 'Rest Day Work' = any(daily_base.attendance_types) then 'Rest Day Work'$sql$);

  -- Keep all source IDs and review blockers in the daily snapshot. Only the
  -- approved subset feeds pricing, including its own IDs for item provenance.
  definition := replace(definition, $old$      sum(source.regular_minutes)::integer as regular_minutes,
      sum(source.additional_ot_minutes)::integer as additional_ot_minutes,
      sum(source.total_payable_minutes)::integer as total_payable_minutes,$old$,
    $sql$      sum(source.total_payable_minutes)::integer as recorded_minutes,
      coalesce(sum(source.regular_minutes) filter (where source.is_payroll_ready),0)::integer as regular_minutes,
      coalesce(sum(source.additional_ot_minutes) filter (where source.is_payroll_ready),0)::integer as additional_ot_minutes,
      coalesce(sum(source.total_payable_minutes) filter (where source.is_payroll_ready),0)::integer as total_payable_minutes,
      coalesce(jsonb_agg(jsonb_build_object(
        'work_date', source.work_date, 'is_payroll_ready', source.is_payroll_ready,
        'approval_status', source.approval_status, 'regular_minutes', source.regular_minutes,
        'additional_ot_minutes', source.additional_ot_minutes, 'total_payable_minutes', source.total_payable_minutes,
        'source_attendance_ids', jsonb_build_array(source.attendance_id),
        'source_schedule_ids', case when source.schedule_id is null then '[]'::jsonb
          else jsonb_build_array(source.schedule_id) end
      ) order by source.attendance_id) filter (where source.is_payroll_ready), '[]'::jsonb) as eligible_sessions,$sql$);
  definition := replace(definition, $old$    'regular_minutes', daily.regular_minutes,
    'additional_ot_minutes', daily.additional_ot_minutes,
    'total_payable_minutes', daily.total_payable_minutes,$old$,
    $sql$    'recorded_minutes', daily.recorded_minutes,
    'eligible_sessions', case when daily.schedule_review_required then '[]'::jsonb else daily.eligible_sessions end,
    'regular_minutes', case when daily.schedule_review_required then 0 else daily.regular_minutes end,
    'additional_ot_minutes', case when daily.schedule_review_required then 0 else daily.additional_ot_minutes end,
    'total_payable_minutes', case when daily.schedule_review_required then 0 else daily.total_payable_minutes end,$sql$);
  -- The preview already implements the entitlement, partial leave and
  -- one-marker-per-date rules. Reuse its exact SQL for the pre-preview panel.
  leave_projection := substring(pg_get_functiondef(calculator) from
    '(with approved_leave_dates as .*?from approved_leave_dates leave_date;)');
  leave_start := strpos(definition, '  select coalesce(jsonb_agg(jsonb_build_object(' || chr(10)
    || '    ''work_date'', schedule.shift_date,');
  leave_end := strpos(definition, '  return jsonb_build_object(');
  if leave_projection is null or leave_start = 0 or leave_end <= leave_start then
    raise exception 'Unexpected paid leave projection.';
  end if;
  definition := left(definition, leave_start - 1) || '  ' || leave_projection
    || chr(10) || chr(10) || substr(definition, leave_end);
  if position('from public.payroll_v2_session_readiness readiness' in definition) = 0
    or position('as eligible_sessions' in definition) = 0
    or position('else daily.eligible_sessions' in definition) = 0 then
    raise exception 'V2 source projection did not match.';
  end if;
  execute definition;

  definition := pg_get_functiondef(calculator);
  definition := replace(definition, '  -- Paid leave uses', $sql$
  -- Emit the existing review warnings before narrowing pricing and rate lookup.
  select coalesce(jsonb_agg(session_row order by day_row ->> 'work_date', session_row ->> 'source_attendance_ids'), '[]'::jsonb)
    into v_attendance
    from jsonb_array_elements(v_attendance) dates(day_row)
    cross join lateral jsonb_array_elements(day_row -> 'eligible_sessions') sessions(session_row);

  -- Paid leave uses$sql$);
  definition := replace(definition, $old$  if v_ready then
    v_gross_pay :=$old$, $sql$
  -- Manual adjustments have no reliable attendance FK. Fail closed on a
  -- recalculation that adds worked minutes to a date with a saved manual payment
  -- in this cutoff. Never delete or silently net an adjustment against time.
  if v_manual_earnings > 0 and exists (
    select from public.payroll_v2_records saved
      cross join lateral jsonb_array_elements(v_daily_breakdown) fresh(day_row)
    where saved.payroll_v2_period_id = p_payroll_v2_period_id
      and saved.employee_user_id = p_employee_user_id
      -- Scope this guard to dates with a current or previously unlinked
      -- session. Ordinary scheduled corrections keep their existing workflow.
      and exists (
        select from jsonb_array_elements(
          coalesce(saved.calculation_snapshot -> 'attendance_source_rows','[]'::jsonb)
          || coalesce(v_read_model -> 'attendance','[]'::jsonb)
        ) dates(source_day)
        where source_day ->> 'work_date' = day_row ->> 'work_date'
          and jsonb_array_length(source_day -> 'source_attendance_ids')
            > jsonb_array_length(source_day -> 'source_schedule_ids')
      )
      and (day_row ->> 'payable_minutes')::integer > coalesce((
        select (old_day ->> 'payable_minutes')::integer
        from jsonb_array_elements(saved.calculation_snapshot -> 'daily_breakdown') previous(old_day)
        where old_day ->> 'work_date' = day_row ->> 'work_date'
      ),0)
  ) then
    v_ready := false;
    v_blockers := v_blockers || jsonb_build_array(
      'Reconcile approved manual earnings before adding newly payable work to this saved cutoff.');
  end if;

  if v_ready then
    v_gross_pay :=$sql$);
  if position('day_row -> ''eligible_sessions''' in definition) = 0
    or position('Reconcile approved manual earnings' in definition) = 0 then
    raise exception 'V2 pricing projection did not match.';
  end if;
  execute definition;
end
$migration$;
commit;
