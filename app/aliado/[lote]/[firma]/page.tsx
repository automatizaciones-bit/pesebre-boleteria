import { db } from "@/lib/db";
import { tokenCortesia } from "@/lib/firma";
import { verificarAliado } from "@/lib/aliado";
import Aliado from "./Aliado";

export const dynamic = "force-dynamic";
export const metadata = { title: "Mis cortesías · El Gran Pesebre de Tenjo 2026", robots: { index: false } };

// Página pública del aliado (entidad / influencer): solo sus cortesías, para repartirlas.
export default async function Pagina({ params }: { params: Promise<{ lote: string; firma: string }> }) {
  const { lote: l, firma } = await params;
  const lote = decodeURIComponent(l);
  const malo = <main className="contenedor pantalla" style={{ maxWidth: 520, textAlign: "center" }}><h1>Enlace no válido</h1><p className="suave">Este enlace venció o fue reemplazado. Pide uno nuevo a la organización del Pesebre.</p></main>;
  if (!(await verificarAliado(lote, firma))) return malo;
  const { data } = await db().from("cortesia_bonos")
    .select("id, codigo, entidad, porcentaje, personas, estado, prueba, enviada_a, enviada_at, redimida_at")
    .eq("lote", lote).order("id");
  if (!data?.length) return malo;
  const vales = await Promise.all(data.filter((b) => b.codigo).map(async (b) => ({
    id: b.id, codigo: b.codigo as string, qr: await tokenCortesia(b.codigo as string), estado: b.estado as string,
    personas: b.personas, porcentaje: b.porcentaje, enviada_a: b.enviada_a, enviada_at: b.enviada_at, redimida_at: b.redimida_at,
  })));
  return <Aliado lote={lote} firma={firma} entidad={data[0].entidad} prueba={!!data[0].prueba} vales={vales} />;
}
