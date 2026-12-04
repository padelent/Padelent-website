-- Padelent Inner Circle: coaches post tips and drills; players pay a monthly price the coach sets to see them all.
-- Paste all of this into the Supabase SQL Editor and press Run, after payments.sql. Safe to run again.
--
--   * Each coach switches Inner Circle on and sets their own monthly price (£2 to £100).
--   * Coaches can mark up to 2 tips as free previews that anyone can watch.
--   * Players on a coach's monthly plan get that coach's Inner Circle included.
--   * Money works like monthly plans: the player pays Padelent, the coach gets their share
--     (minus Padelent's fee) of each monthly payment, sent to their Stripe account.
--   * Members get a phone notification whenever their coach posts a new tip.

-- ---------- Tables ----------
alter table public.coaches add column if not exists circle_on boolean not null default false;
alter table public.coaches add column if not exists circle_price_pence int;
alter table public.coaches drop constraint if exists coaches_circle_price_check;
alter table public.coaches add constraint coaches_circle_price_check check (circle_price_pence is null or circle_price_pence between 200 and 10000);

create table if not exists public.coach_tips (
  id uuid primary key default gen_random_uuid(),
  coach_id uuid not null references public.coaches(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 100),
  notes text not null default '' check (char_length(notes) <= 1500),
  video_path text not null,
  is_free boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists coach_tips_coach_idx on public.coach_tips (coach_id, created_at desc);
alter table public.coach_tips enable row level security;
revoke all on public.coach_tips from anon, authenticated;

create table if not exists public.circle_members (
  id uuid primary key default gen_random_uuid(),
  player_id uuid not null references public.profiles(id) on delete cascade,
  coach_id uuid not null references public.coaches(id) on delete cascade,
  price_pence int not null,
  status text not null default 'pending' check (status in ('pending', 'active', 'past_due', 'cancelled')),
  stripe_session_id text,
  stripe_subscription_id text,
  stripe_customer_id text,
  current_period_end timestamptz,
  cancel_at_period_end boolean not null default false,
  cancelled_at timestamptz,
  checked_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists circle_members_coach_idx on public.circle_members (coach_id, status);
create index if not exists circle_members_player_idx on public.circle_members (player_id, status);
alter table public.circle_members enable row level security;
revoke all on public.circle_members from anon, authenticated;

create table if not exists public.circle_payments (
  charge_id text primary key,
  member_id uuid references public.circle_members(id) on delete set null,
  coach_id uuid,
  player_id uuid,
  amount_pence int not null,
  coach_share_pence int not null,
  transfer_id text,
  transfer_error text,
  refunded boolean not null default false,
  created_at timestamptz not null default now()
);
alter table public.circle_payments enable row level security;
revoke all on public.circle_payments from anon, authenticated;

-- ---------- Who can watch what ----------

-- Why someone can see all of a coach's tips: 'coach', 'admin', 'circle', 'plan', or null.
create or replace function public.circle_access(p_player uuid, p_coach uuid) returns text
language sql stable security definer set search_path = public as $$
  select case
    when p_player is null then null
    when p_player = p_coach then 'coach'
    when exists (select 1 from public.profiles where id = p_player and is_admin) then 'admin'
    when exists (select 1 from public.circle_members where player_id = p_player and coach_id = p_coach and status in ('active', 'past_due')) then 'circle'
    when exists (select 1 from public.subscriptions where player_id = p_player and coach_id = p_coach and status in ('active', 'past_due')) then 'plan'
  end
$$;

create or replace function public.can_see_tip(p_name text) returns boolean
language sql stable security definer set search_path = public as $$
  select split_part(p_name, '/', 1) = coalesce(auth.uid()::text, '-')
      or exists (select 1 from public.coach_tips t where t.video_path = p_name
                 and (t.is_free or public.circle_access(auth.uid(), t.coach_id) is not null))
$$;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('coach-tips', 'coach-tips', false, 52428800, array['video/mp4', 'video/quicktime', 'video/webm', 'video/x-m4v', 'video/3gpp'])
on conflict (id) do update set public = false, file_size_limit = 52428800, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "padelent tips upload" on storage.objects;
create policy "padelent tips upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'coach-tips' and (storage.foldername(name))[1] = auth.uid()::text
              and exists (select 1 from public.coaches where id = auth.uid()));

drop policy if exists "padelent tips view" on storage.objects;
create policy "padelent tips view" on storage.objects for select to anon, authenticated
  using (bucket_id = 'coach-tips' and public.can_see_tip(name));

-- ---------- Reading ----------

-- Anyone: a coach's Inner Circle as the caller sees it. Locked tips come without their video.
create or replace function public.circle_info(p_coach uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare c public.coaches; v_access text := public.circle_access(auth.uid(), p_coach); v_open boolean; m public.circle_members;
begin
  select * into c from public.coaches where id = p_coach;
  if c.id is null or (not c.approved and coalesce(v_access, '') not in ('coach', 'admin')) then return null; end if;
  v_open := public.payments_required() and coalesce(c.payouts_ready, false);
  select * into m from public.circle_members where player_id = auth.uid() and coach_id = p_coach and status in ('active', 'past_due')
    order by created_at desc limit 1;
  return jsonb_build_object(
    'on', c.circle_on and c.circle_price_pence is not null,
    'price_pence', c.circle_price_pence,
    'open', v_open,
    'access', v_access,
    'member', case when m.id is null then null else jsonb_build_object('id', m.id, 'status', m.status, 'renews_at', m.current_period_end,
                'cancel_at_period_end', m.cancel_at_period_end) end,
    'members', case when v_access in ('coach', 'admin') then (select count(*) from public.circle_members where coach_id = p_coach and status in ('active', 'past_due')) end,
    'count', (select count(*) from public.coach_tips where coach_id = p_coach),
    'free_count', (select count(*) from public.coach_tips where coach_id = p_coach and is_free),
    'tips', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'title', t.title, 'notes', t.notes, 'is_free', t.is_free, 'created_at', t.created_at,
               'video_path', case when t.is_free or v_access is not null then t.video_path end) order by t.created_at desc)
             from public.coach_tips t where t.coach_id = p_coach), '[]'::jsonb));
end $$;

-- Player: every Inner Circle I'm in.
create or replace function public.my_circles() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'coach_id', m.coach_id, 'coach_name', p.full_name, 'photo_url', c.photo_url,
      'price_pence', m.price_pence, 'status', m.status, 'renews_at', m.current_period_end, 'cancel_at_period_end', m.cancel_at_period_end,
      'tips', (select count(*) from public.coach_tips t where t.coach_id = m.coach_id)) order by m.created_at desc), '[]'::jsonb)
  from public.circle_members m join public.profiles p on p.id = m.coach_id join public.coaches c on c.id = m.coach_id
  where m.player_id = auth.uid() and m.status in ('active', 'past_due')
$$;

-- Coach: Inner Circle members and payments, for the Earnings page.
create or replace function public.coach_circle() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'members', coalesce((select jsonb_agg(jsonb_build_object('player_name', p.full_name, 'status', m.status, 'price_pence', m.price_pence,
        'renews_at', m.current_period_end, 'cancel_at_period_end', m.cancel_at_period_end, 'since', m.created_at) order by m.created_at desc)
      from public.circle_members m join public.profiles p on p.id = m.player_id
      where m.coach_id = auth.uid() and m.status in ('active', 'past_due')), '[]'::jsonb),
    'payments', coalesce((select jsonb_agg(jsonb_build_object('player_name', p.full_name, 'created_at', cp.created_at,
        'amount_pence', cp.amount_pence, 'share_pence', cp.coach_share_pence, 'paid_out', cp.transfer_id is not null) order by cp.created_at desc)
      from public.circle_payments cp left join public.profiles p on p.id = cp.player_id
      where cp.coach_id = auth.uid() and not cp.refunded), '[]'::jsonb))
$$;

-- ---------- Coaches: settings and tips ----------

create or replace function public.set_circle(p_on boolean, p_price_pence int) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.coaches where id = auth.uid()) then raise exception 'Only coaches have an Inner Circle.'; end if;
  if p_price_pence is not null and (p_price_pence < 200 or p_price_pence > 10000) then
    raise exception 'Set an Inner Circle price between £2 and £100 a month.';
  end if;
  if p_on and p_price_pence is null then raise exception 'Set your Inner Circle price first.'; end if;
  update public.coaches set circle_on = p_on, circle_price_pence = coalesce(p_price_pence, circle_price_pence) where id = auth.uid();
  return public.circle_info(auth.uid());
end $$;

-- Add a tip (p_id null) or change one. Up to 2 tips can be free previews.
create or replace function public.save_tip(p_id uuid, p_title text, p_notes text, p_video text, p_free boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_title text := left(trim(coalesce(p_title, '')), 100); v_new boolean := p_id is null;
begin
  if not exists (select 1 from public.coaches where id = v_uid) then raise exception 'Only coaches can post tips.'; end if;
  if v_title = '' then raise exception 'Give your tip a title.'; end if;
  if p_video is not null and (split_part(p_video, '/', 1) <> v_uid::text or p_video like '%..%') then raise exception 'That video could not be saved.'; end if;
  if coalesce(p_free, false) and (select count(*) from public.coach_tips where coach_id = v_uid and is_free and id is distinct from p_id) >= 2 then
    raise exception 'You can have up to 2 free preview tips. Make one of the others members-only first.';
  end if;
  if v_new then
    if p_video is null then raise exception 'Add a video for your tip.'; end if;
    insert into public.coach_tips (coach_id, title, notes, video_path, is_free)
    values (v_uid, v_title, left(coalesce(trim(p_notes), ''), 1500), p_video, coalesce(p_free, false));
  else
    update public.coach_tips set title = v_title, notes = left(coalesce(trim(p_notes), ''), 1500),
      video_path = coalesce(p_video, video_path), is_free = coalesce(p_free, false)
    where id = p_id and coach_id = v_uid;
    if not found then raise exception 'Tip not found.'; end if;
  end if;
  return public.circle_info(v_uid);
end $$;

create or replace function public.delete_tip(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  delete from public.coach_tips where id = p_id and coach_id = auth.uid();
  return public.circle_info(auth.uid());
end $$;

-- ---------- Players: joining and leaving ----------

-- Internal: the first payment has gone through, so the membership starts.
create or replace function public.mark_circle_paid(p_member uuid, p_session jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.circle_members set status = 'active', checked_at = null,
    stripe_subscription_id = coalesce(p_session->'subscription'->>'id', p_session->>'subscription'),
    stripe_customer_id = coalesce(p_session->'customer'->>'id', p_session->>'customer')
  where id = p_member and status = 'pending';
end $$;

-- Player: the Stripe payment page to join a coach's Inner Circle (null if already in).
create or replace function public.circle_checkout(p_coach uuid) returns text
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); c public.coaches; m public.circle_members; s jsonb; v_email text; v_name text; v_access text;
begin
  if v_uid is null then raise exception 'Please log in first.'; end if;
  v_access := public.circle_access(v_uid, p_coach);
  if v_access = 'plan' then raise exception 'Inner Circle is already included in your monthly plan.'; end if;
  if v_access is not null then return null; end if;
  if exists (select 1 from public.coaches where id = v_uid) then raise exception 'Coaches cannot join an Inner Circle.'; end if;
  select * into c from public.coaches where id = p_coach;
  if c.id is null or not c.approved or not c.circle_on or c.circle_price_pence is null then raise exception 'This Inner Circle is not open.'; end if;
  if not public.payments_required() or not coalesce(c.payouts_ready, false) then raise exception 'This Inner Circle opens soon.'; end if;

  -- Already started paying? Pick up where they left off.
  select * into m from public.circle_members where player_id = v_uid and coach_id = p_coach and status = 'pending'
    order by created_at desc limit 1;
  if m.id is not null and m.stripe_session_id is not null then
    s := public.stripe('GET', 'checkout/sessions/' || m.stripe_session_id);
    if s->>'status' = 'complete' or s->>'payment_status' = 'paid' then perform public.mark_circle_paid(m.id, s); return null; end if;
    if s->>'status' = 'open' and m.price_pence = c.circle_price_pence then return s->>'url'; end if;
  end if;
  delete from public.circle_members where player_id = v_uid and coach_id = p_coach and status = 'pending';

  insert into public.circle_members (player_id, coach_id, price_pence) values (v_uid, p_coach, c.circle_price_pence) returning * into m;
  select email into v_email from auth.users where id = v_uid;
  select full_name into v_name from public.profiles where id = p_coach;
  s := public.stripe('POST', 'checkout/sessions', jsonb_build_object(
    'mode', 'subscription',
    'client_reference_id', m.id::text,
    'customer_email', v_email,
    'line_items[0][quantity]', '1',
    'line_items[0][price_data][currency]', 'gbp',
    'line_items[0][price_data][unit_amount]', c.circle_price_pence::text,
    'line_items[0][price_data][recurring][interval]', 'month',
    'line_items[0][price_data][product_data][name]', coalesce(nullif(v_name, ''), 'Coach') || '''s Inner Circle',
    'line_items[0][price_data][product_data][description]', 'Every tip and drill ' || coalesce(nullif(split_part(trim(v_name), ' ', 1), ''), 'your coach') || ' posts on Padelent. Cancel any time.',
    'subscription_data[metadata][padelent_circle]', m.id::text,
    'subscription_data[metadata][coach_id]', p_coach::text,
    'metadata[circle_member_id]', m.id::text,
    'success_url', public.app_base() || '#/circle/' || p_coach || '?joined=1',
    'cancel_url', public.app_base() || '#/coach/' || p_coach), 'padelent-circle-' || m.id);
  update public.circle_members set stripe_session_id = s->>'id' where id = m.id;
  return s->>'url';
end $$;

-- Player: back from the payment page. Has it gone through?
create or replace function public.confirm_circle(p_coach uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare m public.circle_members; s jsonb;
begin
  select * into m from public.circle_members where player_id = auth.uid() and coach_id = p_coach and status = 'pending'
    and stripe_session_id is not null order by created_at desc limit 1;
  if m.id is not null then
    s := public.stripe('GET', 'checkout/sessions/' || m.stripe_session_id);
    if s->>'status' = 'complete' or s->>'payment_status' = 'paid' then perform public.mark_circle_paid(m.id, s); end if;
  end if;
  return public.circle_info(p_coach);
end $$;

-- Internal: refresh one membership from Stripe and pay the coach their share of any new monthly payment.
create or replace function public.sync_circle(p_member uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v public.circle_members; st jsonb; ch jsonb; c jsonb; v_status text; v_end text; v_acct text; v_share int; t jsonb;
begin
  select * into v from public.circle_members where id = p_member;
  if v.id is null or v.stripe_subscription_id is null then return; end if;
  st := public.stripe('GET', 'subscriptions/' || v.stripe_subscription_id);
  v_status := case st->>'status' when 'active' then 'active' when 'trialing' then 'active'
                when 'past_due' then 'past_due' when 'unpaid' then 'past_due' when 'incomplete' then 'past_due'
                else 'cancelled' end;
  v_end := coalesce(st->>'current_period_end', st#>>'{items,data,0,current_period_end}');
  update public.circle_members set status = v_status,
    current_period_end = case when v_end ~ '^[0-9]+$' then to_timestamp(v_end::bigint) else current_period_end end,
    cancel_at_period_end = coalesce((st->>'cancel_at_period_end')::boolean, false),
    cancelled_at = case when v_status = 'cancelled' then coalesce(cancelled_at, now()) end,
    checked_at = now()
  where id = p_member;

  if v.stripe_customer_id is null then return; end if;
  select stripe_account_id into v_acct from public.coaches where id = v.coach_id;
  ch := public.stripe('GET', 'charges', jsonb_build_object('customer', v.stripe_customer_id, 'limit', '20'));
  for c in select value from jsonb_array_elements(coalesce(ch->'data', '[]'::jsonb)) loop
    continue when c->>'status' <> 'succeeded' or not coalesce((c->>'paid')::boolean, false);
    continue when exists (select 1 from public.circle_payments where charge_id = c->>'id' and (transfer_id is not null or refunded));
    v_share := round((c->>'amount')::int * (100 - public.platform_fee_percent()) / 100.0);
    if coalesce((c->>'amount_refunded')::int, 0) > 0 then
      insert into public.circle_payments (charge_id, member_id, coach_id, player_id, amount_pence, coach_share_pence, refunded)
      values (c->>'id', v.id, v.coach_id, v.player_id, (c->>'amount')::int, v_share, true)
      on conflict (charge_id) do update set refunded = true;
      continue;
    end if;
    begin
      if v_acct is null then raise exception 'Coach has no payout account.'; end if;
      t := public.stripe('POST', 'transfers', jsonb_build_object(
        'amount', v_share::text, 'currency', 'gbp', 'destination', v_acct,
        'source_transaction', c->>'id', 'transfer_group', 'circle-' || v.id,
        'description', 'Padelent Inner Circle', 'metadata[circle_member_id]', v.id::text), 'padelent-circlepay-' || (c->>'id'));
      insert into public.circle_payments (charge_id, member_id, coach_id, player_id, amount_pence, coach_share_pence, transfer_id)
      values (c->>'id', v.id, v.coach_id, v.player_id, (c->>'amount')::int, v_share, t->>'id')
      on conflict (charge_id) do update set transfer_id = excluded.transfer_id, transfer_error = null;
    exception when others then
      insert into public.circle_payments (charge_id, member_id, coach_id, player_id, amount_pence, coach_share_pence, transfer_error)
      values (c->>'id', v.id, v.coach_id, v.player_id, (c->>'amount')::int, v_share, left(sqlerrm, 300))
      on conflict (charge_id) do update set transfer_error = excluded.transfer_error;
    end;
  end loop;
end $$;

-- Player: cancel at the end of the month already paid for (or undo that).
create or replace function public.set_circle_cancel(p_member uuid, p_cancel boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v public.circle_members;
begin
  select * into v from public.circle_members where id = p_member and player_id = auth.uid() and status in ('active', 'past_due');
  if v.id is null then raise exception 'Membership not found.'; end if;
  perform public.stripe('POST', 'subscriptions/' || v.stripe_subscription_id,
    jsonb_build_object('cancel_at_period_end', case when p_cancel then 'true' else 'false' end));
  perform public.sync_circle(v.id);
  return public.my_circles();
end $$;

-- ---------- Every 5 minutes: confirm joins, keep memberships up to date, pay coaches ----------
create or replace function public.circle_sweep() returns void
language plpgsql security definer set search_path = public as $$
declare r record; s jsonb;
begin
  if not public.payments_required() then return; end if;
  for r in select id, stripe_session_id from public.circle_members
           where status = 'pending' and stripe_session_id is not null and created_at > now() - interval '3 days' loop
    begin
      s := public.stripe('GET', 'checkout/sessions/' || r.stripe_session_id);
      if s->>'status' = 'complete' or s->>'payment_status' = 'paid' then perform public.mark_circle_paid(r.id, s); end if;
    exception when others then null;
    end;
  end loop;
  delete from public.circle_members where status = 'pending' and created_at < now() - interval '3 days';
  for r in select id from public.circle_members
           where status in ('active', 'past_due') and stripe_subscription_id is not null
             and (checked_at is null or checked_at < now() - interval '30 minutes') loop
    begin perform public.sync_circle(r.id);
    exception when others then update public.circle_members set checked_at = now() where id = r.id;
    end;
  end loop;
end $$;

select cron.schedule('padelent-circle', '*/5 * * * *', 'select public.circle_sweep()');

-- ---------- Phone notification when a coach posts a new tip ----------
create or replace function public.tip_push() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_users uuid[];
begin
  if to_regprocedure('public.push_send(uuid[], text, text, text, text)') is null then return null; end if;
  select array_agg(distinct u) into v_users from (
    select player_id as u from public.circle_members where coach_id = new.coach_id and status in ('active', 'past_due')
    union select player_id from public.subscriptions where coach_id = new.coach_id and status in ('active', 'past_due')) x;
  if v_users is null then return null; end if;
  execute 'select public.push_send($1, $2, $3, $4, $5)' using v_users,
    coalesce(nullif(public.first_name_of(new.coach_id), ''), 'Your coach') || ' posted a new tip 🎾', new.title,
    '/app/#/circle/' || new.coach_id, 'tip-' || new.coach_id;
  return null;
exception when others then
  return null;
end $$;

drop trigger if exists tip_push on public.coach_tips;
create trigger tip_push after insert on public.coach_tips for each row execute function public.tip_push();

-- ---------- Who can call what ----------
revoke execute on function public.mark_circle_paid(uuid, jsonb), public.sync_circle(uuid), public.circle_sweep(),
  public.circle_access(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.my_circles(), public.coach_circle(), public.set_circle(boolean, int),
  public.save_tip(uuid, text, text, text, boolean), public.delete_tip(uuid), public.circle_checkout(uuid),
  public.confirm_circle(uuid), public.set_circle_cancel(uuid, boolean) from public, anon;
grant execute on function public.my_circles(), public.coach_circle(), public.set_circle(boolean, int),
  public.save_tip(uuid, text, text, text, boolean), public.delete_tip(uuid), public.circle_checkout(uuid),
  public.confirm_circle(uuid), public.set_circle_cancel(uuid, boolean) to authenticated;
grant execute on function public.circle_info(uuid), public.can_see_tip(text) to anon, authenticated;
