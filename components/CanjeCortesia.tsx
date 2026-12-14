"use client";
import { useState } from "react";
import type { Compra } from "./tipos";

export type BonoCodigo = {
  id: number; codigo: string | null; entidad: string; porcentaje: 50 | 100; personas: number;
  estado: "pendiente" | "redimida" | "anulada"; redimida_at: string | null; redimida_por: string | null;
  nombre: string | null; cedula: string | null; notas?: string | null;
  reutilizable?: boolean; usos?: number; max_usos?: number | null;
};

const cuando = (s: string | null) => (s ? new Date(s).toLocaleString("es-CO", { timeZone: "America/Bogota", dateStyle: "medium", timeStyle: "short" }) : "");

function Paso({ t, v, set, puedeSumar }: { t: string; v: number; set: (n: number) => void; puedeSumar: boolean }) {
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, margin: "4px 0" }}>
      <span>{t}</span>
      <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
        <button type="button" className="btn sec chico" onClick={() => set(Math.max(0, v - 1))}>−</button>
        <b style={{ minWidth: 24, textAlign: "center" }}>{v}</b>
        <button type="button" className="btn sec chico" disabled={!puedeSumar} onClick={() => set(v + 1)}>+</button>
      </span>
    </div>
  );
}

/**
 * Canje de una cortesía con código (escaneada o digitada).
 *  · Pide nombre y cédula de quien la usa: SOLO como registro, no se comprueba que sea el dueño.
 *  · 100%: en portería entran de una; en taquilla se genera la entrada con QR.
 *  · 50%: sólo en taquilla, se aplica a la venta.
 */
export default function CanjeCortesia({ bono, modo, fecha, onRedimida, onCerrar, onAplicar50 }: {
  bono: BonoCodigo; modo: "porteria" | "taquilla"; fecha?: string;
  onRedimida: (r: { compra: Compra; ingreso?: Record<string, unknown> | null; envio?: Record<string, string> }) => void;
  onCerrar: () => void;
  onAplicar50?: (b: BonoCodigo) => void;
}) {
  const conv = !!bono.reutilizable;   // convenio: se usa varias veces, cada grupo con su propia cédula
  const [nombre, setNombre] = useState(conv ? "" : bono.nombre ?? "");
  const [cedula, setCedula] = useState(conv ? "" : bono.cedula ?? "");
  const [celular, setCelular] = useState("");
  const [email, setEmail] = useState("");
  const esNino = /niño/i.test(bono.notas ?? "");
  const [cant, setCant] = useState(esNino ? { adultos: 0, ninos: bono.personas, menores: 0 } : { adultos: bono.personas, ninos: 0, menores: 0 });
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const n = cant.adultos + cant.ninos + cant.menores;
  const datosOk = nombre.trim().length >= 3 && cedula.length >= 5;

  const redimir = async () => {
    setOcupado(true); setError("");
    const r = await fetch("/api/bonos", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ accion: "redimir", id: bono.id, nombre, cedula, celular, email, ...cant, ingresar: modo === "porteria", fecha_visita: fecha }),
    });
    const d = await r.json().catch(() => ({}));
    setOcupado(false);
    if (!r.ok) { setError(d.error || "No se pudo redimir"); return; }
    onRedimida(d);
  };

  const color = bono.estado !== "pendiente" ? "#ff6b6b" : bono.porcentaje === 100 ? "#5ee28f" : "#f3c35b";
  return (
    <div className="tarjeta" style={{ marginTop: 12, borderColor: color, borderWidth: 2 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "start", gap: 8 }}>
        <div>
          <div className="suave">Cortesía N.° <b style={{ letterSpacing: 2 }}>{bono.codigo ?? bono.id}</b></div>
          <div style={{ fontSize: "1.5rem", fontWeight: 800, color }}>{bono.porcentaje}% · {bono.porcentaje === 100 ? `${bono.personas} persona${bono.personas > 1 ? "s" : ""} gratis` : `${bono.personas > 1 ? bono.personas + " entradas" : "1 entrada"} a mitad de precio`}</div>
          <div>{bono.entidad}</div>
          {conv && <div className="aviso" style={{ marginTop: 6 }}>🤝 <b>CONVENIO</b>: este QR se usa varias veces, hasta {bono.personas} personas por grupo. Ingresos hasta ahora: <b>{bono.usos ?? 0}{bono.max_usos ? ` de ${bono.max_usos}` : ""}</b>. Pide la cédula de quien viene (cada cédula entra una sola vez).</div>}
        </div>
        <button type="button" className="btn sec chico" onClick={onCerrar}>✕</button>
      </div>

      {bono.estado === "redimida" && (
        <div className="error" style={{ marginTop: 10, fontSize: "1.15rem" }}>
          ✖ YA FUE USADA {cuando(bono.redimida_at)}{bono.redimida_por ? ` · ${bono.redimida_por}` : ""}{bono.nombre ? ` · la usó ${bono.nombre} (${bono.cedula ?? "—"})` : ""}
        </div>
      )}
      {bono.estado === "anulada" && <div className="error" style={{ marginTop: 10, fontSize: "1.15rem" }}>✖ CORTESÍA ANULADA{bono.notas ? ` · ${bono.notas}` : ""}</div>}

      {bono.estado === "pendiente" && bono.porcentaje === 50 && modo === "porteria" && (
        <div className="aviso" style={{ marginTop: 10, fontSize: "1.1rem" }}>Esta cortesía es del <b>50%</b>: debe pasar por <b>taquilla</b> a pagar media entrada.</div>
      )}
      {bono.estado === "pendiente" && bono.porcentaje === 50 && modo === "taquilla" && (
        <div style={{ marginTop: 10 }}>
          <p className="suave" style={{ marginTop: 0 }}>Se aplica a la venta que estás haciendo: {bono.personas > 1 ? `${bono.personas} entradas del grupo quedan` : "una entrada queda"} a mitad de precio (primero adultos, luego niños). Pon en la venta a todas las personas del grupo. El nombre y la cédula son los de la venta.</p>
          <button type="button" className="btn" onClick={() => onAplicar50?.(bono)}>Aplicar a esta venta</button>
        </div>
      )}

      {bono.estado === "pendiente" && bono.porcentaje === 100 && (
        <div style={{ marginTop: 10 }}>
          <p className="suave" style={{ marginTop: 0 }}>{conv ? "Datos de quien viene con este grupo (obligatorios):" : "Datos de quien usa la cortesía (solo para el registro):"}</p>
          <div className="fila">
            <div><label>Nombre</label><input value={nombre} onChange={(e) => setNombre(e.target.value)} autoFocus /></div>
            <div><label>Cédula</label><input inputMode="numeric" value={cedula} onChange={(e) => setCedula(e.target.value.replace(/\D/g, "").slice(0, 12))} /></div>
          </div>
          <div className="fila">
            <div><label>Celular (opcional: le llega la entrada por WhatsApp)</label>
              <input inputMode="tel" value={celular} onChange={(e) => setCelular(e.target.value.replace(/\D/g, "").slice(0, 10))} /></div>
            <div><label>Correo (opcional)</label>
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value.trim())} /></div>
          </div>
          {(
            <div style={{ marginTop: 8 }}>
              <Paso t="Adultos" v={cant.adultos} set={(v) => setCant({ ...cant, adultos: v })} puedeSumar={n < bono.personas} />
              <Paso t="Niños 6–14" v={cant.ninos} set={(v) => setCant({ ...cant, ninos: v })} puedeSumar={n < bono.personas} />
              <Paso t="Menores de 6" v={cant.menores} set={(v) => setCant({ ...cant, menores: v })} puedeSumar={n < bono.personas} />
              {bono.personas > 1 && <p className="suave" style={{ margin: "4px 0" }}>{n} de {bono.personas}.{conv ? "" : " Si vienen menos, la cortesía igual queda usada."}</p>}
            </div>
          )}
          <button type="button" className="btn" style={{ marginTop: 10, fontSize: "1.1rem" }} disabled={ocupado || !datosOk || n < 1 || n > bono.personas} onClick={redimir}>
            {modo === "porteria" ? `✅ Redimir e ingresar (${n})` : `🎁 Redimir y generar entrada (${n})`}
          </button>
        </div>
      )}
      {error && <div className="error" style={{ marginTop: 8 }}>{error}</div>}
    </div>
  );
}
