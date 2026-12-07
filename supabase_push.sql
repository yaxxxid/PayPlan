-- PayPlan: Таблица подписок Web Push уведомлений
-- Запустите этот скрипт в Supabase SQL Editor.

create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_push_subscriptions_user_id
  on public.push_subscriptions(user_id);

alter table public.push_subscriptions enable row level security;

drop policy if exists "push_subscriptions_select_own" on public.push_subscriptions;
create policy "push_subscriptions_select_own"
  on public.push_subscriptions for select
  using (user_id = auth.uid());

drop policy if exists "push_subscriptions_insert_own" on public.push_subscriptions;
create policy "push_subscriptions_insert_own"
  on public.push_subscriptions for insert
  with check (auth.uid() is not null and user_id = auth.uid());

drop policy if exists "push_subscriptions_update_own" on public.push_subscriptions;
create policy "push_subscriptions_update_own"
  on public.push_subscriptions for update
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists "push_subscriptions_delete_own" on public.push_subscriptions;
create policy "push_subscriptions_delete_own"
  on public.push_subscriptions for delete
  using (user_id = auth.uid());

grant select, insert, update, delete on public.push_subscriptions to authenticated;

create or replace function public.save_push_subscription(
  p_endpoint text,
  p_p256dh text,
  p_auth text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  if pg_catalog.btrim(coalesce(p_endpoint, '')) = ''
     or pg_catalog.btrim(coalesce(p_p256dh, '')) = ''
     or pg_catalog.btrim(coalesce(p_auth, '')) = '' then
    raise exception 'Invalid push subscription payload';
  end if;

  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth)
  values (
    v_user_id,
    pg_catalog.btrim(p_endpoint),
    pg_catalog.btrim(p_p256dh),
    pg_catalog.btrim(p_auth)
  )
  on conflict (endpoint) do update
  set user_id = v_user_id,
      p256dh = excluded.p256dh,
      auth = excluded.auth;
end;
$$;

revoke all on function public.save_push_subscription(text, text, text) from public, anon;
grant execute on function public.save_push_subscription(text, text, text) to authenticated;

notify pgrst, 'reload schema';
