import { db, json } from "@/lib/db";
import { verificarAliado } from "@/lib/aliado";
import { tokenCortesia } from "@/lib/firma";
import { notificarCortesia, origenPublico } from "@/lib/notificar";

// El aliado envía una cortesía de SU lote (público, con la firma del enlace).
//  modo "api"   → la envía el WhatsApp oficial del Pesebre (plantilla de cortesía)
//  modo "marcar" → solo registra a quién se la mandó desde su propio WhatsApp
export async function POST(req: Request) {
  const b = await req.json().catch(() => ({}));
  const lote = String(b.lote ?? ""), firma = String(b.firma ?? "");
  if (!(await verificarAliado(lote, firma))) return json({ error: "Enlace no válido" }, 403);
  const nombre = String(b.nombre ?? "").trim().replace(/\s+/g, " ").slice(0, 60);
  const celular = String(b.celular ?? "").replace(/\D/g, "").replace(/^57(?=3\d{9}$)/, "").slice(0, 10);
  if (nombre.length < 2) return json({ error: "Escribe el nombre de la persona." }, 400);
  if (!/^3\d{9}$/.test(celular)) return json({ error: "Celular inválido: 10 dígitos, empieza por 3." }, 400);
  const { data: bono } = await db().from("cortesia_bonos").select("*").eq("id", Number(b.id) || 0).maybeSingle();
  if (!bono || bono.lote !== lote || !bono.codigo) return json({ error: "Esa cortesía no es de este lote" }, 404);
  if (bono.estado !== "pendiente") return json({ error: "Esa cortesía ya fue usada o anulada." }, 409);

  let whatsapp = "marcada";
  if (b.modo === "api") {
    // Evita envíos repetidos seguidos de la misma cortesía
    if (bono.enviada_at && Date.now() - new Date(bono.enviada_at).getTime() < 60_000)
      return json({ error: "Esta cortesía se acaba de enviar. Espera un minuto para reenviarla." }, 429);
    const env = await notificarCortesia(bono, await tokenCortesia(bono.codigo), origenPublico(req), { nombre, celular });
    whatsapp = env.whatsapp;
    if (whatsapp !== "enviado") return json({ error: `No se pudo enviar por WhatsApp (${whatsapp}). Usa «mandarla desde mi WhatsApp».` }, 502);
  }
  const { error } = await db().from("cortesia_bonos")
    .update({ enviada_a: `${nombre} · ${celular}`, enviada_at: new Date().toISOString(), celular }).eq("id", bono.id);
  if (error) return json({ error: error.message }, 500);
  return json({ ok: true, whatsapp });
}
