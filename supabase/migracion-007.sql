-- =====================================================================
--  El Gran Pesebre de Tenjo 2026 · Migración 007
--  Cortesías: a quién se le envió (nombre, celular, correo) y cuándo.
-- =====================================================================
alter table cortesia_bonos add column if not exists email       text;
alter table cortesia_bonos add column if not exists enviada_a   text;
alter table cortesia_bonos add column if not exists enviada_at  timestamptz;
