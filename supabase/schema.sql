-- Supabase PostgreSQL Schema for GitHub Profile Explorer
-- NOTE: Supabase is used strictly as a relational database.
-- Authentication is handled independently via custom JWT sessions + scrypt + Google OAuth.

create extension if not exists "pgcrypto";

-- 1. Application Users Table
create table if not exists public.app_users (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  username text not null unique,
  name text,
  avatar_url text,
  password_hash text,
  auth_provider text not null default 'credentials' check (auth_provider in ('credentials', 'google', 'both')),
  google_id text unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_app_users_email on public.app_users (lower(email));
create index if not exists idx_app_users_username on public.app_users (lower(username));

-- 2. Saved Notes Table (Profile notes & Repository notes)
create table if not exists public.notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.app_users(id) on delete cascade,
  target_type text not null check (target_type in ('profile', 'repo')),
  github_username text not null,
  repo_name text,
  title text not null default '',
  content text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint notes_repo_name_check check (
    (target_type = 'profile' and repo_name is null) or
    (target_type = 'repo' and repo_name is not null and length(trim(repo_name)) > 0)
  )
);

create index if not exists idx_notes_user_updated on public.notes (user_id, updated_at desc);
create index if not exists idx_notes_user_target on public.notes (user_id, github_username, repo_name);

-- 3. Persistent AI Repository Chat History
create table if not exists public.repo_chat_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.app_users(id) on delete cascade,
  repo_full_name text not null,
  role text not null check (role in ('user', 'assistant')),
  content text not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_repo_chat_user_repo_created
  on public.repo_chat_messages (user_id, repo_full_name, created_at asc);

-- Updated-at trigger helper
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_app_users_updated_at on public.app_users;
create trigger trg_app_users_updated_at
  before update on public.app_users
  for each row execute function public.set_updated_at();

drop trigger if exists trg_notes_updated_at on public.notes;
create trigger trg_notes_updated_at
  before update on public.notes
  for each row execute function public.set_updated_at();

-- Enable RLS so direct browser/anon access is blocked; Next.js server uses SUPABASE_SERVICE_ROLE_KEY.
alter table public.app_users enable row level security;
alter table public.notes enable row level security;
alter table public.repo_chat_messages enable row level security;
