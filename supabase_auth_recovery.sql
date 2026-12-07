-- Проверка соответствия логина и Email в профиле перед сбросом пароля
create or replace function public.verify_recovery_identity(
  p_login text,
  p_email text
)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_clean_login text;
  v_clean_email text;
  v_matches boolean;
begin
  v_clean_login := lower(pg_catalog.btrim(coalesce(p_login, '')));
  v_clean_email := lower(pg_catalog.btrim(coalesce(p_email, '')));

  if v_clean_login = '' or v_clean_email = '' or v_clean_email like '%@payplan.app' then
    return false;
  end if;

  select exists (
    select 1
    from auth.users u
    where (
      lower(pg_catalog.btrim(coalesce(u.raw_user_meta_data ->> 'username', ''))) = v_clean_login
      or lower(pg_catalog.btrim(coalesce(u.raw_user_meta_data ->> 'display_name', ''))) = v_clean_login
      or lower(coalesce(u.email, '')) = v_clean_login
      or lower(coalesce(u.email, '')) = v_clean_login || '@payplan.app'
    )
    and (
      case
        when lower(coalesce(u.email, '')) not like '%@payplan.app' then lower(coalesce(u.email, ''))
        else lower(pg_catalog.btrim(coalesce(u.raw_user_meta_data ->> 'recovery_email', '')))
      end
    ) = v_clean_email
  ) into v_matches;

  return coalesce(v_matches, false);
end;
$$;

revoke all on function public.verify_recovery_identity(text, text) from public, anon, authenticated;
grant execute on function public.verify_recovery_identity(text, text) to service_role;

notify pgrst, 'reload schema';
