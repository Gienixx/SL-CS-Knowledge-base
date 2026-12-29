-- Resolve presentation labels against all profiles before checking eligibility.
-- Legacy celebration names may contain a middle initial absent from Workforce.
create function public.workforce_display_name_key(p_name text)
returns text
language sql
immutable
set search_path = ''
as $$
  select pg_catalog.array_to_string(array(
    select part
    from pg_catalog.regexp_split_to_table(pg_catalog.lower(pg_catalog.btrim(p_name)), '[[:space:]]+') part
    where part !~ '^[[:alpha:]]\.$'
  ), ' ');
$$;

create function public.workforce_display_employees()
returns table (user_id uuid, name_key text, is_visible boolean)
language sql
stable
set search_path = ''
as $$
  select p.user_id, public.workforce_display_name_key(p.full_name),
         p.employment_status in ('active', 'on_leave')
  from public.profiles p;
$$;

create function public.workforce_home_celebrations()
returns table (id uuid, display_name text, event_type text, event_month smallint, event_day smallint, start_year smallint)
language sql
stable
security definer
set search_path = ''
as $$
  with employees as materialized (select * from public.workforce_display_employees()),
  legacy_keys as (
    select name_key
    from employees
    group by name_key
    having count(*) = 1 and bool_and(is_visible)
  )
  select event.id, event.display_name, event.event_type, event.event_month, event.event_day, event.start_year
  from public.home_celebrations event
  where (select public.workforce_current_user_is_active())
    and event.is_active
    and (
      exists (select 1 from employees employee where employee.user_id = event.profile_user_id and employee.is_visible)
      or (event.profile_user_id is null and exists (
        select 1 from legacy_keys legacy where legacy.name_key = public.workforce_display_name_key(event.display_name)
      ))
    );
$$;

create function public.workforce_visible_org_cards(p_labels text[])
returns table (label text)
language sql
stable
security definer
set search_path = ''
as $$
  with employees as materialized (select * from public.workforce_display_employees()),
  labels as (
    select distinct candidate.value, public.workforce_display_name_key(candidate.value) as name_key
    from pg_catalog.unnest(p_labels) candidate(value)
  )
  select labels.value
  from labels
  join employees on employees.name_key = labels.name_key
    or (pg_catalog.strpos(labels.name_key, ' ') = 0
        and pg_catalog.split_part(employees.name_key, ' ', 1) = labels.name_key)
  where (select public.workforce_current_user_is_active())
    and pg_catalog.cardinality(p_labels) <= 100
    and labels.name_key <> ''
  group by labels.value
  having count(*) = 1 and bool_and(employees.is_visible);
$$;

revoke all on function public.workforce_display_name_key(text) from public, anon, authenticated;
revoke all on function public.workforce_display_employees() from public, anon, authenticated;
revoke all on function public.workforce_home_celebrations() from public, anon;
revoke all on function public.workforce_visible_org_cards(text[]) from public, anon;
grant execute on function public.workforce_home_celebrations() to authenticated;
grant execute on function public.workforce_visible_org_cards(text[]) to authenticated;
