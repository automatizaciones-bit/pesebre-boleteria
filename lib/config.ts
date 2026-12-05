export const EVENTO_NOMBRE = "El Gran Pesebre de Tenjo 2026";

export type TipoBoleta = "adulto" | "nino" | "menor";

export const NOMBRE_TIPO: Record<TipoBoleta, string> = {
  adulto: "Adulto",
  nino: "Niño (6 a 14 años)",
  menor: "Menor de 6 años",
};

export function precios() {
  return {
    adulto: Number(process.env.PRECIO_ADULTO ?? 30000),
    nino: Number(process.env.PRECIO_NINO ?? 15000),
    menor: 0,
  };
}

/** Fecha de hoy en Colombia, formato YYYY-MM-DD */
export function hoyBogota(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bogota" }).format(new Date());
}

/** Fechas que se pueden vender: desde hoy hasta el fin del evento. */
export function fechasVenta(): string[] {
  const inicio = process.env.EVENTO_INICIO ?? "2026-12-04";
  const fin = process.env.EVENTO_FIN ?? "2027-01-03";
  const hoy = hoyBogota();
  const out: string[] = [];
  if (process.env.MODO_PRUEBA === "1" && (hoy < inicio || hoy > fin)) out.push(hoy);
  const d = new Date(inicio + "T12:00:00Z");
  const f = new Date(fin + "T12:00:00Z");
  while (d <= f) {
    const s = d.toISOString().slice(0, 10);
    if (s >= hoy) out.push(s);
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return out;
}

export function fechaLarga(iso: string): string {
  const d = new Date(iso + "T12:00:00Z");
  const s = new Intl.DateTimeFormat("es-CO", {
    weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC",
  }).format(d);
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function pesos(n: number): string {
  return "$" + new Intl.NumberFormat("es-CO").format(n);
}

// ---------- Descuento por grupo grande (automático) ----------
// Cuenta las entradas que se pagan (adultos + niños). Desde 6 → 10%, desde 10 → 20%, desde 50 → 30%.
export const DESCUENTOS_GRUPO: [number, number][] = [[50, 30], [10, 20], [6, 10]];
export function descuentoGrupo(pagas: number): number {
  for (const [desde, pct] of DESCUENTOS_GRUPO) if (pagas >= desde) return pct;
  return 0;
}

/**
 * Precio final de cada entrada de una compra. Lo usan el servidor (lo que se cobra) y las pantallas (lo que se muestra),
 * así siempre coinciden. mitad = cortesía del 50% (una entrada a mitad de precio).
 */
export function calcularCompra(o: { adultos: number; ninos: number; menores: number; mitad?: boolean | number }, p: { adulto: number; nino: number }) {
  const lista: { tipo: TipoBoleta; precio: number }[] = [];
  for (let i = 0; i < o.adultos; i++) lista.push({ tipo: "adulto", precio: p.adulto });
  for (let i = 0; i < o.ninos; i++) lista.push({ tipo: "nino", precio: p.nino });
  for (let i = 0; i < o.menores; i++) lista.push({ tipo: "menor", precio: 0 });
  const bruto = lista.reduce((a, b) => a + b.precio, 0);
  // Cortesías del 50%: cada una deja UNA entrada (persona) a mitad de precio; primero adultos, luego niños.
  const nMitad = Math.min(typeof o.mitad === "number" ? o.mitad : o.mitad ? 1 : 0, o.adultos + o.ninos);
  let mitad = 0;
  for (let i = 0, hechas = 0; i < lista.length && hechas < nMitad; i++) {
    const b = lista[i];
    if (b.tipo === "menor") continue;
    mitad += b.precio - Math.round(b.precio / 2); b.precio = Math.round(b.precio / 2); hechas++;
  }
  const pct = descuentoGrupo(o.adultos + o.ninos);
  const antes = lista.reduce((a, b) => a + b.precio, 0);
  if (pct) for (const b of lista) b.precio = Math.round((b.precio * (100 - pct)) / 100);
  const total = lista.reduce((a, b) => a + b.precio, 0);
  // Cuánto se descontó por cortesías y cuánto por grupo (para el informe del día)
  const descCortesia = nMitad ? Math.max(0, Math.round((bruto * (100 - pct)) / 100) - total) : 0;
  return { lista, bruto, mitad, nMitad, pct, descuento: antes - total, descCortesia, descGrupo: bruto - total - descCortesia, total };
}
