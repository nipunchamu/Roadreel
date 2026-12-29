-- Optional counter. Stores no location data.
create table if not exists public.videos (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  seconds int not null check (seconds between 1 and 120),
  trips int not null check (trips between 1 and 500)
);
alter table public.videos enable row level security;
create policy "anyone can add a count" on public.videos for insert to anon with check (true);
grant insert on public.videos to anon;
create or replace function public.video_count() returns bigint
language sql security definer set search_path = '' as
$$ select count(*) from public.videos $$;
grant execute on function public.video_count() to anon;
