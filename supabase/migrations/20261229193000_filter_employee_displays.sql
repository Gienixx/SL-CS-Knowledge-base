-- An unlinked employee event stays unresolved if its profile is removed.
-- Existing and future non-employee events may be explicitly marked as such.
alter table public.home_celebrations
  add column is_employee_event boolean not null default true,
  add constraint home_celebrations_category_link_check
    check (is_employee_event or profile_user_id is null);

-- Reviewed once against the archived chart details, company addresses and
-- Workforce hire dates. The existing event IDs identify the legacy records.
-- Never replace an existing link or bind an event by its current name.
with verified_links(event_id, profile_user_id, event_type, event_month, event_day, start_year) as (values
  ('5d380e4c-6197-49b8-ba36-c4db1528fced'::uuid, 'ddeb2e37-2ae6-4caa-9117-9fdb4db54f2a'::uuid, 'anniversary', 8, 5, 2024),
  ('08e04747-c4c8-4c1d-8d7e-5375552825dd'::uuid, '83fbb782-4e6b-438a-be7b-a05f89f948d6'::uuid, 'anniversary', 1, 30, 2023),
  ('09ab5bc0-dd1d-40ec-a326-8f8bdc4a8b94'::uuid, 'd0118de4-b191-43f3-9162-c16f85927154'::uuid, 'anniversary', 7, 13, 2022),
  ('bdf9a730-7544-4fa0-9c24-2b9594b88ded'::uuid, '3cb387fc-7c41-4bc7-82f9-9ddbf6abc0b4'::uuid, 'birthday', 7, 22, null::smallint),
  ('94b394e5-b196-41e6-954e-06fd8dcb3a36'::uuid, '81158e64-0ba1-4d0e-9ed9-a59632f39b57'::uuid, 'anniversary', 2, 11, 2025),
  ('71735fa5-edaa-4c29-ae0e-18b481c5477b'::uuid, '29289052-122a-4a3d-a6e5-c45f461d7c2e'::uuid, 'anniversary', 7, 13, 2022),
  ('c52d509f-2094-4ae0-beda-3a424c410d4e'::uuid, 'b303c569-c808-409f-958e-7bc89868b07f'::uuid, 'birthday', 12, 29, null::smallint),
  ('ae4d8c15-0e00-43e8-9525-3588217378f7'::uuid, '81158e64-0ba1-4d0e-9ed9-a59632f39b57'::uuid, 'birthday', 8, 2, null::smallint),
  ('b3c29083-b0c5-447c-a7f4-817133ed8029'::uuid, 'b303c569-c808-409f-958e-7bc89868b07f'::uuid, 'anniversary', 11, 21, 2022),
  ('c05bff56-f848-48f4-88f9-b247e0126038'::uuid, '29289052-122a-4a3d-a6e5-c45f461d7c2e'::uuid, 'birthday', 11, 19, null::smallint),
  ('45ae5b41-985b-4876-8c8c-26396ea2c4b9'::uuid, '3cb387fc-7c41-4bc7-82f9-9ddbf6abc0b4'::uuid, 'anniversary', 1, 20, 2026),
  ('95cd9705-03f9-49a4-80c2-ceece7f8ad02'::uuid, 'd0118de4-b191-43f3-9162-c16f85927154'::uuid, 'birthday', 3, 18, null::smallint),
  ('01c40fb6-f29d-4708-a1ee-d9578b9bf8b7'::uuid, '83fbb782-4e6b-438a-be7b-a05f89f948d6'::uuid, 'birthday', 4, 6, null::smallint),
  ('7a74b165-5f11-4d03-b9e1-e874617edce0'::uuid, 'ddeb2e37-2ae6-4caa-9117-9fdb4db54f2a'::uuid, 'birthday', 8, 15, null::smallint)
)
update public.home_celebrations as event
set profile_user_id = verified.profile_user_id
from verified_links verified
join public.profiles profile on profile.user_id = verified.profile_user_id
where event.id = verified.event_id
  and event.profile_user_id is null
  and event.is_employee_event
  and event.event_type = verified.event_type
  and event.event_month = verified.event_month
  and event.event_day = verified.event_day
  and event.start_year is not distinct from verified.start_year;

create table public.org_chart_employee_cards (
  card_key text primary key,
  profile_user_id uuid references public.profiles(user_id) on delete set null
);
alter table public.org_chart_employee_cards enable row level security;
revoke all on public.org_chart_employee_cards from public, anon, authenticated;

-- These are presentation slots. The owners are non-employee chart elements.
insert into public.org_chart_employee_cards (card_key, profile_user_id)
select verified.card_key, profile.user_id
from (values
  ('lead', '9b11cbdf-9f09-46cb-bdbc-05ed75ef2b8e'::uuid),
  ('cashout-1', 'd0118de4-b191-43f3-9162-c16f85927154'::uuid),
  ('cashout-2', 'b303c569-c808-409f-958e-7bc89868b07f'::uuid),
  ('cashout-3', 'ddeb2e37-2ae6-4caa-9117-9fdb4db54f2a'::uuid),
  ('support-1', '29289052-122a-4a3d-a6e5-c45f461d7c2e'::uuid),
  ('support-2', 'f69a9e68-5507-4132-af60-e7cc1255d8c2'::uuid),
  ('support-3', '83fbb782-4e6b-438a-be7b-a05f89f948d6'::uuid),
  ('support-4', '81158e64-0ba1-4d0e-9ed9-a59632f39b57'::uuid),
  ('support-5', '3cb387fc-7c41-4bc7-82f9-9ddbf6abc0b4'::uuid)
) verified(card_key, profile_user_id)
left join public.profiles profile on profile.user_id = verified.profile_user_id;

create function public.workforce_display_employees()
returns table (user_id uuid, full_name text)
language sql
stable
set search_path = ''
as $$
  select p.user_id, p.full_name from public.profiles p
  where p.employment_status in ('active', 'on_leave');
$$;

create function public.workforce_home_celebrations()
returns table (id uuid, display_name text, event_type text, event_month smallint, event_day smallint, start_year smallint)
language sql
stable
security definer
set search_path = ''
as $$
  select event.id, coalesce(employee.full_name, event.display_name), event.event_type,
         event.event_month, event.event_day, event.start_year
  from public.home_celebrations event
  left join public.workforce_display_employees() employee on employee.user_id = event.profile_user_id
  where (select public.workforce_current_user_is_active())
    and event.is_active
    and (not event.is_employee_event or employee.user_id is not null);
$$;

create function public.workforce_visible_org_cards()
returns table (card_key text)
language sql
stable
security definer
set search_path = ''
as $$
  select card.card_key
  from public.org_chart_employee_cards card
  join public.workforce_display_employees() employee on employee.user_id = card.profile_user_id
  where (select public.workforce_current_user_is_active());
$$;

revoke all on function public.workforce_display_employees() from public, anon, authenticated;
revoke all on function public.workforce_home_celebrations() from public, anon;
revoke all on function public.workforce_visible_org_cards() from public, anon;
grant execute on function public.workforce_home_celebrations() to authenticated;
grant execute on function public.workforce_visible_org_cards() to authenticated;
