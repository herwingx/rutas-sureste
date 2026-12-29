-- Soporte nativo para múltiples actividades por tienda en rutas_sureste.agenda_actividades
-- Mantiene la columna `actividad` (text) sincronizada con `actividades` para retrocompatibilidad.

alter table rutas_sureste.agenda_actividades
  add column if not exists actividades text[] not null default '{}'::text[];

update rutas_sureste.agenda_actividades
set actividades = array[actividad]
where (actividades is null or cardinality(actividades) = 0)
  and actividad is not null
  and btrim(actividad) <> ''
  and btrim(actividad) <> '-';

create index if not exists idx_agenda_actividades_actividades_gin
  on rutas_sureste.agenda_actividades using gin (actividades);
