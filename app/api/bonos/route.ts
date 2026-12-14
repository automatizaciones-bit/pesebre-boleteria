import { db, json, sesionActual, explicar } from "@/lib/db";
import { guardarCompra, limpiar, validar } from "@/lib/ventas";
import { notificarCompra, notificarCortesia, notificarCortesias, origenPublico } from "@/lib/notificar";
import { emailValido } from "@/lib/correo";
import { fechasVenta, hoyBogota } from "@/lib/config";
import { firmaVarias, tokenCortesia, verificarToken } from "@/lib/firma";
import { codigoImpreso } from "@/lib/impresa";
import { renovarAliado, urlAliado } from "@/lib/aliado";

export const dynamic = "force-dynamic";

// Cortesías por cédula o código (sin fecha). 100% = N personas gratis · 50% = N entradas a mitad de precio (un solo código para el grupo).
//  GET  ?cedula=123            → cortesías de esa cédula (cualquier usuario; capacitación sólo ve las suyas)
//  GET  ?lista=1[&prueba=1]    → todas, agrupadas por entidad (admin)
//  POST { accion: "cargar", filas: [...], prueba }      (admin) carga desde Excel / una por una
//  POST { accion: "anular", id }                         (admin)
//  POST { accion: "redimir", id, adultos, ninos, menores, fecha_visita?, ingresar? }  → cortesía 100%
//        En portería (ingresar=true) entran de una; en taquilla se entrega el QR.
//  La del 50% se aplica dentro de una venta normal: /api/ventas con bono_id.

type Bono = {
  id: number; codigo: string | null; lote: string | null; cedula: string | null; nombre: string | null; celular: string | null; entidad: string; porcentaje: 50 | 100;
  personas: number; estado: string; compra_id: number | null; email?: string | null; redimida_at: string | null; redimida_por: string | null;
  redimida_en: string | null; cargado_por: string | null; notas: string | null; prueba: boolean; created_at: string;
  reutilizable?: boolean; usos?: number; max_usos?: number | null;
};

const soloDigitos = (v: unknown, max = 12) => String(v ?? "").replace(/\D/g, "").slice(0, max);
const texto = (v: unknown, max = 80) => String(v ?? "").trim().replace(/\s+/g, " ").slice(0, max);
const nuevoCodigo = () => String(10000000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 90000000));

/** Lee un código de cortesía: los 8 dígitos del sistema, el QR (PC…) o el número impreso de una cortesía física. */
async function leerCodigo(v: unknown): Promise<string | null> {
  const t = String(v ?? "").trim();
  if (/^\d{8}$/.test(t.replace(/\D/g, "")) && !/[a-z]/i.test(t)) return t.replace(/\D/g, "");
  const q = await verificarToken(t);
  if (q?.tipo === "cortesia") return q.codigo;
  return codigoImpreso(t);
}

/** Para mostrar/compartir: agrega el QR firmado y el enlace público de cada bono con código. */
async function conQr<T extends { codigo: string | null }>(b: T) {
  return { ...b, qr: b.codigo ? await tokenCortesia(b.codigo) : null };
}

export async function GET(req: Request) {
  const s = await sesionActual();
  if (!s) return json({ error: "Sesión vencida" }, 401);
  const u = new URL(req.url).searchParams;
  try {
    if (u.get("lista")) {
      if (s.rol === "portero") return json({ error: "Sin acceso" }, 403);
      // El admin elige el ambiente; los vendedores ven el suyo (real o capacitación)
      const prueba = s.rol === "admin" ? u.get("prueba") === "1" : s.prueba;
      const todos: Bono[] = [];
      for (let i = 0; ; i += 1000) {
        const { data, error } = await db().from("cortesia_bonos").select("*").eq("prueba", prueba).order("id").range(i, i + 999);
        if (error) return json({ error: explicar(error) }, 500);
        todos.push(...(data as Bono[]));
        if (!data || data.length < 1000) break;
      }
      const grupos: Record<string, { entidad: string; porcentaje: number; cargadas: number; redimidas: number; pendientes: number; anuladas: number; personas: number; personas_redimidas: number }> = {};
      for (const b of todos) {
        const k = `${b.entidad}|${b.porcentaje}`;
        const g = (grupos[k] ??= { entidad: b.entidad, porcentaje: b.porcentaje, cargadas: 0, redimidas: 0, pendientes: 0, anuladas: 0, personas: 0, personas_redimidas: 0 });
        g.cargadas++;
        if (b.estado === "redimida") { g.redimidas++; g.personas_redimidas += b.personas; }
        else if (b.estado === "pendiente") g.pendientes++;
        else g.anuladas++;
        if (b.estado !== "anulada") g.personas += b.personas;
      }
      const lotes: Record<string, { lote: string; entidad: string; porcentaje: number; cantidad: number; pendientes: number; creado: string }> = {};
      for (const b of todos) if (b.lote) {
        const l = (lotes[b.lote] ??= { lote: b.lote, entidad: b.entidad, porcentaje: b.porcentaje, cantidad: 0, pendientes: 0, creado: b.created_at });
        l.cantidad++; if (b.estado === "pendiente") l.pendientes++;
      }
      return json({
        bonos: await Promise.all(todos.reverse().map(conQr)),
        grupos: Object.values(grupos).sort((a, b) => a.entidad.localeCompare(b.entidad)),
        lotes: Object.values(lotes).sort((a, b) => b.creado.localeCompare(a.creado)),
      });
    }
    if (u.get("codigo")) {
      const codigo = await leerCodigo(u.get("codigo"));
      if (!codigo) return json({ error: "Código de cortesía inválido" }, 400);
      const { data } = await db().from("cortesia_bonos").select("*").eq("codigo", codigo).eq("prueba", s.prueba).maybeSingle();
      if (!data) return json({ error: `La cortesía N.° ${codigo} no está registrada todavía`, impresa: codigo }, 404);
      return json({ bono: await conQr(data as Bono) });
    }
    if (u.get("lote")) {
      if (s.rol === "portero") return json({ error: "Sin acceso" }, 403);
      const { data, error } = await db().from("cortesia_bonos").select("*").eq("lote", u.get("lote")).eq("prueba", s.rol === "admin" ? u.get("prueba") === "1" : s.prueba).order("id");
      if (error) return json({ error: explicar(error) }, 500);
      return json({ bonos: await Promise.all((data as Bono[]).map(conQr)) });
    }
    const cedula = soloDigitos(u.get("cedula"));
    if (cedula.length < 5) return json({ bonos: [] });
    const { data, error } = await db().from("cortesia_bonos").select("*")
      .eq("cedula", cedula).eq("prueba", s.prueba).order("estado").order("id");
    if (error) return json({ error: explicar(error) }, 500);
    return json({ bonos: data });
  } catch (e) { return json({ error: explicar(e) }, 500); }
}

export async function POST(req: Request) {
  const s = await sesionActual();
  if (!s) return json({ error: "Sesión vencida" }, 401);
  const b = await req.json().catch(() => ({}));
  try {
    // ---------- Cargar (admin) ----------
    if (b.accion === "cargar") {
      if (s.rol === "portero") return json({ error: "Sin acceso" }, 403);
      const pruebaCarga = s.rol === "admin" ? b.prueba === true : s.prueba;   // un vendedor carga en su ambiente
      const filas: Record<string, unknown>[] = Array.isArray(b.filas) ? b.filas.slice(0, 2000) : [];
      if (!filas.length) return json({ error: "No hay filas para cargar" }, 400);
      const ok: Record<string, unknown>[] = [];
      const errores: { fila: number; error: string }[] = [];
      filas.forEach((f, i) => {
        const cedula = soloDigitos(f.cedula);
        const nombre = texto(f.nombre);
        const entidad = texto(f.entidad || b.entidad, 60);
        const pct = Number(String(f.porcentaje ?? b.porcentaje ?? "").replace(/\D/g, ""));
        const personas = Math.max(1, Math.min(30, Number(f.personas) || 1));
        const cel = soloDigitos(f.celular, 13).replace(/^57(?=3\d{9}$)/, "");
        if (cedula.length < 5) return errores.push({ fila: i + 1, error: "cédula inválida" });
        if (nombre.length < 3) return errores.push({ fila: i + 1, error: "falta el nombre" });
        if (entidad.length < 2) return errores.push({ fila: i + 1, error: "falta la entidad / grupo" });
        if (pct !== 50 && pct !== 100) return errores.push({ fila: i + 1, error: "el porcentaje debe ser 100 o 50" });
        ok.push({ cedula, nombre, celular: /^3\d{9}$/.test(cel) ? cel : null, entidad, porcentaje: pct, personas, notas: texto(f.notas, 200) || null, cargado_por: s.nombre, prueba: pruebaCarga });
      });
      if (errores.length) return json({ error: `Revisa ${errores.length} fila(s); no se cargó nada.`, errores }, 400);
      for (let i = 0; i < ok.length; i += 500) {
        const { error } = await db().from("cortesia_bonos").insert(ok.slice(i, i + 500));
        if (error) return json({ error: explicar(error), cargadas: i }, 500);
      }
      // Aviso si las cortesías del 100% pendientes superan el tope disponible
      let aviso: string | null = null;
      if (!pruebaCarga) {
        const [{ data: pend }, { data: cfg }, { count: usadas }] = await Promise.all([
          db().from("cortesia_bonos").select("personas").eq("prueba", false).eq("estado", "pendiente").eq("porcentaje", 100),
          db().from("config").select("valor").eq("clave", "tope_cortesias").maybeSingle(),
          db().from("boletas").select("id, compras!inner(canal, prueba)", { count: "exact", head: true })
            .neq("estado", "anulada").eq("compras.canal", "cortesia").eq("compras.prueba", false),
        ]);
        const pendientes = (pend ?? []).reduce((a, x) => a + (x.personas as number), 0);
        const tope = Number(cfg?.valor ?? 0);
        if (pendientes + (usadas ?? 0) > tope)
          aviso = `Ojo: hay ${pendientes} personas en cortesías del 100% pendientes y ya se usaron ${usadas ?? 0}, pero el tope es ${tope}. Sube el tope arriba o algunas no se podrán redimir.`;
      }
      return json({ ok: true, cargadas: ok.length, aviso });
    }

    // ---------- Generar bonos con código y QR (virtuales o para imprimir) ----------
    if (b.accion === "generar") {
      if (s.rol === "portero") return json({ error: "Sin acceso" }, 403);
      const cantidad = Math.floor(Number(b.cantidad) || 0);
      const entidad = texto(b.entidad, 60);
      const pct = Number(b.porcentaje);
      const personas = Math.max(1, Math.min(30, Number(b.personas) || 1));
      if (cantidad < 1 || cantidad > 500) return json({ error: "Cantidad entre 1 y 500 por lote" }, 400);
      if (entidad.length < 2) return json({ error: "Escribe la entidad / para quién son" }, 400);
      if (pct !== 50 && pct !== 100) return json({ error: "El porcentaje debe ser 100 o 50" }, 400);
      const prueba = s.rol === "admin" ? b.prueba === true : s.prueba;
      // Convenio (admin): un solo QR que se usa varias veces (ej. Policía, Bomberos)
      const reutilizable = s.rol === "admin" && b.reutilizable === true;
      const maxUsos = reutilizable && Number(b.max_usos) > 0 ? Math.floor(Number(b.max_usos)) : null;
      if (reutilizable && pct !== 100) return json({ error: "Los convenios son del 100%" }, 400);
      const lote = `${new Date().toLocaleString("sv-SE", { timeZone: "America/Bogota" }).slice(0, 16).replace(/\D/g, "")}-${crypto.getRandomValues(new Uint16Array(1))[0].toString(36)}`;
      const creados: string[] = [];
      for (let intento = 0; creados.length < cantidad && intento < 6; intento++) {
        const faltan = cantidad - creados.length;
        const cods = Array.from(new Set(Array.from({ length: faltan }, nuevoCodigo)));
        const { data: ya } = await db().from("cortesia_bonos").select("codigo").in("codigo", cods);
        const libres = cods.filter((c) => !(ya ?? []).some((x) => x.codigo === c));
        if (!libres.length) continue;
        const { error } = await db().from("cortesia_bonos").insert(libres.map((codigo) => ({
          codigo, lote, entidad, porcentaje: pct, personas, cargado_por: s.nombre, prueba, notas: texto(b.notas, 200) || null,
          ...(reutilizable ? { reutilizable: true, max_usos: maxUsos } : {}),
        })));
        if (!error) creados.push(...libres);
        else if (error.code !== "23505") return json({ error: explicar(error) }, 500);
      }
      return json({ ok: true, lote, creados: creados.length });
    }

    // ---------- Registrar una cortesía física (número impreso) al momento de redimirla ----------
    if (b.accion === "registrar_impresa") {
      const codigo = codigoImpreso(b.codigo);
      if (!codigo) return json({ error: "Número de cortesía inválido" }, 400);
      const pct = Number(b.porcentaje) === 50 ? 50 : 100;
      const tipo = b.tipo === "nino" ? "Niño" : "Adulto";
      const entidad = texto(b.entidad, 60) || `Cortesía impresa ${tipo.toLowerCase()}`;
      const { data, error } = await db().from("cortesia_bonos").insert({
        codigo, entidad, porcentaje: pct, personas: 1, cargado_por: s.nombre, prueba: s.prueba, notas: `Impresa · ${tipo}`,
      }).select("*").single();
      if (error && error.code !== "23505") return json({ error: explicar(error) }, 500);
      // Si otra taquilla la registró al mismo tiempo, se usa esa (y si ya fue usada, saldrá bloqueada)
      const bono = data ?? (await db().from("cortesia_bonos").select("*").eq("codigo", codigo).maybeSingle()).data;
      if (!bono) return json({ error: "No se pudo registrar" }, 500);
      if (bono.prueba !== s.prueba) return json({ error: bono.prueba ? "Ese número ya se usó en capacitación" : "Ese número es de una cortesía real" }, 409);
      return json({ bono: await conQr(bono as Bono) });
    }

    // ---------- Enviar una cortesía (por WhatsApp y/o correo) ----------
    if (b.accion === "enviar") {
      if (s.rol === "portero") return json({ error: "Sin acceso" }, 403);
      const nombre = texto(b.nombre);
      const celular = soloDigitos(b.celular, 13).replace(/^57(?=3\d{9}$)/, "");
      const email = texto(b.email, 120).toLowerCase();
      if (nombre.length < 2) return json({ error: "Escribe el nombre de la persona" }, 400);
      if (!/^3\d{9}$/.test(celular) && !emailValido(email)) return json({ error: "Escribe un celular (10 dígitos) o un correo válido" }, 400);
      if (celular && !/^3\d{9}$/.test(celular)) return json({ error: "Celular inválido (10 dígitos, empieza por 3)" }, 400);
      if (email && !emailValido(email)) return json({ error: "Correo inválido" }, 400);
      const q = db().from("cortesia_bonos").select("*");
      const { data: bono } = await (s.rol === "admin" ? q : q.eq("prueba", s.prueba)).eq("id", Number(b.id)).maybeSingle();
      if (!bono?.codigo) return json({ error: "La cortesía no existe" }, 404);
      if (bono.estado !== "pendiente") return json({ error: `Esta cortesía ya está ${bono.estado}` }, 400);
      const env = await notificarCortesia(bono, await tokenCortesia(bono.codigo), origenPublico(req), { nombre, celular, email });
      const ok = env.whatsapp === "enviado" || env.correo === "enviado";
      await db().from("cortesia_bonos").update({
        enviada_a: [nombre, celular, email].filter(Boolean).join(" · "), enviada_at: ok ? new Date().toISOString() : null,
        celular: celular || bono.celular, email: email || bono.email,
        // Datos de la persona a quien se le asigna (opcional): quedan guardados en la cortesía
        ...(soloDigitos(b.cedula).length >= 5 ? { cedula: soloDigitos(b.cedula), nombre } : {}),
        ...(texto(b.notas, 200) ? { notas: texto(b.notas, 200) } : {}),
      }).eq("id", bono.id);
      return json({ ok, envio: env }, ok ? 200 : 502);
    }

    // ---------- Enviar VARIAS cortesías a una misma persona, en UN solo mensaje ----------
    if (b.accion === "enviar_varias") {
      if (s.rol === "portero") return json({ error: "Sin acceso" }, 403);
      const nombre = texto(b.nombre);
      const celular = soloDigitos(b.celular, 13).replace(/^57(?=3\d{9}$)/, "");
      const email = texto(b.email, 120).toLowerCase();
      const ids: number[] = Array.isArray(b.ids) ? Array.from(new Set(b.ids.map(Number).filter(Boolean))).slice(0, 50) as number[] : [];
      if (!ids.length) return json({ error: "Selecciona las cortesías a enviar" }, 400);
      if (nombre.length < 2) return json({ error: "Escribe el nombre de la persona" }, 400);
      if (celular && !/^3\d{9}$/.test(celular)) return json({ error: "Celular inválido (10 dígitos, empieza por 3)" }, 400);
      if (email && !emailValido(email)) return json({ error: "Correo inválido" }, 400);
      if (!celular && !email) return json({ error: "Escribe un celular (10 dígitos) o un correo válido" }, 400);
      const q = db().from("cortesia_bonos").select("*").in("id", ids).order("id");
      const { data: bonos } = await (s.rol === "admin" ? q : q.eq("prueba", s.prueba));
      const lista = (bonos ?? []) as Bono[];
      if (lista.length !== ids.length || lista.some((x) => !x.codigo)) return json({ error: "Alguna cortesía no existe" }, 404);
      const usadas = lista.filter((x) => x.estado !== "pendiente");
      if (usadas.length) return json({ error: `Ya no están disponibles: ${usadas.map((x) => `${x.codigo} (${x.estado})`).join(", ")}` }, 400);
      const codigos = lista.map((x) => x.codigo as string);
      const enlace = `${origenPublico(req)}/cortesia/varias?c=${codigos.join(".")}&s=${await firmaVarias(codigos)}`;
      const env = await notificarCortesias(lista as { codigo: string; entidad: string; porcentaje: number; personas: number }[], enlace, origenPublico(req), { nombre, celular, email });
      const ok = env.whatsapp === "enviado" || env.correo === "enviado";
      await db().from("cortesia_bonos").update({
        enviada_a: [nombre, celular, email].filter(Boolean).join(" · "), enviada_at: ok ? new Date().toISOString() : null,
        ...(celular ? { celular } : {}), ...(email ? { email } : {}),
      }).in("id", ids);
      return json({ ok, envio: env, enlace }, ok ? 200 : 502);
    }

    // ---------- Enlace de aliado de un lote (admin): ver / renovar ----------
    if (b.accion === "aliado") {
      if (s.rol !== "admin") return json({ error: "Requiere clave de administrador" }, 403);
      const lote = String(b.lote ?? "");
      const { count } = await db().from("cortesia_bonos").select("id", { count: "exact", head: true }).eq("lote", lote);
      if (!count) return json({ error: "Lote no encontrado" }, 404);
      if (b.renovar === true) await renovarAliado(lote, s.nombre);
      return json({ url: await urlAliado(origenPublico(req), lote) });
    }

    // ---------- Anular (admin) ----------
    if (b.accion === "anular") {
      if (s.rol !== "admin") return json({ error: "Requiere administrador" }, 403);
      const { data, error } = await db().from("cortesia_bonos").update({ estado: "anulada", notas: texto(b.motivo, 200) || "anulada por " + s.nombre })
        .eq("id", Number(b.id)).eq("estado", "pendiente").select("id");
      if (error) return json({ error: explicar(error) }, 500);
      if (!data?.length) return json({ error: "Sólo se pueden anular cortesías pendientes" }, 400);
      return json({ ok: true });
    }

    // ---------- Redimir cortesía 100% ----------
    if (b.accion === "redimir") {
      const ingresar = b.ingresar === true || s.rol === "portero";
      const fecha = ingresar ? hoyBogota() : String(b.fecha_visita || hoyBogota());
      if (!fechasVenta().includes(fecha))
        return json({ error: ingresar ? "Hoy no es un día del evento: la cortesía no se puede redimir hoy." : "Fecha de visita no disponible" }, 400);
      const porCodigo = b.codigo ? await leerCodigo(b.codigo) : null;
      const q = db().from("cortesia_bonos").select("*").eq("prueba", s.prueba);
      const { data: previo } = await (porCodigo ? q.eq("codigo", porCodigo) : q.eq("id", Number(b.id))).maybeSingle();
      if (!previo) return json({ error: "La cortesía no existe" }, 404);
      const bono0 = previo as Bono;
      if (bono0.porcentaje !== 100) return json({ error: "Esta cortesía es del 50%: se aplica en taquilla dentro de una venta (la persona paga media entrada)." }, 400);
      const adultos = Math.max(0, Number(b.adultos) || 0), ninos = Math.max(0, Number(b.ninos) || 0), menores = Math.max(0, Number(b.menores) || 0);
      const n = adultos + ninos + menores;
      if (n < 1) return json({ error: "Indica cuántas personas ingresan" }, 400);
      if (n > bono0.personas) return json({ error: `La cortesía es para ${bono0.personas} persona(s); están intentando ingresar ${n}.` }, 400);

      if (soloDigitos(b.cedula || bono0.cedula, 12).length < 5 || texto(b.nombre || bono0.nombre).length < 3)
        return json({ error: "Escribe el nombre y la cédula de quien usa la cortesía" }, 400);

      // ---- CONVENIO reutilizable: cada uso es una entrada nueva; la cortesía NO se gasta ----
      if (bono0.reutilizable) {
        const cedulaC = soloDigitos(b.cedula), nombreC = texto(b.nombre);
        if (cedulaC.length < 5 || nombreC.length < 3) return json({ error: "Escribe el nombre y la cédula de quien viene por el convenio" }, 400);
        const { data: u, error: eu } = await db().rpc("usar_convenio", { p_id: bono0.id, p_cedula: cedulaC });
        if (eu) return json({ error: explicar(eu) }, 500);
        if (!u.ok) return json({ error: u.motivo === "cedula_repetida" ? `La cédula ${cedulaC} ya entró con el convenio ${bono0.entidad}.`
          : u.motivo === "agotado" ? `El convenio ${bono0.entidad} ya completó sus ${bono0.max_usos} ingresos.`
          : u.motivo === "anulada" ? "Este convenio fue anulado." : "No se pudo usar el convenio" }, 409);
        const dc = limpiar({
          cedula: cedulaC, nombre: nombreC, celular: b.celular || "", email: b.email || "", fecha_visita: fecha,
          adultos, ninos, menores, motivo: `Convenio 100% · ${bono0.entidad} · uso ${u.usos}`, acepta_datos: true,
        }, "cortesia", s.nombre);
        dc.autorizado_por = bono0.entidad;
        dc.prueba = s.prueba;
        if (!/^3\d{9}$/.test(dc.celular)) dc.celular = "";
        const vc = validar(dc);
        const rc = vc ? { error: vc.error } : await guardarCompra(dc);
        if (!rc.compra) { await db().rpc("liberar_convenio", { p_id: bono0.id }); return json({ error: rc.error ?? "No se pudo registrar el ingreso" }, 400); }
        await db().from("compras").update({ bono_id: bono0.id }).eq("id", rc.compra.id);
        let ingresoC = null;
        if (ingresar) ingresoC = (await db().rpc("validar_grupo", { p_codigo: rc.compra.codigo, p_puerta: s.nombre, p_prueba: s.prueba })).data;
        const envioC = dc.celular || dc.email ? await notificarCompra(rc.compra.id, origenPublico(req)) : { whatsapp: "sin celular" };
        return json({ ok: true, compra: rc.compra, ingreso: ingresoC, envio: envioC, usos: u.usos });
      }

      const { data: t, error: et } = await db().rpc("tomar_bono", { p_id: bono0.id, p_por: s.nombre, p_en: ingresar ? "porteria" : "taquilla", p_prueba: s.prueba });
      if (et) return json({ error: explicar(et) }, 500);
      if (!t.ok) {
        const x = t.bono as Bono | undefined;
        return json({ error: t.motivo === "redimida"
          ? `Esta cortesía YA FUE REDIMIDA${x?.redimida_at ? " el " + new Date(x.redimida_at).toLocaleString("es-CO", { timeZone: "America/Bogota", dateStyle: "medium", timeStyle: "short" }) : ""}${x?.redimida_por ? " por " + x.redimida_por : ""}.`
          : t.motivo === "anulada" ? "Esta cortesía fue anulada." : "La cortesía no existe", bono: x }, 409);
      }
      // Quien redime: se registra como dato (no se comprueba que sea el dueño)
      const cedulaR = soloDigitos(b.cedula) || bono0.cedula || "";
      const nombreR = texto(b.nombre) || bono0.nombre || "";
      if (cedulaR.length < 5 || nombreR.length < 3) {
        return json({ error: "Escribe el nombre y la cédula de quien usa la cortesía" }, 400);
      }
      const d = limpiar({
        cedula: cedulaR, nombre: nombreR, celular: b.celular || bono0.celular || "", email: b.email || bono0.email || "", fecha_visita: fecha,
        adultos, ninos, menores, motivo: `Cortesía 100% · ${bono0.entidad}`, acepta_datos: true,
      }, "cortesia", s.nombre);
      d.autorizado_por = bono0.cargado_por ?? s.nombre;
      d.prueba = s.prueba;
      if (!/^3\d{9}$/.test(d.celular)) d.celular = "";   // sin celular: la entrada se imprime / se muestra
      const v = validar(d);
      const r = v ? { error: v.error } : await guardarCompra(d);
      if (!r.compra) {
        await db().rpc("liberar_bono", { p_id: bono0.id });
        return json({ error: r.error ?? "No se pudo redimir" }, 400);
      }
      await db().from("cortesia_bonos").update({ compra_id: r.compra.id, cedula: bono0.cedula ?? cedulaR, nombre: bono0.nombre ?? nombreR }).eq("id", bono0.id);

      let ingreso = null;
      if (ingresar) {
        const { data } = await db().rpc("validar_grupo", { p_codigo: r.compra.codigo, p_puerta: s.nombre, p_prueba: s.prueba });
        ingreso = data;
      }
      const envio = d.celular || d.email ? await notificarCompra(r.compra.id, origenPublico(req)) : { whatsapp: "sin celular" };
      return json({ ok: true, compra: r.compra, ingreso, envio });
    }
    return json({ error: "Acción inválida" }, 400);
  } catch (e) { return json({ error: explicar(e) }, 500); }
}
