-- 0017: sesión privada de Mercadona y operaciones idempotentes.
-- El token se guarda cifrado por la aplicación (AES-256-GCM); la clave vive solo en Vercel.
-- Estas tablas no son accesibles con la clave anónima ni con una sesión de usuario normal.

create table if not exists mercadona_sessions (
  household_id uuid primary key references households on delete cascade,
  encrypted_refresh_token text not null,
  key_version integer not null default 1,
  refresh_lease_until timestamptz,
  updated_at timestamptz not null default now()
);

create table if not exists mercadona_operations (
  id uuid primary key default gen_random_uuid(),
  operation_key text not null unique,
  household_id uuid not null references households on delete cascade,
  user_id uuid not null,
  cart_id text not null,
  week_start date not null,
  fingerprint text not null,
  status text not null default 'pending' check (status in ('pending', 'succeeded', 'failed', 'ambiguous')),
  result jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Una sola operación pendiente por hogar/carrito: no depende del fichero .lock local.
create unique index if not exists mercadona_operations_one_pending
  on mercadona_operations (household_id, cart_id)
  where status = 'pending';

alter table mercadona_sessions enable row level security;
alter table mercadona_operations enable row level security;

revoke all on table mercadona_sessions from anon, authenticated;
revoke all on table mercadona_operations from anon, authenticated;
grant all on table mercadona_sessions to service_role;
grant all on table mercadona_operations to service_role;

-- Lease atómico para que dos peticiones no renueven el refresh token a la vez.
create or replace function public.mercadona_claim_refresh(p_household uuid, p_lease_seconds integer default 30)
returns boolean
language sql
security definer
set search_path = public
as $$
  update mercadona_sessions
     set refresh_lease_until = now() + make_interval(secs => greatest(5, least(p_lease_seconds, 120)))
   where household_id = p_household
     and (refresh_lease_until is null or refresh_lease_until < now())
  returning true;
$$;

create or replace function public.mercadona_release_refresh(p_household uuid)
returns void
language sql
security definer
set search_path = public
as $$
  update mercadona_sessions
     set refresh_lease_until = null
   where household_id = p_household;
$$;

revoke all on function public.mercadona_claim_refresh(uuid, integer) from public, anon, authenticated;
revoke all on function public.mercadona_release_refresh(uuid) from public, anon, authenticated;
grant execute on function public.mercadona_claim_refresh(uuid, integer) to service_role;
grant execute on function public.mercadona_release_refresh(uuid) to service_role;
