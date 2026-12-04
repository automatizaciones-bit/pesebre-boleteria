"use client";
import { useEffect, useState } from "react";

type V = { id: number; codigo: string; qr: string; estado: string; entidad: string; porcentaje: number; personas: number; enviada_a: string | null; enviada_at: string | null };
type Dest = { nombre: string; celular: string; email: string };

export default function ImprimirLote({ vales }: { vales: V[] }) {
  const [origen, setOrigen] = useState("");
  const [dest, setDest] = useState<Record<number, Dest>>({});
  const [estado, setEstado] = useState<Record<number, { ok: boolean; txt: string }>>({});
  const [enviando, setEnviando] = useState<number | null>(null);
  useEffect(() => setOrigen(location.origin), []);
  const enlace = (v: V) => `${origen}/cortesia/${v.qr}`;
  const mensaje = (v: V) => `🎁 *CORTESÍA · El Gran Pesebre de Tenjo 2026*\n${v.porcentaje === 100 ? `Entrada gratis para ${v.personas} persona${v.personas > 1 ? "s" : ""}` : "Una entrada a mitad de precio"} (${v.entidad}).\nN.° ${v.codigo}\nMuestra este QR al llegar (válido una sola vez, cualquier día del 4 dic al 3 ene):\n${enlace(v)}`;
  const d = (id: number): Dest => dest[id] ?? { nombre: "", celular: "", email: "" };
  const set = (id: number, k: keyof Dest, val: string) => setDest({ ...dest, [id]: { ...d(id), [k]: val } });

  const enviar = async (v: V) => {
    setEnviando(v.id);
    const r = await fetch("/api/bonos", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ accion: "enviar", id: v.id, ...d(v.id) }) });
    const j = await r.json().catch(() => ({}));
    setEnviando(null);
    setEstado({ ...estado, [v.id]: r.ok
      ? { ok: true, txt: `✅ Enviada · WhatsApp: ${j.envio?.whatsapp} · correo: ${j.envio?.correo}` }
      : { ok: false, txt: j.error || `No se pudo: WhatsApp ${j.envio?.whatsapp ?? "?"} · correo ${j.envio?.correo ?? "?"}` } });
  };

  const copiarTodo = async () => {
    await navigator.clipboard.writeText(vales.map((v) => `${v.codigo}\t${enlace(v)}`).join("\n"));
    alert("Copiado: número y enlace de cada cortesía (para pegar en Excel o WhatsApp).");
  };
  return (
    <>
      <div className="acciones" style={{ marginBottom: 12 }}>
        <button className="btn" onClick={() => window.print()}>🖨️ Imprimir tarjetas</button>
        <button className="btn sec" onClick={copiarTodo}>📋 Copiar números y enlaces</button>
      </div>
      <h3>📤 Enviar a cada persona</h3>
      <p className="suave" style={{ marginTop: -6 }}>Escribe el nombre y el celular (y/o correo) y dale <b>Enviar</b>: le llega automático por WhatsApp un mensaje de <b>CORTESÍA</b> con su QR y su número (y por correo, si está configurado).</p>
      <div style={{ overflowX: "auto" }}>
        <table className="grupo-tabla" style={{ width: "100%" }}><tbody>
          {vales.map((v) => {
            const e = estado[v.id];
            const libre = v.estado === "pendiente";
            return (
              <tr key={v.id}>
                <td style={{ whiteSpace: "nowrap" }}><b>{v.codigo}</b>{!libre && <span style={{ color: "#ff9b9b" }}> · {v.estado}</span>}
                  {v.enviada_a && !e && <><br /><span className="suave">Enviada a {v.enviada_a}</span></>}</td>
                <td><input placeholder="Nombre" style={{ minWidth: 130 }} value={d(v.id).nombre} onChange={(x) => set(v.id, "nombre", x.target.value)} disabled={!libre} /></td>
                <td><input inputMode="tel" placeholder="Celular" style={{ width: 125 }} value={d(v.id).celular} onChange={(x) => set(v.id, "celular", x.target.value.replace(/\D/g, "").slice(0, 10))} disabled={!libre} /></td>
                <td><input type="email" placeholder="Correo (opcional)" style={{ minWidth: 170 }} value={d(v.id).email} onChange={(x) => set(v.id, "email", x.target.value.trim())} disabled={!libre} /></td>
                <td style={{ whiteSpace: "nowrap" }}>
                  <button className="btn chico" disabled={!libre || enviando === v.id || d(v.id).nombre.trim().length < 2 || (d(v.id).celular.length !== 10 && !d(v.id).email.includes("@"))}
                    onClick={() => enviar(v)}>{enviando === v.id ? "Enviando…" : "📤 Enviar"}</button>{" "}
                  <a className="btn wa chico" target="_blank" rel="noreferrer" title="Abrir WhatsApp para enviarla a mano"
                    href={`https://wa.me/${d(v.id).celular.length === 10 ? "57" + d(v.id).celular : ""}?text=${encodeURIComponent(mensaje(v))}`}>a mano</a>{" "}
                  <a className="btn sec chico" target="_blank" rel="noreferrer" href={enlace(v)}>Ver</a>
                  {e && <div style={{ color: e.ok ? "#5ee28f" : "#ff9b9b", fontSize: ".85rem", whiteSpace: "normal", maxWidth: 320 }}>{e.txt}</div>}
                </td>
              </tr>
            );
          })}
        </tbody></table>
      </div>
    </>
  );
}
