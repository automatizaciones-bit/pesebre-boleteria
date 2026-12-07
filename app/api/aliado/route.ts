import { db, json } from "@/lib/db";
import { verificarAliado } from "@/lib/aliado";

// El aliado marca a quién le envió una cortesía de SU lote (público, con la firma del enlace).
export async function POST(req: Request) {
  const b = await req.json().catch(() => ({}));
  const lote = String(b.lote ?? ""), firma = String(b.firma ?? "");
  if (!(await verificarAliado(lote, firma))) return json({ error: "Enlace no válido" }, 403);
  const nombre = String(b.nombre ?? "").trim().replace(/\s+/g, " ").slice(0, 60);
  const celular = String(b.celular ?? "").replace(/\D/g, "").slice(0, 10);
  if (nombre.length < 2 || !/^3\d{9}$/.test(celular)) return json({ error: "Datos inválidos" }, 400);
  const { data: bono } = await db().from("cortesia_bonos").select("id, lote, estado").eq("id", Number(b.id) || 0).maybeSingle();
  if (!bono || bono.lote !== lote) return json({ error: "Esa cortesía no es de este lote" }, 404);
  if (bono.estado !== "pendiente") return json({ error: "Esa cortesía ya no está disponible" }, 409);
  const { error } = await db().from("cortesia_bonos")
    .update({ enviada_a: `${nombre} · ${celular}`, enviada_at: new Date().toISOString(), celular }).eq("id", bono.id);
  if (error) return json({ error: error.message }, 500);
  return json({ ok: true });
}
