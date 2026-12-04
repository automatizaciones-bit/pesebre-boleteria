import QRCode from "qrcode";
import { verificarToken } from "@/lib/firma";

// Imagen PNG del QR de una cortesía (pública: el texto del QR va firmado y no se puede inventar).
// La usa la plantilla de WhatsApp como encabezado.
export async function GET(_req: Request, { params }: { params: Promise<{ qr: string }> }) {
  const t = (await params).qr.replace(/\.png$/i, "").toUpperCase();
  const v = await verificarToken(t);
  if (!v || v.tipo !== "cortesia") return new Response("No encontrado", { status: 404 });
  const png = await QRCode.toBuffer(t, { width: 640, margin: 2, errorCorrectionLevel: "M" });
  return new Response(new Uint8Array(png), { headers: { "Content-Type": "image/png", "Cache-Control": "public, max-age=86400" } });
}
