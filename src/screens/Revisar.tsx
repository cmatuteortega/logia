import { cantidad, euros } from '../../supabase/functions/_shared/reglas';
import Header from '../components/Header';
import { IconCaducidades, IconCantidades, IconFlag } from '../components/icons';
import { Body, Cifras, Estado, ListRow, SectionTitle, Segmented, TONO, Vacio } from '../components/ui';
import { caducidades, CASOS_ABIERTOS, diferencias, porRevisar, signo, type Diferencia } from '../datos/logica';
import type { Caso, Datos } from '../datos/tipos';
import { ESTADO_CASO } from './Reclamacion';

export type RevKind = 'cant' | 'cad' | 'recl';

type Props = {
  datos: Datos;
  /** Claims are office work. */
  oficina: boolean;
  kind: RevKind;
  onKind: (k: RevKind) => void;
  onBack: () => void;
  onDiferencia: (d: Diferencia) => void;
  onRecepcion: (id: string) => void;
  onProducto: (id: string) => void;
  onTarea: (id: string) => void;
  onCaso: (id: string) => void;
};

const suma = (cs: Caso[]) => euros(cs.reduce((t, c) => t + c.importe, 0));

export default function Revisar({ datos, oficina, kind, onKind, onBack, onDiferencia, onRecepcion, onProducto, onTarea, onCaso }: Props) {
  const difs = diferencias(datos);
  const lotes = caducidades(datos);
  const abiertos = datos.casos.filter((c) => CASOS_ABIERTOS.includes(c.estado));
  const cerrados = datos.casos.filter((c) => !CASOS_ABIERTOS.includes(c.estado));

  const cantidades = difs.map((d) => {
    const { entrega, linea } = d;
    const abierta = porRevisar(entrega, linea);
    return {
      id: linea.id,
      marca: signo(linea.contado! - linea.esperado),
      nombre: linea.nombre,
      sub: (
        <>
          {entrega.proveedor} · {cantidad(linea.contado!)} de {cantidad(linea.esperado)}
          <br />
          {entrega.numero || 'Sin número'}
        </>
      ),
      estado: abierta ? 'Sin revisar' : 'Revisada',
      tono: abierta ? ('alerta' as const) : ('apagado' as const),
      abrir: () => (abierta ? onDiferencia(d) : onRecepcion(entrega.id)),
    };
  });
  const fechas = lotes.map((c) => ({
    id: c.id,
    marca: `${c.dias}d`,
    nombre: c.nombre,
    sub: c.detalle,
    estado: c.estado,
    tono: c.tono,
    abrir: () => (c.tarea_id ? onTarea(c.tarea_id) : c.producto_id && onProducto(c.producto_id)),
  }));
  const items = kind === 'cad' ? fechas : cantidades;

  const casos = (cs: Caso[]) =>
    cs.map((c, i) => (
      <ListRow
        key={c.id}
        onClick={() => onCaso(c.id)}
        title={c.proveedor}
        sub={`${c.tienda} · ${c.numero || 'sin número'}`}
        right={
          <Estado tono={ESTADO_CASO[c.estado][1]} meta={c.importe ? euros(c.importe) : 'sin importe'}>
            {ESTADO_CASO[c.estado][0]}
          </Estado>
        }
        last={i === cs.length - 1}
      />
    ));

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <Header onBack={onBack} title="Revisar" />
      <Body gap={kind === 'recl' ? 18 : 8}>
        <Segmented
          label="Qué revisar"
          value={kind}
          onChange={onKind}
          options={[
            { value: 'cant', label: 'Cantidades', count: cantidades.filter((c) => c.tono === 'alerta').length, icon: <IconCantidades size={20} /> },
            { value: 'cad', label: 'Caducidades', count: fechas.length, icon: <IconCaducidades size={20} /> },
            ...(oficina ? [{ value: 'recl' as const, label: 'Reclamaciones', count: abiertos.length, icon: <IconFlag size={20} /> }] : []),
          ]}
        />
        {kind === 'recl' ? (
          <>
            <Cifras
              items={[
                { label: 'Por cobrar', value: suma(abiertos) },
                { label: 'Cobrado', value: suma(cerrados.filter((c) => c.estado === 'cobrada')) },
              ]}
            />
            <div>
              <SectionTitle>Abiertas</SectionTitle>
              {casos(abiertos)}
              {!abiertos.length && <Vacio>No hay reclamaciones abiertas.</Vacio>}
            </div>
            {datos.subidas.length > 0 && (
              <div>
                <SectionTitle>Subidas de precio</SectionTitle>
                {datos.subidas.map((s, i) => (
                  <ListRow
                    key={s.id}
                    title={s.nombre}
                    sub={`${s.proveedor} · de ${euros(s.antes)} a ${euros(s.ahora)} por caja`}
                    right={<Estado tono="alerta">+{Math.round((s.ahora / s.antes - 1) * 100)} %</Estado>}
                    last={i === datos.subidas.length - 1}
                  />
                ))}
              </div>
            )}
            {cerrados.length > 0 && (
              <div>
                <SectionTitle>Cerradas</SectionTitle>
                {casos(cerrados)}
              </div>
            )}
          </>
        ) : (
          <div>
            {items.map((r, i) => (
              <ListRow
                key={r.id}
                onClick={r.abrir}
                lead={<span style={{ width: 42, flexShrink: 0, font: '600 18px/1.2 var(--font-mono)', color: TONO[r.tono] }}>{r.marca}</span>}
                title={r.nombre}
                sub={r.sub}
                right={<Estado tono={r.tono}>{r.estado}</Estado>}
                last={i === items.length - 1}
              />
            ))}
            {!items.length && <Vacio>{kind === 'cad' ? 'Nada caduca en los próximos 14 días.' : 'Ninguna diferencia por revisar.'}</Vacio>}
          </div>
        )}
      </Body>
    </div>
  );
}
