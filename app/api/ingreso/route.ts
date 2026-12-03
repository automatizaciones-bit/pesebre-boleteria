import { db, json, sesionActual, explicar } from "@/lib/db";
import { hoyBogota } from "@/lib/config";

export const dynamic = "force-dynamic";

// Portería: buscar las entradas de una cédula (si perdió el QR o no tiene batería) y dejar ingresar.
//  GET  ?cedula=123   → compras de esa cédula (del ambiente de quien busca)
//  POST { compra_id } → marca el ingreso del grupo, igual que si escaneara el QR
export async function GET(req: Request) {
  const s = await sesionActual();
  if (!s) return json({ error: "Sesión vencida" }, 401);
  const cedula = (new URL(req.url).searchParams.get("cedula") ?? "").replace(/\D/g, "");
  if (cedula.length < 5) return json({ compras: [] });
  try {
    const { data, error } = await db().from("compras")
      .select("id, nombre, cedula, fecha_visita, adultos, ninos, menores, canal, motivo, anulada, estado_pago, verificacion, metodo_pago, boletas(estado, usada_at, puerta)")
      .eq("cedula", cedula).eq("prueba", s.prueba).order("fecha_visita", { ascending: false }).limit(20);
    if (error) return json({ error: explicar(error) }, 500);
    return json({ compras: data, hoy: hoyBogota() });
  } catch (e) { return json({ error: explicar(e) }, 500); }
}

export async function POST(req: Request) {
  const s = await sesionActual();
  if (!s) return json({ error: "Sesión vencida" }, 401);
  const b = await req.json().catch(() => ({}));
  try {
    const { data: c } = await db().from("compras").select("codigo, prueba").eq("id", Number(b.compra_id)).maybeSingle();
    if (!c?.codigo) return json({ resultado: "no_existe" });
    const { data, error } = await db().rpc("validar_grupo", { p_codigo: c.codigo, p_puerta: `${s.nombre} (por cédula)`, p_prueba: s.prueba });
    if (error) return json({ error: explicar(error) }, 500);
    return json(data);
  } catch (e) { return json({ error: explicar(e) }, 500); }
}
