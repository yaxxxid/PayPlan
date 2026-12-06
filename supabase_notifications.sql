-- PayPlan: Таблицы очереди уведомлений, настроек дайджеста и режима «Я в магазине»
-- Запустите этот скрипт в Supabase SQL Editor.

-- 1. Очередь отложенных/групповых пуш-уведомлений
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

drop policy if exists "notification_queue_select_own" on public.notification_queue;
create policy "notification_queue_select_own"
  on public.notification_queue for select
  using (public.is_list_member(list_id));

grant select, insert on public.notification_queue to authenticated;

-- 2. Настройки вечернего дайджеста и статуса «Я в магазине»
create table if not exists public.notification_settings (
  user_id uuid primary key references auth.users(id) on delete cascade default auth.uid(),
  digest_enabled boolean not null default false,
  digest_days integer[] not null default '{0,1,2,3,4,5,6}',
  digest_time text not null default '19:00',
  timezone text not null default 'UTC',
  list_ids uuid[] not null default '{}',
  in_store_until timestamptz,
  last_digest_date text,
  updated_at timestamptz not null default now()
);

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

-- 3. Опциональное поле режима «Я в магазине» на участнике списка
alter table public.list_members
  add column if not exists in_store_until timestamptz;

notify pgrst, 'reload schema';
