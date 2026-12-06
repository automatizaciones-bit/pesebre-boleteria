import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { tokenCortesia, verificarVarias } from "@/lib/firma";
import Vale from "@/components/Vale";

export const dynamic = "force-dynamic";

// Página pública con VARIAS cortesías de una misma persona (llega en un solo WhatsApp). Enlace firmado.
export default async function Pagina({ searchParams }: { searchParams: Promise<{ c?: string; s?: string }> }) {
  const { c, s } = await searchParams;
  const codigos = await verificarVarias(c ?? "", s ?? "");
  if (!codigos) notFound();
  const { data } = await db().from("cortesia_bonos").select("codigo, entidad, porcentaje, personas, estado, prueba, redimida_at").in("codigo", codigos);
  const bonos = (data ?? []).sort((a, b) => codigos.indexOf(a.codigo) - codigos.indexOf(b.codigo));
  if (!bonos.length) notFound();
  const vales = await Promise.all(bonos.map(async (b) => ({ ...b, qr: await tokenCortesia(b.codigo) })));
  return (
    <main className="contenedor pantalla" style={{ maxWidth: 460, textAlign: "center" }}>
      <h2 style={{ marginBottom: 4 }}>🎁 Tus {vales.length} cortesías</h2>
      <p className="suave" style={{ marginTop: 0 }}>Cada QR es para una entrada y sirve una sola vez. Muestra uno por persona al llegar.</p>
      {vales.map((v) => (
        <div key={v.codigo} style={{ marginBottom: 18 }}>
          {v.prueba && <div className="error">🧪 Cortesía de CAPACITACIÓN (práctica). No es válida para el evento.</div>}
          {v.estado === "redimida" && <div className="error">La N.° {v.codigo} ya fue usada{v.redimida_at ? " el " + new Date(v.redimida_at).toLocaleDateString("es-CO", { timeZone: "America/Bogota", dateStyle: "long" }) : ""}.</div>}
          {v.estado === "anulada" && <div className="error">La N.° {v.codigo} fue anulada.</div>}
          <Vale v={{ codigo: v.codigo, qr: v.qr, entidad: v.entidad, porcentaje: v.porcentaje, personas: v.personas }} logo="/logo.png" />
        </div>
      ))}
    </main>
  );
}
