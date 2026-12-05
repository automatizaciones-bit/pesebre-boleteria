"use client";
import { useState } from "react";
import type { BonoCodigo } from "./CanjeCortesia";

/**
 * Cortesía física con número impreso (ej. 5246) que aún no está en el sistema:
 * se registra en el momento (tipo y %) y queda lista para redimir. Después ese número queda bloqueado.
 */
export default function RegistrarImpresa({ codigo, onLista, onCerrar }: {
  codigo: string; onLista: (b: BonoCodigo) => void; onCerrar: () => void;
}) {
  const [entidad, setEntidad] = useState("");
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const registrar = async (tipo: "adulto" | "nino", porcentaje: 100 | 50) => {
    setOcupado(true); setError("");
    const r = await fetch("/api/bonos", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ accion: "registrar_impresa", codigo, tipo, porcentaje, entidad }),
    });
    const d = await r.json().catch(() => ({}));
    setOcupado(false);
    if (!r.ok || !d.bono) { setError(d.error || "No se pudo registrar"); return; }
    onLista(d.bono);
  };
  return (
    <div className="tarjeta" style={{ marginTop: 12, borderColor: "#f3c35b", borderWidth: 2 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "start", gap: 8 }}>
        <div>
          <div className="suave">Cortesía impresa N.° <b style={{ letterSpacing: 2 }}>{codigo}</b></div>
          <div style={{ fontSize: "1.2rem", fontWeight: 800 }}>Primera vez que se usa este número</div>
        </div>
        <button type="button" className="btn sec chico" onClick={onCerrar}>✕</button>
      </div>
      <p className="suave">Revisa que el número esté bien escrito y elige qué dice la cortesía. Al redimirla, este número queda <b>bloqueado</b>: si llega otra con el mismo número saldrá “YA FUE USADA”.</p>
      <label>Entidad / quién la entregó (opcional)</label>
      <input value={entidad} onChange={(e) => setEntidad(e.target.value.slice(0, 60))} placeholder="Ej. Alcaldía, Radio Tabio…" />
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 10 }}>
        <button type="button" className="btn" disabled={ocupado} onClick={() => registrar("nino", 100)}>🧒 Cortesía niño 100%</button>
        <button type="button" className="btn" disabled={ocupado} onClick={() => registrar("adulto", 100)}>🧑 Cortesía adulto 100%</button>
        <button type="button" className="btn sec" disabled={ocupado} onClick={() => registrar("adulto", 50)}>Cortesía 50%</button>
      </div>
      {error && <div className="error" style={{ marginTop: 8 }}>{error}</div>}
    </div>
  );
}
