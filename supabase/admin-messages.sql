-- =====================================================================
-- Padelent: messages from you (admin) to coaches and players.
--   * Broadcast to coaches, players or everyone. Each person gets it in
--     their Padelent inbox plus an email.
--   * Anyone can reply; replies land in your Admin > Messages as a
--     private chat you can answer.
-- Needs lesson-emails.sql to have been run first (it uses its email helpers).
-- Paste ALL of this into Supabase > SQL Editor > New query and press Run.
-- Safe to run again.
-- =====================================================================

create table if not exists public.inbox_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,   -- the coach or player in the chat
  sender_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 5000),
  broadcast_id uuid,
  read_by_user boolean not null default false,
  read_by_admin boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists inbox_messages_user_idx on public.inbox_messages (user_id, created_at);
alter table public.inbox_messages add column if not exists image_url text;
alter table public.inbox_messages add column if not exists audio_path text;
-- A message can be text, a voice note, or both.
alter table public.inbox_messages drop constraint if exists inbox_messages_body_check;
alter table public.inbox_messages drop constraint if exists inbox_messages_has_content;
alter table public.inbox_messages add constraint inbox_messages_has_content
  check (char_length(body) <= 5000 and (char_length(body) >= 1 or audio_path is not null));

create table if not exists public.broadcasts (
  id uuid primary key default gen_random_uuid(),
  audience text not null check (audience in ('coaches', 'players', 'everyone')),
  body text not null,
  recipients int not null default 0,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

alter table public.broadcasts add column if not exists audio_path text;
alter table public.inbox_messages enable row level security;
alter table public.broadcasts enable row level security;
revoke all on public.inbox_messages, public.broadcasts from anon, authenticated;

-- ---------- Voice notes ----------
-- Recorded in the app, stored privately. Only the people in that chat (and you) can play them.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('voice-notes', 'voice-notes', false, 10485760,
        array['audio/webm', 'audio/mp4', 'audio/mpeg', 'audio/ogg', 'audio/aac', 'audio/x-m4a', 'audio/wav'])
on conflict (id) do update set public = false, file_size_limit = 10485760;

-- A voice note must be one the sender uploaded to their own folder.
create or replace function public.check_voice_note(p_audio text) returns text
language plpgsql stable security definer set search_path = public as $$
begin
  if coalesce(p_audio, '') = '' then return null; end if;
  if split_part(p_audio, '/', 1) <> auth.uid()::text or p_audio like '%..%' then raise exception 'That voice note could not be sent.'; end if;
  return p_audio;
end $$;

create or replace function public.can_hear_voice_note(p_name text) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_admin() or exists (
    select 1 from public.inbox_messages m where m.audio_path = p_name and auth.uid() in (m.user_id, m.sender_id))
$$;

drop policy if exists "padelent voice note upload" on storage.objects;
create policy "padelent voice note upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'voice-notes' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "padelent voice note listen" on storage.objects;
create policy "padelent voice note listen" on storage.objects for select to authenticated
  using (bucket_id = 'voice-notes' and ((storage.foldername(name))[1] = auth.uid()::text or public.can_hear_voice_note(name)));

-- What the email asks people to do. Links in emails always open Safari or Chrome, never the
-- home-screen app (Apple doesn't allow it), and the browser makes them log in again. So the email
-- tells them to check the Padelent app, and to keep notifications on.
create or replace function public.padelent_email_cta(p_button text, p_url text)
returns text language sql immutable as $$
  select '<div style="margin-top:8px;display:inline-block;background:#D7F23A;color:#0A1420;font-weight:700;font-size:16px;padding:14px 24px;border-radius:999px;">'
    || case when p_url like '%#/inbox%' or p_url like '%#/admin/chat/%'
            then '&#128241; Check Messages in your Padelent app'
            else '&#128241; Open your Padelent app to see it' end
    || '</div>'
    || '<p style="margin:12px 0 0;font-size:14px;line-height:1.5;color:#A9B8C6;">'
    || '&#128276; Make sure notifications are turned on for Padelent, so you see new messages and lessons straight away.</p>'
$$;

-- ---------- Email helpers ----------

create or replace function public.padelent_email_html(p_heading text, p_lines text[], p_button text, p_url text)
returns text language plpgsql immutable as $$
declare v_paras text := ''; l text;
begin
  foreach l in array coalesce(p_lines, '{}') loop
    v_paras := v_paras || '<p style="margin:0 0 14px;font-size:16px;line-height:1.55;color:#D5DEE6;white-space:pre-line;">' || public.html_esc(l) || '</p>';
  end loop;
  return '<!doctype html><html><body style="margin:0;padding:0;background:#0A1420;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#0A1420;"><tr><td align="center" style="padding:28px 12px;">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;font-family:Helvetica,Arial,sans-serif;color:#FFFFFF;">
<tr><td style="padding:0 8px 22px;font-size:26px;font-weight:800;letter-spacing:-0.5px;color:#FFFFFF;"><span style="color:#D7F23A;">&#9679;</span> Padelent</td></tr>
<tr><td style="background:#1B2530;border-radius:18px;padding:30px 28px;">
  <h1 style="margin:0 0 14px;font-size:24px;line-height:1.2;color:#FFFFFF;">' || public.html_esc(p_heading) || '</h1>
  ' || v_paras || '
  ' || public.padelent_email_cta(p_button, p_url) || '
</td></tr>
<tr><td style="padding:22px 8px 0;font-size:13px;line-height:1.5;color:#A9B8C6;text-align:center;">
  Padel plus talent · You can reply inside the app, or write to <a href="mailto:info@padelent.com" style="color:#D7F23A;">info@padelent.com</a>
</td></tr>
</table></td></tr></table></body></html>';
end $$;

-- Send many emails in one go (Resend's batch endpoint takes up to 100 at a time).
create or replace function public.send_padelent_batch(p_emails jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare v_key text; i int := 0; n int := jsonb_array_length(coalesce(p_emails, '[]'::jsonb)); v_chunk jsonb;
begin
  if n = 0 then return; end if;
  select decrypted_secret into v_key from vault.decrypted_secrets where name = 'resend_api_key' limit 1;
  if v_key is null then return; end if;
  while i < n loop
    select coalesce(jsonb_agg(e), '[]'::jsonb) into v_chunk
    from (select e from jsonb_array_elements(p_emails) with ordinality as t(e, ord) where ord > i and ord <= i + 100) x;
    perform net.http_post(
      url := 'https://api.resend.com/emails/batch',
      headers := jsonb_build_object('Authorization', 'Bearer ' || v_key, 'Content-Type', 'application/json'),
      body := v_chunk);
    i := i + 100;
  end loop;
exception when others then
  return;
end $$;

revoke execute on function public.send_padelent_batch(jsonb) from public, anon, authenticated;

create or replace function public.admin_name() returns text
language sql stable security definer set search_path = public as $$
  select coalesce(nullif(split_part(trim(full_name), ' ', 1), ''), 'Padelent') from public.profiles where is_admin order by created_at limit 1
$$;

-- ---------- For coaches and players ----------

create or replace function public.inbox_unread() returns int
language sql stable security definer set search_path = public as $$
  select count(*)::int from public.inbox_messages where user_id = auth.uid() and sender_id <> auth.uid() and not read_by_user
$$;

-- Returns the chat with Padelent and marks it read.
create or replace function public.my_inbox() returns json
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v json;
begin
  if v_uid is null then return null; end if;
  select json_build_object(
    'admin_name', public.admin_name(),
    'messages', coalesce((select json_agg(json_build_object(
        'id', m.id, 'mine', m.sender_id = v_uid, 'body', m.body, 'created_at', m.created_at, 'broadcast', m.broadcast_id is not null, 'image_url', m.image_url, 'audio_path', m.audio_path)
      order by m.created_at) from public.inbox_messages m where m.user_id = v_uid), '[]'::json))
  into v;
  update public.inbox_messages set read_by_user = true where user_id = v_uid and not read_by_user;
  return v;
end $$;

drop function if exists public.send_inbox_message(text);
create or replace function public.send_inbox_message(p_body text, p_audio text default null) returns void
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_name text; v_email text; v_body text := left(coalesce(trim(p_body), ''), 5000);
begin
  if v_uid is null then raise exception 'Please log in again.'; end if;
  p_audio := public.check_voice_note(p_audio);
  if v_body = '' and p_audio is null then raise exception 'Write a message or record a voice note first.'; end if;
  insert into public.inbox_messages (user_id, sender_id, body, audio_path, read_by_user, read_by_admin)
  values (v_uid, v_uid, v_body, p_audio, true, false);
  select p.full_name, u.email into v_name, v_email from public.profiles p join auth.users u on u.id = p.id where p.id = v_uid;
  perform public.send_padelent_email('info@padelent.com',
    'Reply from ' || coalesce(nullif(v_name, ''), v_email),
    coalesce(nullif(v_name, ''), v_email) || ' replied',
    array_remove(array[nullif(left(v_body, 600), ''), case when p_audio is not null then '🎙️ They sent you a voice note.' end], null),
    'Open in Admin', 'https://padelent.com/app/#/admin/chat/' || v_uid);
end $$;

-- ---------- For you (admin) ----------

drop function if exists public.admin_broadcast(text, text);
create or replace function public.admin_broadcast(p_audience text, p_body text, p_audio text default null) returns int
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_b uuid; v_n int; v_from text := public.admin_name(); v_emails jsonb;
        v_body text := left(coalesce(trim(p_body), ''), 5000); v_paras text[];
begin
  if not public.is_admin() then raise exception 'Admins only.'; end if;
  if p_audience not in ('coaches', 'players', 'everyone') then raise exception 'Pick who to send it to.'; end if;
  p_audio := public.check_voice_note(p_audio);
  if v_body = '' and p_audio is null then raise exception 'Write a message or record a voice note first.'; end if;
  v_paras := case when v_body = '' then array[]::text[] else regexp_split_to_array(v_body, '\n\s*\n') end
             || case when p_audio is not null then array['🎙️ I''ve sent you a voice note. Tap the button below to listen in the app.'] else array[]::text[] end;

  insert into public.broadcasts (audience, body, audio_path, created_by) values (p_audience, v_body, p_audio, v_uid) returning id into v_b;

  insert into public.inbox_messages (user_id, sender_id, body, audio_path, broadcast_id, read_by_user, read_by_admin)
  select p.id, v_uid, v_body, p_audio, v_b, false, true
  from public.profiles p
  where p.id <> v_uid
    and (p_audience = 'everyone' or (p_audience = 'coaches' and p.role = 'coach') or (p_audience = 'players' and p.role = 'player'));
  get diagnostics v_n = row_count;
  update public.broadcasts set recipients = v_n where id = v_b;

  select coalesce(jsonb_agg(jsonb_build_object(
      'from', 'Padelent <info@padelent.com>',
      'to', jsonb_build_array(u.email),
      'reply_to', 'info@padelent.com',
      'subject', case when p_audio is not null then v_from || ' sent you a voice note on Padelent' else 'A message from ' || v_from || ' at Padelent' end,
      'html', public.padelent_email_html('Hi ' || coalesce(nullif(split_part(trim(p.full_name), ' ', 1), ''), 'there') || ',',
                v_paras || array['— ' || v_from || ', Padelent'],
                case when p_audio is not null then 'Listen in the app' else 'Reply in the app' end, 'https://padelent.com/app/#/inbox'),
      'text', array_to_string(v_paras, chr(10) || chr(10)) || chr(10) || chr(10) || '— ' || v_from || ', Padelent' || chr(10) || 'Open the app: https://padelent.com/app/#/inbox')), '[]'::jsonb)
    into v_emails
  from public.inbox_messages m join public.profiles p on p.id = m.user_id join auth.users u on u.id = m.user_id
  where m.broadcast_id = v_b and u.email is not null;
  perform public.send_padelent_batch(v_emails);
  return v_n;
end $$;

create or replace function public.admin_conversations() returns json
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Admins only.'; end if;
  return json_build_object(
    'unread', (select count(*) from public.inbox_messages m where m.sender_id = m.user_id and not m.read_by_admin),
    'counts', json_build_object(
      'coaches', (select count(*) from public.profiles where role = 'coach' and not is_admin),
      'players', (select count(*) from public.profiles where role = 'player' and not is_admin)),
    'broadcasts', coalesce((select json_agg(json_build_object('audience', audience, 'body', body, 'voice', audio_path is not null, 'recipients', recipients, 'created_at', created_at) order by created_at desc)
       from (select * from public.broadcasts order by created_at desc limit 5) b), '[]'::json),
    'threads', coalesce((select json_agg(x order by x.unread > 0 desc, x.last_at desc) from (
      select m.user_id, p.full_name, p.role, u.email,
             max(m.created_at) as last_at,
             (array_agg(coalesce(nullif(m.body, ''), '🎙️ Voice note') order by m.created_at desc))[1] as last_body,
             bool_or(m.sender_id = m.user_id) as replied,
             count(*) filter (where m.sender_id = m.user_id and not m.read_by_admin) as unread
      from public.inbox_messages m join public.profiles p on p.id = m.user_id join auth.users u on u.id = m.user_id
      group by m.user_id, p.full_name, p.role, u.email
      having bool_or(m.sender_id = m.user_id) or bool_or(m.broadcast_id is null)
    ) x), '[]'::json));
end $$;

create or replace function public.admin_thread(p_user uuid) returns json
language plpgsql security definer set search_path = public as $$
declare v json;
begin
  if not public.is_admin() then raise exception 'Admins only.'; end if;
  select json_build_object('user_id', p.id, 'full_name', p.full_name, 'role', p.role, 'email', u.email,
    'messages', coalesce((select json_agg(json_build_object('id', m.id, 'from_admin', m.sender_id <> m.user_id, 'body', m.body,
        'created_at', m.created_at, 'broadcast', m.broadcast_id is not null, 'image_url', m.image_url, 'audio_path', m.audio_path) order by m.created_at)
      from public.inbox_messages m where m.user_id = p.id), '[]'::json))
  into v from public.profiles p join auth.users u on u.id = p.id where p.id = p_user;
  update public.inbox_messages set read_by_admin = true where user_id = p_user and not read_by_admin;
  return v;
end $$;

drop function if exists public.admin_send(uuid, text);
create or replace function public.admin_send(p_user uuid, p_body text, p_audio text default null) returns void
language plpgsql security definer set search_path = public as $$
declare v_email text; v_first text; v_from text := public.admin_name(); v_body text := left(coalesce(trim(p_body), ''), 5000);
begin
  if not public.is_admin() then raise exception 'Admins only.'; end if;
  p_audio := public.check_voice_note(p_audio);
  if v_body = '' and p_audio is null then raise exception 'Write a message or record a voice note first.'; end if;
  insert into public.inbox_messages (user_id, sender_id, body, audio_path, read_by_user, read_by_admin)
  values (p_user, auth.uid(), v_body, p_audio, false, true);
  select u.email, coalesce(nullif(split_part(trim(p.full_name), ' ', 1), ''), 'there') into v_email, v_first
  from auth.users u join public.profiles p on p.id = u.id where u.id = p_user;
  perform public.send_padelent_email(v_email,
    'New message from ' || v_from || ' at Padelent',
    'Hi ' || v_first || ',',
    array_remove(array[nullif(left(v_body, 1500), ''), case when p_audio is not null then '🎙️ I''ve sent you a voice note. Tap the button below to listen in the app.' end, '— ' || v_from || ', Padelent'], null),
    'Reply in the app', 'https://padelent.com/app/#/inbox');
end $$;

revoke execute on function public.inbox_unread(), public.my_inbox(), public.send_inbox_message(text, text),
  public.admin_broadcast(text, text, text), public.admin_conversations(), public.admin_thread(uuid), public.admin_send(uuid, text, text),
  public.admin_name(), public.check_voice_note(text), public.can_hear_voice_note(text) from public, anon;
grant execute on function public.inbox_unread(), public.my_inbox(), public.send_inbox_message(text, text),
  public.admin_broadcast(text, text, text), public.admin_conversations(), public.admin_thread(uuid), public.admin_send(uuid, text, text),
  public.admin_name(), public.check_voice_note(text), public.can_hear_voice_note(text) to authenticated;

-- ---------- Welcome message from you (the founder) ----------
-- Players get it as soon as they sign up; coaches get it when you approve them.
-- It sits in their Padelent messages with the "add to home screen" guide attached.


create or replace function public.send_welcome_inbox(p_user uuid, p_role text) returns void
language plpgsql security definer set search_path = public as $$
declare v_admin uuid; v_from text; v_first text; v_body text;
begin
  select id into v_admin from public.profiles where is_admin order by created_at limit 1;
  if v_admin is null or v_admin = p_user then return; end if;
  if exists (select 1 from public.inbox_messages where user_id = p_user and sender_id = v_admin and body like 'Hi %it''s %, founder of Padelent%') then return; end if;
  v_from := public.admin_name();
  select coalesce(nullif(split_part(trim(full_name), ' ', 1), ''), 'there') into v_first from public.profiles where id = p_user;

  if p_role = 'coach' then
    v_body := 'Hi ' || v_first || ', it''s ' || v_from || ', founder of Padelent. You''re approved and live! 🎉' || chr(10) || chr(10) ||
      'Players can now find you and book lessons with you. The quickest way to get your first lessons is to share your profile link: go to My profile, tap Copy profile link, and post it on your Instagram and send it to your own players. Switching on a free trial lesson helps too.' || chr(10) || chr(10) ||
      'Have you added Padelent to your phone''s home screen yet? Then it opens just like an app and you''ll never miss a lesson. Here''s how 👇' || chr(10) || chr(10) ||
      'Any questions at all, just reply here. I read every message.' || chr(10) || v_from;
  else
    v_body := 'Hi ' || v_first || ', it''s ' || v_from || ', founder of Padelent. Welcome! 🎾' || chr(10) || chr(10) ||
      'Padelent gets a real coach''s eyes on your game: pick a coach, send a clip of your padel, and get a personal video lesson back. Lots of our coaches offer a free trial lesson, so it''s a great way to start.' || chr(10) || chr(10) ||
      'Have you added Padelent to your phone''s home screen yet? It takes a minute and then it opens just like an app. Here''s how 👇' || chr(10) || chr(10) ||
      'If you have any questions, just reply here. I read every message.' || chr(10) || v_from;
  end if;

  insert into public.inbox_messages (user_id, sender_id, body, image_url, read_by_user, read_by_admin)
  values (p_user, v_admin, v_body, 'https://padelent.com/app/install-guide.jpg', false, true);
exception when others then
  return;  -- never block a sign-up or an approval
end $$;

revoke execute on function public.send_welcome_inbox(uuid, text) from public, anon, authenticated;

create or replace function public.welcome_inbox_on_signup() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.role = 'player' then perform public.send_welcome_inbox(new.id, 'player'); end if;
  return new;
end $$;

drop trigger if exists welcome_inbox_on_signup on public.profiles;
create trigger welcome_inbox_on_signup after insert on public.profiles
  for each row execute function public.welcome_inbox_on_signup();

create or replace function public.welcome_inbox_on_approve() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.approved and not old.approved then perform public.send_welcome_inbox(new.id, 'coach'); end if;
  return new;
end $$;

drop trigger if exists welcome_inbox_on_approve on public.coaches;
create trigger welcome_inbox_on_approve after update of approved on public.coaches
  for each row execute function public.welcome_inbox_on_approve();
