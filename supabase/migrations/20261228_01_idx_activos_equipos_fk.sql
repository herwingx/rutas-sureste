-- Índices de apoyo para llaves foráneas en rutas_sureste.activos_equipos
-- Detectados por Supabase Performance Advisors (unindexed_foreign_keys)

create index if not exists idx_activos_equipos_region_id
  on rutas_sureste.activos_equipos (region_id);

create index if not exists idx_activos_equipos_zona_id
  on rutas_sureste.activos_equipos (zona_id);
