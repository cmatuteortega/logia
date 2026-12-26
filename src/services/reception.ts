import { ALBARAN, LINEAS, type Linea } from '../data/fixtures';

export type Albaran = {
  numero: string;
  proveedor: string;
  proveedorCorto: string;
  fecha: string;
  palets: string;
  transportista?: string;
};

export type ScanAlbaranResult = { albaran: Albaran; lineas: Linea[]; source: 'gemini' | 'fixture' };
export type ScanEtiquetaResult = { name?: string; ean: string; lote: string; cad: string; source: 'gemini' | 'fixture' };

const FIXTURE_ALBARAN: Albaran = { ...ALBARAN };

// The demo never reads a real document: that is the job of the real app (src/real).

export async function scanAlbaran(_photo: string | null): Promise<ScanAlbaranResult> {
  return { albaran: FIXTURE_ALBARAN, lineas: LINEAS, source: 'fixture' };
}

export async function scanEtiqueta(_photo: string | null, expected: Linea): Promise<ScanEtiquetaResult> {
  return { ean: expected.ean, lote: expected.lote, cad: expected.cad, source: 'fixture' };
}

export type ScanEanResult = { ean: string; nombre: string; source: 'gemini' | 'fixture' };

export async function scanEan(_photo: string | null, fixture: { ean: string; nombre: string }): Promise<ScanEanResult> {
  return { ...fixture, source: 'fixture' };
}

const FALLBACK = (q: string) => {
  const t = q.toLowerCase();
  if (t.includes('revisar') || t.includes('falta') || t.includes('discrep'))
    return 'Tienes 2 discrepancias sin revisar: −2 cajas de Aguacate Hass (ALB-2026-12471) y −1 de Lima ácida (ALB-2026-12463). También hay 3 recepciones en cola de subida.';
  if (t.includes('rotura'))
    return 'Esta semana: 4 roturas, 3 imputadas al transportista Logifrío y 1 a almacén. Una sigue pendiente de aprobación del responsable (ALB-2026-12441).';
  if (t.includes('caduc') || t.includes('lote'))
    return 'Lotes cortos: Mango Kent L-2258 caduca en 4 días (12 cajas) y Plátano Canario L-2251 en 6 días (18 cajas). Recomiendo sacarlos a venta antes del viernes.';
  return 'Con los albaranes de hoy: 5 recepciones cerradas, 1 en curso (Frutas Beltrán) y 2 discrepancias sin revisar. Dime si quieres el detalle de una en concreto.';
};

export type AssistantTurn = { role: 'user' | 'ai'; text: string; sample?: boolean };

export async function askAssistant(question: string): Promise<AssistantTurn> {
  return { role: 'ai', text: FALLBACK(question), sample: true };
}

// ---------------------------------------------------------------------------
// Write seams. No backend exists yet; these are the single place to swap in the
// real endpoints, and they keep the optimistic-UI contract the screens rely on.
// ---------------------------------------------------------------------------

export type LineaConfirmada = { albaran: string; linea: string; esperado: number; real: number; foto: string | null };
export type RoturaRegistrada = {
  origen: 'balda' | 'conductor' | 'descarga';
  producto: string;
  motivo: string;
  cajas: number;
  observaciones: string;
  foto: string | null;
};

const queue: Array<{ kind: string; payload: unknown; at: number }> = [];

function enqueue(kind: string, payload: unknown) {
  queue.push({ kind, payload, at: Date.now() });
  return Promise.resolve({ queued: true, pending: queue.length });
}

export const saveLinea = (payload: LineaConfirmada) => enqueue('linea', payload);
export const saveRotura = (payload: RoturaRegistrada) => enqueue('rotura', payload);
export const closeAlbaran = (payload: { albaran: string; pendientes: number; palets: number }) =>
  enqueue('cierre', payload);
export const pendingCount = () => queue.length;
