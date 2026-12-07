-- PayPlan: Схема базы данных, RLS и Realtime (Этап 3)
-- Запустите этот скрипт целиком в Supabase SQL Editor.

create extension if not exists pgcrypto;

-- 1. Таблицы (согласно PRD.md)
create table if not exists public.lists (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  color text not null default 'blue',
  icon text not null default 'cart',
  is_pinned boolean not null default false,
  is_archived boolean not null default false,
  owner_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  created_at timestamptz not null default now()
);

create table if not exists public.items (
  id uuid primary key default gen_random_uuid(),
  list_id uuid not null references public.lists(id) on delete cascade,
  title text not null,
  level text not null default 'quick' check (level in ('quick', 'medium', 'large')),
  priority text not null default 'planned' check (priority in ('today', 'planned', 'low')),
  status text check (status is null or status in ('research', 'saving', 'ready')),
  price numeric,
  links jsonb not null default '[]'::jsonb,
  note text,
  category text,
  is_bought boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.list_members (
  list_id uuid not null references public.lists(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('owner', 'editor', 'viewer')),
  created_at timestamptz not null default now(),
  primary key (list_id, user_id)
);

create table if not exists public.share_links (
  id uuid primary key default gen_random_uuid(),
  list_id uuid not null references public.lists(id) on delete cascade,
  token text not null unique,
  role text not null check (role in ('editor', 'viewer')),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

-- Индексы для быстрых выборок и Realtime
create index if not exists idx_items_list_id on public.items(list_id);
create index if not exists idx_list_members_user_id on public.list_members(user_id);
create index if not exists idx_share_links_list_id on public.share_links(list_id);

-- 2. Вспомогательные функции для RLS (без рекурсии и с защищенным search_path)
create or replace function public.is_list_member(target_list_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.list_members lm
    where lm.list_id = target_list_id
      and lm.user_id = auth.uid()
  );
$$;

create or replace function public.get_list_role(target_list_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select lm.role
  from public.list_members lm
  where lm.list_id = target_list_id
    and lm.user_id = auth.uid()
  limit 1;
$$;

-- 3. Триггер: при создании списка автоматически добавляем owner_id в list_members с ролью owner
create or replace function public.handle_new_list()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.list_members (list_id, user_id, role)
  values (new.id, new.owner_id, 'owner')
  on conflict (list_id, user_id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_list_created on public.lists;
create trigger on_list_created
  after insert on public.lists
  for each row
  execute function public.handle_new_list();

-- 4. Row Level Security (RLS)
alter table public.lists enable row level security;
alter table public.items enable row level security;
alter table public.list_members enable row level security;
alter table public.share_links enable row level security;

-- Политики для lists
drop policy if exists "lists_select_member" on public.lists;
create policy "lists_select_member"
  on public.lists for select
  using (public.is_list_member(id) or owner_id = auth.uid());

drop policy if exists "lists_insert_owner" on public.lists;
create policy "lists_insert_owner"
  on public.lists for insert
  with check (auth.uid() is not null and owner_id = auth.uid());

drop policy if exists "lists_update_owner" on public.lists;
create policy "lists_update_owner"
  on public.lists for update
  using (public.get_list_role(id) = 'owner')
  with check (public.get_list_role(id) = 'owner');

drop policy if exists "lists_delete_owner" on public.lists;
create policy "lists_delete_owner"
  on public.lists for delete
  using (public.get_list_role(id) = 'owner');

-- Политики для items
drop policy if exists "items_select_member" on public.items;
create policy "items_select_member"
  on public.items for select
  using (public.is_list_member(list_id));

drop policy if exists "items_insert_editor_or_owner" on public.items;
create policy "items_insert_editor_or_owner"
  on public.items for insert
  with check (public.get_list_role(list_id) in ('owner', 'editor'));

drop policy if exists "items_update_editor_or_owner" on public.items;
create policy "items_update_editor_or_owner"
  on public.items for update
  using (public.get_list_role(list_id) in ('owner', 'editor'))
  with check (public.get_list_role(list_id) in ('owner', 'editor'));

drop policy if exists "items_delete_editor_or_owner" on public.items;
create policy "items_delete_editor_or_owner"
  on public.items for delete
  using (public.get_list_role(list_id) in ('owner', 'editor'));

-- Политики для list_members
drop policy if exists "list_members_select_member" on public.list_members;
create policy "list_members_select_member"
  on public.list_members for select
  using (public.is_list_member(list_id));

drop policy if exists "list_members_insert_owner" on public.list_members;
create policy "list_members_insert_owner"
  on public.list_members for insert
  with check (public.get_list_role(list_id) = 'owner');

drop policy if exists "list_members_update_owner" on public.list_members;
create policy "list_members_update_owner"
  on public.list_members for update
  using (public.get_list_role(list_id) = 'owner')
  with check (public.get_list_role(list_id) = 'owner');

drop policy if exists "list_members_delete_owner" on public.list_members;
create policy "list_members_delete_owner"
  on public.list_members for delete
  using (public.get_list_role(list_id) = 'owner');

drop policy if exists "list_members_delete_self" on public.list_members;
create policy "list_members_delete_self"
  on public.list_members for delete
  using (user_id = auth.uid() and role <> 'owner');

-- Политики для share_links
drop policy if exists "share_links_select_owner" on public.share_links;
create policy "share_links_select_owner"
  on public.share_links for select
  using (public.get_list_role(list_id) = 'owner');

drop policy if exists "share_links_insert_owner" on public.share_links;
create policy "share_links_insert_owner"
  on public.share_links for insert
  with check (public.get_list_role(list_id) = 'owner');

drop policy if exists "share_links_update_owner" on public.share_links;
create policy "share_links_update_owner"
  on public.share_links for update
  using (public.get_list_role(list_id) = 'owner')
  with check (public.get_list_role(list_id) = 'owner');

drop policy if exists "share_links_delete_owner" on public.share_links;
create policy "share_links_delete_owner"
  on public.share_links for delete
  using (public.get_list_role(list_id) = 'owner');

-- 5. Права и Realtime для lists и items
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on public.lists, public.items, public.list_members, public.share_links to authenticated;
revoke all on function public.is_list_member(uuid) from public, anon;
revoke all on function public.get_list_role(uuid) from public, anon;
grant execute on function public.is_list_member(uuid) to authenticated;
grant execute on function public.get_list_role(uuid) to authenticated;

-- (REPLICA IDENTITY FULL позволяет получать старые значения полей при DELETE/UPDATE)
alter table public.lists replica identity full;
alter table public.items replica identity full;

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
