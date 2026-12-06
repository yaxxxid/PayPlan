-- PayPlan: Таблицы и функции для умных уведомлений (Этап 6)
-- Запустите этот скрипт в Supabase SQL Editor.

-- 1. Очередь отложенных/групповых пуш-уведомлений (группировка 3 минуты)
create table if not exists public.notification_queue (
  id uuid primary key default gen_random_uuid(),
  list_id uuid not null references public.lists(id) on delete cascade,
  author_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  item_title text not null,
  send_after timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create index if not exists idx_notification_queue_send_after
  on public.notification_queue(send_after);
create index if not exists idx_notification_queue_list_id
  on public.notification_queue(list_id);

alter table public.notification_queue enable row level security;

drop policy if exists "notification_queue_insert_member" on public.notification_queue;
create policy "notification_queue_insert_member"
  on public.notification_queue for insert
  with check (
    auth.uid() is not null
    and author_id = auth.uid()
    and public.get_list_role(list_id) in ('owner', 'editor')
  );

drop policy if exists "notification_queue_update_member" on public.notification_queue;

drop policy if exists "notification_queue_select_own" on public.notification_queue;
create policy "notification_queue_select_own"
  on public.notification_queue for select
  using (public.is_list_member(list_id));

revoke update on public.notification_queue from authenticated;
grant select, insert on public.notification_queue to authenticated;

create or replace function public.enqueue_item_notification(
  target_list_id uuid,
  p_item_title text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_title text;
  v_send_after timestamptz;
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  if public.get_list_role(target_list_id) not in ('owner', 'editor') then
    raise exception 'Access denied';
  end if;

  v_title := pg_catalog.left(pg_catalog.btrim(coalesce(p_item_title, '')), 500);
  if v_title = '' then
    return;
  end if;

  v_send_after := pg_catalog.now() + interval '3 minutes';

  update public.notification_queue
  set send_after = v_send_after
  where list_id = target_list_id;

  insert into public.notification_queue (list_id, author_id, item_title, send_after)
  values (target_list_id, v_user_id, v_title, v_send_after);
end;
$$;

revoke all on function public.enqueue_item_notification(uuid, text) from public, anon;
grant execute on function public.enqueue_item_notification(uuid, text) to authenticated;

-- 2. Настройки дайджеста «По пути домой» и статуса «Я в магазине»
create table if not exists public.notification_settings (
  user_id uuid primary key references auth.users(id) on delete cascade default auth.uid(),
  digest_enabled boolean not null default false,
  digest_days integer[] not null default '{0,1,2,3,4,5,6}',
  digest_time text not null default '18:00',
  timezone text not null default 'UTC',
  list_ids uuid[] not null default '{}',
  in_store_until timestamptz,
  last_digest_date text,
  updated_at timestamptz not null default now()
);

alter table public.notification_settings
  add column if not exists digest_enabled boolean not null default false,
  add column if not exists digest_days integer[] not null default '{0,1,2,3,4,5,6}',
  add column if not exists digest_time text not null default '18:00',
  add column if not exists timezone text not null default 'UTC',
  add column if not exists list_ids uuid[] not null default '{}',
  add column if not exists in_store_until timestamptz,
  add column if not exists last_digest_date text,
  add column if not exists updated_at timestamptz not null default now();

alter table public.notification_settings enable row level security;

drop policy if exists "notification_settings_select_own" on public.notification_settings;
create policy "notification_settings_select_own"
  on public.notification_settings for select
  using (user_id = auth.uid());

drop policy if exists "notification_settings_insert_own" on public.notification_settings;
create policy "notification_settings_insert_own"
  on public.notification_settings for insert
  with check (auth.uid() is not null and user_id = auth.uid());

drop policy if exists "notification_settings_update_own" on public.notification_settings;
create policy "notification_settings_update_own"
  on public.notification_settings for update
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

grant select, insert, update on public.notification_settings to authenticated;

-- 3. Режим «Я в магазине» на участнике списка + безопасная RPC-функция для owner и editor
alter table public.list_members
  add column if not exists in_store_until timestamptz;

create or replace function public.set_in_store_mode(
  target_list_id uuid,
  is_active boolean
)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_until timestamptz;
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  if public.get_list_role(target_list_id) not in ('owner', 'editor') then
    raise exception 'Access denied';
  end if;

  v_until := case
    when is_active then pg_catalog.now() + interval '1 hour'
    else null
  end;

  update public.list_members
  set in_store_until = v_until
  where list_id = target_list_id
    and user_id = v_user_id;

  return v_until;
end;
$$;

revoke all on function public.set_in_store_mode(uuid, boolean) from public, anon;
grant execute on function public.set_in_store_mode(uuid, boolean) to authenticated;

notify pgrst, 'reload schema';
