import { db } from "./db";

export type Descuentos = { ventas: number; cortesias50: number; desc_cortesia: number; ventas_grupo: number; desc_grupo: number };

/** Suma de descuentos (cortesías 50% y grupos) de las ventas pagadas en un rango, opcionalmente de un vendedor. */
export async function descuentos(o: { desde: string; hasta?: string; taquilla?: string; prueba: boolean }): Promise<Descuentos> {
  let q = db().from("compras").select("cortesias50, desc_cortesia, desc_grupo")
    .eq("anulada", false).eq("estado_pago", "pagado").neq("canal", "cortesia").eq("prueba", o.prueba)
    .gte("created_at", o.desde).or("cortesias50.gt.0,desc_grupo.gt.0");
  if (o.hasta) q = q.lt("created_at", o.hasta);
  if (o.taquilla) q = q.eq("taquilla", o.taquilla);
  const { data } = await q.limit(5000);
  const r: Descuentos = { ventas: 0, cortesias50: 0, desc_cortesia: 0, ventas_grupo: 0, desc_grupo: 0 };
  for (const c of data ?? []) {
    if (c.cortesias50 > 0) { r.ventas++; r.cortesias50 += c.cortesias50; r.desc_cortesia += c.desc_cortesia; }
    if (c.desc_grupo > 0) { r.ventas_grupo++; r.desc_grupo += c.desc_grupo; }
  }
  return r;
}

/** Inicio y fin de un día en Bogotá, en ISO. */
export function diaBogota(f: string) {
  const ini = new Date(f + "T00:00:00-05:00");
  return { desde: ini.toISOString(), hasta: new Date(ini.getTime() + 86400000).toISOString() };
}
