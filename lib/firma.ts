// Firma HMAC de los códigos QR y de la sesión del personal.
// Usa Web Crypto, así funciona igual en el middleware (edge) y en las rutas API.
//
// Formato del QR:  PT + CODIGO(10) + FIRMA(8)  → 20 caracteres alfanuméricos.
// Sin guiones ni símbolos a propósito: los lectores USB "escriben" como un teclado
// y con distribución de teclado latinoamericana los símbolos pueden cambiar.

const ALFABETO = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // 32 caracteres, sin I, O, 0, 1
const enc = new TextEncoder();
let llaveCache: Promise<CryptoKey> | null = null;

function secreto(): string {
  const s = process.env.QR_SECRET;
  if (!s || s.length < 16) throw new Error("QR_SECRET no está configurado (mínimo 16 caracteres)");
  return s;
}

function llave(): Promise<CryptoKey> {
  if (!llaveCache) {
    llaveCache = crypto.subtle.importKey(
      "raw", enc.encode(secreto()), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]
    );
  }
  return llaveCache;
}

function base32(bytes: Uint8Array): string {
  let out = "", bits = 0, val = 0;
  for (const b of bytes) {
    val = ((val << 8) | b) & 0xffff;
    bits += 8;
    while (bits >= 5) {
      out += ALFABETO[(val >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  return out;
}

export async function firmar(dato: string, largo = 8): Promise<string> {
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", await llave(), enc.encode(dato)));
  return base32(sig).slice(0, largo);
}

export function igualTexto(a: string, b: string): boolean { return igual(a, b); }
function igual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

export function aleatorio(n: number): string {
  const bytes = crypto.getRandomValues(new Uint8Array(n));
  return Array.from(bytes, (x) => ALFABETO[x & 31]).join("");
}

// ---------- Boletas ----------
export async function tokenBoleta(codigo: string): Promise<string> {
  return `PT${codigo}${await firmar("B" + codigo)}`;
}

/** Devuelve el código si el QR es auténtico, o null si es falso / está mal leído. */
export async function verificarTokenBoleta(entrada: string): Promise<string | null> {
  const t = entrada.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (t.length !== 20 || !t.startsWith("PT")) return null;
  const codigo = t.slice(2, 12);
  const sig = t.slice(12);
  return igual(sig, await firmar("B" + codigo)) ? codigo : null;
}

// ---------- QR de grupo (uno por compra) ----------
export async function tokenGrupo(codigo: string): Promise<string> {
  return `PG${codigo}${await firmar("G" + codigo)}`;
}

// ---------- QR de cortesía (bono con código de 8 dígitos) ----------
export async function tokenCortesia(codigo: string): Promise<string> {
  return `PC${codigo}${await firmar("K" + codigo, 10)}`;
}

/** Reconoce un QR de grupo (PG…), uno individual antiguo (PT…) o una cortesía (PC…). null si es falso o está mal leído. */
export async function verificarToken(entrada: string): Promise<{ tipo: "grupo" | "boleta" | "cortesia"; codigo: string } | null> {
  const t = entrada.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (t.length !== 20) return null;
  if (t.startsWith("PC")) {
    const c = t.slice(2, 10);
    return /^\d{8}$/.test(c) && igual(t.slice(10), await firmar("K" + c, 10)) ? { tipo: "cortesia", codigo: c } : null;
  }
  const codigo = t.slice(2, 12);
  const sig = t.slice(12);
  if (t.startsWith("PG")) return igual(sig, await firmar("G" + codigo)) ? { tipo: "grupo", codigo } : null;
  if (t.startsWith("PT")) return igual(sig, await firmar("B" + codigo)) ? { tipo: "boleta", codigo } : null;
  return null;
}

/** Agrupa el token en bloques para leerlo/digitarlo a mano: PTAB CDEF ... */
export function tokenLegible(token: string): string {
  return token.replace(/(.{4})/g, "$1 ").trim();
}

// ---------- Sesión del personal ----------
export const COOKIE_SESION = "pt_sesion";
export type Rol = "admin" | "personal" | "portero";
/** prueba = usuario de CAPACITACIÓN: todo lo que haga queda aparte de los datos reales. */
export type Sesion = { nombre: string; rol: Rol; prueba: boolean };

export async function crearSesion(nombre: string, rol: Rol, prueba = false): Promise<string> {
  const cuerpo = `${encodeURIComponent(nombre)}~${rol}~${prueba ? "1" : "0"}`;
  return `${cuerpo}.${await firmar("S" + cuerpo, 22)}`;
}

export async function leerSesion(valor: string | undefined): Promise<Sesion | null> {
  if (!valor) return null;
  const i = valor.lastIndexOf(".");
  if (i < 1) return null;
  const cuerpo = valor.slice(0, i);
  if (!igual(valor.slice(i + 1), await firmar("S" + cuerpo, 22))) return null;
  const [n, rol, p] = cuerpo.split("~");
  if (rol !== "admin" && rol !== "personal" && rol !== "portero") return null;
  try { return { nombre: decodeURIComponent(n), rol, prueba: p === "1" }; } catch { return null; }
}

/** Enlace firmado para ver VARIAS cortesías en una sola página (envío a una misma persona). */
export async function firmaVarias(codigos: string[]): Promise<string> {
  return firmar("M" + codigos.join("."), 12);
}
export async function verificarVarias(c: string, s: string): Promise<string[] | null> {
  const codigos = String(c ?? "").split(".").filter(Boolean);
  if (!codigos.length || codigos.length > 50 || !codigos.every((x) => /^[A-Z0-9-]{1,16}$/.test(x))) return null;
  return igual(String(s ?? "").toUpperCase(), await firmaVarias(codigos)) ? codigos : null;
}
