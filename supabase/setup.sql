-- 航迹：建表和权限。在 Supabase 后台的 SQL Editor 里整段粘贴，点 Run。重复运行不会丢数据。

create table if not exists public.flights (
  user_id     uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  id          text        not null check (id ~ '^[a-z0-9-]{6,40}$'),
  no          text        not null default '' check (char_length(no) <= 12),
  flown_on    date,
  origin      text        not null check (origin ~ '^[A-Z0-9]{3}$'),
  destination text        not null check (destination ~ '^[A-Z0-9]{3}$'),
  minutes     integer     not null check (minutes between 1 and 6000),
  mode        text        not null default 'plane' check (mode in ('plane', 'train')),
  created_at  timestamptz not null default now(),
  primary key (user_id, id),
  check (origin <> destination)
);

create table if not exists public.profiles (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  nick    text not null default '旅行者' check (char_length(nick) between 1 and 12),
  skin    text not null default 'ember' check (char_length(skin) <= 20),
  avatar  text not null default '' check (char_length(avatar) <= 500000)
);

-- 各看各的：每个账号只能读写自己的行，没登录的人什么都读不到
alter table public.flights  enable row level security;
alter table public.profiles enable row level security;

revoke all on public.flights, public.profiles from anon, authenticated;
grant select, insert, update, delete on public.flights, public.profiles to authenticated;

drop policy if exists "own flights" on public.flights;
create policy "own flights" on public.flights for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

drop policy if exists "own profile" on public.profiles;
create policy "own profile" on public.profiles for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
