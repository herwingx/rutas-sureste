-- ==============================================================================
-- RUTAS SURESTE — Esquema de Base de Datos para Supabase (PostgreSQL + PostGIS)
-- ==============================================================================
-- Este script crea el schema aislado `rutas_sureste`, tablas (`tiendas`,
-- `ingenieros`, `rutas_historial`), índices geoespaciales GIST y políticas RLS.
-- ==============================================================================

-- 1. Habilitar extensión geoespacial PostGIS
create extension if not exists postgis with schema extensions;

-- 2. Crear schema dedicado para Rutas Sureste
create schema if not exists rutas_sureste;
grant usage on schema rutas_sureste to anon, authenticated, service_role;

-- 3. Tabla maestra de Tiendas
create table if not exists rutas_sureste.tiendas (
    id bigint generated always as identity primary key,
    eco text not null default '0',
    ceco text not null default '0',
    nombre text not null unique,
    coords text not null,
    coords_anteriores text,
    lat double precision,
    lng double precision,
    estado text not null default 'Chiapas',
    region text not null default 'SURESTE',
    empresa text not null default 'SURESTE',
    zona text not null default '',
    ingeniero text not null default '',
    verificada boolean not null default false,
    fecha_verificacion date,
    geom extensions.geography(Point, 4326) generated always as (
        case 
            when lat is not null and lng is not null 
            then extensions.st_setsrid(extensions.st_makepoint(lng, lat), 4326)::extensions.geography 
            else null 
        end
    ) stored,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create index if not exists idx_tiendas_eco on rutas_sureste.tiendas (eco);
create index if not exists idx_tiendas_ceco on rutas_sureste.tiendas (ceco);
create index if not exists idx_tiendas_ingeniero on rutas_sureste.tiendas (ingeniero);
create index if not exists idx_tiendas_estado on rutas_sureste.tiendas (estado);
create index if not exists idx_tiendas_zona on rutas_sureste.tiendas (zona);
create index if not exists idx_tiendas_verificada on rutas_sureste.tiendas (verificada);
create index if not exists idx_tiendas_geom on rutas_sureste.tiendas using gist (geom);

-- 4. Tabla de Perfiles de Ingenieros (datos para Bitácora Oficial Tiendas Neto)
create table if not exists rutas_sureste.ingenieros (
    id bigint generated always as identity primary key,
    nombre text not null unique,
    puesto text not null default 'INGENIERO DE SOPORTE TECNICO',
    no_empleado text not null default '',
    tarjeta_gasolina text not null default '',
    automovil text not null default '',
    placas text not null default '',
    serie text not null default '',
    ceco text not null default '',
    region text not null default 'TUXTLA',
    rendimiento numeric(6,2) not null default 12.5,
    costo_litro numeric(6,2) not null default 23.99,
    base_nombre text not null default 'RESGUARDO TUXTLA',
    domicilio_direccion text not null default '',
    domicilio_link text not null default '',
    km_inicial_ultimo integer not null default 0,
    updated_at timestamptz not null default now()
);

-- 5. Tabla de Historial de Rutas Diarias
create table if not exists rutas_sureste.rutas_historial (
    id bigint generated always as identity primary key,
    uuid text unique,
    fecha date not null default current_date,
    nombre text,
    paradas jsonb not null default '[]'::jsonb,
    tramos jsonb not null default '[]'::jsonb,
    base_inicio boolean not null default true,
    base_fin boolean not null default true,
    total_km numeric(10, 2) not null default 0,
    costo numeric(10, 2) not null default 0,
    litros numeric(10, 2) not null default 0,
    duracion_segundos integer not null default 0,
    ingeniero text,
    created_at timestamptz not null default now()
);

create index if not exists idx_rutas_historial_fecha on rutas_sureste.rutas_historial (fecha desc);
create index if not exists idx_rutas_historial_ingeniero on rutas_sureste.rutas_historial (ingeniero);

-- 6. Trigger para actualizar `updated_at`
create or replace function rutas_sureste.update_updated_at_column()
returns trigger as $$
begin
    new.updated_at = now();
    return new;
end;
$$ language plpgsql;

create or replace trigger trg_tiendas_updated_at
    before update on rutas_sureste.tiendas
    for each row
    execute function rutas_sureste.update_updated_at_column();

-- 7. Seguridad a Nivel de Filas (RLS) y Permisos
alter table rutas_sureste.tiendas enable row level security;
alter table rutas_sureste.ingenieros enable row level security;
alter table rutas_sureste.rutas_historial enable row level security;

grant all on all tables in schema rutas_sureste to anon, authenticated, service_role;
grant all on all sequences in schema rutas_sureste to anon, authenticated, service_role;

-- ============================================================================
-- MÓDULO AGENDA SEMANAL (Maestro-Detalle Normalizado)
-- ============================================================================
create table if not exists rutas_sureste.agendas_semanales (
  id text primary key,
  ingeniero text not null,
  region_soporte text not null default 'TUXTLA',
  anio integer not null,
  semana integer not null,
  fuente text not null default 'combinado',
  incluir_domingo boolean not null default false,
  incluir_admin_sabado boolean not null default true,
  dias jsonb not null default '[]'::jsonb,
  total_visitas integer not null default 0,
  total_km numeric(10,2) not null default 0,
  total_completas integer not null default 0,
  total_incompletas integer not null default 0,
  total_no_realizadas integer not null default 0,
  total_pendientes integer not null default 0,
  updated_at timestamptz not null default now(),
  constraint agendas_semanales_ingeniero_anio_semana_key unique (ingeniero, anio, semana)
);

create index if not exists idx_agendas_semanales_lookup
  on rutas_sureste.agendas_semanales (anio desc, semana desc, ingeniero);

create table if not exists rutas_sureste.agenda_actividades (
  id text primary key,
  agenda_id text not null references rutas_sureste.agendas_semanales(id) on delete cascade,
  ingeniero text not null,
  anio integer not null,
  semana integer not null,
  fecha date not null,
  dia_semana smallint not null check (dia_semana between 1 and 7),
  seccion text not null check (seccion in ('programada', 'adicional', 'admin_sabado')),
  orden integer not null default 0,
  region_sop text not null default 'TUXTLA',
  region_ope text not null default 'TUXTLA',
  eco text not null default '-',
  tienda text not null,
  km numeric(10,2),
  km_texto text,
  actividad text not null default 'OTRA',
  detalle text not null default '',
  status text not null default 'pendiente' check (status in ('pendiente', 'completo', 'incompleto', 'no_realizado')),
  comentarios text not null default '',
  origen_bitacora boolean not null default false,
  updated_at timestamptz not null default now()
);

create index if not exists idx_agenda_act_semana
  on rutas_sureste.agenda_actividades (anio desc, semana desc, ingeniero, fecha, seccion, orden);

create index if not exists idx_agenda_act_agenda_id
  on rutas_sureste.agenda_actividades (agenda_id);

create index if not exists idx_agenda_act_eco
  on rutas_sureste.agenda_actividades (eco, fecha desc)
  where eco not in ('-', 'N/A', '0');

create index if not exists idx_agenda_act_status
  on rutas_sureste.agenda_actividades (anio desc, semana desc, status);

grant select, insert, update, delete on table rutas_sureste.agendas_semanales to anon, authenticated, service_role;
grant select, insert, update, delete on table rutas_sureste.agenda_actividades to anon, authenticated, service_role;
