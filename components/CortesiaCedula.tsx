"use client";
import { useEffect, useState } from "react";
import type { Compra } from "./tipos";

export type Bono = {
  id: number; cedula: string; nombre: string; celular: string | null; entidad: string; porcentaje: 50 | 100;
  personas: number; estado: "pendiente" | "redimida" | "anulada"; redimida_at: string | null; redimida_por: string | null;
};

const cuando = (s: string | null) => (s ? new Date(s).toLocaleString("es-CO", { timeZone: "America/Bogota", dateStyle: "medium", timeStyle: "short" }) : "");

function Paso({ t, v, set, max }: { t: string; v: number; set: (n: number) => void; max: number }) {
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, margin: "4px 0" }}>
      <span>{t}</span>
      <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
        <button type="button" className="btn sec chico" onClick={() => set(Math.max(0, v - 1))}>−</button>
        <b style={{ minWidth: 24, textAlign: "center" }}>{v}</b>
        <button type="button" className="btn sec chico" disabled={max <= 0} onClick={() => set(v + 1)}>+</button>
      </span>
    </div>
  );
}

/**
 * Busca las cortesías de una cédula y permite redimirlas.
 *  · 100%: se redime aquí (en portería entran de una; en taquilla se entrega el QR).
 *  · 50%: sólo en taquilla, aplicándola a la venta (una entrada a mitad de precio).
 */
export default function CortesiaCedula({ modo, cedula, fecha, onRedimida, bono50, onBono50 }: {
  modo: "porteria" | "taquilla";
  cedula: string;
  fecha?: string;
  onRedimida: (r: { compra: Compra; ingreso?: Record<string, unknown> | null; envio?: Record<string, string> }) => void;
  bono50?: number | null;
  onBono50?: (b: Bono | null) => void;
}) {
  const [bonos, setBonos] = useState<Bono[] | null>(null);
  const [abierto, setAbierto] = useState<number | null>(null);
  const [cant, setCant] = useState({ adultos: 0, ninos: 0, menores: 0 });
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    setBonos(null); setError(""); setAbierto(null);
    if (cedula.length < 5) return;
    let vivo = true;
    fetch(`/api/bonos?cedula=${cedula}`, { cache: "no-store" }).then((r) => r.json()).then((d) => { if (vivo) setBonos(d.bonos ?? []); }).catch(() => {});
    return () => { vivo = false; };
  }, [cedula]);

  if (!bonos || bonos.length === 0) return modo === "porteria" && bonos ? <div className="aviso" style={{ marginTop: 10 }}>No hay cortesías para la cédula {cedula}.</div> : null;

  const redimir = async (b: Bono) => {
    setOcupado(true); setError("");
    const r = await fetch("/api/bonos", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ accion: "redimir", id: b.id, ...cant, ingresar: modo === "porteria", fecha_visita: fecha }),
    });
    const d = await r.json().catch(() => ({}));
    setOcupado(false);
    if (!r.ok) { setError(d.error || "No se pudo redimir"); return; }
    setBonos((bs) => bs?.map((x) => (x.id === b.id ? { ...x, estado: "redimida", redimida_at: new Date().toISOString() } : x)) ?? null);
    setAbierto(null);
    onRedimida(d);
  };

  return (
    <div className="tarjeta" style={{ marginTop: 10, borderColor: "#5ee28f", padding: 14 }}>
      <b>🎁 Cortesías de {bonos[0].nombre}</b>
      {bonos.map((b) => {
        const n = cant.adultos + cant.ninos + cant.menores;
        return (
          <div key={b.id} style={{ borderTop: "1px solid #ffffff22", marginTop: 8, paddingTop: 8 }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
              <span><b style={{ color: b.porcentaje === 100 ? "#5ee28f" : "var(--oro-claro)" }}>{b.porcentaje}%</b> · {b.entidad} · {b.porcentaje === 100 ? `${b.personas} persona${b.personas > 1 ? "s" : ""} gratis` : `${b.personas > 1 ? b.personas + " entradas" : "1 entrada"} a mitad de precio`}</span>
              {b.estado === "redimida" && <span style={{ color: "#ff9b9b" }}>YA USADA {cuando(b.redimida_at)}{b.redimida_por ? ` · ${b.redimida_por}` : ""}</span>}
              {b.estado === "anulada" && <span style={{ color: "#ff9b9b" }}>ANULADA</span>}
            </div>
            {b.estado === "pendiente" && b.porcentaje === 100 && (abierto === b.id ? (
              <div style={{ marginTop: 8 }}>
                <Paso t="Adultos" v={cant.adultos} set={(v) => setCant({ ...cant, adultos: v })} max={b.personas - n} />
                <Paso t="Niños 6–14" v={cant.ninos} set={(v) => setCant({ ...cant, ninos: v })} max={b.personas - n} />
                <Paso t="Menores de 6" v={cant.menores} set={(v) => setCant({ ...cant, menores: v })} max={b.personas - n} />
                <p className="suave" style={{ margin: "6px 0" }}>{n} de {b.personas}. Si vienen menos, la cortesía igual queda usada.</p>
                <button type="button" className="btn" disabled={ocupado || n < 1 || n > b.personas} onClick={() => redimir(b)}>
                  {modo === "porteria" ? `✅ Redimir e ingresar (${n})` : `🎁 Redimir y generar entrada (${n})`}
                </button>{" "}
                <button type="button" className="btn sec chico" onClick={() => setAbierto(null)}>Cancelar</button>
              </div>
            ) : (
              <button type="button" className="btn chico" style={{ marginTop: 6 }} onClick={() => { setAbierto(b.id); setCant({ adultos: b.personas, ninos: 0, menores: 0 }); setError(""); }}>Redimir cortesía 100%</button>
            ))}
            {b.estado === "pendiente" && b.porcentaje === 50 && (modo === "porteria" ? (
              <div className="aviso" style={{ marginTop: 6 }}>Debe pasar por <b>taquilla</b>: paga media entrada.</div>
            ) : (
              <label style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 6 }}>
                <input type="checkbox" style={{ width: "auto" }} checked={bono50 === b.id} onChange={(e) => onBono50?.(e.target.checked ? b : null)} />
                Aplicar a esta venta: <b>una entrada a mitad de precio</b>
              </label>
            ))}
          </div>
        );
      })}
      {error && <div className="error" style={{ marginTop: 8 }}>{error}</div>}
    </div>
  );
}
