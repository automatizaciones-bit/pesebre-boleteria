"use client";
import { useEffect, useMemo, useState } from "react";

type Grupo = { entidad: string; porcentaje: number; cargadas: number; redimidas: number; pendientes: number; anuladas: number; personas: number; personas_redimidas: number };
type Lote = { lote: string; entidad: string; porcentaje: number; cantidad: number; pendientes: number; creado: string };
type Bono = { id: number; codigo: string | null; qr: string | null; cedula: string | null; nombre: string | null; celular: string | null; entidad: string; porcentaje: number; personas: number; estado: string; redimida_at: string | null; redimida_por: string | null; redimida_en: string | null };
type Fila = { cedula: string; nombre: string; celular: string; entidad: string; porcentaje: string; personas: string };

const cuando = (s: string | null) => (s ? new Date(s).toLocaleString("es-CO", { timeZone: "America/Bogota", dateStyle: "short", timeStyle: "short" }) : "");

/**
 * Lee lo pegado desde Excel. Columnas (en este orden): cédula · nombre · celular · entidad · porcentaje (100/50) · personas.
 * Acepta tabulador (copiar de Excel), punto y coma o coma. Ignora el encabezado si lo traen.
 */
function leerPegado(t: string, entidadDef: string, pctDef: string): Fila[] {
  return t.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
    .map((l) => l.split(l.includes("\t") ? "\t" : l.includes(";") ? ";" : ","))
    .filter((c) => /\d{5,}/.test((c[0] ?? "").replace(/\D/g, "")))
    .map((c) => ({
      cedula: (c[0] ?? "").replace(/\D/g, ""), nombre: (c[1] ?? "").trim(), celular: (c[2] ?? "").replace(/\D/g, ""),
      entidad: (c[3] ?? "").trim() || entidadDef, porcentaje: (c[4] ?? "").replace(/\D/g, "") || pctDef, personas: (c[5] ?? "").replace(/\D/g, "") || "1",
    }));
}

export default function Bonos({ esAdmin = true }: { esAdmin?: boolean }) {
  const [datos, setDatos] = useState<{ bonos: Bono[]; grupos: Grupo[]; lotes: Lote[] } | null>(null);
  const [gen, setGen] = useState({ cantidad: "10", entidad: "", porcentaje: "100", personas: "1" });
  const [cap, setCap] = useState(false);
  const [pegado, setPegado] = useState("");
  const [entidad, setEntidad] = useState("");
  const [pct, setPct] = useState("100");
  const [msg, setMsg] = useState<{ ok: boolean; txt: string; errores?: { fila: number; error: string }[] } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [filtro, setFiltro] = useState("");
  const [uno, setUno] = useState<Fila>({ cedula: "", nombre: "", celular: "", entidad: "", porcentaje: "100", personas: "1" });

  const cargar = () => fetch(`/api/bonos?lista=1${cap ? "&prueba=1" : ""}`, { cache: "no-store" }).then((r) => r.json()).then((d) => !d.error && setDatos(d));
  useEffect(() => { cargar(); }, [cap]); // eslint-disable-line react-hooks/exhaustive-deps

  const filas = useMemo(() => leerPegado(pegado, entidad.trim(), pct), [pegado, entidad, pct]);

  const subir = async (lista: Fila[]) => {
    setOcupado(true); setMsg(null);
    const r = await fetch("/api/bonos", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ accion: "cargar", filas: lista, prueba: cap }) });
    const d = await r.json().catch(() => ({}));
    setOcupado(false);
    if (!r.ok) { setMsg({ ok: false, txt: d.error || "Error", errores: d.errores }); return false; }
    setMsg({ ok: !d.aviso, txt: `✅ ${d.cargadas} cortesía(s) cargadas.${d.aviso ? " " + d.aviso : ""}` });
    cargar();
    return true;
  };

  const anular = async (b: Bono) => {
    const motivo = prompt(`¿Anular la cortesía de ${b.nombre}? Escribe el motivo:`);
    if (!motivo) return;
    const r = await fetch("/api/bonos", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ accion: "anular", id: b.id, motivo }) });
    const d = await r.json().catch(() => ({}));
    setMsg(r.ok ? { ok: true, txt: "Cortesía anulada" } : { ok: false, txt: d.error || "Error" });
    cargar();
  };

  const f = filtro.toLowerCase(), fd = filtro.replace(/\D/g, "") || "~";
  const visibles = (datos?.bonos ?? []).filter((b) => !filtro || (b.codigo ?? "").includes(fd) || (b.cedula ?? "").includes(fd) || (b.nombre ?? "").toLowerCase().includes(f) || b.entidad.toLowerCase().includes(f));

  const generar = async () => {
    setOcupado(true); setMsg(null);
    const r = await fetch("/api/bonos", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ accion: "generar", ...gen, prueba: cap }) });
    const d = await r.json().catch(() => ({}));
    setOcupado(false);
    if (!r.ok) { setMsg({ ok: false, txt: d.error || "Error" }); return; }
    setMsg({ ok: true, txt: `✅ ${d.creados} cortesías generadas con su número y QR.` });
    cargar();
    window.open(`/taquilla/cortesias/lote/${encodeURIComponent(d.lote)}`, "_blank");
  };

  return (
    <section className="tarjeta" style={{ marginBottom: 20 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <h2 style={{ margin: 0 }}>🎟️ Cortesías por cédula (sin fecha)</h2>
        {esAdmin && <label style={{ display: "flex", gap: 6, alignItems: "center" }}>
          <input type="checkbox" style={{ width: "auto" }} checked={cap} onChange={(e) => setCap(e.target.checked)} /> 🧪 de capacitación
        </label>}
      </div>
      <p className="suave">
        Se cargan con la cédula de la persona y se redimen <b>el día que llegue</b>, una sola vez:
        <br />· <b>100%</b>: entran gratis las personas autorizadas. Se redime en <b>portería</b> (botón «🎁 Cortesía por cédula») o en taquilla.
        <br />· <b>50%</b>: una entrada a mitad de precio. Se aplica en <b>taquilla</b> al hacer la venta (aparece al escribir la cédula).
      </p>
      {cap && <div className="franja-capacitacion" style={{ position: "static", borderRadius: 8, marginBottom: 10 }}>Estás cargando/viendo cortesías de CAPACITACIÓN (sólo sirven a los usuarios de práctica).</div>}
      {msg && <div className={msg.ok ? "aviso" : "error"} style={{ marginBottom: 10 }}>{msg.txt}
        {msg.errores && <ul style={{ margin: "6px 0 0" }}>{msg.errores.slice(0, 15).map((e) => <li key={e.fila}>Fila {e.fila}: {e.error}</li>)}</ul>}</div>}

      {/* Generar con código y QR */}
      <div className="tarjeta" style={{ background: "#ffffff08", marginBottom: 14 }}>
        <h3 style={{ marginTop: 0 }}>✨ Generar cortesías con número y QR</h3>
        <p className="suave" style={{ marginTop: -6 }}>Cada una queda con un número único de 8 dígitos y su QR. Se imprimen como tarjetas o se mandan por WhatsApp. Al llegar, se escanea o se digita el número y se registra el nombre y la cédula de quien la usa.</p>
        <div className="fila">
          <div><label>Cantidad</label><input inputMode="numeric" value={gen.cantidad} onChange={(e) => setGen({ ...gen, cantidad: e.target.value.replace(/\D/g, "").slice(0, 3) })} /></div>
          <div><label>Entidad / para quién</label><input value={gen.entidad} onChange={(e) => setGen({ ...gen, entidad: e.target.value })} placeholder="Ej: Alcaldía de Tenjo" /></div>
        </div>
        <div className="fila">
          <div><label>Tipo</label><select value={gen.porcentaje} onChange={(e) => setGen({ ...gen, porcentaje: e.target.value })}><option value="100">100% (gratis)</option><option value="50">50% (media entrada) — se cobra en la venta</option></select></div>
          <div><label>Personas por cortesía (grupo / familia, 1 solo QR)</label><input inputMode="numeric" value={gen.personas} onChange={(e) => setGen({ ...gen, personas: e.target.value.replace(/\D/g, "").slice(0, 2) })} /></div>
        </div>
        {!esAdmin && gen.porcentaje === "50" ? (
          <div className="aviso" style={{ marginTop: 10 }}>
            <b>La cortesía del 50% se COBRA como una venta.</b> El cliente paga su media entrada y recibe <b>un solo QR para todo el grupo</b>; así la plata queda en la caja y en el informe del día.
            <div style={{ marginTop: 8 }}>
              <a className="btn" href={`/taquilla?mitad=${Math.max(1, Math.min(30, Number(gen.personas) || 1))}`}>💵 Ya paga: cobrar venta con 50% para {Math.max(1, Math.min(30, Number(gen.personas) || 1))} persona(s)</a>
              <div className="suave" style={{ marginTop: 4 }}>Abre Nueva venta: pones cédula, celular y nombre, cobras, y al vender se genera el QR del grupo y le llega por WhatsApp.</div>
            </div>
            <div style={{ marginTop: 12, paddingTop: 10, borderTop: "1px solid rgba(255,255,255,.15)" }}>
              <b>¿Paga cuando llegue?</b> Crea el vale y envíaselo. <b>Cuando llegue</b>, digitan el número del vale en «🎁 N.° de cortesía» → «Aplicar a esta venta» y se cobra ahí.
              <div style={{ marginTop: 6 }}>
                <button type="button" className="btn sec" disabled={ocupado || !(Number(gen.cantidad) >= 1) || gen.entidad.trim().length < 2} onClick={generar}>
                  Crear {gen.cantidad || 0} vale(s) del 50% para enviar
                </button>
                {gen.entidad.trim().length < 2 && <span className="suave"> · escribe la entidad / para quién</span>}
              </div>
            </div>
          </div>
        ) : (
          <button className="btn" style={{ marginTop: 10 }} disabled={ocupado || !(Number(gen.cantidad) >= 1) || gen.entidad.trim().length < 2} onClick={generar}>
            Generar {gen.cantidad || 0} cortesía(s)
          </button>
        )}
        {datos && datos.lotes.length > 0 && (
          <table className="grupo-tabla" style={{ width: "100%", marginTop: 12 }}>
            <thead><tr><th style={{ textAlign: "left" }}>Lote</th><th style={{ textAlign: "left" }}>Entidad</th><th>%</th><th>Cantidad</th><th>Sin usar</th><th></th></tr></thead>
            <tbody>{datos.lotes.map((l) => (
              <tr key={l.lote}><td>{cuando(l.creado)}</td><td>{l.entidad}</td><td style={{ textAlign: "center" }}>{l.porcentaje}%</td><td style={{ textAlign: "center" }}>{l.cantidad}</td><td style={{ textAlign: "center" }}>{l.pendientes}</td>
                <td><a className="btn sec chico" target="_blank" rel="noreferrer" href={`/taquilla/cortesias/lote/${encodeURIComponent(l.lote)}`}>Ver · imprimir · WhatsApp</a></td></tr>
            ))}</tbody>
          </table>
        )}
      </div>

      {/* Resumen por entidad */}
      {datos && datos.grupos.length > 0 && (
        <table className="grupo-tabla" style={{ width: "100%", marginBottom: 14 }}>
          <thead><tr><th style={{ textAlign: "left" }}>Entidad</th><th>%</th><th>Cargadas</th><th>Redimidas</th><th>Pendientes</th><th>Personas (usadas/total)</th></tr></thead>
          <tbody>{datos.grupos.map((g) => (
            <tr key={g.entidad + g.porcentaje}><td>{g.entidad}</td><td style={{ textAlign: "center" }}>{g.porcentaje}%</td><td style={{ textAlign: "center" }}>{g.cargadas}{g.anuladas ? ` (${g.anuladas} anul.)` : ""}</td>
              <td style={{ textAlign: "center" }}>{g.redimidas}</td><td style={{ textAlign: "center" }}><b>{g.pendientes}</b></td><td style={{ textAlign: "center" }}>{g.personas_redimidas}/{g.personas}</td></tr>
          ))}</tbody>
        </table>
      )}

      <details>
        <summary style={{ cursor: "pointer", fontWeight: 700 }}>📋 Cargar lista por cédula desde Excel (opcional)</summary>
        <p className="suave">Copia las filas en Excel y pégalas aquí. Columnas en este orden: <b>cédula · nombre · celular · entidad · porcentaje (100 o 50) · personas</b>.
          Si una columna va vacía se usa lo que pongas abajo. En las del 50% las personas siempre son 1.</p>
        <div className="fila">
          <div><label>Entidad por defecto</label><input value={entidad} onChange={(e) => setEntidad(e.target.value)} placeholder="Ej: Alcaldía de Tenjo" /></div>
          <div><label>Porcentaje por defecto</label>
            <select value={pct} onChange={(e) => setPct(e.target.value)}><option value="100">100% (gratis)</option><option value="50">50% (media entrada)</option></select></div>
        </div>
        <textarea rows={6} value={pegado} onChange={(e) => setPegado(e.target.value)} placeholder={"1012345678\tAna Pérez\t3001234567\tAlcaldía\t100\t4\n79876543\tLuis Rojas\t\tPatrocinador X\t50"} style={{ width: "100%", fontFamily: "monospace" }} />
        {filas.length > 0 && (
          <>
            <p><b>{filas.length}</b> fila(s) leídas · {filas.filter((f) => f.porcentaje === "100").length} del 100% · {filas.filter((f) => f.porcentaje === "50").length} del 50%</p>
            <div style={{ maxHeight: 220, overflow: "auto" }}>
              <table className="grupo-tabla" style={{ width: "100%" }}><tbody>
                {filas.slice(0, 100).map((f, i) => <tr key={i}><td>{i + 1}</td><td>{f.cedula}</td><td>{f.nombre || <span style={{ color: "#ff9b9b" }}>¿nombre?</span>}</td><td>{f.celular}</td><td>{f.entidad || <span style={{ color: "#ff9b9b" }}>¿entidad?</span>}</td><td>{f.porcentaje}%</td><td>{f.porcentaje === "50" ? 1 : f.personas}</td></tr>)}
              </tbody></table>
            </div>
            <button className="btn" style={{ marginTop: 10 }} disabled={ocupado} onClick={async () => { if (await subir(filas)) setPegado(""); }}>Cargar {filas.length} cortesía(s)</button>
          </>
        )}
      </details>

      <details style={{ marginTop: 10 }}>
        <summary style={{ cursor: "pointer", fontWeight: 700 }}>➕ Agregar una sola por cédula (opcional)</summary>
        <div className="fila">
          <div><label>Cédula</label><input inputMode="numeric" value={uno.cedula} onChange={(e) => setUno({ ...uno, cedula: e.target.value.replace(/\D/g, "").slice(0, 12) })} /></div>
          <div><label>Nombre</label><input value={uno.nombre} onChange={(e) => setUno({ ...uno, nombre: e.target.value })} /></div>
        </div>
        <div className="fila">
          <div><label>Celular (opcional)</label><input inputMode="tel" value={uno.celular} onChange={(e) => setUno({ ...uno, celular: e.target.value.replace(/\D/g, "").slice(0, 10) })} /></div>
          <div><label>Entidad / quién la da</label><input value={uno.entidad} onChange={(e) => setUno({ ...uno, entidad: e.target.value })} /></div>
        </div>
        <div className="fila">
          <div><label>Tipo</label><select value={uno.porcentaje} onChange={(e) => setUno({ ...uno, porcentaje: e.target.value })}><option value="100">100% (gratis)</option><option value="50">50% (media entrada) — se cobra en la venta</option></select></div>
          <div><label>Personas</label><input inputMode="numeric" value={uno.personas} onChange={(e) => setUno({ ...uno, personas: e.target.value.replace(/\D/g, "").slice(0, 2) })} /></div>
        </div>
        <button className="btn" style={{ marginTop: 10 }} disabled={ocupado || uno.cedula.length < 5 || uno.nombre.trim().length < 3 || uno.entidad.trim().length < 2}
          onClick={async () => { if (await subir([uno])) setUno({ cedula: "", nombre: "", celular: "", entidad: uno.entidad, porcentaje: uno.porcentaje, personas: "1" }); }}>Agregar cortesía</button>
      </details>

      {/* Listado */}
      {datos && datos.bonos.length > 0 && (
        <div style={{ marginTop: 14 }}>
          <input value={filtro} onChange={(e) => setFiltro(e.target.value)} placeholder="Buscar por número, cédula, nombre o entidad" />
          <div style={{ maxHeight: 360, overflow: "auto", marginTop: 8 }}>
            <table className="grupo-tabla" style={{ width: "100%" }}>
              <thead><tr><th style={{ textAlign: "left" }}>Persona</th><th style={{ textAlign: "left" }}>Entidad</th><th>%</th><th>Pers.</th><th style={{ textAlign: "left" }}>Estado</th><th></th></tr></thead>
              <tbody>{visibles.slice(0, 300).map((b) => (
                <tr key={b.id}>
                  <td>{b.codigo && <><b style={{ letterSpacing: 1 }}>N.° {b.codigo}</b>{b.qr && <> · <a href={`/cortesia/${b.qr}`} target="_blank" rel="noreferrer">ver</a></>}<br /></>}{b.nombre ?? <span className="suave">(sin usar)</span>}{b.cedula && <><br /><span className="suave">{b.cedula}</span></>}</td><td>{b.entidad}</td><td style={{ textAlign: "center" }}>{b.porcentaje}%</td><td style={{ textAlign: "center" }}>{b.personas}</td>
                  <td>{b.estado === "pendiente" ? "⏳ pendiente" : b.estado === "redimida" ? `✅ ${cuando(b.redimida_at)} · ${b.redimida_por ?? ""}` : "✖ anulada"}</td>
                  <td>{esAdmin && b.estado === "pendiente" && <button className="btn sec chico" onClick={() => anular(b)}>Anular</button>}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}
