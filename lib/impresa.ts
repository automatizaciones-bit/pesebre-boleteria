/** Número impreso en una cortesía física (ej. 5246, NIV-000001). Los ceros a la izquierda no cuentan. */
export function codigoImpreso(v: unknown): string | null {
  const u = String(v ?? "").trim().toUpperCase().replace(/\s+/g, "");
  if (!/^[A-Z0-9][A-Z0-9-]{0,15}$/.test(u)) return null;
  return /^\d+$/.test(u) ? u.replace(/^0+(?=\d)/, "") : u;
}
