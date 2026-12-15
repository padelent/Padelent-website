-- Padelent update: emails tell people to open the home-screen app instead of a browser link.
-- Paste into Supabase > SQL Editor > New query and press Run. Safe to run more than once.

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

create or replace function public.send_padelent_email(
  p_to text, p_subject text, p_heading text, p_lines text[], p_button text, p_url text)
returns void
language plpgsql security definer set search_path = public as $$
declare v_key text; v_paras text := ''; v_text text := ''; l text;
begin
  if p_to is null or p_to = '' then return; end if;
  select decrypted_secret into v_key from vault.decrypted_secrets where name = 'resend_api_key' limit 1;
  if v_key is null then return; end if;

  foreach l in array coalesce(p_lines, '{}') loop
    v_paras := v_paras || '<p style="margin:0 0 14px;font-size:16px;line-height:1.55;color:#D5DEE6;white-space:pre-line;">' || public.html_esc(l) || '</p>';
    v_text := v_text || l || chr(10) || chr(10);
  end loop;

  perform net.http_post(
    url := 'https://api.resend.com/emails',
    headers := jsonb_build_object('Authorization', 'Bearer ' || v_key, 'Content-Type', 'application/json'),
    body := jsonb_build_object(
      'from', 'Padelent <info@padelent.com>',
      'to', jsonb_build_array(p_to),
      'reply_to', 'info@padelent.com',
      'subject', p_subject,
      'text', p_heading || chr(10) || chr(10) || v_text || p_button || ': ' || p_url,
      'html',
'<!doctype html><html><body style="margin:0;padding:0;background:#0A1420;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#0A1420;"><tr><td align="center" style="padding:28px 12px;">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;font-family:Helvetica,Arial,sans-serif;color:#FFFFFF;">
<tr><td style="padding:0 8px 22px;">
  <img src="cid:padelent-logo" width="34" height="34" alt="" style="vertical-align:middle;border:0;border-radius:8px;"> <span style="font-size:26px;font-weight:800;letter-spacing:-0.5px;color:#FFFFFF;vertical-align:middle;">Padelent</span>
</td></tr>
<tr><td style="background:#1B2530;border-radius:18px;padding:30px 28px;">
  <h1 style="margin:0 0 14px;font-size:26px;line-height:1.2;color:#FFFFFF;">' || public.html_esc(p_heading) || '</h1>
  ' || v_paras || '
  ' || public.padelent_email_cta(p_button, p_url) || '
</td></tr>
<tr><td style="padding:22px 8px 0;font-size:13px;line-height:1.5;color:#A9B8C6;text-align:center;">
  Padel plus talent · Questions? Reply to this email or write to <a href="mailto:info@padelent.com" style="color:#D7F23A;">info@padelent.com</a>
</td></tr>
</table></td></tr></table></body></html>',
      'attachments', jsonb_build_array(jsonb_build_object(
        'path', 'https://padelent.com/app/icon-180.png', 'filename', 'padelent-logo.png', 'content_id', 'padelent-logo'))
    ));
exception when others then
  return;  -- an email problem must never break the app
end $$;

revoke execute on function public.send_padelent_email(text, text, text, text[], text, text) from public, anon, authenticated;
