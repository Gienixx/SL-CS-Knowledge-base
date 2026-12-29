-- Run with an authorized database operator after the migration.
-- These rows are excluded until an operator verifies the intended profile.
select id as unresolved_event_id, event_type, event_month, event_day
from public.home_celebrations
where is_active and is_employee_event and profile_user_id is null
order by event_month, event_day, unresolved_event_id;

select card_key as unresolved_card
from public.org_chart_employee_cards
where profile_user_id is null
order by card_key;
