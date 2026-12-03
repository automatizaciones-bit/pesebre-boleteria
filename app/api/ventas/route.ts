import { db, json, sesionActual } from "@/lib/db";
import { limpiar, validar, guardarCompra } from "@/lib/ventas";
import { notificarCompra, origenPublico } from "@/lib/notificar";

// Venta en taquilla. Exige caja abierta para el puesto (arqueo).
export async function POST(req: Request) {
  const s = await sesionActual();
  if (!s) return json({ error: "Sesión vencida" }, 401);
  if (s.rol === "portero") return json({ error: "Tu usuario sólo tiene acceso a la portería." }, 403);
  const cuerpo = await req.json().catch(() => ({}));
  const d = limpiar(cuerpo, "taquilla", s.nombre);
  d.prueba = s.prueba;
  const bonoId = Number(cuerpo.bono_id) || 0;      // cortesía del 50% aplicada a esta venta
  const v = validar(d);
  if (v) return json(v, v.confirmar ? 409 : 400);

  try {
    const { data: caja, error } = await db().rpc("estado_caja", { p_taquilla: s.nombre });
    if (error) return json({ error: "No se pudo revisar la caja: " + error.message }, 500);
    if (!caja?.abierta) return json({ error: "Primero abre la caja de este puesto (botón «Abrir caja»).", caja_cerrada: true }, 400);
  } catch (e) {
    return json({ error: String((e as Error).message) }, 500);
  }

  if (bonoId) {
    const { data: bono } = await db().from("cortesia_bonos").select("*").eq("id", bonoId).eq("prueba", s.prueba).maybeSingle();
    if (!bono) return json({ error: "La cortesía no existe" }, 404);
    if (bono.porcentaje !== 50) return json({ error: "Esa cortesía es del 100%: usa «Redimir cortesía»." }, 400);
    if (bono.cedula && bono.cedula !== d.cedula) return json({ error: "La cortesía del 50% es de otra cédula." }, 400);
    if (d.adultos + d.ninos < 1) return json({ error: "La cortesía del 50% necesita al menos un adulto o un niño en la compra." }, 400);
    const { data: t, error: et } = await db().rpc("tomar_bono", { p_id: bonoId, p_por: s.nombre, p_en: "taquilla", p_prueba: s.prueba });
    if (et) return json({ error: et.message }, 500);
    if (!t.ok) return json({ error: t.motivo === "redimida" ? "Esa cortesía del 50% YA FUE USADA." : "La cortesía no está disponible." }, 409);
    d.descuento50 = true;
    d.motivo = `Cortesía 50% · ${bono.entidad}`;
  }

  const r = await guardarCompra(d);
  if (r.error || !r.compra) {
    if (bonoId) await db().rpc("liberar_bono", { p_id: bonoId });
    return json({ error: "Error guardando la venta: " + r.error }, 500);
  }
  if (bonoId) await db().from("cortesia_bonos").update({ compra_id: r.compra.id, cedula: d.cedula, nombre: d.nombre }).eq("id", bonoId).is("cedula", null);
  if (bonoId) await db().from("cortesia_bonos").update({ compra_id: r.compra.id }).eq("id", bonoId);
  const envio = await notificarCompra(r.compra.id, origenPublico(req));
  return json({ compra: r.compra, envio });
}
