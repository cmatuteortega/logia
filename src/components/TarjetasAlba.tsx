import type { ReactNode } from 'react';
import { cantidad, euros, medida, textoAccion } from '../../supabase/functions/_shared/reglas';
import { controlDe, faltan, reglaTexto, rondaDe, sinMirar, valorTexto } from '../datos/controles';
import { cajasN, diasTexto, diaTexto, estadoEntrega, hora, esHoy, lineasN, lotesDe, porRevisar, signo, ultimaTexto } from '../datos/logica';
import type { Accion, Datos, Tono, Turno } from '../datos/tipos';
import { estadoCaso } from '../screens/Reclamacion';
import { ESTADO_ROTURA } from '../screens/Rotura';
import {
  IconAlbaran, IconCaducidades, IconCantidades, IconCheck, IconChevronRight, IconEscanearBuscar, IconLimpieza, IconProducto, IconRecepcionar,
  IconRecepciones, IconReclamacion, IconRelevo, IconRotura, IconTemperatura,
} from './icons';
import { Estado, RADIUS } from './ui';

type Ficha = NonNullable<Turno['fichas']>[number];

const ICONO: Record<Accion['tipo'], typeof IconRotura> = {
  rotura: IconRotura, contar: IconCantidades, recepcionar: IconRecepcionar, buscar: IconEscanearBuscar,
  cantidades: IconCantidades, caducidades: IconCaducidades, reclamaciones: IconReclamacion, entregas: IconRecepciones,
  fecha: IconCaducidades, lote: IconCaducidades, relevo: IconRelevo, anotar: IconTemperatura, controles: IconTemperatura,
};

const FILA = {
  appearance: 'none' as const,
  width: '100%',
  minHeight: 60,
  margin: 0,
  boxSizing: 'border-box' as const,
  padding: '10px 10px 10px 12px',
  border: 0,
  background: 'transparent',
  color: 'inherit',
  display: 'flex',
  alignItems: 'center',
  gap: 12,
  textAlign: 'left' as const,
  cursor: 'pointer',
};

const Icono = ({ fondo, color, children }: { fondo: string; color: string; children: ReactNode }) => (
  <span style={{ width: 38, height: 38, borderRadius: 10, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, background: fondo, color }}>{children}</span>
);

const Textos = ({ titulo, detalle }: { titulo: string; detalle?: string }) => (
  <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 3 }}>
    <span style={{ font: '600 15px/1.25 var(--font-sans)' }}>{titulo}</span>
    {detalle && <span style={{ font: '400 13px/1.3 var(--font-sans)', color: 'var(--muted-foreground)' }}>{detalle}</span>}
  </span>
);

/** Something to do. Outlined and with its icon, so it is never taken for one of the person's
 *  own messages, which are solid green. */
export function TarjetaAccion({ accion, hecha, onClick }: { accion: Accion; hecha: boolean; onClick: () => void }) {
  const Icon = hecha ? IconCheck : ICONO[accion.tipo];
  const [titulo, detalle] = textoAccion(accion);
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={hecha}
      className="press-ghost"
      style={{ ...FILA, border: `1.5px solid ${hecha ? 'var(--border)' : 'var(--primary)'}`, borderRadius: RADIUS, background: 'var(--card)', cursor: hecha ? 'default' : 'pointer' }}
    >
      <Icono fondo={hecha ? 'var(--muted)' : 'color-mix(in oklab, var(--primary) 12%, var(--card))'} color={hecha ? 'var(--muted-foreground)' : 'var(--primary)'}>
        <Icon size={20} />
      </Icono>
      <Textos titulo={titulo} detalle={detalle} />
      {hecha ? (
        <Estado tono="apagado">Hecho</Estado>
      ) : (
        <span style={{ color: 'var(--primary)', display: 'flex' }}>
          <IconChevronRight size={20} />
        </span>
      )}
    </button>
  );
}

type Vista = { icono: typeof IconRotura; titulo: string; detalle?: string; estado?: string; tono?: Tono };
const cuando = (iso: string) => (esHoy(iso) ? `hoy ${hora(iso)}` : diaTexto(iso));

/** The record as it is now on the phone, not as it was when Alba named it. */
function vista(f: Ficha, d: Datos): Vista {
  const nada = { titulo: f.titulo, detalle: 'Ya no está en este móvil' };
  switch (f.tipo) {
    case 'entrega': {
      const e = d.entregas.find((x) => x.id === f.id);
      if (!e) return { icono: IconAlbaran, titulo: f.titulo, detalle: 'Toca para abrirla' };
      const s = estadoEntrega(e, d);
      return { icono: IconAlbaran, titulo: e.proveedor || 'Proveedor sin nombre', detalle: [e.numero, e.lineas.length > 0 && lineasN(e.lineas.length), cuando(e.iniciada_at)].filter(Boolean).join(' · '), estado: s.texto, tono: s.tono };
    }
    case 'diferencia': {
      const e = d.entregas.find((x) => x.lineas.some((l) => l.id === f.id));
      const l = e?.lineas.find((x) => x.id === f.id);
      if (!e || !l || l.contado === null) return { icono: IconCantidades, ...nada };
      const abierta = porRevisar(e, l);
      return { icono: IconCantidades, titulo: l.nombre, detalle: `${signo(l.contado - l.esperado)} · ${cantidad(l.contado)} de ${cantidad(l.esperado)} · ${e.proveedor}`, estado: abierta ? 'Sin revisar' : 'Revisada', tono: abierta ? 'alerta' : 'apagado' };
    }
    case 'producto': {
      const p = d.productos.find((x) => x.id === f.id);
      if (!p) return { icono: IconProducto, ...nada };
      return { icono: IconProducto, titulo: p.nombre, detalle: p.visto ? `Última vez: ${medida(p.visto.cuantas, p.visto.en)} · ${cuando(p.visto.at)}` : 'Nadie ha anotado cuántas hay' };
    }
    case 'rotura': {
      const r = d.roturas.find((x) => x.id === f.id);
      if (!r) return { icono: IconRotura, ...nada };
      return { icono: IconRotura, titulo: r.nombre, detalle: `${cajasN(r.cajas)} · ${r.motivo} · ${cuando(r.ocurrida_at)}`, estado: ESTADO_ROTURA[r.estado], tono: r.estado === 'pendiente' ? 'neutro' : 'apagado' };
    }
    case 'caso': {
      const c = d.casos.find((x) => x.id === f.id);
      if (!c) return { icono: IconReclamacion, ...nada };
      const [estado, tono] = estadoCaso(c);
      return { icono: IconReclamacion, titulo: c.proveedor, detalle: `${euros(c.importe)} · ${c.numero}`, estado, tono };
    }
    case 'control': {
      const c = d.controles.find((x) => x.id === f.id);
      if (!c) return { icono: IconTemperatura, ...nada };
      const falta = rondaDe(d, c.tienda_id).some((t) => t.control.id === c.id && faltan(t));
      return { icono: c.tipo === 'temperatura' ? IconTemperatura : IconLimpieza, titulo: c.nombre, detalle: reglaTexto(c), estado: falta ? 'Por anotar' : undefined, tono: 'activo' };
    }
    case 'registro': {
      const r = d.registros.find((x) => x.id === f.id);
      const c = r && controlDe(d, r);
      if (!r || !c) return { icono: IconTemperatura, ...nada };
      const abierto = sinMirar(d.registros, r);
      return { icono: c.tipo === 'temperatura' ? IconTemperatura : IconLimpieza, titulo: c.nombre, detalle: `${valorTexto(c, r)} · ${cuando(r.ocurrido_at)}`, estado: abierto ? 'Por mirar' : r.bien ? undefined : 'Revisado', tono: abierto ? 'alerta' : 'apagado' };
    }
    case 'tarea': {
      const v = lotesDe(d).find((x) => x.clave === f.id || x.tarea?.id === f.id);
      if (!v) return { icono: IconCaducidades, titulo: f.titulo, estado: 'Resuelto', tono: 'apagado' };
      return { icono: IconCaducidades, titulo: v.nombre, detalle: [diasTexto(v.dias), ultimaTexto(v)].filter(Boolean).join(' · '), estado: v.dias < 0 ? 'Retirar' : v.tarea ? '¿Cuántas quedan?' : undefined, tono: 'alerta' };
    }
  }
}

/** The records an answer talks about, in one card. */
export function TarjetaFichas({ fichas, datos, onFicha }: { fichas: Ficha[]; datos: Datos; onFicha: (f: Ficha) => void }) {
  return (
    <div style={{ width: '100%', boxSizing: 'border-box', border: '1px solid var(--border)', borderRadius: RADIUS, background: 'var(--card)', overflow: 'hidden' }}>
      {fichas.map((f, i) => {
        const v = vista(f, datos);
        const Icon = v.icono;
        return (
          <button key={f.tipo + f.id} type="button" onClick={() => onFicha(f)} className="press-ghost" style={{ ...FILA, borderTop: i ? '1px solid var(--border)' : 0 }}>
            <Icono fondo="var(--muted)" color="var(--foreground)">
              <Icon size={20} />
            </Icono>
            <Textos titulo={v.titulo} detalle={v.detalle} />
            {v.estado && <Estado tono={v.tono ?? 'apagado'}>{v.estado}</Estado>}
            <span style={{ color: 'var(--muted-foreground)', display: 'flex' }}>
              <IconChevronRight size={18} />
            </span>
          </button>
        );
      })}
    </div>
  );
}
