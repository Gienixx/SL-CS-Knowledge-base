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
  id uuid primary key default gen_random_uuid(),
  profile_user_id uuid references public.profiles(user_id) on delete set null,
  display_name text, event_type text, event_month smallint, event_day smallint, start_year smallint, is_active boolean
);
create function public.workforce_current_user_is_active() returns boolean language sql as $$
  select coalesce(current_setting('test.employee_viewer_active', true), 'yes') = 'yes'
$$;
insert into public.profiles values
  ('00000000-0000-4000-8000-000000000001', 'Sample Lead', 'inactive', null),
  ('00000000-0000-4000-8000-000000000002', 'Sample Report', 'on_leave', '00000000-0000-4000-8000-000000000001'),
  ('00000000-0000-4000-8000-000000000003', 'Someone Else', 'active', null);
insert into public.home_celebrations(profile_user_id, display_name, event_type, event_month, event_day, start_year, is_active)
values
  ('00000000-0000-4000-8000-000000000001', 'Sample Lead', 'birthday', 1, 1, null, true),
  ('00000000-0000-4000-8000-000000000002', 'Sample Report', 'anniversary', 1, 2, 2020, true),
  (null, 'Sample Report', 'birthday', 1, 3, null, true),
  (null, 'Company Event', 'anniversary', 1, 3, 2020, true);

\ir ../migrations/20261229193000_filter_employee_displays.sql

update public.home_celebrations set is_employee_event = false where display_name = 'Company Event';
update public.org_chart_employee_cards set profile_user_id = '00000000-0000-4000-8000-000000000001' where card_key = 'lead';
update public.org_chart_employee_cards set profile_user_id = '00000000-0000-4000-8000-000000000002' where card_key = 'support-1';

set local role authenticated;
do $$
begin
  if (select count(*) from public.workforce_home_celebrations()) <> 2
     or (select array_agg(card_key) from public.workforce_visible_org_cards()) is distinct from array['support-1']
     or has_table_privilege('authenticated', 'public.org_chart_employee_cards', 'select')
     or has_function_privilege('anon', 'public.workforce_visible_org_cards()', 'execute') then
    raise exception 'On-leave visibility, non-employee event, unresolved hide or permissions failed';
  end if;
end;
$$;
reset role;

-- Make a duplicate, then reuse the first employee's old name. Neither can
-- inherit the stable link, even after the original profile is deleted.
update public.profiles set full_name = 'Sample Report' where user_id = '00000000-0000-4000-8000-000000000003';
set local role authenticated;
do $$
begin
  if (select count(*) from public.workforce_home_celebrations()) <> 2
     or (select array_agg(card_key) from public.workforce_visible_org_cards()) is distinct from array['support-1'] then
    raise exception 'Duplicate name changed a stable association';
  end if;
end;
$$;
reset role;
update public.profiles set full_name = 'Renamed Report' where user_id = '00000000-0000-4000-8000-000000000002';
set local role authenticated;
do $$
begin
  if not exists (select from public.workforce_home_celebrations() where display_name = 'Renamed Report')
     or exists (select from public.workforce_home_celebrations() where display_name = 'Sample Report')
     or not exists (select from public.workforce_visible_org_cards() where card_key = 'support-1') then
    raise exception 'Renamed or duplicate profile was associated incorrectly';
  end if;
end;
$$;
reset role;

update public.profiles set employment_status = 'active' where user_id = '00000000-0000-4000-8000-000000000001';
delete from public.profiles where user_id = '00000000-0000-4000-8000-000000000002';
set local role authenticated;
do $$
begin
  if (select count(*) from public.workforce_home_celebrations()) <> 2
     or (select array_agg(card_key) from public.workforce_visible_org_cards()) is distinct from array['lead'] then
    raise exception 'Reactivation or deleted profile handling failed';
  end if;
end;
$$;

set local test.employee_viewer_active = 'no';
do $$
begin
  if exists (select from public.workforce_home_celebrations())
     or exists (select from public.workforce_visible_org_cards()) then
    raise exception 'Inactive viewer can read employee displays';
  end if;
end;
$$;
reset role;
rollback;
