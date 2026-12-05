-- =====================================================================
--  El Gran Pesebre de Tenjo 2026 · Migración 008
--  Descuentos por compra, para el informe de ventas del día:
--   cortesias50  = cuántas cortesías del 50% se aplicaron (una por persona)
--   desc_cortesia = pesos descontados por esas cortesías
--   desc_grupo    = pesos descontados por grupo grande
-- =====================================================================
alter table compras add column if not exists cortesias50   int not null default 0;
alter table compras add column if not exists desc_cortesia int not null default 0;
alter table compras add column if not exists desc_grupo    int not null default 0;
