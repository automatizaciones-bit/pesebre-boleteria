import Bonos from "@/app/cortesias/Bonos";
import { sesionActual } from "@/lib/db";

export const dynamic = "force-dynamic";

// Cortesías para el personal de taquilla: ver, buscar y cargar (el admin además puede anular).
export default async function Pagina() {
  const s = await sesionActual();
  return (
    <main className="contenedor pantalla">
      <h1>🎁 Cortesías</h1>
      <Bonos esAdmin={s?.rol === "admin"} />
    </main>
  );
}
