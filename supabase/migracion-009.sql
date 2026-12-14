-- 009: Cortesías de CONVENIO (reutilizables): un solo QR / código que se usa varias veces
-- (ej. Policía Nacional, Bomberos). Cada uso deja entrar hasta `personas` personas gratis
-- y queda registrado como una compra de cortesía ligada al convenio.
alter table cortesia_bonos add column if not exists reutilizable boolean not null default false;
alter table cortesia_bonos add column if not exists usos int not null default 0;
alter table cortesia_bonos add column if not exists max_usos int;
alter table compras add column if not exists bono_id bigint;
create index if not exists compras_bono_id on compras (bono_id) where bono_id is not null;

-- Toma un uso del convenio de forma atómica. La misma cédula no puede usarlo dos veces.
create or replace function usar_convenio(p_id bigint, p_cedula text)
returns jsonb language plpgsql as $$
declare b cortesia_bonos;
begin
  select * into b from cortesia_bonos where id = p_id for update;
  if not found then return jsonb_build_object('ok', false, 'motivo', 'no_existe'); end if;
  if not b.reutilizable then return jsonb_build_object('ok', false, 'motivo', 'no_convenio'); end if;
  if b.estado = 'anulada' then return jsonb_build_object('ok', false, 'motivo', 'anulada'); end if;
  if b.max_usos is not null and b.usos >= b.max_usos then return jsonb_build_object('ok', false, 'motivo', 'agotado', 'usos', b.usos); end if;
  if exists (select 1 from compras c where c.bono_id = p_id and c.cedula = p_cedula and not c.anulada) then
    return jsonb_build_object('ok', false, 'motivo', 'cedula_repetida');
  end if;
  update cortesia_bonos set usos = usos + 1 where id = p_id;
  return jsonb_build_object('ok', true, 'usos', b.usos + 1);
end $$;

create or replace function liberar_convenio(p_id bigint)
returns void language sql as $$
  update cortesia_bonos set usos = greatest(usos - 1, 0) where id = p_id;
$$;
