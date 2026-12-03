create or replace function public.hook_restrict_unifianza_signups(event jsonb)
returns jsonb
language plpgsql
as $$
declare
  email text;
begin
  email := lower(trim(coalesce(event -> 'user' ->> 'email', '')));

  if email !~ '^[^@[:space:]]+@unifianza\.com\.co$' then
    return jsonb_build_object(
      'error',
      jsonb_build_object(
        'http_code', 403,
        'message', 'Usa un correo corporativo @unifianza.com.co para registrarte.'
      )
    );
  end if;

  return '{}'::jsonb;
end;
$$;

grant usage on schema public to supabase_auth_admin;

grant execute on function public.hook_restrict_unifianza_signups(jsonb)
to supabase_auth_admin;

revoke execute on function public.hook_restrict_unifianza_signups(jsonb)
from authenticated, anon, public;
