import QRCode from "qrcode";
import { db, conTokens, CompraDB } from "./db";
import { enviarCorreo, correoConfig, plantillaCorreo, esc, emailValido } from "./correo";
import { enviarPlantillaWhatsApp, plantillaCortesia, whatsappConfig } from "./whatsapp";
import { fechaLarga, pesos, precios } from "./config";
import { NOMBRE_METODO } from "./cierre";

export type ResultadoEnvio = { correo: string; whatsapp: string };

/** Detalle del recibo con valores: "2 adultos × $40.000 = $80.000 · 1 niño (6-14) × $20.000 = $20.000" */
export function detalleRecibo(c: { canal?: string; motivo?: string | null; adultos: number; ninos: number; menores: number; boletas?: { tipo: string; precio: number }[] }) {
  if (c.canal === "cortesia") return `Cortesía sin costo · ${grupoTexto(c)}`;
  const p = precios();
  // Suma los precios reales de cada boleta (incluye cortesía 50% y descuento por grupo)
  const suma = (tipo: string, n: number, def: number) => {
    const bs = c.boletas?.filter((b) => b.tipo === tipo);
    return bs && bs.length ? bs.reduce((a, b) => a + b.precio, 0) : n * def;
  };
  const partes: string[] = [];
  if (c.adultos) partes.push(`${c.adultos} adulto${c.adultos > 1 ? "s" : ""} ${pesos(suma("adulto", c.adultos, p.adulto))}`);
  if (c.ninos) partes.push(`${c.ninos} niño${c.ninos > 1 ? "s" : ""} ${pesos(suma("nino", c.ninos, p.nino))}`);
  if (c.menores) partes.push(`${c.menores} menor${c.menores > 1 ? "es" : ""} de 6 gratis`);
  const extra = (c.motivo ?? "").split(" · ").filter((m) => /Descuento grupo|Cortesía 50%/.test(m));
  return [...partes, ...extra].join(" · ");
}


function grupoTexto(c: { adultos: number; ninos: number; menores: number }) {
  return [
    c.adultos ? `${c.adultos} adulto${c.adultos > 1 ? "s" : ""}` : "",
    c.ninos ? `${c.ninos} niño${c.ninos > 1 ? "s" : ""} (6-14)` : "",
    c.menores ? `${c.menores} menor${c.menores > 1 ? "es" : ""} de 6` : "",
  ].filter(Boolean).join(", ");
}

export function origenPublico(req: Request) {
  return process.env.PUBLIC_URL?.trim().replace(/\/$/, "") || new URL(req.url).origin;
}

/**
 * Envía la entrada (QR de grupo) por correo y/o WhatsApp, si están configurados.
 * Nunca lanza error: una falla de envío no debe tumbar una venta.
 */
export async function notificarCompra(compraId: number, origen: string): Promise<ResultadoEnvio> {
  const res: ResultadoEnvio = { correo: "no configurado", whatsapp: "no configurado" };
  try {
    const { data } = await db().from("compras").select("*, boletas(*)").eq("id", compraId).single();
    if (!data) return res;
    const c = await conTokens(data as CompraDB);
    if (c.anulada || c.estado_pago !== "pagado" || !c.qr) return { correo: "no aplica", whatsapp: "no aplica" };
    const enlace = `${origen}/c/${c.token}`;
    const imagenUrl = `${origen}/api/qr/${c.token}`;
    const grupo = grupoTexto(c);
    const n = c.adultos + c.ninos + c.menores;

    // ---- Correo ----
    if (correoConfig().activo) {
      if (!emailValido(c.email)) res.correo = "sin correo";
      else if (c.email_enviado_at) res.correo = "ya enviado";
      else {
        const png = await QRCode.toBuffer(c.qr, { width: 640, margin: 2, errorCorrectionLevel: "M" });
        const html = plantillaCorreo(c.canal === "cortesia" ? "Tu cortesía" : "Tu entrada", `
          <p>Hola <b>${esc(c.nombre.split(" ")[0])}</b>${c.canal === "cortesia" ? ", tienes una <b>cortesía</b> para visitarnos." : ", ¡gracias por tu compra!"}</p>
          <p>📅 <b>${esc(fechaLarga(c.fecha_visita))}</b><br>👨‍👩‍👧 ${n > 1 ? `Grupo de <b>${n} personas</b>` : "<b>1 persona</b>"}: ${esc(grupo)}
          ${c.canal === "cortesia" ? "" : `<br>💳 Total: <b>${esc(pesos(c.total))}</b>`}</p>
          <div style="background:#fff;border-radius:12px;padding:12px;width:260px;margin:16px auto"><img src="${esc(imagenUrl)}" width="260" height="260" alt="Código QR" style="display:block"></div>
          <p style="text-align:center"><a href="${esc(enlace)}" style="background:#e8b33a;color:#1a1205;padding:12px 20px;border-radius:10px;text-decoration:none;font-weight:bold">Ver mi entrada</a></p>
          <p style="font-size:13px;color:#a9b0cc">Muestra el QR en la entrada (desde el celular o impreso).${n > 1 ? " Todo el grupo entra junto con un solo escaneo." : ""}
          Sirve una sola vez y solo para la fecha indicada. El QR también va adjunto a este correo.</p>`);
        const r = await enviarCorreo({
          para: [c.email!], asunto: `🎄 Tu entrada · Pesebre Tenjo · ${fechaLarga(c.fecha_visita)}`, html,
          adjuntos: [{ filename: `entrada-pesebre-${c.id}.png`, content: png.toString("base64") }],
        });
        res.correo = r.ok ? "enviado" : `error: ${r.error}`;
        if (r.ok) await db().from("compras").update({ email_enviado_at: new Date().toISOString() }).eq("id", c.id);
      }
    }

    // ---- WhatsApp automático ----
    if (whatsappConfig().activo) {
      if (c.whatsapp_enviado_at) res.whatsapp = "ya enviado";
      else if (!/^3\d{9}$/.test(c.celular ?? "")) res.whatsapp = "sin celular";
      else {
        const r = await enviarPlantillaWhatsApp({
          celular: c.celular, imagenUrl, nombre: c.nombre.split(" ")[0], fecha: fechaLarga(c.fecha_visita), grupo, enlace,
          detalle: detalleRecibo(c), total: c.canal === "cortesia" ? "$0" : pesos(c.total),
          metodo: NOMBRE_METODO[c.metodo_pago] ?? c.metodo_pago, recibo: String(c.id),
        });
        res.whatsapp = r.ok ? "enviado" : `error: ${r.error}`;
        if (r.ok) await db().from("compras").update({ whatsapp_enviado_at: new Date().toISOString() }).eq("id", c.id);
      }
    }
  } catch (e) {
    res.correo = res.correo === "no configurado" ? res.correo : `error: ${String((e as Error).message ?? e)}`;
  }
  return res;
}

/**
 * Envía una CORTESÍA (bono con código) por WhatsApp y/o correo.
 * WhatsApp usa la misma plantilla aprobada de las entradas: el detalle dice "CORTESÍA" y el total $0.
 */
export async function notificarCortesia(b: { codigo: string; entidad: string; porcentaje: number; personas: number },
  qr: string, origen: string, para: { nombre: string; celular?: string | null; email?: string | null }): Promise<ResultadoEnvio> {
  const res: ResultadoEnvio = { correo: "no configurado", whatsapp: "no configurado" };
  const enlace = `${origen}/cortesia/${qr}`;
  const imagenUrl = `${origen}/api/qr-cortesia/${qr}.png`;
  const que = b.porcentaje === 100 ? `entrada gratis para ${b.personas} persona${b.personas > 1 ? "s" : ""}` : (b.personas > 1 ? `${b.personas} entradas a mitad de precio` : "una entrada a mitad de precio");
  const detalle = `CORTESÍA ${b.porcentaje}% · ${que} · ${b.entidad}`;

  if (whatsappConfig().activo) {
    if (!para.celular || !/^3\d{9}$/.test(para.celular)) res.whatsapp = "sin celular";
    else {
      const r = await enviarPlantillaWhatsApp({
        celular: para.celular, imagenUrl, nombre: para.nombre.split(" ")[0] || "invitado",
        fecha: "cualquier día del 4 dic al 3 ene", grupo: detalle, enlace,
        detalle, total: "$0", metodo: "Cortesía", recibo: `cortesía ${b.codigo}`,
        // Plantilla propia de cortesía (título «CORTESÍA»): {{1}} nombre · {{2}} qué incluye · {{3}} entidad · {{4}} número · {{5}} enlace
        ...(plantillaCortesia() ? { plantilla: plantillaCortesia(), parametros: [para.nombre.split(" ")[0] || "invitado", que, b.entidad, b.codigo, enlace] } : {}),
      });
      res.whatsapp = r.ok ? "enviado" : `error: ${r.error}`;
    }
  }
  if (correoConfig().activo) {
    if (!para.email || !emailValido(para.email)) res.correo = "sin correo";
    else {
      try {
        const png = await QRCode.toBuffer(qr, { width: 480, margin: 2, errorCorrectionLevel: "M" });
        const html = plantillaCorreo("🎁 Tu cortesía", `
          <p>Hola ${esc(para.nombre)}, tienes una <b>CORTESÍA ${b.porcentaje}%</b> para El Gran Pesebre de Tenjo 2026: ${esc(que)} (${esc(b.entidad)}).</p>
          <p style="text-align:center"><img src="${imagenUrl}" width="240" height="240" alt="QR de la cortesía" style="background:#fff;padding:8px;border-radius:8px" /></p>
          <p style="text-align:center;font-size:22px;letter-spacing:3px"><b>N.° ${esc(b.codigo)}</b></p>
          <p>Válida una sola vez, cualquier día del evento (4 dic 2026 – 3 ene 2027). Muestra el QR ${b.porcentaje === 50 ? "en la taquilla" : "en la entrada"} o dicta el número.</p>
          <p><a href="${enlace}" style="color:#ffd97a">Ver mi cortesía</a></p>`);
        const r = await enviarCorreo({ para: [para.email], asunto: `🎁 Tu cortesía · El Gran Pesebre de Tenjo 2026`, html, adjuntos: [{ filename: `cortesia-${b.codigo}.png`, content: png.toString("base64") }] });
        res.correo = r.ok ? "enviado" : `error: ${r.error}`;
      } catch (e) { res.correo = `error: ${(e as Error).message}`; }
    }
  }
  return res;
}

/** Varias cortesías para UNA persona: un solo mensaje (Meta limita los mensajes de marketing por persona). */
export async function notificarCortesias(bonos: { codigo: string; entidad: string; porcentaje: number; personas: number }[],
  enlace: string, origen: string, para: { nombre: string; celular?: string | null; email?: string | null }): Promise<ResultadoEnvio> {
  const res: ResultadoEnvio = { correo: "no configurado", whatsapp: "no configurado" };
  const n = bonos.length;
  const personas = bonos.reduce((a, b) => a + (b.porcentaje === 100 ? b.personas : 0), 0);
  const medias = bonos.filter((b) => b.porcentaje === 50).reduce((a, b) => a + b.personas, 0);
  const que = [personas ? `${n > 1 ? `${n} cortesías · ` : ""}entrada gratis para ${personas} persona${personas > 1 ? "s" : ""}` : "",
    medias ? `${medias} entrada${medias > 1 ? "s" : ""} a mitad de precio` : ""].filter(Boolean).join(" y ");
  const entidad = Array.from(new Set(bonos.map((b) => b.entidad))).join(", ");
  const numeros = bonos.map((b) => b.codigo).join(", ");
  const detalle = `CORTESÍAS · ${que} · ${entidad}`;
  if (whatsappConfig().activo) {
    if (!para.celular || !/^3\d{9}$/.test(para.celular)) res.whatsapp = "sin celular";
    else {
      const nombre = para.nombre.split(" ")[0] || "invitado";
      const r = await enviarPlantillaWhatsApp({
        celular: para.celular, imagenUrl: `${origen}/logo.png`, nombre,
        fecha: "cualquier día del 4 dic al 3 ene", grupo: detalle, enlace,
        detalle, total: "$0", metodo: "Cortesía", recibo: `cortesías ${numeros}`,
        ...(plantillaCortesia() ? { plantilla: plantillaCortesia(), parametros: [nombre, que, entidad, numeros, enlace] } : {}),
      });
      res.whatsapp = r.ok ? "enviado" : `error: ${r.error}`;
    }
  }
  if (correoConfig().activo) {
    if (!para.email || !emailValido(para.email)) res.correo = "sin correo";
    else {
      const html = plantillaCorreo("🎁 Tus cortesías", `
        <p>Hola ${esc(para.nombre)}, tienes <b>${n} cortesía${n > 1 ? "s" : ""}</b> para El Gran Pesebre de Tenjo 2026: ${esc(que)} (${esc(entidad)}).</p>
        <p style="text-align:center;font-size:18px;letter-spacing:2px"><b>N.° ${esc(numeros)}</b></p>
        <p>Cada QR es válido una sola vez, cualquier día del evento (4 dic 2026 – 3 ene 2027).</p>
        <p><a href="${enlace}" style="color:#ffd97a">Ver mis cortesías (todos los QR)</a></p>`);
      const r = await enviarCorreo({ para: [para.email], asunto: `🎁 Tus cortesías · El Gran Pesebre de Tenjo 2026`, html });
      res.correo = r.ok ? "enviado" : `error: ${r.error}`;
    }
  }
  return res;
}
