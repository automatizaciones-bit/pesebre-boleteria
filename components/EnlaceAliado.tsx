"use client";
import { useState } from "react";

// Admin: enlace para que la entidad / influencer reparta las cortesías de su lote sin usuario.
export default function EnlaceAliado({ lote, entidad, cantidad }: { lote: string; entidad: string; cantidad: number }) {
  const [url, setUrl] = useState("");
  const [msg, setMsg] = useState("");
  const pedir = async (renovar = false) => {
    setMsg("");
    const r = await fetch("/api/bonos", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ accion: "aliado", lote, renovar }) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) return setMsg(d.error || "No se pudo");
    setUrl(d.url); if (renovar) setMsg("Listo: el enlace anterior ya no funciona.");
  };
  const mensaje = `Hola 👋 Aquí están tus ${cantidad} cortesías para *El Gran Pesebre de Tenjo 2026*.\n\nEntra a este enlace (es solo para ti, no lo compartas): ${url}\n\nAhí tocas *Enviar* en cada cortesía, escribes el nombre y celular de tu invitado y le llega su cortesía con el QR por WhatsApp. Cada cortesía es para 1 persona, sirve una sola vez, cualquier día del 4 de diciembre al 3 de enero. El invitado la muestra en la entrada con su cédula. 🎄`;
  const copiar = async (t: string, m: string) => { try { await navigator.clipboard.writeText(t); setMsg(m); } catch { setMsg("Copia el texto a mano."); } };
  return (
    <div className="tarjeta" style={{ marginBottom: 14, borderColor: "#1fae54" }}>
      <h3 style={{ marginTop: 0 }}>🔗 Enlace para {entidad}</h3>
      <p className="suave" style={{ marginTop: -6 }}>Con este enlace, {entidad} ve <b>solo sus {cantidad} cortesías</b> y las envía por WhatsApp a sus invitados. No necesita usuario ni ve nada más del sistema. Aquí ves a quién se las mandó y cuáles ya se usaron.</p>
      {!url ? <button type="button" className="btn" onClick={() => pedir()}>Ver enlace</button> : (
        <>
          <input readOnly value={url} onFocus={(e) => e.target.select()} />
          <div className="acciones" style={{ marginTop: 8 }}>
            <button type="button" className="btn sec chico" onClick={() => copiar(url, "Enlace copiado")}>Copiar enlace</button>
            <button type="button" className="btn wa chico" onClick={() => copiar(mensaje, "Mensaje con instrucciones copiado")}>Copiar mensaje con instrucciones</button>
            <a className="btn sec chico" href={url} target="_blank" rel="noreferrer">Ver como el aliado</a>
            <button type="button" className="btn peligro chico" onClick={() => { if (confirm("¿Desactivar el enlace actual y crear uno nuevo?")) pedir(true); }}>Renovar (desactiva el anterior)</button>
          </div>
        </>
      )}
      {msg && <div className="suave" style={{ marginTop: 6 }}>{msg}</div>}
    </div>
  );
}
