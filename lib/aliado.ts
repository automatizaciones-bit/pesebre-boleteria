import { db } from "./db";
import { firmar, igualTexto } from "./firma";

// Enlace de ALIADO: una entidad / influencer ve y reparte SOLO las cortesías de su lote, sin usuario.
// La firma incluye una "versión" guardada en config: al renovarla, el enlace anterior deja de servir.
async function version(lote: string): Promise<string> {
  const { data } = await db().from("config").select("valor").eq("clave", `aliado_rev:${lote}`).maybeSingle();
  return data?.valor ?? "0";
}
export async function firmaAliado(lote: string): Promise<string> {
  return firmar(`A${lote}#${await version(lote)}`, 12);
}
export async function verificarAliado(lote: string, firma: string): Promise<boolean> {
  if (!lote || !firma) return false;
  return igualTexto(String(firma).toUpperCase(), await firmaAliado(lote));
}
export async function urlAliado(origen: string, lote: string): Promise<string> {
  return `${origen}/aliado/${encodeURIComponent(lote)}/${await firmaAliado(lote)}`;
}
export async function renovarAliado(lote: string, por: string): Promise<void> {
  const n = Number(await version(lote)) + 1;
  await db().from("config").upsert({ clave: `aliado_rev:${lote}`, valor: String(n), updated_at: new Date().toISOString(), updated_by: por });
}
