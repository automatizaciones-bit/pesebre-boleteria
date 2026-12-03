"use client";
import { useEffect, useMemo, useState } from "react";

type Grupo = { entidad: string; porcentaje: number; cargadas: number; redimidas: number; pendientes: number; anuladas: number; personas: number; personas_redimidas: number };
type Bono = { id: number; cedula: string; nombre: string; celular: string | null; entidad: string; porcentaje: number; personas: number; estado: string; redimida_at: string | null; redimida_por: string | null; redimida_en: string | null };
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
  const [datos, setDatos] = useState<{ bonos: Bono[]; grupos: Grupo[] } | null>(null);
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

  const visibles = (datos?.bonos ?? []).filter((b) => !filtro || b.cedula.includes(filtro.replace(/\D/g, "") || "~") || b.nombre.toLowerCase().includes(filtro.toLowerCase()) || b.entidad.toLowerCase().includes(filtro.toLowerCase()));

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
        <summary style={{ cursor: "pointer", fontWeight: 700 }}>📋 Cargar lista desde Excel</summary>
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
        <summary style={{ cursor: "pointer", fontWeight: 700 }}>➕ Agregar una sola</summary>
        <div className="fila">
          <div><label>Cédula</label><input inputMode="numeric" value={uno.cedula} onChange={(e) => setUno({ ...uno, cedula: e.target.value.replace(/\D/g, "").slice(0, 12) })} /></div>
          <div><label>Nombre</label><input value={uno.nombre} onChange={(e) => setUno({ ...uno, nombre: e.target.value })} /></div>
        </div>
        <div className="fila">
          <div><label>Celular (opcional)</label><input inputMode="tel" value={uno.celular} onChange={(e) => setUno({ ...uno, celular: e.target.value.replace(/\D/g, "").slice(0, 10) })} /></div>
          <div><label>Entidad / quién la da</label><input value={uno.entidad} onChange={(e) => setUno({ ...uno, entidad: e.target.value })} /></div>
        </div>
        <div className="fila">
          <div><label>Tipo</label><select value={uno.porcentaje} onChange={(e) => setUno({ ...uno, porcentaje: e.target.value })}><option value="100">100% (gratis)</option><option value="50">50% (media entrada)</option></select></div>
          <div><label>Personas</label><input inputMode="numeric" disabled={uno.porcentaje === "50"} value={uno.porcentaje === "50" ? "1" : uno.personas} onChange={(e) => setUno({ ...uno, personas: e.target.value.replace(/\D/g, "").slice(0, 2) })} /></div>
        </div>
        <button className="btn" style={{ marginTop: 10 }} disabled={ocupado || uno.cedula.length < 5 || uno.nombre.trim().length < 3 || uno.entidad.trim().length < 2}
          onClick={async () => { if (await subir([uno])) setUno({ cedula: "", nombre: "", celular: "", entidad: uno.entidad, porcentaje: uno.porcentaje, personas: "1" }); }}>Agregar cortesía</button>
      </details>

      {/* Listado */}
      {datos && datos.bonos.length > 0 && (
        <div style={{ marginTop: 14 }}>
          <input value={filtro} onChange={(e) => setFiltro(e.target.value)} placeholder="Buscar por cédula, nombre o entidad" />
          <div style={{ maxHeight: 360, overflow: "auto", marginTop: 8 }}>
            <table className="grupo-tabla" style={{ width: "100%" }}>
              <thead><tr><th style={{ textAlign: "left" }}>Persona</th><th style={{ textAlign: "left" }}>Entidad</th><th>%</th><th>Pers.</th><th style={{ textAlign: "left" }}>Estado</th><th></th></tr></thead>
              <tbody>{visibles.slice(0, 300).map((b) => (
                <tr key={b.id}>
                  <td>{b.nombre}<br /><span className="suave">{b.cedula}</span></td><td>{b.entidad}</td><td style={{ textAlign: "center" }}>{b.porcentaje}%</td><td style={{ textAlign: "center" }}>{b.personas}</td>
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
