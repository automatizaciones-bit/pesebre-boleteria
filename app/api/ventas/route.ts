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
  // Cortesías del 50% aplicadas a esta venta (una por persona)
  const bonoIds: number[] = Array.from(new Set([...(Array.isArray(cuerpo.bono_ids) ? cuerpo.bono_ids : []), cuerpo.bono_id]
    .map((x: unknown) => Number(x) || 0).filter((x: number) => x > 0)));
  const v = validar(d);
  if (v) return json(v, v.confirmar ? 409 : 400);

  try {
    const { data: caja, error } = await db().rpc("estado_caja", { p_taquilla: s.nombre });
    if (error) return json({ error: "No se pudo revisar la caja: " + error.message }, 500);
    if (!caja?.abierta) return json({ error: "Primero abre la caja de este puesto (botón «Abrir caja»).", caja_cerrada: true }, 400);
  } catch (e) {
    return json({ error: String((e as Error).message) }, 500);
  }

  const tomados: number[] = [];
  const soltar = async () => { for (const id of tomados) await db().rpc("liberar_bono", { p_id: id }); };
  if (bonoIds.length) {
    const entidades: string[] = [];
    let personas50 = 0;
    for (const id of bonoIds) {
      const { data: bono } = await db().from("cortesia_bonos").select("*").eq("id", id).eq("prueba", s.prueba).maybeSingle();
      if (!bono) { await soltar(); return json({ error: "Una de las cortesías no existe" }, 404); }
      if (bono.porcentaje !== 50) { await soltar(); return json({ error: `La cortesía ${bono.codigo ?? id} es del 100%: se redime aparte.` }, 400); }
      if (bono.cedula && bonoIds.length === 1 && bono.cedula !== d.cedula) { await soltar(); return json({ error: "La cortesía del 50% es de otra cédula." }, 400); }
      const { data: t, error: et } = await db().rpc("tomar_bono", { p_id: id, p_por: s.nombre, p_en: "taquilla", p_prueba: s.prueba });
      if (et) { await soltar(); return json({ error: et.message }, 500); }
      if (!t.ok) { await soltar(); return json({ error: `La cortesía ${bono.codigo ?? id} ${t.motivo === "redimida" ? "YA FUE USADA" : "no está disponible"}.` }, 409); }
      tomados.push(id);
      entidades.push(bono.entidad);
      personas50 += Math.max(1, Number(bono.personas) || 1);
    }
    // Una cortesía del 50% de grupo (N personas) deja N entradas a mitad de precio; si vienen menos, se aplica a los que pagan
    d.descuento50 = Math.min(personas50, d.adultos + d.ninos);
    d.motivo = `Cortesía 50% ×${d.descuento50} · ${Array.from(new Set(entidades)).join(", ")}`;
  }

  // Cortesías del 50% FÍSICAS sin código en el sistema: se cuentan por persona y se anota su número / quién autorizó
  const manual = Math.max(0, Math.min(60, Math.floor(Number(cuerpo.mitad_manual) || 0)));
  if (manual) {
    const ref = String(cuerpo.mitad_ref ?? "").trim().replace(/\s+/g, " ").slice(0, 120);
    if (ref.length < 2) { await soltar(); return json({ error: "Escribe el número de las cortesías físicas del 50% (o quién las autorizó)." }, 400); }
    const ya = Number(d.descuento50) || 0;
    if (ya + manual > d.adultos + d.ninos) { await soltar(); return json({ error: `Hay ${ya + manual} personas con 50% pero solo ${d.adultos + d.ninos} que pagan.` }, 400); }
    d.descuento50 = ya + manual;
    d.motivo = [d.motivo, `Cortesía 50% ×${manual} (física N.° ${ref})`].filter(Boolean).join(" · ");
  }

  const r = await guardarCompra(d);
  if (r.error || !r.compra) {
    await soltar();
    return json({ error: "Error guardando la venta: " + r.error }, 500);
  }
  for (const id of tomados) {
    await db().from("cortesia_bonos").update({ compra_id: r.compra.id, cedula: d.cedula, nombre: d.nombre }).eq("id", id).is("cedula", null);
    await db().from("cortesia_bonos").update({ compra_id: r.compra.id }).eq("id", id);
  }
  const envio = await notificarCompra(r.compra.id, origenPublico(req));
  return json({ compra: r.compra, envio });
}
