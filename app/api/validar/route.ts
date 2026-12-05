import { explicar, db, json, sesionActual } from "@/lib/db";
import { tokenCortesia, verificarToken } from "@/lib/firma";
import { codigoImpreso } from "@/lib/impresa";

export async function POST(req: Request) {
  const s = await sesionActual();
  if (!s) return json({ error: "Sesión vencida" }, 401);
  const puerta = s.nombre;

  const { token } = await req.json().catch(() => ({}));
  const leido = String(token ?? "").slice(0, 200);

  // 0) Cortesía: QR de bono (PC…) o los 8 dígitos digitados → se muestra para redimirla (no entra todavía)
  const soloNum = leido.trim();
  const v0 = /^\d{8}$/.test(soloNum) ? { tipo: "cortesia" as const, codigo: soloNum } : null;
  // 1) La firma se revisa ANTES de tocar la base de datos: un QR inventado nunca pasa.
  const v = v0 ?? await verificarToken(leido);
  if (v?.tipo === "cortesia") {
    const { data: bono } = await db().from("cortesia_bonos").select("*").eq("codigo", v.codigo).maybeSingle();
    if (!bono) return json({ resultado: "cortesia_no_existe", codigo: v.codigo });
    if (bono.prueba !== s.prueba) return json({ resultado: bono.prueba ? "es_prueba" : "es_real" });
    return json({ resultado: "cortesia", bono: { ...bono, qr: await tokenCortesia(v.codigo) } });
  }
  // Número impreso de una cortesía física (corto, ej. 5246): se busca entre las cortesías
  const impreso = !v && leido.trim().length <= 16 ? codigoImpreso(leido) : null;
  if (impreso) {
    const { data: bono } = await db().from("cortesia_bonos").select("*").eq("codigo", impreso).maybeSingle();
    if (!bono) return json({ resultado: "cortesia_no_existe", codigo: impreso, impresa: true });
    if (bono.prueba !== s.prueba) return json({ resultado: bono.prueba ? "es_prueba" : "es_real" });
    return json({ resultado: "cortesia", bono: { ...bono, qr: await tokenCortesia(impreso) } });
  }
  if (!v) {
    await Promise.resolve().then(() => db().from("escaneos").insert({ codigo: leido.slice(0, 40), resultado: "firma_invalida", puerta, prueba: s.prueba })).catch(() => {});
    return json({ resultado: "firma_invalida" });
  }

  // 2) Marcado atómico en la base de datos.
  try {
    // Las boletas individuales (formato antiguo) son todas reales: en capacitación no se tocan.
    if (v.tipo === "boleta" && s.prueba) return json({ resultado: "es_real" });
    const { data, error } = v.tipo === "grupo"
      ? await db().rpc("validar_grupo", { p_codigo: v.codigo, p_puerta: puerta, p_prueba: s.prueba })
      : await db().rpc("validar_boleta", { p_codigo: v.codigo, p_puerta: puerta });
    if (error) return json({ resultado: "error", error: explicar(error) }, 500);
    return json(data);
  } catch (e) {
    return json({ resultado: "error", error: explicar(e) }, 500);
  }
}
