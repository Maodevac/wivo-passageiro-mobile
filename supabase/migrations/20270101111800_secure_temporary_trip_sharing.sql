-- Secure temporary public trip sharing for WIVO Passenger.
-- Applied to Supabase project mvlgphzpkxferwafphsa on 2027-01-01.
create extension if not exists pgcrypto with schema extensions;

create table if not exists public.wivo_trip_shares (
  id uuid primary key default gen_random_uuid(),
  ride_id uuid not null references public.rides(id) on delete cascade,
  created_by uuid not null references auth.users(id) on delete cascade,
  token_hash text not null unique,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz
);
create index if not exists wivo_trip_shares_ride_active_idx
  on public.wivo_trip_shares (ride_id, created_by, expires_at desc)
  where revoked_at is null;
alter table public.wivo_trip_shares enable row level security;
revoke all on table public.wivo_trip_shares from anon, authenticated;

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to anon, authenticated;

create or replace function private.wivo_create_trip_share_core(p_ride_id uuid)
returns jsonb language plpgsql security definer
set search_path = pg_catalog, public, extensions, private
as $$
declare
  v_uid uuid := auth.uid();
  v_token text;
  v_expires timestamptz := now() + interval '2 hours';
  v_status text;
begin
  if v_uid is null then raise exception 'Sessão inválida. Inicia sessão novamente.'; end if;
  select r.status into v_status from public.rides r
  where r.id = p_ride_id and r.passenger_id = v_uid for update;
  if not found then raise exception 'Viagem não encontrada ou sem permissão.'; end if;
  if v_status not in ('accepted','arriving','arrived','in_progress') then
    raise exception 'A partilha só está disponível durante uma viagem activa.';
  end if;
  update public.wivo_trip_shares set revoked_at = now()
  where ride_id = p_ride_id and created_by = v_uid and revoked_at is null;
  v_token := encode(extensions.gen_random_bytes(32), 'hex');
  insert into public.wivo_trip_shares (ride_id, created_by, token_hash, expires_at)
  values (p_ride_id, v_uid, encode(extensions.digest(v_token, 'sha256'), 'hex'), v_expires);
  return jsonb_build_object('token', v_token, 'expires_at', v_expires);
end;
$$;

create or replace function private.wivo_revoke_trip_share_core(p_ride_id uuid)
returns boolean language plpgsql security definer
set search_path = pg_catalog, public, private
as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'Sessão inválida.'; end if;
  update public.wivo_trip_shares set revoked_at = now()
  where ride_id = p_ride_id and created_by = v_uid and revoked_at is null;
  return true;
end;
$$;

create or replace function private.wivo_get_shared_trip_core(p_token text)
returns jsonb language plpgsql security definer
set search_path = pg_catalog, public, extensions, private
as $$
declare
  v_ride public.rides%rowtype;
  v_location record;
begin
  if p_token is null or length(p_token) <> 64 or p_token !~ '^[0-9a-f]{64}$' then
    return jsonb_build_object('valid', false);
  end if;
  select r.* into v_ride
  from public.wivo_trip_shares s join public.rides r on r.id = s.ride_id
  where s.token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex')
    and s.revoked_at is null and s.expires_at > now()
    and r.status in ('accepted','arriving','arrived','in_progress')
  limit 1;
  if not found then return jsonb_build_object('valid', false); end if;
  select dl.latitude, dl.longitude, dl.heading, dl.updated_at into v_location
  from public.driver_locations dl
  where dl.driver_id = v_ride.driver_id and dl.updated_at > now() - interval '90 seconds'
  order by dl.updated_at desc limit 1;
  return jsonb_build_object(
    'valid', true, 'status', v_ride.status,
    'pickup_label', coalesce(v_ride.origin_address, v_ride.pickup_label),
    'pickup_lat', coalesce(v_ride.origin_lat, v_ride.pickup_latitude),
    'pickup_lng', coalesce(v_ride.origin_lng, v_ride.pickup_longitude),
    'destination_label', coalesce(v_ride.dest_address, v_ride.destination_label),
    'destination_lat', coalesce(v_ride.dest_lat, v_ride.destination_latitude),
    'destination_lng', coalesce(v_ride.dest_lng, v_ride.destination_longitude),
    'driver_lat', v_location.latitude, 'driver_lng', v_location.longitude,
    'driver_heading', v_location.heading,
    'driver_location_updated_at', v_location.updated_at, 'updated_at', v_ride.updated_at
  );
end;
$$;

create or replace function public.wivo_create_trip_share(p_ride_id uuid)
returns jsonb language sql security invoker set search_path = pg_catalog, private
as $$ select private.wivo_create_trip_share_core(p_ride_id); $$;
create or replace function public.wivo_revoke_trip_share(p_ride_id uuid)
returns boolean language sql security invoker set search_path = pg_catalog, private
as $$ select private.wivo_revoke_trip_share_core(p_ride_id); $$;
create or replace function public.wivo_get_shared_trip(p_token text)
returns jsonb language sql security invoker set search_path = pg_catalog, private
as $$ select private.wivo_get_shared_trip_core(p_token); $$;

revoke all on function private.wivo_create_trip_share_core(uuid) from public, anon;
revoke all on function private.wivo_revoke_trip_share_core(uuid) from public, anon;
revoke all on function private.wivo_get_shared_trip_core(text) from public, authenticated;
grant execute on function private.wivo_create_trip_share_core(uuid) to authenticated;
grant execute on function private.wivo_revoke_trip_share_core(uuid) to authenticated;
grant execute on function private.wivo_get_shared_trip_core(text) to anon, authenticated;
revoke all on function public.wivo_create_trip_share(uuid) from public, anon;
revoke all on function public.wivo_revoke_trip_share(uuid) from public, anon;
revoke all on function public.wivo_get_shared_trip(text) from public;
grant execute on function public.wivo_create_trip_share(uuid) to authenticated;
grant execute on function public.wivo_revoke_trip_share(uuid) to authenticated;
grant execute on function public.wivo_get_shared_trip(text) to anon, authenticated;
