-- Run with psql against an empty local slcs_test_* database in the integration stack.
\set ON_ERROR_STOP on
begin;
do $$
begin
  if inet_server_addr() is distinct from '127.0.0.1'::inet
     or current_database() !~ '^slcs_test_'
     or to_regclass('public.profiles') is not null then
    raise exception 'An empty local test database is required';
  end if;
end;
$$;
create table public.profiles (
  user_id uuid primary key, full_name text, employment_status text, supervisor_id uuid
);
create table public.home_celebrations (
  id uuid primary key default gen_random_uuid(), profile_user_id uuid, display_name text,
  event_type text, event_month smallint, event_day smallint, start_year smallint, is_active boolean
);
create function public.workforce_current_user_is_active() returns boolean language sql as $$
  select coalesce(current_setting('test.employee_viewer_active', true), 'yes') = 'yes'
$$;
insert into public.profiles values
  ('00000000-0000-4000-8000-000000000001', 'Sample Lead', 'inactive', null),
  ('00000000-0000-4000-8000-000000000002', 'Sample Report', 'on_leave', '00000000-0000-4000-8000-000000000001');
insert into public.home_celebrations(profile_user_id, display_name, event_type, event_month, event_day, start_year, is_active)
values
  (null, 'Sample Q. Lead', 'birthday', 1, 1, null, true),
  ('00000000-0000-4000-8000-000000000001', 'Old Lead Name', 'anniversary', 1, 1, 2020, true),
  (null, 'Sample Report', 'birthday', 1, 2, null, true),
  (null, 'Sample Report', 'anniversary', 1, 2, 2020, true),
  (null, 'Sample Report', 'birthday', 1, 3, null, false),
  (null, 'Unknown Member', 'birthday', 1, 3, null, true);
\ir ../migrations/20261229193000_filter_employee_displays.sql
set local role authenticated;

do $$
begin
  if (select count(*) from public.workforce_home_celebrations()) <> 2
     or (select count(*) from public.workforce_visible_org_cards(array['Sample Lead', 'Sample Report'])) <> 1
     or not exists (select from public.workforce_visible_org_cards(array['Sample Report'])) then
    raise exception 'Inactive manager or celebrations leaked, or active report was lost';
  end if;
end;
$$;

reset role;
update public.profiles set employment_status = 'active' where full_name = 'Sample Lead';
set local role authenticated;

do $$
begin
  if (select count(*) from public.workforce_home_celebrations()) <> 4
     or (select count(*) from public.workforce_visible_org_cards(array['Sample Lead', 'Sample Report'])) <> 2 then
    raise exception 'Reactivation did not restore employee visibility';
  end if;
end;
$$;

reset role;
update public.profiles set employment_status = 'inactive' where full_name = 'Sample Report';
set local role authenticated;

do $$
begin
  if (select count(*) from public.workforce_home_celebrations()) <> 2
     or exists (select from public.workforce_visible_org_cards(array['Sample Report']))
     or has_function_privilege('anon', 'public.workforce_visible_org_cards(text[])', 'execute') then
    raise exception 'Deactivation or authorization check failed';
  end if;
end;
$$;

set local test.employee_viewer_active = 'no';
do $$
begin
  if exists (select from public.workforce_home_celebrations())
     or exists (select from public.workforce_visible_org_cards(array['Sample Lead'])) then
    raise exception 'Inactive viewer can read the employee displays';
  end if;
end;
$$;
reset role;
rollback;
