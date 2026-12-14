import { db, sesionActual } from "@/lib/db";
import { tokenCortesia } from "@/lib/firma";
import Vale from "@/components/Vale";
import ImprimirLote from "./ImprimirLote";
import EnlaceAliado from "@/components/EnlaceAliado";

export const dynamic = "force-dynamic";

// Lote de cortesías con código: hoja para imprimir (tarjetas) y enlaces para mandar por WhatsApp.
export default async function Pagina({ params }: { params: Promise<{ lote: string }> }) {
  const { lote } = await params;
  const s = await sesionActual();
  const { data } = await db().from("cortesia_bonos").select("id, codigo, entidad, porcentaje, personas, estado, prueba, enviada_a, enviada_at, reutilizable, usos, max_usos")
    .eq("lote", decodeURIComponent(lote)).order("id");
  const vales = await Promise.all((data ?? []).filter((b) => s?.rol === "admin" || b.prueba === s?.prueba)
    .map(async (b) => ({ ...b, qr: await tokenCortesia(b.codigo) })));
  if (!vales.length) return <main className="contenedor pantalla"><h1>Lote no encontrado</h1></main>;
  const v0 = vales[0];
  return (
    <main className="contenedor pantalla">
      <div className="no-imprimir">
        <h1>🎁 Lote de cortesías</h1>
        <p>{vales.length} cortesía(s) del <b>{v0.porcentaje}%</b> · {v0.entidad}{v0.porcentaje === 100 ? ` · ${v0.personas} persona(s) c/u` : ""}{v0.prueba ? " · 🧪 CAPACITACIÓN" : ""}</p>
        {s?.rol === "admin" && <EnlaceAliado lote={decodeURIComponent(lote)} entidad={v0.entidad} cantidad={vales.length} />}
        <ImprimirLote vales={vales.map((v) => ({ id: v.id, codigo: v.codigo, qr: v.qr, estado: v.estado, entidad: v.entidad, porcentaje: v.porcentaje, personas: v.personas, enviada_a: v.enviada_a, enviada_at: v.enviada_at }))} />
      </div>
      <div className="vales-hoja">
        {vales.map((v) => <Vale key={v.id} v={v} />)}
      </div>
    </main>
  );
}
