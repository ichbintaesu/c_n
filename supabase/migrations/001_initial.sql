create table public.admins (
  user_id uuid primary key references auth.users(id) on delete cascade
);

create function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.admins where user_id = auth.uid());
$$;

revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to authenticated;

create table public.articles (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug) <= 120),
  title text not null check (length(title) between 1 and 160),
  description text not null check (length(description) between 1 and 320),
  category text not null check (category in ('ai', 'development', 'opensource', 'design', 'product', 'culture')),
  tags text[] not null default '{}',
  content_markdown text not null check (length(content_markdown) between 1 and 60000),
  status text not null default 'draft' check (status in ('draft', 'published', 'archived')),
  published_at timestamptz,
  updated_at timestamptz not null default now(),
  reading_minutes integer not null default 3 check (reading_minutes between 1 and 60),
  sort_order integer not null default 0,
  check (status <> 'published' or published_at is not null),
  check (cardinality(tags) <= 10)
);

create index articles_published_date on public.articles (published_at desc) where status = 'published';

create function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = clock_timestamp();
  return new;
end;
$$;

create trigger articles_updated_at before update on public.articles
for each row execute function public.touch_updated_at();

create table public.ingestion_runs (
  id uuid primary key default gen_random_uuid(),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  status text not null check (status in ('running', 'completed', 'partial', 'failed')),
  collected integer not null default 0,
  generated integer not null default 0,
  failed integer not null default 0,
  checkpoint_at timestamptz
);

create table public.ingestion_sources (
  external_id text primary key,
  origin_url text not null unique,
  title text not null,
  published_at timestamptz not null,
  status text not null default 'pending' check (status in ('pending', 'completed', 'failed', 'skipped')),
  attempts integer not null default 0,
  last_error text,
  article_id uuid unique references public.articles(id)
);

create index ingestion_sources_queue on public.ingestion_sources (published_at) where status in ('pending', 'failed');

alter table public.admins enable row level security;
alter table public.articles enable row level security;
alter table public.ingestion_runs enable row level security;
alter table public.ingestion_sources enable row level security;

create policy admins_own_read on public.admins for select to authenticated using (user_id = auth.uid());
create policy published_articles_read on public.articles for select to anon, authenticated using (status = 'published');
create policy admin_articles_read on public.articles for select to authenticated using (public.is_admin());
create policy admin_articles_insert on public.articles for insert to authenticated with check (public.is_admin());
create policy admin_articles_update on public.articles for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy admin_runs_read on public.ingestion_runs for select to authenticated using (public.is_admin());
create policy admin_sources_read on public.ingestion_sources for select to authenticated using (public.is_admin());

revoke all on public.admins from anon, authenticated;
revoke all on public.articles from anon, authenticated;
revoke all on public.ingestion_runs from anon, authenticated;
revoke all on public.ingestion_sources from anon, authenticated;
grant select on public.articles to anon;
grant select, insert, update on public.articles to authenticated;
grant select on public.admins, public.ingestion_runs, public.ingestion_sources to authenticated;
