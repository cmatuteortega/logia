import { useState } from 'react';
import { cantidad, euros } from '../../supabase/functions/_shared/reglas';
import Header from '../components/Header';
import { IconCaducidades, IconCantidades, IconEtiqueta, IconFlag } from '../components/icons';
import { Body, Button, Cifras, Estado, LinkButton, ListRow, SectionTitle, Segmented, TONO, Vacio } from '../components/ui';
import { caducidades, CASOS_ABIERTOS, diferencias, haRespondido, porRevisar, signo, type Diferencia, type LoteVivo } from '../datos/logica';
import type { Caso, Datos } from '../datos/tipos';
import { estadoCaso } from './Reclamacion';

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
  onLote: (clave: string) => void;
  /** Nothing is left of any of these. */
  onNinguna: (lotes: LoteVivo[]) => void;
  /** Missing for whoever does not work in a store. */
  onFecha?: () => void;
  onCaso: (id: string) => void;
};

const suma = (cs: Caso[]) => euros(cs.reduce((t, c) => t + c.importe, 0));

export default function Revisar({ datos, oficina, kind, onKind, onBack, onDiferencia, onRecepcion, onLote, onNinguna, onFecha, onCaso }: Props) {
  const [seguro, setSeguro] = useState(false);
  const difs = diferencias(datos);
  const lotes = caducidades(datos);
  const abiertos = datos.casos.filter((c) => CASOS_ABIERTOS.includes(c.estado));
  const teToca = (c: Caso) => c.estado === 'por_aprobar' || c.estado === 'rechazada' || haRespondido(c);
  const mios = abiertos.filter(teToca);
  const suyos = abiertos.filter((c) => !teToca(c));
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
  const fechas = lotes.map(({ lote: v, detalle, estado, tono }) => ({
    id: v.clave,
    marca: v.dias < 0 ? `−${-v.dias}d` : v.dias === 0 ? 'hoy' : `${v.dias}d`,
    nombre: v.nombre,
    sub: detalle,
    estado,
    tono,
    abrir: () => onLote(v.clave),
  }));
  const pasados = lotes.filter((c) => c.lote.dias < 0).map((c) => c.lote);
  const filas = (items: typeof fechas | typeof cantidades) =>
    items.map((r, i) => (
      <ListRow
        key={r.id}
        onClick={r.abrir}
        lead={<span style={{ width: 42, flexShrink: 0, font: '600 18px/1.2 var(--font-mono)', color: TONO[r.tono] }}>{r.marca}</span>}
        title={r.nombre}
        sub={r.sub}
        right={<Estado tono={r.tono}>{r.estado}</Estado>}
        last={i === items.length - 1}
      />
    ));

  const casos = (cs: Caso[]) =>
    cs.map((c, i) => (
      <ListRow
        key={c.id}
        onClick={() => onCaso(c.id)}
        title={c.proveedor}
        sub={`${c.tienda} · ${c.numero || 'sin número'}`}
        right={
          <Estado tono={estadoCaso(c)[1]} meta={c.importe ? euros(c.importe) : 'sin importe'}>
            {estadoCaso(c)[0]}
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
            {!abiertos.length && <Vacio>No hay reclamaciones abiertas.</Vacio>}
            {mios.length > 0 && (
              <div>
                <SectionTitle>Te toca a ti</SectionTitle>
                {casos(mios)}
              </div>
            )}
            {suyos.length > 0 && (
              <div>
                <SectionTitle>Esperando</SectionTitle>
                {casos(suyos)}
              </div>
            )}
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
        ) : kind === 'cant' ? (
          <div>
            {filas(cantidades)}
            {!cantidades.length && <Vacio>Ninguna diferencia por revisar.</Vacio>}
          </div>
        ) : (
          <>
            {onFecha && (
              <Button onClick={onFecha} variant="secondary" icon={<IconEtiqueta size={22} />} style={{ marginTop: 6 }}>
                Apuntar una fecha de la balda
              </Button>
            )}
            {pasados.length > 0 && (
              <div style={{ marginTop: 10 }}>
                <SectionTitle
                  right={
                    pasados.length > 1 && (
                      <LinkButton
                        onClick={() => {
                          if (seguro) onNinguna(pasados);
                          setSeguro(!seguro);
                        }}
                      >
                        {seguro ? `¿Seguro? No queda nada de las ${pasados.length}` : 'No queda ninguna'}
                      </LinkButton>
                    )
                  }
                >
                  Ya caducadas
                </SectionTitle>
                {filas(fechas.slice(0, pasados.length))}
              </div>
            )}
            <div style={{ marginTop: 10 }}>
              {pasados.length > 0 && <SectionTitle>Próximas</SectionTitle>}
              {filas(fechas.slice(pasados.length))}
              {fechas.length === pasados.length && <Vacio>Nada caduca en los próximos 14 días.</Vacio>}
            </div>
          </>
        )}
      </Body>
    </div>
  );
}
