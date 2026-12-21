-- ============================================================================
-- HARDENING FASE 2 — Ejecutar DESPUÉS de confirmar en el servidor del bot:
--   1. El bot usa SUPABASE_SERVICE_ROLE_KEY en su .env
--   2. El bot lee slack_token desde rutas_sureste.bot_credenciales
--      (ya poblada por 20261221_01_bot_credenciales_y_visitas_campo.sql)
-- ============================================================================

-- 1. Bloquear listado público de checklists a anon (solo usuarios logueados + bot)
revoke execute on function public.neto_list_checklists(integer) from anon;
grant execute on function public.neto_list_checklists(integer) to authenticated, service_role;

-- 2. Retirar privilegios amplios a anon en rutas_sureste
revoke all on all tables in schema rutas_sureste from anon;
revoke all on all sequences in schema rutas_sureste from anon;
grant select on rutas_sureste.configuracion to anon; -- necesario para verificar permitir_registros en AuthScreen

-- 3. Reemplazar políticas {public} por políticas estrictas `to authenticated`
drop policy if exists "Acceso completo ingenieros" on rutas_sureste.ingenieros;
create policy "Acceso ingenieros autenticados"
  on rutas_sureste.ingenieros
  for all
  to authenticated
  using ((select auth.uid()) is not null)
  with check ((select auth.uid()) is not null);

drop policy if exists "Escritura de tiendas autorizada" on rutas_sureste.tiendas;
drop policy if exists "Lectura abierta de tiendas" on rutas_sureste.tiendas;
create policy "Acceso tiendas autenticados"
  on rutas_sureste.tiendas
  for all
  to authenticated
  using ((select auth.uid()) is not null)
  with check ((select auth.uid()) is not null);

drop policy if exists "Escritura de historial autorizada" on rutas_sureste.rutas_historial;
drop policy if exists "Lectura abierta de historial" on rutas_sureste.rutas_historial;
create policy "Acceso historial autenticados"
  on rutas_sureste.rutas_historial
  for all
  to authenticated
  using ((select auth.uid()) is not null)
  with check ((select auth.uid()) is not null);

drop policy if exists "Acceso abierto bitacoras_semanales" on rutas_sureste.bitacoras_semanales;
create policy "Acceso bitacoras autenticados"
  on rutas_sureste.bitacoras_semanales
  for all
  to authenticated
  using ((select auth.uid()) is not null)
  with check ((select auth.uid()) is not null);

drop policy if exists "Lectura y escritura abierta cache_distancias" on rutas_sureste.cache_distancias;
create policy "Acceso cache_distancias autenticados"
  on rutas_sureste.cache_distancias
  for all
  to authenticated
  using ((select auth.uid()) is not null)
  with check ((select auth.uid()) is not null);

drop policy if exists "Escritura configuracion" on rutas_sureste.configuracion;
drop policy if exists "Lectura configuracion" on rutas_sureste.configuracion;
create policy "Lectura configuracion publica"
  on rutas_sureste.configuracion
  for select
  to anon, authenticated
  using (true);
create policy "Escritura configuracion autenticados"
  on rutas_sureste.configuracion
  for all
  to authenticated
  using ((select auth.uid()) is not null)
  with check ((select auth.uid()) is not null);

-- 4. Vaciar columna legacy slack_token en ingenieros (ya respaldada en bot_credenciales)
update rutas_sureste.ingenieros set slack_token = null where slack_token is not null;
