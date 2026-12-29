-- Permite que un Administrador habilite o revoque temporalmente la edición
-- de una agenda de semana cerrada para un ingeniero específico.

alter table rutas_sureste.agendas_semanales
  add column if not exists edicion_habilitada boolean not null default false;
