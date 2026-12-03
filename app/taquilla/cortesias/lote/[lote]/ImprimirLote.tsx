"use client";
import { useEffect, useState } from "react";

type V = { codigo: string; qr: string; estado: string; entidad: string; porcentaje: number; personas: number };

export default function ImprimirLote({ vales }: { vales: V[] }) {
  const [origen, setOrigen] = useState("");
  const [cel, setCel] = useState<Record<string, string>>({});
  useEffect(() => setOrigen(location.origin), []);
  const enlace = (v: V) => `${origen}/cortesia/${v.qr}`;
  const mensaje = (v: V) => `🎁 *Cortesía · El Gran Pesebre de Tenjo 2026*\n${v.porcentaje === 100 ? `Entrada gratis para ${v.personas} persona${v.personas > 1 ? "s" : ""}` : "Una entrada a mitad de precio"} (${v.entidad}).\nN.° ${v.codigo}\nMuestra este QR al llegar (válido una sola vez, cualquier día del 4 dic al 3 ene):\n${enlace(v)}`;
  const copiarTodo = async () => {
    await navigator.clipboard.writeText(vales.map((v) => `${v.codigo}\t${enlace(v)}`).join("\n"));
    alert("Copiado: número y enlace de cada cortesía (para pegar en Excel).");
  };
  return (
    <>
      <div className="acciones" style={{ marginBottom: 12 }}>
        <button className="btn" onClick={() => window.print()}>🖨️ Imprimir tarjetas</button>
        <button className="btn sec" onClick={copiarTodo}>📋 Copiar números y enlaces</button>
      </div>
      <details>
        <summary style={{ cursor: "pointer", fontWeight: 700 }}>💬 Enviar por WhatsApp una por una</summary>
        <table className="grupo-tabla" style={{ width: "100%", marginTop: 8 }}><tbody>
          {vales.map((v) => (
            <tr key={v.codigo}>
              <td><b>{v.codigo}</b>{v.estado !== "pendiente" && <span style={{ color: "#ff9b9b" }}> · {v.estado}</span>}</td>
              <td><input inputMode="tel" placeholder="Celular" style={{ width: 140 }} value={cel[v.codigo] ?? ""} onChange={(e) => setCel({ ...cel, [v.codigo]: e.target.value.replace(/\D/g, "").slice(0, 10) })} /></td>
              <td><a className="btn wa chico" target="_blank" rel="noreferrer"
                href={`https://wa.me/${(cel[v.codigo] ?? "").length === 10 ? "57" + cel[v.codigo] : ""}?text=${encodeURIComponent(mensaje(v))}`}>WhatsApp</a></td>
              <td><a className="btn sec chico" target="_blank" rel="noreferrer" href={enlace(v)}>Ver</a></td>
            </tr>
          ))}
        </tbody></table>
      </details>
    </>
  );
}
