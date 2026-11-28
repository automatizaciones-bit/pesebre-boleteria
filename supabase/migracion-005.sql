-- =====================================================================
--  El Gran Pesebre de Tenjo 2026 · Migración 005
--  Cortesías por cédula, SIN fecha, que se redimen al llegar:
--   · 100%: N personas gratis (se redime en portería o en taquilla)
--   · 50%:  UNA entrada a mitad de precio (sólo en taquilla, dentro de una venta)
--  Cada cortesía se redime UNA sola vez. Se puede ejecutar varias veces.
-- =====================================================================

create table if not exists cortesia_bonos (
  id           bigserial primary key,
  cedula       text not null,
  nombre       text not null,
  celular      text,
  entidad      text not null,                 -- grupo / patrocinador / quién la dio
  porcentaje   int  not null check (porcentaje in (50, 100)),
  personas     int  not null default 1 check (personas between 1 and 30),
  estado       text not null default 'pendiente' check (estado in ('pendiente', 'redimida', 'anulada')),
  compra_id    bigint references compras(id),
  redimida_at  timestamptz,
  redimida_por text,
  redimida_en  text,                          -- 'porteria' | 'taquilla'
  cargado_por  text,
  notas        text,
  prueba       boolean not null default false,
  created_at   timestamptz not null default now()
);
create index if not exists bonos_cedula_idx  on cortesia_bonos (cedula);
create index if not exists bonos_entidad_idx on cortesia_bonos (entidad);
alter table cortesia_bonos enable row level security;

-- Toma la cortesía de forma atómica: si dos personas la intentan redimir al mismo tiempo, sólo una lo logra.
create or replace function tomar_bono(p_id bigint, p_por text, p_en text, p_prueba boolean)
returns jsonb language plpgsql as $$
declare b cortesia_bonos%rowtype;
begin
  update cortesia_bonos
     set estado = 'redimida', redimida_at = now(), redimida_por = p_por, redimida_en = p_en
   where id = p_id and estado = 'pendiente' and prueba = coalesce(p_prueba, false)
  returning * into b;
  if found then return jsonb_build_object('ok', true, 'bono', to_jsonb(b)); end if;

  select * into b from cortesia_bonos where id = p_id;
  if not found or b.prueba <> coalesce(p_prueba, false) then return jsonb_build_object('ok', false, 'motivo', 'no_existe'); end if;
  return jsonb_build_object('ok', false, 'motivo', b.estado, 'bono', to_jsonb(b));
end $$;

-- Si la venta falla después de tomar la cortesía, se devuelve a pendiente.
create or replace function liberar_bono(p_id bigint)
returns void language sql as $$
  update cortesia_bonos set estado = 'pendiente', redimida_at = null, redimida_por = null, redimida_en = null
   where id = p_id and compra_id is null and estado = 'redimida';
$$;

-- Borrar capacitación ahora también limpia las cortesías de práctica
create or replace function borrar_capacitacion()
returns jsonb language plpgsql as $$
declare e int; b int; c int; k int; t int;
begin
  delete from cortesia_bonos where prueba;          get diagnostics t = row_count;
  update cortesia_bonos set compra_id = null where compra_id in (select id from compras where prueba);
  delete from escaneos where prueba;                 get diagnostics e = row_count;
  delete from boletas  where prueba or compra_id in (select id from compras where prueba);
                                                     get diagnostics b = row_count;
  delete from compras  where prueba;                 get diagnostics c = row_count;
  delete from cajas    where prueba;                 get diagnostics k = row_count;
  return jsonb_build_object('ok', true, 'compras', c, 'boletas', b, 'escaneos', e, 'cajas', k, 'cortesias', t);
end $$;

do $$
declare f text;
begin
  foreach f in array array['tomar_bono(bigint, text, text, boolean)', 'liberar_bono(bigint)', 'borrar_capacitacion()']
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
