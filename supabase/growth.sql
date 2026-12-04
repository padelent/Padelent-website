-- Padelent: the 3 growth numbers on the Admin page (new players, free-to-paid conversion, players on monthly plans).
-- Paste all of this into the Supabase SQL Editor and press Run, after inner-circle.sql. Safe to run again. It only reads data.

create or replace function public.admin_growth() returns json
language plpgsql stable security definer set search_path = public as $$
declare v json;
begin
  if not public.is_admin() then raise exception 'Admins only.'; end if;
  with
  players as (select id, created_at from public.profiles where role = 'player' and not is_admin),
  -- First free lesson each player took.
  trial as (select player_id, min(created_at) as first_free from public.lessons
            where kind = 'free' and status <> 'pending_payment' group by player_id),
  -- Anything a player actually paid for: a paid single lesson or a monthly plan that started.
  paid as (
    select player_id, created_at from public.lessons where kind = 'single' and paid and status <> 'pending_payment'
    union all
    select player_id, created_at from public.subscriptions where status in ('active', 'past_due', 'cancelled')
    union all
    select player_id, created_at from public.circle_members where status in ('active', 'past_due', 'cancelled')),
  converted as (select distinct t.player_id from trial t join paid p on p.player_id = t.player_id and p.created_at >= t.first_free)
  select json_build_object(
    'new_7d', (select count(*) from players where created_at >= now() - interval '7 days'),
    'new_prev_7d', (select count(*) from players where created_at >= now() - interval '14 days' and created_at < now() - interval '7 days'),
    'new_30d', (select count(*) from players where created_at >= now() - interval '30 days'),
    'trials', (select count(*) from trial),
    'converted', (select count(*) from converted),
    'paying', (select count(distinct player_id) from paid),
    'on_plans', (select count(distinct player_id) from public.subscriptions where status in ('active', 'past_due')),
    'plans_new_7d', (select count(*) from public.subscriptions where status in ('active', 'past_due', 'cancelled') and created_at >= now() - interval '7 days'),
    'plans_mrr_pence', (select coalesce(sum(price_pence), 0) from public.subscriptions where status in ('active', 'past_due')),
    'circle_members', (select count(*) from public.circle_members where status in ('active', 'past_due')),
    'circle_mrr_pence', (select coalesce(sum(price_pence), 0) from public.circle_members where status in ('active', 'past_due')),
    'weeks', (select json_agg(n order by w desc) from (
        select w, (select count(*) from players p where p.created_at >= now() - (w + 1) * interval '7 days'
                                                     and p.created_at < now() - w * interval '7 days') as n
        from generate_series(7, 0, -1) as w) s)
  ) into v;
  return v;
end $$;

revoke execute on function public.admin_growth() from public, anon;
grant execute on function public.admin_growth() to authenticated;
