"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { fechaLarga } from "@/lib/config";
import CortesiaCedula from "@/components/CortesiaCedula";
import CanjeCortesia, { BonoCodigo } from "@/components/CanjeCortesia";
import RegistrarImpresa from "@/components/RegistrarImpresa";

type Res = {
  resultado: string; tipo?: string; nombre?: string; cedula?: string; fecha_visita?: string;
  usada_at?: string; puerta?: string; grupo_total?: number; grupo_usadas?: number;
  canal?: string; motivo?: string; impresa?: boolean;
  grupo?: boolean; ingresaron_ahora?: number; adultos?: number; ninos?: number; menores?: number;
  verificacion?: string; metodo_pago?: string;
  bono?: BonoCodigo; codigo?: string;
};

type CompraCed = {
  id: number; nombre: string; fecha_visita: string; adultos: number; ninos: number; menores: number; canal: string;
  motivo: string | null; anulada: boolean; estado_pago: string; boletas: { estado: string; usada_at: string | null }[];
};

/** Entradas compradas por una cédula: si la persona no tiene el QR, se deja ingresar desde aquí. */
function EntradasCedula({ cedula, onIngreso }: { cedula: string; onIngreso: (r: Res) => void }) {
  const [lista, setLista] = useState<CompraCed[] | null>(null);
  const [hoy, setHoy] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const cargar = useCallback(() => {
    fetch(`/api/ingreso?cedula=${cedula}`, { cache: "no-store" }).then((r) => r.json()).then((d) => { setLista(d.compras ?? []); setHoy(d.hoy ?? ""); }).catch(() => setLista([]));
  }, [cedula]);
  useEffect(() => { setLista(null); cargar(); }, [cargar]);
  if (!lista) return <p className="suave">Buscando…</p>;
  if (!lista.length) return <div className="aviso" style={{ marginTop: 10 }}>No hay entradas compradas con la cédula {cedula}.</div>;
  return (
    <div className="tarjeta" style={{ marginTop: 10, padding: 14 }}>
      <b>🎟️ Entradas de {lista[0].nombre}</b>
      {lista.map((c) => {
        const usadas = c.boletas.filter((b) => b.estado === "usada").length;
        const validas = c.boletas.filter((b) => b.estado === "valida").length;
        const esHoy = c.fecha_visita === hoy;
        return (
          <div key={c.id} style={{ borderTop: "1px solid #ffffff22", marginTop: 8, paddingTop: 8 }}>
            <div>N.° {c.id} · {fechaLarga(c.fecha_visita)} · {composicion(c as unknown as Res)}{c.canal === "cortesia" ? " · CORTESÍA" : ""}</div>
            <div className="suave">{c.anulada ? "✖ ANULADA" : c.estado_pago !== "pagado" ? "⏳ Pago pendiente" : usadas ? `Ya ingresaron ${usadas} de ${c.boletas.length}` : "Sin usar"}</div>
            {!c.anulada && c.estado_pago === "pagado" && validas > 0 && (esHoy
              ? <button className="btn" style={{ marginTop: 6 }} disabled={ocupado} onClick={async () => {
                  setOcupado(true);
                  const r = await fetch("/api/ingreso", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ compra_id: c.id }) });
                  const d = await r.json().catch(() => ({ resultado: "error" }));
                  setOcupado(false); onIngreso(d); cargar();
                }}>✅ Dejar ingresar ({validas})</button>
              : <div className="aviso" style={{ marginTop: 6 }}>Esta entrada es para otro día: {fechaLarga(c.fecha_visita)}.</div>)}
          </div>
        );
      })}
    </div>
  );
}

function composicion(r: Res) {
  return [
    r.adultos ? `${r.adultos} adulto${r.adultos > 1 ? "s" : ""}` : "",
    r.ninos ? `${r.ninos} niño${r.ninos > 1 ? "s" : ""} (6-14)` : "",
    r.menores ? `${r.menores} menor${r.menores > 1 ? "es" : ""} de 6` : "",
  ].filter(Boolean).join(" · ");
}

const TIPO: Record<string, string> = { adulto: "ADULTO", nino: "NIÑO 6–14", menor: "MENOR DE 6" };

function hora(iso?: string) {
  return iso ? new Date(iso).toLocaleTimeString("es-CO", { timeZone: "America/Bogota", hour: "numeric", minute: "2-digit" }) : "";
}

// Sonidos sin archivos: pitido agudo = pasa, zumbido grave = no pasa
let audio: AudioContext | null = null;
function sonar(ok: boolean) {
  try {
    audio ??= new AudioContext();
    const o = audio.createOscillator(), g = audio.createGain();
    o.type = ok ? "sine" : "square";
    o.frequency.value = ok ? 1250 : 180;
    g.gain.value = 0.15;
    o.connect(g); g.connect(audio.destination);
    o.start(); o.stop(audio.currentTime + (ok ? 0.15 : 0.6));
    if (!ok) navigator.vibrate?.([200, 80, 200]);
  } catch {}
}

function Pantalla({ r }: { r: Res | null }) {
  if (!r) return (
    <div className="resultado espera">
      <div className="medio">Listo para escanear</div>
      <div>Pasa el código QR por el lector</div>
    </div>
  );
  switch (r.resultado) {
    case "ok": if (r.grupo) return (
      <div className="resultado ok">
        <div className="grande">✔ {(r.ingresaron_ahora ?? 0) > 1 ? `PUEDEN INGRESAR ${r.ingresaron_ahora}` : "PUEDE INGRESAR 1"}</div>
        <div className="medio" style={{ background: "rgba(0,0,0,.18)", borderRadius: 12, padding: "8px 14px", alignSelf: "center" }}>{composicion(r)}</div>
        {r.canal === "cortesia" && <div className="medio" style={{ background: "#5b2a86", borderRadius: 12, padding: "6px 14px", alignSelf: "center" }}>🎁 CORTESÍA{r.motivo ? ` · ${r.motivo}` : ""}</div>}
        {r.canal === "online" && <div className="medio">🌐 Compra en línea</div>}
        <div className="medio">{r.nombre} · CC {r.cedula}</div>
        {r.verificacion === "pendiente" && <div style={{ opacity: .85 }}>Pago por {r.metodo_pago} pendiente de verificar por administración</div>}
      </div>
    );
    return (
      <div className="resultado ok">
        <div className="grande">✔ PUEDE INGRESAR</div>
        <div className="grande">{TIPO[r.tipo ?? ""]}</div>
        {r.canal === "cortesia" && <div className="medio" style={{ background: "#5b2a86", borderRadius: 12, padding: "6px 14px", alignSelf: "center" }}>🎁 CORTESÍA{r.motivo ? ` · ${r.motivo}` : ""}</div>}
        {r.canal === "online" && <div className="medio">🌐 Compra en línea</div>}
        <div className="medio">{r.nombre} · CC {r.cedula}</div>
        {(r.grupo_total ?? 0) > 1 && <div>Grupo: {r.grupo_usadas} de {r.grupo_total} ya ingresaron</div>}
      </div>
    );
    case "usada": if (r.grupo) return (
      <div className="resultado malo">
        <div className="grande">✖ YA INGRESARON</div>
        <div className="medio">Grupo de {r.grupo_total} ({composicion(r)}) entró a las {hora(r.usada_at)} por {r.puerta}</div>
        <div>{r.nombre} · CC {r.cedula}</div>
      </div>
    );
    return (
      <div className="resultado malo">
        <div className="grande">✖ YA FUE USADA</div>
        <div className="medio">Ingresó a las {hora(r.usada_at)} por {r.puerta}</div>
        <div>{r.nombre} · CC {r.cedula}</div>
      </div>
    );
    case "otra_fecha": return (
      <div className="resultado alerta">
        <div className="grande">⚠ OTRA FECHA</div>
        <div className="medio">Esta boleta es para el {fechaLarga(r.fecha_visita ?? "")}</div>
        <div>{r.nombre} · CC {r.cedula}</div>
      </div>
    );
    case "pendiente_pago": return (
      <div className="resultado alerta"><div className="grande">⚠ PAGO SIN CONFIRMAR</div><div className="medio">Compra en línea aún no pagada. Envíe a taquilla.</div><div>{r.nombre} · CC {r.cedula}</div></div>
    );
    case "anulada": return (
      <div className="resultado malo"><div className="grande">✖ BOLETA ANULADA</div><div className="medio">No puede ingresar con esta boleta</div></div>
    );
    case "firma_invalida": return (
      <div className="resultado malo"><div className="grande">✖ CÓDIGO FALSO</div><div className="medio">Este código no fue generado por la boletería</div></div>
    );
    case "no_existe": return (
      <div className="resultado malo"><div className="grande">✖ NO REGISTRADA</div><div className="medio">La boleta no existe en el sistema</div></div>
    );
    case "cortesia_no_existe": return (
      <div className="resultado malo"><div className="grande">✖ CORTESÍA NO EXISTE</div><div className="medio">No hay ninguna cortesía con el número {r.codigo}. Revisa que esté bien digitado.</div></div>
    );
    case "es_prueba": return (
      <div className="resultado malo"><div className="grande">✖ QR DE CAPACITACIÓN</div><div className="medio">Es una entrada de práctica del personal. NO es válida para ingresar.</div>{r.nombre && <div>{r.nombre}</div>}</div>
    );
    case "es_real": return (
      <div className="resultado alerta"><div className="grande">⚠ ENTRADA REAL</div><div className="medio">Estás en modo capacitación: este QR es de un cliente real y no se marcó. Escanea solo entradas de práctica.</div></div>
    );
    case "sin_conexion": return (
      <div className="resultado alerta"><div className="grande">SIN CONEXIÓN</div><div className="medio">Revisa internet y vuelve a escanear</div></div>
    );
    default: return (
      <div className="resultado alerta"><div className="grande">ERROR</div><div className="medio">Vuelve a escanear</div></div>
    );
  }
}

export default function Porteria() {
  const [entrada, setEntrada] = useState("");
  const [res, setRes] = useState<Res | null>(null);
  const [camara, setCamara] = useState(false);
  const [historial, setHistorial] = useState<{ h: string; r: string; n?: string }[]>([]);
  const [ingresos, setIngresos] = useState(0);
  const [cortesia, setCortesia] = useState(false);
  const [cedCort, setCedCort] = useState("");
  const [cedBuscar, setCedBuscar] = useState("");
  const [canje, setCanje] = useState<BonoCodigo | null>(null);   // cortesía escaneada / digitada
  const [impresa, setImpresa] = useState<string | null>(null);    // cortesía física aún no registrada
  const inputRef = useRef<HTMLInputElement>(null);
  const ocupado = useRef(false);
  const ultimo = useRef({ t: "", at: 0 });
  const admitidos = useRef(new Map<string, number>());   // QR que entraron hace poco en esta portería
  const limpiar = useRef<ReturnType<typeof setTimeout>>(undefined);

  const procesar = useCallback(async (texto: string) => {
    const t = texto.trim();
    if (!t || ocupado.current) return;
    // la cámara lee el mismo QR muchas veces por segundo: ignorar repeticiones de 4 s
    if (t === ultimo.current.t && Date.now() - ultimo.current.at < 4000) return;
    // si este QR acaba de entrar en ESTA portería, una lectura repetida no muestra "YA INGRESARON" en rojo
    const ok = admitidos.current.get(t);
    if (ok && Date.now() - ok < 120_000) { ultimo.current = { t, at: Date.now() }; return; }
    ultimo.current = { t, at: Date.now() };
    ocupado.current = true;
    let r: Res;
    try {
      const resp = await fetch("/api/validar", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token: t }),
      });
      if (resp.status === 401) { location.href = "/login"; return; }
      r = await resp.json();
    } catch {
      r = { resultado: "sin_conexion" };
      ultimo.current = { t: "", at: 0 }; // permitir reintento inmediato
    }
    ocupado.current = false;
    if (r.resultado === "cortesia" && r.bono) {        // se muestra la cortesía para redimirla
      setRes(null); setCanje(r.bono); sonar(r.bono.estado === "pendiente");
      return;
    }
    if (r.resultado === "cortesia_no_existe" && r.impresa && r.codigo) {   // número impreso nuevo: se registra al momento
      setRes(null); setImpresa(String(r.codigo));
      return;
    }
    setRes(r);
    sonar(r.resultado === "ok");
    if (r.resultado === "ok") { setIngresos((n) => n + 1); admitidos.current.set(t, Date.now()); }
    setHistorial((h) => [{ h: new Date().toLocaleTimeString("es-CO"), r: r.resultado, n: r.nombre }, ...h].slice(0, 10));
    clearTimeout(limpiar.current);
    limpiar.current = setTimeout(() => setRes(null), r.resultado === "ok" ? 6000 : 7000);
  }, []);

  // Mantener el foco en la caja de texto: el lector USB "escribe" ahí y presiona Enter
  useEffect(() => {
    const i = setInterval(() => {
      if (!camara && !cortesia && !canje && !impresa && document.activeElement !== inputRef.current) inputRef.current?.focus();
    }, 800);
    return () => clearInterval(i);
  }, [camara, cortesia, canje, impresa]);

  // Cámara del celular / tablet
  useEffect(() => {
    if (!camara) return;
    let lector: { stop: () => Promise<void>; isScanning?: boolean } | null = null;
    let cancelado = false;
    (async () => {
      const { Html5Qrcode } = await import("html5-qrcode");
      if (cancelado) return;
      const l = new Html5Qrcode("lector");
      lector = l;
      try {
        await l.start({ facingMode: "environment" }, { fps: 12, qrbox: 260 }, (txt) => procesar(txt), () => {});
      } catch {
        alert("No se pudo abrir la cámara. Revisa los permisos del navegador.");
        setCamara(false);
      }
    })();
    return () => { cancelado = true; if (lector?.isScanning !== false) lector?.stop().catch(() => {}); };
  }, [camara, procesar]);

  return (
    <main className="contenedor pantalla" style={{ maxWidth: 860 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        <h1 style={{ margin: 0 }}>Portería</h1>
        <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
          <span className="suave">Ingresos en este equipo: <b style={{ color: "var(--oro-claro)", fontSize: "1.3rem" }}>{ingresos}</b></span>
          <button className="btn sec" onClick={() => { setCortesia((c) => !c); setCedCort(""); setCedBuscar(""); }}>{cortesia ? "✕ Cerrar búsqueda" : "🔎 Buscar por cédula"}</button>
          <button className="btn sec" onClick={() => setCamara((c) => !c)}>{camara ? "⌨️ Usar lector" : "📷 Usar cámara"}</button>
        </div>
      </div>

      {camara ? (
        <div id="lector" />
      ) : (
        <form onSubmit={(e) => { e.preventDefault(); procesar(entrada); setEntrada(""); }} style={{ marginTop: 14 }}>
          <input ref={inputRef} className="porteria-entrada" value={entrada} autoFocus autoComplete="off"
            placeholder="Escanea el QR o digita el N.° de cortesía" onChange={(e) => setEntrada(e.target.value)} />
        </form>
      )}

      {cortesia && (
        <section className="tarjeta" style={{ marginTop: 14 }}>
          <h3 style={{ marginTop: 0 }}>🔎 Buscar por cédula</h3>
          <p className="suave" style={{ marginTop: -6 }}>Muestra las entradas compradas (por si no tiene el QR) y las cortesías de esa cédula.</p>
          <form onSubmit={(e) => { e.preventDefault(); setCedBuscar(cedCort); }} style={{ display: "flex", gap: 8 }}>
            <input inputMode="numeric" value={cedCort} autoFocus placeholder="Cédula"
              onChange={(e) => setCedCort(e.target.value.replace(/\D/g, "").slice(0, 12))} />
            <button className="btn" disabled={cedCort.length < 5}>Buscar</button>
          </form>
          {cedBuscar && <EntradasCedula cedula={cedBuscar} onIngreso={(r) => {
            setRes(r); sonar(r.resultado === "ok");
            if (r.resultado === "ok") setIngresos((n) => n + 1);
            setHistorial((h) => [{ h: new Date().toLocaleTimeString("es-CO"), r: r.resultado, n: `🔎 ${r.nombre ?? ""}` }, ...h].slice(0, 10));
            clearTimeout(limpiar.current);
            limpiar.current = setTimeout(() => setRes(null), 6000);
          }} />}
          {cedBuscar && <CortesiaCedula modo="porteria" cedula={cedBuscar} onRedimida={(d) => {
            const r = (d.ingreso ?? { resultado: "error" }) as Res;
            setRes(r); sonar(r.resultado === "ok");
            if (r.resultado === "ok") setIngresos((n) => n + 1);
            setHistorial((h) => [{ h: new Date().toLocaleTimeString("es-CO"), r: r.resultado, n: `🎁 ${r.nombre ?? ""}` }, ...h].slice(0, 10));
            clearTimeout(limpiar.current);
            limpiar.current = setTimeout(() => setRes(null), 6000);
          }} />}
        </section>
      )}

      {impresa && <RegistrarImpresa codigo={impresa} onCerrar={() => setImpresa(null)} onLista={(b) => { setImpresa(null); setCanje(b); }} />}
      {canje && <CanjeCortesia bono={canje} modo="porteria" onCerrar={() => setCanje(null)} onRedimida={(d) => {
        setCanje(null);
        const r = (d.ingreso ?? { resultado: "error" }) as Res;
        setRes(r); sonar(r.resultado === "ok");
        if (r.resultado === "ok") setIngresos((x) => x + 1);
        setHistorial((h) => [{ h: new Date().toLocaleTimeString("es-CO"), r: r.resultado, n: `🎁 ${r.nombre ?? ""}` }, ...h].slice(0, 10));
        clearTimeout(limpiar.current);
        limpiar.current = setTimeout(() => setRes(null), 6000);
      }} />}

      <Pantalla r={res} />

      <section className="tarjeta" style={{ marginTop: 18 }}>
        <h3>Últimos escaneos</h3>
        <ul className="historial">
          {historial.length === 0 && <li className="suave">Todavía no hay escaneos</li>}
          {historial.map((x, i) => (
            <li key={i}>
              <span>{x.h} · {x.n ?? "—"}</span>
              <b style={{ color: x.r === "ok" ? "#5ee28f" : "#ff9b9b" }}>{x.r === "ok" ? "INGRESÓ" : x.r.toUpperCase().replace("_", " ")}</b>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
