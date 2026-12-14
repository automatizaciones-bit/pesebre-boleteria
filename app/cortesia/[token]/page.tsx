import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { verificarToken } from "@/lib/firma";
import Vale from "@/components/Vale";

export const dynamic = "force-dynamic";

// Página pública de una cortesía virtual (se comparte por WhatsApp). El QR es firmado: no se puede inventar.
export default async function Pagina({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const v = await verificarToken(token);
  if (!v || v.tipo !== "cortesia") notFound();
  const { data: b } = await db().from("cortesia_bonos").select("codigo, entidad, porcentaje, personas, estado, prueba, redimida_at, reutilizable").eq("codigo", v.codigo).maybeSingle();
  if (!b) notFound();
  return (
    <main className="contenedor pantalla" style={{ maxWidth: 460, textAlign: "center" }}>
      {b.prueba && <div className="error">🧪 Cortesía de CAPACITACIÓN (práctica). No es válida para el evento.</div>}
      {b.estado === "redimida" && <div className="error">Esta cortesía ya fue usada{b.redimida_at ? " el " + new Date(b.redimida_at).toLocaleDateString("es-CO", { timeZone: "America/Bogota", dateStyle: "long" }) : ""}.</div>}
      {b.estado === "anulada" && <div className="error">Esta cortesía fue anulada.</div>}
      <Vale v={{ codigo: b.codigo, qr: token.toUpperCase(), entidad: b.entidad, porcentaje: b.porcentaje, personas: b.personas, reutilizable: !!b.reutilizable }} logo="/logo.png" />
      <p className="suave">Muestra este QR en la {b.porcentaje === 50 ? "taquilla" : "entrada"} o dicta el número.</p>
    </main>
  );
}
