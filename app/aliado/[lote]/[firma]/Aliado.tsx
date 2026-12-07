"use client";
import { useMemo, useState } from "react";

type V = { id: number; codigo: string; qr: string; estado: string; personas: number; porcentaje: number; enviada_a: string | null; enviada_at: string | null; redimida_at: string | null };
const fecha = (s: string) => new Date(s).toLocaleString("es-CO", { timeZone: "America/Bogota", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

export default function Aliado({ lote, firma, entidad, prueba, vales: inicial }: { lote: string; firma: string; entidad: string; prueba: boolean; vales: V[] }) {
  const [vales, setVales] = useState(inicial);
  const [filtro, setFiltro] = useState<"disp" | "env" | "usa" | "todas">("disp");
  const [abierta, setAbierta] = useState<number | null>(null);
  const [dest, setDest] = useState({ nombre: "", celular: "" });
  const [copiada, setCopiada] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [ok, setOk] = useState("");
  const [enviando, setEnviando] = useState(false);
  const origen = typeof window !== "undefined" ? window.location.origin : "";
  const enlace = (v: V) => `${origen}/cortesia/${v.qr}`;
  const usadas = vales.filter((v) => v.estado === "redimida");
  const enviadas = vales.filter((v) => v.estado === "pendiente" && v.enviada_a);
  const disp = vales.filter((v) => v.estado === "pendiente" && !v.enviada_a);
  const lista = useMemo(() => ({ disp, env: enviadas, usa: usadas, todas: vales }[filtro]), [filtro, vales]); // eslint-disable-line react-hooks/exhaustive-deps

  const texto = (v: V, nombre: string) =>
    `Hola ${nombre.split(" ")[0] || ""} 🎄 Te comparto una *cortesía* para *El Gran Pesebre de Tenjo 2026* ` +
    `(${v.porcentaje === 100 ? `entrada gratis para ${v.personas} persona${v.personas > 1 ? "s" : ""}` : "media entrada"}).\n\n` +
    `Muestra este QR en la entrada con tu cédula, cualquier día del 4 de diciembre al 3 de enero. Sirve *una sola vez*:\n${enlace(v)}\n\nCortesía N.° ${v.codigo} · ${entidad}`;

  const validar = () => {
    const cel = dest.celular.replace(/\D/g, "");
    if (dest.nombre.trim().length < 2) { setError("Escribe el nombre de la persona."); return null; }
    if (!/^3\d{9}$/.test(cel)) { setError("Celular inválido: 10 dígitos, empieza por 3."); return null; }
    return cel;
  };
  const marcarLocal = (v: V, cel: string) =>
    setVales((xs) => xs.map((x) => (x.id === v.id ? { ...x, enviada_a: `${dest.nombre.trim()} · ${cel}`, enviada_at: new Date().toISOString() } : x)));
  // Opción principal: la envía el WhatsApp oficial del Pesebre
  const enviarApi = async (v: V) => {
    setError(""); setOk("");
    const cel = validar(); if (!cel) return;
    setEnviando(true);
    try {
      const r = await fetch("/api/aliado", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ lote, firma, id: v.id, nombre: dest.nombre.trim(), celular: cel, modo: "api" }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setError(d.error || "No se pudo enviar"); return; }
      marcarLocal(v, cel); setOk(`✅ Cortesía N.° ${v.codigo} enviada a ${dest.nombre.trim()} por WhatsApp.`);
      setAbierta(null); setDest({ nombre: "", celular: "" });
    } catch { setError("Sin conexión. Intenta de nuevo."); } finally { setEnviando(false); }
  };
  // Alternativa: abrir el WhatsApp del aliado con el mensaje listo
  const enviarPropio = (v: V) => {
    setError(""); setOk("");
    const cel = validar(); if (!cel) return;
    fetch("/api/aliado", { method: "POST", keepalive: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ lote, firma, id: v.id, nombre: dest.nombre.trim(), celular: cel, modo: "marcar" }) }).catch(() => {});
    marcarLocal(v, cel);
    const url = `https://wa.me/57${cel}?text=${encodeURIComponent(texto(v, dest.nombre))}`;
    setAbierta(null); setDest({ nombre: "", celular: "" });
    window.location.href = url;
  };
  const copiar = async (v: V) => { try { await navigator.clipboard.writeText(texto(v, "")); setCopiada(v.id); setTimeout(() => setCopiada(null), 2000); } catch { /* sin portapapeles */ } };

  return (
    <main className="contenedor pantalla" style={{ maxWidth: 640 }}>
      <img src="/logo.png" alt="" style={{ width: 64, display: "block", margin: "0 auto 6px" }} />
      <h1 style={{ textAlign: "center", marginBottom: 2 }}>🎁 Cortesías de {entidad}</h1>
      <p className="suave" style={{ textAlign: "center", marginTop: 0 }}>El Gran Pesebre de Tenjo 2026 · 4 dic – 3 ene</p>
      {prueba && <div className="error">🧪 Cortesías de CAPACITACIÓN (práctica). No sirven para el evento.</div>}
      <div className="tarjeta" style={{ display: "flex", justifyContent: "space-around", textAlign: "center", marginBottom: 12 }}>
        <div><b style={{ fontSize: "1.6rem" }}>{vales.length}</b><div className="suave">en total</div></div>
        <div><b style={{ fontSize: "1.6rem", color: "#5ee28f" }}>{disp.length}</b><div className="suave">disponibles</div></div>
        <div><b style={{ fontSize: "1.6rem" }}>{enviadas.length}</b><div className="suave">enviadas</div></div>
        <div><b style={{ fontSize: "1.6rem", color: "var(--oro-claro)" }}>{usadas.length}</b><div className="suave">ya usadas</div></div>
      </div>
      <details className="tarjeta" style={{ marginBottom: 12 }}>
        <summary><b>¿Cómo funciona?</b></summary>
        <ol style={{ margin: "8px 0 0", paddingLeft: 20 }}>
          <li>Toca <b>Enviar</b> en una cortesía disponible y escribe el nombre y celular de tu invitado.</li>
          <li>Dale <b>Enviar por WhatsApp</b>: a tu invitado le llega su cortesía con el QR desde el WhatsApp oficial del Pesebre. Si prefieres, la puedes mandar desde tu propio WhatsApp.</li>
          <li>El invitado muestra el QR en la entrada con su cédula. Cada cortesía sirve una sola vez.</li>
        </ol>
        <p className="suave" style={{ marginBottom: 0 }}>También puedes <b>copiar</b> el mensaje y mandarlo por otro medio. No compartas esta página: es solo para ti.</p>
      </details>
      <div className="acciones" style={{ marginBottom: 10 }}>
        {([["disp", `Disponibles (${disp.length})`], ["env", `Enviadas (${enviadas.length})`], ["usa", `Usadas (${usadas.length})`], ["todas", "Todas"]] as const).map(([k, t]) => (
          <button key={k} type="button" className={`btn chico ${filtro === k ? "" : "sec"}`} onClick={() => setFiltro(k)}>{t}</button>
        ))}
      </div>
      {ok && <div className="tarjeta" style={{ borderColor: "#1fae54", marginBottom: 8 }}>{ok}</div>}
      {lista.length === 0 && <p className="suave">No hay cortesías en esta lista.</p>}
      {lista.map((v) => (
        <div key={v.id} className="tarjeta" style={{ marginBottom: 8, padding: 12 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <div>
              <b style={{ letterSpacing: 1 }}>N.° {v.codigo}</b>
              <span className="suave"> · {v.porcentaje === 100 ? `${v.personas} persona${v.personas > 1 ? "s" : ""}` : "50%"}</span>
              <div className="suave" style={{ fontSize: ".85rem" }}>
                {v.estado === "redimida" ? `✅ Usada${v.redimida_at ? " el " + fecha(v.redimida_at) : ""}${v.enviada_a ? " · " + v.enviada_a.split(" · ")[0] : ""}`
                  : v.estado === "anulada" ? "⛔ Anulada"
                  : v.enviada_a ? `📤 Enviada a ${v.enviada_a}${v.enviada_at ? " · " + fecha(v.enviada_at) : ""}` : "🟢 Disponible"}
              </div>
            </div>
            {v.estado === "pendiente" && (
              <div className="acciones">
                <button type="button" className="btn wa chico" onClick={() => { setAbierta(abierta === v.id ? null : v.id); setError(""); }}>{v.enviada_a ? "Reenviar" : "📲 Enviar"}</button>
                <button type="button" className="btn sec chico" onClick={() => copiar(v)}>{copiada === v.id ? "✓ Copiado" : "Copiar"}</button>
              </div>
            )}
          </div>
          {abierta === v.id && (
            <div style={{ marginTop: 10 }}>
              <div className="fila">
                <div><label>Nombre del invitado</label><input value={dest.nombre} onChange={(e) => setDest({ ...dest, nombre: e.target.value.slice(0, 60) })} /></div>
                <div><label>Celular</label><input inputMode="tel" value={dest.celular} placeholder="3001234567" onChange={(e) => setDest({ ...dest, celular: e.target.value.replace(/\D/g, "").slice(0, 10) })} /></div>
              </div>
              {error && <div className="error">{error}</div>}
              <button type="button" className="btn wa" style={{ marginTop: 8, width: "100%" }} disabled={enviando} onClick={() => enviarApi(v)}>{enviando ? "Enviando…" : "📲 Enviar por WhatsApp"}</button>
              <button type="button" className="btn sec chico" style={{ marginTop: 6, width: "100%" }} onClick={() => enviarPropio(v)}>o mandarla desde mi WhatsApp</button>
            </div>
          )}
        </div>
      ))}
    </main>
  );
}
