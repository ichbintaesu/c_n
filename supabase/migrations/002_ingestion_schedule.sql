create table public.ingestion_schedule (
  singleton boolean primary key default true check (singleton),
  lease_token uuid,
  lease_expires_at timestamptz not null default '-infinity',
  last_scheduled_day date
);

alter table public.ingestion_schedule enable row level security;
revoke all on public.ingestion_schedule from public, anon, authenticated;
grant all on public.ingestion_schedule to service_role;

create function public.acquire_ingestion_lease(p_token uuid, p_scheduled boolean)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.ingestion_schedule (singleton) values (true)
  on conflict (singleton) do nothing;

  update public.ingestion_schedule
  set lease_token = p_token,
      lease_expires_at = clock_timestamp() + interval '10 minutes',
      last_scheduled_day = case when p_scheduled then (clock_timestamp() at time zone 'UTC')::date else last_scheduled_day end
  where singleton
    and lease_expires_at <= clock_timestamp()
    and (not p_scheduled or last_scheduled_day is distinct from (clock_timestamp() at time zone 'UTC')::date);

  return found;
end;
$$;

create function public.release_ingestion_lease(p_token uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.ingestion_schedule
  set lease_token = null, lease_expires_at = clock_timestamp()
  where singleton and lease_token = p_token;

  return found;
end;
$$;

revoke all on function public.acquire_ingestion_lease(uuid, boolean) from public, anon, authenticated;
revoke all on function public.release_ingestion_lease(uuid) from public, anon, authenticated;
grant execute on function public.acquire_ingestion_lease(uuid, boolean) to service_role;
grant execute on function public.release_ingestion_lease(uuid) to service_role;
