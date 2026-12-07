-- PayPlan: Этап 4 — Совместный доступ по ссылке и управление участниками
-- Запустите этот скрипт целиком в Supabase SQL Editor (после supabase_schema.sql).

-- 1. Принятие приглашения по токену
create or replace function public.accept_invite(invite_token text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_clean_token text;
  v_link record;
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  v_clean_token := pg_catalog.btrim(coalesce(invite_token, ''));
  if v_clean_token !~ '^[a-zA-Z0-9_-]{8,128}$' then
    raise exception 'Invite link is invalid or inactive';
  end if;

  select sl.list_id, sl.role
  into v_link
  from public.share_links sl
  where sl.token = v_clean_token
    and sl.is_active = true
  limit 1;

  if not found then
    raise exception 'Invite link is invalid or inactive';
  end if;

  insert into public.list_members (list_id, user_id, role)
  values (v_link.list_id, v_user_id, v_link.role)
  on conflict (list_id, user_id) do nothing;

  return v_link.list_id;
end;
$$;

-- 2. Получение списка участников с email / логином (только для участников этого списка)
create or replace function public.get_list_members_with_email(target_list_id uuid)
returns table (
  user_id uuid,
  email text,
  username text,
  role text,
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not public.is_list_member(target_list_id) then
    raise exception 'Access denied';
  end if;

  return query
  select
    lm.user_id,
    u.email::text,
    coalesce(
      nullif(u.raw_user_meta_data ->> 'display_name', ''),
      nullif(u.raw_user_meta_data ->> 'username', '')
    )::text as username,
    lm.role,
    lm.created_at
  from public.list_members lm
  join auth.users u on u.id = lm.user_id
  where lm.list_id = target_list_id
  order by
    case lm.role
      when 'owner' then 0
      when 'editor' then 1
      else 2
    end,
    lm.created_at asc;
end;
$$;

-- 2b. Предпросмотр приглашения до добавления в список
create or replace function public.get_invite_preview(invite_token text)
returns table (
  list_id uuid,
  list_title text,
  role text,
  inviter_name text,
  already_member boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_clean_token text;
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  v_clean_token := pg_catalog.btrim(coalesce(invite_token, ''));
  if v_clean_token !~ '^[a-zA-Z0-9_-]{8,128}$' then
    raise exception 'Invite link is invalid or inactive';
  end if;

  return query
  select
    sl.list_id,
    l.title::text as list_title,
    sl.role::text,
    coalesce(
      nullif(pg_catalog.btrim(coalesce(u.raw_user_meta_data ->> 'display_name', '')), ''),
      nullif(pg_catalog.btrim(coalesce(u.raw_user_meta_data ->> 'username', '')), ''),
      nullif(pg_catalog.split_part(coalesce(u.email, ''), '@', 1), '')
    )::text as inviter_name,
    exists (
      select 1
      from public.list_members lm
      where lm.list_id = sl.list_id
        and lm.user_id = v_user_id
    ) as already_member
  from public.share_links sl
  join public.lists l on l.id = sl.list_id
  left join auth.users u on u.id = l.owner_id
  where sl.token = v_clean_token
    and sl.is_active = true
  limit 1;
end;
$$;

-- 3. Права на выполнение RPC-функций и Realtime для lists, items и list_members
revoke all on function public.accept_invite(text) from public, anon;
revoke all on function public.get_list_members_with_email(uuid) from public, anon;
revoke all on function public.get_invite_preview(text) from public, anon;
grant execute on function public.accept_invite(text) to authenticated;
grant execute on function public.get_list_members_with_email(uuid) to authenticated;
grant execute on function public.get_invite_preview(text) to authenticated;

alter table public.lists replica identity full;
alter table public.items replica identity full;
alter table public.list_members replica identity full;

do $$
begin
  alter publication supabase_realtime add table public.lists;
exception
  when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.items;
exception
  when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.list_members;
exception
  when duplicate_object then null;
end $$;

notify pgrst, 'reload schema';
