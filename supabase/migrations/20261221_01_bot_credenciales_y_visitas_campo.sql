-- ============================================================================
-- Migración: bot_credenciales (tokens privados) + visitas_campo (puente Bot -> Web)
-- Aplicada en Supabase proyecto dldttdqpcpdtribtgzsa (no rompe el bot actual)
-- ============================================================================

-- 1. Tabla privada para tokens sensibles del bot (solo accesible con service_role)
create table if not exists rutas_sureste.bot_credenciales (
  ingeniero_id bigint primary key references rutas_sureste.ingenieros(id) on delete cascade,
  slack_token text not null default '',
  updated_at timestamptz not null default now()
);

alter table rutas_sureste.bot_credenciales enable row level security;
alter table rutas_sureste.bot_credenciales force row level security;

revoke all on rutas_sureste.bot_credenciales from public, anon, authenticated;
grant all on rutas_sureste.bot_credenciales to service_role;

-- Copiar tokens existentes desde ingenieros hacia bot_credenciales
insert into rutas_sureste.bot_credenciales (ingeniero_id, slack_token, updated_at)
select id, trim(slack_token), now()
from rutas_sureste.ingenieros
where slack_token is not null and trim(slack_token) <> ''
on conflict (ingeniero_id) do update
  set slack_token = excluded.slack_token,
      updated_at = excluded.updated_at;

-- 2. Tabla puente de visitas de campo reportadas desde el Bot Telegram/Slack
create table if not exists rutas_sureste.visitas_campo (
  id bigint generated always as identity primary key,
  fecha date not null default (now() at time zone 'America/Mexico_City')::date,
  ingeniero_id bigint references rutas_sureste.ingenieros(id) on delete set null,
  ingeniero text not null,
  tienda_id bigint references rutas_sureste.tiendas(id) on delete set null,
  tienda_nombre text not null,
  eco text not null default '',
  tipo_visita text not null default 'llegada',
  lat double precision,
  lng double precision,
  slack_permalink text not null default '',
  slack_channel text not null default '',
  slack_ts text not null default '',
  notas text not null default '',
  origen text not null default 'telegram_bot',
  created_at timestamptz not null default now()
);

create index if not exists idx_visitas_campo_fecha_ing
  on rutas_sureste.visitas_campo (fecha desc, ingeniero);
create index if not exists idx_visitas_campo_ing_id_fecha
  on rutas_sureste.visitas_campo (ingeniero_id, fecha desc);
create index if not exists idx_visitas_campo_tienda_id
  on rutas_sureste.visitas_campo (tienda_id);

alter table rutas_sureste.visitas_campo enable row level security;

revoke all on rutas_sureste.visitas_campo from public, anon;
grant select, insert, update on rutas_sureste.visitas_campo to authenticated;
grant usage, select on sequence rutas_sureste.visitas_campo_id_seq to authenticated;
grant all on rutas_sureste.visitas_campo to service_role;
grant all on sequence rutas_sureste.visitas_campo_id_seq to service_role;

drop policy if exists "Lectura visitas_campo autenticados" on rutas_sureste.visitas_campo;
create policy "Lectura visitas_campo autenticados"
  on rutas_sureste.visitas_campo
  for select
  to authenticated
  using ((select auth.uid()) is not null);

drop policy if exists "Escritura visitas_campo autenticados" on rutas_sureste.visitas_campo;
create policy "Escritura visitas_campo autenticados"
  on rutas_sureste.visitas_campo
  for insert
  to authenticated
  with check ((select auth.uid()) is not null);

drop policy if exists "Actualizacion visitas_campo autenticados" on rutas_sureste.visitas_campo;
create policy "Actualizacion visitas_campo autenticados"
  on rutas_sureste.visitas_campo
  for update
  to authenticated
  using ((select auth.uid()) is not null)
  with check ((select auth.uid()) is not null);
