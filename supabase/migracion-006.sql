-- =====================================================================
--  El Gran Pesebre de Tenjo 2026 · Migración 006
--  Cortesías como BONO con código único (8 dígitos) y QR, impresas o virtuales.
--  La cédula y el nombre ya no son obligatorios al crearla: se registran
--  (como dato) en el momento de redimirla. Se puede ejecutar varias veces.
-- =====================================================================
alter table cortesia_bonos add column if not exists codigo text;
alter table cortesia_bonos add column if not exists lote   text;
alter table cortesia_bonos alter column cedula drop not null;
alter table cortesia_bonos alter column nombre drop not null;
create unique index if not exists bonos_codigo_idx on cortesia_bonos (codigo) where codigo is not null;
create index if not exists bonos_lote_idx on cortesia_bonos (lote) where lote is not null;
