import Qr from "./Qr";

export type ValeDatos = { codigo: string; qr: string; entidad: string; porcentaje: number; personas: number; estado?: string; reutilizable?: boolean };

/** Tarjeta de cortesía (para imprimir o ver en el celular). */
export default function Vale({ v, logo = "/logo-print.png" }: { v: ValeDatos; logo?: string }) {
  return (
    <div className="vale">
      <img src={logo} alt="El Gran Pesebre de Tenjo 2026" className="vale-logo" />
      <div className="vale-tipo">{v.reutilizable ? "CONVENIO" : `CORTESÍA ${v.porcentaje}%`}</div>
      <div className="vale-det">{v.reutilizable ? `Convenio · hasta ${v.personas} personas por ingreso` : v.porcentaje === 100 ? `Entrada gratis · ${v.personas} persona${v.personas > 1 ? "s" : ""}` : (v.personas > 1 ? `${v.personas} entradas a mitad de precio (grupo)` : "Una entrada a mitad de precio")}</div>
      <div className="vale-qr"><Qr texto={v.qr} /></div>
      <div className="vale-num">N.° {v.codigo.replace(/(\d{4})(\d{4})/, "$1 $2")}</div>
      <div className="vale-ent">{v.entidad}</div>
      <div className="vale-pie">{v.reutilizable
        ? "Convenio institucional: válido varias veces, cualquier día del evento (4 dic 2026 – 3 ene 2027). Se presenta en la entrada con la cédula de quien viene; cada cédula ingresa una vez."
        : `Válida una sola vez, cualquier día del evento (4 dic 2026 – 3 ene 2027).${v.porcentaje === 50 ? " Presentar en taquilla." : " Presentar en la entrada."} No es canjeable por dinero.`}</div>
    </div>
  );
}
