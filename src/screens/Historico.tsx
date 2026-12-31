import { useEffect, useRef, useState, type ReactNode } from 'react';
import { euros } from '../../supabase/functions/_shared/reglas';
import Header from '../components/Header';
import { IconBuscar } from '../components/icons';
import { Aviso, Body, Button, Campo, Cifras, Dato, Desplegable, Estado, LinkButton, ListRow, RADIUS, SectionTitle, Segmented, Vacio } from '../components/ui';
import { useFuente } from '../datos/fuente';
import { cajasN, diaLargo, hoyIso, lineasN, mesTexto } from '../datos/logica';
import type { Tramo } from '../datos/tipos';
import { useServidor } from '../hooks/useServidor';
import { euro } from './Semana';

type Plazo = 'mes' | 'tres' | 'doce' | 'fechas';
/** Kept outside, so coming back from a delivery finds the same search. */
export type FiltroHistorico = Tramo & { vista: 'entregas' | 'datos'; plazo: Plazo; texto: string; incidencias: boolean; cuantas: number };

const PAGINA = 30;
/** As many as the server gives. */
const TOPE = 300;

/** The same day some months before, or the last one of that month if it does not have it. */
const mesesAntes = (dia: string, n: number) => {
  const [a, m, d] = dia.split('-').map(Number);
  const ultimo = new Date(Date.UTC(a, m - n, 0)).getUTCDate();
  return new Date(Date.UTC(a, m - 1 - n, Math.min(d, ultimo))).toISOString().slice(0, 10);
};
const finDeMes = (mes: string) => {
  const [a, m] = mes.split('-').map(Number);
  return new Date(Date.UTC(a, m, 0)).toISOString().slice(0, 10);
};
const tramoDe = (p: Exclude<Plazo, 'fechas'>) => {
  const hasta = hoyIso();
  return { hasta, desde: p === 'mes' ? `${hasta.slice(0, 8)}01` : mesesAntes(hasta, p === 'tres' ? 3 : 12) };
};

export const historicoInicial = (): FiltroHistorico => ({ vista: 'entregas', plazo: 'tres', ...tramoDe('tres'), tienda_id: null, texto: '', incidencias: false, cuantas: PAGINA });

type Props = {
  filtro: FiltroHistorico;
  onFiltro: (f: FiltroHistorico) => void;
  onBack: () => void;
  onRecepcion: (id: string) => void;
};

/** Everything the chain has received and what it came to. It is asked to the server each time: the
 *  phone only keeps the last weeks. */
export default function Historico({ filtro: f, onFiltro, onBack, onRecepcion }: Props) {
  const { datos, cola } = useFuente();
  const cambiar = (c: Partial<FiltroHistorico>) => onFiltro({ ...f, cuantas: PAGINA, ...c });
  const tiendas = Object.entries(datos.tiendas).sort((a, b) => a[1].localeCompare(b[1]));
  const valido = !!f.desde && !!f.hasta && f.desde <= f.hasta;
  const tramo: Tramo = { desde: f.desde, hasta: f.hasta, tienda_id: f.tienda_id };
  const clave = JSON.stringify(tramo);

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <Header onBack={onBack} title="Histórico y datos" sub={valido ? `Del ${diaLargo(f.desde)} al ${diaLargo(f.hasta)}` : undefined} />
      <Body>
        <Segmented
          label="Qué ver"
          value={f.vista}
          onChange={(vista) => cambiar({ vista })}
          options={[
            { value: 'entregas', label: 'Entregas' },
            { value: 'datos', label: 'Datos' },
          ]}
        />
        <Segmented
          label="Periodo"
          value={f.plazo}
          onChange={(plazo) => cambiar({ plazo, ...(plazo !== 'fechas' && tramoDe(plazo)) })}
          options={[
            { value: 'mes', label: 'Este mes' },
            { value: 'tres', label: '3 meses' },
            { value: 'doce', label: '12 meses' },
            { value: 'fechas', label: 'Fechas' },
          ]}
        />
        {f.plazo === 'fechas' && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10 }}>
            <Campo label="Desde" type="date" value={f.desde} onChange={(desde) => cambiar({ desde })} />
            <Campo label="Hasta" type="date" value={f.hasta} onChange={(hasta) => cambiar({ hasta })} />
          </div>
        )}
        {tiendas.length > 1 && (
          <Desplegable
            label="Tienda"
            value={f.tienda_id ?? 'todas'}
            onChange={(t) => cambiar({ tienda_id: t === 'todas' ? null : t })}
            options={[{ value: 'todas', label: 'Todas las tiendas' }, ...tiendas.map(([value, label]) => ({ value, label }))]}
          />
        )}
        {f.vista === 'entregas' && <Buscador texto={f.texto} onTexto={(texto) => cambiar({ texto })} incidencias={f.incidencias} onIncidencias={(incidencias) => cambiar({ incidencias })} />}
        {!valido ? (
          <Vacio>Elige una fecha de inicio y otra de fin, en ese orden.</Vacio>
        ) : f.vista === 'entregas' ? (
          <Entregas key={`${clave}${f.texto}${f.incidencias}`} filtro={f} online={cola.online} onMas={() => cambiar({ cuantas: Math.min(TOPE, f.cuantas + PAGINA) })} onRecepcion={onRecepcion} />
        ) : (
          <Resumen
            key={clave}
            tramo={tramo}
            online={cola.online}
            onProveedor={(texto) => cambiar({ vista: 'entregas', texto, incidencias: false })}
            onProducto={(texto) => cambiar({ vista: 'entregas', texto, incidencias: true })}
            // Never beyond the period being looked at, or the figures would not match.
            onMes={(mes) => cambiar({ plazo: 'fechas', desde: [f.desde, `${mes}-01`].sort()[1], hasta: [f.hasta, finDeMes(mes)].sort()[0] })}
          />
        )}
      </Body>
    </div>
  );
}

function Buscador({ texto, onTexto, incidencias, onIncidencias }: { texto: string; onTexto: (t: string) => void; incidencias: boolean; onIncidencias: (v: boolean) => void }) {
  const [escrito, setEscrito] = useState(texto);
  const enviar = useRef(onTexto);
  enviar.current = onTexto;
  useEffect(() => setEscrito(texto), [texto]);
  // It asks the server, so it waits until the person stops writing.
  useEffect(() => {
    if (escrito.trim() === texto.trim()) return;
    const t = window.setTimeout(() => enviar.current(escrito.trim()), 450);
    return () => window.clearTimeout(t);
  }, [escrito, texto]);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <label style={{ display: 'flex', alignItems: 'center', gap: 10, height: 56, boxSizing: 'border-box', padding: '0 16px', border: '1px solid var(--border)', borderRadius: RADIUS, background: 'var(--card)', color: 'var(--muted-foreground)' }}>
        <IconBuscar size={22} />
        <input
          value={escrito}
          onChange={(e) => setEscrito(e.target.value.slice(0, 80))}
          aria-label="Buscar en el histórico"
          placeholder="Proveedor, albarán, producto o lote"
          autoComplete="off"
          style={{ flex: 1, minWidth: 0, border: 0, outline: 0, background: 'transparent', font: '400 15px/1.2 var(--font-sans)', color: 'var(--foreground)' }}
        />
      </label>
      <label style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 44, font: '400 15px/1.3 var(--font-sans)', color: 'var(--foreground)', cursor: 'pointer' }}>
        <input type="checkbox" checked={incidencias} onChange={(e) => onIncidencias(e.target.checked)} style={{ width: 20, height: 20, margin: 0, accentColor: 'var(--primary)' }} />
        Solo con faltas, sobras o daños
      </label>
    </div>
  );
}

const Fallo = ({ online, onReintentar }: { online: boolean; onReintentar: () => void }) => (
  <Aviso titulo={online ? 'No se ha podido traer' : 'Sin cobertura'} accion={<LinkButton onClick={onReintentar}>Reintentar</LinkButton>}>
    El histórico está en el servidor: hace falta conexión.
  </Aviso>
);

function Entregas({ filtro, online, onMas, onRecepcion }: { filtro: FiltroHistorico; online: boolean; onMas: () => void; onRecepcion: (id: string) => void }) {
  const { datos, verHistorico } = useFuente();
  const { datos: r, fallo, recargar } = useServidor(() => verHistorico(filtro));
  const primera = useRef(filtro.cuantas);
  useEffect(() => {
    if (filtro.cuantas === primera.current) return;
    primera.current = filtro.cuantas;
    void recargar();
  }, [filtro.cuantas, recargar]);

  const varias = Object.keys(datos.tiendas).length > 1 && !filtro.tienda_id;
  const quedan = r ? r.total - r.filas.length : 0;
  return (
    <div>
      {fallo && <Fallo online={online} onReintentar={() => void recargar()} />}
      {!r && !fallo && <Vacio>Buscando…</Vacio>}
      {r && (
        <>
          <SectionTitle>{r.total === 1 ? '1 entrega' : `${r.total.toLocaleString('es-ES')} entregas`}</SectionTitle>
          {r.filas.map((e, i) => (
            <ListRow
              key={e.id}
              onClick={() => onRecepcion(e.id)}
              title={e.proveedor || 'Proveedor sin nombre'}
              sub={
                <>
                  {[e.numero, varias && datos.tiendas[e.tienda_id], lineasN(e.lineas)].filter(Boolean).join(' · ')}
                  {e.coincide && <span style={{ display: 'block', color: 'var(--foreground)' }}>{e.coincide}</span>}
                </>
              }
              right={
                <Estado tono={e.incidencias ? 'alerta' : 'apagado'} meta={diaLargo(e.recibida_at)}>
                  {e.incidencias ? `${e.incidencias} con incidencia` : e.importe === null ? 'Sin importe' : euros(e.importe)}
                </Estado>
              }
              last={i === r.filas.length - 1}
            />
          ))}
          {!r.total && <Vacio>{filtro.texto ? `No hay nada con «${filtro.texto}» en esas fechas.` : 'No se recibió nada en esas fechas.'}</Vacio>}
          {quedan > 0 &&
            (r.filas.length >= TOPE ? (
              <Vacio>Solo se enseñan las {TOPE} últimas. Acorta las fechas para ver el resto.</Vacio>
            ) : (
              <Button onClick={onMas} variant="secondary" style={{ width: '100%', marginTop: 12 }}>
                Ver más
              </Button>
            ))}
        </>
      )}
    </div>
  );
}

const Lista = ({ titulo, nota, children }: { titulo: string; nota?: string; children: ReactNode }) => (
  <div>
    <SectionTitle>{titulo}</SectionTitle>
    {nota && <div style={{ marginTop: 6, font: '400 13px/1.4 var(--font-sans)', color: 'var(--muted-foreground)' }}>{nota}</div>}
    {children}
  </div>
);

const conIncidenciaN = (n: number) => (n ? `${n} con incidencia` : 'sin incidencias');
const entregasN = (n: number) => (n === 1 ? '1 entrega' : `${n} entregas`);

function Resumen({ tramo, online, onProveedor, onProducto, onMes }: { tramo: Tramo; online: boolean; onProveedor: (p: string) => void; onProducto: (p: string) => void; onMes: (mes: string) => void }) {
  const { verDatos } = useFuente();
  const { datos: d, fallo, recargar } = useServidor(() => verDatos(tramo));
  if (fallo) return <Fallo online={online} onReintentar={() => void recargar()} />;
  if (!d) return <Vacio>Sumando…</Vacio>;
  if (!d.entregas && !d.meses.length) return <Vacio>No hay datos en esas fechas.</Vacio>;
  return (
    <>
      <Cifras items={[{ label: 'Entregas', value: d.entregas.toLocaleString('es-ES') }, { label: 'Comprado', value: euro(d.comprado) }]} />
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 12 }}>
        <Dato label="Con incidencia">{d.entregas ? `${d.incidencias} (${Math.round((d.incidencias / d.entregas) * 100)} %)` : '0'}</Dato>
        <Dato label="Roto en tienda">{euros(d.roto)}</Dato>
        <Dato label="Reclamado">{euros(d.reclamado)}</Dato>
        <Dato label="Cobrado de eso">{euros(d.cobrado)}</Dato>
        <Dato label="Tirado por caducidad">{euros(d.tirado)}</Dato>
        <Dato label="Salvado al rebajar">{euros(d.salvado)}</Dato>
        <Dato label="Donado">{euros(d.donado)}</Dato>
      </div>
      <Vacio>A precio de coste y sin IVA, según los albaranes.</Vacio>
      {(d.sin_importe > 0 || d.sin_precio > 0) && (
        <Aviso titulo="No está todo sumado">
          {[
            d.sin_importe > 0 && `${d.sin_importe === 1 ? 'Un albarán vino' : `${d.sin_importe} albaranes vinieron`} con líneas sin importe.`,
            d.sin_precio > 0 && `${d.sin_precio === 1 ? 'Una anotación es de un producto que nunca ha' : `${d.sin_precio} anotaciones son de productos que nunca han`} venido con precio.`,
          ]
            .filter(Boolean)
            .join(' ')}
        </Aviso>
      )}
      {d.meses.length > 1 && (
        <Lista titulo="Mes a mes">
          {d.meses.map((m, i) => (
            <ListRow
              key={m.mes}
              onClick={() => onMes(m.mes)}
              title={mesTexto(m.mes)}
              sub={`${entregasN(m.entregas)} · ${conIncidenciaN(m.incidencias)}`}
              right={<Estado tono="neutro" meta={`tirado ${euro(m.tirado)}`}>{euro(m.comprado)}</Estado>}
              last={i === d.meses.length - 1}
            />
          ))}
        </Lista>
      )}
      {d.proveedores.length > 0 && (
        <Lista titulo="Proveedores" nota="Primero, a los que más se ha reclamado.">
          {d.proveedores.map((p, i) => (
            <ListRow
              key={p.proveedor}
              onClick={p.proveedor ? () => onProveedor(p.proveedor) : undefined}
              title={p.proveedor || 'Proveedor sin nombre'}
              sub={[entregasN(p.entregas), conIncidenciaN(p.incidencias), p.reclamado > 0 && `reclamado ${euros(p.reclamado)}, cobrado ${euros(p.cobrado)}`].filter(Boolean).join(' · ')}
              right={<Estado tono="neutro">{euro(p.comprado)}</Estado>}
              last={i === d.proveedores.length - 1}
            />
          ))}
        </Lista>
      )}
      {d.productos.length > 0 && (
        <Lista titulo="Lo que más falla" nota="Productos que han llegado con faltas o daños.">
          {d.productos.map((p, i) => (
            <ListRow
              key={p.nombre}
              onClick={() => onProducto(p.nombre)}
              title={p.nombre}
              sub={p.veces === 1 ? 'Una vez' : `${p.veces} veces`}
              right={<Estado tono="alerta">{cajasN(p.cajas)}</Estado>}
              last={i === d.productos.length - 1}
            />
          ))}
        </Lista>
      )}
    </>
  );
}
