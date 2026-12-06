-- Esquema de ClimaYa para Supabase: reportes de clima enviados por los usuarios.
-- Ejecútalo una vez en el SQL Editor del proyecto. Se puede volver a ejecutar sin perder datos.

create table if not exists public.reports (
  id uuid primary key default gen_random_uuid(),
  -- El dueño lo asigna el servidor a partir del token; el cliente no puede enviarlo.
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  place_name text not null check (char_length(btrim(place_name)) between 2 and 60),
  region text check (char_length(region) <= 120),
  latitude double precision check (latitude between -90 and 90),
  longitude double precision check (longitude between -180 and 180),
  condition text not null check (
    condition in ('despejado', 'nublado', 'lluvia', 'tormenta', 'granizo', 'nieve', 'niebla', 'viento')
  ),
  temperature_c numeric(3, 1) check (temperature_c between -60 and 60),
  comment text not null check (char_length(btrim(comment)) between 3 and 280),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint reports_coordinates_complete check ((latitude is null) = (longitude is null))
);

create index if not exists reports_created_at_idx on public.reports (created_at desc);
create index if not exists reports_place_name_idx on public.reports (place_name);
create index if not exists reports_user_id_idx on public.reports (user_id);

-- La fecha de modificación la pone siempre el servidor.
create or replace function public.reports_set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

revoke all on function public.reports_set_updated_at() from public, anon, authenticated;

drop trigger if exists reports_set_updated_at on public.reports;
create trigger reports_set_updated_at
  before update on public.reports
  for each row execute function public.reports_set_updated_at();

-- Autorización en el servidor. La clave publicable viaja dentro de la app, así que
-- estos permisos y políticas son los que realmente protegen los datos.
alter table public.reports enable row level security;

revoke all on table public.reports from public, anon, authenticated;

-- Consulta pública. Inserción y edición solo con sesión, y únicamente de estas columnas:
-- user_id, id y las fechas quedan fuera del alcance del cliente.
grant select on table public.reports to anon, authenticated;
grant insert (place_name, region, latitude, longitude, condition, temperature_c, comment)
  on table public.reports to authenticated;
grant update (condition, temperature_c, comment) on table public.reports to authenticated;

drop policy if exists "Cualquiera puede consultar reportes" on public.reports;
create policy "Cualquiera puede consultar reportes"
  on public.reports for select
  to anon, authenticated
  using (true);

drop policy if exists "Usuarios crean sus propios reportes" on public.reports;
create policy "Usuarios crean sus propios reportes"
  on public.reports for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Usuarios editan solo sus reportes" on public.reports;
create policy "Usuarios editan solo sus reportes"
  on public.reports for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
