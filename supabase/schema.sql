-- DigDeeper base schema (v5.1)

create extension if not exists "pgcrypto";

create table if not exists songs (
  id uuid default gen_random_uuid() primary key,
  title text not null,
  artist text not null,
  isrc text unique,
  spotify_id text,
  preview_url text,
  cover_url text,
  popularity integer,
  created_at timestamptz default now()
);

create table if not exists audio_features (
  song_id uuid references songs(id) primary key,
  bpm float,
  key_tonal text,
  key_scale text,
  energy float,
  valence float,
  analysis_status text default 'pending'
);

create table if not exists credits (
  id uuid default gen_random_uuid() primary key,
  song_id uuid references songs(id),
  artist_name text,
  artist_mbid text,
  role text,
  importance integer default 1
);

create table if not exists tags (
  song_id uuid references songs(id),
  tag_name text,
  count integer,
  primary key (song_id, tag_name)
);

create table if not exists user_stats (
  user_id uuid references auth.users(id) primary key,
  rarity_score float,
  badges text[],
  top_micro_genres text[]
);

create table if not exists analysis_jobs (
  id uuid default gen_random_uuid() primary key,
  status text not null default 'queued',
  payload jsonb,
  total_count integer not null,
  processed_count integer not null default 0,
  error text,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

alter publication supabase_realtime add table analysis_jobs;
